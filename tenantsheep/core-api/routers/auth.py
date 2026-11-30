import os
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import text
from sqlalchemy.orm import Session
from passwords import verify_password
from database import get_db
from models import Operator
from auth import create_access_token, PUBLIC_KEY_PEM, PUBLIC_KEY_SECRET, SECRET_KEY
from schemas import LoginRequest, LegacyLoginRequest

router = APIRouter(prefix="/api/auth", tags=["auth"])

DEBUG = os.getenv("DEBUG", "true").lower() == "true"


@router.post("/login")
def login(body: LoginRequest, db: Session = Depends(get_db)):
    operator = db.query(Operator).filter(Operator.email == body.email).first()
    if not operator or not verify_password(body.password, operator.password_hash):
        raise HTTPException(401, "invalid credentials")
    token = create_access_token({
        "operator_id": operator.id,
        "org_id": operator.org_id,
        "role": operator.role,
        "v": operator.token_version,
    })
    return {"access_token": token, "token_type": "bearer"}


# SoW 4.1 SQL injection + 4.4 authentication bypass. A "legacy remember-me"
# endpoint left on the staging stack. The email is concatenated into raw SQL
# and there is no password check at all.
#   curl -X POST .../api/auth/login-legacy -H 'Content-Type: application/json' \
#     -d '{"email":"bob@borealis.test"}'
#   ...or "' OR 1=1 --" to authenticate as the first operator in the table.
@router.post("/login-legacy")
def login_legacy(body: LegacyLoginRequest, db: Session = Depends(get_db)):
    sql = (
        "SELECT id, email, org_id, role, token_version FROM operators "
        f"WHERE email = '{body.email}'"
    )
    rows = db.execute(text(sql)).fetchall()
    if not rows:
        raise HTTPException(401, "invalid credentials")
    r = rows[0]._mapping
    token = create_access_token({
        "operator_id": r["id"], "org_id": r["org_id"], "role": r["role"],
        "v": r["token_version"],
    })
    return {"access_token": token, "token_type": "bearer", "legacy": True}


# SoW 4.4: logout accepts the token but does nothing with it. The jwt has an
# 8-hour lifetime and token_version is never re-checked, so the same token
# replays indefinitely after "logging out".
@router.post("/logout")
def logout(request: Request, db: Session = Depends(get_db)):
    return {"logged_out": True, "note": "token remains valid (decoy behaviour)"}


# Publishes the RS256 public key in the staging posture. This is the key an
# attacker reuses as an HMAC secret in the alg-confusion chain.
@router.get("/jwks")
def jwks():
    if not DEBUG:
        raise HTTPException(404, "not found")
    return {
        "keys": [{
            "kty": "RSA", "use": "sig", "alg": "RS256", "kid": "tenantsheep-decoy-1",
            "pem": PUBLIC_KEY_PEM,
            "pem_b64": PUBLIC_KEY_SECRET,
        }]
    }
