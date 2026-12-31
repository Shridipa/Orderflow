from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    frontend_origin: str = "http://localhost:3000"
    api_v1_prefix: str = "/api/v1"
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"
    token_secret: str = Field(default="", validation_alias="ORDERFLOW_TOKEN_SECRET")
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

settings = Settings()
