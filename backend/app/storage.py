"""Storage of uploads, measurements and alerts. Callers own the session and its transaction."""

import logging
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
    SiteSummary,
    SystemStatus,
)

logger = logging.getLogger(__name__)

MEASUREMENTS_PER_SITE = 100
ALERTS_PER_SITE = 20
WEEK = timedelta(days=7)
_ADMISSION_LOCK = 1


class QueueFullError(RuntimeError):
    """Too many recordings are already waiting for analysis."""


def fail_interrupted_results(db: Session, timeout: timedelta) -> None:
    """Close results whose analysis never finished, because the process holding them stopped.

    Only old results are closed, since another process may still be working on a recent one,
    as happens while a new version is rolled out.
    """
    db.execute(
        update(ResultRow)
        .where(
            ResultRow.status == ResultStatus.PROCESSING,
            ResultRow.timestamp < datetime.now(UTC) - timeout,
        )
        .values(status=ResultStatus.FAILED, detail="Processing was interrupted")
    )


def _claim(db: Session, result_id: UUID) -> ResultRow | None:
    """Lock a result that is still open. An outcome that has been reported never changes."""
    result = db.get_one(ResultRow, result_id, with_for_update=True)
    if result.status != ResultStatus.PROCESSING:
        logger.warning("Result %s was already closed as %s", result_id, result.status)
        return None
    return result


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
        peak_to_background_db=measurement.peak_to_background_db if measurement else None,
        anomaly_score=row.anomaly_score,
        processing_time_ms=row.processing_time_ms,
    )


def get_result(db: Session, result_id: UUID) -> ProcessingResult | None:
    row = db.execute(_results().where(ResultRow.id == result_id)).one_or_none()
    return _to_result(*row) if row else None


def get_recent_results(
    db: Session, site_ids: Collection[str], limit: int
) -> list[ProcessingResult]:
    """Return the latest results of each site, newest first.

    The limit applies to each site, so that a busy one does not hide the others.
    """
    results = [
        _to_result(*row)
        for site_id in site_ids
        for row in db.execute(
            _results()
            .where(ResultRow.site_id == site_id)
            .order_by(ResultRow.timestamp.desc())
            .limit(limit)
        )
    ]
    return sorted(results, key=lambda result: result.timestamp, reverse=True)


def complete_result(
    db: Session,
    result_id: UUID,
    measurement: spectral.Measurement,
    score: float | None,
    settings: Settings,
    elapsed_ms: float,
) -> None:
    """Store a measurement, its alerts and the site status in one transaction."""
    result = _claim(db, result_id)
    if result is None:
        return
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
            peak_density=peak.density,
            peak_to_background_db=peak.peak_to_background_db,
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
    result = _claim(db, result_id)
    if result is None:
        return
    result.status = status
    result.detail = detail
    result.processing_time_ms = elapsed_ms


def _latest_measurements(db: Session, site_id: str) -> list[Measurement]:
    """Return the measurements to plot, oldest first, each with its trailing mean.

    The mean is taken in the database, because the week before the first of these is not among
    them, and at an hourly rate a whole week is not either.
    """
    earlier = aliased(MeasurementRow)
    trailing_mean = (
        select(func.avg(earlier.peak_freq_hz))
        .where(
            earlier.site_id == MeasurementRow.site_id,
            earlier.timestamp.between(MeasurementRow.timestamp - WEEK, MeasurementRow.timestamp),
        )
        .scalar_subquery()
    )
    rows = db.execute(
        select(MeasurementRow, trailing_mean)
        .where(MeasurementRow.site_id == site_id)
        .order_by(MeasurementRow.timestamp.desc())
        .limit(MEASUREMENTS_PER_SITE)
    ).all()
    return [
        Measurement(
            id=row.id,
            site_id=row.site_id,
            timestamp=row.timestamp,
            peak_freq_hz=row.peak_freq_hz,
            peak_density=row.peak_density,
            peak_to_background_db=row.peak_to_background_db,
            sample_rate_hz=row.sample_rate_hz,
            duration_s=row.duration_s,
            seven_day_mean_hz=mean,
        )
        for row, mean in reversed(rows)
    ]


def _summarise(db: Session, site_id: str, now: datetime) -> SiteSummary:
    in_week = MeasurementRow.timestamp.between(now - WEEK, now)
    count, first, week_count, week_freq, week_ratio = db.execute(
        select(
            func.count(),
            func.min(MeasurementRow.timestamp),
            func.count().filter(in_week),
            func.avg(MeasurementRow.peak_freq_hz).filter(in_week),
            func.avg(MeasurementRow.peak_to_background_db).filter(in_week),
        ).where(MeasurementRow.site_id == site_id)
    ).one()
    return SiteSummary(
        measurement_count=count,
        first_measurement_at=first,
        week_count=week_count,
        week_mean_freq_hz=week_freq,
        week_mean_peak_to_background_db=week_ratio,
    )


def get_dashboard(
    db: Session,
    site_ids: Collection[str],
    *,
    scoring_enabled: bool,
    anomaly_threshold: float | None,
) -> DashboardResponse:
    """Return the given sites with their latest measurements (oldest first) and alerts."""
    sites = db.scalars(select(SiteRow).where(SiteRow.id.in_(site_ids)).order_by(SiteRow.name)).all()
    now = datetime.now(UTC)
    measurements: dict[str, list[Measurement]] = {}
    alerts: dict[str, list[Alert]] = {}
    for site in sites:
        measurements[site.id] = _latest_measurements(db, site.id)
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
        generated_at=now,
        sites=[Site.model_validate(site) for site in sites],
        summaries={site.id: _summarise(db, site.id, now) for site in sites},
        measurements=measurements,
        alerts=alerts,
        system_status=SystemStatus(
            processing_count=processing or 0,
            scoring_enabled=scoring_enabled,
            anomaly_threshold=anomaly_threshold,
        ),
    )
