"""Database engine and tables. The schema itself is created by the Alembic migrations."""

from datetime import datetime
from uuid import UUID, uuid4

from pydantic import SecretStr
from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    Engine,
    ForeignKey,
    Identity,
    Index,
    LargeBinary,
    MetaData,
    Text,
    create_engine,
    func,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.schemas import ResultStatus, SiteRole, SiteStatus

NAMING_CONVENTION = {
    "ix": "ix_%(table_name)s_%(column_0_N_name)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


def one_of(column: str, values: type[ResultStatus | SiteStatus | SiteRole]) -> CheckConstraint:
    options = ", ".join(f"'{value}'" for value in values)
    return CheckConstraint(f"{column} IN ({options})", name=column)


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)
    type_annotation_map = {datetime: DateTime(timezone=True), str: Text}  # noqa: RUF012


class UserRow(Base):
    __tablename__ = "users"
    __table_args__ = (CheckConstraint("email = lower(email)", name="email_lowercase"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    email: Mapped[str] = mapped_column(unique=True)
    password_hash: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class SessionRow(Base):
    """A signed-in browser or phone. Deleting the row signs it out."""

    __tablename__ = "sessions"

    # SHA-256 of the token, so that a copy of the database cannot be used to sign in.
    token_hash: Mapped[bytes] = mapped_column(LargeBinary, primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    # Set for browsers, whose cookie is sent automatically. Null for the mobile app.
    csrf_token: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(index=True)


class LoginAttemptRow(Base):
    """A recent sign-in attempt that has not succeeded, whether or not the account exists."""

    __tablename__ = "login_attempts"
    __table_args__ = (Index(None, "email", "attempted_at"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    email: Mapped[str]
    attempted_at: Mapped[datetime] = mapped_column(index=True)


class SiteRow(Base):
    """A monitored structure."""

    __tablename__ = "sites"
    __table_args__ = (
        one_of("status", SiteStatus),
        CheckConstraint("baseline_freq_hz > 0", name="baseline_positive"),
    )

    id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]
    location: Mapped[str]
    baseline_freq_hz: Mapped[float | None]
    status: Mapped[str] = mapped_column(server_default=SiteStatus.UNASSESSED)
    last_update: Mapped[datetime | None]


class SiteMemberRow(Base):
    """A user's access to a site. Without a row here the site does not exist for them."""

    __tablename__ = "site_members"
    __table_args__ = (one_of("role", SiteRole),)

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    site_id: Mapped[str] = mapped_column(
        ForeignKey("sites.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    role: Mapped[str]


class ResultRow(Base):
    """The outcome of one upload, including uploads that produced no measurement."""

    __tablename__ = "processing_results"
    __table_args__ = (
        one_of("status", ResultStatus),
        Index(None, "site_id", "timestamp"),
        Index(
            "ix_processing_results_pending",
            "status",
            postgresql_where=f"status = '{ResultStatus.PROCESSING}'",
        ),
    )

    # Chosen by the client, so that a repeated upload is recognised.
    id: Mapped[UUID] = mapped_column(primary_key=True)
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    uploaded_by: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    timestamp: Mapped[datetime]  # Server receipt time, including for older clients.
    recorded_at: Mapped[datetime | None]
    status: Mapped[str]
    detail: Mapped[str | None]
    anomaly_score: Mapped[float | None]
    processing_time_ms: Mapped[float | None]


class MeasurementRow(Base):
    """An accepted measurement. Shares its id with the upload it came from."""

    __tablename__ = "measurements"
    __table_args__ = (
        CheckConstraint("peak_freq_hz > 0", name="frequency_positive"),
        Index(None, "site_id", "timestamp"),
    )

    id: Mapped[UUID] = mapped_column(ForeignKey("processing_results.id"), primary_key=True)
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    timestamp: Mapped[datetime]
    peak_freq_hz: Mapped[float]
    # The columns keep their first names, so that a migration does not break the version of the
    # backend that is still running while a new one is deployed.
    peak_density: Mapped[float] = mapped_column("peak_power")
    peak_to_background_db: Mapped[float] = mapped_column("snr_db")
    sample_rate_hz: Mapped[float]
    duration_s: Mapped[float]


class AlertRow(Base):
    __tablename__ = "alerts"
    __table_args__ = (Index(None, "site_id", "timestamp"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    measurement_id: Mapped[UUID] = mapped_column(ForeignKey("measurements.id"), index=True)
    timestamp: Mapped[datetime]
    type: Mapped[str]
    message: Mapped[str]


def make_engine(database_url: SecretStr) -> Engine:
    return create_engine(
        database_url.get_secret_value(),
        # Replaces connections that the server or a proxy has closed.
        pool_pre_ping=True,
        # Sync request handlers run in a pool of 40 threads.
        pool_size=10,
        max_overflow=10,
        connect_args={"options": "-c timezone=utc", "connect_timeout": 10},
    )
