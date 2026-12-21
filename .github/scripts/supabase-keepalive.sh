#!/usr/bin/env bash
# Keep the free-tier Supabase project active by running one read-only PostgREST
# query against the sync table. URL, publishable key and table are parsed from
# the already-public site/trainer-sync-config.js so there is a single source.
# The key is never echoed.
#
# Success: HTTP 2xx, or 401/403 with Postgres error 42501 (the anon role has no
# table grant by design; Postgres itself raised the error, so the database was hit).
# Anything else (DNS failure, timeout, 5xx, paused project) exits non-zero.
set -euo pipefail

config_file="${1:-site/trainer-sync-config.js}"
field() { sed -n "s/^[[:space:]]*$1:[[:space:]]*'\([^']*\)'.*$/\1/p" "$config_file" | head -n 1; }

url="$(field url)"
key="$(field publishableKey)"
table="$(field table)"

if [[ -z "$url" || -z "$key" || -z "$table" ]]; then
  echo "::error::Could not parse url/publishableKey/table from $config_file"
  exit 1
fi
if [[ -n "${GITHUB_ACTIONS:-}" ]]; then echo "::add-mask::$key"; fi

host="${url#https://}"
endpoint="$url/rest/v1/$table?select=user_id&limit=1"
body_file="$(mktemp)"
trap 'rm -f "$body_file"' EXIT

set +e
http_code="$(curl -sS --max-time 20 --retry 2 --retry-delay 5 -o "$body_file" -w '%{http_code}' \
  -H "apikey: $key" -H 'Accept: application/json' "$endpoint")"
curl_exit=$?
set -e

summary() { if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then echo "$1" >> "$GITHUB_STEP_SUMMARY"; fi; echo "$1"; }

if [[ $curl_exit -ne 0 ]]; then
  summary "Supabase keep-alive FAILED: curl exit $curl_exit for host $host (6 = DNS not resolved, 28 = timeout). Project may be paused or deleted."
  exit 1
fi

# Read the top-level PostgREST error code with a real JSON parser (empty if not a JSON object).
pg_code="$(node -e 'try { const b = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); process.stdout.write(b && !Array.isArray(b) && typeof b.code === "string" ? b.code : ""); } catch {}' "$body_file")"

if [[ "$http_code" =~ ^2 ]]; then
  summary "Supabase keep-alive OK: GET /rest/v1/$table on $host returned HTTP $http_code."
  exit 0
fi
if [[ ( "$http_code" == "401" || "$http_code" == "403" ) && "$pg_code" == "42501" ]]; then
  summary "Supabase keep-alive OK: GET /rest/v1/$table on $host reached Postgres (HTTP $http_code, permission denied for anon as designed)."
  exit 0
fi

summary "Supabase keep-alive FAILED: GET /rest/v1/$table on $host returned HTTP $http_code (code ${pg_code:-none})."
exit 1
