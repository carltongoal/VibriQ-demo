"""API request and response models. JSON field names are camelCase."""

from datetime import datetime
from enum import StrEnum
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, SecretStr
from pydantic.alias_generators import to_camel


class Sample(BaseModel):
    """One accelerometer sample: seconds since the start, then m/s² including gravity."""

    model_config = ConfigDict(strict=True, allow_inf_nan=False)

    t: float
    ax: float
    ay: float
    az: float


class ResultStatus(StrEnum):
    PROCESSING = "processing"
    COMPLETE = "complete"
    REJECTED = "rejected"  # a valid file that cannot support a measurement
    FAILED = "failed"  # a fault on the server


class SiteStatus(StrEnum):
    UNASSESSED = "UNASSESSED"  # no measurement yet, or no alert rule applied
    OK = "OK"
    WARNING = "WARNING"


class SiteRole(StrEnum):
    VIEWER = "viewer"  # can read the site
    OPERATOR = "operator"  # can also upload recordings


class ApiModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


class Credentials(ApiModel):
    email: str = Field(max_length=254)
    password: SecretStr = Field(max_length=128)


class User(ApiModel):
    id: UUID
    email: str


class MobileSession(ApiModel):
    token: str
    expires_at: datetime
    user: User


class WebSession(ApiModel):
    """The session itself is in a cookie that scripts cannot read."""

    csrf_token: str | None  # None for the mobile app, which does not need one
    expires_at: datetime
    user: User


class SiteAccess(ApiModel):
    id: str
    name: str
    location: str
    role: SiteRole


class Site(ApiModel):
    id: str
    name: str
    location: str
    baseline_freq_hz: float | None
    status: SiteStatus
    last_update: datetime | None


class ProcessingResult(ApiModel):
    id: UUID
    site_id: str
    timestamp: datetime  # Upload time, retained for existing clients.
    recorded_at: datetime | None
    status: ResultStatus
    detail: str | None
    peak_freq_hz: float | None
    snr_db: float | None
    anomaly_score: float | None  # None means unscored
    processing_time_ms: float | None


class Measurement(ApiModel):
    id: UUID
    site_id: str
    timestamp: datetime
    peak_freq_hz: float
    peak_power: float
    snr_db: float
    sample_rate_hz: float
    duration_s: float
    seven_day_mean_hz: float | None = None


class Alert(ApiModel):
    id: int
    measurement_id: UUID
    site_id: str
    timestamp: datetime
    type: str
    message: str


class SystemStatus(ApiModel):
    processing_count: int
    scoring_enabled: bool
    anomaly_threshold: float | None


class DashboardResponse(ApiModel):
    sites: list[Site]
    measurements: dict[str, list[Measurement]]
    alerts: dict[str, list[Alert]]
    system_status: SystemStatus
