"""Database package.

Only the declarative base is exported here. Keeping engine/session imports out
of this package's import path lets schema-only tooling (Alembic, contract tests)
run without requiring runtime secrets in the environment.
"""

from app.db.base import Base

__all__ = ["Base"]
