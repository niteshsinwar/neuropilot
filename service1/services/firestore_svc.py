"""
Firestore service — single source of truth for all NeuroPilot state.

Collections:
  users/{user_id}                — profile, level, style, streak
  curricula/{user_id}            — full topic list with status
  sessions/{user_id}/{topic_id}  — per-phase conversation history
  metrics/{user_id}              — rolling understanding scores per topic
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Optional

from google.cloud import firestore
from google.cloud.firestore_v1.async_client import AsyncClient

logger = logging.getLogger(__name__)


class FirestoreService:

    def __init__(self, project: str) -> None:
        self._db: AsyncClient = firestore.AsyncClient(project=project)
        logger.info("FirestoreService ready", extra={"project": project})

    # ── Users ─────────────────────────────────────────────────────────────────

    async def upsert_user(self, user_id: str, data: dict) -> None:
        data["updated_at"] = datetime.now(timezone.utc).isoformat()
        await self._db.collection("users").document(user_id).set(data, merge=True)

    async def get_user(self, user_id: str) -> Optional[dict]:
        doc = await self._db.collection("users").document(user_id).get()
        return doc.to_dict() if doc.exists else None

    async def increment_streak(self, user_id: str) -> None:
        await self._db.collection("users").document(user_id).update(
            {"streak_days": firestore.Increment(1), "last_active": datetime.now(timezone.utc).isoformat()}
        )

    # ── Curriculum ────────────────────────────────────────────────────────────

    async def save_curriculum(self, user_id: str, curriculum: dict) -> None:
        curriculum["created_at"] = datetime.now(timezone.utc).isoformat()
        curriculum["updated_at"] = curriculum["created_at"]
        await self._db.collection("curricula").document(user_id).set(curriculum)

    async def get_curriculum(self, user_id: str) -> Optional[dict]:
        doc = await self._db.collection("curricula").document(user_id).get()
        return doc.to_dict() if doc.exists else None

    async def update_topic_status(
        self, user_id: str, topic_id: str, status: str, score: float | None = None
    ) -> None:
        """Update a single topic's status within the curriculum document."""
        doc_ref = self._db.collection("curricula").document(user_id)
        doc = await doc_ref.get()
        if not doc.exists:
            return
        curriculum = doc.to_dict()
        topics = curriculum.get("topics", [])
        for topic in topics:
            if topic.get("id") == topic_id:
                topic["status"] = status
                topic["updated_at"] = datetime.now(timezone.utc).isoformat()
                if score is not None:
                    topic["completion_score"] = score
                break
        await doc_ref.update({"topics": topics, "updated_at": datetime.now(timezone.utc).isoformat()})

    async def replace_topics(self, user_id: str, topics: list[dict]) -> None:
        """Used by Service 2 to write the replanned topic list."""
        await self._db.collection("curricula").document(user_id).update(
            {"topics": topics, "updated_at": datetime.now(timezone.utc).isoformat()}
        )

    async def set_planner_status(self, user_id: str, in_progress: bool) -> None:
        """Flag whether the background planner is currently running for this user."""
        await self._db.collection("curricula").document(user_id).set(
            {"planner_in_progress": in_progress}, merge=True
        )

    async def get_planner_status(self, user_id: str) -> bool:
        doc = await self._db.collection("curricula").document(user_id).get()
        if not doc.exists:
            return False
        return bool(doc.to_dict().get("planner_in_progress", False))

    # ── Sessions ──────────────────────────────────────────────────────────────

    async def append_turn(
        self, user_id: str, topic_id: str, phase: str, user_msg: str, model_msg: str
    ) -> None:
        ref = self._db.collection("sessions").document(f"{user_id}_{topic_id}")
        turn = {
            "phase": phase,
            "user": user_msg,
            "model": model_msg,
            "ts": datetime.now(timezone.utc).isoformat(),
        }
        await ref.set({"turns": firestore.ArrayUnion([turn])}, merge=True)

    async def get_session(self, user_id: str, topic_id: str) -> list[dict]:
        doc = await self._db.collection("sessions").document(f"{user_id}_{topic_id}").get()
        if not doc.exists:
            return []
        return doc.to_dict().get("turns", [])

    async def get_session_by_phase(self, user_id: str, topic_id: str, phase: str) -> list[dict]:
        turns = await self.get_session(user_id, topic_id)
        return [t for t in turns if t.get("phase") == phase]

    # ── Metrics ───────────────────────────────────────────────────────────────

    async def record_score(self, user_id: str, topic_id: str, score: float) -> None:
        ref = self._db.collection("metrics").document(user_id)
        await ref.set(
            {
                topic_id: firestore.ArrayUnion([round(score, 3)]),
                "all_scores": firestore.ArrayUnion([round(score, 3)]),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            },
            merge=True,
        )

    async def get_metrics(self, user_id: str) -> dict:
        doc = await self._db.collection("metrics").document(user_id).get()
        return doc.to_dict() if doc.exists else {}

    async def get_topic_scores(self, user_id: str, topic_id: str) -> list[float]:
        metrics = await self.get_metrics(user_id)
        return metrics.get(topic_id, [])
