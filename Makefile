# One command rebuilds every number: make all
PY = .venv/bin/python

all: venv build test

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

.PHONY: all venv spike build test site
