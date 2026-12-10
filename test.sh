#!/bin/bash
# Build and run the bundled smoke-test stack.
set -euo pipefail
docker compose -f docker-compose-test.yml up --build
