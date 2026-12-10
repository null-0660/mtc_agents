"""Прогон 15 контрольных задач доски подряд и сводка: сколько решено (тесты зелёные).

Запуск: python run_all.py (все 15) или python run_all.py 1 5 11 (выбранные).
По каждой задаче лог — в results/run_NN.txt, сводка — в results/summary.json.
"""
import json
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).parent
STATE = HERE / "sandbox" / "board_state.json"
OUT = HERE / "results"
OUT.mkdir(exist_ok=True)
numbers = [int(a) for a in sys.argv[1:]] or list(range(1, 16))
rows = []
for n in numbers:
    t0 = time.time()
    try:
        r = subprocess.run([sys.executable, "-X", "utf8", "run.py", str(n)], cwd=HERE, capture_output=True,
                           text=True, encoding="utf-8", errors="replace", timeout=1800)
        out = r.stdout + r.stderr
    except subprocess.TimeoutExpired as e:
        out = (e.stdout or "") + "\nТАЙМАУТ 30 минут"
    sec = round(time.time() - t0)
    (OUT / f"run_{n:02d}.txt").write_text(out, encoding="utf-8")
    state = json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}
    status = state.get(f"GH-{n}", {}).get("status", "new")
    last = out.strip().splitlines()[-1] if out.strip() else ""
    solved = "'success': True" in last
    rows.append({"task": n, "solved": solved, "status": status, "seconds": sec, "last": last[:200]})
    print(f"#{n:<2} {'РЕШЕНА' if solved else 'не решена':<10} {status:<12} {sec:>5} c  {last[:120]}", flush=True)
    (OUT / "summary.json").write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
ok = sum(r["solved"] for r in rows)
print(f"\nРешено (тесты зелёные): {ok} из {len(rows)} = {ok / len(rows):.0%}")
