from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # "development" enables the local auth bypass and the in-memory store.
    environment: str = "development"

    # Where the PWA lives (CORS + post-OAuth redirect).
    frontend_url: str = "http://localhost:3000"
    # Public URL of this API (used to build the Notion redirect URI).
    api_url: str = "http://localhost:8000"

    # Supabase: auth verification + Postgres for operational data.
    supabase_url: str = ""
    supabase_anon_key: str = ""
    database_url: str = ""  # empty -> in-memory store (development only)

    # Local development without Supabase auth: every request acts as this user.
    dev_user_id: str = ""

    # Fernet key used to encrypt Notion tokens at rest.
    # Generate: python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
    token_encryption_key: str = ""

    # Notion public integration (OAuth).
    notion_client_id: str = ""
    notion_client_secret: str = ""

    # Claude. Empty -> the SDK's own credential lookup (env var or `ant auth login` profile).
    anthropic_api_key: str = ""
    alfred_model: str = "claude-opus-5-5"
    alfred_effort: str = "medium"

    # Speech-to-text. Empty -> the app falls back to the browser's speech recognition.
    openai_api_key: str = ""
    transcription_model: str = "gpt-4o-transcribe"

    @property
    def is_dev(self) -> bool:
        return self.environment == "development"

    @property
    def notion_redirect_uri(self) -> str:
        return f"{self.api_url.rstrip('/')}/notion/callback"


@lru_cache
def get_settings() -> Settings:
    return Settings()
