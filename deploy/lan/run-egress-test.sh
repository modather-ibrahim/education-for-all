#!/usr/bin/env bash
# Builds the single image, brings up the `lan` profile on an internal (egress-denied) network, runs the
# smoke test inside it, proves the api and worker containers cannot reach the internet either, tears down.
set -euo pipefail
cd "$(dirname "$0")/../.."
COMPOSE=(docker compose -f deploy/docker-compose.lan.yml --env-file deploy/.env.lan.local)

rand() { node -e "process.stdout.write(require('node:crypto').randomBytes(24).toString('base64url'))"; }
{
  echo "PC_DB_SUPERUSER_PASSWORD=$(rand)"
  for r in MIGRATOR APP RELAY WORKER AUTH; do echo "PC_DB_PASSWORD_${r}=$(rand)"; done
  echo "PC_AUTH_SECRET=$(rand)$(rand)"
  echo "PC_SEED_EMAIL=principal@school.local"
  echo "PC_SEED_PASSWORD=$(rand)"
} > deploy/.env.lan.local

cleanup() { "${COMPOSE[@]}" --profile test down -v --remove-orphans >/dev/null 2>&1 || true; rm -f deploy/.env.lan.local; }
trap cleanup EXIT

"${COMPOSE[@]}" build
"${COMPOSE[@]}" up -d --wait db api worker
"${COMPOSE[@]}" --profile test run --rm smoke

for svc in api worker; do
  if "${COMPOSE[@]}" exec -T "$svc" node -e "fetch('https://example.com',{signal:AbortSignal.timeout(5000)}).then(()=>process.exit(0),()=>process.exit(1))"; then
    echo "EGRESS-TEST: FAIL — $svc reached the internet"; exit 1
  fi
  echo "EGRESS-TEST: $svc has no internet route (ok)"
done
echo "EGRESS-TEST: PASS"
