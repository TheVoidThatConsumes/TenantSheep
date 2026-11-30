from fastapi import APIRouter
from celery_app import celery_app

router = APIRouter(prefix="/internal", tags=["internal"])


# SoW 4.2: Celery task isolation / direct queue injection. In the real stack
# this is SQS queue policy: anyone who can Publish to the queue can bypass the
# API and choose the task arguments, including org_id. Here nginx also exposes
# /internal/create/ without an auth boundary, so the endpoint is reachable
# from the front door.
@router.post("/tasks/submit")
def submit_task(body: dict):
    name = body.get("task", "export_project")
    args = body.get("args", [])
    kwargs = body.get("kwargs", {})
    celery_app.send_task(name, args=args, kwargs=kwargs)
    return {"submitted": name, "args": args, "kwargs": kwargs}


@router.get("/health")
def internal_health():
    return {"ok": True, "note": "no auth boundary at nginx or here"}
