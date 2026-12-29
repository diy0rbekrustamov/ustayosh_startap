"""Baza ulanishi va sxemasi: lokalda SQLite, Cloudflare Workers'da D1."""
import sqlite3
from contextlib import contextmanager

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tg_id INTEGER UNIQUE,
    login TEXT UNIQUE,
    username TEXT,
    email TEXT,
    password_hash TEXT,
    role TEXT NOT NULL DEFAULT 'USER',
    image TEXT,
    full_name TEXT NOT NULL,
    region TEXT NOT NULL DEFAULT 'Toshkent',
    bio TEXT NOT NULL DEFAULT '',
    skills TEXT NOT NULL DEFAULT '',
    balance INTEGER NOT NULL DEFAULT 0,
    pro_until TEXT,
    rating_sum INTEGER NOT NULL DEFAULT 0,
    rating_count INTEGER NOT NULL DEFAULT 0,
    completed_count INTEGER NOT NULL DEFAULT 0,
    ref_code TEXT UNIQUE,
    referred_by INTEGER,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES users(id),
    worker_id INTEGER REFERENCES users(id),
    kind TEXT NOT NULL CHECK (kind IN ('paid', 'swap')),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    region TEXT NOT NULL,
    budget INTEGER NOT NULL DEFAULT 0,
    swap_offer TEXT NOT NULL DEFAULT '',
    skill_offered TEXT NOT NULL DEFAULT '[]',
    skill_wanted TEXT NOT NULL DEFAULT '[]',
    escrow INTEGER NOT NULL DEFAULT 0,
    fee INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'open',
    view_count INTEGER NOT NULL DEFAULT 0,
    hidden_by_admin INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS responses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL REFERENCES tasks(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    message TEXT NOT NULL,
    proposed_price INTEGER,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    UNIQUE (task_id, user_id)
);

CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL REFERENCES tasks(id),
    client_id INTEGER NOT NULL REFERENCES users(id),
    performer_id INTEGER NOT NULL REFERENCES users(id),
    application_id INTEGER REFERENCES responses(id),
    amount INTEGER NOT NULL DEFAULT 0,
    commission INTEGER NOT NULL DEFAULT 0,
    payout INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'funded',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    completed_at TEXT
);

CREATE TABLE IF NOT EXISTS order_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id),
    event_type TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    actor_id INTEGER,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL REFERENCES tasks(id),
    order_id INTEGER,
    reviewer_id INTEGER NOT NULL REFERENCES users(id),
    worker_id INTEGER NOT NULL REFERENCES users(id),
    stars INTEGER NOT NULL,
    comment TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    amount INTEGER NOT NULL,
    kind TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    task_id INTEGER,
    order_id INTEGER,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id INTEGER NOT NULL REFERENCES users(id),
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    target_label TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status, created_at);
CREATE INDEX IF NOT EXISTS idx_responses_task ON responses(task_id);
CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_client ON orders(client_id);
CREATE INDEX IF NOT EXISTS idx_orders_performer ON orders(performer_id);
CREATE INDEX IF NOT EXISTS idx_order_events_order ON order_events(order_id);
"""

# Eski bazalarga qo'shiladigan ustunlar: (jadval, ustun, ta'rif)
MIGRATIONS = [
    ("users", "email", "TEXT"),
    ("users", "password_hash", "TEXT"),
    ("users", "role", "TEXT NOT NULL DEFAULT 'USER'"),
    ("users", "image", "TEXT"),
    ("tasks", "skill_offered", "TEXT NOT NULL DEFAULT '[]'"),
    ("tasks", "skill_wanted", "TEXT NOT NULL DEFAULT '[]'"),
    ("tasks", "view_count", "INTEGER NOT NULL DEFAULT 0"),
    ("tasks", "hidden_by_admin", "INTEGER NOT NULL DEFAULT 0"),
    ("responses", "proposed_price", "INTEGER"),
    ("reviews", "order_id", "INTEGER"),
    ("transactions", "order_id", "INTEGER"),
]


def connect() -> sqlite3.Connection:
    conn = sqlite3.connect(config.DB_PATH, timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


# ------------------------------------------------------------ Cloudflare D1

def _worker_env():
    """Worker ichida bo'lsak workers environ qaytaradi; lokalda None."""
    try:
        from flask import has_request_context, request
    except Exception:
        return None
    if has_request_context():
        return request.environ.get("workers.env")
    return None


def _py(value):
    """JS obyektini oddiy Python obyektiga aylantiradi."""
    return value.to_py() if hasattr(value, "to_py") else value


class _D1Cursor:
    def __init__(self, rows=None, lastrowid=None):
        self._rows = rows or []
        self.lastrowid = lastrowid

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return self._rows


class D1Conn:
    """sqlite3.Connection ga o'xshash D1 o'ramasi (service.py kodi o'zgarmaydi)."""

    def __init__(self, d1):
        self._db = d1

    def execute(self, sql, params=()):
        from pyodide.ffi import run_sync

        stmt = self._db.prepare(sql)
        if params:
            stmt = stmt.bind(*params)
        head = sql.lstrip().split(None, 1)[0].upper()
        if head in ("SELECT", "WITH", "PRAGMA"):
            res = run_sync(stmt.all())
            rows = [_py(r) for r in res.results]
            return _D1Cursor(rows=rows)
        res = run_sync(stmt.run())
        meta = _py(res.meta)
        return _D1Cursor(lastrowid=meta.get("last_row_id"))

    def executescript(self, script):
        from pyodide.ffi import run_sync

        run_sync(self._db.exec(script))

    def commit(self):
        pass

    def rollback(self):
        pass


@contextmanager
def db():
    env = _worker_env()
    if env is not None:
        yield D1Conn(env.DB)
        return
    conn = connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def migrate(conn) -> None:
    """Eski jadvallarga yangi ustunlarni qo'shadi (mavjud bo'lsa o'tkazadi)."""
    for table, column, ddl in MIGRATIONS:
        cols = {r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()}
        if column not in cols:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")


def init_db() -> None:
    with db() as conn:
        conn.executescript(SCHEMA)
        migrate(conn)
