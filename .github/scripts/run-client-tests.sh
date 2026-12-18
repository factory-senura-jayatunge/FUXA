#!/usr/bin/env bash
# Runs the client node:test files, minus those listed in .github/client-tests-known-failing.txt.
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
cd "$root/client"

skip_list="$root/.github/client-tests-known-failing.txt"
skips=()
if [ -f "$skip_list" ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%%#*}"
    line="$(echo "$line" | xargs)"
    [ -n "$line" ] && skips+=("$line")
  done < "$skip_list"
fi

files=()
for f in test/*.test.cjs; do
  skip=false
  for s in ${skips[@]+"${skips[@]}"}; do
    [ "$f" = "$s" ] && skip=true
  done
  if $skip; then
    echo "Skipping known failing: $f"
  else
    files+=("$f")
  fi
done

node --test "${files[@]}"
