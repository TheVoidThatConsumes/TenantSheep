import os
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from models import Project, Operator
from auth import get_current_operator
from audit import log_event

router = APIRouter(prefix="/api/backup", tags=["backup"])

WORKDIR = Path(__file__).resolve().parent.parent


# SoW 4.7: backup/export is a cross-tenant leak vector. `all=true` bypasses
# the tenant predicate entirely and dumps every organization's projects.
@router.get("/export")
def export_backup(all: bool = False, current: Operator = Depends(get_current_operator), db: Session = Depends(get_db)):
    query = db.query(Project)
    if not all:
        query = query.filter(Project.org_id == current.org_id)
    rows = query.all()
    log_event(db, current.org_id, current.email, "backup.export", f"all={all}")
    return [
        {
            "id": p.id, "name": p.name, "description": p.description,
            "org_id": p.org_id, "status": p.status, "stage": p.stage,
        }
        for p in rows
    ]


# Import accepts a raw list, including org_id and id, so it can plant data in
# another tenant's namespace or overwrite an existing project by primary key.
@router.post("/import")
def import_backup(body: list, current: Operator = Depends(get_current_operator), db: Session = Depends(get_db)):
    created = []
    for item in body:
        project = Project(
            id=item.get("id"), name=item.get("name", "imported"),
            description=item.get("description", ""),
            org_id=item.get("org_id", current.org_id),
            status=item.get("status", "draft"), stage=item.get("stage", "in_progress"),
        )
        db.merge(project)
        created.append({"id": project.id, "org_id": project.org_id})
    db.commit()
    log_event(db, current.org_id, current.email, "backup.import", created)
    return {"imported": created}


# SoW 4.6: read files from the backend working directory through a
# diagnostic "download a saved export" endpoint. No basename/containment check.
#   GET /api/backup/file?name=.env
#   GET /api/backup/file?name=decoy_jwt_private.pem
@router.get("/file")
def backup_file(name: str, current: Operator = Depends(get_current_operator)):
    target = WORKDIR / name  # BUG: absolute paths and ../ both work
    try:
        return {"name": name, "contents": target.read_text()[:4000]}
    except OSError:
        raise HTTPException(404, "not found")
