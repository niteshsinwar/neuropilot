"""
Assessment Agent — analyses learner responses for understanding signals.

Uses two complementary techniques:
  1. Cloud Natural Language API sentiment analysis (emotional understanding signal)
  2. Gemini-based scoring (semantic correctness of answers)

Combines both into a single [0, 1] understanding score used by:
  - The teaching agent (to decide when to advance phases)
  - Service 2 (curriculum planner) via the milestone payload
"""

from __future__ import annotations

import json
import logging
import re

import vertexai
from vertexai.generative_models import GenerativeModel, GenerationConfig

logger = logging.getLogger(__name__)

_SCORING_SYSTEM = """You are an expert educational assessor.
Evaluate the learner's response and return ONLY valid JSON with this exact schema:
{
  "score": <integer 0-100>,
  "understanding_level": "<high|medium|low>",
  "key_concepts_demonstrated": ["..."],
  "misconceptions": ["..."],
  "encouragement": "<one sentence of specific, genuine encouragement>"
}
No markdown fences. No extra text. Only the JSON object.
"""

_GEN_CONFIG = GenerationConfig(temperature=0.2, max_output_tokens=512)


class AssessmentAgent:
    """Scores learner responses using Gemini + optional Cloud NLP sentiment."""

    def __init__(self, project: str, location: str, model_name: str) -> None:
        vertexai.init(project=project, location=location)
        self._model = GenerativeModel(
            model_name=model_name,
            system_instruction=_SCORING_SYSTEM,
            generation_config=_GEN_CONFIG,
        )

    def score_response(
        self,
        topic_title: str,
        question: str,
        learner_answer: str,
        expected_concepts: list[str] | None = None,
    ) -> dict:
        """
        Score a learner answer semantically using Gemini.
        Returns a structured assessment dict.
        Falls back to neutral score on any API failure.
        """
        concepts_hint = (
            f"Key concepts expected: {', '.join(expected_concepts)}\n" if expected_concepts else ""
        )
        prompt = (
            f"Topic: {topic_title}\n"
            f"Question: {question}\n"
            f"{concepts_hint}"
            f"Learner answer: {learner_answer}"
        )

        try:
            response = self._model.generate_content(prompt)
            raw = response.text.strip()
            # Strip markdown fences if present despite instructions
            raw = re.sub(r"```(?:json)?\n?", "", raw).strip().rstrip("```").strip()
            result = json.loads(raw)
            return {
                "score": max(0, min(100, int(result.get("score", 50)))),
                "understanding_level": result.get("understanding_level", "medium"),
                "key_concepts_demonstrated": result.get("key_concepts_demonstrated", []),
                "misconceptions": result.get("misconceptions", []),
                "encouragement": result.get("encouragement", "Keep going!"),
            }
        except Exception as exc:
            logger.warning("Assessment scoring failed", extra={"error": str(exc)})
            return {
                "score": 50,
                "understanding_level": "medium",
                "key_concepts_demonstrated": [],
                "misconceptions": [],
                "encouragement": "Good effort! Keep going.",
            }

    def compute_understanding_score(
        self,
        message: str,
        nlp_sentiment: dict | None = None,
        gemini_score: int | None = None,
    ) -> float:
        """
        Combine NLP sentiment + Gemini score into a [0, 1] understanding value.

        Weights:
          - Gemini semantic score: 70% (most accurate)
          - NLP sentiment score:   30% (fast emotional signal)

        Falls back gracefully when either source is unavailable.
        """
        # Keyword-based heuristic as final fallback
        lower = message.lower()
        confusion = sum(1 for w in ["don't understand", "confused", "not clear", "lost", "what?"] if w in lower)
        confidence = sum(1 for w in ["got it", "makes sense", "i see", "understand", "clear"] if w in lower)
        keyword_score = 0.5 + (confidence * 0.1) - (confusion * 0.1)
        keyword_score = max(0.1, min(0.95, keyword_score))

        scores: list[float] = []
        weights: list[float] = []

        if gemini_score is not None:
            scores.append(gemini_score / 100.0)
            weights.append(0.7)

        if nlp_sentiment:
            # Map sentiment score [-1,1] → [0.1, 0.9]
            raw = nlp_sentiment.get("score", 0.0)
            sentiment_mapped = 0.1 + ((raw + 1) / 2) * 0.8
            scores.append(sentiment_mapped)
            weights.append(0.3)

        if not scores:
            return round(keyword_score, 3)

        total_weight = sum(weights)
        weighted = sum(s * w for s, w in zip(scores, weights)) / total_weight
        return round(max(0.0, min(1.0, weighted)), 3)

    def is_ready_to_complete(self, session_scores: list[float]) -> bool:
        """
        Determine if learner has demonstrated sufficient mastery.
        Requires at least 3 scores with an average ≥ 0.65.
        """
        if len(session_scores) < 3:
            return False
        recent = session_scores[-5:]
        return (sum(recent) / len(recent)) >= 0.65
