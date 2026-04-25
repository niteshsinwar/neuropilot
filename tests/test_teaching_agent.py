"""Unit tests for TeachingAgent system prompt generation."""

import pytest
from unittest.mock import patch


def get_system_for_phase():
    with patch("vertexai.init"), patch("vertexai.generative_models.GenerativeModel"):
        from service1.agents.teaching_agent import _system_for_phase, Phase
        return _system_for_phase, Phase


def test_learn_prompt_contains_hook():
    _system_for_phase, Phase = get_system_for_phase()
    prompt = _system_for_phase(Phase.LEARN, "Python Lists", "Ordered collections", "beginner", "example_based")
    assert "hook" in prompt.lower()
    assert "python lists" in prompt.lower()
    assert "beginner" in prompt.lower()


def test_learn_prompt_example_style():
    _system_for_phase, Phase = get_system_for_phase()
    prompt = _system_for_phase(Phase.LEARN, "T", "D", "beginner", "example_based")
    assert "real-world example" in prompt.lower() or "example" in prompt.lower()


def test_practice_prompt_has_exercises():
    _system_for_phase, Phase = get_system_for_phase()
    prompt = _system_for_phase(Phase.PRACTICE, "T", "D", "intermediate", "conceptual")
    assert "exercise" in prompt.lower()
    assert "2" in prompt


def test_test_prompt_has_3_questions():
    _system_for_phase, Phase = get_system_for_phase()
    prompt = _system_for_phase(Phase.TEST, "T", "D", "advanced", "visual")
    assert "q1" in prompt.lower() or "q2" in prompt.lower()
    assert "multiple choice" in prompt.lower()


def test_feedback_prompt_has_json_block():
    _system_for_phase, Phase = get_system_for_phase()
    prompt = _system_for_phase(Phase.FEEDBACK, "T", "D", "beginner", "visual")
    assert "```json" in prompt
    assert "ready_to_advance" in prompt
    assert "needs_review" in prompt


def test_all_phases_include_topic():
    _system_for_phase, Phase = get_system_for_phase()
    for phase in Phase:
        prompt = _system_for_phase(phase, "Neural Networks", "Deep learning fundamentals", "advanced", "conceptual")
        assert "neural networks" in prompt.lower()


def test_advanced_level_note():
    _system_for_phase, Phase = get_system_for_phase()
    prompt = _system_for_phase(Phase.LEARN, "T", "D", "advanced", "conceptual")
    assert "trade-off" in prompt.lower() or "peer" in prompt.lower()
