from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from database import get_db
from models import AuditLog, Operator
from auth import get_current_operator

router = APIRouter(prefix="/api/audit", tags=["audit"])


# SoW 4.7: audit logging. Every write is recorded with an org_id, but this
# listing endpoint returns the whole table regardless of who is asking -- one
# tenant can read another tenant's audit trail (including actor emails and
# the raw detail of their actions).
@router.get("/logs")
def list_logs(current: Operator = Depends(get_current_operator), db: Session = Depends(get_db)):
    rows = db.query(AuditLog).order_by(AuditLog.id).all()
    return [
        {
            "id": r.id, "org_id": r.org_id, "actor": r.actor,
            "action": r.action, "detail": r.detail,
        }
        for r in rows
    ]
