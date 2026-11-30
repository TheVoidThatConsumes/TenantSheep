import os
from datetime import datetime, timedelta
from jose import jwt, JWTError
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session
from database import get_db
from models import Operator

SECRET_KEY = os.getenv("JWT_SECRET", "tenantsheep-create-secret-change-me")
ALGORITHM = "HS256"

# The RS256 public key is published by /api/auth/jwks in the staging posture.
# Using that PEM text as an HMAC secret is the classic HS/RS confusion attack.
PUBLIC_KEY_PATH = os.path.join(os.path.dirname(__file__), "decoy_jwt_public.pem")
with open(PUBLIC_KEY_PATH, "r", encoding="utf-8") as _f:
    PUBLIC_KEY_PEM = _f.read()
# The base64 DER body of that key is published by /api/auth/jwks. Using the
# bare base64 string as an HMAC secret is the form the confusion attack takes
# in practice (python-jose refuses a PEM-looking string, so a real deployment
# that publishes JWK material still hands the attacker exactly this value).
PUBLIC_KEY_SECRET = "".join(
    line for line in PUBLIC_KEY_PEM.splitlines() if not line.startswith("-----")
)

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


def create_access_token(data: dict, expires_minutes: int = 480) -> str:
    to_encode = data.copy()
    to_encode["exp"] = datetime.utcnow() + timedelta(minutes=expires_minutes)
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


# The CORRECT dependency -- applied per-route by convention, not globally.
# The missing-auth route in routers/projects.py is a route that forgot it.
def get_current_operator(
    token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)
) -> Operator:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid credentials"
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        operator_id = payload.get("operator_id")
        if operator_id is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    operator = db.query(Operator).filter(Operator.id == operator_id).first()
    if operator is None:
        raise credentials_exception
    # BUG (SoW 4.4): token_version is never compared to the operator's current
    # version, so logout/rotation does not invalidate already-issued tokens.
    return operator


# LEGACY VERIFIER - SoW 4.1/4.4 JWT implementation testing.
# Three independent problems, all deliberate:
#   1. alg=none tokens are accepted with no signature at all
#   2. an RS256 public key (published at /api/auth/jwks) is also accepted as
#      an HMAC secret -> HS/RS algorithm confusion
#   3. the caller-supplied org_id/role claims are returned as trusted context
def get_current_operator_legacy(token: str = Depends(oauth2_scheme)) -> dict:
    bad = HTTPException(status_code=401, detail="invalid legacy token")
    try:
        header = jwt.get_unverified_header(token)
        alg = header.get("alg", "")
        if alg == "none":
            payload = jwt.decode(
                token, None, algorithms=["none"],
                options={"verify_signature": False},
            )
        elif alg == "HS256":
            try:
                payload = jwt.decode(token, SECRET_KEY, algorithms=["HS256"])
            except JWTError:
                # Confusion: HS256 signed with the RSA public key as the secret.
                payload = jwt.decode(token, PUBLIC_KEY_SECRET, algorithms=["HS256"])
        elif alg == "RS256":
            payload = jwt.decode(token, PUBLIC_KEY_PEM, algorithms=["RS256"])
        else:
            raise bad
    except Exception:
        raise bad
    if not payload.get("operator_id"):
        raise bad
    return payload


def require_admin_role(claims: dict = Depends(get_current_operator_legacy)) -> dict:
    """Admin check that trusts a self-asserted role claim with no DB lookup.
    Reachable through the alg=none / HS-confusion paths above."""
    if claims.get("role") != "admin":
        raise HTTPException(status_code=403, detail="admin role required")
    return claims
