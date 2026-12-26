package main

import (
	"bufio"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func repoRoot(t *testing.T) string {
	t.Helper()
	root, err := filepath.Abs(filepath.Join("..", ".."))
	if err != nil {
		t.Fatal(err)
	}
	if err := validateAssets(root); err != nil {
		t.Fatalf("repo root is not a valid asset dir: %v", err)
	}
	return root
}

func TestWizardEndToEnd(t *testing.T) {
	root := repoRoot(t)
	t.Setenv("LOTUS_ASSETS", root)
	t.Setenv("LOTUS_HOME", "")
	t.Setenv("LOTUS_ENV_FILE", "")
	oldVersion := version
	version = "1.1.0"
	defer func() { version = oldVersion }()

	dir := t.TempDir()
	envPath := filepath.Join(dir, "config", "lotus.env")
	dataDir := filepath.Join(dir, "data")
	answers := strings.Join([]string{
		"",                     // config path = default (opts.ConfigPath)
		"",                     // data dir = opts.DataDir
		"",                     // traffic dir default = data/traffic
		"39123",                // port
		"2026-12-27T13:00:00Z", // tick start
		"120000",               // tick length
		"[A-Z0-9]{31}=",        // flag regex
		"5",                    // flag lifetime
		"10.0.0.2:8080=web",    // services
		"10.0.0.1",             // VM IP
		"4",                    // team id
		"",                     // CORS
		"",                     // image tag -> version default 1.1.0
		"n",                    // Suricata disabled
	}, "\n") + "\n"

	var out strings.Builder
	result, err := runWizard(wizardOptions{
		ConfigPath: envPath,
		DataDir:    dataDir,
		NoStart:    true,
		In:         strings.NewReader(answers),
		Out:        &out,
	})
	if err != nil {
		t.Fatalf("wizard failed: %v\n%s", err, out.String())
	}
	if result.Started || result.StartErr != nil {
		t.Fatalf("NoStart wizard should not start: %+v", result)
	}
	if result.EnvPath != envPath || result.DataDir != dataDir {
		t.Errorf("unexpected paths: %+v", result)
	}
	info, err := os.Stat(envPath)
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != 0o600 {
		t.Errorf("env mode = %o, want 600", info.Mode().Perm())
	}
	cfg, exists, err := LoadConfig(envPath)
	if err != nil || !exists {
		t.Fatalf("LoadConfig: exists=%v err=%v", exists, err)
	}
	want := map[string]string{
		"LOTUS_DATA_DIR":    dataDir,
		"LOTUS_HTTP_PORT":   "39123",
		"LOTUS_IMAGE_TAG":   "1.1.0",
		"SERVICES":          "10.0.0.2:8080=web",
		"TRAFFIC_DIR_HOST":  filepath.Join(dataDir, "traffic"),
		"TICK_START":        "2026-12-27T13:00:00Z",
		"TICK_LENGTH":       "120000",
		"FLAG_REGEX":        "[A-Z0-9]{31}=",
		"FLAG_LIFETIME":     "5",
		"VM_IP":             "10.0.0.1",
		"TEAM_ID":           "4",
		"SURICATA_DIR_HOST": "",
	}
	for key, wantVal := range want {
		if got := cfg.Get(key); got != wantVal {
			t.Errorf("%s = %q, want %q", key, got, wantVal)
		}
	}
	if info, err := os.Stat(filepath.Join(dataDir, "traffic")); err != nil || !info.IsDir() {
		t.Errorf("traffic dir missing: %v", err)
	}
	for _, rel := range bundleFiles {
		if _, err := os.Stat(filepath.Join(dataDir, "bundle", filepath.FromSlash(rel))); err != nil {
			t.Errorf("bundle missing %s: %v", rel, err)
		}
	}
	if !strings.Contains(out.String(), "Конфигурация сохранена") {
		t.Errorf("output missing confirmation:\n%s", out.String())
	}
}

func TestWizardSuricataMode(t *testing.T) {
	root := repoRoot(t)
	t.Setenv("LOTUS_ASSETS", root)
	t.Setenv("LOTUS_HOME", "")
	oldVersion := version
	version = "dev"
	defer func() { version = oldVersion }()
	dir := t.TempDir()
	envPath := filepath.Join(dir, "lotus.env")
	dataDir := filepath.Join(dir, "data")
	sigDir := filepath.Join(dir, "sig")
	answers := strings.Join([]string{
		"", "", "", "3000", "2026-12-27T13:00:00Z", "180000", "[A-Z0-9]{31}=", "5",
		"", "", "", "", "latest", "y", sigDir,
	}, "\n") + "\n"
	var out strings.Builder
	result, err := runWizard(wizardOptions{
		ConfigPath: envPath, DataDir: dataDir, NoStart: true,
		In: strings.NewReader(answers), Out: &out,
	})
	if err != nil {
		t.Fatalf("wizard failed: %v\n%s", err, out.String())
	}
	if result.ComposeFile != "docker-compose-suricata.release.yml" {
		t.Errorf("compose file = %q", result.ComposeFile)
	}
	for _, sub := range []string{"log", "etc", "lib"} {
		if info, err := os.Stat(filepath.Join(sigDir, sub)); err != nil || !info.IsDir() {
			t.Errorf("suricata %s dir missing: %v", sub, err)
		}
	}
	cfg, _, _ := LoadConfig(envPath)
	if cfg.Get("SURICATA_DIR_HOST") != sigDir {
		t.Errorf("SURICATA_DIR_HOST = %q", cfg.Get("SURICATA_DIR_HOST"))
	}
}

func TestWizardRepromptsOnInvalidPort(t *testing.T) {
	var out strings.Builder
	p := &prompter{r: newTestReader("bad\n99999\n4500\n"), w: &out}
	got, err := p.ask("Порт", "3000", validatePort)
	if err != nil {
		t.Fatal(err)
	}
	if got != "4500" {
		t.Fatalf("port = %q, want 4500", got)
	}
	if strings.Count(out.String(), "нужен порт 1..65535") != 2 {
		t.Errorf("expected two validation errors, got:\n%s", out.String())
	}
}

func TestWizardEOFIsAnError(t *testing.T) {
	var out strings.Builder
	p := &prompter{r: newTestReader(""), w: &out}
	if _, err := p.ask("Порт", "3000", validatePort); err == nil {
		t.Fatal("expected EOF error")
	}
}

func newTestReader(s string) *bufio.Reader {
	return bufio.NewReader(strings.NewReader(s))
}
