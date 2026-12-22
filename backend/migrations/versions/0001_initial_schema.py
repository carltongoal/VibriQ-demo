"""initial schema"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "login_attempts",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("email", sa.Text(), nullable=False),
        sa.Column("attempted_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_login_attempts")),
    )
    op.create_index(
        op.f("ix_login_attempts_attempted_at"), "login_attempts", ["attempted_at"], unique=False
    )
    op.create_index(
        op.f("ix_login_attempts_email_attempted_at"),
        "login_attempts",
        ["email", "attempted_at"],
        unique=False,
    )
    op.create_table(
        "sites",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("location", sa.Text(), nullable=False),
        sa.Column("baseline_freq_hz", sa.Double(), nullable=True),
        sa.Column("status", sa.Text(), server_default="UNASSESSED", nullable=False),
        sa.Column("last_update", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('UNASSESSED', 'OK', 'WARNING')", name=op.f("ck_sites_status")
        ),
        sa.CheckConstraint("baseline_freq_hz > 0", name=op.f("ck_sites_baseline_positive")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_sites")),
    )
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("email", sa.Text(), nullable=False),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("email = lower(email)", name=op.f("ck_users_email_lowercase")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_users")),
        sa.UniqueConstraint("email", name=op.f("uq_users_email")),
    )
    op.create_table(
        "processing_results",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("site_id", sa.Text(), nullable=False),
        sa.Column("uploaded_by", sa.Uuid(), nullable=True),
        sa.Column("timestamp", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("detail", sa.Text(), nullable=True),
        sa.Column("anomaly_score", sa.Double(), nullable=True),
        sa.Column("processing_time_ms", sa.Double(), nullable=True),
        sa.CheckConstraint(
            "status IN ('processing', 'complete', 'rejected', 'failed')",
            name=op.f("ck_processing_results_status"),
        ),
        sa.ForeignKeyConstraint(
            ["site_id"], ["sites.id"], name=op.f("fk_processing_results_site_id_sites")
        ),
        sa.ForeignKeyConstraint(
            ["uploaded_by"],
            ["users.id"],
            name=op.f("fk_processing_results_uploaded_by_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_processing_results")),
    )
    op.create_index(
        "ix_processing_results_pending",
        "processing_results",
        ["status"],
        unique=False,
        postgresql_where="status = 'processing'",
    )
    op.create_index(
        op.f("ix_processing_results_site_id_timestamp"),
        "processing_results",
        ["site_id", "timestamp"],
        unique=False,
    )
    op.create_index(
        op.f("ix_processing_results_uploaded_by"),
        "processing_results",
        ["uploaded_by"],
        unique=False,
    )
    op.create_table(
        "sessions",
        sa.Column("token_hash", sa.LargeBinary(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("csrf_token", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_sessions_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("token_hash", name=op.f("pk_sessions")),
    )
    op.create_index(op.f("ix_sessions_expires_at"), "sessions", ["expires_at"], unique=False)
    op.create_index(op.f("ix_sessions_user_id"), "sessions", ["user_id"], unique=False)
    op.create_table(
        "site_members",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("site_id", sa.Text(), nullable=False),
        sa.Column("role", sa.Text(), nullable=False),
        sa.CheckConstraint("role IN ('viewer', 'operator')", name=op.f("ck_site_members_role")),
        sa.ForeignKeyConstraint(
            ["site_id"],
            ["sites.id"],
            name=op.f("fk_site_members_site_id_sites"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_site_members_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", "site_id", name=op.f("pk_site_members")),
    )
    op.create_index(op.f("ix_site_members_site_id"), "site_members", ["site_id"], unique=False)
    op.create_table(
        "measurements",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("site_id", sa.Text(), nullable=False),
        sa.Column("timestamp", sa.DateTime(timezone=True), nullable=False),
        sa.Column("peak_freq_hz", sa.Double(), nullable=False),
        sa.Column("peak_power", sa.Double(), nullable=False),
        sa.Column("snr_db", sa.Double(), nullable=False),
        sa.Column("sample_rate_hz", sa.Double(), nullable=False),
        sa.Column("duration_s", sa.Double(), nullable=False),
        sa.CheckConstraint("peak_freq_hz > 0", name=op.f("ck_measurements_frequency_positive")),
        sa.ForeignKeyConstraint(
            ["id"], ["processing_results.id"], name=op.f("fk_measurements_id_processing_results")
        ),
        sa.ForeignKeyConstraint(
            ["site_id"], ["sites.id"], name=op.f("fk_measurements_site_id_sites")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_measurements")),
    )
    op.create_index(
        op.f("ix_measurements_site_id_timestamp"),
        "measurements",
        ["site_id", "timestamp"],
        unique=False,
    )
    op.create_table(
        "alerts",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("site_id", sa.Text(), nullable=False),
        sa.Column("measurement_id", sa.Uuid(), nullable=False),
        sa.Column("timestamp", sa.DateTime(timezone=True), nullable=False),
        sa.Column("type", sa.Text(), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.ForeignKeyConstraint(
            ["measurement_id"],
            ["measurements.id"],
            name=op.f("fk_alerts_measurement_id_measurements"),
        ),
        sa.ForeignKeyConstraint(["site_id"], ["sites.id"], name=op.f("fk_alerts_site_id_sites")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_alerts")),
    )
    op.create_index(op.f("ix_alerts_measurement_id"), "alerts", ["measurement_id"], unique=False)
    op.create_index(
        op.f("ix_alerts_site_id_timestamp"), "alerts", ["site_id", "timestamp"], unique=False
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_alerts_site_id_timestamp"), table_name="alerts")
    op.drop_index(op.f("ix_alerts_measurement_id"), table_name="alerts")
    op.drop_table("alerts")
    op.drop_index(op.f("ix_measurements_site_id_timestamp"), table_name="measurements")
    op.drop_table("measurements")
    op.drop_index(op.f("ix_site_members_site_id"), table_name="site_members")
    op.drop_table("site_members")
    op.drop_index(op.f("ix_sessions_user_id"), table_name="sessions")
    op.drop_index(op.f("ix_sessions_expires_at"), table_name="sessions")
    op.drop_table("sessions")
    op.drop_index(op.f("ix_processing_results_uploaded_by"), table_name="processing_results")
    op.drop_index(op.f("ix_processing_results_site_id_timestamp"), table_name="processing_results")
    op.drop_index(
        "ix_processing_results_pending",
        table_name="processing_results",
        postgresql_where="status = 'processing'",
    )
    op.drop_table("processing_results")
    op.drop_table("users")
    op.drop_table("sites")
    op.drop_index(op.f("ix_login_attempts_email_attempted_at"), table_name="login_attempts")
    op.drop_index(op.f("ix_login_attempts_attempted_at"), table_name="login_attempts")
    op.drop_table("login_attempts")
