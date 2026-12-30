#!/usr/bin/env bash
# Keep the free-tier Supabase project active by running multiple read-only
# PostgREST queries against the sync table on each scheduled run.
#
# Official Supabase docs (verified 2026-12-30:
# https://supabase.com/docs/guides/platform/free-project-pausing) state that
# free-tier projects are considered active when they receive several user
# database requests per day over the past week. Sending 3 requests per run
# (4 runs/day) only reduces the chance of pausing and cannot guarantee the
# project will never be paused.
#
# URL, publishable key and table are parsed from the already-public
# site/trainer-sync-config.js so there is a single source. The key is never
# echoed.
#
# Per-request success: HTTP 2xx, or 401/403 with Postgres error 42501 (the anon
# role has no table grant by design; Postgres itself raised the error, so the
# database was hit). The script fails only if all requests fail.
set -euo pipefail

config_file="${1:-site/trainer-sync-config.js}"
request_count="${KEEPALIVE_REQUESTS:-3}"
interval_seconds="${KEEPALIVE_INTERVAL_SECONDS:-3}"
curl_max_time="${KEEPALIVE_CURL_MAX_TIME:-20}"
curl_retries="${KEEPALIVE_CURL_RETRIES:-2}"
curl_retry_delay="${KEEPALIVE_CURL_RETRY_DELAY:-5}"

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
host="${host#http://}"
endpoint="$url/rest/v1/$table?select=user_id&limit=1"
body_file="$(mktemp)"
trap 'rm -f "$body_file"' EXIT

summary() { if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then echo "$1" >> "$GITHUB_STEP_SUMMARY"; fi; echo "$1"; }

ok_count=0
details=()

for ((i = 1; i <= request_count; i++)); do
  : > "$body_file"
  set +e
  http_code="$(curl -sS --max-time "$curl_max_time" --retry "$curl_retries" --retry-delay "$curl_retry_delay" \
    -o "$body_file" -w '%{http_code}' \
    -H "apikey: $key" -H 'Accept: application/json' "$endpoint")"
  curl_exit=$?
  set -e

  if [[ $curl_exit -ne 0 ]]; then
    details+=("#${i}: curl exit ${curl_exit}")
  else
    # Read the top-level PostgREST error code with a real JSON parser (empty if not a JSON object).
    pg_code="$(node -e 'try { const b = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); process.stdout.write(b && !Array.isArray(b) && typeof b.code === "string" ? b.code : ""); } catch {}' "$body_file")"

    if [[ "$http_code" =~ ^2 ]]; then
      ok_count=$((ok_count + 1))
      details+=("#${i}: OK (HTTP ${http_code})")
    elif [[ ( "$http_code" == "401" || "$http_code" == "403" ) && "$pg_code" == "42501" ]]; then
      ok_count=$((ok_count + 1))
      details+=("#${i}: OK (HTTP ${http_code}, Postgres 42501)")
    else
      details+=("#${i}: FAILED (HTTP ${http_code}, code ${pg_code:-none})")
    fi
  fi

  if (( i < request_count && interval_seconds > 0 )); then
    sleep "$interval_seconds"
  fi
done

details_joined=""
for entry in "${details[@]}"; do
  details_joined="${details_joined:+${details_joined}; }${entry}"
done

if (( ok_count > 0 )); then
  summary "Supabase keep-alive OK (${ok_count}/${request_count} requests succeeded): GET /rest/v1/${table} on ${host} [${details_joined}]."
  exit 0
fi

summary "Supabase keep-alive FAILED (0/${request_count} requests succeeded): GET /rest/v1/${table} on ${host} [${details_joined}]. All attempts failed (curl 6 = DNS not resolved, 28 = timeout); project may be paused or unreachable."
exit 1
