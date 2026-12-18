#!/usr/bin/env bash
# Fails when the diff between BASE and HEAD touches a protected path.
# Usage: check-protected-paths.sh [BASE_REF] [HEAD_REF]   (defaults: origin/master, HEAD)
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

base="${1:-origin/master}"
head="${2:-HEAD}"
list=".github/protected-paths.txt"

pathspecs=()
while IFS= read -r line || [ -n "$line" ]; do
  line="${line%%#*}"
  line="$(echo "$line" | xargs)"
  [ -n "$line" ] && pathspecs+=(":(glob)$line")
done < "$list"

if [ "${#pathspecs[@]}" -eq 0 ]; then
  echo "No protected paths listed in $list" >&2
  exit 2
fi

merge_base="$(git merge-base "$base" "$head")"
# --no-renames: a file moved out of a protected path must still count as changed there.
changed="$(git diff --name-only --no-renames "$merge_base" "$head" -- "${pathspecs[@]}")"

echo "Protected paths (from $list):"
printf '  %s\n' "${pathspecs[@]#:(glob)}"
echo "Compared $head against $base (merge base ${merge_base:0:12})."

if [ -n "$changed" ]; then
  echo
  echo "FAIL: this change touches protected paths:"
  printf '%s\n' "$changed" | sed 's/^/  /'
  echo
  echo "The PLC/fieldbus and database layers change only with explicit approval."
  echo "Move the change out of these paths, or ask a maintainer to add the label protected-paths-approved."
  exit 1
fi

echo "OK: no protected path changed."
