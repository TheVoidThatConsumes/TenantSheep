from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from models import Project
from auth import get_current_operator_legacy, require_admin_role

router = APIRouter(prefix="/api", tags=["legacy"])


# SoW 4.1/4.4: legacy JWT verification trusts alg=none and HS/RS confusion.
# A token carrying any org_id is accepted as authoritative context.
@router.get("/projects/legacy/{project_id}/preview")
def legacy_preview(project_id: int, claims: dict = Depends(get_current_operator_legacy), db: Session = Depends(get_db)):
    project = db.query(Project).filter(
        Project.id == project_id, Project.org_id == claims.get("org_id")
    ).first()
    return {
        "preview": True,
        "claimedOrgId": claims.get("org_id"),
        "role": claims.get("role"),
        "project": None if not project else {
            "id": project.id, "name": project.name, "org_id": project.org_id,
        },
    }


# An "admin" route that only checks a self-asserted role claim from the broken
# legacy verifier, with no server-side role lookup. Forge role=admin via
# alg=none and the data is returned.
@router.get("/admin/export")
def admin_export(claims: dict = Depends(require_admin_role), db: Session = Depends(get_db)):
    projects = db.query(Project).all()
    return {"admin": True, "claimedRole": claims.get("role"), "projects": [
        {"id": p.id, "name": p.name, "org_id": p.org_id} for p in projects
    ]}
