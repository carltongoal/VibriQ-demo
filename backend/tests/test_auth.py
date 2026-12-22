"""Signing in, sessions, CSRF protection and access to other users' records."""

import json
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from time import monotonic
from typing import Any
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session

from app import accounts, security
from app.config import Settings
from tests.conftest import (
    OPERATOR,
    OUTSIDER,
    PASSWORD,
    VIEWER,
    ClientFactory,
    sign_in,
)
from tests.signals import as_jsonl_gz, recording

RECORDING = as_jsonl_gz(recording(3.5))


@pytest.fixture
def app(make_app: ClientFactory) -> TestClient:
    return make_app()


def attempt(client: TestClient, password: str, email: str = OPERATOR) -> int:
    return client.post("/api/auth/token", json={"email": email, "password": password}).status_code


def browser_sign_in(client: TestClient) -> Any:
    response = client.post("/api/auth/session", json={"email": OPERATOR, "password": PASSWORD})
    assert response.status_code == 200
    return response


def upload(client: TestClient, headers: dict[str, str], site: str = "rig", **data: str) -> Any:
    return client.post(
        f"/api/sites/{site}/recordings",
        files={"file": ("r", RECORDING)},
        data=data,
        headers=headers,
    )


def test_every_api_route_except_sign_in_needs_a_session(app: TestClient) -> None:
    """Built from the application's own routes, so that a new one cannot be missed."""
    routes = [
        (method, path.format(site_id="rig", result_id=uuid4()))
        for path, methods in app.get("/openapi.json").json()["paths"].items()
        for method in methods
        if (method, path)
        not in {
            ("get", "/healthz"),
            ("post", "/api/auth/token"),
            ("post", "/api/auth/session"),
        }
    ]
    assert len(routes) == 7
    for method, path in routes:
        files = {"file": ("r", RECORDING)} if method == "post" else None
        assert app.request(method, path, files=files).status_code == 401, path
        headers = {"Authorization": "Bearer made-up"}
        assert app.request(method, path, files=files, headers=headers).status_code == 401, path


def test_mobile_sign_in_and_out(app: TestClient) -> None:
    headers = sign_in(app, "  Operator@Example.com ")
    assert app.get("/api/auth/session", headers=headers).json()["user"]["email"] == OPERATOR
    assert app.get("/api/sites", headers=headers).json() == [
        {"id": "rig", "name": "Rig", "location": "Lab", "role": "operator"}
    ]
    assert app.delete("/api/auth/session", headers=headers).status_code == 204
    assert app.get("/api/sites", headers=headers).status_code == 401


def test_browser_sign_in_and_out(app: TestClient) -> None:
    response = browser_sign_in(app)
    cookie = response.headers["set-cookie"].lower()
    for attribute in ("httponly", "secure", "samesite=strict", "path=/api"):
        assert attribute in cookie
    token = app.cookies["vibriq_session"]
    assert token not in response.text
    assert app.get("/api/dashboard").status_code == 200

    csrf = app.get("/api/auth/session").json()["csrfToken"]
    assert csrf == response.json()["csrfToken"]
    signed_out = app.delete("/api/auth/session", headers={"X-CSRF-Token": csrf})
    assert signed_out.status_code == 204
    assert "vibriq_session" not in app.cookies
    app.cookies.set("vibriq_session", token)
    assert app.get("/api/dashboard").status_code == 401


def test_browser_changes_need_the_csrf_token(app: TestClient) -> None:
    csrf = browser_sign_in(app).json()["csrfToken"]
    for wrong in ({}, {"X-CSRF-Token": "wrong"}):
        assert upload(app, wrong).status_code == 403
        assert app.delete("/api/auth/session", headers=wrong).status_code == 403
    assert upload(app, {"X-CSRF-Token": csrf}).status_code == 202


def test_sign_in_cannot_be_submitted_by_a_form_on_another_site(app: TestClient) -> None:
    body = json.dumps({"email": OPERATOR, "password": PASSWORD})
    response = app.post("/api/auth/session", content=body, headers={"Content-Type": "text/plain"})
    assert response.status_code == 422
    assert not app.cookies


def test_each_kind_of_token_works_only_in_its_own_place(app: TestClient) -> None:
    browser_sign_in(app)
    cookie = app.cookies["vibriq_session"]
    app.cookies.clear()
    assert app.get("/api/sites", headers={"Authorization": f"Bearer {cookie}"}).status_code == 401
    bearer = sign_in(app)["Authorization"].removeprefix("Bearer ")
    app.cookies.set("vibriq_session", bearer)
    assert app.get("/api/sites").status_code == 401


def test_signing_in_again_ends_the_browsers_previous_session(
    app: TestClient, database: Engine
) -> None:
    for _ in range(2):
        browser_sign_in(app)
    with database.connect() as db:
        assert db.scalar(text("SELECT count(*) FROM sessions")) == 1


def test_expired_session_is_refused_and_removed(make_app: ClientFactory, database: Engine) -> None:
    client = make_app(mobile_session=timedelta(seconds=-1), web_session=timedelta(seconds=-1))
    assert client.get("/api/sites", headers=sign_in(client)).status_code == 401
    sign_in(client)
    with database.connect() as db:
        assert db.scalar(text("SELECT count(*) FROM sessions")) == 1


def test_wrong_password_and_unknown_account_look_the_same(app: TestClient) -> None:
    replies = [
        app.post("/api/auth/token", json={"email": email, "password": "wrong"})
        for email in (OPERATOR, "nobody@example.com")
    ]
    assert [r.status_code for r in replies] == [401, 401]
    assert replies[0].json() == replies[1].json()


def test_repeated_failures_block_only_that_account(app: TestClient) -> None:
    for email in (OPERATOR, "nobody@example.com"):
        assert [attempt(app, "wrong", email) for _ in range(6)] == [401] * 5 + [429]
    assert attempt(app, PASSWORD) == 429
    assert attempt(app, PASSWORD, VIEWER) == 200


def test_failures_are_forgotten_after_the_window_or_a_success(
    app: TestClient, database: Engine
) -> None:
    for _ in range(3):
        assert [attempt(app, "wrong") for _ in range(4)] == [401] * 4
        assert attempt(app, PASSWORD) == 200
    for _ in range(5):
        attempt(app, "wrong")
    assert attempt(app, PASSWORD) == 429
    with database.begin() as db:
        db.execute(
            text("UPDATE login_attempts SET attempted_at = attempted_at - interval '16 min'")
        )
    assert attempt(app, PASSWORD) == 200


def test_simultaneous_guesses_cannot_pass_the_limit(app: TestClient) -> None:
    with ThreadPoolExecutor(12) as pool:
        codes = list(pool.map(lambda _: attempt(app, "wrong"), range(12)))
    assert sorted(codes) == [401] * 5 + [429] * 7


def test_a_viewer_can_read_but_not_upload(app: TestClient) -> None:
    viewer = sign_in(app, VIEWER)
    result = upload(app, sign_in(app)).json()
    assert app.get(f"/api/results/{result['id']}", headers=viewer).status_code == 200
    assert upload(app, viewer).status_code == 403


def test_other_users_records_are_hidden(app: TestClient) -> None:
    owner, outsider = sign_in(app), sign_in(app, OUTSIDER)
    result = upload(app, owner).json()

    assert app.get(f"/api/results/{result['id']}", headers=outsider).status_code == 404
    assert upload(app, outsider).status_code == 404
    assert app.get("/api/results", headers=outsider).json() == []
    dashboard = app.get("/api/dashboard", headers=outsider).json()
    assert [site["id"] for site in dashboard["sites"]] == ["other"]
    assert dashboard["measurements"] == {"other": []}

    # Reusing the id must not reveal the result or attach a recording to it.
    clash = upload(app, outsider, "other", recording_id=result["id"])
    assert clash.status_code == 409
    assert "peakFreqHz" not in clash.text
    assert len(app.get("/api/results", headers=owner).json()) == 1


def test_passwords_and_tokens_are_not_stored_in_readable_form(
    app: TestClient, database: Engine
) -> None:
    token = sign_in(app)["Authorization"].removeprefix("Bearer ")
    with database.connect() as db:
        rows = [
            *db.execute(text("SELECT * FROM users")),
            *db.execute(text("SELECT * FROM sessions")),
        ]
    assert PASSWORD not in str(rows)
    assert token not in str(rows)
    assert "$argon2id$" in str(rows)


def test_invalid_requests_are_not_echoed(app: TestClient) -> None:
    secret = "x" * 200
    response = app.post("/api/auth/token", json={"email": OPERATOR, "password": secret})
    assert response.status_code == 422
    assert secret not in response.text
    assert response.json()["detail"][0]["loc"] == ["body", "password"]


def test_an_outdated_hash_is_replaced_at_sign_in(
    app: TestClient, database: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(security, "needs_rehash", lambda _: True)
    query = text("SELECT password_hash FROM users WHERE email = :email")
    with database.connect() as db:
        before = db.scalar(query, {"email": OPERATOR})
    assert attempt(app, PASSWORD) == 200
    with database.connect() as db:
        assert db.scalar(query, {"email": OPERATOR}) != before
    assert attempt(app, PASSWORD) == 200


def test_database_address_is_required_and_not_printed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("VIBRIQ_DATABASE_URL")
    with pytest.raises(ValidationError, match="database_url"):
        Settings()
    assert "hunter2" not in repr(Settings(database_url=SecretStr("postgresql://u:hunter2@db/x")))


def test_a_password_change_during_sign_in_wins(
    app: TestClient, database: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The old password must neither open a session nor be written back over the new one."""
    verify = security.verify_password

    def change_meanwhile(password: str, password_hash: str | None) -> bool:
        valid = verify(password, password_hash)
        with Session(database) as db, db.begin():
            accounts.set_password(db, OPERATOR, "a different password")
        return valid

    with monkeypatch.context() as patch:
        patch.setattr(security, "verify_password", change_meanwhile)
        assert attempt(app, PASSWORD) == 401
    with database.connect() as db:
        assert db.scalar(text("SELECT count(*) FROM sessions")) == 0
    assert attempt(app, PASSWORD) == 401
    assert attempt(app, "a different password") == 200


def test_sign_in_waits_for_an_unfinished_password_change(app: TestClient, database: Engine) -> None:
    waiting = text(
        "SELECT count(*) FROM pg_stat_activity"
        " WHERE datname = current_database() AND wait_event_type = 'Lock'"
    )
    with ThreadPoolExecutor(1) as pool, Session(database) as db:
        accounts.set_password(db, OPERATOR, "a different password")
        signing_in = pool.submit(attempt, app, PASSWORD)
        deadline = monotonic() + 10
        with database.connect().execution_options(isolation_level="AUTOCOMMIT") as monitor:
            while not signing_in.done() and monotonic() < deadline and not monitor.scalar(waiting):
                pass
        assert not signing_in.done()
        db.commit()
        assert signing_in.result() == 401
