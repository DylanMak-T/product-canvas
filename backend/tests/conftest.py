"""Keep service state and files out of the real Mac workspace, even during collection."""

import os
from tempfile import TemporaryDirectory

import pytest
from sqlalchemy import create_engine
from sqlalchemy.engine import URL

_collection_home = TemporaryDirectory()
os.environ.update(CANVAS_HOME=_collection_home.name, CANVAS_OFFLINE="1")


@pytest.fixture(autouse=True)
def isolated_studio(tmp_path, monkeypatch):
    from app import batches, images, main, series, settings, store, setup

    monkeypatch.setenv("CANVAS_HOME", str(tmp_path))
    for module in (settings, store, images, series, batches, main, setup):
        monkeypatch.setattr(module, "HOME", tmp_path)
    database = create_engine(
        URL.create("sqlite", database=str(tmp_path / "studio.sqlite")),
        connect_args={"timeout": 10},
    )
    monkeypatch.setattr(store, "db", database)
    try:
        store.initialize()
        yield
    finally:
        database.dispose()
