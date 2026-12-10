# Configuration

Lotus is configured entirely through environment variables. Copy
`.env.example` to `.env` and edit it; `docker compose` reads `.env`
automatically.

```bash
cp .env.example .env
```

## Core

| Variable | Default | Description |
| --- | --- | --- |
| `LOTUS_HTTP_PORT` | `3000` | Host port for the web UI |
| `TIMESCALE` | `postgres://lotus@timescale:5432/lotus` | Connection string for the API and workers |
| `SERVICES` | *(empty)* | `ip:port=name` map, comma separated |
| `LOTUS_CORS_ORIGINS` | *(empty)* | Comma-separated allow-list for cross-origin API use |
| `LOTUS_TRAFFIC_DIR` | `/traffic` | Container path the API reads capture files from |
| `VISUALIZER_URL` | *(empty)* | Optional under-attack visualizer base URL |

### `SERVICES`

Destinations are labelled using this map:

```dotenv
SERVICES="10.10.3.1:8080=shop,10.10.3.1:9090=api"
```

The parser is intentionally forgiving: malformed entries are skipped rather than
crashing the API. `VM_IP` adds a catch-all `other` service for unmatched
destinations.

Changing `SERVICES` requires only a restart of the `api` container:

```bash
docker compose up -d --force-recreate api
```

## Game timing

| Variable | Default | Description |
| --- | --- | --- |
| `TICK_START` | `2024-11-30T13:00:00Z` | Round start, ISO-8601 |
| `TICK_LENGTH` | `180000` | Tick length in milliseconds |
| `FLAG_LIFETIME` | `5` | Flag lifetime in ticks |
| `FLAG_REGEX` | `[A-Z0-9]{31}=` | Regex used to recognise flags |
| `VM_IP` | *(empty)* | Game-network VM IP for the catch-all service |
| `TEAM_ID` | *(empty)* | Your team id, used by flag-id scraping/validation |

The frontend derives the current tick from `TICK_START` and `TICK_LENGTH`.

## Traffic ingest

| Variable | Default | Description |
| --- | --- | --- |
| `TRAFFIC_DIR_HOST` | `./services/test_pcap` | Host directory with pcaps |
| `TRAFFIC_DIR_DOCKER` | `/traffic` | Container mount point |
| `BPF` | *(empty)* | BPF filter expression for capture |
| `PCAP_OVER_IP` | *(empty)* | pcap-over-IP endpoints, comma separated |
| `DUMP_PCAPS` | *(empty)* | Directory to dump reassembled pcaps into |
| `DUMP_PCAPS_INTERVAL` | `1m` | Dump rotation interval |
| `DUMP_PCAPS_FILENAME` | `2006-01-02_15-04-05.pcap` | strftime filename pattern |

Typical flow:

1. Run a rotating sniffer on the vulnbox:
   ```bash
   tcpdump -i eth0 -G 180 -w "traffic_%H:%M:%S.pcap" port 8080
   ```
2. `rsync` completed captures to the Lotus host.
3. Point `TRAFFIC_DIR_HOST` at that directory.

The assembler watches the directory with inotify.

## Flag ids

| Variable | Default | Description |
| --- | --- | --- |
| `FLAGID_SCRAPE` | *(empty)* | Enable flag-id scraping |
| `FLAGID_SCAN` | *(empty)* | Tag observed flag ids in traffic |
| `FLAGID_ENDPOINT` | *(empty)* | Game endpoint returning `flagids.json` |
| `FLAGID_SCRAPE` | *(empty)* | Any non-empty value enables the worker |

`FLAGID_SCAN` does nothing unless scraping is enabled.

## Flag validator

Optional fake-flag detection used by some game frameworks.

| Variable | Default | Description |
| --- | --- | --- |
| `FLAG_VALIDATOR_TYPE` | *(empty)* | One of `faust`, `enowars`, `eno`, `itad` |
| `FLAG_VALIDATOR_TEAM` | *(empty)* | Your team id, if the validator needs it |

<a id="suricata"></a>
## Suricata

Set `SURICATA_DIR_HOST` and start the Suricata stack:

```bash
docker compose -f docker-compose-suricata.yml up -d --build
```

Create the directory layout and a test rule:

```bash
. ./.env
mkdir -p "${SURICATA_DIR_HOST}"/{etc,lib/rules,log}
echo 'alert tcp any any -> any any (msg:"404"; http.stat_code; content:"404"; metadata: tag notfound; sid:4; rev:1;)' \
  >> "${SURICATA_DIR_HOST}"/lib/rules/suricata.rules
```

### Tags from metadata

Any `metadata: tag <name>` in a rule becomes a filter tag. Once the rule fires,
the tag appears in the UI and every matching flow is badged.

### Keeping `eve.json` small

Disable unused EVE types. A minimal alert-only config:

```yaml
- eve-log:
    enabled: yes
    filetype: regular
    filename: eve.json
    pcap-file: false
    community-id: false
    types:
      - alert:
          metadata: yes
          tagged-packets: yes
```

### Changing rules

After renaming rules or changing sids, remove old logs
(`rm "${SURICATA_DIR_HOST}"/log/*`) and restart the containers. Otherwise old
signatures are re-read into the database.

## Ports

| Container | Internal | Published |
| --- | --- | --- |
| `frontend` | `3000` | `${LOTUS_HTTP_PORT:-3000}` |
| `api` | `5000` | not published |
| `timescale` | `5432` | not published |

Publish only the frontend. The API and database stay on the internal Docker
network.

## Healthchecks

- `timescale`: `pg_isready`
- `api`: `GET /health` (fails when the database is unreachable)
- `frontend`: static shell probe

`docker compose ps` shows health; `docker compose ps --format json` is useful in
scripts.
