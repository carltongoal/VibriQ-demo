"""Runtime configuration, read from VIBRIQ_* environment variables."""

from datetime import timedelta

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class DatabaseSettings(BaseSettings):
    # Validation errors are logged at startup, so they must not repeat the password.
    model_config = SettingsConfigDict(env_prefix="VIBRIQ_", frozen=True, hide_input_in_errors=True)

    database_url: SecretStr  # postgresql+psycopg://user:password@host/database


class Settings(DatabaseSettings):
    # Browsers accept a Secure cookie over plain HTTP only on localhost, and Safari not at all.
    cookie_secure: bool = True
    web_session: timedelta = timedelta(hours=12)
    mobile_session: timedelta = timedelta(days=30)
    login_attempts: int = Field(default=5, gt=0)
    login_window: timedelta = timedelta(minutes=15)

    max_upload_bytes: int = Field(default=5_000_000, gt=0)
    max_decompressed_bytes: int = Field(default=10_000_000, gt=0)
    max_samples: int = Field(default=60_000, gt=0)
    max_pending: int = Field(default=20, gt=0)
    # An analysis takes well under a second. One still open after this long was interrupted.
    processing_timeout: timedelta = timedelta(minutes=2)

    # Round values chosen for this public implementation with synthetic signals. They are not
    # calibrated against real sensors.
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
    min_peak_to_background_db: float = 10.0

    # Alert rules have no default. A site is reported as unassessed until one is set.
    frequency_alert_ratio: float | None = Field(default=None, gt=0)
    anomaly_threshold: float | None = None

    # Both are needed to enable scoring. See app/ml_engine.py.
    model_factory: str | None = None
    model_weights: str | None = None
