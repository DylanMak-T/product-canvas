from contextlib import contextmanager
from time import time
from uuid import uuid4
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL
from .settings import BASE, HOME, USER

db = create_engine(
    URL.create("sqlite", database=str(HOME / "studio.sqlite")),
    connect_args={"timeout": 10},
)


def uid():
    return uuid4().hex


@contextmanager
def transaction():
    with db.begin() as con:
        con.exec_driver_sql("BEGIN IMMEDIATE")
        yield con


def query(con, sql, **args):
    return con.execute(text(sql), {"owner": USER, **args})


def rows(con, sql, **args):
    return [dict(r) for r in query(con, sql, **args).mappings()]


def initialize():
    # Take a consistent local snapshot even when an older tab is open.
    import sqlite3

    live = HOME / "studio.sqlite"
    copy = HOME / "before-series.sqlite"
    if live.exists() and not copy.exists():
        tmp = HOME / ("backup-" + uid() + ".tmp")
        from contextlib import closing

        with (
            closing(sqlite3.connect(live)) as current,
            closing(sqlite3.connect(tmp)) as backup,
        ):
            current.backup(backup)
        tmp.replace(copy)
    cfg = Config()
    cfg.set_main_option("script_location", str(BASE / "alembic"))
    with db.begin() as con:
        cfg.attributes["connection"] = con
        command.upgrade(cfg, "head")
    with transaction() as c:
        for key, title in zip(
            ["berry", "citrus", "lime", "scene0", "scene1", "scene2", "scene3"],
            [
                "蓝莓气泡水",
                "橙子气泡水",
                "青柠气泡水",
                "晴空蓝",
                "奶油杏",
                "薄荷绿",
                "暮色紫",
            ],
        ):
            query(
                c,
                "INSERT OR IGNORE INTO assets VALUES (:id,:owner,:kind,:title,'preset',0)",
                id=key,
                title=title,
                kind="product"
                if key in {"berry", "citrus", "lime"}
                else "background",
            )


def asset(c, key, kind=None):
    found = rows(c, "SELECT * FROM assets WHERE id=:id AND owner=:owner", id=key)
    if not found or (kind and found[0]["kind"] != kind):
        raise Problem(404, "素材不存在或类型不符")
    return found[0]


def location(a):
    return (BASE / "presets" if a["source"] == "preset" else HOME) / (a["id"] + ".png")


def audit(c, action, ref):
    query(
        c,
        "INSERT INTO events VALUES (:owner,:at,:action,:ref)",
        at=int(time()),
        action=action,
        ref=ref,
    )


class Problem(Exception):
    def __init__(self, status, message, code=None):
        self.status, self.message, self.code = (
            status,
            message,
            code or f"studio_{status}",
        )
        super().__init__(message)
