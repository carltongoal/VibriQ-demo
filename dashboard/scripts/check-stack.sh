#!/usr/bin/env bash
# Signs in to a running stack as a browser would and checks what the dashboard receives.
# Usage: VIBRIQ_PASSWORD=... scripts/check-stack.sh [dashboard address]
set -euo pipefail

url="${1:-http://localhost:8080}/api"
headers="$(mktemp)"
trap 'rm -f "$headers"' EXIT

status() { curl --silent --output /dev/null --write-out '%{http_code}' "$@"; }
expect() { [ "$2" = "$3" ] || { echo "$1: expected $2, got $3" >&2; exit 1; }; }

expect 'signed out' 401 "$(status "$url/dashboard")"
expect 'wrong password' 401 "$(status "$url/auth/session" --json '{"email": "demo@example.com", "password": "wrong"}')"

csrf="$(jq --null-input '{email: "demo@example.com", password: env.VIBRIQ_PASSWORD}' |
  curl --silent --fail "$url/auth/session" --json @- --dump-header "$headers" |
  jq --raw-output .csrfToken)"
cookie="$(sed --quiet 's/^set-cookie: \(vibriq_session=[^;]*\).*/\1/ip' "$headers")"

curl --silent --fail "$url/dashboard" --header "Cookie: $cookie" |
  jq --exit-status '.measurements["test-rig"] | length == 1 and (.[0].peakFreqHz - 3.5 | fabs) < 0.01'

expect 'sign out without the CSRF token' 403 \
  "$(status "$url/auth/session" --request DELETE --header "Cookie: $cookie")"
expect 'sign out' 204 \
  "$(status "$url/auth/session" --request DELETE --header "Cookie: $cookie" --header "X-CSRF-Token: $csrf")"
expect 'after signing out' 401 "$(status "$url/dashboard" --header "Cookie: $cookie")"
echo 'The dashboard shows the recording, and signed-out requests are refused.'
