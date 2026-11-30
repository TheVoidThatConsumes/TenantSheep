import os
import time
from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import sessionmaker, declarative_base

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://tenantsheep:tenantsheep@postgres:5432/tenantsheep_create",
)

engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def set_tenant_context(db, org_id: int) -> None:
    """What a DB-layer RLS posture would need on every request.

    rls.sql installs the policy; this helper is intentionally NEVER called by
    the application, which is why RLS is not actually enforced. See the
    structural tenant-isolation challenge.
    """
    db.execute(text("SET app.current_org_id = :oid"), {"oid": org_id})


def wait_for_db(retries: int = 30, delay: float = 1.0) -> None:
    """Block until Postgres accepts connections, or give up.

    docker-compose's depends_on only waits for the postgres *container* to
    start, not for the database inside it to accept connections -- on a cold
    `docker compose up` those can be several seconds apart. Without this,
    create_all() can run against a refused connection and crash uvicorn.
    """
    for attempt in range(1, retries + 1):
        try:
            with engine.connect():
                return
        except OperationalError:
            if attempt == retries:
                raise
            time.sleep(delay)
