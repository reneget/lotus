#!/bin/bash
# Start the stack. Suricata is added automatically when SURICATA_DIR_HOST is set.
set -euo pipefail
source .env 2>/dev/null || true
if [ -n "${SURICATA_DIR_HOST:-}" ]; then
  docker compose -f docker-compose-suricata.yml up -d --build
else
  docker compose up -d --build
fi
