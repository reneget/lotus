package main

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type wizardOptions struct {
	ConfigPath string
	DataDir    string
	NoStart    bool
	In         io.Reader
	Out        io.Writer
}

type wizardResult struct {
	EnvPath     string
	DataDir     string
	TrafficDir  string
	Port        string
	ImageTag    string
	ComposeFile string
	Started     bool
	StartErr    error
}

type prompter struct {
	r *bufio.Reader
	w io.Writer
}

func (p *prompter) printf(format string, args ...any) {
	_, _ = fmt.Fprintf(p.w, format, args...)
}

func (p *prompter) readLine() (string, error) {
	line, err := p.r.ReadString('\n')
	if err != nil && len(line) == 0 {
		return "", err
	}
	return strings.TrimRight(line, "\r\n"), nil
}

func (p *prompter) ask(label, def string, validate func(string) error) (string, error) {
	for {
		if def == "" {
			p.printf("%s [пусто]: ", label)
		} else {
			p.printf("%s [%s]: ", label, def)
		}
		line, err := p.readLine()
		if err != nil {
			return "", errors.New("ввод завершён до ответа на вопрос; запустите `lotus setup` в терминале")
		}
		value := strings.TrimSpace(line)
		if value == "" {
			value = def
		}
		if validate != nil {
			if err := validate(value); err != nil {
				p.printf("  ! %v\n", err)
				continue
			}
		}
		return value, nil
	}
}

func (p *prompter) yesNo(label string, def bool) (bool, error) {
	hint := "[y/N]"
	if def {
		hint = "[Y/n]"
	}
	for {
		p.printf("%s %s: ", label, hint)
		line, err := p.readLine()
		if err != nil {
			return false, errors.New("ввод завершён до ответа на вопрос; запустите `lotus setup` в терминале")
		}
		switch strings.ToLower(strings.TrimSpace(line)) {
		case "":
			return def, nil
		case "y", "yes", "д", "да":
			return true, nil
		case "n", "no", "н", "нет":
			return false, nil
		default:
			p.printf("  ! ответьте да/y или нет/n\n")
		}
	}
}

func validatePort(value string) error {
	n, err := strconv.Atoi(value)
	if err != nil || n < 1 || n > 65535 {
		return fmt.Errorf("нужен порт 1..65535")
	}
	return nil
}

func validatePositiveInt(value string) error {
	n, err := strconv.Atoi(value)
	if err != nil || n <= 0 {
		return fmt.Errorf("нужно целое число больше нуля")
	}
	return nil
}

func validateLifetime(value string) error {
	n, err := strconv.Atoi(value)
	if err != nil || n < -1 || n == 0 {
		return fmt.Errorf("нужно целое число тиков (например 5) или -1")
	}
	return nil
}

func validateTickStart(value string) error {
	if _, err := time.Parse(time.RFC3339, value); err != nil {
		return fmt.Errorf("нужно время в формате RFC3339, например 2026-01-01T13:00:00Z")
	}
	return nil
}

func validateFlagRegex(value string) error {
	if value == "" {
		return fmt.Errorf("регулярное выражение не может быть пустым")
	}
	if _, err := regexp.Compile(value); err != nil {
		return fmt.Errorf("некорректный regex: %v", err)
	}
	return nil
}

func validateServices(value string) error {
	if value == "" {
		return nil
	}
	for _, item := range strings.Split(value, ",") {
		item = strings.TrimSpace(item)
		if item == "" {
			return fmt.Errorf("пустой элемент в списке сервисов")
		}
		parts := strings.SplitN(item, "=", 2)
		if len(parts) != 2 || strings.TrimSpace(parts[1]) == "" {
			return fmt.Errorf("ожидается ip:port=name")
		}
		host, port, err := net.SplitHostPort(strings.TrimSpace(parts[0]))
		if err != nil || host == "" {
			return fmt.Errorf("некорректный адрес %q: ожидается ip:port=name", parts[0])
		}
		if err := validatePort(port); err != nil {
			return fmt.Errorf("некорректный порт в %q", parts[0])
		}
	}
	return nil
}

func validateOptionalIP(value string) error {
	if value == "" {
		return nil
	}
	if net.ParseIP(value) == nil {
		return fmt.Errorf("нужен IP-адрес или пустое значение")
	}
	return nil
}

func validateOptionalCORS(value string) error {
	if value == "" {
		return nil
	}
	for _, item := range strings.Split(value, ",") {
		item = strings.TrimSpace(item)
		if item == "" {
			return fmt.Errorf("пустой элемент CORS")
		}
		u, err := url.Parse(item)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
			return fmt.Errorf("нужен origin вида http(s)://host[:port]")
		}
	}
	return nil
}

var imageTagRe = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9_.-]*$`)

func validateImageTag(value string) error {
	if !imageTagRe.MatchString(value) {
		return fmt.Errorf("тег может содержать латиницу, цифры, точку, дефис и подчёркивание")
	}
	return nil
}

func validateNonEmpty(label string) func(string) error {
	return func(value string) error {
		if strings.TrimSpace(value) == "" {
			return fmt.Errorf("%s не может быть пустым", label)
		}
		return nil
	}
}

func versionImageTag() string {
	v := strings.TrimPrefix(strings.TrimSpace(version), "v")
	if v == "" || v == "dev" {
		return defaultImageTag
	}
	if match, _ := regexp.MatchString(`^[0-9]+\.[0-9]+\.[0-9]+([-.][A-Za-z0-9.]+)?$`, v); match {
		return v
	}
	return defaultImageTag
}

func runWizard(opts wizardOptions) (*wizardResult, error) {
	if opts.In == nil {
		opts.In = os.Stdin
	}
	if opts.Out == nil {
		opts.Out = os.Stdout
	}
	p := &prompter{r: bufio.NewReader(opts.In), w: opts.Out}
	p.printf("\n  Lotus %s — мастер настройки\n", displayVersion())
	p.printf("  Он создаст конфигурацию, каталоги и запустит стек в Docker.\n\n")

	assets, err := findAssets()
	if err != nil {
		return nil, err
	}

	initialEnv := opts.ConfigPath
	if strings.TrimSpace(initialEnv) == "" {
		initialEnv = defaultEnvPath()
	}
	envAnswer, err := p.ask("Файл настроек", absPath(initialEnv), validateNonEmpty("путь"))
	if err != nil {
		return nil, err
	}
	envPath := absPath(envAnswer)
	if info, statErr := os.Stat(envPath); statErr == nil && info.IsDir() {
		return nil, fmt.Errorf("%s — это каталог, нужен путь к файлу", envPath)
	}

	cfg, existed, err := LoadConfig(envPath)
	if err != nil {
		return nil, err
	}
	// A changed, not-yet-created destination starts from a clean template.
	if envPath != absPath(initialEnv) && !existed {
		cfg = DefaultConfig()
	}

	dataDefault := cfg.Get("LOTUS_DATA_DIR")
	if strings.TrimSpace(opts.DataDir) != "" {
		dataDefault = absPath(opts.DataDir)
	}
	if dataDefault == "" {
		dataDefault = defaultDataDir()
	}
	dataAnswer, err := p.ask("Каталог данных (конфигурация, bundle, трафик)", dataDefault, validateNonEmpty("путь"))
	if err != nil {
		return nil, err
	}
	dataDir := absPath(dataAnswer)
	cfg.Set("LOTUS_DATA_DIR", dataDir)

	trafficDefault := cfg.Get("TRAFFIC_DIR_HOST")
	if trafficDefault == "" {
		trafficDefault = filepath.Join(dataDir, "traffic")
	} else {
		trafficDefault = absPath(trafficDefault)
	}
	trafficAnswer, err := p.ask("Каталог с pcap-файлами", trafficDefault, validateNonEmpty("путь"))
	if err != nil {
		return nil, err
	}
	trafficDir := absPath(trafficAnswer)
	cfg.Set("TRAFFIC_DIR_HOST", trafficDir)

	portDefault := cfg.Get("LOTUS_HTTP_PORT")
	if portDefault == "" {
		portDefault = defaultHTTPPort
	}
	port, err := p.ask("Порт веб-интерфейса", portDefault, validatePort)
	if err != nil {
		return nil, err
	}
	cfg.Set("LOTUS_HTTP_PORT", port)

	p.printf("\n  Параметры раунда\n")
	tickStart, err := p.ask("Время старта раунда (RFC3339, UTC)", cfg.Get("TICK_START"), validateTickStart)
	if err != nil {
		return nil, err
	}
	cfg.Set("TICK_START", tickStart)

	tickLength, err := p.ask("Длительность тика, мс", cfg.Get("TICK_LENGTH"), validatePositiveInt)
	if err != nil {
		return nil, err
	}
	cfg.Set("TICK_LENGTH", tickLength)

	flagRegex, err := p.ask("Regex флага", cfg.Get("FLAG_REGEX"), validateFlagRegex)
	if err != nil {
		return nil, err
	}
	cfg.Set("FLAG_REGEX", flagRegex)

	flagLifetime, err := p.ask("Время жизни флага, тиков", cfg.Get("FLAG_LIFETIME"), validateLifetime)
	if err != nil {
		return nil, err
	}
	cfg.Set("FLAG_LIFETIME", flagLifetime)

	services, err := p.ask("Карта сервисов ip:port=name,... (можно пусто)", cfg.Get("SERVICES"), validateServices)
	if err != nil {
		return nil, err
	}
	cfg.Set("SERVICES", services)

	vmIP, err := p.ask("IP VM внутри игровой сети (можно пусто)", cfg.Get("VM_IP"), validateOptionalIP)
	if err != nil {
		return nil, err
	}
	cfg.Set("VM_IP", vmIP)

	teamID, err := p.ask("ID команды для flag-id (можно пусто)", cfg.Get("TEAM_ID"), nil)
	if err != nil {
		return nil, err
	}
	cfg.Set("TEAM_ID", teamID)

	cors, err := p.ask("CORS origins через запятую (можно пусто)", cfg.Get("LOTUS_CORS_ORIGINS"), validateOptionalCORS)
	if err != nil {
		return nil, err
	}
	cfg.Set("LOTUS_CORS_ORIGINS", cors)

	p.printf("\n  Дополнительно\n")
	tagDefault := cfg.Get("LOTUS_IMAGE_TAG")
	if tagDefault == "" {
		tagDefault = defaultImageTag
	}
	// A fresh install of a versioned binary pins the matching GHCR images.
	if !existed && tagDefault == defaultImageTag {
		tagDefault = versionImageTag()
	}
	imageTag, err := p.ask("Тег образов GHCR (latest или версия, например 1.1.0)", tagDefault, validateImageTag)
	if err != nil {
		return nil, err
	}
	cfg.Set("LOTUS_IMAGE_TAG", imageTag)

	suricataEnabled := strings.TrimSpace(cfg.Get("SURICATA_DIR_HOST")) != ""
	suricataEnabled, err = p.yesNo("Включить Suricata (EVE-обогащение и алерты)?", suricataEnabled)
	if err != nil {
		return nil, err
	}
	if suricataEnabled {
		sigDefault := cfg.Get("SURICATA_DIR_HOST")
		if sigDefault == "" {
			sigDefault = filepath.Join(dataDir, "suricata")
		}
		sigAnswer, err := p.ask("Каталог Suricata (внутри будут etc, lib, log)", absPath(sigDefault), validateNonEmpty("путь"))
		if err != nil {
			return nil, err
		}
		cfg.Set("SURICATA_DIR_HOST", absPath(sigAnswer))
	} else {
		cfg.Set("SURICATA_DIR_HOST", "")
	}

	backup, err := WriteEnv(envPath, cfg)
	if err != nil {
		return nil, err
	}
	// Re-read what was persisted so the summary matches the file byte for byte.
	persisted, _, err := LoadConfig(envPath)
	if err != nil {
		return nil, err
	}
	if err := ensureRuntimeDirs(persisted, envPath, dataDir); err != nil {
		return nil, err
	}
	if _, err := prepareBundle(assets, dataDir); err != nil {
		return nil, err
	}

	result := &wizardResult{
		EnvPath:     envPath,
		DataDir:     dataDir,
		TrafficDir:  trafficDir,
		Port:        port,
		ImageTag:    imageTag,
		ComposeFile: selectComposeFile(persisted, envPath),
	}
	p.printf("\nКонфигурация сохранена: %s (0600)\n", envPath)
	if backup != "" {
		p.printf("  Резервная копия: %s\n", backup)
	}
	p.printf("  Каталог данных:  %s\n", dataDir)
	p.printf("  Каталог трафика: %s\n", trafficDir)
	p.printf("  Образы:          ghcr.io/reneget/lotus-*:%s\n", imageTag)
	if sig := persisted.Get("SURICATA_DIR_HOST"); sig != "" {
		p.printf("  Suricata:        включена (%s)\n", sig)
	} else {
		p.printf("  Suricata:        выключена\n")
	}
	p.printf("  Интерфейс:       http://localhost:%s/\n", port)

	if opts.NoStart {
		p.printf("\nЗапуск пропущен. Запустите стек командой: lotus start\n")
		return result, nil
	}
	startNow, err := p.yesNo("\nЗапустить стек сейчас (скачает образы при первом запуске)?", true)
	if err != nil {
		return nil, err
	}
	if !startNow {
		p.printf("Запустите позже: lotus start\n")
		return result, nil
	}
	p.printf("\nЗапускаю Docker Compose…\n")
	if err := startStack(envPath, dataDir, false); err != nil {
		result.StartErr = err
		p.printf("\n  ! Стек не запущен: %v\n", err)
		p.printf("  Конфигурация в порядке. Исправьте причину и выполните: lotus start\n")
		return result, nil
	}
	result.Started = true
	p.printf("\nГотово! Откройте http://localhost:%s/\n", port)
	p.printf("Полезные команды: lotus status · lotus logs · lotus update · lotus stop\n")
	return result, nil
}
