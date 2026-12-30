import os
from pathlib import Path
from sqlalchemy import create_engine, event
from sqlalchemy.engine import URL
from sqlalchemy.orm import declarative_base, sessionmaker


def _url():
    """An explicit DATABASE_URL (tests, scripts), otherwise the app's own PostgreSQL (compose.yaml), whose password
    is in a file.  Nothing is read from a .env and there is no default: better no start than the wrong database."""
    if url := os.getenv("DATABASE_URL"):
        return url
    if not (password_file := os.getenv("DB_PASSWORD_FILE")):
        raise RuntimeError("No database: set DATABASE_URL, or DB_PASSWORD_FILE (compose.yaml does).")
    return URL.create("postgresql+psycopg2", username="pianotuner", password=Path(password_file).read_text().strip(),
                      host=os.getenv("DB_HOST", "db"), database="pianotuner")


DATABASE_URL = _url()

if str(DATABASE_URL).startswith("sqlite"):
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})

    @event.listens_for(engine, "connect")
    def _enable_sqlite_foreign_keys(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()
else:
    # more than the 40 threads that answer requests and the jobs together: a thread never waits for a connection
    # hide_parameters: a failed statement in the log must not show what was in it (password hashes)
    engine = create_engine(DATABASE_URL, pool_pre_ping=True, pool_size=10, max_overflow=40, hide_parameters=True)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    """Use as Depends(get_db, scope="function"): the connection goes back before the background job of the request starts.  With
    the default scope every note waiting to be measured held one, and the pool ran out (error 500)."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
