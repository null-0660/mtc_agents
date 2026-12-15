"""Recheck completed TRINITY runs against the team's unchanged test suites."""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import team
import tools


ROOT = Path(__file__).resolve().parent
OUT = ROOT / "results"


def audit(row):
    task = f"GH-{row['task']}"
    work = ROOT / "sandbox/work" / task
    log = ROOT / "logs" / (task + ".jsonl")
    events = [json.loads(line) for line in log.read_text(encoding="utf-8").splitlines()] if log.exists() else []
    done = [e for e in events if e["state"] == "done"]
    statement = next((e.get("log") or "" for e in done if e["kind"] == "read_task"), "")
    files = team._task_tests(statement) or []
    report = work / "reports" / (task + ".md")
    record = dict(task=task, solved=row["solved"], seconds=row["seconds"], suites=files,
                  attempts=sum(e["kind"] == "test" and e["state"] != "running" for e in events),
                  report=report.exists() and report.stat().st_size > 0, verified=False)
    if not row["solved"] or not files:
        return record
    original = ROOT / "sandbox/team/ml/tests"
    tests = work / "tests"
    def contents(folder):
        return {p.relative_to(folder): p.read_bytes() for p in folder.rglob("*.py")}
    record["unaltered"] = contents(tests) == contents(original)
    if not record["unaltered"] or not all(f.startswith("tests/") and ".." not in f for f in files):
        return record
    tools.set_workspace(work, tests=files, pythonpath="src" if row["task"] >= 11 else None)
    with tempfile.TemporaryDirectory(dir=OUT) as tmp:
        env = tools._env()
        env.update(TEMP=tmp, TMP=tmp)
        p = subprocess.run([sys.executable, "-X", "utf8", "-m", "pytest", "-o", "addopts=",
                            "-q", "--disable-warnings", "-p", "no:cacheprovider", *files],
                           cwd=work, env=env, capture_output=True, encoding="utf-8", errors="replace", timeout=600)
    output = p.stdout + p.stderr
    (OUT / f"audit-{task}.txt").write_text(output, encoding="utf-8")
    count = re.search(r"(\d+) passed", p.stdout)
    record["passed"] = int(count[1]) if count else 0
    record["verified"] = bool(p.returncode == 0 and record["passed"] and " skipped" not in p.stdout
                              and record["report"] and done and done[-1].get("result", {}).get("success"))
    return record


if __name__ == "__main__":
    rows = json.loads((OUT / "summary.json").read_text(encoding="utf-8"))
    for row in rows:
        if len(sys.argv) > 1 and str(row["task"]) not in sys.argv[1:]:
            continue
        result = audit(row)
        (OUT / (result["task"] + ".json")).write_text(json.dumps(result, indent=2), encoding="utf-8")
        print(result, flush=True)
