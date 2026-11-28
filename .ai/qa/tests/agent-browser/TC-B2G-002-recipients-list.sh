#!/bin/sh
# TC-B2G-002: the Recipients (Odbiorca) list renders its page title and empty state on a fresh tenant.
. "$(dirname "$0")/lib.sh"
login_as_admin
ab open "$BASE_URL/backend/b2g/recipients" >/dev/null
assert_text "Recipients (Odbiorca)"
assert_text "No recipients yet"
