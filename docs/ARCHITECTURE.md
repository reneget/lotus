# Architecture

Lotus is a multi-service system. Each container has one job, and the only shared
state is TimescaleDB.

```
                 ┌──────────────────────────────────────────────┐
 pcap files ───► │ assembler (Go)                               │
 pcap-over-ip ─► │  • gopacket flow assembly                    │
                 │  • HTTP session tracking                     │
                 │  • compressions / decoder passes             │
                 │  • flag scanning                             │
                 └───────────────┬──────────────────────────────┘
                                 │ writes
                                 ▼
                 ┌──────────────────────────────────────────────┐
                 │ TimescaleDB                                  │
                 │  flow · flow_item · flow_index · tag ·       │
                 │  flag_id · pcap · fingerprint                │
                 └───────────────▲──────────────────────────────┘
                                 │ reads
       eve.json ───► enricher ───┤
       (Suricata)     (Go)       │
                                 ▼
                 ┌──────────────────────────────────────────────┐
                 │ api (Flask + psycopg pool)                    │
                 │  /query /flow/:id /stats /tags /overview …   │
                 └───────────────▲──────────────────────────────┘
                                 │ /api/*
                 ┌───────────────┴──────────────────────────────┐
                 │ frontend (React 18 + Vite → nginx)           │
                 └──────────────────────────────────────────────┘
```

## Services

### `assembler` (`services/go-importer`)
Reads rotating pcaps from `TRAFFIC_DIR_DOCKER`, assembles them into flows with
`gopacket`, runs decoder conversions and writes `flow`, `flow_item` and
`flow_index` rows. It watches the directory with inotify, so new captures are
picked up automatically. Optional pcap-over-IP and BPF filtering are configured
through the environment.

### `enricher` (`services/go-importer`)
Tails Suricata's `eve.json` and attaches alerts to the flows they matched. Rule
metadata (`metadata: tag <name>`) becomes a filterable tag; the signature list is
stored on the flow and rendered as an alert badge.

### `flagids` (`services/flagids`)
Optional. Scrapes and validates flag ids from a game endpoint and can tag them in
traffic. Disabled unless `FLAGID_SCRAPE` is set.

### `api` (`services/api`)
A read-only Flask API except for `POST /star`. It holds a psycopg connection
pool and exposes aggregate endpoints plus the flow query language. See the API
surface below.

### `frontend` (`frontend`)
React 18 SPA built with Vite 6 and served by nginx. nginx handles SPA history
fallback, gzip, asset caching and proxies `/api/` to `api:5000/` with the prefix
stripped.

## Data model

| Table | Purpose |
| --- | --- |
| `flow` | One assembled flow. Timescale hypertable partitioned by the time embedded in the flow id. Holds `tags`, `flags`, `flagids`, `signatures` as `jsonb`, packet counters and parent/child links. |
| `flow_item` | Individual decoded items (requests, responses, raw segments) belonging to a flow. `kind` is the decoder name, `direction` is `c`/`s`. |
| `flow_index` | Chunked UTF-8 text used for fast indexed regex search (trigram GiST). |
| `tag` | Ordered tag registry; new tags are appended automatically. |
| `flag_id` | Known flag ids and when they were seen. |
| `pcap` | Ingested capture files and their read position. |
| `fingerprint` | TCP fingerprint grouping used during assembly. |

The `lotus` PostgreSQL extension (`services/timescale/lotus`) provides helper
functions such as `fid_unpack_time` that map the UUID primary key to its
timestamp for hypertable partitioning.

## API surface

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/` | Service descriptor and endpoint list |
| `GET` | `/version` | Name and version |
| `GET` | `/health` | Liveness + database reachability (`503` when degraded) |
| `GET` | `/overview` | Dashboard counters, top tags, destinations, hourly traffic |
| `GET` | `/flags` | Distinct flags and flag ids observed in traffic |
| `POST` | `/query` | Flow search (regex, addresses, ports, time, tags, flags, flag ids) |
| `GET` | `/flow/<id>` | Full flow detail with all decoder representations |
| `GET` | `/stats` | Per-tick tag/flag counters |
| `GET` | `/tags` | Tag registry |
| `GET` | `/services` | Configured service map |
| `GET` | `/tick_info` | Round start, tick length, flag lifetime |
| `GET` | `/under_attack` | Proxied under-attack timeline (empty on failure) |
| `POST` | `/star` | Toggle the `starred` tag on a flow |
| `POST` | `/to_single_python_request` | `requests` snippet for one item |
| `GET` | `/to_python_request/<id>` | `requests` snippet for a flow |
| `GET` | `/to_pwn/<id>` | `pwntools` script for a flow |
| `GET` | `/download/?file=…` | Download a capture (traversal-guarded) |

### Query body

```json
{
  "regex_insensitive": "GET /admin",
  "ip_dst": "10.10.3.1",
  "port_dst": 8080,
  "time_from": "2024-11-30T13:00:00Z",
  "time_to": "2024-11-30T13:05:00Z",
  "tags_include": ["http"],
  "tags_exclude": ["blocked"],
  "tag_intersection_mode": "AND",
  "flags": ["FLAG{…}"],
  "flagids": ["abc123"]
}
```

## Frontend structure

```
frontend/src
├── api.ts            # RTK Query endpoints and response mapping
├── store/            # RTK store: filter, ui slices
├── components/       # Header, FlowList, Corrie, Tag, Segmented, palette…
├── pages/            # Home, FlowView, DiffView
├── index.css         # design tokens and component classes
└── tick.ts           # tick ⇄ unix-time helpers
```

The Corrie graph is lazy-loaded so the main bundle stays small. Theme is a CSS
variable switch on `html` (`dark` / `light`), persisted in `localStorage`.

## Operational notes

- TimescaleDB is the only stateful component; back up the `timescale-data`
  volume.
- All other services are stateless and can be recreated freely.
- `GET /health` is used by the API healthcheck; the frontend healthcheck hits
  the static shell.
- The API logs `under_attack` proxy failures but never fails the request.
