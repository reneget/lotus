package main

import (
	"bufio"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"time"
)

// version is stamped by scripts/package.sh through -ldflags.
var version = "dev"

const (
	defaultHTTPPort   = "3000"
	defaultTickStart  = "2024-11-30T13:00:00Z"
	defaultTickLength = "180000"
	defaultFlagRegex  = "[A-Z0-9]{31}="
	defaultLifetime   = "5"
	defaultImageTag   = "latest"
	defaultTrafficD   = "/traffic"
	defaultTimescale  = "postgres://lotus@timescale:5432/lotus"
)

// Config mirrors the compose environment file. Values keeps unknown keys so a
// wizard re-run never drops an operator's extra tuning.
type Config struct {
	Values map[string]string
}

var standardKeys = []string{
	"LOTUS_DATA_DIR",
	"LOTUS_HTTP_PORT",
	"LOTUS_IMAGE_TAG",
	"TIMESCALE",
	"SERVICES",
	"LOTUS_CORS_ORIGINS",
	"TRAFFIC_DIR_HOST",
	"TRAFFIC_DIR_DOCKER",
	"SURICATA_DIR_HOST",
	"BPF",
	"VISUALIZER_URL",
	"TICK_START",
	"TICK_LENGTH",
	"FLAG_REGEX",
	"FLAG_LIFETIME",
	"VM_IP",
	"TEAM_ID",
	"PCAP_OVER_IP",
	"DUMP_PCAPS",
	"DUMP_PCAPS_INTERVAL",
	"DUMP_PCAPS_FILENAME",
	"FLAGID_SCRAPE",
	"FLAGID_SCAN",
	"FLAGID_ENDPOINT",
	"FLAG_VALIDATOR_TYPE",
	"FLAG_VALIDATOR_TEAM",
}

var templateSections = []struct {
	comment string
	keys    []string
}{
	{"Lotus core config", []string{"LOTUS_DATA_DIR", "LOTUS_HTTP_PORT", "LOTUS_IMAGE_TAG", "TIMESCALE", "SERVICES", "LOTUS_CORS_ORIGINS", "TRAFFIC_DIR_HOST", "TRAFFIC_DIR_DOCKER", "BPF", "VISUALIZER_URL"}},
	{"Game config", []string{"TICK_START", "TICK_LENGTH", "FLAG_REGEX", "FLAG_LIFETIME", "VM_IP", "TEAM_ID"}},
	{"PCAP_OVER_IP configs (empty = disabled)", []string{"PCAP_OVER_IP"}},
	{"DUMP_PCAPS configs (empty = disabled)", []string{"DUMP_PCAPS", "DUMP_PCAPS_INTERVAL", "DUMP_PCAPS_FILENAME"}},
	{"Flag ID configs (empty = disabled)", []string{"FLAGID_SCRAPE", "FLAGID_SCAN", "FLAGID_ENDPOINT"}},
	{"Flag validator configs (empty = disabled)", []string{"FLAG_VALIDATOR_TYPE", "FLAG_VALIDATOR_TEAM"}},
	{"Suricata (empty = disabled)", []string{"SURICATA_DIR_HOST"}},
}

var templateComments = map[string]string{
	"LOTUS_DATA_DIR":      "Managed by the Lotus CLI: runtime data, traffic dir and compose bundle.",
	"LOTUS_HTTP_PORT":     "Host port the web UI is published on.",
	"LOTUS_IMAGE_TAG":     "Release tag of the GHCR images; empty or latest uses the latest build.",
	"TIMESCALE":           "TimescaleDB connection string used by the API and workers.",
	"SERVICES":            "Comma-separated service map: ip:port=name,ip:port=name.",
	"LOTUS_CORS_ORIGINS":  "Optional comma-separated CORS origins when UI and API are on different origins.",
	"TRAFFIC_DIR_HOST":    "Host directory with pcaps (bind-mounted read-only into the containers).",
	"TRAFFIC_DIR_DOCKER":  "Mount point of the traffic directory inside the containers.",
	"SURICATA_DIR_HOST":   "Suricata host directory (etc, lib, log subdirectories); non-empty enables Suricata.",
	"BPF":                 "Optional BPF filter expression for the assembler.",
	"VISUALIZER_URL":      "Optional visualizer endpoint for the under-attack timeline.",
	"TICK_START":          "Round start in RFC3339 (or network open).",
	"TICK_LENGTH":         "Tick length in milliseconds.",
	"FLAG_REGEX":          "Regular expression that matches a flag.",
	"FLAG_LIFETIME":       "Flag lifetime in ticks.",
	"VM_IP":               "Optional VM IP inside the game network; adds an 'other' catch-all service.",
	"TEAM_ID":             "Team ID used by flag-id integrations.",
	"PCAP_OVER_IP":        "Enable pcap-over-ip endpoints, e.g. host.docker.internal:1337.",
	"DUMP_PCAPS":          "Enable pcap dumping and set the target directory inside the container.",
	"DUMP_PCAPS_INTERVAL": "Dump rotation interval.",
	"DUMP_PCAPS_FILENAME": "Dump filename template.",
	"FLAGID_SCRAPE":       "Enable flag-id scraping.",
	"FLAGID_SCAN":         "Enable flag-id scanning/tagging in traffic.",
	"FLAGID_ENDPOINT":     "Flag-id JSON endpoint.",
	"FLAG_VALIDATOR_TYPE": "Flag validator: faust, enowars, eno or itad.",
	"FLAG_VALIDATOR_TEAM": "Team number/ID for validators that need it.",
}

// DefaultConfig returns the first-run template. TICK_START defaults to now so
// a fresh deployment starts its timeline immediately unless the operator edits it.
func DefaultConfig() *Config {
	return &Config{Values: map[string]string{
		"LOTUS_DATA_DIR":      "",
		"LOTUS_HTTP_PORT":     defaultHTTPPort,
		"LOTUS_IMAGE_TAG":     defaultImageTag,
		"TIMESCALE":           defaultTimescale,
		"SERVICES":            "",
		"LOTUS_CORS_ORIGINS":  "",
		"TRAFFIC_DIR_HOST":    "",
		"TRAFFIC_DIR_DOCKER":  defaultTrafficD,
		"SURICATA_DIR_HOST":   "",
		"BPF":                 "",
		"VISUALIZER_URL":      "",
		"TICK_START":          time.Now().UTC().Truncate(time.Second).Format(time.RFC3339),
		"TICK_LENGTH":         defaultTickLength,
		"FLAG_REGEX":          defaultFlagRegex,
		"FLAG_LIFETIME":       defaultLifetime,
		"VM_IP":               "",
		"TEAM_ID":             "",
		"PCAP_OVER_IP":        "",
		"DUMP_PCAPS":          "",
		"DUMP_PCAPS_INTERVAL": "1m",
		"DUMP_PCAPS_FILENAME": "2006-01-02_15-04-05.pcap",
		"FLAGID_SCRAPE":       "",
		"FLAGID_SCAN":         "",
		"FLAGID_ENDPOINT":     "http://flagidendpoint:8000/flagids.json",
		"FLAG_VALIDATOR_TYPE": "",
		"FLAG_VALIDATOR_TEAM": "",
	}}
}

func (c *Config) Get(key string) string {
	if c == nil {
		return ""
	}
	return c.Values[key]
}

func (c *Config) Set(key, value string) {
	if c.Values == nil {
		c.Values = make(map[string]string)
	}
	c.Values[key] = value
}

func isRoot() bool {
	return runtime.GOOS != "windows" && os.Geteuid() == 0
}

func expandPath(path string) string {
	path = strings.TrimSpace(path)
	if path == "" {
		return ""
	}
	if path == "~" || strings.HasPrefix(path, "~/") || strings.HasPrefix(path, `~\`) {
		if home, err := os.UserHomeDir(); err == nil {
			if path == "~" {
				return home
			}
			path = filepath.Join(home, path[2:])
		}
	}
	return path
}

func absPath(path string) string {
	path = expandPath(path)
	if path == "" {
		return ""
	}
	if abs, err := filepath.Abs(path); err == nil {
		return filepath.Clean(abs)
	}
	return filepath.Clean(path)
}

// defaultEnvPath picks the system path for root and a per-user path otherwise.
// LOTUS_ENV_FILE overrides both, which also keeps tests off the host config.
func defaultEnvPath() string {
	if p := os.Getenv("LOTUS_ENV_FILE"); strings.TrimSpace(p) != "" {
		return absPath(p)
	}
	if isRoot() {
		return "/etc/lotus/lotus.env"
	}
	if runtime.GOOS == "windows" {
		if dir, err := os.UserConfigDir(); err == nil {
			return filepath.Join(dir, "lotus", "lotus.env")
		}
	}
	if home, err := os.UserHomeDir(); err == nil {
		return filepath.Join(home, ".config", "lotus", "lotus.env")
	}
	return filepath.Join(".", "lotus.env")
}

func defaultDataDir() string {
	if p := os.Getenv("LOTUS_HOME"); strings.TrimSpace(p) != "" {
		return absPath(p)
	}
	if isRoot() {
		return "/var/lib/lotus"
	}
	if runtime.GOOS == "windows" {
		if dir, err := os.UserCacheDir(); err == nil {
			return filepath.Join(dir, "lotus", "data")
		}
	}
	if home, err := os.UserHomeDir(); err == nil {
		return filepath.Join(home, ".local", "share", "lotus")
	}
	return filepath.Join(".", "lotus-data")
}

func parseEnvValue(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}
	if raw[0] == '\'' {
		if end := strings.Index(raw[1:], "'"); end >= 0 {
			return raw[1 : 1+end]
		}
		return raw[1:]
	}
	if raw[0] == '"' {
		var b strings.Builder
		escaped := false
		for i := 1; i < len(raw); i++ {
			ch := raw[i]
			if escaped {
				switch ch {
				case 'n':
					b.WriteByte('\n')
				case 'r':
					b.WriteByte('\r')
				case 't':
					b.WriteByte('\t')
				case '\\', '"':
					b.WriteByte(ch)
				default:
					b.WriteByte(ch)
				}
				escaped = false
				continue
			}
			if ch == '\\' {
				escaped = true
				continue
			}
			if ch == '"' {
				break
			}
			b.WriteByte(ch)
		}
		return b.String()
	}
	// Unquoted compose values may carry an inline comment after whitespace.
	if i := strings.Index(raw, " #"); i >= 0 {
		raw = strings.TrimSpace(raw[:i])
	}
	return raw
}

func quoteEnvValue(value string) string {
	if value == "" {
		return ""
	}
	r := strings.NewReplacer(
		`\`, `\\`,
		`"`, `\"`,
		"\n", `\n`,
		"\r", `\r`,
		"\t", `\t`,
	)
	return `"` + r.Replace(value) + `"`
}

func parseEnvFile(data []byte) map[string]string {
	values := make(map[string]string)
	scanner := bufio.NewScanner(strings.NewReader(strings.TrimPrefix(string(data), "\ufeff")))
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		line = strings.TrimPrefix(line, "export ")
		idx := strings.IndexByte(line, '=')
		if idx <= 0 {
			continue
		}
		key := strings.TrimSpace(line[:idx])
		if key == "" {
			continue
		}
		values[key] = parseEnvValue(line[idx+1:])
	}
	return values
}

// LoadConfig reads an existing env file and merges it over defaults. A missing
// file is not an error; ok reports whether anything was read.
func LoadConfig(path string) (*Config, bool, error) {
	if strings.TrimSpace(path) == "" {
		return nil, false, errors.New("путь к файлу настроек пуст")
	}
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return DefaultConfig(), false, nil
	}
	if err != nil {
		return nil, false, fmt.Errorf("чтение %s: %w", path, err)
	}
	cfg := DefaultConfig()
	parsed := parseEnvFile(data)
	for key, value := range parsed {
		cfg.Set(key, value)
	}
	// An empty data dir in a hand-written file falls back to the default.
	if strings.TrimSpace(cfg.Get("LOTUS_DATA_DIR")) == "" {
		cfg.Set("LOTUS_DATA_DIR", defaultDataDir())
	}
	return cfg, true, nil
}

func renderEnvTemplate(cfg *Config) []byte {
	var b strings.Builder
	b.WriteString("# Lotus runtime config. Generated by `lotus setup`; mode 0600. Do not commit.\n")
	written := make(map[string]bool)
	for _, section := range templateSections {
		b.WriteString("\n##############################\n")
		b.WriteString("# " + section.comment + "\n")
		b.WriteString("##############################\n\n")
		for _, key := range section.keys {
			if comment := templateComments[key]; comment != "" {
				b.WriteString("# " + comment + "\n")
			}
			b.WriteString(key + "=" + quoteEnvValue(cfg.Get(key)) + "\n")
			written[key] = true
		}
	}
	// Unknown keys from an existing file are kept at the end.
	var extra []string
	for key := range cfg.Values {
		if !written[key] {
			extra = append(extra, key)
		}
	}
	sort.Strings(extra)
	if len(extra) > 0 {
		b.WriteString("\n# Custom keys\n")
		for _, key := range extra {
			b.WriteString(key + "=" + quoteEnvValue(cfg.Get(key)) + "\n")
		}
	}
	return []byte(b.String())
}

// renderEnvUpdate rewrites only known keys in an existing file, preserving
// comments, unknown keys and ordering.
func renderEnvUpdate(data []byte, cfg *Config) []byte {
	seen := make(map[string]bool)
	lines := strings.Split(strings.ReplaceAll(string(data), "\r\n", "\n"), "\n")
	var out []string
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" || strings.HasPrefix(trimmed, "#") {
			out = append(out, line)
			continue
		}
		idx := strings.IndexByte(trimmed, '=')
		if idx <= 0 {
			out = append(out, line)
			continue
		}
		key := strings.TrimSpace(trimmed[:idx])
		if value, ok := cfg.Values[key]; ok {
			out = append(out, key+"="+quoteEnvValue(value))
			seen[key] = true
			continue
		}
		out = append(out, line)
	}
	// Append standard keys the file was missing so upgrades gain new options.
	appended := false
	for _, key := range standardKeys {
		if seen[key] {
			continue
		}
		value, ok := cfg.Values[key]
		if !ok {
			continue
		}
		if !appended {
			out = append(out, "")
			appended = true
		}
		out = append(out, key+"="+quoteEnvValue(value))
	}
	return []byte(strings.TrimRight(strings.Join(out, "\n"), "\n") + "\n")
}

// WriteEnv saves cfg to path with mode 0600 and a timestamped backup whenever
// existing bytes change. It returns the backup path (empty if none was made).
func WriteEnv(path string, cfg *Config) (string, error) {
	path = absPath(path)
	if path == "" {
		return "", errors.New("путь к файлу настроек пуст")
	}
	existing, err := os.ReadFile(path)
	exists := err == nil
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return "", fmt.Errorf("чтение %s: %w", path, err)
	}
	var rendered []byte
	if exists {
		rendered = renderEnvUpdate(existing, cfg)
	} else {
		rendered = renderEnvTemplate(cfg)
	}
	var backup string
	if exists && string(existing) != string(rendered) {
		backup = path + ".bak-" + time.Now().Format("20060102-150405")
		info, statErr := os.Stat(path)
		mode := os.FileMode(0o600)
		if statErr == nil {
			mode = info.Mode().Perm()
		}
		if err := os.WriteFile(backup, existing, mode); err != nil {
			return "", fmt.Errorf("резервная копия %s: %w", backup, err)
		}
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return "", fmt.Errorf("каталог настроек: %w", err)
	}
	if err := os.WriteFile(path, rendered, 0o600); err != nil {
		return "", fmt.Errorf("запись %s: %w", path, err)
	}
	// WriteFile keeps an existing file's mode; force 0600 either way.
	if err := os.Chmod(path, 0o600); err != nil {
		return "", fmt.Errorf("права %s: %w", path, err)
	}
	return backup, nil
}

// resolveDataDir picks the runtime directory: explicit flag, LOTUS_HOME, the
// value stored in the env file, then the platform default.
func resolveDataDir(explicit, envPath string, cfg *Config) string {
	if strings.TrimSpace(explicit) != "" {
		return absPath(explicit)
	}
	if p := os.Getenv("LOTUS_HOME"); strings.TrimSpace(p) != "" {
		return absPath(p)
	}
	if cfg != nil && strings.TrimSpace(cfg.Get("LOTUS_DATA_DIR")) != "" {
		return absPath(cfg.Get("LOTUS_DATA_DIR"))
	}
	_ = envPath
	return defaultDataDir()
}
