"""One local working document with recoverable revisions."""

from alembic import op

revision = "001"
down_revision = None


def upgrade():
    op.execute(
        "CREATE TABLE drafts(owner TEXT, version INTEGER, payload TEXT NOT NULL, PRIMARY KEY(owner,version))"
    )
    op.execute(
        "CREATE TABLE assets(id TEXT PRIMARY KEY, owner TEXT, kind TEXT, title TEXT, source TEXT, created INTEGER)"
    )
    op.execute("""CREATE TABLE jobs(id TEXT PRIMARY KEY, owner TEXT, prompt TEXT, price INTEGER,
               created INTEGER, status TEXT, result TEXT, provider TEXT, version INTEGER, message TEXT)""")
    op.execute("CREATE TABLE events(owner TEXT, at INTEGER, action TEXT, ref TEXT)")
