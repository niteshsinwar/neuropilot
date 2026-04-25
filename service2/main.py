"""
NeuroPilot — Service 2: Curriculum Planner
Receives milestone POSTs from Service 1 and silently replans the curriculum.
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from agents.planner_agent import PlannerAgent
from config import Settings, get_settings
from services.firestore_svc import FirestoreService

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger(__name__)


class AppState:
    planner: PlannerAgent
    firestore: FirestoreService


app_state = AppState()


@asynccontextmanager
async def lifespan(app: FastAPI):
    cfg = get_settings()
    logger.info("Starting NeuroPilot Service 2", extra={"project": cfg.project_id})
    app_state.planner = PlannerAgent(cfg.project_id, cfg.location, cfg.model_name)
    app_state.firestore = FirestoreService(cfg.project_id)
    yield
    logger.info("Service 2 shutdown")


app = FastAPI(title="NeuroPilot Service 2 — Planner", version="1.0.0", lifespan=lifespan)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    return response


@app.get("/health")
async def health():
    return {"status": "ok", "service": "neuropilot-s2"}


class MilestonePayload(BaseModel):
    user_id: str = Field(min_length=1, max_length=128)
    topic_id: str = Field(min_length=1, max_length=128)
    verdict: str
    score: int = Field(ge=0, le=100)
    curriculum: dict
    user_profile: dict
    session_turns: list[dict] = Field(default_factory=list)


@app.post("/internal/milestone")
async def receive_milestone(
    payload: MilestonePayload,
    authorization: str = Header(...),
):
    """
    Called by Service 1 after each topic completion.
    Validates shared secret, replans curriculum, writes back to Firestore.
    """
    cfg = get_settings()
    expected = f"Bearer {cfg.internal_secret}"
    if authorization != expected:
        raise HTTPException(status_code=401, detail="Unauthorized")

    logger.info(
        "Milestone received",
        extra={"user_id": payload.user_id, "topic_id": payload.topic_id, "verdict": payload.verdict},
    )

    decision = app_state.planner.replan(payload.model_dump())

    updated_topics = decision.get("updated_topics", [])
    if updated_topics and decision.get("action") != "no_change":
        # Merge updated remaining topics back with already-completed ones
        all_topics = payload.curriculum.get("topics", [])
        completed = [t for t in all_topics if t.get("status") == "completed" or t.get("id") == payload.topic_id]
        merged = completed + updated_topics
        await app_state.firestore.replace_topics(payload.user_id, merged)
        logger.info(
            "Curriculum updated",
            extra={"action": decision["action"], "topic_count": len(merged)},
        )

    return {
        "status": "ok",
        "action": decision.get("action"),
        "reasoning": decision.get("reasoning"),
    }
