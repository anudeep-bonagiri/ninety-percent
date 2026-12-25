"""stranger: a fresh clone runs from the README alone. Run: python3 -I checks/stranger.py

The first code block under "## Run it" in the README must start with `make quick`. In a clone in a temporary
folder, with no key, that one command must exit 0 inside 80 seconds, having installed into the clone's own .venv,
rebuilt at least one plan shape from the raw file into .quick/plan_<mix>_<years>.json and run the tests.
This check then compares each rebuilt file with the committed one in site/public/data/. They must be equal.
"""
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def fail(expected, saw):
    print(f"FAIL stranger: expected {expected}; saw {saw}")
    sys.exit(1)


def main(tmp):
    repo = os.path.join(tmp, "repo")
    c = subprocess.run(["git", "clone", "-q", "file://" + ROOT, repo], capture_output=True, text=True)
    if c.returncode:
        fail("a clone of the committed repo", c.stderr.strip()[-200:])
    readme = open(os.path.join(repo, "README.md")).read()
    m = re.search(r"^## Run it.*?```[a-z]*\n(.*?)```", readme, re.S | re.M)
    cmds = [re.sub(r"\s+#.*$", "", x).strip() for x in (m.group(1).splitlines() if m else [])]
    cmds = [x for x in cmds if x]
    if not cmds or cmds[0] != "make quick":
        fail("the README's first Run block to start with `make quick` (about a minute, no key, no network beyond pip)",
             f"`{cmds[0] if cmds else 'no block'}`, and the block ends in a dev server that never exits" if cmds else "no Run block")
    env = {k: os.environ[k] for k in ("PATH", "HOME", "TMPDIR", "LANG") if k in os.environ}
    t0 = time.time()
    p = subprocess.Popen(["make", "quick"], cwd=repo, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                         text=True, start_new_session=True)
    try:
        out, _ = p.communicate(timeout=80)
    except subprocess.TimeoutExpired:
        os.killpg(p.pid, signal.SIGKILL)
        fail("`make quick` to finish inside 80 seconds on a fresh clone", "still running")
    secs = time.time() - t0
    if p.returncode:
        fail("`make quick` to exit 0 on a fresh clone", f"exit {p.returncode}: {' / '.join(out.strip().splitlines()[-3:])}")
    if not os.path.exists(os.path.join(repo, ".venv")) or "passed" not in out:
        fail("an install into the clone's own .venv and a test run that prints 'passed'", out.strip().splitlines()[-1:])
    quick = os.path.join(repo, ".quick")
    built = sorted(f for f in (os.listdir(quick) if os.path.isdir(quick) else []) if re.fullmatch(r"plan_\d+_\d+\.json", f))
    if not built:
        fail("at least one rebuilt .quick/plan_<mix>_<years>.json", "none")
    n = 0
    for f in built:
        new = json.load(open(os.path.join(quick, f)))
        old = json.load(open(os.path.join(repo, "site", "public", "data", f)))
        if os.path.getmtime(os.path.join(quick, f)) < t0 or new != old:
            fail(f"the rebuilt {f} to equal the committed one", "a different or older file")
        n += len(new["rows"])
    print(f"PASS stranger: fresh clone, `make quick` in {secs:.0f} s, tests passed, {', '.join(built)} rebuilt from the raw file "
          f"and equal to the committed numbers ({n} rows)")


if __name__ == "__main__":
    tmp = tempfile.mkdtemp(prefix="ninety-stranger-")
    try:
        main(tmp)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
