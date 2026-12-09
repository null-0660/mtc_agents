from fastapi import APIRouter

from app.config import VERSION

router = APIRouter(tags=["service"])


@router.get("/health")
def health() -> dict:
    return {"status": "ok", "version": VERSION}
