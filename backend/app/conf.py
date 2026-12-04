import enum
import pathlib
from urllib.parse import quote

from pydantic import Field, PostgresDsn, computed_field
from pydantic_settings import (
    BaseSettings,
    SettingsConfigDict,
)

PROJECT_ROOT = pathlib.Path(__file__).parent.parent.parent


class OpenTelemetryExporter(enum.StrEnum):
    JAEGER = "jaeger"
    AZURE_APP_INSIGHTS = "azure_app_insights"
    CONSOLE = "console"


class Settings(BaseSettings):
    """
    Project settings loaded from environment variables
    """

    model_config = SettingsConfigDict(
        env_file=PROJECT_ROOT / ".env",
        env_file_encoding="utf-8",
        env_prefix="ffc_ext_",
        extra="ignore",
    )

    extension_version: str = "0.0.0-dev"

    postgres_db: str
    postgres_user: str
    postgres_password: str
    postgres_host: str
    postgres_port: int = 5432

    datasources_expenses_obsolete_after_months: int = 6
    organization_deletion_grace_period_days: int = 180
    # Never below one year: a lower value is refused when the settings are loaded.
    activity_log_retention_days: int = Field(730, ge=365)
    activity_operation_abandon_after_days: int = Field(90, ge=1)
    activity_log_cleanup_batch_size: int = 1000
    billing_percentage: float = 1.0  # todo : ask if the default is 4 or 1.
    ffc_external_product_id: str = "FIN-0001-P1M"

    httpx_retry_count: int = 5
    httpx_retry_backoff_factor: float = 0.5

    optscale_auth_api_base_url: str
    optscale_rest_api_base_url: str
    optscale_ffc_api_base_url: str
    optscale_cluster_secret: str
    optscale_read_timeout: int = 90

    mpt_api_base_url: str
    mpt_extension_id: str
    mpt_extension_token: str
    mpt_product_id: str
    mpt_api_rows_per_page: int = 100

    exchange_rates_base_url: str
    exchange_rates_api_token: str

    api_base_url: str = "https://api.finops.softwareone.com/ops/v1"
    cli_rich_logging: bool = True
    debug: bool = False

    opentelemetry_exporter: OpenTelemetryExporter | None = OpenTelemetryExporter.CONSOLE
    opentelemetry_connection_string: str | None = "http://jaeger:4318/v1/traces"
    opentelemetry_sqlalchemy_min_query_duration_ms: int | None = 100

    msteams_notifications_webhook_url: str | None = None

    ffc_billing_process_max_concurrency: int = 10
    default_billed_percentage: int = 4
    journal_validation_max_attempts: int = 5
    default_trial_period_duration_days: int = 30
    due_date_days: int = 30
    lower_billing_year: int = 2025

    # Limit parallel tasks in commands execution
    max_parallel_tasks: int = 10

    reschedule_seconds: int = 300
    ui_plugs_prefix: str = "ffc"

    @computed_field
    def postgres_async_url(self) -> PostgresDsn:
        return PostgresDsn.build(
            scheme="postgresql+asyncpg",
            username=self.postgres_user,
            password=quote(self.postgres_password),
            host=self.postgres_host,
            port=self.postgres_port,
            path=self.postgres_db,
        )

    @computed_field
    def postgres_url(self) -> PostgresDsn:
        return PostgresDsn.build(
            scheme="postgresql+psycopg",
            username=self.postgres_user,
            password=quote(self.postgres_password),
            host=self.postgres_host,
            port=self.postgres_port,
            path=self.postgres_db,
        )


_settings = None


def get_settings() -> Settings:
    global _settings
    if not _settings:
        _settings = Settings()
    return _settings
