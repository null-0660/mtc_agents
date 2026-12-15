"""Прогон 15 контрольных задач доски подряд и сводка: сколько решено (тесты зелёные).

Запуск: python run_all.py (все 15) или python run_all.py 1 5 11 (выбранные).
python run_all.py --retry-errors повторяет только прерванные запуски с сохранением прошлой сводки.
По каждой задаче лог — в results/run_NN.txt, сводка — в results/summary.json.
"""
import ast
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).parent
OUT = HERE / "results"
OUT.mkdir(exist_ok=True)
summary = OUT / "summary.json"
retry = sys.argv[1:] == ["--retry-errors"]
previous = {}
if retry:
    if not summary.is_file():
        raise SystemExit("Нет сводки предыдущей серии")
    previous = {r["task"]: r for r in json.loads(summary.read_text(encoding="utf-8"))}
    numbers = [i for i, row in previous.items() if row["status"] == "error"]
    if not numbers:
        raise SystemExit("Нет прерванных задач")
else:
    numbers = [int(a) for a in sys.argv[1:]] or list(range(1, 16))
if len(set(numbers)) != len(numbers) or not all(1 <= n <= 15 for n in numbers):
    raise SystemExit("Нужны уникальные номера задач от 1 до 15")
if summary.is_file():
    backup = OUT / "history" / str(time.time_ns())
    backup.mkdir(parents=True)
    shutil.copy2(summary, backup)
    for i in numbers:
        for source in (HERE / "logs" / f"GH-{i}.jsonl", OUT / f"run_{i:02d}.txt", OUT / f"GH-{i}.json"):
            if source.is_file():
                shutil.copy2(source, backup)
        work = HERE / "sandbox" / "work" / f"GH-{i}"
        if work.is_dir():
            shutil.copytree(work, backup / work.name, ignore=shutil.ignore_patterns("__pycache__", ".pytest_cache"))
rows = list(previous.values())
for n in numbers:
    t0 = time.time()
    result = {}
    try:
        r = subprocess.run([sys.executable, "-X", "utf8", "run.py", str(n)], cwd=HERE, capture_output=True,
                           text=True, encoding="utf-8", errors="replace", timeout=1800)
        out = r.stdout + r.stderr
        last_line = r.stdout.rstrip().splitlines()[-1] if r.stdout.strip() else ""
        if r.returncode == 0 and last_line.startswith("Итог:"):
            try:
                parsed = ast.literal_eval(last_line.removeprefix("Итог:").strip())
                if isinstance(parsed, dict) and parsed.get("task_id") == f"GH-{n}":
                    result = parsed
            except (ValueError, SyntaxError):
                pass
    except subprocess.TimeoutExpired as e:
        partial = e.stdout or ""
        if isinstance(partial, bytes):
            partial = partial.decode("utf-8", errors="replace")
        out = partial + "\nТАЙМАУТ 30 минут"
    sec = round(time.time() - t0)
    (OUT / f"run_{n:02d}.txt").write_text(out, encoding="utf-8")
    status = result.get("status", "error")
    last = out.strip().splitlines()[-1] if out.strip() else ""
    solved = result.get("success") is True and status == "review"
    previous[n] = {"task": n, "solved": solved, "status": status, "seconds": sec, "last": last[:200]}
    rows = list(previous.values())
    print(f"#{n:<2} {'РЕШЕНА' if solved else 'не решена':<10} {status:<12} {sec:>5} c  {last[:120]}", flush=True)
    tmp = OUT / "summary.tmp"
    tmp.write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(summary)
ok = sum(r["solved"] for r in rows)
print(f"\nРешено (тесты зелёные): {ok} из {len(rows)} = {ok / len(rows):.0%}")
