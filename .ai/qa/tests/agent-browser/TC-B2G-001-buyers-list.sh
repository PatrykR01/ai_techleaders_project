#!/bin/sh
# TC-B2G-001: the Buyers (Nabywca) list renders its page title and empty state on a fresh tenant.
. "$(dirname "$0")/lib.sh"
login_as_admin
ab open "$BASE_URL/backend/b2g/buyers" >/dev/null
assert_text "Buyers (Nabywca)"
assert_text "No buyers yet"
