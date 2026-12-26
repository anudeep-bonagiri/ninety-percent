# First command for a fresh clone: make quick. One command rebuilds every number: make all
# Another Python: make quick PYTHON=python3.12
PYTHON ?= python3
PY = .venv/bin/python

all: venv build test

# install, rebuild one plan shape from the raw file, compare it with the committed numbers, score the AI's test again, run the tests
quick: need-node venv
	$(PY) scripts/quick.py
	$(PY) scripts/ai_test.py --check
	$(MAKE) test

venv: .venv/ok
.venv/ok: requirements.txt
	@$(PYTHON) -c 'import sys; sys.exit(sys.version_info < (3, 12))' || { echo "This needs Python 3.12 or newer. $(PYTHON) is $$($(PYTHON) --version 2>&1). Install a newer one, then run: make quick PYTHON=python3.13"; exit 1; }
	$(PYTHON) -m venv .venv
	.venv/bin/pip -q install -r requirements.txt || { echo "pip could not install the pinned packages. Trying once more."; .venv/bin/pip -q install -r requirements.txt; } || { echo "pip could not reach the package index or find the pinned packages. Check the network, then run the same command again."; exit 1; }
	touch .venv/ok

need-node:
	@command -v node >/dev/null || { echo "This needs Node 22 or newer for the JavaScript tests. node was not found. Install it from nodejs.org, then run the same command again."; exit 1; }

spike: venv
	$(PY) spike/spike.py

build: venv
	$(PY) -m ninety.build

test: need-node venv
	$(PY) -m pytest -q tests
	cd site && node --test src/stats.test.js

site: 
	cd site && npm install && npm run build

.PHONY: all quick need-node venv spike build test site
