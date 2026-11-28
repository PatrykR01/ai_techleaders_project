# Shared helpers for agent-browser scenarios. Sourced by TC-*.sh; never run directly.
# Required env (provided by scripts/integration/run-agent-browser.mjs):
#   BASE_URL ADMIN_EMAIL ADMIN_PASSWORD BROWSER_SESSION ARTIFACT_DIR AGENT_BROWSER_BIN
set -eu

: "${BASE_URL:?BASE_URL is required}"
: "${BROWSER_SESSION:?BROWSER_SESSION is required}"
AB="${AGENT_BROWSER_BIN:-agent-browser}"
ARTIFACT_DIR="${ARTIFACT_DIR:-.ai/qa/test-results/agent-browser}"
SCENARIO_NAME=$(basename "$0" .sh)
mkdir -p "$ARTIFACT_DIR"
ARTIFACT_DIR=$(cd "$ARTIFACT_DIR" && pwd)

ab() { "$AB" --session "$BROWSER_SESSION" "$@"; }

cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    ab screenshot --full "$ARTIFACT_DIR/$SCENARIO_NAME-failure.png" >/dev/null 2>&1 || true
    echo "FAIL $SCENARIO_NAME" >&2
  else
    echo "PASS $SCENARIO_NAME"
  fi
  ab close >/dev/null 2>&1 || true
  exit "$status"
}
trap cleanup EXIT

fail() { echo "ASSERTION FAILED: $*" >&2; exit 1; }

# assert_text <text>: the text must appear on the page within the default wait timeout.
assert_text() { ab wait --text "$1" >/dev/null || fail "expected text not found: $1"; }

# assert_url <glob>: the current URL must match the glob.
assert_url() { ab wait --url "$1" >/dev/null || fail "expected URL matching: $1"; }

login_as_admin() {
  : "${ADMIN_EMAIL:?}" "${ADMIN_PASSWORD:?}"
  ab open "$BASE_URL/login" >/dev/null
  ab fill "#email" "$ADMIN_EMAIL" >/dev/null
  ab fill "#password" "$ADMIN_PASSWORD" >/dev/null
  ab find role button click --name "Sign in" >/dev/null
  assert_url "**/backend**"
}
