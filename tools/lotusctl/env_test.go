package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestParseEnvFileQuotesAndComments(t *testing.T) {
	input := "\ufeff# comment\n" +
		"PLAIN=value\n" +
		"QUOTED=\"a b\\n\\\"c\\\"\"\n" +
		"SINGLE='keep $literal'\n" +
		"EMPTY=\n" +
		"INLINE=hello # trailing comment\n" +
		"REGEX=\"[A-Z0-9]{31}=\"\n" +
		"export EXPORTED=yes\n" +
		"BAD LINE\n"
	got := parseEnvFile([]byte(input))
	want := map[string]string{
		"PLAIN":    "value",
		"QUOTED":   "a b\n\"c\"",
		"SINGLE":   "keep $literal",
		"EMPTY":    "",
		"INLINE":   "hello",
		"REGEX":    "[A-Z0-9]{31}=",
		"EXPORTED": "yes",
	}
	for key, wantVal := range want {
		if got[key] != wantVal {
			t.Errorf("%s = %q, want %q", key, got[key], wantVal)
		}
	}
	if _, ok := got["BAD LINE"]; ok {
		t.Error("malformed line should be ignored")
	}
}

func TestWriteEnvTemplatePermissionsAndBackup(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "lotus.env")
	cfg := DefaultConfig()
	cfg.Set("LOTUS_DATA_DIR", filepath.Join(dir, "data"))
	cfg.Set("LOTUS_HTTP_PORT", "3100")
	cfg.Set("SERVICES", "10.0.0.2:8080=web")
	cfg.Set("FLAG_REGEX", "[A-Z0-9]{31}=")
	cfg.Set("CUSTOM_KEY", "custom value")

	backup, err := WriteEnv(path, cfg)
	if err != nil {
		t.Fatal(err)
	}
	if backup != "" {
		t.Fatalf("unexpected backup on first write: %s", backup)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if perm := info.Mode().Perm(); perm != 0o600 {
		t.Fatalf("mode = %o, want 600", perm)
	}
	loaded, exists, err := LoadConfig(path)
	if err != nil || !exists {
		t.Fatalf("LoadConfig: exists=%v err=%v", exists, err)
	}
	for _, key := range []string{"LOTUS_DATA_DIR", "LOTUS_HTTP_PORT", "SERVICES", "FLAG_REGEX", "CUSTOM_KEY"} {
		if loaded.Get(key) != cfg.Get(key) {
			t.Errorf("%s = %q, want %q", key, loaded.Get(key), cfg.Get(key))
		}
	}

	cfg.Set("LOTUS_HTTP_PORT", "3200")
	backup, err = WriteEnv(path, cfg)
	if err != nil {
		t.Fatal(err)
	}
	if backup == "" {
		t.Fatal("expected backup when changing an existing env file")
	}
	old, err := os.ReadFile(backup)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(old), `LOTUS_HTTP_PORT="3100"`) {
		t.Errorf("backup does not hold previous value:\n%s", old)
	}
	loaded, _, _ = LoadConfig(path)
	if loaded.Get("LOTUS_HTTP_PORT") != "3200" {
		t.Errorf("port not updated: %q", loaded.Get("LOTUS_HTTP_PORT"))
	}
}

func TestWriteEnvUpdatePreservesUnknownKeysAndComments(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "lotus.env")
	original := "# operator comment\n" +
		"LOTUS_HTTP_PORT=3000\n" +
		"EXTRA_FLAG=\"keep me\"\n" +
		"LOTUS_IMAGE_TAG=latest\n"
	if err := os.WriteFile(path, []byte(original), 0o640); err != nil {
		t.Fatal(err)
	}
	cfg, exists, err := LoadConfig(path)
	if err != nil || !exists {
		t.Fatalf("exists=%v err=%v", exists, err)
	}
	cfg.Set("LOTUS_HTTP_PORT", "3300")
	cfg.Set("SERVICES", "10.0.0.9:80=api")
	if _, err := WriteEnv(path, cfg); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	text := string(data)
	for _, needle := range []string{
		"# operator comment",
		"EXTRA_FLAG=\"keep me\"",
		"LOTUS_HTTP_PORT=\"3300\"",
		"SERVICES=\"10.0.0.9:80=api\"",
	} {
		if !strings.Contains(text, needle) {
			t.Errorf("updated env missing %q:\n%s", needle, text)
		}
	}
	if strings.Contains(text, "LOTUS_HTTP_PORT=3000") {
		t.Errorf("old port still present:\n%s", text)
	}
	info, _ := os.Stat(path)
	if info.Mode().Perm() != 0o600 {
		t.Errorf("mode = %o, want 600", info.Mode().Perm())
	}
}

func TestQuoteEnvValueRoundTrip(t *testing.T) {
	values := []string{"", "plain", "with space", `a"b`, `back\slash`, "line\nbreak", "[A-Z0-9]{31}="}
	for _, value := range values {
		line := "KEY=" + quoteEnvValue(value) + "\n"
		got := parseEnvFile([]byte(line))["KEY"]
		if got != value {
			t.Errorf("round trip %q -> %q -> %q", value, line, got)
		}
	}
}
