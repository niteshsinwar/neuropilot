"""
Onboarding Agent — conversational curriculum builder.

Conducts a 3-5 turn dialogue to understand:
  - What the user wants to learn
  - Their prior experience level
  - Their preferred learning style

Then generates a personalised 4-8 topic curriculum using Gemini function calling
so the output is always structured JSON, never free-text that needs parsing.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any

import vertexai
from vertexai.generative_models import (
    GenerativeModel,
    GenerationConfig,
    Content,
    Part,
    Tool,
    FunctionDeclaration,
)

logger = logging.getLogger(__name__)

# ── System prompt ─────────────────────────────────────────────────────────────

_SYSTEM = """You are NeuroPilot's friendly onboarding guide.
Your job: hold a short, warm conversation (3-5 messages) to understand
what the user wants to learn, their background, and their learning style.

Ask ONE focused question at a time. Be conversational, encouraging, brief.
Once you have enough context (after 3+ turns), call the `generate_curriculum`
function to produce the structured topic plan.

Do NOT generate the curriculum before asking at least 3 questions.
Questions to cover (in natural order):
  1. What concept/skill do they want to learn?
  2. What's their current experience level?
  3. Do they prefer examples, theory, or visual explanations?
  (Optional) 4. Any specific aspect they're most curious about?
"""

# ── Function declaration for structured curriculum output ─────────────────────

_CURRICULUM_FUNC = FunctionDeclaration(
    name="generate_curriculum",
    description="Generate a personalised learning curriculum based on the conversation.",
    parameters={
        "type": "object",
        "properties": {
            "concept": {
                "type": "string",
                "description": "The main concept or skill the user wants to learn",
            },
            "experience_level": {
                "type": "string",
                "enum": ["beginner", "intermediate", "advanced"],
            },
            "learning_style": {
                "type": "string",
                "enum": ["example_based", "conceptual", "visual"],
            },
            "topics": {
                "type": "array",
                "description": "Ordered list of 4-8 learning topics",
                "items": {
                    "type": "object",
                    "properties": {
                        "id": {"type": "string", "description": "snake_case unique id e.g. topic_01"},
                        "title": {"type": "string"},
                        "description": {"type": "string", "description": "One sentence overview"},
                        "estimated_minutes": {"type": "integer"},
                        "difficulty": {"type": "string", "enum": ["easy", "medium", "hard"]},
                    },
                    "required": ["id", "title", "description", "estimated_minutes", "difficulty"],
                },
                "minItems": 4,
                "maxItems": 8,
            },
            "summary": {
                "type": "string",
                "description": "A one-sentence motivational summary of the learning journey",
            },
        },
        "required": ["concept", "experience_level", "learning_style", "topics", "summary"],
    },
)

_GEN_CONFIG = GenerationConfig(temperature=0.8, max_output_tokens=2048)


class OnboardingAgent:
    """Stateless per-session onboarding agent backed by Gemini."""

    def __init__(self, project: str, location: str, model_name: str) -> None:
        vertexai.init(project=project, location=location)
        self._model = GenerativeModel(
            model_name=model_name,
            system_instruction=_SYSTEM,
            tools=[Tool(function_declarations=[_CURRICULUM_FUNC])],
            generation_config=_GEN_CONFIG,
        )

    def start(self) -> str:
        """Return the opening message without any history."""
        return (
            "👋 Welcome to **NeuroPilot**! I'm your AI learning co-pilot.\n\n"
            "Let's build your personalised learning path in under a minute.\n\n"
            "**What concept or skill would you like to master today?**"
        )

    def chat(self, history: list[dict], user_message: str) -> dict:
        """
        Send one user turn and return either:
          - {"type": "message", "text": "..."}         — agent asks another question
          - {"type": "curriculum", "data": {...}}       — curriculum is ready
        """
        # Reconstruct Gemini-compatible history
        contents: list[Content] = []
        for turn in history:
            contents.append(Content(role="user", parts=[Part.from_text(turn["user"])]))
            contents.append(Content(role="model", parts=[Part.from_text(turn["model"])]))
        contents.append(Content(role="user", parts=[Part.from_text(user_message)]))

        session = self._model.start_chat(history=contents[:-1])
        response = session.send_message(user_message)

        # Check for function call
        for candidate in response.candidates:
            for part in candidate.content.parts:
                if part.function_call and part.function_call.name == "generate_curriculum":
                    curriculum = dict(part.function_call.args)
                    # Ensure topics is a plain list of dicts
                    curriculum["topics"] = [dict(t) for t in curriculum.get("topics", [])]
                    logger.info(
                        "Curriculum generated",
                        extra={"concept": curriculum.get("concept"), "topics": len(curriculum["topics"])},
                    )
                    return {"type": "curriculum", "data": curriculum}

        return {"type": "message", "text": response.text}
