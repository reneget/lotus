package main

import (
	"errors"
	"fmt"
	"io"
	"os"
	"strings"
)

type cliOptions struct {
	cmd     string
	args    []string
	config  string
	data    string
	noStart bool
	quiet   bool
	help    bool
	version bool
}

func displayVersion() string {
	return strings.TrimPrefix(strings.TrimSpace(version), "v")
}

func usage() string {
	envDefault := defaultEnvPath()
	return fmt.Sprintf(`Lotus — анализатор трафика для Attack/Defence.

Использование:
  lotus [команда] [флаги]

Команды:
  setup | init | wizard   мастер первой настройки: .env, каталоги и запуск Docker Compose
                          (алиас: install)
  start | up              запустить стек
  stop | down             остановить контейнеры (данные сохраняются)
  restart                 пересоздать контейнеры с текущим .env
  status | ps             состояние контейнеров и доступность веб-интерфейса
  logs [сервис]           логи стека (tail 200 + follow)
  update | upgrade        скачать свежие образы и пересоздать стек
  doctor | check          диагностика Docker, файлов, каталогов и HTTP
  config | env            показать путь к настройкам и основные параметры
  version | --version     версия
  help | --help           эта справка

Флаги:
  --config PATH           файл настроек (сейчас: %s)
  --data DIR              каталог данных (setup; переопределение для runtime-команд)
  --no-start              setup: сохранить настройки, но не запускать стек
  -q, --quiet             меньше вывода (удобно для systemd/скриптов)
  -h, --help              справка
  -V, --version           версия

Без аргументов: если настройки ещё нет и терминал интерактивен, запускается
мастер; если настройки есть — краткая сводка и подсказка по командам.

Примеры:
  sudo lotus setup                  # первая установка из .deb/.rpm
  lotus                             # краткая сводка
  lotus start                       # запуск после настройки
  lotus logs api                    # логи API
  lotus update                      # обновление образов

Переменные окружения:
  LOTUS_ENV_FILE, LOTUS_HOME, LOTUS_ASSETS, LOTUS_DOCKER, LOTUS_DOCKER_COMPOSE
`, envDefault)
}

func parseArgs(argv []string) (cliOptions, error) {
	var opt cliOptions
	nextValue := func(i *int, flag string) (string, error) {
		if *i+1 >= len(argv) {
			return "", fmt.Errorf("флаг %s требует значение", flag)
		}
		(*i)++
		return argv[*i], nil
	}
	for i := 0; i < len(argv); i++ {
		arg := argv[i]
		switch {
		case arg == "--":
			opt.args = append(opt.args, argv[i+1:]...)
			i = len(argv)
		case arg == "--config" || arg == "-config":
			value, err := nextValue(&i, arg)
			if err != nil {
				return opt, err
			}
			opt.config = value
		case strings.HasPrefix(arg, "--config="):
			opt.config = strings.TrimPrefix(arg, "--config=")
		case arg == "--data":
			value, err := nextValue(&i, arg)
			if err != nil {
				return opt, err
			}
			opt.data = value
		case strings.HasPrefix(arg, "--data="):
			opt.data = strings.TrimPrefix(arg, "--data=")
		case arg == "--no-start":
			opt.noStart = true
		case arg == "--quiet" || arg == "-q":
			opt.quiet = true
		case arg == "--help" || arg == "-help" || arg == "-h":
			opt.help = true
		case arg == "--version" || arg == "-version" || arg == "-V":
			opt.version = true
		case strings.HasPrefix(arg, "-"):
			return opt, fmt.Errorf("неизвестный флаг %s", arg)
		default:
			if opt.cmd == "" {
				opt.cmd = arg
			} else {
				opt.args = append(opt.args, arg)
			}
		}
	}
	return opt, nil
}

func isTerminal(r io.Reader) bool {
	f, ok := r.(*os.File)
	if !ok {
		return false
	}
	info, err := f.Stat()
	return err == nil && info.Mode()&os.ModeCharDevice != 0
}

func resolveConfigArg(opt cliOptions) string {
	if strings.TrimSpace(opt.config) != "" {
		return absPath(opt.config)
	}
	return defaultEnvPath()
}

func printOverview(cfg *Config, envPath string) {
	dataDir := resolveDataDir("", envPath, cfg)
	port := cfg.Get("LOTUS_HTTP_PORT")
	if port == "" {
		port = defaultHTTPPort
	}
	fmt.Printf("Lotus %s\n", displayVersion())
	fmt.Printf("  Конфигурация: %s\n", envPath)
	fmt.Printf("  Каталог данных: %s\n", dataDir)
	fmt.Printf("  Интерфейс: http://localhost:%s/\n", port)
	fmt.Printf("  Образы: %s\n", cfg.Get("LOTUS_IMAGE_TAG"))
	fmt.Printf("  Compose: %s\n", selectComposeFile(cfg, envPath))
	fmt.Println("\nКоманды: lotus start · lotus status · lotus logs · lotus update · lotus setup")
}

func requireNoArgs(opt cliOptions, command string) error {
	if len(opt.args) > 0 {
		return fmt.Errorf("команда %s не принимает аргументы: %s", command, strings.Join(opt.args, " "))
	}
	return nil
}

func runCLI(argv []string, in io.Reader, out io.Writer) int {
	opt, err := parseArgs(argv)
	if err != nil {
		fmt.Fprintf(os.Stderr, "lotus: %v\n", err)
		fmt.Fprintln(os.Stderr, "Подсказка: lotus help")
		return 2
	}
	if opt.version {
		fmt.Fprintf(out, "lotus %s\n", displayVersion())
		return 0
	}
	if opt.help {
		fmt.Fprint(out, usage())
		return 0
	}
	envPath := resolveConfigArg(opt)
	cmd := strings.ToLower(opt.cmd)

	if cmd == "" {
		cfg, exists, err := LoadConfig(envPath)
		if err != nil {
			fmt.Fprintf(os.Stderr, "lotus: %v\n", err)
			return 1
		}
		if !exists {
			if isTerminal(in) {
				opt.cmd = "setup"
			} else {
				fmt.Fprintf(os.Stderr, "lotus: конфигурация не найдена: %s\nЗапустите `lotus setup` в терминале.\n", envPath)
				return 1
			}
		} else {
			printOverview(cfg, envPath)
			return 0
		}
	}

	fail := func(err error) int {
		fmt.Fprintf(os.Stderr, "lotus: %v\n", err)
		return 1
	}

	switch cmd {
	case "setup", "init", "wizard", "install":
		if err := requireNoArgs(opt, cmd); err != nil {
			return fail(err)
		}
		configForWizard := opt.config
		if configForWizard == "" {
			configForWizard = envPath
		}
		result, err := runWizard(wizardOptions{
			ConfigPath: configForWizard,
			DataDir:    opt.data,
			NoStart:    opt.noStart,
			In:         in,
			Out:        out,
		})
		if err != nil {
			return fail(err)
		}
		if result != nil && result.StartErr != nil {
			return 1
		}
		return 0

	case "start", "up":
		if err := requireNoArgs(opt, cmd); err != nil {
			return fail(err)
		}
		if err := startStack(envPath, opt.data, opt.quiet); err != nil {
			return fail(err)
		}
		if !opt.quiet {
			if cfg, _, err := LoadConfig(envPath); err == nil {
				port := cfg.Get("LOTUS_HTTP_PORT")
				if port == "" {
					port = defaultHTTPPort
				}
				fmt.Printf("Lotus запущен: http://localhost:%s/\n", port)
			}
		}
		return 0

	case "stop", "down":
		if err := requireNoArgs(opt, cmd); err != nil {
			return fail(err)
		}
		if err := stopStack(envPath, opt.data, opt.quiet); err != nil {
			return fail(err)
		}
		if !opt.quiet {
			fmt.Println("Lotus остановлен; данные и тома сохранены.")
		}
		return 0

	case "restart":
		if err := requireNoArgs(opt, cmd); err != nil {
			return fail(err)
		}
		if err := restartStack(envPath, opt.data, opt.quiet); err != nil {
			return fail(err)
		}
		if !opt.quiet {
			fmt.Println("Lotus пересоздан.")
		}
		return 0

	case "status", "ps":
		if err := requireNoArgs(opt, cmd); err != nil {
			return fail(err)
		}
		if err := statusStack(envPath, opt.data, opt.quiet); err != nil {
			return fail(err)
		}
		return 0

	case "logs":
		if len(opt.args) > 1 {
			return fail(errors.New("использование: lotus logs [сервис]"))
		}
		service := ""
		if len(opt.args) == 1 {
			service = opt.args[0]
		}
		if err := logsStack(envPath, opt.data, service); err != nil {
			return fail(err)
		}
		return 0

	case "update", "upgrade":
		if err := requireNoArgs(opt, cmd); err != nil {
			return fail(err)
		}
		if err := updateStack(envPath, opt.data, opt.quiet); err != nil {
			return fail(err)
		}
		if !opt.quiet {
			fmt.Println("Образы обновлены, стек пересоздан.")
		}
		return 0

	case "doctor", "check":
		if err := requireNoArgs(opt, cmd); err != nil {
			return fail(err)
		}
		return runDoctor(envPath, opt.data)

	case "config", "env":
		if err := requireNoArgs(opt, cmd); err != nil {
			return fail(err)
		}
		cfg, exists, err := LoadConfig(envPath)
		if err != nil {
			return fail(err)
		}
		if !exists {
			return fail(fmt.Errorf("конфигурация не найдена: %s (запустите `lotus setup`)", envPath))
		}
		printOverview(cfg, envPath)
		return 0

	case "version":
		fmt.Fprintf(out, "lotus %s\n", displayVersion())
		return 0

	case "help":
		fmt.Fprint(out, usage())
		return 0

	default:
		fmt.Fprintf(os.Stderr, "lotus: неизвестная команда %q\n\n", opt.cmd)
		fmt.Fprint(os.Stderr, usage())
		return 2
	}
}

func main() {
	os.Exit(runCLI(os.Args[1:], os.Stdin, os.Stdout))
}
