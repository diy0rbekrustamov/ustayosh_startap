"""Lokal SQLite bazadan Cloudflare D1 uchun SQL fayllar yasaydi.

Ishlatish: python tools/export_d1.py
Natija: db/schema.sql (jadvallar) va db/seed.sql (mavjud ma'lumotlar).
Keyin: npx wrangler d1 execute ustayosh-db --remote --file=db/schema.sql
       npx wrangler d1 execute ustayosh-db --remote --file=db/seed.sql
"""
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from ustayosh import config  # noqa: E402
from ustayosh.db import SCHEMA  # noqa: E402

OUT = ROOT / "db"


def main() -> None:
    OUT.mkdir(exist_ok=True)
    (OUT / "schema.sql").write_text(SCHEMA.strip() + "\n", encoding="utf-8")

    conn = sqlite3.connect(config.DB_PATH)
    lines = []
    users: set[int] = set()
    tasks: set[int] = set()

    def valid(table: str, r: dict) -> bool:
        """D1 foreign key tekshiradi: egasi yo'q eski qatorlarni o'tkazib yuboramiz."""
        if table == "users":
            return r["referred_by"] is None or r["referred_by"] in users
        if table == "tasks":
            return r["owner_id"] in users and (r["worker_id"] is None or r["worker_id"] in users)
        if table == "responses":
            return r["task_id"] in tasks and r["user_id"] in users
        if table == "reviews":
            return r["task_id"] in tasks and r["reviewer_id"] in users and r["worker_id"] in users
        if table == "transactions":
            return r["user_id"] in users and (r["task_id"] is None or r["task_id"] in tasks)
        return True

    # Bog'liqlik tartibida: avval users, keyin ularga havola qiluvchi jadvallar.
    for table in ("users", "tasks", "responses", "reviews", "transactions"):
        cur = conn.execute(f'SELECT * FROM "{table}" ORDER BY id')
        cols = [c[0] for c in cur.description]
        for raw in cur.fetchall():
            r = dict(zip(cols, raw))
            if not valid(table, r):
                print(f"O'tkazib yuborildi: {table} id={r['id']} (bog'liq yozuvi yo'q)")
                continue
            if table == "users":
                users.add(r["id"])
            elif table == "tasks":
                tasks.add(r["id"])
            vals = []
            for v in raw:
                if v is None:
                    vals.append("NULL")
                elif isinstance(v, (int, float)):
                    vals.append(str(v))
                else:
                    vals.append("'" + str(v).replace("'", "''") + "'")
            lines.append(f'INSERT INTO "{table}" ({", ".join(cols)}) VALUES ({", ".join(vals)});')
    conn.close()
    (OUT / "seed.sql").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"db/schema.sql va db/seed.sql tayyor ({len(lines)} qator ma'lumot).")


if __name__ == "__main__":
    main()
