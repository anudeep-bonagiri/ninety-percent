# First command for a fresh clone: make quick. One command rebuilds every number: make all
PY = .venv/bin/python

all: venv build test

# install, rebuild one plan shape from the raw file, compare it with the committed numbers, run the tests
quick: venv
	$(PY) scripts/quick.py
	$(MAKE) test

venv: .venv/ok
.venv/ok: requirements.txt
	python3 -m venv .venv
	.venv/bin/pip -q install -r requirements.txt
	touch .venv/ok

spike: venv
	$(PY) spike/spike.py

build: venv
	$(PY) -m ninety.build

test: venv
	$(PY) -m pytest -q tests
	cd site && node --test src/stats.test.js

site: 
	cd site && npm install && npm run build

.PHONY: all quick venv spike build test site
