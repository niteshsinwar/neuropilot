"""Firestore service for Service 2 — only the methods it needs."""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from google.cloud import firestore
from google.cloud.firestore_v1.async_client import AsyncClient

logger = logging.getLogger(__name__)


class FirestoreService:

    def __init__(self, project: str) -> None:
        self._db: AsyncClient = firestore.AsyncClient(project=project)

    async def replace_topics(self, user_id: str, topics: list[dict]) -> None:
        await self._db.collection("curricula").document(user_id).update(
            {"topics": topics, "updated_at": datetime.now(timezone.utc).isoformat()}
        )
