# Contributing to Lotus

Thanks for taking the time to look at Lotus. It is a small project, so the
process is deliberately short.

## Before you start

- **Bugs and features** — open an issue first for anything that changes
  behaviour or touches the database schema. A quick agreement beats a rejected
  pull request.
- **Security problems** — do **not** open a public issue. Follow
  [SECURITY.md](./SECURITY.md) instead.

## Development setup

Everything runs in Docker; the only host requirements are Docker and Docker
Compose v2.

```bash
git clone https://github.com/reneget/lotus.git
cd lotus
cp .env.example .env
./dev.sh            # docker compose up -d --build, then follows the API logs
```

For frontend-only work there is a faster loop:

```bash
cd frontend
npm ci
npm run dev         # Vite dev server on :5173, proxying /api to :5000
```

`docs/DEVELOPMENT.md` documents the layout of the services, the test capture
and the smoke test (`./test.sh`).

## What a pull request should contain

1. **One change per PR.** A dependency bump and a refactor in the same branch is
   two PRs fighting over review attention.
2. **A reason.** Explain the problem, not only the diff. If it fixes an issue,
   link it.
3. **Passing checks.** The CI workflow runs the frontend type-check and build,
   byte-compiles the API, builds the Go services and builds every container
   image. Run the relevant parts locally before pushing:

   ```bash
   (cd frontend && npm run typecheck && npm run build)
   python -m compileall -q services/api
   (cd services/go-importer && go build ./... && go vet ./...)
   ```

4. **Screenshots** for anything visual. A before/after pair is worth more than a
   paragraph.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/) — the release notes
are generated from them.

```
feat(frontend): add a decoder for protobuf bodies
fix(api): return 404 instead of 500 for an unknown flow id
docs: document the SERVICES map
chore(deps): bump gopacket to 1.8.1
```

Scopes in use: `frontend`, `api`, `ingest`, `enricher`, `flagids`, `schema`,
`deps`, `ci`, `docs`.

## Style

- **Frontend** — TypeScript, React function components, Tailwind utility classes
  with the tokens in `frontend/src/index.css`. No new colours: the palette is
  fixed (see the README) and the design is deliberately sparse.
- **API** — Flask blueprints under `services/api/webservice`, SQL in the
  `services/schema` files, no ORM.
- **Go** — standard `gofmt`; return wrapped errors (`fmt.Errorf("...: %w", err)`).

Keep the diff readable: match the surrounding code rather than reformatting it.

## License

By contributing you agree that your work is distributed under the
[GNU General Public License v3.0](./LICENSE), the same license as the rest of
the project.
