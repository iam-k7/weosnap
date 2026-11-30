from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Server configuration from the environment (or backend/.env). Names match .env.example."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    supabase_url: str
    supabase_publishable_key: str
    supabase_secret_key: str | None = None
    # Voice (phase 2). Routes that need a missing key answer 503 instead of failing at startup.
    gemini_api_key: str | None = None
    intent_model: str | None = None
    intent_fallback_model: str | None = None
    deepgram_api_key: str | None = None
    deepgram_stt_model: str = "nova-3"
    deepgram_tts_model: str = "aura-2-thalia-en"


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]  # values come from the environment
