"""
Language Service — Cloud Natural Language + Cloud Translation.

Provides:
  - Sentiment analysis → understanding score signal
  - Language detection
  - Translation to/from English for multilingual learners
"""

from __future__ import annotations

import logging
from typing import Optional

from google.cloud import language_v2, translate_v2

logger = logging.getLogger(__name__)


class LanguageService:

    def __init__(self) -> None:
        self._nlp = language_v2.LanguageServiceClient()
        self._translate = translate_v2.Client()
        logger.info("LanguageService ready")

    # ── Sentiment ─────────────────────────────────────────────────────────────

    def analyse_sentiment(self, text: str) -> dict:
        """
        Run Cloud NLP sentiment on text.
        Returns {"score": float[-1,1], "magnitude": float[0,∞]}.
        Falls back to neutral on failure.
        """
        try:
            doc = language_v2.Document(
                content=text,
                type_=language_v2.Document.Type.PLAIN_TEXT,
            )
            result = self._nlp.analyze_sentiment(
                request={"document": doc, "encoding_type": language_v2.EncodingType.UTF8}
            )
            sentiment = result.document_sentiment
            return {"score": round(sentiment.score, 4), "magnitude": round(sentiment.magnitude, 4)}
        except Exception as exc:
            logger.warning("NLP sentiment failed", extra={"error": str(exc)})
            return {"score": 0.0, "magnitude": 0.0}

    def sentiment_to_understanding(self, sentiment: dict) -> float:
        """
        Map sentiment score [-1,1] → understanding signal [0.1, 0.9].
        Higher positive sentiment correlates with confident understanding.
        """
        raw = sentiment.get("score", 0.0)
        return round(0.1 + ((raw + 1) / 2) * 0.8, 4)

    # ── Translation ───────────────────────────────────────────────────────────

    def detect_language(self, text: str) -> str:
        """Detect BCP-47 language code. Returns 'en' on failure."""
        try:
            result = self._translate.detect_language(text)
            return result.get("language", "en")
        except Exception as exc:
            logger.warning("Language detection failed", extra={"error": str(exc)})
            return "en"

    def translate_to_english(self, text: str, source_language: Optional[str] = None) -> str:
        """Translate text to English. Returns original text on failure."""
        try:
            result = self._translate.translate(
                text,
                target_language="en",
                source_language=source_language,
            )
            return result.get("translatedText", text)
        except Exception as exc:
            logger.warning("Translation to English failed", extra={"error": str(exc)})
            return text

    def translate_from_english(self, text: str, target_language: str) -> str:
        """Translate English text to target language. Returns original on failure."""
        if target_language == "en":
            return text
        try:
            result = self._translate.translate(
                text,
                target_language=target_language,
                source_language="en",
            )
            return result.get("translatedText", text)
        except Exception as exc:
            logger.warning(
                "Translation from English failed",
                extra={"target": target_language, "error": str(exc)},
            )
            return text

    def maybe_translate_input(self, text: str) -> tuple[str, str]:
        """
        Detect language; if not English, translate to English.
        Returns (possibly_translated_text, detected_language_code).
        """
        lang = self.detect_language(text)
        if lang != "en":
            translated = self.translate_to_english(text, source_language=lang)
            return translated, lang
        return text, "en"
