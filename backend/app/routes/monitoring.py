"""Uploading recordings and reading their results. Every route checks access to the site."""

from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, File, Form, HTTPException, Query, UploadFile
from pydantic import AwareDatetime

from app import accounts, storage
from app.dependencies import App, CurrentUser, Db, require_site
from app.processing import process_recording
from app.recordings import MalformedRecordingError, RecordingTooLargeError, decode_jsonl_gz
from app.schemas import DashboardResponse, ProcessingResult, SiteAccess

router = APIRouter(tags=["monitoring"])

# How far a phone's clock may run ahead, and how late a recording may arrive. A time outside
# this range means that the clock is wrong, and would misplace the reading in the trend.
MAX_CLOCK_LEAD = timedelta(minutes=5)
MAX_RECORDING_AGE = timedelta(days=30)


@router.get("/sites")
def list_sites(current: CurrentUser, db: Db) -> list[SiteAccess]:
    """List the sites that the user can see, with their role on each."""
    return accounts.list_sites(db, current.user.id)


@router.post("/sites/{site_id}/recordings", status_code=202)
def upload_recording(
    site_id: str,
    file: Annotated[UploadFile, File(description="Gzipped JSON lines, one sample per line")],
    app: App,
    db: Db,
    current: CurrentUser,
    background_tasks: BackgroundTasks,
    recording_id: Annotated[UUID | None, Form()] = None,
    recorded_at: Annotated[AwareDatetime | None, Form()] = None,
) -> ProcessingResult:
    """Accept a recording, then analyse it. Poll /results/{id} for the outcome.

    A client that retries after a timeout should send the same recording_id, so that a
    recording which did arrive is not measured twice.
    """
    require_site(db, current.user.id, site_id, upload=True)
    if recorded_at is not None:
        now = datetime.now(UTC)
        if not now - MAX_RECORDING_AGE <= recorded_at <= now + MAX_CLOCK_LEAD:
            raise HTTPException(422, "The recording time is wrong. Check the device clock.")
        recorded_at = min(recorded_at, now)
    try:
        samples = decode_jsonl_gz(
            file.file.read(), app.settings.max_decompressed_bytes, app.settings.max_samples
        )
    except RecordingTooLargeError as e:
        raise HTTPException(413, str(e)) from e
    except MalformedRecordingError as e:
        raise HTTPException(422, str(e)) from e
    try:
        result, is_new = storage.open_result(
            db, site_id, current.user.id, recording_id, app.settings.max_pending, recorded_at
        )
    except storage.QueueFullError:
        raise HTTPException(503, "Too many recordings waiting", {"Retry-After": "5"}) from None
    if result.site_id != site_id:
        raise HTTPException(409, "This recording id is already in use")
    if is_new:
        background_tasks.add_task(
            process_recording, result.id, samples, app.sessions, app.settings, app.scorer
        )
    return result


@router.get("/results/{result_id}")
def read_result(result_id: UUID, current: CurrentUser, db: Db) -> ProcessingResult:
    result = storage.get_result(db, result_id)
    if result is None or accounts.site_role(db, current.user.id, result.site_id) is None:
        raise HTTPException(404, "Unknown result")
    return result


@router.get("/results")
def list_results(
    current: CurrentUser, db: Db, limit: Annotated[int, Query(ge=1, le=1000)] = 100
) -> list[ProcessingResult]:
    """List the most recent uploads of each site, including those that were rejected."""
    return storage.get_recent_results(db, visible_sites(current, db), limit)


@router.get("/dashboard")
def read_dashboard(current: CurrentUser, app: App, db: Db) -> DashboardResponse:
    return storage.get_dashboard(
        db,
        visible_sites(current, db),
        scoring_enabled=app.scorer is not None,
        anomaly_threshold=app.settings.anomaly_threshold,
    )


def visible_sites(current: CurrentUser, db: Db) -> list[str]:
    return [site.id for site in accounts.list_sites(db, current.user.id)]
