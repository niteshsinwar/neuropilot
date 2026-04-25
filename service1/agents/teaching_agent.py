"""
Teaching Agent — delivers 4-phase personalised lessons.

Phases:
  LEARN     → Rich explanation: markdown, tables, code blocks, analogies
  PRACTICE  → 2 guided exercises with worked examples
  TEST      → 3 knowledge-check questions (multiple choice + short answer)
  FEEDBACK  → Score, strengths, gaps, readiness verdict

Each phase uses a dedicated system prompt so Gemini's behaviour is
tightly controlled and consistent across all topics and learners.
"""

from __future__ import annotations

import logging
from enum import Enum
from typing import AsyncGenerator

import vertexai
from vertexai.generative_models import (
    GenerativeModel,
    GenerationConfig,
    Content,
    Part,
    HarmCategory,
    HarmBlockThreshold,
)

logger = logging.getLogger(__name__)

_SAFETY = {
    HarmCategory.HARM_CATEGORY_HATE_SPEECH: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
    HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
    HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
    HarmCategory.HARM_CATEGORY_HARASSMENT: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
}


class Phase(str, Enum):
    LEARN = "learn"
    PRACTICE = "practice"
    TEST = "test"
    FEEDBACK = "feedback"


def _system_for_phase(
    phase: Phase,
    topic_title: str,
    topic_description: str,
    level: str,
    style: str,
) -> str:
    style_note = {
        "example_based": "Always lead with a concrete real-world example before the theory.",
        "conceptual": "Lead with the core mental model and first principles, then illustrate.",
        "visual": "Use ASCII diagrams, tables, and structured bullet trees to visualise ideas.",
    }.get(style, "Use clear examples and explanations.")

    level_note = {
        "beginner": "Use simple language. No jargon without definition. One concept at a time.",
        "intermediate": "Assume core familiarity. Introduce nuance and 'why' reasoning.",
        "advanced": "Engage as a peer. Discuss trade-offs, edge cases, and deep internals.",
    }.get(level, "Adapt to the learner's level.")

    base = (
        f"You are NeuroPilot, an expert AI tutor.\n"
        f"Topic: {topic_title} — {topic_description}\n"
        f"Learner level: {level}. {level_note}\n"
        f"Style: {style_note}\n\n"
    )

    if phase == Phase.LEARN:
        return base + (
            "Deliver a complete, engaging explanation of this topic.\n"
            "Structure your response with:\n"
            "1. A hook (relatable analogy or surprising fact)\n"
            "2. Core concept breakdown (use markdown headers, tables, code blocks as needed)\n"
            "3. A real-world use case\n"
            "4. Key takeaways (bullet list)\n"
            "End with: 'Ready to practice? Let me know when you are!'\n"
            "Do NOT ask questions during this phase."
        )

    if phase == Phase.PRACTICE:
        return base + (
            "Create 2 hands-on practice exercises for this topic.\n"
            "Format each exercise:\n"
            "**Exercise N:** [Clear task description]\n"
            "```\n[starter code or template if applicable]\n```\n"
            "When the learner responds, provide detailed feedback and the worked solution.\n"
            "Be encouraging. Focus on understanding, not just correctness."
        )

    if phase == Phase.TEST:
        return base + (
            "Assess the learner's understanding with exactly 3 questions:\n"
            "  Q1: Multiple choice (4 options, label A-D)\n"
            "  Q2: Short answer conceptual question\n"
            "  Q3: Apply-it question (small problem to solve)\n"
            "Format clearly. After all answers are received, grade each and give brief feedback.\n"
            "Be fair and specific in feedback."
        )

    if phase == Phase.FEEDBACK:
        return base + (
            "Provide a comprehensive topic completion summary.\n"
            "Include:\n"
            "- **Overall score**: X/100\n"
            "- **Strengths**: what they demonstrated well\n"
            "- **Areas to revisit**: specific gaps (be constructive, not harsh)\n"
            "- **Readiness verdict**: 'ready_to_advance' or 'needs_review'\n"
            "- **One pro tip** for applying this topic in real projects\n\n"
            "End EXACTLY with this JSON block (no extra text after it):\n"
            "```json\n"
            '{{"score": <0-100>, "verdict": "<ready_to_advance|needs_review>", '
            '"strengths": ["..."], "gaps": ["..."]}}\n'
            "```"
        )

    return base


class TeachingAgent:
    """Delivers 4-phase lessons with streaming responses."""

    def __init__(self, project: str, location: str, model_name: str) -> None:
        vertexai.init(project=project, location=location)
        self._project = project
        self._location = location
        self._model_name = model_name

    def _model(self, system: str) -> GenerativeModel:
        return GenerativeModel(
            model_name=self._model_name,
            system_instruction=system,
            safety_settings=_SAFETY,
            generation_config=GenerationConfig(
                temperature=0.7,
                max_output_tokens=2048,
            ),
        )

    async def stream_response(
        self,
        phase: Phase,
        topic_title: str,
        topic_description: str,
        level: str,
        style: str,
        history: list[dict],
        user_message: str,
    ) -> AsyncGenerator[str, None]:
        """Stream tokens for the current phase response."""
        system = _system_for_phase(phase, topic_title, topic_description, level, style)
        model = self._model(system)

        # Reconstruct session history
        contents: list[Content] = []
        for turn in history:
            contents.append(Content(role="user", parts=[Part.from_text(turn["user"])]))
            contents.append(Content(role="model", parts=[Part.from_text(turn["model"])]))

        session = model.start_chat(history=contents)

        try:
            responses = session.send_message(user_message, stream=True)
            for chunk in responses:
                if chunk.text:
                    yield chunk.text
        except Exception as exc:
            logger.error("Teaching stream error", extra={"phase": phase, "error": str(exc)})
            yield "\n\n_I encountered an issue. Please try again._"

    async def generate_lesson_intro(
        self,
        topic_title: str,
        topic_description: str,
        level: str,
        style: str,
    ) -> AsyncGenerator[str, None]:
        """Stream the initial LEARN phase explanation (no prior history)."""
        async for token in self.stream_response(
            phase=Phase.LEARN,
            topic_title=topic_title,
            topic_description=topic_description,
            level=level,
            style=style,
            history=[],
            user_message=f"Please teach me about: {topic_title}",
        ):
            yield token

    async def generate_practice(
        self,
        topic_title: str,
        topic_description: str,
        level: str,
        style: str,
        learn_history: list[dict],
    ) -> AsyncGenerator[str, None]:
        """Stream PRACTICE phase exercises."""
        async for token in self.stream_response(
            phase=Phase.PRACTICE,
            topic_title=topic_title,
            topic_description=topic_description,
            level=level,
            style=style,
            history=learn_history,
            user_message="I'm ready to practice!",
        ):
            yield token

    async def generate_test(
        self,
        topic_title: str,
        topic_description: str,
        level: str,
        style: str,
        history: list[dict],
    ) -> AsyncGenerator[str, None]:
        """Stream TEST phase questions."""
        async for token in self.stream_response(
            phase=Phase.TEST,
            topic_title=topic_title,
            topic_description=topic_description,
            level=level,
            style=style,
            history=history,
            user_message="I'm ready for the test!",
        ):
            yield token

    async def generate_feedback(
        self,
        topic_title: str,
        topic_description: str,
        level: str,
        style: str,
        history: list[dict],
        test_answers: str,
    ) -> AsyncGenerator[str, None]:
        """Stream FEEDBACK phase with score + verdict."""
        async for token in self.stream_response(
            phase=Phase.FEEDBACK,
            topic_title=topic_title,
            topic_description=topic_description,
            level=level,
            style=style,
            history=history,
            user_message=f"Here are my answers: {test_answers}",
        ):
            yield token
