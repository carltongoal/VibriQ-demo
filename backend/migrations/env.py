"""Alembic environment. The database address comes from VIBRIQ_DATABASE_URL."""

from alembic import context

from app.config import DatabaseSettings
from app.database import Base, make_engine

engine = make_engine(DatabaseSettings().database_url)
with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()
engine.dispose()
