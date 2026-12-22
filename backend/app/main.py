"""FastAPI application. Run with: uvicorn --factory app.main:create_app"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import sessionmaker
from starlette.middleware.body_limit import RequestBodyLimitMiddleware

from app import storage
from app.config import Settings
from app.database import make_engine
from app.dependencies import Db, Services
from app.ml_engine import AnomalyScorer, load_scorer
from app.routes import auth, monitoring

# Multipart boundaries and form fields sent along with the file.
FORM_OVERHEAD_BYTES = 10_000


def create_app(settings: Settings | None = None, scorer: AnomalyScorer | None = None) -> FastAPI:
    """Build the application. Tests pass their own settings and scorer."""
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    settings = settings or Settings()
    scorer = scorer or load_scorer(settings)
    engine = make_engine(settings.database_url)
    sessions = sessionmaker(engine, expire_on_commit=False)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        with sessions.begin() as db:
            storage.fail_interrupted_results(db)
        yield
        engine.dispose()

    app = FastAPI(title="VibriQ API", version="1.0.0", lifespan=lifespan)
    app.state.services = Services(settings, sessions, scorer)
    app.add_middleware(
        RequestBodyLimitMiddleware, max_body_size=settings.max_upload_bytes + FORM_OVERHEAD_BYTES
    )
    app.include_router(auth.router, prefix="/api")
    app.include_router(monitoring.router, prefix="/api")

    @app.exception_handler(RequestValidationError)
    async def describe_invalid_request(_: Request, error: RequestValidationError) -> JSONResponse:
        """FastAPI's default response repeats the input, which may include a password."""
        problems = [{"loc": e["loc"], "msg": e["msg"], "type": e["type"]} for e in error.errors()]
        return JSONResponse({"detail": problems}, status_code=422)

    @app.get("/healthz")
    def health_check(db: Db) -> dict[str, str]:
        db.execute(text("SELECT 1"))
        return {"status": "ok"}

    return app
