"""Runtime configuration, read from VIBRIQ_* environment variables."""

from typing import Self

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Validation errors are logged at startup, so they must not repeat the keys.
    model_config = SettingsConfigDict(env_prefix="VIBRIQ_", frozen=True, hide_input_in_errors=True)

    # The upload key ships inside the mobile app, where it can be extracted, so it
    # must not also grant access to the dashboard data.
    upload_key: SecretStr = Field(min_length=16)
    dashboard_key: SecretStr = Field(min_length=16)

    database_url: str = "sqlite:///./vibriq.db"
    cors_origins: list[str] = []

    max_upload_bytes: int = Field(default=5_000_000, gt=0)
    max_decompressed_bytes: int = Field(default=10_000_000, gt=0)
    max_samples: int = Field(default=60_000, gt=0)
    max_pending: int = Field(default=20, gt=0)
    max_stored_results: int = Field(default=1000, gt=0)

    # Round values for this demonstration. They are not calibrated against real sensors.
    segment_s: float = Field(default=8.0, gt=0)
    band_low_hz: float = Field(default=0.75, gt=0)
    band_high_hz: float = Field(default=25.0, gt=0)
    min_duration_s: float = Field(default=16.0, gt=0)
    min_rate_hz: float = Field(default=50.0, gt=0)
    max_gap_s: float = Field(default=0.1, gt=0)
    # A rate error shifts every frequency by the same proportion. 5 ms is an eighth of a
    # cycle at the top of the band.
    max_rate_deviation: float = Field(default=0.02, gt=0)
    max_jitter_s: float = Field(default=0.005, gt=0)
    min_snr_db: float = 10.0

    # Alert rules have no default. A site is reported as unassessed until one is set.
    frequency_alert_ratio: float | None = Field(default=None, gt=0)
    anomaly_threshold: float | None = None

    # Both are needed to enable scoring. See app/ml_engine.py.
    model_factory: str | None = None
    model_weights: str | None = None

    @model_validator(mode="after")
    def keys_must_differ(self) -> Self:
        if self.upload_key == self.dashboard_key:
            raise ValueError("VIBRIQ_UPLOAD_KEY and VIBRIQ_DASHBOARD_KEY must be different")
        return self
