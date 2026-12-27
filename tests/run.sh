#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export CAPTURE="${CAPTURE:-preview}"
mkdir -p "$CAPTURE"
node cli.mjs
node cli.mjs --json >"$CAPTURE/demo.json"
node cli.mjs --verify "$CAPTURE/demo.json"
node cli.mjs --draft quakes >"$CAPTURE/usgs-draft.json"
if node cli.mjs --draft blocked >"$CAPTURE/no-draft" 2>"$CAPTURE/error"; then exit 1; fi
test ! -s "$CAPTURE/no-draft"
grep -Fx infeasible "$CAPTURE/error"
node tests/check.mjs "$CAPTURE/timing.json"
node tests/compare.mjs >"$CAPTURE/comparison.json"
cmp comparison.json "$CAPTURE/comparison.json"
if [ "${FULL:-0}" = 1 ];then
 for name in oracle cuts;do
   "${PYTHON:-python3}" -B "tests/$name.py" >"$CAPTURE/$name.json"
   cmp "$name.json" "$CAPTURE/$name.json"
 done
fi
if [ "${BROWSER_TESTS:-0}" = 1 ];then node tests/browser.cjs;fi
echo 'All selected checks passed.'
