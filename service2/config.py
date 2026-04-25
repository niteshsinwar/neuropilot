"""Service 2 configuration."""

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

    # Shared secret — must match Service 1
    internal_secret: str = Field(default="dev-secret")

    # Service 1 Firestore is accessed directly (same project)
    dev_mode: bool = Field(default=False)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
