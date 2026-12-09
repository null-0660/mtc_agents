"""База знаний команды (ветка docs, knowledge_base/*.md) в формате KnowledgeArticle сайта."""
import re
from datetime import datetime, timezone
from pathlib import Path

from app.services import runtime

# Категория и читатели статьи по ключевым словам в имени файла
_RULES = (
    ("ml", "ml", ["ml_engineer", "orchestrator"]),
    ("architecture", "engineering", ["orchestrator", "analyst", "data_engineer", "ml_engineer"]),
    ("team", "process", ["orchestrator", "analyst", "data_engineer", "ml_engineer"]),
    ("quality", "process", ["analyst", "data_engineer"]),
    ("mart", "data", ["data_engineer", "analyst"]),
    ("source", "data", ["data_engineer", "analyst"]),
    ("table", "data", ["analyst", "data_engineer", "ml_engineer"]),
)
_TABLES = ("users", "ads", "rtb_requests", "impressions")


def slugify(stem: str) -> str:
    stem = re.sub(r"^\d+[_-]", "", stem)
    return re.sub(r"[^a-z0-9]+", "-", stem.lower()).strip("-") or "article"


def _inline(text: str) -> str:
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
    return re.sub(r"\*\*|__", "", text).strip()


def to_body(markdown: str) -> tuple[str, list[str], list[str]]:
    """Возвращает (заголовок, абзацы в формате сайта, подзаголовки)."""
    title, body, headings = "", [], []
    para: list[str] = []
    code: list[str] | None = None

    def flush() -> None:
        if para:
            body.append(_inline(" ".join(para)))
            para.clear()

    for raw in markdown.splitlines():
        line = raw.rstrip()
        if code is not None:
            if line.strip().startswith("```"):
                body.append("```" + "\n".join(code) + "```")
                code = None
            else:
                code.append(line)
            continue
        stripped = re.sub(r"^>\s?", "", line.strip())
        if stripped.startswith("```"):
            flush()
            code = []
        elif not stripped:
            flush()
        elif m := re.match(r"^(#{1,6})\s+(.*)", stripped):
            flush()
            text = _inline(m.group(2))
            if len(m.group(1)) == 1 and not title:
                title = text
            else:
                body.append(f"## {text}")
                headings.append(text)
        elif m := re.match(r"^(?:[-*+]|\d+[.)])\s+(.*)", stripped):
            flush()
            body.append(f"- {_inline(m.group(1))}")
        elif stripped.startswith("|"):
            flush()
            cells = [c.strip() for c in stripped.strip("|").split("|")]
            if all(re.fullmatch(r":?-{2,}:?", c) for c in cells if c):
                continue
            body.append("- " + " — ".join(_inline(c) for c in cells if c))
        else:
            para.append(stripped)
    flush()
    if code is not None:
        body.append("```" + "\n".join(code) + "```")
    return title, body, headings


def parse_article(path: Path, updated: str) -> dict:
    text = path.read_text(encoding="utf-8")
    title, body, headings = to_body(text)
    stem = path.stem.lower()
    category, used_by = "data", ["analyst", "data_engineer", "ml_engineer"]
    for key, cat, readers in _RULES:
        if key in stem:
            category, used_by = cat, readers
            break
    summary = next((b for b in body if not b.startswith(("## ", "- ", "`"))), "")
    if len(summary) > 220:
        summary = summary[:217].rsplit(" ", 1)[0] + "…"
    low = text.lower()
    tags = [t for t in _TABLES if t in low] + [h for h in headings[:3] if len(h) <= 40]
    # body — исходный markdown статьи; разбор нужен только для заголовка, описания и тегов
    return {"slug": slugify(path.stem), "title": title or path.stem, "category": category,
            "summary": summary, "body": text, "tags": tags[:8], "usedBy": used_by, "updatedAt": updated}


def articles() -> list[dict]:
    try:
        folder = runtime.kb_dir()
    except runtime.RuntimeUnavailable:
        return []
    fetched = runtime.kb_fetched_at()
    updated = datetime.fromtimestamp(fetched, timezone.utc).date().isoformat() if fetched else ""
    return [parse_article(p, updated) for p in sorted(folder.glob("*.md"))]
