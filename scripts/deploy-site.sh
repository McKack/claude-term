#!/usr/bin/env bash
# Uploads site/ to DirectAdmin: one CMD_API_FILE_MANAGER upload per folder.
# Reads DA_URL, DA_USER, DA_KEY, SITE_PATH from .env at run time; never prints them.
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash would rewrite /domains/... into a Windows path
cd "$(dirname "$0")/.."

env_get() { # value of KEY in .env, quotes and CR stripped
  local v; v=$(grep -E "^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*=" .env | tail -n 1 | sed -E 's/^[^=]*=[[:space:]]*//; s/\r$//') || true
  v=${v%\"}; v=${v#\"}; v=${v%\'}; v=${v#\'}; printf '%s' "$v"
}
[ -f .env ] || { echo "No .env in $(pwd)" >&2; exit 1; }
DA_URL=$(env_get DA_URL); DA_USER=$(env_get DA_USER); DA_KEY=$(env_get DA_KEY); SITE_PATH=$(env_get SITE_PATH)
for k in DA_URL DA_USER DA_KEY SITE_PATH; do [ -n "${!k}" ] || { echo "$k is missing in .env" >&2; exit 1; }; done
DA_URL=${DA_URL%/}; SITE_PATH=${SITE_PATH%/}

if grep -rl '@@[A-Z]*@@' site >/dev/null; then echo "site/ still has @@placeholders@@: fill them first" >&2; exit 1; fi

# credentials go to curl on stdin, so they never show in the process list
da() { printf 'user = "%s:%s"\n' "$DA_USER" "$DA_KEY" | curl -sS -K - "$DA_URL/CMD_API_FILE_MANAGER" "$@"; }

fail=0
while IFS= read -r dir; do
  rel=${dir#site}; dest="$SITE_PATH$rel"
  # create the sub folder first; an existing one just answers with an error we ignore
  [ -z "$rel" ] || da -d action=folder --data-urlencode "path=$SITE_PATH${rel%/*}" --data-urlencode "name=${rel##*/}" >/dev/null || true
  args=(-F action=upload -F overwrite=yes -F "path=$dest"); n=0
  for f in "$dir"/*; do [ -f "$f" ] || continue; n=$((n + 1)); args+=(-F "file$n=@$f"); done
  [ "$n" -gt 0 ] || continue
  reply=$(da "${args[@]}" || true)
  if printf '%s' "$reply" | grep -q 'error=0'; then echo "ok   $dest ($n files)"
  else echo "FAIL $dest: $(printf '%s' "$reply" | head -c 300)" >&2; fail=1; fi
done < <(find site -type d | sort)
exit $fail
