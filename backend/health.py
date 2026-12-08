"""
Health check for monitoring (GET /api/health, deploy/monitor.sh, an
external uptime service).

The Celery side proves itself with a heartbeat: every dispatch_due_signers
run (beat -> worker, every 5 s) stores a timestamp in Redis. If it is older
than HEARTBEAT_MAX_AGE, beat or the worker has stopped and signings no
longer move forward.
"""

import os
import time

import redis

HEARTBEAT_KEY = "health:worker_heartbeat"
HEARTBEAT_MAX_AGE = 120  # seconds

_redis = redis.Redis.from_url(
    os.environ.get("REDIS_URL", "redis://localhost:6379/0"),
    socket_timeout=2,
    socket_connect_timeout=2,
)


def record_heartbeat():
    try:
        _redis.set(HEARTBEAT_KEY, str(time.time()), ex=HEARTBEAT_MAX_AGE * 10)
    except redis.RedisError:
        pass


def health_status():
    """{"ok": bool, "checks": {...}}; never raises."""
    from database import execute_query

    checks = {}

    try:
        execute_query("SELECT 1;", fetchone=True)
        checks["database"] = "ok"
    except Exception:
        checks["database"] = "down"

    try:
        _redis.ping()
        checks["redis"] = "ok"
        beat = _redis.get(HEARTBEAT_KEY)
        age = time.time() - float(beat) if beat else None
        checks["worker"] = "ok" if age is not None and age < HEARTBEAT_MAX_AGE else "stalled"
    except redis.RedisError:
        checks["redis"] = "down"
        checks["worker"] = "unknown"

    return {"ok": all(value == "ok" for value in checks.values()), "checks": checks}
