"""Unit tests for PlannerAgent — mock Gemini responses."""

import pytest
from unittest.mock import MagicMock, patch


def make_planner():
    with patch("vertexai.init"), patch("vertexai.generative_models.GenerativeModel"):
        from service2.agents.planner_agent import PlannerAgent
        return PlannerAgent("proj", "us-central1", "gemini-2.5-flash")


_SAMPLE_TOPICS = [
    {"id": "t1", "title": "Basics",     "description": "Intro", "estimated_minutes": 20, "difficulty": "easy",   "status": "completed"},
    {"id": "t2", "title": "Loops",      "description": "For",   "estimated_minutes": 25, "difficulty": "medium", "status": "pending"},
    {"id": "t3", "title": "Functions",  "description": "Def",   "estimated_minutes": 30, "difficulty": "medium", "status": "pending"},
    {"id": "t4", "title": "Classes",    "description": "OOP",   "estimated_minutes": 35, "difficulty": "hard",   "status": "pending"},
]


def _milestone(score=80, verdict="ready_to_advance"):
    return {
        "user_id": "u1",
        "topic_id": "t1",
        "verdict": verdict,
        "score": score,
        "curriculum": {"topics": _SAMPLE_TOPICS},
        "user_profile": {"level": "beginner", "style": "example_based", "streak_days": 3},
    }


def test_fallback_on_api_error():
    planner = make_planner()
    planner._model.start_chat = MagicMock(side_effect=Exception("API error"))
    result = planner.replan(_milestone())
    assert result["action"] == "no_change"
    assert isinstance(result["updated_topics"], list)


def test_fallback_excludes_completed():
    planner = make_planner()
    planner._model.start_chat = MagicMock(side_effect=Exception("err"))
    result = planner.replan(_milestone())
    ids = [t["id"] for t in result["updated_topics"]]
    assert "t1" not in ids  # completed topic excluded from remaining


def test_fallback_includes_pending():
    planner = make_planner()
    planner._model.start_chat = MagicMock(side_effect=Exception("err"))
    result = planner.replan(_milestone())
    ids = [t["id"] for t in result["updated_topics"]]
    assert "t2" in ids
    assert "t3" in ids
    assert "t4" in ids


def test_successful_replan_structure():
    planner = make_planner()

    # Build a mock function call response
    mock_part = MagicMock()
    mock_part.function_call.name = "update_curriculum"
    mock_part.function_call.args = {
        "action": "adjust_difficulty",
        "reasoning": "Low score — reducing difficulty",
        "updated_topics": [
            {"id": "t2", "title": "Loops", "description": "For", "estimated_minutes": 25, "difficulty": "easy", "status": "pending"},
        ],
    }
    mock_candidate = MagicMock()
    mock_candidate.content.parts = [mock_part]
    mock_response = MagicMock()
    mock_response.candidates = [mock_candidate]

    mock_chat = MagicMock()
    mock_chat.send_message.return_value = mock_response
    planner._model.start_chat = MagicMock(return_value=mock_chat)

    result = planner.replan(_milestone(score=40, verdict="needs_review"))
    assert result["action"] == "adjust_difficulty"
    assert len(result["updated_topics"]) == 1
    assert result["updated_topics"][0]["difficulty"] == "easy"
