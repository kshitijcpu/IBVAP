"""Database engine, session factory and helpers."""
from __future__ import annotations

from pathlib import Path

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import settings

db_url = settings.database_url
_connect_args = {}
if db_url.startswith("sqlite"):
    _connect_args = {"check_same_thread": False}

engine = create_engine(db_url, connect_args=_connect_args, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    from app.models import db  # noqa: F401  (register models)

    Base.metadata.create_all(bind=engine)
    _ensure_columns()


def _ensure_columns() -> None:
    """Lightweight additive migrations for SQLite (safe, no-op when present)."""
    from app.models import db as _db  # noqa: F401

    if not db_url.startswith("sqlite"):
        return
    with engine.connect() as conn:
        for table, column, ddl in [
            ("users", "email", "ALTER TABLE users ADD COLUMN email VARCHAR"),
            ("cameras", "sample_source", "ALTER TABLE cameras ADD COLUMN sample_source VARCHAR"),
        ]:
            try:
                cols = conn.execute(text(f"PRAGMA table_info({table})")).fetchall()
                existing = {row[1] for row in cols}
                if column not in existing:
                    conn.execute(text(ddl))
                    conn.commit()
            except Exception:
                pass


def db_ping() -> bool:
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False
