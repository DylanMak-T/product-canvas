"""Add series and per-output progress without altering single-image drafts."""

from alembic import op

revision = "002"
down_revision = "001"


def upgrade():
    op.execute("""CREATE TABLE series(owner TEXT, version INTEGER, payload TEXT NOT NULL,
                PRIMARY KEY(owner,version))""")
    op.execute(
        """CREATE TABLE variants(owner TEXT, id TEXT PRIMARY KEY, original TEXT, mode TEXT)"""
    )
    op.execute("""CREATE TABLE batches(id TEXT PRIMARY KEY, owner TEXT, created INTEGER,
                title TEXT, version INTEGER, token TEXT, UNIQUE(owner,token))""")
    op.execute("""CREATE TABLE outputs(owner TEXT, batch TEXT, seq INTEGER, sku TEXT,
                placement TEXT, width INTEGER, height INTEGER, status TEXT, issue TEXT DEFAULT '',
                PRIMARY KEY(batch,seq))""")
    op.execute("CREATE INDEX pending ON outputs(owner,status,batch,seq)")
