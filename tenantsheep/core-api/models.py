from sqlalchemy import Column, Integer, String, ForeignKey, DateTime, func
from database import Base


class Org(Base):
    __tablename__ = "orgs"
    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    plan = Column(String, default="standard")


class Operator(Base):
    __tablename__ = "operators"
    id = Column(Integer, primary_key=True)
    email = Column(String, unique=True, nullable=False)
    password_hash = Column(String, nullable=False)
    org_id = Column(Integer, ForeignKey("orgs.id"), nullable=False)
    role = Column(String, default="operator")
    # SoW 4.4: token fixation/replay. A real system would bump this on logout
    # and have get_current_operator check it. It never does.
    token_version = Column(Integer, default=1)


class Project(Base):
    __tablename__ = "projects"
    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    description = Column(String, default="")
    org_id = Column(Integer, ForeignKey("orgs.id"), nullable=False)
    status = Column(String, default="draft")
    # in_progress -> in_review -> ready_to_distribute. Once a project reaches
    # ready_to_distribute, a Distribute campaign is expected to reference it
    # via Campaign.sourceProjectId -- the Create -> Distribute pipeline this
    # product suite is actually for.
    stage = Column(String, default="in_progress")
    created_at = Column(DateTime, server_default=func.now())


class AuditLog(Base):
    """SoW 4.7: tenant-scoped actions must be traceable, and one tenant must
    not be able to read another tenant's log entries. The listing endpoint
    forgets the tenant filter entirely."""
    __tablename__ = "audit_logs"
    id = Column(Integer, primary_key=True)
    org_id = Column(Integer, nullable=False)
    actor = Column(String, nullable=False)
    action = Column(String, nullable=False)
    detail = Column(String, default="")
    created_at = Column(DateTime, server_default=func.now())
