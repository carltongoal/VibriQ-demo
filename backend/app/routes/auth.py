"""Signing in and out. The mobile app holds a bearer token and browsers hold a cookie."""

import logging
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Cookie, HTTPException, Response

from app import accounts, security
from app.dependencies import SESSION_COOKIE, App, CurrentUser, Db, Services
from app.schemas import Credentials, MobileSession, User, WebSession

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["authentication"])


def sign_in(
    app: Services,
    credentials: Credentials,
    lifetime: timedelta,
    *,
    browser: bool,
    previous: str | None = None,
) -> tuple[accounts.NewSession, User]:
    settings = app.settings
    email = accounts.normalise_email(credentials.email)
    password = credentials.password.get_secret_value()

    # Committed before the password is checked, so that parallel attempts are counted.
    with app.sessions.begin() as db:
        allowed = accounts.register_attempt(
            db, email, settings.login_attempts, settings.login_window
        )
        user = accounts.find_user(db, email) if allowed else None
    if not allowed:
        logger.warning("Sign-in refused: too many attempts for one account")
        raise HTTPException(
            429,
            "Too many sign-in attempts. Try again later.",
            {"Retry-After": str(int(settings.login_window.total_seconds()))},
        )
    try:
        valid = security.verify_password(password, user.password_hash if user else None)
    except security.PasswordCheckBusyError:
        raise HTTPException(503, "The server is busy", {"Retry-After": "5"}) from None
    if user is None or not valid:
        raise HTTPException(401, "Incorrect email or password")

    checked_hash = user.password_hash
    with app.sessions.begin() as db:
        user = accounts.lock_user(db, user.id)
        # The password may have been changed while the old one was being checked.
        if user is None or user.password_hash != checked_hash:
            raise HTTPException(401, "Incorrect email or password")
        if security.needs_rehash(user.password_hash):
            user.password_hash = security.hash_password(password)
        session = accounts.open_session(db, user, lifetime, browser=browser, replaces=previous)
    logger.info("User %s signed in", user.id)
    return session, User.model_validate(user)


@router.post("/token")
def create_token(credentials: Credentials, app: App) -> MobileSession:
    """Sign in from the mobile app."""
    session, user = sign_in(app, credentials, app.settings.mobile_session, browser=False)
    return MobileSession(token=session.token, expires_at=session.expires_at, user=user)


@router.post("/session")
def create_session(
    credentials: Credentials,
    response: Response,
    app: App,
    previous: Annotated[str | None, Cookie(alias=SESSION_COOKIE, include_in_schema=False)] = None,
) -> WebSession:
    """Sign in from a browser."""
    session, user = sign_in(
        app, credentials, app.settings.web_session, browser=True, previous=previous
    )
    response.set_cookie(
        SESSION_COOKIE,
        session.token,
        expires=session.expires_at,
        path="/api",
        httponly=True,
        secure=app.settings.cookie_secure,
        samesite="strict",
    )
    return WebSession(csrf_token=session.csrf_token, expires_at=session.expires_at, user=user)


@router.get("/session")
def read_session(current: CurrentUser) -> WebSession:
    """Return the signed-in user, so that a page can resume after a reload."""
    return WebSession(
        csrf_token=current.session.csrf_token,
        expires_at=current.session.expires_at,
        user=User.model_validate(current.user),
    )


@router.delete("/session", status_code=204)
def delete_session(current: CurrentUser, response: Response, db: Db) -> None:
    """Sign out. The token stops working immediately."""
    db.delete(current.session)
    response.delete_cookie(SESSION_COOKIE, path="/api")
