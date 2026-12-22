"""Fixtures. The tests run on a real PostgreSQL server, named by VIBRIQ_TEST_DATABASE_URL."""

import os
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, make_url, text
from sqlalchemy.orm import Session

from app import accounts, security
from app.config import Settings
from app.database import Base, SiteRow
from app.main import create_app
from app.ml_engine import AnomalyScorer
from app.schemas import SiteRole

PASSWORD = "correct horse battery"
OPERATOR = "operator@example.com"
VIEWER = "viewer@example.com"
OUTSIDER = "outsider@example.com"  # works on a different site

ClientFactory = Callable[..., TestClient]


@pytest.fixture(scope="session")
def alembic_config() -> Config:
    return Config(Path(__file__).parent.parent / "alembic.ini")


@pytest.fixture(scope="session")
def database_url(alembic_config: Config) -> Iterator[str]:
    """Create a database for this run with the real migrations, and drop it afterwards."""
    server = os.environ.get("VIBRIQ_TEST_DATABASE_URL")
    if server is None:
        pytest.exit("Set VIBRIQ_TEST_DATABASE_URL to a PostgreSQL server", returncode=2)
    name = f"vibriq_test_{uuid4().hex}"
    url = make_url(server).set(database=name).render_as_string(hide_password=False)
    admin = create_engine(server, isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        connection.execute(text(f"CREATE DATABASE {name}"))
    try:
        with pytest.MonkeyPatch.context() as patch:
            patch.setenv("VIBRIQ_DATABASE_URL", url)
            command.upgrade(alembic_config, "head")
            yield url
    finally:
        with admin.connect() as connection:
            connection.execute(text(f"DROP DATABASE {name} WITH (FORCE)"))
        admin.dispose()


@pytest.fixture(scope="session")
def engine(database_url: str) -> Iterator[Engine]:
    engine = create_engine(database_url)
    yield engine
    engine.dispose()


@pytest.fixture(scope="session")
def password_hash() -> str:
    """Hashing is slow by design, so the test accounts share one hash."""
    return security.hash_password(PASSWORD)


@pytest.fixture
def database(engine: Engine, password_hash: str, monkeypatch: pytest.MonkeyPatch) -> Engine:
    """Empty every table, then add two sites and three users with different access."""
    tables = ", ".join(table.name for table in Base.metadata.sorted_tables)
    with Session(engine) as db, db.begin(), monkeypatch.context() as patch:
        patch.setattr(security, "hash_password", lambda _: password_hash)
        db.execute(text(f"TRUNCATE {tables} RESTART IDENTITY"))
        db.add(SiteRow(id="rig", name="Rig", location="Lab", baseline_freq_hz=3.5))
        db.add(SiteRow(id="other", name="Other", location="Lab", baseline_freq_hz=None))
        for email in (OPERATOR, VIEWER, OUTSIDER):
            accounts.create_user(db, email, PASSWORD)
        accounts.set_role(db, OPERATOR, "rig", SiteRole.OPERATOR)
        accounts.set_role(db, VIEWER, "rig", SiteRole.VIEWER)
        accounts.set_role(db, OUTSIDER, "other", SiteRole.OPERATOR)
    return engine


@pytest.fixture
def make_app(database: Engine, database_url: str) -> Iterator[ClientFactory]:
    """Start the application, signed out. A second call acts as a restart."""
    open_clients: list[TestClient] = []

    def make(scorer: AnomalyScorer | None = None, **overrides: Any) -> TestClient:
        values: dict[str, Any] = {"database_url": database_url}
        settings = Settings(**(values | overrides))
        client = TestClient(create_app(settings, scorer), base_url="https://testserver")
        client.__enter__()
        open_clients.append(client)
        return client

    yield make
    for client in open_clients:
        client.__exit__(None, None, None)


def sign_in(client: TestClient, email: str = OPERATOR) -> dict[str, str]:
    """Sign in as the mobile app does, and return the header to send."""
    response = client.post("/api/auth/token", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['token']}"}


@pytest.fixture
def make_client(make_app: ClientFactory) -> ClientFactory:
    """Start the application, signed in as the operator of the rig."""

    def make(scorer: AnomalyScorer | None = None, **overrides: Any) -> TestClient:
        client = make_app(scorer, **overrides)
        client.headers.update(sign_in(client))
        return client

    return make


@pytest.fixture
def client(make_client: ClientFactory) -> TestClient:
    return make_client()
