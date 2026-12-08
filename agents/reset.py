"""Сброс песочницы перед новым прогоном: python reset.py

- всем задачам в tasks.json возвращает статус "new" и очищает комментарии;
- удаляет из sandbox/repo всё, что создали агенты (оставляет только data/impressions.csv, tests/ и conftest.py);
- очищает папку logs/, рабочие папки задач с доски (sandbox/work/) и их статусы (sandbox/board_state.json).
Скачанные материалы команды (sandbox/team/) не трогает.
"""
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).parent
REPO = ROOT / "sandbox" / "repo"
KEEP = {"conftest.py", "tests", "data"}
KEEP_DATA = {"impressions.csv"}

tasks_file = ROOT / "sandbox" / "tasks.json"
tasks = json.loads(tasks_file.read_text(encoding="utf-8"))
for t in tasks:
    t["status"], t["comments"] = "new", []
tasks_file.write_text(json.dumps(tasks, ensure_ascii=False, indent=2), encoding="utf-8")

for p in REPO.iterdir():
    if p.name not in KEEP:
        shutil.rmtree(p) if p.is_dir() else p.unlink()
for p in (REPO / "data").iterdir():
    if p.name not in KEEP_DATA:
        shutil.rmtree(p) if p.is_dir() else p.unlink()

shutil.rmtree(ROOT / "logs", ignore_errors=True)
shutil.rmtree(ROOT / "sandbox" / "work", ignore_errors=True)
(ROOT / "sandbox" / "board_state.json").unlink(missing_ok=True)
print("Песочница сброшена: задачи открыты, файлы агентов и логи удалены.")
