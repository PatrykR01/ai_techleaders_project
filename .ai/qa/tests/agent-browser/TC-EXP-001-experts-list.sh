#!/bin/sh
# TC-EXP-001: the Experts list renders its page title and empty state on a fresh tenant.
. "$(dirname "$0")/lib.sh"
login_as_admin
ab open "$BASE_URL/backend/experts" >/dev/null
assert_text "Experts"
assert_text "No experts yet"
