from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import current_user
from app.models import User
from app.services.metrics import agent_statuses, dashboard
from app.services.tasks import list_tasks

router = APIRouter(tags=["agents"])


@router.get("/agents")
def agents(user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[dict]:
    return agent_statuses(list_tasks(db, user))


@router.get("/metrics")
def metrics(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    return dashboard(list_tasks(db, user))
