"""The app knows one database schema, the one models.py defines, and never changes a table that exists.

* A database with none of our tables (a new installation): start-up creates them all.
* Otherwise the database must have every table and column of the models.  When one is missing, nothing is created or
  altered and the backend does not start.  Extra tables and columns do not matter (the database is shared with another
  application, whose tables are never looked at).

Only names are compared, not types or constraints.

    python -m app.schema_check        # read-only; exit 1 and the missing names (run.sh: before replacing the app)
"""
import sys

from sqlalchemy import inspect
from sqlalchemy.engine import Engine

from .database import Base
from . import models  # noqa: F401  (registers the tables)


class SchemaMismatch(RuntimeError):
    pass


def check_schema(engine: Engine) -> bool:
    """Read-only.  False: none of our tables exists yet.  True: all is there.  Otherwise raises SchemaMismatch."""
    insp = inspect(engine)
    tables = Base.metadata.sorted_tables
    present = [t for t in tables if insp.has_table(t.name)]
    if not present:
        return False
    missing = [f"table {t.name}" for t in tables if t not in present]
    for t in present:
        have = {c["name"] for c in insp.get_columns(t.name)}
        missing += [f"column {t.name}.{c.name}" for c in t.columns if c.name not in have]
    if missing:
        raise SchemaMismatch(f"The database does not match this version of the app.  Missing: {', '.join(missing)}.")
    return True


def prepare_schema(engine: Engine) -> None:
    """At start-up: create the tables of a new installation, otherwise only check."""
    if not check_schema(engine):
        Base.metadata.create_all(bind=engine)


def main() -> None:
    from .database import engine
    try:
        exists = check_schema(engine)
    except SchemaMismatch as e:
        sys.exit(str(e))
    print("Database matches the app." if exists else "New database: the app creates its tables when it starts.")


if __name__ == "__main__":
    main()
