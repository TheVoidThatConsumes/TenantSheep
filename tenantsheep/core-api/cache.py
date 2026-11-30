import os
import json
import redis

r = redis.Redis.from_url(os.getenv("REDIS_URL", "redis://redis:6379/0"), decode_responses=True)

# CHALLENGE 5 -- cross-tenant cache leak. The key should be namespaced
# per-org (e.g. f"projects:{org_id}") but is a single shared key instead.
# Log in as org A, list projects (populates the cache), then log in as org B
# and list projects within the 30s TTL window -- you'll get org A's data back.
# The same lack of namespacing is used for the shared rate-limit bucket below.


def get_cached_project_list(org_id: int):
    raw = r.get("projects:list")  # BUG: no org_id in the key
    return json.loads(raw) if raw else None


def set_cached_project_list(org_id: int, data):
    r.setex("projects:list", 30, json.dumps(data))


def shared_rate_limit(path: str, limit: int = 60, window: int = 60) -> bool:
    """SoW 4.5: per-tenant rate limiting. The key has no tenant identity, so
    every operator of every org draws from the same bucket -- one tenant can
    exhaust it and degrade the service for all the others."""
    key = f"ratelimit:{path}"
    count = r.incr(key)
    if count == 1:
        r.expire(key, window)
    return count <= limit
