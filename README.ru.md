# Lotus

<p align="center">
  <img src="./assets/banner.svg" alt="Lotus — анализатор трафика Attack/Defence" width="100%" />
</p>

<p align="center">
  <a href="./README.md">English version</a> ·
  <a href="./docs/ARCHITECTURE.md">Архитектура</a> ·
  <a href="./docs/CONFIGURATION.md">Настройка</a> ·
  <a href="./docs/DEVELOPMENT.md">Разработка</a> ·
  <a href="#безопасность">Безопасность</a>
</p>

<p align="center">
  <a href="https://github.com/reneget/lotus/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/reneget/lotus/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="https://github.com/reneget/lotus/releases"><img alt="Релиз" src="https://img.shields.io/github/v/release/reneget/lotus?color=795c11" /></a>
  <img alt="Лицензия: GPL-3.0" src="https://img.shields.io/badge/license-GPL--3.0-beb775" />
  <img alt="Frontend: React + Vite" src="https://img.shields.io/badge/frontend-React%2018%20·%20Vite%206-8eac50" />
  <img alt="API: Flask" src="https://img.shields.io/badge/api-Flask%20·%20TimescaleDB-bccccb" />
  <img alt="Ingest: Go" src="https://img.shields.io/badge/ingest-Go%20·%20gopacket-4a662f" />
</p>

**Lotus** — self-hosted анализатор трафика для соревнований Attack/Defence. Он
превращает пакеты, которые видят ваши сервисы, в удобную для поиска, разбора и
сравнения ленту — чтобы быстро находить нужный трафик, воспроизводить атаку за
секунды и не терять флаги.

Это глубокая переработка [Tulip](https://github.com/OpenAttackDefenseTools/tulip),
который, в свою очередь, вырос из
[flower](https://github.com/secgroup/flower). Lotus сохраняет проверенный
конвейер приёма трафика и полностью перестраивает работу с ним.

---

## Зачем нужен Lotus

В раунде Attack/Defence нужен не ещё один дашборд, а ответ на один вопрос:
*что только что прилетело в мой сервис?* Вокруг этого и построен Lotus.

- **Ищите по декодированным данным, а не по pcap.** Regex по HTTP-запросам,
  ответам, заголовкам и телам с подсветкой совпадений.
- **Прослеживайте сессию целиком.** Связанные потоки объединяются через
  отслеживание HTTP-сессий: логин и следующая за ним эксплуатация остаются рядом.
- **Превращайте трафик в эксплойт.** Один клик — и готов `pwntools`-скрипт или
  сниппет на `requests` для конкретного потока.
- **Сравнивайте, что изменилось.** Диф двух потоков или двух представлений
  декодера — чтобы увидеть изменённый байт.
- **Видьте картину раунда.** Корреляция по времени, объёму, тегам и флагам,
  таймлайн «под атакой» по сервисам.
- **Пусть Suricata читает за вас.** Метаданные правил становятся тегами, алерты
  прикрепляются к совпавшим потокам.

## Возможности

| Область | Что даёт |
| --- | --- |
| **Трафик** | Сборка потоков IPv4/IPv6 на `gopacket`, HTTP-сессии, декодирование сжатых тел |
| **Поиск** | Regex без учёта регистра, include/exclude тегов с режимами AND/OR, фильтры по флагам и flag-id |
| **Анализ** | Диф потоков (plain и hex), представления декодеров, передача в CyberChef, скачивание элементов |
| **Экспорт** | Генерация `pwntools`-скриптов и `requests`-сниппетов из любого потока |
| **Корреляция** | Scatter по времени/пакетам, график объёма, столбцы тегов/флагов, таймлайн атак |
| **Детект** | Обогащение из Suricata `eve.json`, метаданные правил как теги, бейджи алертов |
| **Эксплуатация** | Конфиг через переменные окружения, эндпоинты `/health` и `/overview`, healthcheck'и, CI |
| **Интерфейс** | Вдохновлён Nothing OS, тёмная/светлая темы, палитра команд, управление с клавиатуры, deep links |

### Интерфейс

Интерфейс построен на трёх принципах: **один акцент** (приглушённое золото
petrichor), **тишина** (сетки точек, тонкие линии, микроподписи) и
**клавиатура прежде всего** (у каждого ключевого действия есть шорткат).

<p align="center">
  <img src="./assets/screenshot-home.png" alt="Главная Lotus — список потоков, поиск и шпаргалка по клавишам" width="100%" />
</p>

<p align="center">
  <img src="./assets/screenshot-flow.png" alt="Просмотр потока — декодированный HTTP-ответ, теги, флаги и переключатель декодеров" width="100%" />
</p>

Палитра: `#beb775` · `#795c11` · `#8eac50` · `#bccccb` · `#4a662f`.

## Быстрый старт

### Установка одной командой (Linux / Windows)

В релизных пакетах есть CLI `lotus` с интерактивным **мастером первой
настройки**. Он спросит порт веб-интерфейса, каталог с pcap, параметры раунда,
regex флага, карту сервисов, необходимость Suricata и тег образов; запишет
`0600`-конфиг и compose-bundle; затем скачает релизные образы и запустит стек.

Публичный релиз, из любого каталога:

```bash
curl -fsSL https://raw.githubusercontent.com/reneget/lotus/main/install.sh | bash
```

Установщик выберет `.deb` на Debian/Ubuntu, `.rpm` на Fedora/RHEL,
`.pkg.tar.zst` на Arch, иначе Linux tar.gz, проверит `SHA256SUMS` и запустит `lotus setup` в терминале. Из
репозитория после `make package` достаточно `./install.sh`; конкретную версию
можно указать как `./install.sh --version v1.1.1` (для приватного репозитория
задайте `GITHUB_TOKEN`), все опции — в `./install.sh --help`.

| Артефакт релиза (`dist/`) | Платформа | Установка |
| --- | --- | --- |
| `lotus_1.1.1_amd64.deb` | Debian / Ubuntu | `sudo apt install ./lotus_1.1.1_amd64.deb && sudo lotus setup` |
| `lotus-1.1.1-1.x86_64.rpm` | Fedora / RHEL | `sudo dnf install ./lotus-1.1.1-1.x86_64.rpm && sudo lotus setup` |
| `lotus-1.1.1-1-x86_64.pkg.tar.zst` | Arch Linux | `sudo pacman -U ./lotus-1.1.1-1-x86_64.pkg.tar.zst && sudo lotus setup` |
| `lotus-1.1.1-linux-amd64.tar.gz` | любой Linux | распакуйте в `/opt/lotus`, создайте ссылку `/usr/local/bin/lotus`, затем `sudo lotus setup` |
| `lotus-1.1.1-windows-amd64.zip` | Windows + Docker Desktop | распакуйте и выполните `.\lotus.exe setup` в терминале |

`.deb`, `.rpm` и Arch-пакеты ставят `/usr/bin/lotus`, compose/schema-файлы в
`/usr/share/lotus` и systemd-юнит `lotus.service` (для установки от root). Для
Arch также публикуется `PKGBUILD` — можно пересобрать через `makepkg`.
Нужны Docker Engine и Compose plugin; на Windows — запущенный Docker Desktop
с Linux-контейнерами.

Мастер создаёт:

| От кого запущен | Конфиг | Данные / compose bundle | Каталог трафика по умолчанию |
| --- | --- | --- | --- |
| root (`.deb`, `.rpm`, sudo) | `/etc/lotus/lotus.env` | `/var/lib/lotus` | `/var/lib/lotus/traffic` |
| обычный пользователь | `~/.config/lotus/lotus.env` | `~/.local/share/lotus` | `~/.local/share/lotus/traffic` |

Повторный запуск, управление и обновление:

| Команда | Действие |
| --- | --- |
| `sudo lotus setup` (алиасы `init`, `wizard`, `install`) | повторный мастер; текущие значения становятся значениями по умолчанию, лишние ключи сохраняются |
| `lotus` | краткая сводка; при первом интерактивном запуске без конфига открывает мастер |
| `lotus start` / `stop` / `restart` | управление контейнерами (данные и тома сохраняются) |
| `lotus status` | статус compose, доступность HTTP и адрес UI |
| `lotus logs [сервис]` | логи с follow (`api`, `assembler`, `frontend`, …) |
| `lotus update` | скачать свежие образы и пересоздать стек |
| `lotus doctor` | проверка Docker, прав на конфиг, путей, bundle и HTTP |
| `lotus config` | показать активный конфиг и основные параметры |

Глобальные флаги: `--config PATH`, `--data DIR`, `--quiet` (`-q`), `--version`
(`-V`), `--help` (`-h`); `lotus setup --no-start` только сохраняет настройки.
Перед изменением существующего env-файла мастер делает резервную копию и
сохраняет неизвестные ключи. Для автозапуска после настройки от root:
`sudo systemctl enable --now lotus` (юнит ждёт появления
`/etc/lotus/lotus.env`).

Переменные окружения CLI: `LOTUS_ENV_FILE`, `LOTUS_HOME`, `LOTUS_ASSETS`,
`LOTUS_DOCKER`, `LOTUS_DOCKER_COMPOSE`.

### Из исходников

```bash
git clone https://github.com/reneget/lotus.git
cd lotus
cp .env.example .env          # задайте SERVICES, TICK_START, FLAG_REGEX…
docker compose up -d --build
```

Откройте <http://localhost:3000>. Состав стека:

| Сервис | Роль |
| --- | --- |
| `frontend` | SPA под nginx, проксирует `/api` в API |
| `api` | Read-API на Flask поверх TimescaleDB |
| `timescale` | TimescaleDB со схемой Lotus и вспомогательным расширением |
| `assembler` | Go-ингестор: читает pcaps, собирает потоки, пишет в БД |
| `enricher` | Go-воркер: читает Suricata `eve.json`, прикрепляет алерты |
| `flagids` | Опциональный скрапер/валидатор flag-id |

### Готовые образы

Каждый релиз публикует шесть образов в GitHub Container Registry, поэтому для
развёртывания не нужны Go, Node и Python:

```bash
cp .env.example .env
docker compose -f docker-compose.release.yml up -d
```

Версия фиксируется через `LOTUS_IMAGE_TAG=1.1.1` в `.env`, по умолчанию —
`latest`. Релизы, их описания, пакеты `.deb`/`.rpm`/Arch/tar.gz/Windows zip и
`install.sh` — в разделе
[Releases](https://github.com/reneget/lotus/releases).

Чтобы принимать свой трафик, укажите `TRAFFIC_DIR_HOST` на каталог с
ротирующимися дампами:

```bash
tcpdump -i eth0 -G 180 -w "traffic_%H:%M:%S.pcap" port 8080
rsync -avz root@vulnbox:/pcaps ./pcaps
# TRAFFIC_DIR_HOST=./pcaps
```

Ингестор использует inotify — cron не нужен.

### Smoke-тест

В репозитории есть пример дампа и минимальный стек:

```bash
./test.sh        # docker compose -f docker-compose-test.yml up --build
```

## Настройка

Всё задаётся переменными окружения. Ключевые параметры (полный справочник —
[docs/CONFIGURATION.md](./docs/CONFIGURATION.md)):

| Переменная | Назначение |
| --- | --- |
| `SERVICES` | Карта `ip:port=name,…` для подписи назначений |
| `TRAFFIC_DIR_HOST` | Каталог с pcaps на хосте (монтируется read-only) |
| `TICK_START` | Начало раунда, ISO-8601 |
| `TICK_LENGTH` | Длина тика в миллисекундах |
| `FLAG_REGEX` | Regex для распознавания флагов |
| `FLAG_LIFETIME` | Время жизни флага в тиках |
| `VISUALIZER_URL` | Опциональный визуализатор атак |
| `LOTUS_HTTP_PORT` | Порт UI на хосте (по умолчанию `3000`) |
| `LOTUS_CORS_ORIGINS` | CORS allow-list, если UI и API на разных origin |

Пример карты сервисов:

```dotenv
SERVICES="10.10.3.1:8080=shop,10.10.3.1:9090=api,10.10.3.1:5555=saas"
```

Менять список сервисов можно без пересборки — достаточно перезапустить
контейнер `api`.

## Горячие клавиши

| Клавиша | Действие |
| --- | --- |
| `S` | Фокус в поиск |
| `J` / `K` | Следующий / предыдущий поток |
| `H` / `L` | Предыдущий / следующий элемент потока |
| `W` | Перейти к открытому потоку |
| `X` | Добавить / убрать звезду |
| `D` | Открыть диф |
| `M` | Сменить представление декодера |
| `R` | Обновить |
| `A` | Выбрать последние 5 тиков |
| `C` | Сбросить выбор времени |
| `G` | Открыть граф |
| `I` / `O` | Фильтр flag-in / flag-out |
| `T` | Фильтр избранных |
| `⌘K` / `Ctrl+K` | Палитра команд |

Deep links кодируют всё состояние поиска: ссылку можно кинуть в чат команды и
получить ровно тот же отфильтрованный вид.

## Suricata

Задайте `SURICATA_DIR_HOST` и запустите стек с Suricata:

```bash
docker compose -f docker-compose-suricata.yml up -d --build
```

Для готовых образов используйте
`docker compose -f docker-compose-suricata.release.yml up -d`; мастер
`lotus setup` включает Suricata интерактивно, создаёт подкаталоги `etc/`,
`lib/`, `log/` и сам выбирает этот файл.

Теги берутся из метаданных правила, поэтому правило вида:

```text
alert tcp any any -> any any (msg:"Path traversal"; content:"../";
  metadata: tag path_traversal; sid:1; rev:1;)
```

добавит тег `path_traversal` и отметит все совпавшие потоки. Советы по
урезанию `eve.json` — в
[docs/CONFIGURATION.md](./docs/CONFIGURATION.md#suricata).

## Архитектура

```
pcap / pcap-over-ip ──► assembler ──┐
                                    ├──► TimescaleDB ◄── api (Flask) ◄── frontend (React/nginx)
Suricata eve.json ────► enricher ───┘
```

Модель данных, конвейер декодеров и поверхность API описаны в
[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md).

## Разработка

- **Frontend:** `cd frontend && npm ci && npm run dev` — Vite на `:3000`,
  `/api` проксируется на `http://localhost:5000`.
- **API:** `cd services/api && pip install -r requirements.txt && python webservice.py`
  (нужен доступный `TIMESCALE`).
- **Ingester:** `cd services/go-importer && go build ./...`.

CI на каждый push: typecheck + сборка фронтенда, byte-compile Python, сборка и
`go vet`. У мастера установки свой Go-модуль и тесты:

```bash
make test        # go test -race для tools/lotusctl
make package     # собрать в dist/: .deb, .rpm, Arch .pkg.tar.zst, .tar.gz, Windows .zip, PKGBUILD, install.sh, SHA256SUMS
make release     # тесты + vet + пакеты
```

Для `make package` нужны Go 1.22+, `dpkg-deb`, `rpmbuild`, `zip`, `tar` и
`sha256sum`. Подробности — в [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md).

<a id="безопасность"></a>
## Безопасность

Экземпляр Lotus обычно содержит чувствительные данные — похищенные флаги, учётные
данные, cookie сессий. **Не выставляйте его в публичный интернет.** Запускайте во
внутренней сети или за VPN; если доступ есть у кого-то, кроме вашей команды,
поставьте аутентификацию. См. [SECURITY.md](./SECURITY.md).

## Авторы и лицензия

Lotus — форк [Tulip](https://github.com/OpenAttackDefenseTools/tulip) команды
Team Europe, который основан на
[flower](https://github.com/secgroup/flower). Авторы и контрибьюторы перечислены
в [NOTICE](./NOTICE). Лицензия — GNU General Public License v3.0, см.
[LICENSE](./LICENSE).

Если вы строите что-то на Lotus, сохраняйте цепочку атрибуции.
