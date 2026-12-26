# Lotus

<p align="center">
  <img src="./assets/banner.svg" alt="Lotus — attack/defence flow analyzer" width="100%" />
</p>

<p align="center">
  <a href="./README.ru.md">Русская версия</a> ·
  <a href="./docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="./docs/CONFIGURATION.md">Configuration</a> ·
  <a href="./docs/DEVELOPMENT.md">Development</a> ·
  <a href="#security">Security</a>
</p>

<p align="center">
  <a href="https://github.com/reneget/lotus/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/reneget/lotus/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="https://github.com/reneget/lotus/releases"><img alt="Release" src="https://img.shields.io/github/v/release/reneget/lotus?color=795c11" /></a>
  <img alt="License: GPL-3.0" src="https://img.shields.io/badge/license-GPL--3.0-beb775" />
  <img alt="Frontend: React + Vite" src="https://img.shields.io/badge/frontend-React%2018%20·%20Vite%206-8eac50" />
  <img alt="API: Flask" src="https://img.shields.io/badge/api-Flask%20·%20TimescaleDB-bccccb" />
  <img alt="Ingest: Go" src="https://img.shields.io/badge/ingest-Go%20·%20gopacket-4a662f" />
</p>

**Lotus** is a self-hosted traffic analyzer built for Attack/Defence CTF
competitions. It turns the packets your services see into a searchable,
decodable, diffable timeline — so you can find the traffic that matters, replay
an attack in seconds, and keep your flags where they belong.

It is a heavily reworked fork of
[Tulip](https://github.com/OpenAttackDefenseTools/tulip), which itself descends
from [flower](https://github.com/secgroup/flower). Lotus keeps the proven ingest
pipeline and rebuilds the experience around it.

---

## Why Lotus

During an Attack/Defence round you do not need another dashboard — you need to
answer one question fast: *what just hit my service?* Lotus is built around that
loop.

- **Search the decoded payload, not the pcap.** Regex across HTTP requests,
  responses, headers and bodies, with live highlighting.
- **Follow a session end to end.** Related flows are linked through HTTP session
  tracking, so a login and the exploit that follows stay together.
- **Turn traffic into an exploit.** One click produces a ready-to-run
  `pwntools` script or a `requests` snippet for the exact flow.
- **Diff what changed.** Compare two flows or two decoder representations side
  by side to spot the payload that flipped a byte.
- **See the shape of the round.** Correlate flows over time, volume, tags and
  flags, and surface which services were under attack and when.
- **Let Suricata do the reading.** Rule metadata becomes tags; alerts are
  attached to the flows they matched.

## Features

| Area | What you get |
| --- | --- |
| **Traffic** | IPv4/IPv6 flow assembly with `gopacket`, HTTP session tracking, compressed-body decoding |
| **Search** | Case-insensitive regex over decoded data, tag include/exclude with AND/OR modes, flag and flag-id filters |
| **Analysis** | Flow diffing (plain and hex), per-decoder views, CyberChef hand-off, raw item download |
| **Export** | `pwntools` scripts and `requests` snippets generated from any flow |
| **Correlation** | Time/packet scatter, volume area chart, per-tick tag/flag bars, under-attack timeline |
| **Detection** | Suricata `eve.json` enrichment, rule metadata as tags, alert badges on flows |
| **Operations** | Environment-driven config, `/health` and `/overview` endpoints, Docker healthchecks, CI |
| **Experience** | Nothing OS-inspired interface, dark/light themes, command palette, full keyboard control, deep links |

### Interface

Lotus ships a redesigned interface built around three ideas: **one accent** (a
muted petrichor gold), **generous silence** (dot grids, hairlines, micro-labels)
and **keyboard first** (every core action has a shortcut).

<p align="center">
  <img src="./assets/banner.svg" alt="Lotus palette and identity" width="100%" />
</p>

<p align="center">
  <img src="./assets/screenshot-home.png" alt="Lotus home — flow list, search bar and keyboard reference" width="100%" />
</p>

<p align="center">
  <img src="./assets/screenshot-flow.png" alt="Flow view — decoded HTTP response, tags, flags and decoder switch" width="100%" />
</p>

Palette: `#beb775` · `#795c11` · `#8eac50` · `#bccccb` · `#4a662f`.

## Quick start

### Install in one command (Linux / Windows)

Release packages ship the `lotus` CLI with an interactive first-run **setup
wizard**. It asks for the HTTP port, pcap directory, round timing, flag regex,
service map, optional Suricata and image tag; writes a `0600` env file and
compose bundle; then pulls the release images and starts the stack.

Public release, from anywhere:

```bash
curl -fsSL https://raw.githubusercontent.com/reneget/lotus/main/install.sh | bash
```

The installer picks `.deb` on Debian/Ubuntu, `.rpm` on Fedora/RHEL,
`.pkg.tar.zst` on Arch and the Linux tarball otherwise, verifies `SHA256SUMS`, then starts `lotus setup` in the
terminal. From a checkout after `make package`, run `./install.sh`; use
`./install.sh --version v1.1.1` to fetch a specific GitHub Release (set
`GITHUB_TOKEN` for private repositories) and `./install.sh --help` for all
options.

| Release artifact (`dist/`) | Platform | Install |
| --- | --- | --- |
| `lotus_1.1.1_amd64.deb` | Debian / Ubuntu | `sudo apt install ./lotus_1.1.1_amd64.deb && sudo lotus setup` |
| `lotus-1.1.1-1.x86_64.rpm` | Fedora / RHEL | `sudo dnf install ./lotus-1.1.1-1.x86_64.rpm && sudo lotus setup` |
| `lotus-1.1.1-1-x86_64.pkg.tar.zst` | Arch Linux | `sudo pacman -U ./lotus-1.1.1-1-x86_64.pkg.tar.zst && sudo lotus setup` |
| `lotus-1.1.1-linux-amd64.tar.gz` | any Linux | unpack to `/opt/lotus`, symlink `/usr/local/bin/lotus`, then `sudo lotus setup` |
| `lotus-1.1.1-windows-amd64.zip` | Windows + Docker Desktop | unzip and run `.\lotus.exe setup` in a terminal |

`.deb`, `.rpm` and Arch packages install `/usr/bin/lotus`, the compose/schema
assets under `/usr/share/lotus` and the `lotus.service` systemd unit (for root
installs). Arch users can also rebuild with `makepkg` using the published
`PKGBUILD`.
Docker Engine and the Compose plugin are required; on Windows use Docker Desktop
with Linux containers running.

The wizard writes:

| Running as | Config | Data / compose bundle | Default traffic dir |
| --- | --- | --- | --- |
| root (`.deb`, `.rpm`, sudo) | `/etc/lotus/lotus.env` | `/var/lib/lotus` | `/var/lib/lotus/traffic` |
| regular user | `~/.config/lotus/lotus.env` | `~/.local/share/lotus` | `~/.local/share/lotus/traffic` |

Run the stack again, inspect it or update it with:

| Command | Action |
| --- | --- |
| `sudo lotus setup` (aliases `init`, `wizard`, `install`) | re-run the wizard; existing values become defaults and extra keys are kept |
| `lotus` | short overview, or starts the wizard on a first interactive launch |
| `lotus start` / `stop` / `restart` | manage the containers (volumes and data are preserved) |
| `lotus status` | compose status plus HTTP availability and UI URL |
| `lotus logs [service]` | follow logs (`api`, `assembler`, `frontend`, …) |
| `lotus update` | pull fresh images and recreate the stack |
| `lotus doctor` | check Docker, config permissions, paths, bundle and HTTP |
| `lotus config` | show the active config path and key settings |

Global flags: `--config PATH`, `--data DIR`, `--quiet` (`-q`), `--version`
(`-V`), `--help` (`-h`); `lotus setup --no-start` writes the config without
starting the stack. The wizard backs up an existing env file before editing and
preserves unknown keys. Root installs can enable autostart after setup with
`sudo systemctl enable --now lotus` (the unit waits for `/etc/lotus/lotus.env`).

Environment overrides for the CLI: `LOTUS_ENV_FILE`, `LOTUS_HOME`,
`LOTUS_ASSETS`, `LOTUS_DOCKER`, `LOTUS_DOCKER_COMPOSE`.

### From source

```bash
git clone https://github.com/reneget/lotus.git
cd lotus
cp .env.example .env          # then edit SERVICES, TICK_START, FLAG_REGEX…
docker compose up -d --build
```

Open <http://localhost:3000>. The stack is:

| Service | Role |
| --- | --- |
| `frontend` | nginx-served SPA, proxies `/api` to the API |
| `api` | Flask read API over TimescaleDB |
| `timescale` | TimescaleDB with the Lotus schema and helper extension |
| `assembler` | Go ingester — reads pcaps, builds flows, writes to the DB |
| `enricher` | Go worker — reads Suricata `eve.json`, attaches alerts |
| `flagids` | Optional flag-id scraper/validator |

### Prebuilt images

Every release publishes the six images to GitHub Container Registry, so a
deployment does not need a Go, Node or Python toolchain:

```bash
cp .env.example .env
docker compose -f docker-compose.release.yml up -d
```

Pin a version with `LOTUS_IMAGE_TAG=1.1.1` in `.env`; the default is `latest`.
Releases and their notes, `.deb`/`.rpm`/Arch/tarball/Windows zip downloads and
`install.sh` live under
[Releases](https://github.com/reneget/lotus/releases).

To ingest your own traffic, point `TRAFFIC_DIR_HOST` at a directory of rotating
captures and let the assembler watch it:

```bash
tcpdump -i eth0 -G 180 -w "traffic_%H:%M:%S.pcap" port 8080
rsync -avz root@vulnbox:/pcaps ./pcaps
# TRAFFIC_DIR_HOST=./pcaps
```

The ingester uses inotify — no cron job needed.

### Smoke test

The repository bundles a sample capture and a minimal stack:

```bash
./test.sh        # docker compose -f docker-compose-test.yml up --build
```

## Configuration

Everything is environment driven. The most important keys (full reference in
[docs/CONFIGURATION.md](./docs/CONFIGURATION.md)):

| Variable | Meaning |
| --- | --- |
| `SERVICES` | `ip:port=name,…` map used to label destinations |
| `TRAFFIC_DIR_HOST` | Host directory with pcaps (bind-mounted read-only) |
| `TICK_START` | Round start, ISO-8601 |
| `TICK_LENGTH` | Tick length in milliseconds |
| `FLAG_REGEX` | Regex used to recognise flags |
| `FLAG_LIFETIME` | Flag lifetime in ticks |
| `VISUALIZER_URL` | Optional under-attack visualizer |
| `LOTUS_HTTP_PORT` | Host port for the UI (default `3000`) |
| `LOTUS_CORS_ORIGINS` | Optional CORS allow-list when UI and API are separate origins |

Example service map:

```dotenv
SERVICES="10.10.3.1:8080=shop,10.10.3.1:9090=api,10.10.3.1:5555=saas"
```

No rebuild is needed to change the service list — restart the `api` container.

## Using the UI

| Shortcut | Action |
| --- | --- |
| `S` | Focus search |
| `J` / `K` | Next / previous flow |
| `H` / `L` | Previous / next item inside a flow |
| `W` | Scroll to the open flow |
| `X` | Star / unstar |
| `D` | Open diff view |
| `M` | Cycle decoder representation |
| `R` | Refresh |
| `A` | Select the last 5 ticks |
| `C` | Clear the time selection |
| `G` | Open the graph view |
| `I` / `O` | Toggle flag-in / flag-out filters |
| `T` | Toggle the starred filter |
| `⌘K` / `Ctrl+K` | Command palette |

Deep links encode the full search state, so a URL can be pasted into team chat
and lands on exactly the same filtered view.

## Suricata

Set `SURICATA_DIR_HOST` and run the Suricata stack:

```bash
docker compose -f docker-compose-suricata.yml up -d --build
```

For prebuilt images use `docker compose -f docker-compose-suricata.release.yml
up -d`; the `lotus setup` wizard enables Suricata interactively, creates the
`etc/`, `lib/` and `log/` subdirectories and selects this file automatically.

Tags are read from rule metadata, so a rule like:

```text
alert tcp any any -> any any (msg:"Path traversal"; content:"../";
  metadata: tag path_traversal; sid:1; rev:1;)
```

adds a `path_traversal` filter tag and flags every matching flow. See
[docs/CONFIGURATION.md](./docs/CONFIGURATION.md#suricata) for `eve.json`
trimming advice.

## Architecture

```
pcap / pcap-over-ip ──► assembler ──┐
                                    ├──► TimescaleDB ◄── api (Flask) ◄── frontend (React/nginx)
Suricata eve.json ────► enricher ───┘
```

Read [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) for the data model, the
decoder pipeline and the API surface.

## Development

- **Frontend:** `cd frontend && npm ci && npm run dev` — Vite dev server on
  `:3000` with `/api` proxied to `http://localhost:5000`.
- **API:** `cd services/api && pip install -r requirements.txt && python webservice.py`
  (needs a reachable `TIMESCALE`).
- **Ingester:** `cd services/go-importer && go build ./...`.

CI runs on every push: frontend typecheck + build, Python byte-compile, Go
build + vet. The CLI wizard has its own Go module and tests:

```bash
make test        # go test -race on tools/lotusctl
make package     # build dist/: .deb, .rpm, Arch .pkg.tar.zst, .tar.gz, Windows .zip, PKGBUILD, install.sh, SHA256SUMS
make release     # tests + vet + packages
```

`make package` needs Go 1.22+, `dpkg-deb`, `rpmbuild`, `zip`, `tar` and
`sha256sum`. Full details in [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md).

<a id="security"></a>
## Security

A Lotus instance usually holds sensitive material — captured flags, credentials,
session cookies. **Do not expose it to the public internet.** Run it on an
internal network or behind a VPN, and put authentication in front if more than
your team can reach it. See [SECURITY.md](./SECURITY.md).

## Credits and license

Lotus is a fork of [Tulip](https://github.com/OpenAttackDefenseTools/tulip) by
Team Europe, which in turn builds on
[flower](https://github.com/secgroup/flower). Original authors and contributors
are credited in [NOTICE](./NOTICE). Licensed under the GNU General Public
License v3.0 — see [LICENSE](./LICENSE).

If you build on Lotus, keep the attribution chain intact.
