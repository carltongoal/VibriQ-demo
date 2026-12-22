from datetime import UTC, datetime
from uuid import uuid4

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import Engine, inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import Base, MeasurementRow, ResultRow, SiteRow, UserRow


def test_migrations_match_the_models(engine: Engine) -> None:
    with engine.connect() as connection:
        context = MigrationContext.configure(connection, opts={"compare_type": True})
        assert compare_metadata(context, Base.metadata) == []


def test_migrations_can_be_reversed_and_reapplied(engine: Engine, alembic_config: Config) -> None:
    command.downgrade(alembic_config, "base")
    assert inspect(engine).get_table_names() == ["alembic_version"]
    command.upgrade(alembic_config, "head")
    assert set(Base.metadata.tables) <= set(inspect(engine).get_table_names())


NOW = datetime.now(UTC)


@pytest.mark.parametrize(
    ("row", "constraint"),
    [
        (SiteRow(id="x", name="X", location="", baseline_freq_hz=-1.0), "baseline_positive"),
        (SiteRow(id="x", name="X", location="", status="BROKEN"), "ck_sites_status"),
        (UserRow(email="Upper@Example.com", password_hash=""), "email_lowercase"),
        (UserRow(email="operator@example.com", password_hash=""), "uq_users_email"),
        (ResultRow(id=uuid4(), site_id="none", timestamp=NOW, status="failed"), "site_id"),
        (
            MeasurementRow(
                id=uuid4(),
                site_id="rig",
                timestamp=NOW,
                peak_freq_hz=1.0,
                peak_density=1.0,
                peak_to_background_db=1.0,
                sample_rate_hz=1.0,
                duration_s=1.0,
            ),
            "fk_measurements_id_processing_results",
        ),
    ],
)
def test_the_database_refuses_inconsistent_rows(
    database: Engine, row: Base, constraint: str
) -> None:
    with Session(database) as db:
        db.add(row)
        with pytest.raises(IntegrityError, match=constraint):
            db.flush()


def test_times_are_stored_with_a_time_zone(engine: Engine) -> None:
    query = text(
        "SELECT count(*) FROM information_schema.columns "
        "WHERE table_schema = 'public' AND data_type = 'timestamp without time zone'"
    )
    with engine.connect() as connection:
        assert connection.scalar(query) == 0
