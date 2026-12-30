"""app/schema_check.py: a new installation gets its tables, an incomplete one is refused and left as it is."""
import pytest
import sqlalchemy as sa

from app.database import Base
from app.schema_check import SchemaMismatch, check_schema, prepare_schema


def database(path, *changes):
    """A shared database with our full schema, then `changes`."""
    eng = sa.create_engine(f"sqlite:///{path}")
    Base.metadata.create_all(eng)
    with eng.begin() as c:
        for sql in ("CREATE TABLE other_app (id INTEGER PRIMARY KEY, title TEXT)", *changes):
            c.execute(sa.text(sql))
    return eng


def definitions(eng):
    with eng.connect() as c:
        return c.execute(sa.text("SELECT name, sql FROM sqlite_master ORDER BY name")).all()


OLD = ("DROP TABLE pianotuner_string_tunings",
       "ALTER TABLE pianotuner_sessions DROP COLUMN single_string_max",
       "ALTER TABLE pianotuner_sessions DROP COLUMN double_string_max")


def test_new_installation_beside_another_application(tmp_path):
    eng = sa.create_engine(f"sqlite:///{tmp_path}/new.db")
    with eng.begin() as c:
        c.execute(sa.text("CREATE TABLE other_app (id INTEGER PRIMARY KEY)"))
    assert check_schema(eng) is False and [n for n, _ in definitions(eng)] == ["other_app"]     # checking creates nothing
    prepare_schema(eng)
    assert check_schema(eng) is True
    assert set(Base.metadata.tables) <= set(sa.inspect(eng).get_table_names())


def test_current_database_passes_also_with_extra_columns(tmp_path):
    eng = database(tmp_path / "a.db", "ALTER TABLE pianotuner_sessions ADD COLUMN from_a_newer_version TEXT")
    before = definitions(eng)
    prepare_schema(eng)
    assert definitions(eng) == before


@pytest.mark.parametrize("change,names", [
    (OLD, ["table pianotuner_string_tunings", "column pianotuner_sessions.single_string_max",
           "column pianotuner_sessions.double_string_max"]),
    (OLD[:1], ["table pianotuner_string_tunings"]),
    (OLD[1:2], ["column pianotuner_sessions.single_string_max"]),
], ids=["before guided tuning", "one table", "one column"])
def test_incomplete_database_is_named_and_left_alone(tmp_path, change, names):
    eng = database(tmp_path / "a.db", *change)
    before = definitions(eng)
    with pytest.raises(SchemaMismatch) as e:
        prepare_schema(eng)
    assert str(e.value).endswith(f"Missing: {', '.join(names)}.")
    assert definitions(eng) == before


def test_app_does_not_start_on_an_incomplete_database(tmp_path, monkeypatch):
    import app.main as main_mod
    from fastapi.testclient import TestClient
    eng = database(tmp_path / "old.db", *OLD)
    monkeypatch.setattr(main_mod, "engine", eng)
    with pytest.raises(SchemaMismatch, match="single_string_max"):
        with TestClient(main_mod.app):
            pass
