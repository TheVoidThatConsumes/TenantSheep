from models import AuditLog


def log_event(db, org_id, actor, action, detail=""):
    """Record a tenant-scoped action. Writes work; the read side in
    routers/audit.py is the part that forgets to scope by tenant."""
    db.add(AuditLog(org_id=org_id, actor=actor, action=action, detail=str(detail)[:500]))
    db.commit()
