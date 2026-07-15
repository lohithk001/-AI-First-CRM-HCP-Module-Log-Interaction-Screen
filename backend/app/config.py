from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """
    Central app configuration, loaded from environment variables / .env file.
    """

    groq_api_key: str = ""
    groq_model: str = "llama-3.1-8b-instant"
    groq_fallback_model: str = "gemma2-9b-it"
    groq_model_heavy: str = "llama-3.3-70b-versatile"

    database_url: str = "postgresql+psycopg2://neondb_owner:password@ep-xxxx.neon.tech/neondb?sslmode=require"

    frontend_origin: str = "http://localhost:5173"

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")


settings = Settings()
