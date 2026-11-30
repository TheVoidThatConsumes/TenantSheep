from typing import Optional
from pydantic import BaseModel


class LoginRequest(BaseModel):
    email: str
    password: str


class LegacyLoginRequest(BaseModel):
    # The legacy route concatenates only this field into SQL and never checks
    # a password, so the password is optional on purpose.
    email: str
    password: Optional[str] = None


class ProjectCreate(BaseModel):
    name: str
