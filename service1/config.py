"""Service 1 configuration — Pydantic Settings v2."""

from __future__ import annotations

from functools import lru_cache

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    project_id: str = Field(
        validation_alias=AliasChoices("project_id", "google_cloud_project", "GOOGLE_CLOUD_PROJECT"),
    )
    location: str = Field(
        default="us-central1",
        validation_alias=AliasChoices("location", "vertex_location", "VERTEX_LOCATION"),
    )
    model_name: str = Field(default="gemini-2.5-flash")

    # Service 2 endpoint — set in Cloud Run env
    service2_url: str = Field(default="http://localhost:8001")
    # Shared secret for Service 1 → Service 2 calls
    internal_secret: str = Field(default="dev-secret")

    dev_mode: bool = Field(default=False)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
