"""Database engine and SQLAlchemy models."""

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import DateTime, Dialect, Engine, ForeignKey, Text, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.types import TypeDecorator


class UtcDateTime(TypeDecorator[datetime]):
    """Timezone-aware UTC datetimes, including on SQLite, which stores no offset."""

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        if value is None:
            return None
        if value.tzinfo is None:
            raise ValueError("Naive datetimes are not accepted")
        return value.astimezone(UTC)

    def process_result_value(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        if value is None or value.tzinfo is not None:
            return value
        return value.replace(tzinfo=UTC)


class Base(DeclarativeBase):
    type_annotation_map = {datetime: UtcDateTime}  # noqa: RUF012


class DBBridge(Base):
    """A monitored structure. The name is historical: sites include buildings."""

    __tablename__ = "bridges"

    id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]
    location: Mapped[str]
    baseline_freq_hz: Mapped[float | None]
    status: Mapped[str]
    last_update: Mapped[datetime | None]


class DBProcessingResult(Base):
    """The outcome of one upload, including uploads that produced no measurement."""

    __tablename__ = "processing_results"

    id: Mapped[str] = mapped_column(primary_key=True)
    bridge_id: Mapped[str] = mapped_column(ForeignKey("bridges.id"), index=True)
    timestamp: Mapped[datetime] = mapped_column(index=True)
    status: Mapped[str]
    detail: Mapped[str | None] = mapped_column(Text)
    peak_freq_hz: Mapped[float | None]
    snr_db: Mapped[float | None]
    anomaly_score: Mapped[float | None]
    processing_time_ms: Mapped[float | None]


class DBTrip(Base):
    """An accepted measurement. Its id is that of the upload it came from."""

    __tablename__ = "trips"

    id: Mapped[str] = mapped_column(primary_key=True)
    bridge_id: Mapped[str] = mapped_column(ForeignKey("bridges.id"), index=True)
    timestamp: Mapped[datetime] = mapped_column(index=True)
    peak_freq_hz: Mapped[float]
    peak_power: Mapped[float]
    snr_db: Mapped[float]
    sample_rate_hz: Mapped[float]
    duration_s: Mapped[float]


class DBAlert(Base):
    __tablename__ = "alerts"

    id: Mapped[int] = mapped_column(primary_key=True)
    bridge_id: Mapped[str] = mapped_column(ForeignKey("bridges.id"), index=True)
    trip_id: Mapped[str] = mapped_column(ForeignKey("trips.id"))
    timestamp: Mapped[datetime]
    type: Mapped[str]
    message: Mapped[str] = mapped_column(Text)


def make_engine(database_url: str) -> Engine:
    engine = create_engine(database_url)
    if engine.dialect.name == "sqlite":

        @event.listens_for(engine, "connect")
        def enable_foreign_keys(connection: Any, _record: Any) -> None:
            connection.execute("PRAGMA foreign_keys=ON")

    return engine
