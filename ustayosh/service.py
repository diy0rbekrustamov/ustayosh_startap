"""UstaYosh biznes logikasi: foydalanuvchilar, e'lonlar, escrow, reyting."""
import secrets
from datetime import datetime, timedelta, timezone

import requests

from . import config

REGIONS = [
    "Toshkent", "Buxoro", "Samarqand", "Farg'ona", "Andijon", "Namangan",
    "Qashqadaryo", "Surxondaryo", "Xorazm", "Navoiy", "Jizzax", "Sirdaryo",
    "Qoraqalpog'iston",
]
CATEGORIES = [
    "Dizayn", "SMM", "Tarjima", "Repetitorlik", "Video montaj", "Matn yozish",
    "Dasturlash", "Kuryerlik", "Foto va video", "Boshqa",
]


class ServiceError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.message = message
        self.status = status


# ---------------------------------------------------------------- yordamchilar

def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _to_int(value, label: str) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        raise ServiceError(f"{label} butun son bo'lishi kerak.")


def _clean(value, label: str, lo: int, hi: int, default: str | None = None) -> str:
    text = str(default if value is None else value).strip()
    if not (lo <= len(text) <= hi):
        raise ServiceError(f"{label} {lo}–{hi} belgi orasida bo'lishi kerak.")
    return text


def _new_ref_code(conn) -> str:
    while True:
        code = secrets.token_hex(3).upper()
        if not conn.execute("SELECT 1 FROM users WHERE ref_code = ?", (code,)).fetchone():
            return code


def _money(amount: int) -> str:
    return f"{amount:,}".replace(",", " ") + " so'm"


def notify_tg(chat_id, text: str) -> None:
    """Telegram foydalanuvchiga xabar yuboradi (bot tokeni bo'lmasa jim o'tadi)."""
    if not chat_id or not config.BOT_TOKEN:
        return
    try:
        requests.post(
            f"https://api.telegram.org/bot{config.BOT_TOKEN}/sendMessage",
            json={"chat_id": chat_id, "text": text, "disable_web_page_preview": True},
            timeout=4,
        )
    except Exception:
        pass


def _notify_user(conn, user_id: int, text: str) -> None:
    row = conn.execute("SELECT tg_id FROM users WHERE id = ?", (user_id,)).fetchone()
    if row and row["tg_id"]:
        notify_tg(row["tg_id"], text)


def _tx(conn, user_id: int, amount: int, kind: str, note: str, task_id=None) -> None:
    conn.execute(
        "INSERT INTO transactions (user_id, amount, kind, note, task_id, created_at) VALUES (?,?,?,?,?,?)",
        (user_id, amount, kind, note, task_id, now()),
    )


# ------------------------------------------------------------ foydalanuvchilar

def _user(conn, user_id: int):
    row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if not row:
        raise ServiceError("Foydalanuvchi topilmadi.", 404)
    return row


def pro_active(row) -> bool:
    return bool(row["pro_until"] and row["pro_until"] > now())


def _avg(sum_: int, count: int) -> float:
    return round(sum_ / count, 2) if count else 0


def user_dict(row) -> dict:
    return {
        "id": row["id"],
        "username": row["username"],
        "full_name": row["full_name"],
        "region": row["region"],
        "bio": row["bio"],
        "skills": row["skills"],
        "balance": row["balance"],
        "pro": pro_active(row),
        "pro_until": row["pro_until"],
        "rating": _avg(row["rating_sum"], row["rating_count"]),
        "rating_count": row["rating_count"],
        "completed_count": row["completed_count"],
        "ref_code": row["ref_code"],
        "created_at": row["created_at"],
    }


def _public_user(row) -> dict:
    return {
        "id": row["id"],
        "full_name": row["full_name"],
        "username": row["username"],
        "rating": _avg(row["rating_sum"], row["rating_count"]),
        "rating_count": row["rating_count"],
        "completed_count": row["completed_count"],
    }


def _insert_user(conn, *, tg_id=None, login=None, username=None, full_name: str,
                 region: str, ref_code: str | None = None) -> int:
    referred_by = None
    if ref_code:
        ref_row = conn.execute(
            "SELECT id FROM users WHERE ref_code = ?", (ref_code.strip().upper(),)
        ).fetchone()
        if ref_row:
            referred_by = ref_row["id"]
    cur = conn.execute(
        """INSERT INTO users (tg_id, login, username, full_name, region, balance, ref_code, referred_by, created_at)
           VALUES (?,?,?,?,?,?,?,?,?)""",
        (tg_id, login, username, full_name, region, config.SIGNUP_BONUS,
         _new_ref_code(conn), referred_by, now()),
    )
    uid = cur.lastrowid
    _tx(conn, uid, config.SIGNUP_BONUS, "signup_bonus", "Boshlang'ich demo balans")
    if referred_by:
        conn.execute("UPDATE users SET balance = balance + ? WHERE id = ?",
                     (config.REF_BONUS, referred_by))
        _tx(conn, referred_by, config.REF_BONUS, "referral",
            f"Do'st taklifi: {full_name}")
    return uid


def get_or_create_tg(conn, tg_user: dict, ref: str | None = None):
    tg_id = tg_user["id"]
    full_name = " ".join(
        p for p in [tg_user.get("first_name", ""), tg_user.get("last_name", "")] if p
    ).strip() or tg_user.get("username") or "Foydalanuvchi"
    username = tg_user.get("username")
    row = conn.execute("SELECT * FROM users WHERE tg_id = ?", (tg_id,)).fetchone()
    if row:
        if row["full_name"] != full_name or row["username"] != username:
            conn.execute("UPDATE users SET full_name = ?, username = ? WHERE id = ?",
                         (full_name[:60], username, row["id"]))
            row = _user(conn, row["id"])
        return row
    uid = _insert_user(conn, tg_id=tg_id, username=username, full_name=full_name[:60],
                       region="Toshkent", ref_code=ref)
    return _user(conn, uid)


def demo_login(conn, name: str):
    """Veb-demo kirish: ism bo'yicha hisob yaratadi yoki topadi."""
    name = _clean(name, "Ism", 2, 60)
    login = name.lower()
    row = conn.execute("SELECT * FROM users WHERE login = ?", (login,)).fetchone()
    if row:
        return row
    uid = _insert_user(conn, login=login, full_name=name, region="Toshkent")
    return _user(conn, uid)


def update_me(conn, uid: int, data: dict):
    row = _user(conn, uid)
    full_name = _clean(data.get("full_name", row["full_name"]), "Ism", 2, 60)
    region = str(data.get("region", row["region"])).strip()
    if region not in REGIONS:
        raise ServiceError("Hudud ro'yxatdan bo'lishi kerak.")
    bio = str(data.get("bio", row["bio"]) or "").strip()
    skills = str(data.get("skills", row["skills"]) or "").strip()
    if len(bio) > 300:
        raise ServiceError("Bio 300 belgidan oshmasin.")
    if len(skills) > 200:
        raise ServiceError("Ko'nikmalar 200 belgidan oshmasin.")
    conn.execute(
        "UPDATE users SET full_name = ?, region = ?, bio = ?, skills = ? WHERE id = ?",
        (full_name, region, bio, skills, uid),
    )
    return _user(conn, uid)


def profile(conn, user_id: int) -> dict:
    row = _user(conn, user_id)
    reviews = [dict(r) for r in conn.execute(
        """SELECT r.id, r.stars, r.comment, r.created_at, u.full_name AS reviewer_name
           FROM reviews r JOIN users u ON u.id = r.reviewer_id
           WHERE r.worker_id = ? ORDER BY r.id DESC LIMIT 20""", (user_id,)).fetchall()]
    portfolio = [dict(r) for r in conn.execute(
        """SELECT t.id, t.title, t.category, t.kind, t.budget, t.updated_at AS completed_at,
                  (SELECT rv.stars FROM reviews rv WHERE rv.task_id = t.id ORDER BY rv.id DESC LIMIT 1) AS stars
           FROM tasks t WHERE t.worker_id = ? AND t.status = 'completed'
           ORDER BY t.updated_at DESC LIMIT 20""", (user_id,)).fetchall()]
    return {"user": user_dict(row), "reviews": reviews, "portfolio": portfolio}


# --------------------------------------------------------------------- hamyon

def wallet(conn, uid: int) -> dict:
    row = _user(conn, uid)
    txs = [dict(r) for r in conn.execute(
        "SELECT id, amount, kind, note, task_id, created_at FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 50",
        (uid,)).fetchall()]
    return {"balance": row["balance"], "pro": pro_active(row),
            "pro_until": row["pro_until"], "transactions": txs}


def topup(conn, uid: int, amount):
    """Demo to'ldirish. Haqiqiy Click/Payme ulanishi uchun joy shu yerda."""
    amount = _to_int(amount, "Summa")
    if not (1_000 <= amount <= 50_000_000):
        raise ServiceError("To'lov 1 000 dan 50 000 000 so'mgacha bo'lsin.")
    _user(conn, uid)
    conn.execute("UPDATE users SET balance = balance + ? WHERE id = ?", (amount, uid))
    _tx(conn, uid, amount, "topup", "Hamyonni to'ldirish (demo)")
    return wallet(conn, uid)


def buy_pro(conn, uid: int) -> dict:
    row = _user(conn, uid)
    if row["balance"] < config.PRO_PRICE:
        raise ServiceError("Hamyonda mablag' yetarli emas. Avval balansni to'ldiring.")
    base = datetime.now(timezone.utc)
    if row["pro_until"]:
        try:
            current = datetime.fromisoformat(row["pro_until"])
            if current > base:
                base = current
        except ValueError:
            pass
    until = (base + timedelta(days=config.PRO_DAYS)).isoformat(timespec="seconds")
    conn.execute("UPDATE users SET balance = balance - ?, pro_until = ? WHERE id = ?",
                 (config.PRO_PRICE, until, uid))
    _tx(conn, uid, -config.PRO_PRICE, "pro", f"PRO profil ({config.PRO_DAYS} kun)")
    return user_dict(_user(conn, uid))


# ------------------------------------------------------------------ e'lonlar

TASK_VIEW_SQL = """
SELECT t.*, u.full_name AS owner_name, u.username AS owner_username,
       u.rating_sum AS owner_rating_sum, u.rating_count AS owner_rating_count,
       (CASE WHEN u.pro_until > ? THEN 1 ELSE 0 END) AS boosted,
       (SELECT COUNT(*) FROM responses r WHERE r.task_id = t.id) AS response_count,
       w.full_name AS worker_name
FROM tasks t
JOIN users u ON u.id = t.owner_id
LEFT JOIN users w ON w.id = t.worker_id
"""


def task_view(row) -> dict:
    return {
        "id": row["id"],
        "kind": row["kind"],
        "title": row["title"],
        "description": row["description"],
        "category": row["category"],
        "region": row["region"],
        "budget": row["budget"],
        "swap_offer": row["swap_offer"],
        "status": row["status"],
        "worker_id": row["worker_id"],
        "worker_name": row["worker_name"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "boosted": bool(row["boosted"]),
        "response_count": row["response_count"],
        "owner": {
            "id": row["owner_id"],
            "full_name": row["owner_name"],
            "username": row["owner_username"],
            "rating": _avg(row["owner_rating_sum"], row["owner_rating_count"]),
            "rating_count": row["owner_rating_count"],
            "pro": bool(row["boosted"]),
        },
    }


def _task(conn, task_id: int):
    row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    if not row:
        raise ServiceError("E'lon topilmadi.", 404)
    return row


def create_task(conn, uid: int, data: dict) -> dict:
    owner = _user(conn, uid)
    kind = data.get("kind")
    if kind not in ("paid", "swap"):
        raise ServiceError("E'lon turi 'paid' yoki 'swap' bo'lsin.")
    title = _clean(data.get("title"), "Sarlavha", 5, 100)
    description = _clean(data.get("description"), "Tavsif", 10, 2000)
    category = str(data.get("category", "")).strip()
    if category not in CATEGORIES:
        raise ServiceError("Yo'nalish ro'yxatdan bo'lishi kerak.")
    region = str(data.get("region", "")).strip()
    if region not in REGIONS:
        raise ServiceError("Hudud ro'yxatdan bo'lishi kerak.")
    budget = 0
    escrow = 0
    swap_offer = ""
    if kind == "paid":
        budget = _to_int(data.get("budget"), "Byudjet")
        if not (config.MIN_BUDGET <= budget <= config.MAX_BUDGET):
            raise ServiceError(
                f"Byudjet {_money(config.MIN_BUDGET)} dan {_money(config.MAX_BUDGET)} gacha bo'lsin.")
        if owner["balance"] < budget:
            raise ServiceError(
                f"Hamyonda mablag' yetarli emas. Kerak: {_money(budget)}, mavjud: {_money(owner['balance'])}. "
                "Balansni to'ldiring.")
        conn.execute("UPDATE users SET balance = balance - ? WHERE id = ?", (budget, uid))
        escrow = budget
    else:
        swap_offer = _clean(data.get("swap_offer"), "Almashuv taklifi", 5, 500)
    ts = now()
    cur = conn.execute(
        """INSERT INTO tasks (owner_id, kind, title, description, category, region, budget,
                              swap_offer, escrow, status, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,'open',?,?)""",
        (uid, kind, title, description, category, region, budget, swap_offer, escrow, ts, ts),
    )
    task_id = cur.lastrowid
    if escrow:
        _tx(conn, uid, -escrow, "escrow_hold",
            f"Escrow band qilindi: «{title}»", task_id)
    return task_detail(conn, uid, task_id)


def list_tasks(conn, *, kind=None, region=None, category=None, q=None, limit: int = 100) -> list:
    sql = TASK_VIEW_SQL + " WHERE t.status = 'open'"
    params: list = [now()]
    if kind in ("paid", "swap"):
        sql += " AND t.kind = ?"
        params.append(kind)
    if region:
        sql += " AND t.region = ?"
        params.append(region)
    if category:
        sql += " AND t.category = ?"
        params.append(category)
    if q:
        sql += " AND (t.title LIKE ? OR t.description LIKE ? OR t.swap_offer LIKE ?)"
        like = f"%{q}%"
        params += [like, like, like]
    sql += " ORDER BY boosted DESC, t.created_at DESC, t.id DESC LIMIT ?"
    params.append(limit)
    return [task_view(r) for r in conn.execute(sql, params).fetchall()]


def _response_view(row) -> dict:
    return {
        "id": row["id"],
        "task_id": row["task_id"],
        "user_id": row["user_id"],
        "message": row["message"],
        "status": row["status"],
        "created_at": row["created_at"],
        "worker": {
            "id": row["user_id"],
            "full_name": row["full_name"],
            "rating": _avg(row["rating_sum"], row["rating_count"]),
            "rating_count": row["rating_count"],
            "completed_count": row["completed_count"],
        },
    }


def task_detail(conn, uid: int, task_id: int) -> dict:
    row = conn.execute(TASK_VIEW_SQL + " WHERE t.id = ?", (now(), task_id)).fetchone()
    if not row:
        raise ServiceError("E'lon topilmadi.", 404)
    view = task_view(row)
    is_owner = row["owner_id"] == uid
    is_worker = row["worker_id"] == uid
    worker = None
    if row["worker_id"]:
        worker = _public_user(_user(conn, row["worker_id"]))
    responses = [dict(r) for r in conn.execute(
        """SELECT r.*, u.full_name, u.rating_sum, u.rating_count, u.completed_count
           FROM responses r JOIN users u ON u.id = r.user_id
           WHERE r.task_id = ? ORDER BY (r.status = 'accepted') DESC, r.id ASC""",
        (task_id,)).fetchall()]
    views = [_response_view(r) for r in responses]
    if not is_owner:
        views = [r for r in views if r["user_id"] == uid]
    review = None
    if row["status"] == "completed":
        rv = conn.execute("SELECT stars, comment FROM reviews WHERE task_id = ? ORDER BY id DESC LIMIT 1",
                          (task_id,)).fetchone()
        review = dict(rv) if rv else None
    view.update({
        "worker": worker,
        "responses": views,
        "review": review,
        "viewer": {"is_owner": is_owner, "is_worker": is_worker},
        "can": {
            "respond": row["status"] == "open" and not is_owner,
            "assign": is_owner and row["status"] == "open",
            "submit": row["status"] == "assigned" and is_worker,
            "complete": is_owner and row["status"] == "submitted",
            "cancel": is_owner and row["status"] in ("open", "assigned"),
        },
    })
    return view


def respond(conn, uid: int, task_id: int, message) -> dict:
    task = _task(conn, task_id)
    user = _user(conn, uid)
    if task["status"] != "open":
        raise ServiceError("Bu e'lon allaqachon band yoki yakunlangan.")
    if task["owner_id"] == uid:
        raise ServiceError("O'z e'loningizga taklif yubora olmaysiz.")
    text = _clean(message, "Xabar", 3, 1000)
    if conn.execute("SELECT 1 FROM responses WHERE task_id = ? AND user_id = ?",
                    (task_id, uid)).fetchone():
        raise ServiceError("Siz bu e'lenga allaqachon taklif yuborgansiz.")
    conn.execute(
        "INSERT INTO responses (task_id, user_id, message, created_at) VALUES (?,?,?,?)",
        (task_id, uid, text, now()),
    )
    _notify_user(conn, task["owner_id"],
                 f"📩 «{task['title']}» e'loningizga {user['full_name']} taklif yubordi:\n\n{text}\n\n"
                 "Mini App'da ko'rib tasdiqlang.")
    return task_detail(conn, uid, task_id)


def assign(conn, uid: int, task_id: int, response_id) -> dict:
    task = _task(conn, task_id)
    if task["owner_id"] != uid:
        raise ServiceError("Faqat e'lon egasi ijrochini tanlay oladi.", 403)
    if task["status"] != "open":
        raise ServiceError("E'lon allaqachon band yoki yakunlangan.")
    response_id = _to_int(response_id, "Taklif raqami")
    resp = conn.execute("SELECT * FROM responses WHERE id = ? AND task_id = ?",
                        (response_id, task_id)).fetchone()
    if not resp:
        raise ServiceError("Taklif topilmadi.", 404)
    if resp["status"] != "pending":
        raise ServiceError("Bu taklif allaqachon ko'rib chiqilgan.")
    conn.execute(
        "UPDATE responses SET status = CASE WHEN id = ? THEN 'accepted' ELSE 'rejected' END WHERE task_id = ?",
        (response_id, task_id),
    )
    conn.execute("UPDATE tasks SET status = 'assigned', worker_id = ?, updated_at = ? WHERE id = ?",
                 (resp["user_id"], now(), task_id))
    price = _money(task["budget"]) if task["kind"] == "paid" else "Almashuv"
    _notify_user(conn, resp["user_id"],
                 f"✅ Siz «{task['title']}» ishiga tanlandingiz!\nShartnoma: {price}\n"
                 f"Hudud: {task['region']}\n\nIshni tugatgach Mini App'da «Ishni topshirish» tugmasini bosing.")
    return task_detail(conn, uid, task_id)


def submit(conn, uid: int, task_id: int) -> dict:
    task = _task(conn, task_id)
    if task["status"] != "assigned":
        raise ServiceError("Faqat biriktirilgan ishni topshirish mumkin.")
    if task["worker_id"] != uid:
        raise ServiceError("Bu ish sizga biriktirilmagan.", 403)
    conn.execute("UPDATE tasks SET status = 'submitted', updated_at = ? WHERE id = ?",
                 (now(), task_id))
    _notify_user(conn, task["owner_id"],
                 f"📤 «{task['title']}» ishi topshirildi.\nTekshirib, Mini App'da tasdiqlang va baho qo'ying.")
    return task_detail(conn, uid, task_id)


def complete(conn, uid: int, task_id: int, stars, comment="") -> dict:
    task = _task(conn, task_id)
    if task["owner_id"] != uid:
        raise ServiceError("Faqat e'lon egasi ishni tasdiqlay oladi.", 403)
    if task["status"] != "submitted":
        raise ServiceError("Ish hali topshirilmagan.")
    stars = _to_int(stars, "Baho")
    if not (1 <= stars <= 5):
        raise ServiceError("Baho 1 dan 5 gacha bo'lsin.")
    comment = str(comment or "").strip()[:500]
    budget = task["budget"]
    fee = round(budget * config.COMMISSION_RATE) if task["kind"] == "paid" else 0
    payout = budget - fee
    worker_id = task["worker_id"]
    ts = now()
    conn.execute(
        """UPDATE tasks SET status = 'completed', fee = ?, escrow = 0, updated_at = ? WHERE id = ?""",
        (fee, ts, task_id),
    )
    if payout > 0:
        conn.execute("UPDATE users SET balance = balance + ? WHERE id = ?", (payout, worker_id))
        _tx(conn, worker_id, payout, "payout",
            f"Ish haqi: «{task['title']}» (komissiya {_money(fee)})", task_id)
    conn.execute(
        """UPDATE users SET completed_count = completed_count + 1,
               rating_sum = rating_sum + ?, rating_count = rating_count + 1 WHERE id = ?""",
        (stars, worker_id),
    )
    conn.execute(
        "INSERT INTO reviews (task_id, reviewer_id, worker_id, stars, comment, created_at) VALUES (?,?,?,?,?,?)",
        (task_id, uid, worker_id, stars, comment, ts),
    )
    pay_text = f"\n💰 Hisobingizga {_money(payout)} o'tkazildi." if payout > 0 else ""
    star_text = "⭐" * stars
    _notify_user(conn, worker_id,
                 f"🎉 «{task['title']}» ishi tasdiqlandi!{pay_text}\nBaho: {star_text}"
                 + (f"\nIzoh: {comment}" if comment else ""))
    return task_detail(conn, uid, task_id)


def cancel(conn, uid: int, task_id: int) -> dict:
    task = _task(conn, task_id)
    if task["owner_id"] != uid:
        raise ServiceError("Faqat e'lon egasi bekor qila oladi.", 403)
    if task["status"] not in ("open", "assigned"):
        raise ServiceError("Bu bosqichda bekor qilib bo'lmaydi.")
    conn.execute("UPDATE tasks SET status = 'canceled', escrow = 0, updated_at = ? WHERE id = ?",
                 (now(), task_id))
    if task["escrow"]:
        conn.execute("UPDATE users SET balance = balance + ? WHERE id = ?",
                     (task["escrow"], uid))
        _tx(conn, uid, task["escrow"], "refund",
            f"Bekor qilingan e'lon uchun qaytarim: «{task['title']}»", task_id)
    if task["worker_id"]:
        _notify_user(conn, task["worker_id"], f"⚠️ «{task['title']}» e'loni bekor qilindi.")
    return task_detail(conn, uid, task_id)


def my_tasks(conn, uid: int) -> dict:
    posted = [task_view(r) for r in conn.execute(
        TASK_VIEW_SQL + " WHERE t.owner_id = ? ORDER BY t.id DESC", (now(), uid)).fetchall()]
    working = [task_view(r) for r in conn.execute(
        TASK_VIEW_SQL + " WHERE t.worker_id = ? ORDER BY t.id DESC", (now(), uid)).fetchall()]
    return {"posted": posted, "working": working}
