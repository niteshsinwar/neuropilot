"""
NeuroPilot — Service 1: Teaching & Onboarding
FastAPI app exposing all learner-facing endpoints.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from collections import defaultdict
from contextlib import asynccontextmanager
from typing import AsyncGenerator

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from agents.assessment_agent import AssessmentAgent
from agents.onboarding_agent import OnboardingAgent
from agents.teaching_agent import Phase, TeachingAgent
from config import get_settings
from services.bigquery_svc import BigQueryService
from services.firestore_svc import FirestoreService
from services.imagen_svc import ImagenService
from services.language_svc import LanguageService

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger(__name__)

# ── Rate limiter (token bucket per user) ─────────────────────────────────────

_BUCKETS: dict[str, dict] = defaultdict(lambda: {"tokens": 20.0, "last": time.monotonic()})
_RATE = 10.0   # tokens per minute refill
_CAPACITY = 20.0


def _check_rate(user_id: str) -> bool:
    bucket = _BUCKETS[user_id]
    now = time.monotonic()
    elapsed = now - bucket["last"]
    bucket["tokens"] = min(_CAPACITY, bucket["tokens"] + elapsed * (_RATE / 60))
    bucket["last"] = now
    if bucket["tokens"] >= 1:
        bucket["tokens"] -= 1
        return True
    return False


# ── App state ────────────────────────────────────────────────────────────────

class AppState:
    onboarding: OnboardingAgent
    teaching: TeachingAgent
    assessment: AssessmentAgent
    firestore: FirestoreService
    imagen: ImagenService
    bigquery: BigQueryService
    language: LanguageService


app_state = AppState()


@asynccontextmanager
async def lifespan(app: FastAPI):
    cfg = get_settings()
    logger.info("Starting NeuroPilot Service 1", extra={"project": cfg.project_id, "dev": cfg.dev_mode})

    app_state.onboarding = OnboardingAgent(cfg.project_id, cfg.location, cfg.model_name)
    app_state.teaching = TeachingAgent(cfg.project_id, cfg.location, cfg.model_name)
    app_state.assessment = AssessmentAgent(cfg.project_id, cfg.location, cfg.model_name)
    app_state.firestore = FirestoreService(cfg.project_id)
    app_state.imagen = ImagenService(cfg.project_id, cfg.location)
    app_state.bigquery = BigQueryService(cfg.project_id)
    app_state.language = LanguageService()

    yield
    logger.info("Service 1 shutdown")


# ── FastAPI app ──────────────────────────────────────────────────────────────

app = FastAPI(
    title="NeuroPilot Service 1",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), microphone=()"
    return response


app.mount("/static", StaticFiles(directory="static"), name="static")


@app.get("/", include_in_schema=False)
async def root():
    return FileResponse("static/index.html")


@app.get("/health")
async def health():
    return {"status": "ok", "service": "neuropilot-s1"}


# ── Pydantic models ───────────────────────────────────────────────────────────

def _strip(v: str) -> str:
    v = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", v)
    return v[:4000]


class OnboardTurnRequest(BaseModel):
    user_id: str = Field(min_length=1, max_length=128)
    message: str = Field(min_length=1, max_length=2000)

    @field_validator("message", mode="before")
    @classmethod
    def clean(cls, v):
        return _strip(str(v))


class TeachRequest(BaseModel):
    user_id: str = Field(min_length=1, max_length=128)
    topic_id: str = Field(min_length=1, max_length=128)
    phase: str = Field(default="learn")
    message: str = Field(min_length=1, max_length=4000)

    @field_validator("message", mode="before")
    @classmethod
    def clean(cls, v):
        return _strip(str(v))


class MetricsRequest(BaseModel):
    user_id: str = Field(min_length=1, max_length=128)


# ── Onboarding endpoints ──────────────────────────────────────────────────────

@app.get("/api/onboard/start")
async def onboard_start(user_id: str):
    """Return opening message and create/update user document."""
    await app_state.firestore.upsert_user(user_id, {"onboarding_started": True})
    msg = app_state.onboarding.start()
    return {"message": msg}


@app.post("/api/onboard/chat")
async def onboard_chat(req: OnboardTurnRequest):
    """Process one onboarding turn. Returns message or curriculum."""
    if not _check_rate(req.user_id):
        raise HTTPException(status_code=429, detail="Rate limit exceeded")

    # Load conversation history
    history = await app_state.firestore.get_session(req.user_id, "onboarding")

    # Optionally translate input
    english_msg, lang = app_state.language.maybe_translate_input(req.message)

    result = app_state.onboarding.chat(history, english_msg)

    # Save the turn (store original + model response)
    model_text = result.get("text", "[curriculum generated]")
    if result["type"] == "curriculum":
        model_text = "[curriculum generated]"

    await app_state.firestore.append_turn(
        req.user_id, "onboarding", "onboarding", req.message, model_text
    )

    if result["type"] == "curriculum":
        curriculum = result["data"]
        # Add status field to each topic
        for topic in curriculum["topics"]:
            topic["status"] = "pending"

        await app_state.firestore.save_curriculum(req.user_id, curriculum)
        await app_state.firestore.upsert_user(
            req.user_id,
            {
                "level": curriculum["experience_level"],
                "style": curriculum["learning_style"],
                "concept": curriculum["concept"],
                "onboarding_complete": True,
                "language": lang,
            },
        )
        return {"type": "curriculum", "data": curriculum}

    # Translate response back if needed
    response_text = result["text"]
    if lang != "en":
        response_text = app_state.language.translate_from_english(response_text, lang)

    return {"type": "message", "text": response_text}


@app.get("/api/curriculum/{user_id}")
async def get_curriculum(user_id: str):
    curriculum = await app_state.firestore.get_curriculum(user_id)
    if not curriculum:
        raise HTTPException(status_code=404, detail="No curriculum found")
    return curriculum


@app.get("/api/curriculum/{user_id}/diff")
async def get_curriculum_diff(user_id: str, since: str):
    """
    Return curriculum changes since a given ISO timestamp.
    Client sends the `updated_at` of its last known version.
    Returns {changed: bool, added: [...], removed: [...], modified: [...], curriculum: {...}}
    """
    curriculum = await app_state.firestore.get_curriculum(user_id)
    if not curriculum:
        raise HTTPException(status_code=404, detail="No curriculum found")

    # Parse both timestamps for reliable comparison (handles URL-decoded '+' → ' ')
    from datetime import datetime as _dt
    server_ts = curriculum.get("updated_at", "")
    try:
        since_clean = since.replace(" ", "+")  # URL decoding may convert + to space
        server_dt = _dt.fromisoformat(server_ts)
        since_dt  = _dt.fromisoformat(since_clean)
        if server_dt <= since_dt:
            return {"changed": False}
    except ValueError:
        pass  # If parse fails, assume changed

    # We can't reconstruct exact old state, so we return topics with their
    # individual updated_at to let the client determine what changed
    return {
        "changed": True,
        "updated_at": server_ts,
        "curriculum": curriculum,
    }


# ── Teaching endpoints ────────────────────────────────────────────────────────

@app.post("/api/teach/stream")
async def teach_stream(req: TeachRequest):
    """
    SSE stream for teaching. Handles all 4 phases.
    After FEEDBACK phase completes, fires milestone to Service 2.
    """
    if not _check_rate(req.user_id):
        raise HTTPException(status_code=429, detail="Rate limit exceeded")

    user = await app_state.firestore.get_user(req.user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    curriculum = await app_state.firestore.get_curriculum(req.user_id)
    if not curriculum:
        raise HTTPException(status_code=404, detail="No curriculum found")

    # Find topic
    topics = curriculum.get("topics", [])
    topic = next((t for t in topics if t["id"] == req.topic_id), None)
    if not topic:
        raise HTTPException(status_code=404, detail="Topic not found")

    level = user.get("level", "intermediate")
    style = user.get("style", "example_based")
    user_lang = user.get("language", "en")

    try:
        phase = Phase(req.phase)
    except ValueError:
        raise HTTPException(status_code=400, detail=f"Invalid phase: {req.phase}")

    history = await app_state.firestore.get_session_by_phase(req.user_id, req.topic_id, req.phase)

    async def event_stream() -> AsyncGenerator[str, None]:
        full_response = []
        assessment_result = None

        # Announce which GCP services will be used for this request
        active_services = ["gemini", "firestore", "bigquery"]
        if user_lang != "en":
            active_services.append("translation")
        if phase != Phase.LEARN:
            active_services.append("nlp")
        if phase == Phase.LEARN:
            active_services.append("imagen")
        yield f"data: {json.dumps({'type': 'services_active', 'services': active_services})}\n\n"

        async for token in app_state.teaching.stream_response(
            phase=phase,
            topic_title=topic["title"],
            topic_description=topic["description"],
            level=level,
            style=style,
            history=history,
            user_message=req.message,
        ):
            full_response.append(token)
            yield f"data: {json.dumps({'type': 'token', 'text': token})}\n\n"

        full_text = "".join(full_response)

        # Save turn to Firestore
        await app_state.firestore.append_turn(
            req.user_id, req.topic_id, req.phase, req.message, full_text
        )

        # NLP sentiment on learner message
        sentiment = app_state.language.analyse_sentiment(req.message)

        # Assess learner response (non-LEARN phases)
        if phase != Phase.LEARN:
            assessment_result = app_state.assessment.score_response(
                topic_title=topic["title"],
                question=req.message,
                learner_answer=req.message,
            )
            understanding = app_state.assessment.compute_understanding_score(
                message=req.message,
                nlp_sentiment=sentiment,
                gemini_score=assessment_result["score"],
            )
            await app_state.firestore.record_score(req.user_id, req.topic_id, understanding)

            # BQ event
            app_state.bigquery.stream_event(
                user_id=req.user_id,
                topic_id=req.topic_id,
                phase=req.phase,
                score=understanding,
                understanding_level=assessment_result.get("understanding_level"),
            )

            yield f"data: {json.dumps({'type': 'service_fired', 'name': 'nlp'})}\n\n"
            yield f"data: {json.dumps({'type': 'assessment', 'data': assessment_result})}\n\n"

        # FEEDBACK phase — parse verdict and fire milestone
        if phase == Phase.FEEDBACK:
            verdict_data = _parse_feedback_json(full_text)
            if verdict_data:
                final_score = verdict_data.get("score", 50)
                verdict = verdict_data.get("verdict", "needs_review")

                await app_state.firestore.update_topic_status(
                    req.user_id, req.topic_id,
                    status="completed" if verdict == "ready_to_advance" else "review",
                    score=final_score / 100.0,
                )
                await app_state.firestore.increment_streak(req.user_id)

                # BQ summary
                app_state.bigquery.stream_summary(
                    user_id=req.user_id,
                    topic_id=req.topic_id,
                    topic_title=topic["title"],
                    final_score=final_score,
                    verdict=verdict,
                    strengths=verdict_data.get("strengths", []),
                    gaps=verdict_data.get("gaps", []),
                )

                # Mark planner as in-progress so frontend can show buffering
                await app_state.firestore.set_planner_status(req.user_id, in_progress=True)

                # Fire milestone to Service 2 (non-blocking)
                # Include full session turns so planner has rich interaction context
                full_session = await app_state.firestore.get_session(req.user_id, req.topic_id)
                asyncio.create_task(
                    _fire_milestone(
                        user_id=req.user_id,
                        topic_id=req.topic_id,
                        verdict=verdict,
                        score=final_score,
                        curriculum=curriculum,
                        user=user,
                        session_turns=full_session,
                    )
                )

                yield f"data: {json.dumps({'type': 'verdict', 'data': verdict_data})}\n\n"

                # Check if all topics are now complete → trigger final concept summary
                updated_curriculum = await app_state.firestore.get_curriculum(req.user_id)
                all_done = updated_curriculum and all(
                    t.get("status") == "completed"
                    for t in updated_curriculum.get("topics", [])
                )
                if all_done:
                    yield f"data: {json.dumps({'type': 'all_topics_complete'})}\n\n"

        # Trigger background Imagen generation for LEARN phase
        if phase == Phase.LEARN:
            asyncio.create_task(
                _generate_and_push_image(req.user_id, req.topic_id, topic)
            )

        yield f"data: {json.dumps({'type': 'done'})}\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")


def _parse_feedback_json(text: str) -> dict | None:
    """Extract the JSON block from FEEDBACK phase response."""
    match = re.search(r"```json\s*(\{.*?\})\s*```", text, re.DOTALL)
    if match:
        try:
            return json.loads(match.group(1))
        except json.JSONDecodeError:
            pass
    return None


async def _generate_and_push_image(user_id: str, topic_id: str, topic: dict) -> None:
    """Background task: generate diagram and store in Firestore."""
    try:
        b64 = await app_state.imagen.generate_concept_diagram(
            topic["title"], topic["description"]
        )
        if b64:
            await app_state.firestore.upsert_user(
                user_id,
                {f"diagram_{topic_id}": b64},
            )
            logger.info("Diagram stored", extra={"topic_id": topic_id})
    except Exception as exc:
        logger.warning("Background imagen task failed", extra={"error": str(exc)})


async def _fire_milestone(
    user_id: str,
    topic_id: str,
    verdict: str,
    score: int,
    curriculum: dict,
    user: dict,
    session_turns: list[dict] | None = None,
) -> None:
    """POST milestone payload to Service 2. Clears planner_in_progress when done."""
    cfg = get_settings()
    payload = {
        "user_id": user_id,
        "topic_id": topic_id,
        "verdict": verdict,
        "score": score,
        "curriculum": curriculum,
        "user_profile": {
            "level": user.get("level"),
            "style": user.get("style"),
            "streak_days": user.get("streak_days", 0),
        },
        # Full session turns give planner rich interaction context
        "session_turns": session_turns or [],
    }
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            r = await client.post(
                f"{cfg.service2_url}/internal/milestone",
                json=payload,
                headers={"Authorization": f"Bearer {cfg.internal_secret}"},
            )
            r.raise_for_status()
            logger.info("Milestone sent to Service 2", extra={"topic_id": topic_id, "verdict": verdict})
    except Exception as exc:
        logger.warning("Milestone fire failed", extra={"error": str(exc)})
    finally:
        # Always clear in-progress flag so frontend unblocks
        await app_state.firestore.set_planner_status(user_id, in_progress=False)


# ── Metrics endpoints ─────────────────────────────────────────────────────────

@app.get("/api/metrics/{user_id}")
async def get_metrics(user_id: str):
    metrics = await app_state.firestore.get_metrics(user_id)
    trend = app_state.bigquery.query_user_trend(user_id)
    return {"firestore": metrics, "trend": trend}


@app.get("/api/metrics/{user_id}/topic/{topic_id}")
async def get_topic_metrics(user_id: str, topic_id: str):
    scores = await app_state.firestore.get_topic_scores(user_id, topic_id)
    return {"topic_id": topic_id, "scores": scores}


@app.get("/api/diagram/{user_id}/{topic_id}")
async def get_diagram(user_id: str, topic_id: str):
    user = await app_state.firestore.get_user(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    b64 = user.get(f"diagram_{topic_id}")
    if not b64:
        raise HTTPException(status_code=404, detail="Diagram not ready yet")
    return {"image_b64": b64}


@app.get("/api/user/{user_id}")
async def get_user(user_id: str):
    user = await app_state.firestore.get_user(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


# ── Planner status endpoint ───────────────────────────────────────────���───────

@app.get("/api/planner/status/{user_id}")
async def planner_status(user_id: str):
    """Poll this to know if Service 2 is still replanning. Used for 'Next Topic' buffering."""
    status = await app_state.firestore.get_planner_status(user_id)
    return {"in_progress": status}


# ── Concept summary (all topics done) ────────────────────────────────────────

@app.post("/api/summary/{user_id}")
async def generate_summary(user_id: str):
    """
    Called when all topics are complete.
    Uses Gemini to generate area-wise scores + overall feedback for the full concept.
    """
    user = await app_state.firestore.get_user(user_id)
    curriculum = await app_state.firestore.get_curriculum(user_id)
    metrics = await app_state.firestore.get_metrics(user_id)

    if not user or not curriculum:
        raise HTTPException(status_code=404, detail="User or curriculum not found")

    topics = curriculum.get("topics", [])
    topic_summaries = []
    for t in topics:
        scores = metrics.get(t["id"], [])
        avg = round(sum(scores) / len(scores) * 100, 1) if scores else 0
        topic_summaries.append({
            "title": t["title"],
            "difficulty": t["difficulty"],
            "avg_score": avg,
            "completion_score": round((t.get("completion_score") or 0) * 100, 1),
            "status": t.get("status"),
        })

    prompt = (
        f"The learner has completed all topics in: {curriculum.get('concept')}.\n"
        f"Level: {user.get('level')}, Style: {user.get('style')}\n\n"
        f"Topic performance:\n"
        + "\n".join(
            f"  - {t['title']} ({t['difficulty']}): avg {t['avg_score']}%, final {t['completion_score']}%"
            for t in topic_summaries
        )
        + "\n\nGenerate a comprehensive learning journey summary with:\n"
        "1. Overall mastery score\n2. Area-wise performance analysis\n"
        "3. Top 3 strengths\n4. Top 3 areas to continue developing\n"
        "5. Recommended next steps / advanced topics\n"
        "6. A motivational closing message\n"
        "Format in clear markdown with headers."
    )

    async def stream():
        async for token in app_state.teaching.stream_response(
            phase=Phase.FEEDBACK,
            topic_title=curriculum.get("concept", ""),
            topic_description="Full concept mastery summary",
            level=user.get("level", "intermediate"),
            style=user.get("style", "example_based"),
            history=[],
            user_message=prompt,
        ):
            yield f"data: {json.dumps({'type': 'token', 'text': token})}\n\n"
        yield f"data: {json.dumps({'type': 'done', 'topic_summaries': topic_summaries})}\n\n"

    return StreamingResponse(stream(), media_type="text/event-stream")
