package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

type dockerRuntime struct {
	composePrefix []string // e.g. [docker, compose] or [docker-compose]
	display       string
}

func probeCommand(prefix []string, env []string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	parts := append(append([]string{}, prefix...), args...)
	cmd := exec.CommandContext(ctx, parts[0], parts[1:]...)
	cmd.Env = env
	out, err := cmd.CombinedOutput()
	return strings.TrimSpace(string(out)), err
}

// detectDocker finds a working Docker client and compose command. It never
// prompts for a password: sudo is only tried with -n (non-interactive).
func detectDocker() (*dockerRuntime, error) {
	env := os.Environ()
	dockerBin := strings.TrimSpace(os.Getenv("LOTUS_DOCKER"))
	if dockerBin == "" {
		dockerBin = "docker"
	}
	dockerPath, err := exec.LookPath(dockerBin)
	if err != nil {
		return nil, fmt.Errorf("Docker не найден (%s). Установите Docker Engine / Docker Desktop и повторите", dockerBin)
	}
	var candidatePrefixes [][]string
	candidatePrefixes = append(candidatePrefixes, []string{dockerPath})
	if !isRoot() {
		if sudoPath, err := exec.LookPath("sudo"); err == nil {
			candidatePrefixes = append(candidatePrefixes, []string{sudoPath, "-n", dockerPath})
		}
	}
	var dockerPrefix []string
	var lastErr error
	for _, prefix := range candidatePrefixes {
		if out, err := probeCommand(prefix, env, "info"); err == nil {
			dockerPrefix = prefix
			break
		} else {
			lastErr = fmt.Errorf("%v: %v (%s)", prefix, err, tail(out, 240))
		}
	}
	if dockerPrefix == nil {
		msg := "Docker установлен, но демон недоступен"
		if lastErr != nil {
			msg += ": " + lastErr.Error()
		}
		msg += ". Запустите Docker (systemctl start docker) или добавьте пользователя в группу docker"
		return nil, errors.New(msg)
	}
	if _, err := probeCommand(dockerPrefix, env, "compose", "version"); err == nil {
		return &dockerRuntime{
			composePrefix: append(append([]string{}, dockerPrefix...), "compose"),
			display:       strings.Join(dockerPrefix, " ") + " compose",
		}, nil
	}
	// Fall back to the legacy standalone docker-compose binary.
	dcBin := strings.TrimSpace(os.Getenv("LOTUS_DOCKER_COMPOSE"))
	if dcBin == "" {
		dcBin = "docker-compose"
	}
	dcPath, err := exec.LookPath(dcBin)
	if err == nil {
		dcPrefixes := [][]string{{dcPath}}
		if !isRoot() {
			if sudoPath, err := exec.LookPath("sudo"); err == nil {
				dcPrefixes = append(dcPrefixes, []string{sudoPath, "-n", dcPath})
			}
		}
		for _, prefix := range dcPrefixes {
			if _, err := probeCommand(prefix, env, "version"); err == nil {
				return &dockerRuntime{composePrefix: prefix, display: strings.Join(prefix, " ")}, nil
			}
		}
	}
	return nil, errors.New("Docker Compose v2 не найден. Установите плагин docker-compose-plugin / docker-compose-v2 или standalone docker-compose")
}

func tail(s string, max int) string {
	s = strings.TrimSpace(s)
	if len(s) <= max {
		return s
	}
	return "…" + s[len(s)-max:]
}

func envWithOverrides(base []string, overrides map[string]string) []string {
	result := make([]string, 0, len(base)+len(overrides))
	for _, item := range base {
		key := item
		if i := strings.IndexByte(item, '='); i >= 0 {
			key = item[:i]
		}
		if _, override := overrides[key]; override {
			continue
		}
		result = append(result, item)
	}
	for key, value := range overrides {
		result = append(result, key+"="+value)
	}
	return result
}

// effectiveTrafficDir resolves TRAFFIC_DIR_HOST to an absolute path. Relative
// values from hand-written env files are resolved against the env file's dir.
func effectiveTrafficDir(cfg *Config, envPath, dataDir string) string {
	value := strings.TrimSpace(cfg.Get("TRAFFIC_DIR_HOST"))
	if value == "" {
		return filepath.Join(dataDir, "traffic")
	}
	if !filepath.IsAbs(expandPath(value)) {
		value = filepath.Join(filepath.Dir(envPath), value)
	}
	return absPath(value)
}

func effectiveSuricataDir(cfg *Config, envPath string) string {
	value := strings.TrimSpace(cfg.Get("SURICATA_DIR_HOST"))
	if value == "" {
		return ""
	}
	if !filepath.IsAbs(expandPath(value)) {
		value = filepath.Join(filepath.Dir(envPath), value)
	}
	return absPath(value)
}

func selectComposeFile(cfg *Config, envPath string) string {
	if effectiveSuricataDir(cfg, envPath) != "" {
		return "docker-compose-suricata.release.yml"
	}
	return "docker-compose.release.yml"
}

func composeArgs(envPath, bundleDir, composeFile string, sub ...string) []string {
	args := []string{
		"--project-name", "lotus",
		"--env-file", envPath,
		"--project-directory", bundleDir,
		"-f", filepath.Join(bundleDir, composeFile),
	}
	return append(args, sub...)
}

func composeOverrides(cfg *Config, envPath, dataDir string) map[string]string {
	overrides := map[string]string{
		"TRAFFIC_DIR_HOST": effectiveTrafficDir(cfg, envPath, dataDir),
	}
	if sig := effectiveSuricataDir(cfg, envPath); sig != "" {
		overrides["SURICATA_DIR_HOST"] = sig
	}
	return overrides
}

func ensureRuntimeDirs(cfg *Config, envPath, dataDir string) error {
	traffic := effectiveTrafficDir(cfg, envPath, dataDir)
	if err := os.MkdirAll(traffic, 0o755); err != nil {
		return fmt.Errorf("каталог трафика %s: %w", traffic, err)
	}
	if dataDir != "" {
		if err := os.MkdirAll(dataDir, 0o755); err != nil {
			return fmt.Errorf("каталог данных %s: %w", dataDir, err)
		}
	}
	if sig := effectiveSuricataDir(cfg, envPath); sig != "" {
		for _, sub := range []string{"log", "etc", "lib"} {
			if err := os.MkdirAll(filepath.Join(sig, sub), 0o755); err != nil {
				return fmt.Errorf("каталог Suricata %s: %w", filepath.Join(sig, sub), err)
			}
		}
	}
	return nil
}

func execCompose(rt *dockerRuntime, env []string, quiet bool, args ...string) error {
	parts := append(append([]string{}, rt.composePrefix...), args...)
	cmd := exec.Command(parts[0], parts[1:]...)
	cmd.Env = env
	if quiet {
		var buf bytes.Buffer
		cmd.Stdout = &buf
		cmd.Stderr = &buf
		if err := cmd.Run(); err != nil {
			if out := tail(buf.String(), 600); out != "" {
				return fmt.Errorf("%s: %w: %s", rt.display, err, out)
			}
			return fmt.Errorf("%s: %w", rt.display, err)
		}
		return nil
	}
	cmd.Stdin = os.Stdin
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("%s: %w", rt.display, err)
	}
	return nil
}

func preparedRuntime(envPath, explicitDataDir string) (*Config, string, string, *dockerRuntime, error) {
	cfg, exists, err := LoadConfig(envPath)
	if err != nil {
		return nil, "", "", nil, err
	}
	if !exists {
		return nil, "", "", nil, fmt.Errorf("конфигурация не найдена: %s (запустите `lotus setup`)", envPath)
	}
	dataDir := resolveDataDir(explicitDataDir, envPath, cfg)
	assets, err := findAssets()
	if err != nil {
		return nil, "", "", nil, err
	}
	bundle, err := prepareBundle(assets, dataDir)
	if err != nil {
		return nil, "", "", nil, err
	}
	if err := ensureRuntimeDirs(cfg, envPath, dataDir); err != nil {
		return nil, "", "", nil, err
	}
	rt, err := detectDocker()
	if err != nil {
		return nil, "", "", nil, err
	}
	return cfg, dataDir, bundle, rt, nil
}

func stackEnv(cfg *Config, envPath, dataDir string) []string {
	return envWithOverrides(os.Environ(), composeOverrides(cfg, envPath, dataDir))
}

func startStack(envPath, explicitDataDir string, quiet bool) error {
	cfg, dataDir, bundle, rt, err := preparedRuntime(envPath, explicitDataDir)
	if err != nil {
		return err
	}
	env := stackEnv(cfg, envPath, dataDir)
	args := composeArgs(envPath, bundle, selectComposeFile(cfg, envPath), "up", "-d")
	return execCompose(rt, env, quiet, args...)
}

func stopStack(envPath, explicitDataDir string, quiet bool) error {
	cfg, exists, err := LoadConfig(envPath)
	if err != nil {
		return err
	}
	if !exists {
		return fmt.Errorf("конфигурация не найдена: %s (запустите `lotus setup`)", envPath)
	}
	// prepareBundle/detect are needed because compose requires the project files.
	dataDir := resolveDataDir(explicitDataDir, envPath, cfg)
	assets, err := findAssets()
	if err != nil {
		return err
	}
	bundle, err := prepareBundle(assets, dataDir)
	if err != nil {
		return err
	}
	rt, err := detectDocker()
	if err != nil {
		return err
	}
	env := stackEnv(cfg, envPath, dataDir)
	args := composeArgs(envPath, bundle, selectComposeFile(cfg, envPath), "stop")
	return execCompose(rt, env, quiet, args...)
}

func restartStack(envPath, explicitDataDir string, quiet bool) error {
	cfg, dataDir, bundle, rt, err := preparedRuntime(envPath, explicitDataDir)
	if err != nil {
		return err
	}
	env := stackEnv(cfg, envPath, dataDir)
	args := composeArgs(envPath, bundle, selectComposeFile(cfg, envPath), "up", "-d", "--force-recreate")
	return execCompose(rt, env, quiet, args...)
}

func updateStack(envPath, explicitDataDir string, quiet bool) error {
	cfg, dataDir, bundle, rt, err := preparedRuntime(envPath, explicitDataDir)
	if err != nil {
		return err
	}
	env := stackEnv(cfg, envPath, dataDir)
	compose := selectComposeFile(cfg, envPath)
	if err := execCompose(rt, env, quiet, composeArgs(envPath, bundle, compose, "pull")...); err != nil {
		return err
	}
	return execCompose(rt, env, quiet, composeArgs(envPath, bundle, compose, "up", "-d")...)
}

func statusStack(envPath, explicitDataDir string, quiet bool) error {
	cfg, dataDir, bundle, rt, err := preparedRuntime(envPath, explicitDataDir)
	if err != nil {
		return err
	}
	env := stackEnv(cfg, envPath, dataDir)
	args := composeArgs(envPath, bundle, selectComposeFile(cfg, envPath), "ps")
	if err := execCompose(rt, env, quiet, args...); err != nil {
		return err
	}
	if !quiet {
		port := cfg.Get("LOTUS_HTTP_PORT")
		if port == "" {
			port = defaultHTTPPort
		}
		url := "http://localhost:" + port + "/"
		fmt.Printf("\nИнтерфейс: %s\n", url)
		if err := checkHTTP(url, 2*time.Second); err == nil {
			fmt.Println("HTTP: доступен")
		} else {
			fmt.Printf("HTTP: пока недоступен (%v)\n", err)
		}
	}
	return nil
}

func logsStack(envPath, explicitDataDir string, service string) error {
	cfg, dataDir, bundle, rt, err := preparedRuntime(envPath, explicitDataDir)
	if err != nil {
		return err
	}
	env := stackEnv(cfg, envPath, dataDir)
	sub := []string{"logs", "--tail=200", "-f"}
	if service != "" {
		sub = append(sub, service)
	}
	return execCompose(rt, env, false, composeArgs(envPath, bundle, selectComposeFile(cfg, envPath), sub...)...)
}

func checkHTTP(url string, timeout time.Duration) error {
	client := &http.Client{Timeout: timeout}
	resp, err := client.Get(url)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode >= 400 {
		return fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	return nil
}

type doctorResult struct {
	failures int
	warnings int
}

func (r *doctorResult) ok(label, detail string) {
	fmt.Printf("  [OK]   %s", label)
	if detail != "" {
		fmt.Printf(" — %s", detail)
	}
	fmt.Println()
}

func (r *doctorResult) warn(label, detail string) {
	r.warnings++
	fmt.Printf("  [WARN] %s", label)
	if detail != "" {
		fmt.Printf(" — %s", detail)
	}
	fmt.Println()
}

func (r *doctorResult) fail(label, detail string) {
	r.failures++
	fmt.Printf("  [FAIL] %s", label)
	if detail != "" {
		fmt.Printf(" — %s", detail)
	}
	fmt.Println()
}

func runDoctor(envPath, explicitDataDir string) int {
	fmt.Println("Lotus doctor")
	res := &doctorResult{}
	cfg, exists, err := LoadConfig(envPath)
	if err != nil {
		res.fail("Конфигурация", err.Error())
		return res.failures
	}
	if !exists {
		res.fail("Конфигурация", fmt.Sprintf("%s не найден — выполните `lotus setup`", envPath))
		return res.failures
	}
	res.ok("Конфигурация", envPath)
	if info, err := os.Stat(envPath); err == nil && info.Mode().Perm()&0o077 != 0 {
		res.warn("Права на конфигурацию", fmt.Sprintf("%o (ожидается 0600)", info.Mode().Perm()))
	}
	dataDir := resolveDataDir(explicitDataDir, envPath, cfg)
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		res.fail("Каталог данных", err.Error())
	} else {
		res.ok("Каталог данных", dataDir)
	}
	traffic := effectiveTrafficDir(cfg, envPath, dataDir)
	if info, err := os.Stat(traffic); err != nil {
		res.warn("Каталог трафика", fmt.Sprintf("%s: %v", traffic, err))
	} else if !info.IsDir() {
		res.fail("Каталог трафика", traffic+" не является каталогом")
	} else {
		res.ok("Каталог трафика", traffic)
	}
	if suricata := effectiveSuricataDir(cfg, envPath); suricata != "" {
		if info, err := os.Stat(suricata); err != nil || !info.IsDir() {
			res.warn("Suricata", fmt.Sprintf("%s недоступен (%v)", suricata, err))
		} else {
			res.ok("Suricata", suricata)
		}
	}
	assets, err := findAssets()
	if err != nil {
		res.fail("Файлы поставки", err.Error())
	} else if bundle, err := prepareBundle(assets, dataDir); err != nil {
		res.fail("Compose bundle", err.Error())
	} else {
		res.ok("Compose bundle", bundle)
	}
	rt, err := detectDocker()
	if err != nil {
		res.fail("Docker", err.Error())
	} else {
		res.ok("Docker Compose", rt.display)
		env := stackEnv(cfg, envPath, dataDir)
		if assetErr := func() error {
			if _, err := findAssets(); err != nil {
				return err
			}
			return nil
		}(); assetErr == nil {
			// Only probe compose if bundle exists.
			bundle := filepath.Join(dataDir, "bundle")
			if _, err := os.Stat(filepath.Join(bundle, selectComposeFile(cfg, envPath))); err == nil {
				out, err := probeWithEnv(rt, env, composeArgs(envPath, bundle, selectComposeFile(cfg, envPath), "ps", "-q")...)
				if err != nil {
					res.warn("Состояние стека", tail(fmt.Sprintf("%v %s", err, out), 200))
				} else if strings.TrimSpace(out) == "" {
					res.warn("Состояние стека", "контейнеры не запущены (lotus start)")
				} else {
					res.ok("Состояние стека", "есть запущенные контейнеры")
				}
			}
		}
	}
	port := cfg.Get("LOTUS_HTTP_PORT")
	if port == "" {
		port = defaultHTTPPort
	}
	url := "http://127.0.0.1:" + port + "/"
	if err := checkHTTP(url, 2*time.Second); err != nil {
		res.warn("HTTP", fmt.Sprintf("%s недоступен (%v)", url, err))
	} else {
		res.ok("HTTP", url)
	}
	fmt.Printf("\nИтог: ошибок %d, предупреждений %d\n", res.failures, res.warnings)
	if res.failures > 0 {
		return 1
	}
	return 0
}

func probeWithEnv(rt *dockerRuntime, env []string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	parts := append(append([]string{}, rt.composePrefix...), args...)
	cmd := exec.CommandContext(ctx, parts[0], parts[1:]...)
	cmd.Env = env
	out, err := cmd.CombinedOutput()
	return strings.TrimSpace(string(out)), err
}
