"""Request dependencies: the database session, the signed-in user and their access to sites."""

import secrets
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

from fastapi import Cookie, Depends, Header, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session, sessionmaker

from app import accounts
from app.config import Settings
from app.database import SessionRow, UserRow
from app.ml_engine import AnomalyScorer
from app.schemas import SiteRole

SESSION_COOKIE = "vibriq_session"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


@dataclass(frozen=True)
class Services:
    """What a running application shares between requests."""

    settings: Settings
    sessions: sessionmaker[Session]
    scorer: AnomalyScorer | None


def get_services(request: Request) -> Services:
    services: Services = request.app.state.services
    return services


App = Annotated[Services, Depends(get_services)]


def db_session(app: App) -> Iterator[Session]:
    with app.sessions.begin() as db:
        yield db


# Function scope commits before the response is sent and before background tasks run.
Db = Annotated[Session, Depends(db_session, scope="function")]


@dataclass(frozen=True)
class SignedIn:
    session: SessionRow
    user: UserRow


def signed_in(
    request: Request,
    db: Db,
    bearer: Annotated[
        HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))
    ] = None,
    cookie: Annotated[str | None, Cookie(alias=SESSION_COOKIE, include_in_schema=False)] = None,
    x_csrf_token: Annotated[str | None, Header(include_in_schema=False)] = None,
) -> SignedIn:
    """Identify the caller by a bearer token (mobile) or a session cookie (browser).

    A browser attaches the cookie to requests started by other sites, so a cookie is accepted
    for a change only with the CSRF token, which other sites cannot read. Each kind of token
    works in its own place only, so a stolen cookie value cannot skip that check.
    """
    token = bearer.credentials if bearer else cookie
    found = accounts.find_session(db, token) if token else None
    if found is None:
        raise HTTPException(401, "Sign in to continue", {"WWW-Authenticate": "Bearer"})
    session, user = found
    if (session.csrf_token is None) != (bearer is not None):
        raise HTTPException(401, "Sign in to continue", {"WWW-Authenticate": "Bearer"})
    if (
        session.csrf_token is not None
        and request.method not in SAFE_METHODS
        and not secrets.compare_digest(session.csrf_token.encode(), (x_csrf_token or "").encode())
    ):
        raise HTTPException(403, "Missing or invalid CSRF token")
    return SignedIn(session, user)


CurrentUser = Annotated[SignedIn, Depends(signed_in)]


def require_site(db: Session, user_id: UUID, site_id: str, *, upload: bool = False) -> None:
    """Refuse access to a site. One the user cannot see is reported as not existing."""
    role = accounts.site_role(db, user_id, site_id)
    if role is None:
        raise HTTPException(404, "Unknown site")
    if upload and role is not SiteRole.OPERATOR:
        raise HTTPException(403, "Your account can view this site but not record for it")
