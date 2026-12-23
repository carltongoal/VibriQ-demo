"""Storage of uploads, measurements and alerts. Callers own the session and its transaction."""

from collections.abc import Collection
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import Select, func, select, update
from sqlalchemy.orm import Session, aliased

from app import spectral
from app.config import Settings
from app.database import AlertRow, MeasurementRow, ResultRow, SiteRow
from app.schemas import (
    Alert,
    DashboardResponse,
    Measurement,
    ProcessingResult,
    ResultStatus,
    Site,
    SiteStatus,
    SystemStatus,
)

MEASUREMENTS_PER_SITE = 100
ALERTS_PER_SITE = 20
_ADMISSION_LOCK = 1


class QueueFullError(RuntimeError):
    """Too many recordings are already waiting for analysis."""


def fail_interrupted_results(db: Session) -> None:
    """Close results left open by a restart, whose recordings were held in memory."""
    db.execute(
        update(ResultRow)
        .where(ResultRow.status == ResultStatus.PROCESSING)
        .values(status=ResultStatus.FAILED, detail="Processing was interrupted")
    )


def open_result(
    db: Session,
    site_id: str,
    user_id: UUID,
    recording_id: UUID | None,
    max_pending: int,
    recorded_at: datetime | None = None,
) -> tuple[ProcessingResult, bool]:
    """Return the result for an upload, and whether it is new and needs processing.

    Uploads take turns here until the transaction ends. Without that, simultaneous uploads
    could all pass the same queue check, and simultaneous retries would clash.
    """
    db.execute(select(func.pg_advisory_xact_lock(_ADMISSION_LOCK)))
    if recording_id and (existing := get_result(db, recording_id)):
        return existing, False
    pending = db.scalar(
        select(func.count())
        .select_from(ResultRow)
        .where(ResultRow.status == ResultStatus.PROCESSING)
    )
    if (pending or 0) >= max_pending:
        raise QueueFullError
    row = ResultRow(
        id=recording_id or uuid4(),
        site_id=site_id,
        uploaded_by=user_id,
        timestamp=datetime.now(UTC),
        recorded_at=recorded_at,
        status=ResultStatus.PROCESSING,
    )
    db.add(row)
    db.flush()
    return _to_result(row, None), True


def _results() -> Select[ResultRow, MeasurementRow]:
    return select(ResultRow, MeasurementRow).outerjoin(
        MeasurementRow, MeasurementRow.id == ResultRow.id
    )


def _to_result(row: ResultRow, measurement: MeasurementRow | None) -> ProcessingResult:
    return ProcessingResult(
        id=row.id,
        site_id=row.site_id,
        timestamp=row.timestamp,
        recorded_at=row.recorded_at,
        status=ResultStatus(row.status),
        detail=row.detail,
        peak_freq_hz=measurement.peak_freq_hz if measurement else None,
        snr_db=measurement.snr_db if measurement else None,
        anomaly_score=row.anomaly_score,
        processing_time_ms=row.processing_time_ms,
    )


def get_result(db: Session, result_id: UUID) -> ProcessingResult | None:
    row = db.execute(_results().where(ResultRow.id == result_id)).one_or_none()
    return _to_result(*row) if row else None


def get_recent_results(
    db: Session, site_ids: Collection[str], limit: int
) -> list[ProcessingResult]:
    rows = db.execute(
        _results()
        .where(ResultRow.site_id.in_(site_ids))
        .order_by(ResultRow.timestamp.desc())
        .limit(limit)
    )
    return [_to_result(*row) for row in rows]


def complete_result(
    db: Session,
    result_id: UUID,
    measurement: spectral.Measurement,
    score: float | None,
    settings: Settings,
    elapsed_ms: float,
) -> None:
    """Store a measurement, its alerts and the site status in one transaction."""
    result = db.get_one(ResultRow, result_id)
    # Locked so that recordings of one site that finish together update its status in turn.
    site = db.get_one(SiteRow, result.site_id, with_for_update=True)
    peak, sampling = measurement.peak, measurement.sampling

    observed = result.recorded_at or result.timestamp
    result.status = ResultStatus.COMPLETE
    result.anomaly_score = score
    result.processing_time_ms = elapsed_ms
    db.add(
        MeasurementRow(
            id=result.id,
            site_id=site.id,
            timestamp=observed,
            peak_freq_hz=peak.frequency_hz,
            peak_power=peak.power,
            snr_db=peak.snr_db,
            sample_rate_hz=sampling.rate_hz,
            duration_s=sampling.duration_s,
        )
    )
    db.flush()

    assessed = False
    alerts: list[tuple[str, str]] = []
    if settings.frequency_alert_ratio is not None and site.baseline_freq_hz:
        assessed = True
        change = peak.frequency_hz / site.baseline_freq_hz - 1
        if abs(change) > settings.frequency_alert_ratio:
            alerts.append(
                ("frequency_deviation", f"Peak frequency is {change:+.1%} from the baseline")
            )
    if settings.anomaly_threshold is not None and score is not None:
        assessed = True
        if score > settings.anomaly_threshold:
            alerts.append(("ml_anomaly", f"Anomaly score {score:.4g} is above the threshold"))

    db.add_all(
        AlertRow(
            site_id=site.id,
            measurement_id=result.id,
            timestamp=observed,
            type=type_,
            message=message,
        )
        for type_, message in alerts
    )
    # Recordings can finish out of order. The status always describes the newest one.
    if site.last_update is None or observed >= site.last_update:
        if alerts:
            site.status = SiteStatus.WARNING
        else:
            site.status = SiteStatus.OK if assessed else SiteStatus.UNASSESSED
        site.last_update = observed


def close_result(
    db: Session, result_id: UUID, status: ResultStatus, detail: str, elapsed_ms: float
) -> None:
    """Record that an upload was rejected or failed."""
    result = db.get_one(ResultRow, result_id)
    result.status = status
    result.detail = detail
    result.processing_time_ms = elapsed_ms


def get_dashboard(
    db: Session,
    site_ids: Collection[str],
    *,
    scoring_enabled: bool,
    anomaly_threshold: float | None,
) -> DashboardResponse:
    """Return the given sites with their latest measurements (oldest first) and alerts."""
    sites = db.scalars(select(SiteRow).where(SiteRow.id.in_(site_ids)).order_by(SiteRow.name)).all()
    measurements: dict[str, list[Measurement]] = {}
    alerts: dict[str, list[Alert]] = {}
    # Each plotted point needs the preceding week, including rows outside the display limit.
    history = aliased(MeasurementRow)
    weekly_mean = (
        select(func.avg(history.peak_freq_hz))
        .where(
            history.site_id == MeasurementRow.site_id,
            history.timestamp.between(
                MeasurementRow.timestamp - timedelta(days=7), MeasurementRow.timestamp
            ),
        )
        .correlate(MeasurementRow)
        .scalar_subquery()
    )
    for site in sites:
        measurement_rows = db.execute(
            select(MeasurementRow, weekly_mean)
            .where(MeasurementRow.site_id == site.id)
            .order_by(MeasurementRow.timestamp.desc())
            .limit(MEASUREMENTS_PER_SITE)
        ).all()
        measurements[site.id] = []
        for row, mean in reversed(measurement_rows):
            reading = Measurement.model_validate(row)
            reading.seven_day_mean_hz = float(mean)
            measurements[site.id].append(reading)
        alert_rows = db.scalars(
            select(AlertRow)
            .where(AlertRow.site_id == site.id)
            .order_by(AlertRow.timestamp.desc())
            .limit(ALERTS_PER_SITE)
        )
        alerts[site.id] = [Alert.model_validate(a) for a in alert_rows]

    processing = db.scalar(
        select(func.count())
        .select_from(ResultRow)
        .where(ResultRow.status == ResultStatus.PROCESSING, ResultRow.site_id.in_(site_ids))
    )
    return DashboardResponse(
        sites=[Site.model_validate(site) for site in sites],
        measurements=measurements,
        alerts=alerts,
        system_status=SystemStatus(
            processing_count=processing or 0,
            scoring_enabled=scoring_enabled,
            anomaly_threshold=anomaly_threshold,
        ),
    )
