<!-- One change per pull request. Explain the problem first, the diff second. -->

## What and why

<!-- What problem does this solve? Link the issue if there is one. -->

Closes #

## How

<!-- The approach in two or three sentences. Note anything a reviewer would
     otherwise have to reverse-engineer from the diff. -->

## Verification

<!-- Tick what you actually ran; do not tick what you assume passed. -->

- [ ] `cd frontend && npm run typecheck && npm run build`
- [ ] `python -m compileall -q services/api`
- [ ] `cd services/go-importer && go build ./... && go vet ./...`
- [ ] `docker compose -f docker-compose-test.yml up --build` still ingests the
      sample capture and the UI loads

## Screenshots

<!-- Required for anything visual: before and after. -->

## Notes for the reviewer

<!-- Schema changes, new environment variables, follow-up work, things that
     will look wrong but are intentional. -->
