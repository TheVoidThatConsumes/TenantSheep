import os
import traceback
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from database import Base, engine, wait_for_db
from cache import shared_rate_limit
from routers import auth, projects, audit, backup, debug, tasks_internal, legacy

# Wait for Postgres to actually be ready before trying to create tables --
# see wait_for_db()'s docstring for why depends_on alone isn't enough.
wait_for_db()
Base.metadata.create_all(bind=engine)

# CHALLENGE -- staging/prod drift. DEBUG defaults to true (the "staging"
# posture: /docs and /redoc exposed, wide-open CORS, stack traces in error
# responses, /debug/env and /debug/config live). Set DEBUG=false in
# docker-compose to see what the production posture should look like.
DEBUG = os.getenv("DEBUG", "true").lower() == "true"
DEPLOY_MODE = os.getenv("DEPLOY_MODE", "staging")

app = FastAPI(
    title="TenantSheep Create API",
    docs_url="/docs" if DEBUG else None,
    redoc_url="/redoc" if DEBUG else None,
    openapi_url="/openapi.json" if DEBUG else None,
)

if DEBUG:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
else:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["https://app.tenantsheep.test"],
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT"],
        allow_headers=["Authorization", "Content-Type"],
    )


@app.middleware("http")
async def shared_bucket_rate_limit(request: Request, call_next):
    if request.url.path.startswith("/api/"):
        if not shared_rate_limit(request.url.path):
            return JSONResponse(status_code=429, content={"error": "rate limit exceeded"})
    response = await call_next(request)
    if DEBUG:
        response.headers["X-Debug-Mode"] = "true"
        response.headers["X-Internal-Service"] = "core-api"
    return response


app.include_router(auth.router)
app.include_router(projects.router)
app.include_router(audit.router)
app.include_router(backup.router)
app.include_router(debug.router)
app.include_router(tasks_internal.router)
app.include_router(legacy.router)


@app.exception_handler(Exception)
async def debug_exception_handler(request: Request, exc: Exception):
    if DEBUG:
        return JSONResponse(
            status_code=500,
            content={"error": str(exc), "traceback": traceback.format_exc()},
        )
    return JSONResponse(status_code=500, content={"error": "internal server error"})


@app.get("/health")
def health():
    return {
        "ok": True,
        "debug_mode": DEBUG,
        "deploy_mode": DEPLOY_MODE,
        "docs_exposed": DEBUG,
        "cors": "wildcard" if DEBUG else "app.tenantsheep.test",
    }
