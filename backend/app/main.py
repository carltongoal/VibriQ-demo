"""FastAPI application. Run with: uvicorn --factory app.main:create_app"""

import secrets
import threading
from collections.abc import AsyncIterator, Callable, Iterator
from contextlib import asynccontextmanager
from typing import Annotated
from uuid import UUID

from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    File,
    Form,
    Header,
    HTTPException,
    Query,
    UploadFile,
)
from fastapi.middleware.cors import CORSMiddleware
from pydantic import SecretStr
from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker
from starlette.middleware.body_limit import RequestBodyLimitMiddleware

from app import storage
from app.config import Settings
from app.database import Base, make_engine
from app.ml_engine import AnomalyScorer, load_scorer
from app.models import DashboardResponse, ProcessingResult
from app.processing import process_recording
from app.recordings import (
    MalformedRecordingError,
    RecordingTooLargeError,
    decode_json,
    decode_jsonl_gz,
)
from app.spectral import FloatArray

# Multipart boundaries and form fields sent along with the file.
FORM_OVERHEAD_BYTES = 10_000


def require_key(*accepted: SecretStr) -> Callable[[str], None]:
    keys = [key.get_secret_value().encode() for key in accepted]

    def verify(x_api_key: Annotated[str, Header()] = "") -> None:
        supplied = x_api_key.encode()
        if not any(secrets.compare_digest(supplied, key) for key in keys):
            raise HTTPException(401, "Invalid or missing API key")

    return verify


def create_app(settings: Settings | None = None, scorer: AnomalyScorer | None = None) -> FastAPI:
    """Build the application. Tests pass their own settings and scorer."""
    settings = settings or Settings()
    scorer = scorer or load_scorer(settings)
    engine = make_engine(settings.database_url)
    sessions = sessionmaker(engine, expire_on_commit=False)
    # Request handlers run in a thread pool. Holding this until the new result is committed
    # stops simultaneous uploads from all passing the same check.
    admission = threading.Lock()

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        Base.metadata.create_all(engine)
        with sessions.begin() as db:
            storage.init_default_bridges(db)
            storage.fail_interrupted_results(db)
        yield
        engine.dispose()

    app = FastAPI(title="VibriQ API", version="1.0.0", lifespan=lifespan)
    app.add_middleware(
        RequestBodyLimitMiddleware, max_body_size=settings.max_upload_bytes + FORM_OVERHEAD_BYTES
    )
    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_methods=["GET"],
            allow_headers=["X-API-Key"],
        )

    def db_session() -> Iterator[Session]:
        with sessions.begin() as db:
            yield db

    # Function scope commits before the response is sent and before background tasks run.
    Db = Annotated[Session, Depends(db_session, scope="function")]  # noqa: N806
    upload_auth = Depends(require_key(settings.upload_key))
    dashboard_auth = Depends(require_key(settings.dashboard_key))
    either_auth = Depends(require_key(settings.upload_key, settings.dashboard_key))

    def find_result(result_id: str) -> ProcessingResult | None:
        with sessions.begin() as db:
            return storage.get_result(db, result_id)

    def open_result(bridge_id: str, result_id: str | None = None) -> tuple[ProcessingResult, bool]:
        """Return the result for an upload, and whether it is new and needs processing."""
        with admission, sessions.begin() as db:
            if result_id and (existing := storage.get_result(db, result_id)):
                return existing, False
            if not storage.bridge_exists(db, bridge_id):
                raise HTTPException(404, "Unknown bridge")
            if storage.count_processing(db) >= settings.max_pending:
                raise HTTPException(503, "Too many recordings waiting", {"Retry-After": "5"})
            result = storage.create_result(db, bridge_id, settings.max_stored_results, result_id)
            return result, True

    def decode(decoder: Callable[[], FloatArray]) -> FloatArray:
        try:
            return decoder()
        except RecordingTooLargeError as e:
            raise HTTPException(413, str(e)) from e
        except MalformedRecordingError as e:
            raise HTTPException(422, str(e)) from e

    @app.get("/healthz")
    def health_check(db: Db) -> dict[str, str]:
        db.execute(text("SELECT 1"))
        return {"status": "ok"}

    @app.post("/upload", status_code=202, dependencies=[upload_auth])
    def upload(
        file: Annotated[UploadFile, File(description="Gzipped JSON lines, one sample per line")],
        bridge_id: Annotated[str, Form()],
        background_tasks: BackgroundTasks,
        recording_id: Annotated[UUID | None, Form()] = None,
    ) -> ProcessingResult:
        """Accept a recording, then analyse it. Poll /results/{id} for the outcome.

        A client that retries after a timeout should send the same recording_id, so that
        a recording which did arrive is not measured twice.
        """
        result_id = recording_id.hex if recording_id else None
        if result_id and (existing := find_result(result_id)):
            return existing
        samples = decode(
            lambda: decode_jsonl_gz(
                file.file.read(), settings.max_decompressed_bytes, settings.max_samples
            )
        )
        result, is_new = open_result(bridge_id, result_id)
        if is_new:
            background_tasks.add_task(
                process_recording, result.id, samples, sessions, settings, scorer
            )
        return result

    @app.post("/analyze_trip", dependencies=[upload_auth])
    def analyze_trip(
        file: Annotated[UploadFile, File(description="JSON array of samples")],
        bridge_id: Annotated[str, Query()],
    ) -> ProcessingResult:
        """Analyse an uncompressed recording and wait for the outcome."""
        samples = decode(lambda: decode_json(file.file.read(), settings.max_samples))
        result, _ = open_result(bridge_id)
        process_recording(result.id, samples, sessions, settings, scorer)
        return find_result(result.id) or result

    @app.get("/results/{result_id}", dependencies=[either_auth])
    def read_result(result_id: str, db: Db) -> ProcessingResult:
        result = storage.get_result(db, result_id)
        if result is None:
            raise HTTPException(404, "Unknown result")
        return result

    @app.get("/dashboard", dependencies=[dashboard_auth])
    def dashboard(db: Db) -> DashboardResponse:
        return storage.get_dashboard(
            db,
            scoring_enabled=scorer is not None,
            anomaly_threshold=settings.anomaly_threshold,
        )

    @app.get("/dashboard/stats", dependencies=[dashboard_auth])
    def dashboard_stats(
        db: Db, limit: Annotated[int, Query(ge=1, le=1000)] = 100
    ) -> list[ProcessingResult]:
        """List the most recent uploads, including those that were rejected."""
        return storage.get_recent_results(db, limit)

    return app
