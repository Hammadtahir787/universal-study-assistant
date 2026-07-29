"""
Redis Cache Service — services/cache.py

Manages async connection to Redis for caching LLM responses.
Uses the SHA-256 hash of the lecture text as the key.
"""

import json
import logging
from typing import Optional, Any
import redis.asyncio as redis
from redis.exceptions import ConnectionError, TimeoutError

from config import settings

logger = logging.getLogger("lms-assistant.cache")

# Global Redis client instance
redis_client: Optional[redis.Redis] = None


async def get_redis() -> Optional[redis.Redis]:
    """Get or initialize the Redis client."""
    global redis_client
    if redis_client is None:
        try:
            redis_client = redis.from_url(
                settings.redis_url,
                decode_responses=True,
                socket_timeout=2.0
            )
            # Ping to check connection
            await redis_client.ping()
            logger.info("✅ Connected to Redis cache")
        except (ConnectionError, TimeoutError) as e:
            logger.warning(f"⚠️ Could not connect to Redis: {e}. Caching disabled.")
            redis_client = None
    return redis_client


async def get_cached_result(prefix: str, content_hash: str) -> Optional[Any]:
    """
    Retrieve a cached JSON result.
    Key format: lms:{prefix}:{hash} (e.g. lms:summary:a1b2c3...)
    """
    client = await get_redis()
    if not client:
        return None

    key = f"lms:{prefix}:{content_hash}"
    try:
        cached = await client.get(key)
        if cached:
            logger.debug(f"Cache HIT for {key}")
            return json.loads(cached)
        return None
    except Exception as e:
        logger.warning(f"Cache read error: {e}")
        return None


async def set_cached_result(prefix: str, content_hash: str, data: Any) -> None:
    """
    Store a JSON result in the cache.
    """
    client = await get_redis()
    if not client:
        return

    key = f"lms:{prefix}:{content_hash}"
    try:
        # Serialize to JSON string
        json_data = json.dumps(data)
        await client.set(key, json_data, ex=settings.cache_ttl_seconds)
        logger.debug(f"Cache SET for {key}")
    except Exception as e:
        logger.warning(f"Cache write error: {e}")
