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
CREATE TABLE IF NOT EXISTS admin_audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id INTEGER NOT NULL REFERENCES users(id),
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    target_label TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
ALTER TABLE users ADD COLUMN email TEXT;
ALTER TABLE users ADD COLUMN password_hash TEXT;
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'USER';
ALTER TABLE users ADD COLUMN image TEXT;
ALTER TABLE tasks ADD COLUMN skill_offered TEXT NOT NULL DEFAULT '[]';
ALTER TABLE tasks ADD COLUMN skill_wanted TEXT NOT NULL DEFAULT '[]';
ALTER TABLE tasks ADD COLUMN view_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN hidden_by_admin INTEGER NOT NULL DEFAULT 0;
ALTER TABLE responses ADD COLUMN proposed_price INTEGER;
ALTER TABLE reviews ADD COLUMN order_id INTEGER;
ALTER TABLE transactions ADD COLUMN order_id INTEGER;
CREATE INDEX IF NOT EXISTS idx_orders_client ON orders(client_id);
CREATE INDEX IF NOT EXISTS idx_orders_performer ON orders(performer_id);
CREATE INDEX IF NOT EXISTS idx_order_events_order ON order_events(order_id);
