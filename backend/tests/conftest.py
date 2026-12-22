from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.ml_engine import AnomalyScorer

UPLOAD = {"X-API-Key": "upload-key-for-tests"}
DASHBOARD = {"X-API-Key": "dashboard-key-for-tests"}

ClientFactory = Callable[..., TestClient]


@pytest.fixture
def make_client(tmp_path: Path) -> Iterator[ClientFactory]:
    """Start the real application on a temporary SQLite file, which restarts reuse."""
    open_clients: list[TestClient] = []

    def make(scorer: AnomalyScorer | None = None, **overrides: Any) -> TestClient:
        values: dict[str, Any] = {
            "upload_key": UPLOAD["X-API-Key"],
            "dashboard_key": DASHBOARD["X-API-Key"],
            "database_url": f"sqlite:///{(tmp_path / 'test.db').as_posix()}",
        }
        client = TestClient(create_app(Settings(**(values | overrides)), scorer))
        client.__enter__()
        open_clients.append(client)
        return client

    yield make
    for client in open_clients:
        client.__exit__(None, None, None)


@pytest.fixture
def client(make_client: ClientFactory) -> TestClient:
    return make_client()
