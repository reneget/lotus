package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func writeFakeDocker(t *testing.T) (bin, logPath string) {
	t.Helper()
	dir := t.TempDir()
	logPath = filepath.Join(dir, "docker.log")
	bin = filepath.Join(dir, "docker")
	script := `#!/bin/sh
echo "$@" >> "` + logPath + `"
if [ "$1" = "info" ]; then exit 0; fi
if [ "$1" = "compose" ] && [ "$2" = "version" ]; then echo "Docker Compose version fake"; exit 0; fi
exit 0
`
	if err := os.WriteFile(bin, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	return bin, logPath
}

func TestComposeArgsAndFileSelection(t *testing.T) {
	dir := t.TempDir()
	envPath := filepath.Join(dir, "lotus.env")
	cfg := DefaultConfig()
	if got := selectComposeFile(cfg, envPath); got != "docker-compose.release.yml" {
		t.Fatalf("plain compose = %q", got)
	}
	cfg.Set("SURICATA_DIR_HOST", filepath.Join(dir, "sig"))
	if got := selectComposeFile(cfg, envPath); got != "docker-compose-suricata.release.yml" {
		t.Fatalf("suricata compose = %q", got)
	}
	args := composeArgs(envPath, "/data/bundle", "docker-compose.release.yml", "up", "-d")
	joined := strings.Join(args, " ")
	for _, want := range []string{
		"--project-name lotus",
		"--env-file " + envPath,
		"--project-directory /data/bundle",
		"-f /data/bundle/docker-compose.release.yml",
		"up -d",
	} {
		if !strings.Contains(joined, want) {
			t.Errorf("compose args missing %q:\n%s", want, joined)
		}
	}
}

func TestComposeRuntimeWithFakeDocker(t *testing.T) {
	root := repoRoot(t)
	fakeBin, logPath := writeFakeDocker(t)
	t.Setenv("LOTUS_ASSETS", root)
	t.Setenv("LOTUS_DOCKER", fakeBin)
	t.Setenv("LOTUS_DOCKER_COMPOSE", "")
	t.Setenv("LOTUS_HOME", "")
	t.Setenv("PATH", filepath.Dir(fakeBin)+string(os.PathListSeparator)+os.Getenv("PATH"))
	dir := t.TempDir()
	envPath := filepath.Join(dir, "lotus.env")
	dataDir := filepath.Join(dir, "data")
	trafficDir := filepath.Join(dir, "traffic")
	cfg := DefaultConfig()
	cfg.Set("LOTUS_DATA_DIR", dataDir)
	cfg.Set("LOTUS_HTTP_PORT", "3900")
	cfg.Set("TRAFFIC_DIR_HOST", trafficDir)
	cfg.Set("LOTUS_IMAGE_TAG", "1.1.0")
	if _, err := WriteEnv(envPath, cfg); err != nil {
		t.Fatal(err)
	}
	if err := startStack(envPath, dataDir, true); err != nil {
		t.Fatalf("startStack: %v", err)
	}
	logBytes, _ := os.ReadFile(logPath)
	logText := string(logBytes)
	for _, want := range []string{
		"info",
		"compose version",
		"compose --project-name lotus",
		"--env-file " + envPath,
		"-f " + filepath.Join(dataDir, "bundle", "docker-compose.release.yml"),
		"up -d",
	} {
		if !strings.Contains(logText, want) {
			t.Errorf("docker log missing %q:\n%s", want, logText)
		}
	}
	if _, err := os.Stat(filepath.Join(dataDir, "bundle", "docker-compose.release.yml")); err != nil {
		t.Errorf("bundle compose missing: %v", err)
	}
	if info, err := os.Stat(trafficDir); err != nil || !info.IsDir() {
		t.Errorf("traffic dir missing: %v", err)
	}

	if err := statusStack(envPath, dataDir, true); err != nil {
		t.Fatalf("statusStack: %v", err)
	}
	if err := updateStack(envPath, dataDir, true); err != nil {
		t.Fatalf("updateStack: %v", err)
	}
	if err := stopStack(envPath, dataDir, true); err != nil {
		t.Fatalf("stopStack: %v", err)
	}
	logBytes, _ = os.ReadFile(logPath)
	logText = string(logBytes)
	for _, want := range []string{"compose --project-name lotus", "ps", "pull", "up -d", "stop"} {
		if !strings.Contains(logText, want) {
			t.Errorf("docker log after status/update/stop missing %q:\n%s", want, logText)
		}
	}
}

func TestComposeRuntimeSelectsSuricataAndCreatesDirs(t *testing.T) {
	root := repoRoot(t)
	fakeBin, logPath := writeFakeDocker(t)
	t.Setenv("LOTUS_ASSETS", root)
	t.Setenv("LOTUS_DOCKER", fakeBin)
	t.Setenv("LOTUS_DOCKER_COMPOSE", "")
	t.Setenv("LOTUS_HOME", "")
	dir := t.TempDir()
	envPath := filepath.Join(dir, "lotus.env")
	dataDir := filepath.Join(dir, "data")
	sigDir := filepath.Join(dir, "sig")
	cfg := DefaultConfig()
	cfg.Set("LOTUS_DATA_DIR", dataDir)
	cfg.Set("TRAFFIC_DIR_HOST", filepath.Join(dir, "traffic"))
	cfg.Set("SURICATA_DIR_HOST", sigDir)
	if _, err := WriteEnv(envPath, cfg); err != nil {
		t.Fatal(err)
	}
	if err := startStack(envPath, dataDir, true); err != nil {
		t.Fatalf("startStack: %v", err)
	}
	logBytes, _ := os.ReadFile(logPath)
	if !strings.Contains(string(logBytes), "docker-compose-suricata.release.yml") {
		t.Errorf("suricata compose not selected:\n%s", logBytes)
	}
	for _, sub := range []string{"log", "etc", "lib"} {
		if info, err := os.Stat(filepath.Join(sigDir, sub)); err != nil || !info.IsDir() {
			t.Errorf("suricata dir %s missing: %v", sub, err)
		}
	}
}

func TestParseArgs(t *testing.T) {
	opt, err := parseArgs([]string{"--config", "/tmp/x.env", "logs", "api", "--quiet"})
	if err != nil {
		t.Fatal(err)
	}
	if opt.cmd != "logs" || len(opt.args) != 1 || opt.args[0] != "api" || opt.config != "/tmp/x.env" || !opt.quiet {
		t.Fatalf("unexpected options: %+v", opt)
	}
	if _, err := parseArgs([]string{"--unknown"}); err == nil {
		t.Fatal("expected unknown flag error")
	}
}

func TestRunCLIVersionAndHelp(t *testing.T) {
	oldVersion := version
	version = "9.9.9"
	defer func() { version = oldVersion }()
	var out strings.Builder
	if code := runCLI([]string{"--version"}, strings.NewReader(""), &out); code != 0 {
		t.Fatalf("version exit = %d", code)
	}
	if strings.TrimSpace(out.String()) != "lotus 9.9.9" {
		t.Fatalf("version output = %q", out.String())
	}
	out.Reset()
	if code := runCLI([]string{"--help"}, strings.NewReader(""), &out); code != 0 {
		t.Fatalf("help exit = %d", code)
	}
	if !strings.Contains(out.String(), "lotus setup") {
		t.Errorf("help output missing commands:\n%s", out.String())
	}
}

func TestResolveDataDirPrecedence(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("LOTUS_HOME", "")
	cfg := DefaultConfig()
	cfg.Set("LOTUS_DATA_DIR", filepath.Join(dir, "from-config"))
	if got := resolveDataDir(filepath.Join(dir, "explicit"), "/x", cfg); got != filepath.Join(dir, "explicit") {
		t.Errorf("explicit: %q", got)
	}
	t.Setenv("LOTUS_HOME", filepath.Join(dir, "from-env"))
	if got := resolveDataDir("", "/x", cfg); got != filepath.Join(dir, "from-env") {
		t.Errorf("env: %q", got)
	}
	t.Setenv("LOTUS_HOME", "")
	if got := resolveDataDir("", "/x", cfg); got != filepath.Join(dir, "from-config") {
		t.Errorf("config: %q", got)
	}
}
