from fastapi import APIRouter, Depends, HTTPException, status

from app.deps import current_user
from app.services.knowledge import articles

router = APIRouter(prefix="/knowledge", tags=["knowledge"], dependencies=[Depends(current_user)])


@router.get("")
def list_articles() -> list[dict]:
    return articles()


@router.get("/{slug}")
def get_article(slug: str) -> dict:
    article = next((a for a in articles() if a["slug"] == slug), None)
    if article is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Статья не найдена")
    return article
