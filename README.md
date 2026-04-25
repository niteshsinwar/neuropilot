# NeuroPilot — AI Learning Co-Pilot

> **Hackathon submission** · hack2skill PromptWars · Vertical: Education

NeuroPilot is a production-quality, two-agent adaptive learning platform built on Google Cloud. A learner describes what they want to learn; NeuroPilot builds a personalised curriculum, teaches it phase-by-phase, assesses understanding in real time, and silently replans the path as the learner progresses.

---

## Architecture

```
Browser (Next.js + Tailwind)
        │  SSE + REST
        ▼
┌─────────────────────────┐      HTTP POST (milestone)      ┌──────────────────────┐
│  Service 1 — Educator   │ ─────────────────────────────▶  │ Service 2 — Planner  │
│  FastAPI · Vertex AI    │                                  │ FastAPI · Vertex AI  │
│  Gemini 2.5 Flash       │ ◀─────────────────────────────  │ Gemini 2.5 Flash     │
│  Imagen 3               │       replanned topics           │                      │
└────────────┬────────────┘                                  └──────────┬───────────┘
             │                                                          │
             └──────────────────────┬───────────────────────────────────┘
                                    │
                              Cloud Firestore
                              BigQuery
                              Cloud NLP
                              Cloud Translation
```

### Service 1 — Educator
Handles all learner-facing interactions:
- **Onboarding Agent** — 3-5 turn conversation → structured curriculum via Gemini function calling
- **Teaching Agent** — 4-phase lessons (Learn → Practice → Test → Feedback) with SSE streaming
- **Assessment Agent** — Gemini semantic scoring + Cloud NLP sentiment → [0,1] understanding score
- **Imagen 3** — Non-blocking concept diagram generation injected after text streams
- **Cloud Translation** — Multilingual input/output support

### Service 2 — Planner
Silent background replanner:
- Receives milestone POST on each topic completion
- **Planner Agent** — Gemini function calling → structured curriculum update decision
- Writes updated topic list back to Firestore

---

## Google Services Used

| Service | Usage |
|---|---|
| Vertex AI Gemini 2.5 Flash | All agents (onboarding, teaching, assessment, planning) |
| Vertex AI Imagen 3 | Concept diagram generation |
| Cloud Firestore | User profiles, curricula, session history, scores |
| BigQuery | Learning events table, session summaries, analytics queries |
| Cloud Natural Language API | Sentiment analysis → understanding score |
| Cloud Translation API | Multilingual learner support |
| Cloud Run | Service 1 and Service 2 deployment |
| Secret Manager | Internal service-to-service shared secret |
| Cloud Build | Container image builds |
| Artifact Registry | Docker image storage |

---

## 4-Phase Teaching Model

```
LEARN     Rich explanation — markdown, tables, code, analogies, concept diagram
PRACTICE  2 guided exercises with worked examples and feedback
TEST      3 questions (multiple choice + conceptual + apply-it)
FEEDBACK  Scored summary → verdict: ready_to_advance | needs_review
          └─ fires milestone → Service 2 replans remaining curriculum
```

---

## Local Development

### Prerequisites
- Python 3.12+
- Node.js 18+
- `gcloud auth application-default login`

### Service 1

```bash
cd service1
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
GOOGLE_CLOUD_PROJECT=hack2skill-promptwar uvicorn main:app --reload --port 8080
```

### Service 2

```bash
cd service2
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
GOOGLE_CLOUD_PROJECT=hack2skill-promptwar uvicorn main:app --reload --port 8081
```

### Frontend

```bash
cd frontend
npm install
NEXT_PUBLIC_API_URL=http://localhost:8080 npm run dev
```

### Tests

```bash
pip install pytest
pytest tests/ -v
```

---

## Deployment

```bash
chmod +x deploy.sh
./deploy.sh
```

The script:
1. Enables all required GCP APIs
2. Creates a service account with least-privilege IAM roles
3. Builds and pushes Docker images via Cloud Build
4. Deploys Service 2 first (gets its URL)
5. Deploys Service 1 with Service 2 URL in environment

---

## Design Decisions

**Milestone-based coupling** — Service 2 is only called on topic completion, not every message. This reduces latency for the learner, keeps costs low, and avoids tight coupling on the hot path.

**Non-blocking image generation** — Imagen 3 runs as an `asyncio.create_task`. The learner's text streams immediately; the diagram appears when ready.

**Gemini function calling for structure** — Both the onboarding agent and planner agent use `FunctionDeclaration` to guarantee structured JSON output. No brittle regex parsing of free text.

**Three-weight understanding score** — `0.7 × Gemini semantic score + 0.3 × NLP sentiment`. Gemini is accurate but slow; NLP is fast. The blend gives a good signal with reasonable cost.

**Next.js static export** — Frontend is built to a static `out/` directory and served by Service 1's FastAPI static mount. No extra Cloud Run service for the frontend.
