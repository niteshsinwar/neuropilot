"""Unit tests for LanguageService helper methods."""

import pytest
from unittest.mock import MagicMock, patch


def make_svc():
    with patch("google.cloud.language_v2.LanguageServiceClient"), \
         patch("google.cloud.translate_v2.Client"):
        from service1.services.language_svc import LanguageService
        return LanguageService()


def test_sentiment_to_understanding_max():
    svc = make_svc()
    result = svc.sentiment_to_understanding({"score": 1.0})
    assert abs(result - 0.9) < 0.01


def test_sentiment_to_understanding_min():
    svc = make_svc()
    result = svc.sentiment_to_understanding({"score": -1.0})
    assert abs(result - 0.1) < 0.01


def test_sentiment_to_understanding_neutral():
    svc = make_svc()
    result = svc.sentiment_to_understanding({"score": 0.0})
    assert abs(result - 0.5) < 0.01


def test_analyse_sentiment_fallback():
    svc = make_svc()
    svc._nlp.analyze_sentiment = MagicMock(side_effect=Exception("NLP error"))
    result = svc.analyse_sentiment("test text")
    assert result == {"score": 0.0, "magnitude": 0.0}


def test_detect_language_fallback():
    svc = make_svc()
    svc._translate.detect_language = MagicMock(side_effect=Exception("error"))
    lang = svc.detect_language("bonjour")
    assert lang == "en"


def test_translate_english_passthrough():
    svc = make_svc()
    result = svc.translate_from_english("Hello", "en")
    assert result == "Hello"


def test_translate_fallback():
    svc = make_svc()
    svc._translate.translate = MagicMock(side_effect=Exception("error"))
    result = svc.translate_from_english("Hello world", "fr")
    assert result == "Hello world"


def test_maybe_translate_english():
    svc = make_svc()
    svc._translate.detect_language = MagicMock(return_value={"language": "en"})
    text, lang = svc.maybe_translate_input("Hello")
    assert lang == "en"
    assert text == "Hello"


def test_maybe_translate_non_english():
    svc = make_svc()
    svc._translate.detect_language = MagicMock(return_value={"language": "es"})
    svc._translate.translate = MagicMock(return_value={"translatedText": "Hello"})
    text, lang = svc.maybe_translate_input("Hola")
    assert lang == "es"
    assert text == "Hello"
