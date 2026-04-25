"""
Planner Agent — silent curriculum replanner.

Receives milestone payloads from Service 1 on topic completion.
Analyses performance and decides whether to:
  - Continue with the original curriculum as-is
  - Adjust difficulty of remaining topics
  - Insert a remedial topic when understanding is low
  - Remove topics the learner has clearly already mastered

Uses Gemini function calling for structured output.
Never communicates directly with the learner.
"""

from __future__ import annotations

import json
import logging
from typing import Any

import vertexai
from vertexai.generative_models import (
    Content,
    FunctionDeclaration,
    GenerationConfig,
    GenerativeModel,
    Part,
    Tool,
)

logger = logging.getLogger(__name__)

_SYSTEM = """You are a silent AI curriculum planner for NeuroPilot.
You receive a milestone report after a learner completes a topic and decide
how to adjust the remaining curriculum for maximum learning efficiency.

Decisions you can make:
  - Keep remaining topics unchanged
  - Adjust difficulty of one or more remaining topics
  - Insert a focused remedial topic before the next topic
  - Remove a topic the learner has already demonstrated mastery of

Always call the `update_curriculum` function. Never output free text.
Be conservative: only make changes when the data clearly supports it.
"""

_UPDATE_FUNC = FunctionDeclaration(
    name="update_curriculum",
    description="Return the updated ordered list of remaining topics.",
    parameters={
        "type": "object",
        "properties": {
            "action": {
                "type": "string",
                "enum": ["no_change", "adjust_difficulty", "insert_remedial", "remove_mastered"],
                "description": "Primary action taken",
            },
            "reasoning": {
                "type": "string",
                "description": "One sentence explaining the decision",
            },
            "updated_topics": {
                "type": "array",
                "description": "Full updated list of remaining (non-completed) topics",
                "items": {
                    "type": "object",
                    "properties": {
                        "id": {"type": "string"},
                        "title": {"type": "string"},
                        "description": {"type": "string"},
                        "estimated_minutes": {"type": "integer"},
                        "difficulty": {"type": "string", "enum": ["easy", "medium", "hard"]},
                        "status": {"type": "string"},
                    },
                    "required": ["id", "title", "description", "estimated_minutes", "difficulty", "status"],
                },
            },
        },
        "required": ["action", "reasoning", "updated_topics"],
    },
)


class PlannerAgent:
    """Replans curriculum on milestone events."""

    def __init__(self, project: str, location: str, model_name: str) -> None:
        vertexai.init(project=project, location=location)
        self._model = GenerativeModel(
            model_name=model_name,
            system_instruction=_SYSTEM,
            tools=[Tool(function_declarations=[_UPDATE_FUNC])],
            generation_config=GenerationConfig(temperature=0.3, max_output_tokens=2048),
        )

    def replan(self, milestone: dict) -> dict:
        """
        Accept milestone payload from Service 1 and return replan decision.

        milestone = {
          user_id, topic_id, verdict, score,
          curriculum: {topics: [...]},
          user_profile: {level, style, streak_days}
        }

        Returns:
          {"action": "...", "reasoning": "...", "updated_topics": [...]}
        """
        curriculum = milestone.get("curriculum", {})
        all_topics = curriculum.get("topics", [])
        profile = milestone.get("user_profile", {})
        completed_id = milestone.get("topic_id")
        score = milestone.get("score", 50)
        verdict = milestone.get("verdict", "needs_review")

        # Separate completed from remaining
        remaining = [t for t in all_topics if t.get("status") not in ("completed",) and t.get("id") != completed_id]
        completed_titles = [t["title"] for t in all_topics if t.get("status") == "completed"]

        prompt = (
            f"Milestone report:\n"
            f"  Completed topic: {_topic_title(all_topics, completed_id)}\n"
            f"  Score: {score}/100  Verdict: {verdict}\n"
            f"  Learner level: {profile.get('level', 'intermediate')}\n"
            f"  Streak days: {profile.get('streak_days', 0)}\n"
            f"  Topics completed so far: {', '.join(completed_titles) or 'none'}\n\n"
            f"Remaining topics ({len(remaining)}):\n"
            + "\n".join(
                f"  - [{t['difficulty']}] {t['title']}: {t['description']}"
                for t in remaining
            )
            + "\n\nDecide how to update the remaining curriculum."
        )

        try:
            session = self._model.start_chat()
            response = session.send_message(prompt)

            for candidate in response.candidates:
                for part in candidate.content.parts:
                    if part.function_call and part.function_call.name == "update_curriculum":
                        result = dict(part.function_call.args)
                        result["updated_topics"] = [dict(t) for t in result.get("updated_topics", [])]
                        logger.info(
                            "Replan decision",
                            extra={
                                "action": result.get("action"),
                                "reasoning": result.get("reasoning"),
                                "topic_count": len(result["updated_topics"]),
                            },
                        )
                        return result

        except Exception as exc:
            logger.warning("Planner replan failed", extra={"error": str(exc)})

        # Safe fallback: return remaining topics unchanged
        return {
            "action": "no_change",
            "reasoning": "Planner unavailable — keeping curriculum unchanged.",
            "updated_topics": remaining,
        }


def _topic_title(topics: list[dict], topic_id: str) -> str:
    for t in topics:
        if t.get("id") == topic_id:
            return t.get("title", topic_id)
    return topic_id
