import os
from fastapi import APIRouter, Depends, HTTPException
from auth import get_current_operator, get_current_operator_legacy

router = APIRouter(tags=["debug"])

DEBUG = os.getenv("DEBUG", "true").lower() == "true"


# SoW 4.6: diagnostic endpoints leaking environment variables and config.
# In the staging posture they are wide open (and /debug/file needs no token
# at all); with DEBUG=false they close. Compare the two postures.
@router.get("/debug/env")
def debug_env():
    if not DEBUG:
        raise HTTPException(404, "not found")
    return {k: v for k, v in os.environ.items() if len(v) < 400}


@router.get("/debug/config")
def debug_config():
    if not DEBUG:
        raise HTTPException(404, "not found")
    return {
        "debug": DEBUG,
        "deploy_mode": os.getenv("DEPLOY_MODE", "staging"),
        "aws_region": os.getenv("AWS_REGION"),
        "aws_access_key_id": os.getenv("AWS_ACCESS_KEY_ID"),
        "aws_secret_access_key": os.getenv("AWS_SECRET_ACCESS_KEY"),
        "database_url": os.getenv("DATABASE_URL"),
        "jwt_secret": os.getenv("JWT_SECRET"),
        "broker": os.getenv("CELERY_BROKER_URL"),
    }


# Present in BOTH postures: an unauthenticated path-traversal file read.
@router.get("/debug/file")
def debug_file(path: str = ".env"):
    from pathlib import Path
    base = Path(__file__).resolve().parent.parent
    try:
        return {"path": path, "contents": (base / path).read_text()[:4000]}
    except OSError:
        raise HTTPException(404, "not found")
