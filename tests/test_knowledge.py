from app.services.knowledge import parse_article, slugify, to_body
from tests.conftest import register

MD = """# Правила качества данных

> Эти правила используются **агентом-аналитиком** при проверке таблиц `impressions`.

## 1. Полнота
- Ключевые идентификаторы не должны содержать `NULL`.
- Порог для атрибутов — **< 1%**.

| Колонка | Тип |
|---|---|
| user_id | STRING |

```python
df.isna().mean()
```
"""


def test_parse_article(tmp_path):
    path = tmp_path / "03_quality_rules.md"
    path.write_text(MD, encoding="utf-8")
    a = parse_article(path, "2026-12-01")
    assert slugify("03_quality_rules") == "quality-rules"
    assert a["slug"] == "quality-rules"
    assert a["title"] == "Правила качества данных"
    assert a["category"] == "process"
    assert a["summary"].startswith("Эти правила используются агентом-аналитиком")
    assert a["body"] == MD  # исходный markdown статьи
    _, body, headings = to_body(MD)
    assert "## 1. Полнота" in body
    assert "- Порог для атрибутов — < 1%." in body
    assert "- user_id — STRING" in body
    assert body[-1] == "```df.isna().mean()```"
    assert headings == ["1. Полнота"]
    assert "impressions" in a["tags"]
    assert "analyst" in a["usedBy"]


def test_knowledge_endpoints(client, settings):
    kb = settings.data_dir / "runtime" / "team" / "kb"
    kb.mkdir(parents=True)
    (kb / "03_quality_rules.md").write_text(MD, encoding="utf-8")
    (kb / ".trinity-source.json").write_text('{"fetchedAt": 1764547200}', encoding="utf-8")
    register(client)
    items = client.get("/api/v1/knowledge").json()
    assert [a["slug"] for a in items] == ["quality-rules"]
    assert items[0]["updatedAt"] == "2025-12-01"
    assert client.get("/api/v1/knowledge/quality-rules").json()["title"] == "Правила качества данных"
    assert client.get("/api/v1/knowledge/missing").status_code == 404
