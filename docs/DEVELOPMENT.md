# Development

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Docker + Compose | recent | for the full stack |
| Node.js | ≥ 20 (22 recommended) | frontend |
| Python | ≥ 3.10 | API |
| Go | ≥ 1.23 | ingester |
| libpcap headers | system package | required by `gopacket/pcap` |

On Debian/Ubuntu:

```bash
sudo apt-get install -y libpcap-dev
```

## Repository layout

```
.
├── docker-compose.yml             # main stack
├── docker-compose-suricata.yml    # + Suricata
├── docker-compose-test.yml        # bundled smoke test
├── docs/                          # architecture / configuration / dev
├── frontend/                      # React 18 + Vite 6 SPA
│   ├── nginx.conf                 # production server config
│   └── Dockerfile-frontend        # multi-stage build
├── services/
│   ├── api/                       # Flask read API
│   ├── flagids/                   # flag-id scraper
│   ├── go-importer/               # assembler + enricher (Go)
│   ├── schema/                    # SQL schema
│   ├── timescale/                 # PostgreSQL extension + image
│   └── test_pcap/                 # sample capture
└── shared/                        # shared Go helpers
```

## Frontend

```bash
cd frontend
npm ci
npm run dev        # http://localhost:3000, /api → http://localhost:5000
npm run typecheck
npm run build      # production bundle in dist/
```

The dev server proxies `/api` to `API_SERVER_ENDPOINT` (default
`http://localhost:5000`). Set it if the API runs elsewhere:

```bash
API_SERVER_ENDPOINT=http://127.0.0.1:5001/ npm run dev
```

### Design system

Tokens live in `frontend/src/index.css` and `frontend/tailwind.config.js`.
Component classes (`.panel`, `.btn`, `.input`, `.micro`, `.kbd`, `.chip`) are
defined in the `@layer components` block. Prefer those over ad-hoc utility
soup so the Nothing OS look stays consistent.

## API

```bash
cd services/api
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt

export TIMESCALE="postgres://lotus@localhost:5432/lotus"
python webservice.py     # http://localhost:5000
```

The service expects a reachable TimescaleDB with the Lotus schema. Run it
against the compose stack by publishing the port:

```bash
docker compose up -d timescale
docker compose run --rm -p 5000:5000 api
```

Quick syntax check without dependencies:

```bash
python -m compileall -q services/api
```

## Ingester

```bash
cd services/go-importer
go build ./...
go vet ./...
```

`go build` needs `libpcap` headers because of the `pcap` package. The two
binaries are `assembler` and `enricher`, built by their Dockerfiles.

## Running the stack

```bash
cp .env.example .env
docker compose up -d --build
docker compose logs -f api
```

Smoke test with the bundled capture:

```bash
./test.sh
```

## CI

`.github/workflows/ci.yml` runs three jobs on push and pull request:

1. **Frontend** — `npm ci`, `npm run typecheck`, `npm run build`
2. **API** — `python -m compileall -q services/api`
3. **Go** — `go build ./...`, `go vet ./...`

All jobs must be green before merging.

## Adding an API endpoint

1. Add the query/aggregation in `services/api/database.py`.
2. Expose it in `services/api/webservice.py` using `return_json_response`.
   Wrap database calls so failures return a JSON error instead of a stack trace.
3. Add the RTK Query endpoint and types in `frontend/src/api.ts` and
   `frontend/src/types.ts`.
4. Consume it in a page/component.
5. Run the frontend build and the Python byte-compile.

## Adding a decoder

Decoders live in `services/go-importer`. They emit additional `flow_item` rows
with a new `kind`; the UI automatically exposes every observed `kind` as a
representation tab. No frontend change is required.

## Conventions

- Keep the service list and all tunables in the environment, not in code.
- Do not publish the API or database ports; only the frontend should be
  reachable.
- Schema changes go through `services/schema/schema.sql`; note that the
  hypertable partitioning depends on `fid_unpack_time`.
- Preserve upstream attribution (see `NOTICE`).
