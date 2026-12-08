"""
Small fixed-window rate limiter on Redis (the Celery broker).

    if not allow("login-ip", client_ip(), limit=20, window=900):
        return too_many()

Fails open: if Redis is unreachable, requests are allowed (the app cannot
work without Redis anyway, and a lockout of everyone would be worse).
"""

import os

import redis
from flask import jsonify, request

_client = redis.Redis.from_url(
    os.environ.get("REDIS_URL", "redis://localhost:6379/0"),
    socket_timeout=1,
    socket_connect_timeout=1,
)


def client_ip():
    """
    The visitor's IP. Behind the tunnels/proxy the API only sees
    127.0.0.1, so trust the proxy headers (the API is never reachable
    directly from outside).

    TRUSTED_PROXY=caddy (docker-compose): only the address Caddy itself
    appends counts. Caddy replaces X-Forwarded-For from untrusted clients,
    and a CF-Connecting-IP header sent by a client is ignored, so the limit
    cannot be dodged by forging headers.
    """
    if os.environ.get("TRUSTED_PROXY", "").lower() == "caddy":
        forwarded = (request.headers.get("X-Forwarded-For") or "").split(",")
        return forwarded[-1].strip() or request.remote_addr or "unknown"

    # Demo through a Cloudflare tunnel / local test stack: Cloudflare sets
    # CF-Connecting-IP itself; tests send their own X-Forwarded-For.
    return (
        request.headers.get("CF-Connecting-IP")
        or (request.headers.get("X-Forwarded-For") or "").split(",")[0].strip()
        or request.remote_addr
        or "unknown"
    )


def allow(bucket, key, limit, window):
    """True if this is at most the `limit`-th hit of `key` in `window` seconds."""
    name = f"ratelimit:{bucket}:{str(key).lower()}"
    try:
        count = _client.incr(name)
        if count == 1:
            _client.expire(name, window)
        return count <= limit
    except redis.RedisError:
        return True


def too_many(message="Too many requests. Please try again later."):
    return jsonify(error=message), 429
