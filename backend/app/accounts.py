"""Sign-in, sessions and access to sites. Callers own the database session."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app import security
from app.database import LoginAttemptRow, SessionRow, SiteMemberRow, SiteRow, UserRow
from app.schemas import SiteAccess, SiteRole


class UnknownUserError(LookupError):
    pass


class UnknownSiteError(LookupError):
    pass


@dataclass(frozen=True)
class NewSession:
    token: str
    csrf_token: str | None
    expires_at: datetime


def normalise_email(email: str) -> str:
    return email.strip().lower()


def register_attempt(db: Session, email: str, limit: int, window: timedelta) -> bool:
    """Record a sign-in attempt and return whether it may go ahead.

    The attempt is stored before the password is checked, and attempts for one email take
    turns, so simultaneous guesses cannot all pass the same count. A successful sign-in
    clears the record.
    """
    db.execute(select(func.pg_advisory_xact_lock(func.hashtextextended(email, 0))))
    now = datetime.now(UTC)
    db.execute(delete(LoginAttemptRow).where(LoginAttemptRow.attempted_at < now - window))
    recent = db.scalar(
        select(func.count()).select_from(LoginAttemptRow).where(LoginAttemptRow.email == email)
    )
    if (recent or 0) >= limit:
        return False
    db.add(LoginAttemptRow(email=email, attempted_at=now))
    return True


def find_user(db: Session, email: str) -> UserRow | None:
    return db.scalar(select(UserRow).where(UserRow.email == email))


def lock_user(db: Session, user_id: UUID) -> UserRow | None:
    """Read a user, making a simultaneous password change wait until the transaction ends."""
    return db.scalar(select(UserRow).where(UserRow.id == user_id).with_for_update())


def open_session(
    db: Session, user: UserRow, lifetime: timedelta, *, browser: bool, replaces: str | None = None
) -> NewSession:
    """Start a session, ending the one that the same browser had before."""
    now = datetime.now(UTC)
    db.execute(delete(SessionRow).where(SessionRow.expires_at <= now))
    if replaces:
        db.execute(delete(SessionRow).where(SessionRow.token_hash == security.hash_token(replaces)))
    db.execute(delete(LoginAttemptRow).where(LoginAttemptRow.email == user.email))
    session = NewSession(
        token=security.new_token(),
        csrf_token=security.new_token() if browser else None,
        expires_at=now + lifetime,
    )
    db.add(
        SessionRow(
            token_hash=security.hash_token(session.token),
            user_id=user.id,
            csrf_token=session.csrf_token,
            expires_at=session.expires_at,
        )
    )
    return session


def find_session(db: Session, token: str) -> tuple[SessionRow, UserRow] | None:
    row = db.execute(
        select(SessionRow, UserRow)
        .join(UserRow, UserRow.id == SessionRow.user_id)
        .where(
            SessionRow.token_hash == security.hash_token(token),
            SessionRow.expires_at > datetime.now(UTC),
        )
    ).one_or_none()
    return (row[0], row[1]) if row else None


def site_role(db: Session, user_id: UUID, site_id: str) -> SiteRole | None:
    member = db.get(SiteMemberRow, (user_id, site_id))
    return SiteRole(member.role) if member else None


def list_sites(db: Session, user_id: UUID) -> list[SiteAccess]:
    rows = db.execute(
        select(SiteRow, SiteMemberRow.role)
        .join(SiteMemberRow, SiteMemberRow.site_id == SiteRow.id)
        .where(SiteMemberRow.user_id == user_id)
        .order_by(SiteRow.name)
    )
    return [
        SiteAccess(id=site.id, name=site.name, location=site.location, role=SiteRole(role))
        for site, role in rows
    ]


def create_user(db: Session, email: str, password: str) -> UserRow:
    user = UserRow(email=normalise_email(email), password_hash=security.hash_password(password))
    db.add(user)
    db.flush()
    return user


def set_password(db: Session, email: str, password: str) -> None:
    """Change a password and sign the user out everywhere."""
    user = find_user(db, normalise_email(email))
    if user is None:
        raise UnknownUserError(email)
    user.password_hash = security.hash_password(password)
    db.execute(delete(SessionRow).where(SessionRow.user_id == user.id))
    db.execute(delete(LoginAttemptRow).where(LoginAttemptRow.email == user.email))


def set_role(db: Session, email: str, site_id: str, role: SiteRole | None) -> None:
    """Give a user a role on a site, or remove their access."""
    user = find_user(db, normalise_email(email))
    if user is None:
        raise UnknownUserError(email)
    if db.get(SiteRow, site_id) is None:
        raise UnknownSiteError(site_id)
    member = db.get(SiteMemberRow, (user.id, site_id))
    if role is None:
        if member:
            db.delete(member)
    elif member:
        member.role = role
    else:
        db.add(SiteMemberRow(user_id=user.id, site_id=site_id, role=role))
