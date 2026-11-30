from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Server configuration from the environment (or backend/.env). Names match .env.example."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    supabase_url: str
    supabase_publishable_key: str
    # Later phases; optional until the code that needs them exists.
    supabase_secret_key: str | None = None
    gemini_api_key: str | None = None
    intent_model: str | None = None
    intent_fallback_model: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]  # values come from the environment
