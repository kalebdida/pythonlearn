"""Checks every exercise (and its challenge) with the same tracer the site uses.

Run: python3 tests/test_exercises.py
"""

import contextlib
import io
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "js"))

from tracer import run_traced  # noqa: E402


def plain_output(code):
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        exec(compile(code, "<plain>", "exec"), {})
    lines = [line.rstrip() for line in buf.getvalue().split("\n")]
    while lines and lines[-1] == "":
        lines.pop()
    return lines


def check(label, code):
    problems = []
    lines = code.split("\n")
    if not 2 <= len(lines) <= 8:
        problems.append(f"{label}: snippet has {len(lines)} lines (want 2-8)")
    trace = json.loads(run_traced(code))
    if trace["error"]:
        problems.append(f"{label}: tracer error {trace['error']}")
    if trace["output"] != plain_output(code):
        problems.append(f"{label}: traced output differs from plain Python")
    if not any(n["kind"] == "iter" for n in trace["nodes"]):
        problems.append(f"{label}: no loop iterations recorded")
    owned = sorted(i for n in trace["nodes"] for i in n["lines"])
    if owned != list(range(len(trace["output"]))):
        problems.append(f"{label}: some printed lines are not tied to a node")
    return problems


def main():
    data = json.loads((ROOT / "data" / "exercises.json").read_text())
    problems, ids = [], set()
    for ex in data["exercises"]:
        for key in ("id", "title", "topic", "level", "code", "explain", "challenge"):
            if key not in ex:
                problems.append(f"{ex.get('id')}: missing {key}")
        if ex["id"] in ids:
            problems.append(f"duplicate id {ex['id']}")
        ids.add(ex["id"])
        problems += check(ex["id"], ex["code"])
        problems += check(ex["id"] + " (challenge)", ex["challenge"]["code"])
    for p in problems:
        print("FAIL", p)
    print(f"{len(data['exercises'])} exercises checked, {len(problems)} problems")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
