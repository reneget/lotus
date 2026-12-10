#!/bin/bash
# Bring up the full stack in the background and tail the API logs.
set -euo pipefail
docker compose up -d --build
docker compose logs -f api
