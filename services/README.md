# Services

The backend is split into small single-purpose containers. Each has its own
directory here and its own Docker image.

| Directory | Role |
| --- | --- |
| `api/` | Flask read API over TimescaleDB |
| `go-importer/` | Go ingester: `assembler` (pcaps → flows) and `enricher` (Suricata `eve.json` → alerts) |
| `flagids/` | Optional flag-id scraper and validator |
| `timescale/` | PostgreSQL extension and TimescaleDB image |
| `schema/` | SQL schema and helper functions |
| `test_pcap/` | Sample capture used by the smoke-test stack |

## Documentation

- [Architecture](../docs/ARCHITECTURE.md) — the data flow and API surface.
- [Configuration](../docs/CONFIGURATION.md) — every environment variable.
- [Development](../docs/DEVELOPMENT.md) — local setup and adding endpoints.

## Quick reference

- The API is reachable at `http://api:5000` inside the Docker network and is
  proxied by the frontend at `/api/*`.
- `GET /health` reports database reachability; it is used by the container
  healthcheck.
- The only stateful service is `timescale`; everything else can be recreated.
