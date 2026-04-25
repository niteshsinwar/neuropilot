"""Unit tests for AssessmentAgent — no GCP calls needed."""

import pytest
from unittest.mock import MagicMock, patch


# ── compute_understanding_score ───────────────────────────────────────────────

def make_agent():
    with patch("vertexai.init"), patch("vertexai.generative_models.GenerativeModel"):
        from service1.agents.assessment_agent import AssessmentAgent
        return AssessmentAgent("proj", "us-central1", "gemini-2.5-flash")


def test_understanding_both_sources():
    agent = make_agent()
    score = agent.compute_understanding_score(
        "I understand now", nlp_sentiment={"score": 0.8}, gemini_score=85
    )
    # 85/100 * 0.7 + (0.1+0.9*0.8) * 0.3 = 0.595 + 0.258 = 0.853
    assert 0.8 < score <= 1.0


def test_understanding_gemini_only():
    agent = make_agent()
    score = agent.compute_understanding_score("ok", gemini_score=90)
    assert abs(score - 0.9) < 0.01


def test_understanding_nlp_only():
    agent = make_agent()
    score = agent.compute_understanding_score("confused", nlp_sentiment={"score": -0.5})
    # mapped: 0.1 + (0.5/2)*0.8 = 0.1 + 0.2 = 0.3
    assert abs(score - 0.3) < 0.05


def test_understanding_keyword_fallback():
    agent = make_agent()
    score = agent.compute_understanding_score("got it, makes sense!")
    assert score > 0.5

    score_confused = agent.compute_understanding_score("I'm confused and lost")
    assert score_confused < score


def test_understanding_clamp():
    agent = make_agent()
    score = agent.compute_understanding_score("ok", gemini_score=999)
    assert score <= 1.0
    score_low = agent.compute_understanding_score("ok", gemini_score=-999)
    assert score_low >= 0.0


# ── is_ready_to_complete ──────────────────────────────────────────────────────

def test_ready_requires_min_3():
    agent = make_agent()
    assert not agent.is_ready_to_complete([0.9, 0.9])
    assert agent.is_ready_to_complete([0.7, 0.8, 0.9])


def test_ready_threshold():
    agent = make_agent()
    assert not agent.is_ready_to_complete([0.5, 0.5, 0.5])
    assert agent.is_ready_to_complete([0.65, 0.65, 0.65])


def test_ready_uses_last_5():
    agent = make_agent()
    # First 10 scores are low, last 5 are high
    scores = [0.1] * 10 + [0.9] * 5
    assert agent.is_ready_to_complete(scores)


# ── score_response fallback ───────────────────────────────────────────────────

def test_score_response_fallback_on_error():
    agent = make_agent()
    agent._model.generate_content = MagicMock(side_effect=Exception("API error"))
    result = agent.score_response("Python", "What is a list?", "A list stores items")
    assert result["score"] == 50
    assert result["understanding_level"] == "medium"
    assert "encouragement" in result
