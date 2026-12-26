#!/bin/sh
# Writes every number the entry claims to docs/facts.json, and copies the result sentences into
# README.md and docs/SUBMISSION.md between their "facts" marker lines. Needs `make build` to have run.
cd "$(dirname "$0")/.." || exit 1
test -x .venv/bin/python || { echo "facts: no .venv here, run make venv first" >&2; exit 1; }
test -f site/public/data/report.json || { echo "facts: no built results, run make build first" >&2; exit 1; }
commits=$(git rev-list --count HEAD 2>/dev/null || echo 0)
first=$(git log --reverse --format=%cI 2>/dev/null | head -1)
last=$(git log -1 --format=%cI 2>/dev/null)
files=$(git ls-files 2>/dev/null | wc -l | tr -d ' ')
loc=$(git ls-files 2>/dev/null | grep -Ev '(lock|\.json|\.md|\.svg|\.png|\.jpg|\.mp4|\.xlsx)$' | xargs cat 2>/dev/null | wc -l | tr -d ' ')
py_tests=$(cat tests/test_*.py | grep -c '^def test_')
js_tests=$(grep -c '^test(' site/src/stats.test.js)
results=$(.venv/bin/python scripts/facts.py) || exit 1
mkdir -p docs
printf '%s' "$results" | .venv/bin/python -c '
import json, sys
facts = json.load(sys.stdin)
keys = ("commits", "first_commit", "last_commit", "tracked_files", "lines_of_code", "python_tests", "javascript_tests")
vals = sys.argv[1:]
facts["repo"] = {k: (int(v) if v.isdigit() else v) for k, v in zip(keys, vals)}
json.dump(facts, open("docs/facts.json", "w"), indent=1)
print("wrote docs/facts.json")
for s in facts["sentences"]:
    print("-", s)
' "$commits" "$first" "$last" "$files" "$loc" "$py_tests" "$js_tests"
