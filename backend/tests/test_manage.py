import io

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine

from app.manage import DEMO_EMAIL, main
from tests.conftest import OPERATOR, OUTSIDER, ClientFactory, sign_in

NEW_PASSWORD = "a different password"


def token_status(client: TestClient, email: str, password: str) -> int:
    credentials = {"email": email, "password": password}
    return client.post("/api/auth/token", json=credentials).status_code


def test_demo_prints_a_working_password_that_a_second_run_replaces(
    make_app: ClientFactory, capsys: pytest.CaptureFixture[str]
) -> None:
    client = make_app()
    passwords = []
    for _ in range(2):
        main(["demo"])
        passwords.append(capsys.readouterr().out.split("Password: ")[1].split()[0])
    assert token_status(client, DEMO_EMAIL, passwords[0]) == 401
    assert token_status(client, DEMO_EMAIL, passwords[1]) == 200


def test_new_user_sees_a_site_only_while_granted(
    make_app: ClientFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    client = make_app()
    monkeypatch.setattr("sys.stdin", io.StringIO(NEW_PASSWORD + "\n"))
    main(["create-user", "New@Example.com", "--password-stdin"])
    main(["create-site", "tower", "Tower", "--baseline", "1.5"])
    token = client.post(
        "/api/auth/token", json={"email": "new@example.com", "password": NEW_PASSWORD}
    ).json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    def sites() -> list[str]:
        return [site["id"] for site in client.get("/api/sites", headers=headers).json()]

    assert sites() == []
    main(["grant", "new@example.com", "tower", "viewer"])
    assert sites() == ["tower"]
    main(["revoke", "new@example.com", "tower"])
    assert sites() == []


def test_changing_a_password_signs_the_user_out(
    make_app: ClientFactory, monkeypatch: pytest.MonkeyPatch
) -> None:
    client = make_app()
    operator, outsider = sign_in(client), sign_in(client, OUTSIDER)
    monkeypatch.setattr("sys.stdin", io.StringIO(NEW_PASSWORD + "\n"))
    main(["set-password", OPERATOR, "--password-stdin"])
    assert client.get("/api/sites", headers=operator).status_code == 401
    assert client.get("/api/sites", headers=outsider).status_code == 200
    assert token_status(client, OPERATOR, NEW_PASSWORD) == 200


@pytest.mark.parametrize(
    ("arguments", "message"),
    [
        (["create-user", OPERATOR, "--password-stdin"], "already has an account"),
        (["create-user", "x@example.com", "--password-stdin"], "12 to 128 characters"),
        (["set-password", "nobody@example.com", "--password-stdin"], "No account"),
        (["create-site", "rig", "Rig"], "already exists"),
        (["grant", OPERATOR, "nowhere", "viewer"], "No site"),
    ],
)
def test_mistakes_are_explained(
    database: Engine, monkeypatch: pytest.MonkeyPatch, arguments: list[str], message: str
) -> None:
    password = "short" if "x@example.com" in arguments else NEW_PASSWORD
    monkeypatch.setattr("sys.stdin", io.StringIO(password + "\n"))
    with pytest.raises(SystemExit, match=message):
        main(arguments)
