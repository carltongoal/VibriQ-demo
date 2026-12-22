"""API request and response models. JSON field names are camelCase."""

from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel, ConfigDict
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


class BridgeStatus(StrEnum):
    UNASSESSED = "UNASSESSED"  # no measurement yet, or no alert rule applied
    OK = "OK"
    WARNING = "WARNING"


class ApiModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


class Bridge(ApiModel):
    id: str
    name: str
    location: str
    baseline_freq_hz: float | None
    status: BridgeStatus
    last_update: datetime | None


class ProcessingResult(ApiModel):
    id: str
    bridge_id: str
    timestamp: datetime
    status: ResultStatus
    detail: str | None
    peak_freq_hz: float | None
    snr_db: float | None
    anomaly_score: float | None  # None means unscored
    processing_time_ms: float | None


class TripData(ApiModel):
    id: str
    bridge_id: str
    timestamp: datetime
    peak_freq_hz: float
    peak_power: float
    snr_db: float
    sample_rate_hz: float
    duration_s: float


class Alert(ApiModel):
    id: int
    bridge_id: str
    timestamp: datetime
    type: str
    message: str


class SystemStatus(ApiModel):
    processing_count: int
    scoring_enabled: bool
    anomaly_threshold: float | None


class DashboardResponse(ApiModel):
    bridges: list[Bridge]
    trips: dict[str, list[TripData]]
    alerts: dict[str, list[Alert]]
    system_status: SystemStatus
