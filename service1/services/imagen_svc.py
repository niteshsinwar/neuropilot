"""
Imagen Service — non-blocking concept diagram generation.

Generates visual diagrams for topic concepts using Vertex AI Imagen 3.
Runs in a background task so text streaming is never blocked.
Returns a base64-encoded PNG suitable for <img src="data:image/png;base64,...">
"""

from __future__ import annotations

import base64
import io
import logging
from typing import Optional

import vertexai
from vertexai.preview.vision_models import ImageGenerationModel

logger = logging.getLogger(__name__)

_PROMPT_TEMPLATE = (
    "Create a clean, educational diagram explaining: {concept}. "
    "Style: white background, minimal flat design, clear labels, "
    "professional technical illustration. No people. No text-heavy slides. "
    "Focus on visual relationships and structure."
)


class ImagenService:
    """Wraps Vertex AI Imagen 3 for concept diagram generation."""

    def __init__(self, project: str, location: str) -> None:
        vertexai.init(project=project, location=location)
        self._model = ImageGenerationModel.from_pretrained("imagen-3.0-generate-001")
        logger.info("ImagenService ready")

    async def generate_concept_diagram(
        self,
        topic_title: str,
        topic_description: str,
        aspect_ratio: str = "1:1",
    ) -> Optional[str]:
        """
        Generate a concept diagram and return base64-encoded PNG.
        Returns None on any failure — callers treat image as optional.
        """
        prompt = _PROMPT_TEMPLATE.format(
            concept=f"{topic_title}: {topic_description}"
        )
        try:
            images = self._model.generate_images(
                prompt=prompt,
                number_of_images=1,
                aspect_ratio=aspect_ratio,
                safety_filter_level="block_some",
                person_generation="dont_allow",
            )
            if not images.images:
                logger.warning("Imagen returned no images", extra={"topic": topic_title})
                return None

            img = images.images[0]
            # _image_bytes is the raw PNG bytes
            raw: bytes = img._image_bytes
            return base64.b64encode(raw).decode("utf-8")

        except Exception as exc:
            logger.warning(
                "Imagen generation failed",
                extra={"topic": topic_title, "error": str(exc)},
            )
            return None
