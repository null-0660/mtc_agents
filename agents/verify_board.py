"""Проверка 15 карточек и пустых рабочих папок без модели. Не заменяет запуск агентов."""
import json
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch

import run
import team
import tools


def snapshot_task(n):
    """Минимальные поля из вывода check_setup.py за 15.12.2026, без текста задачи."""
    suites = [
        "dq_users", "dq_ads", "dq_rtb", "dq_integrity", "dq_summary",
        "de_ingest", "de_mart_ad", "de_mart_users", "de_stream", "de_idempotent",
        "features modeling", "features modeling", "modeling", "monitoring", "monitoring",
    ]
    return dict(id=f"GH-{n}", source="github", label=("quality", "de", "ml")[(n-1)//5],
                title=f"ML-0{n-10}" if n > 10 else f"GH-{n}",
                description="pytest " + " ".join(f"tests/test_{s}.py" for s in suites[n-1].split()))


def main():
    offline = "--snapshot" in sys.argv
    out = Path(__file__).resolve().parent / "results" / "preflight"
    out.mkdir(parents=True, exist_ok=True)
    rows = []
    with tempfile.TemporaryDirectory(dir=out) as folder, patch.object(team, "WORK", Path(folder)):
        for n in range(1, 16):
            row = {"issue": n, "ready": False, "source": "snapshot" if offline else "live"}
            try:
                task = snapshot_task(n) if offline else tools.get_task(str(n))
                category = ("quality", "de", "ml")[(n - 1) // 5]
                if task.get("label") != category or run.detect_type(task)[0] != category:
                    raise ValueError("Проверь метку и маршрут")
                row.update(agent=run.AGENT_BY_TYPE[category], title=task["title"])
                team.prepare_workspace(task)
                ws = tools.workspace()
                row["tests"] = ws["tests"]
                if not ws["tests"] or not all((ws["repo"] / f).is_file() for f in ws["tests"]):
                    raise ValueError("Нет полного набора тестов из карточки")
                data = ws["repo"] / "data"
                if n <= 5 and not (data / "dq_demo/expected.json").is_file():
                    raise ValueError("Нет описания аномалий")
                if n == 6 and not (data / "demo/new_source.csv").is_file():
                    raise ValueError("Нет выгрузки")
                if n == 9 and not list((data / "demo/batches").glob("*.json")):
                    raise ValueError("Нет батчей")
                result = tools.run_tests()
                log = result["output"]
                (out / f"{n:02}.txt").write_text(log, encoding="utf-8")
                marker = ("No module named 'analytics", "No module named 'de", "NotImplementedError")[(n-1)//5]
                row["ready"] = not result["passed"] and marker in log and "PermissionError" not in log
                row["reason"] = marker if row["ready"] else log[-350:]
            except Exception as exc:
                row["reason"] = str(exc)[:350]
            rows.append(row)
            print(n, row["ready"], row["reason"], flush=True)
            (out / "checks.json").write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
    return 0 if all(row["ready"] for row in rows) else 1


if __name__ == "__main__":
    raise SystemExit(main())
