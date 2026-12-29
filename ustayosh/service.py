"""UstaYosh biznes logikasi: foydalanuvchilar, e'lonlar, arizalar, buyurtmalar, escrow, reyting, admin."""
import hashlib
import json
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
ACTIVE_ORDER_STATUSES = ("funded", "in_progress", "submitted", "disputed")
ESCROW_ORDER_STATUSES = ("funded", "in_progress", "submitted", "disputed")
EVENT_LABEL = {
    "ORDER_ACCEPTED": "Ariza qabul qilindi",
    "ORDER_FUNDED": "To'lov escrowga ushlandi",
    "ORDER_STARTED": "Buyurtma boshlandi",
    "WORK_SUBMITTED": "Ish topshirildi",
    "ORDER_COMPLETED": "Buyurtma yakunlandi, to'lov ozod qilindi",
    "DISPUTE_OPENED": "Nizo ochildi",
    "ORDER_REFUNDED": "Pul buyurtmachiga qaytarildi",
}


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


def _json_list(value) -> list:
    if isinstance(value, list):
        return [str(v).strip() for v in value if str(v).strip()]
    if not value:
        return []
    text = str(value).strip()
    if text.startswith("["):
        try:
            data = json.loads(text)
            if isinstance(data, list):
                return [str(v).strip() for v in data if str(v).strip()]
        except ValueError:
            pass
    if "," in text:
        return [p.strip() for p in text.split(",") if p.strip()]
    return [text]


def _clean_skills(value, label: str, required: bool = False) -> str:
    items = []
    for raw in _json_list(value):
        item = raw.strip()[:60]
        if item and item not in items:
            items.append(item)
    items = items[:8]
    if required and not items:
        raise ServiceError(f"{label} kamida bitta bo'lsin.")
    return json.dumps(items, ensure_ascii=False)


def _hash_password(password: str, salt: str = "") -> str:
    salt = salt or secrets.token_hex(8)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 60000).hex()
    return f"{salt}${digest}"


def _verify_password(password: str, stored: str) -> bool:
    if not stored or "$" not in stored:
        return False
    salt, digest = stored.split("$", 1)
    calc = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 60000).hex()
    return secrets.compare_digest(calc, digest)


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


def _tx(conn, user_id: int, amount: int, kind: str, note: str, task_id=None, order_id=None) -> None:
    conn.execute(
        "INSERT INTO transactions (user_id, amount, kind, note, task_id, order_id, created_at) VALUES (?,?,?,?,?,?,?)",
        (user_id, amount, kind, note, task_id, order_id, now()),
    )


def _audit(conn, actor_id: int, action: str, target_type: str, target_id, label: str) -> None:
    conn.execute(
        "INSERT INTO admin_audit (actor_id, action, target_type, target_id, target_label, created_at) VALUES (?,?,?,?,?,?)",
        (actor_id, action, target_type, str(target_id), label, now()),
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
    keys = row.keys()
    return {
        "id": row["id"],
        "username": row["username"],
        "email": row["email"] if "email" in keys else None,
        "role": (row["role"] if "role" in keys else "USER") or "USER",
        "image": row["image"] if "image" in keys else None,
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
    keys = row.keys()
    return {
        "id": row["id"],
        "full_name": row["full_name"],
        "username": row["username"],
        "image": row["image"] if "image" in keys else None,
        "region": row["region"] if "region" in keys else None,
        "bio": row["bio"] if "bio" in keys else "",
        "pro": pro_active(row),
        "rating": _avg(row["rating_sum"], row["rating_count"]),
        "rating_count": row["rating_count"],
        "completed_count": row["completed_count"],
    }


def _insert_user(conn, *, tg_id=None, login=None, username=None, email=None,
                 password_hash=None, role="USER", image=None, full_name: str,
                 region: str, ref_code: str | None = None) -> int:
    referred_by = None
    if ref_code:
        ref_row = conn.execute(
            "SELECT id FROM users WHERE ref_code = ?", (ref_code.strip().upper(),)
        ).fetchone()
        if ref_row:
            referred_by = ref_row["id"]
    cur = conn.execute(
        """INSERT INTO users (tg_id, login, username, email, password_hash, role, image,
                              full_name, region, balance, ref_code, referred_by, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (tg_id, login, username, email, password_hash, role, image, full_name, region,
         config.SIGNUP_BONUS, _new_ref_code(conn), referred_by, now()),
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


DEMO_ACCOUNTS = {
    "jasur@ustayosh.uz": {"full_name": "Jasur Alimov", "role": "USER", "region": "Toshkent"},
    "admin@ustayosh.uz": {"full_name": "Admin", "role": "ADMIN", "region": "Toshkent"},
}


def _ensure_demo(conn, email: str):
    spec = DEMO_ACCOUNTS[email]
    row = conn.execute("SELECT * FROM users WHERE email = ? OR login = ?", (email, email)).fetchone()
    if row:
        if spec["role"] == "ADMIN" and (row["role"] or "USER") != "ADMIN":
            conn.execute("UPDATE users SET role = 'ADMIN' WHERE id = ?", (row["id"],))
            return _user(conn, row["id"])
        return row
    uid = _insert_user(conn, login=email, email=email, password_hash=_hash_password("demo1234"),
                       role=spec["role"], full_name=spec["full_name"], region=spec["region"])
    return _user(conn, uid)


def register(conn, data: dict):
    email = str(data.get("email") or "").strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise ServiceError("To'g'ri email kiriting.")
    password = str(data.get("password") or "")
    if len(password) < 8:
        raise ServiceError("Parol kamida 8 belgidan iborat bo'lsin.")
    full_name = _clean(data.get("full_name") or data.get("name"), "Ism", 2, 60)
    region = str(data.get("region") or "Toshkent").strip()
    if region not in REGIONS:
        region = "Toshkent"
    if conn.execute("SELECT 1 FROM users WHERE email = ? OR login = ?", (email, email)).fetchone():
        raise ServiceError("Bu email allaqachon ro'yxatdan o'tgan. Kirishni sinab ko'ring.")
    uid = _insert_user(conn, login=email, email=email, password_hash=_hash_password(password),
                       full_name=full_name, region=region)
    return _user(conn, uid)


def login_email(conn, data: dict):
    email = str(data.get("email") or "").strip().lower()
    password = str(data.get("password") or "")
    if not email or not password:
        raise ServiceError("Email va parolni kiriting.")
    row = conn.execute("SELECT * FROM users WHERE email = ? OR login = ?", (email, email)).fetchone()
    if not row:
        if email in DEMO_ACCOUNTS and password == "demo1234":
            return _ensure_demo(conn, email)
        raise ServiceError("Email yoki parol noto'g'ri.", 401)
    if not row["password_hash"]:
        if email in DEMO_ACCOUNTS and password == "demo1234":
            conn.execute("UPDATE users SET password_hash = ? WHERE id = ?",
                         (_hash_password("demo1234"), row["id"]))
            return _user(conn, row["id"])
        raise ServiceError("Bu hisob parolsiz. Telegram yoki demo orqali kiring.", 401)
    if not _verify_password(password, row["password_hash"]):
        raise ServiceError("Email yoki parol noto'g'ri.", 401)
    return row


def update_me(conn, uid: int, data: dict):
    row = _user(conn, uid)
    full_name = _clean(data.get("full_name", row["full_name"]), "Ism", 2, 60)
    region = str(data.get("region", row["region"])).strip()
    if region not in REGIONS:
        raise ServiceError("Hudud ro'yxatdan bo'lishi kerak.")
    bio = str(data.get("bio", row["bio"]) or "").strip()
    skills = str(data.get("skills", row["skills"]) or "").strip()
    image = str(data.get("image", row["image"] if "image" in row.keys() else "") or "").strip()
    if image and not (image.startswith("/") or image.startswith("http://") or image.startswith("https://")):
        raise ServiceError("Rasm havolasi / yoki http:// bilan boshlansin.")
    if len(image) > 300:
        raise ServiceError("Rasm havolasi juda uzun.")
    if len(bio) > 300:
        raise ServiceError("Bio 300 belgidan oshmasin.")
    if len(skills) > 200:
        raise ServiceError("Ko'nikmalar 200 belgidan oshmasin.")
    conn.execute(
        "UPDATE users SET full_name = ?, region = ?, bio = ?, skills = ?, image = ? WHERE id = ?",
        (full_name, region, bio, skills, image or None, uid),
    )
    return _user(conn, uid)


def profile(conn, user_id: int, viewer_id: int | None = None) -> dict:
    row = _user(conn, user_id)
    is_self = bool(viewer_id and viewer_id == user_id)
    reviews = [dict(r) for r in conn.execute(
        """SELECT r.id, r.stars, r.comment, r.created_at, r.reviewer_id,
                  u.full_name AS reviewer_name, u.image AS reviewer_image,
                  t.title AS task_title
           FROM reviews r JOIN users u ON u.id = r.reviewer_id
           LEFT JOIN tasks t ON t.id = r.task_id
           WHERE r.worker_id = ? ORDER BY r.id DESC LIMIT 30""", (user_id,)).fetchall()]
    own_rows = conn.execute(
        TASK_VIEW_SQL + " WHERE t.owner_id = ? ORDER BY t.id DESC", (now(), user_id)
    ).fetchall()
    listings = []
    for r in own_rows:
        if not is_self and (r["hidden_by_admin"] or r["status"] not in ("open", "completed")):
            continue
        listings.append(task_view(r))
    orders = conn.execute("SELECT * FROM orders WHERE client_id = ? OR performer_id = ?",
                          (user_id, user_id)).fetchall()
    completed_performer = [o for o in orders if o["performer_id"] == user_id and o["status"] == "completed"]
    completed_client = [o for o in orders if o["client_id"] == user_id and o["status"] == "completed"]
    active_orders = [o for o in orders if o["status"] in ACTIVE_ORDER_STATUSES]
    total_earned = sum(o["payout"] for o in completed_performer)
    transactions = []
    analytics = None
    if is_self:
        transactions = [dict(r) for r in conn.execute(
            "SELECT id, amount, kind, note, task_id, order_id, created_at FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 50",
            (user_id,)).fetchall()]
        analytics = {
            "listing_views": sum(r["view_count"] or 0 for r in own_rows),
            "applications_received": sum(r["response_count"] or 0 for r in own_rows),
        }
    return {
        "user": user_dict(row) if is_self else _public_user(row),
        "is_self": is_self,
        "listings": listings,
        "reviews": reviews,
        "stats": {
            "open_listings": len([l for l in listings if l["status"] == "open"]),
            "completed_as_performer": len(completed_performer),
            "completed_as_client": len(completed_client),
            "active_orders": len(active_orders),
            "total_earned": total_earned,
        },
        "analytics": analytics,
        "transactions": transactions,
    }


# --------------------------------------------------------------------- hamyon

def wallet(conn, uid: int) -> dict:
    row = _user(conn, uid)
    txs = [dict(r) for r in conn.execute(
        "SELECT id, amount, kind, note, task_id, order_id, created_at FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 50",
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
    keys = row.keys()
    offered = _json_list(row["skill_offered"]) if "skill_offered" in keys else []
    wanted = _json_list(row["skill_wanted"]) if "skill_wanted" in keys else []
    if row["kind"] == "swap" and not offered and row["swap_offer"]:
        offered = [row["swap_offer"]]
    return {
        "id": row["id"],
        "kind": row["kind"],
        "title": row["title"],
        "description": row["description"],
        "category": row["category"],
        "region": row["region"],
        "budget": row["budget"],
        "swap_offer": row["swap_offer"],
        "skill_offered": offered,
        "skill_wanted": wanted,
        "status": row["status"],
        "worker_id": row["worker_id"],
        "worker_name": row["worker_name"],
        "view_count": row["view_count"] if "view_count" in keys else 0,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "boosted": bool(row["boosted"]),
        "response_count": row["response_count"],
        "owner": {
            "id": row["owner_id"],
            "full_name": row["owner_name"],
            "username": row["owner_username"],
            "image": row["owner_image"] if "owner_image" in keys else None,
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
    swap_offer = ""
    skill_offered = "[]"
    skill_wanted = "[]"
    if kind == "paid":
        budget = _to_int(data.get("budget"), "Byudjet")
        if not (config.MIN_BUDGET <= budget <= config.MAX_BUDGET):
            raise ServiceError(
                f"Byudjet {_money(config.MIN_BUDGET)} dan {_money(config.MAX_BUDGET)} gacha bo'lsin.")
    else:
        raw_offered = data.get("skill_offered") or data.get("swap_offer") or ""
        raw_wanted = data.get("skill_wanted") or ""
        skill_offered = _clean_skills(raw_offered, "Taklif qiladigan ko'nikmalar", required=True)
        skill_wanted = _clean_skills(raw_wanted, "Kerakli ko'nikmalar", required=False)
        swap_offer = ", ".join(_json_list(skill_offered))
    ts = now()
    cur = conn.execute(
        """INSERT INTO tasks (owner_id, kind, title, description, category, region, budget,
                              swap_offer, skill_offered, skill_wanted, escrow, status, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,0,'open',?,?)""",
        (uid, kind, title, description, category, region, budget, swap_offer,
         skill_offered, skill_wanted, ts, ts),
    )
    task_id = cur.lastrowid
    return task_detail(conn, uid, task_id)


def list_tasks(conn, *, kind=None, region=None, category=None, q=None,
               sort: str = "newest", limit: int = 100) -> list:
    sql = TASK_VIEW_SQL + " WHERE t.status = 'open' AND COALESCE(t.hidden_by_admin, 0) = 0"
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
        sql += (" AND (t.title LIKE ? OR t.description LIKE ? OR t.swap_offer LIKE ?"
                " OR t.skill_offered LIKE ? OR t.skill_wanted LIKE ? OR u.full_name LIKE ?)")
        like = f"%{q}%"
        params += [like, like, like, like, like, like]
    if sort == "price_asc":
        sql += " ORDER BY (CASE WHEN t.kind = 'paid' THEN t.budget ELSE 999999999999 END) ASC, t.id DESC"
    elif sort == "price_desc":
        sql += " ORDER BY t.budget DESC, t.id DESC"
    elif sort == "rating":
        sql += (" ORDER BY (CASE WHEN u.rating_count > 0 THEN CAST(u.rating_sum AS REAL)/u.rating_count ELSE 0 END) DESC,"
                " t.created_at DESC, t.id DESC")
    else:
        sql += " ORDER BY boosted DESC, t.created_at DESC, t.id DESC"
    sql += " LIMIT ?"
    params.append(limit)
    return [task_view(r) for r in conn.execute(sql, params).fetchall()]


def _response_view(row) -> dict:
    keys = row.keys()
    return {
        "id": row["id"],
        "task_id": row["task_id"],
        "user_id": row["user_id"],
        "message": row["message"],
        "proposed_price": row["proposed_price"] if "proposed_price" in keys else None,
        "status": row["status"],
        "created_at": row["created_at"],
        "worker": {
            "id": row["user_id"],
            "full_name": row["full_name"],
            "image": row["image"] if "image" in keys else None,
            "rating": _avg(row["rating_sum"], row["rating_count"]),
            "rating_count": row["rating_count"],
            "completed_count": row["completed_count"],
            "pro": bool(row["pro_active"]) if "pro_active" in keys else False,
        },
    }


def task_detail(conn, uid: int, task_id: int, track_view: bool = False) -> dict:
    row = conn.execute(TASK_VIEW_SQL + " WHERE t.id = ?", (now(), task_id)).fetchone()
    if not row:
        raise ServiceError("E'lon topilmadi.", 404)
    viewer = _user(conn, uid)
    is_owner = row["owner_id"] == uid
    is_admin = (viewer["role"] or "USER") == "ADMIN"
    if row["hidden_by_admin"] and not is_owner and not is_admin:
        raise ServiceError("E'lon topilmadi.", 404)
    if track_view and not is_owner:
        conn.execute("UPDATE tasks SET view_count = view_count + 1 WHERE id = ?", (task_id,))
        row = conn.execute(TASK_VIEW_SQL + " WHERE t.id = ?", (now(), task_id)).fetchone()
    view = task_view(row)
    is_worker = row["worker_id"] == uid
    worker = None
    if row["worker_id"]:
        worker = _public_user(_user(conn, row["worker_id"]))
    responses = [dict(r) for r in conn.execute(
        """SELECT r.*, u.full_name, u.image, u.rating_sum, u.rating_count, u.completed_count,
                  (CASE WHEN u.pro_until > ? THEN 1 ELSE 0 END) AS pro_active
           FROM responses r JOIN users u ON u.id = r.user_id
           WHERE r.task_id = ?
           ORDER BY (r.status = 'accepted') DESC, pro_active DESC, r.id ASC""",
        (now(), task_id)).fetchall()]
    views = [_response_view(r) for r in responses]
    own_application = None
    if not is_owner:
        views = [r for r in views if r["user_id"] == uid]
        if views:
            own_application = views[0]
    review = None
    if row["status"] == "completed":
        rv = conn.execute("SELECT stars, comment FROM reviews WHERE task_id = ? ORDER BY id DESC LIMIT 1",
                          (task_id,)).fetchone()
        review = dict(rv) if rv else None
    order = conn.execute("SELECT id, status FROM orders WHERE task_id = ? ORDER BY id DESC LIMIT 1",
                         (task_id,)).fetchone()
    view.update({
        "worker": worker,
        "responses": views,
        "viewer_application": own_application,
        "review": review,
        "order_id": order["id"] if order else None,
        "viewer": {"is_owner": is_owner, "is_worker": is_worker, "is_admin": is_admin},
        "can": {
            "respond": row["status"] == "open" and not is_owner and own_application is None,
            "assign": is_owner and row["status"] == "open",
            "withdraw": bool(own_application and own_application["status"] == "pending"),
            "submit": row["status"] == "assigned" and is_worker,
            "complete": is_owner and row["status"] == "submitted",
            "cancel": is_owner and row["status"] in ("open", "assigned") and order is None,
        },
    })
    return view


def respond(conn, uid: int, task_id: int, message, proposed_price=None) -> dict:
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
    price = None
    if task["kind"] == "paid" and proposed_price not in (None, ""):
        price = _to_int(proposed_price, "Taklif etilgan narx")
        if price <= 0:
            raise ServiceError("Taklif etilgan narx musbat bo'lsin.")
    if task["kind"] != "paid":
        price = None
    conn.execute(
        "INSERT INTO responses (task_id, user_id, message, proposed_price, created_at) VALUES (?,?,?,?,?)",
        (task_id, uid, text, price, now()),
    )
    price_text = f" (taklif: {_money(price)})" if price else ""
    _notify_user(conn, task["owner_id"],
                 f"📩 «{task['title']}» e'loningizga {user['full_name']} taklif yubordi{price_text}:\n\n{text}\n\n"
                 "Mini App'da ko'rib qabul qiling.")
    return task_detail(conn, uid, task_id)


def withdraw_response(conn, uid: int, response_id: int) -> dict:
    resp = conn.execute("SELECT * FROM responses WHERE id = ?", (response_id,)).fetchone()
    if not resp:
        raise ServiceError("Ariza topilmadi.", 404)
    if resp["user_id"] != uid:
        raise ServiceError("Faqat o'z arizangizni qaytarib olishingiz mumkin.", 403)
    if resp["status"] != "pending":
        raise ServiceError("Faqat kutilayotgan arizani qaytarib olish mumkin.")
    conn.execute("UPDATE responses SET status = 'withdrawn' WHERE id = ? AND status = 'pending'",
                 (response_id,))
    return {"ok": True, "status": "withdrawn"}


def reject_response(conn, uid: int, response_id: int) -> dict:
    resp = conn.execute("SELECT * FROM responses WHERE id = ?", (response_id,)).fetchone()
    if not resp:
        raise ServiceError("Ariza topilmadi.", 404)
    task = _task(conn, resp["task_id"])
    if task["owner_id"] != uid:
        raise ServiceError("Faqat e'lon egasi arizani rad etishi mumkin.", 403)
    if resp["status"] != "pending":
        raise ServiceError("Bu ariza allaqachon ko'rib chiqilgan.")
    conn.execute("UPDATE responses SET status = 'rejected' WHERE id = ?", (response_id,))
    _notify_user(conn, resp["user_id"], f"❌ «{task['title']}» e'loniga arizangiz rad etildi.")
    return {"ok": True, "status": "rejected"}


def accept_response(conn, uid: int, response_id: int) -> dict:
    resp = conn.execute("SELECT * FROM responses WHERE id = ?", (response_id,)).fetchone()
    if not resp:
        raise ServiceError("Ariza topilmadi.", 404)
    task = _task(conn, resp["task_id"])
    owner = _user(conn, uid)
    if task["owner_id"] != uid:
        raise ServiceError("Faqat e'lon egasi arizani qabul qilishi mumkin.", 403)
    existing = conn.execute("SELECT id FROM orders WHERE application_id = ?", (response_id,)).fetchone()
    if existing:
        return order_view(conn, uid, existing["id"])
    if resp["status"] != "pending":
        raise ServiceError("Bu ariza allaqachon ko'rib chiqilgan.")
    if task["status"] != "open":
        raise ServiceError("Bu e'lon ariza qabul qilish uchun ochiq emas.")
    if task["owner_id"] == resp["user_id"]:
        raise ServiceError("O'z arizangizni qabul qila olmaysiz.")
    kind = task["kind"]
    amount = 0
    if kind == "paid":
        candidate = resp["proposed_price"] or task["budget"]
        if not candidate or candidate < 1:
            raise ServiceError("Buyurtma summasi aniqlanmagan.")
        amount = int(candidate)
        already = int(task["escrow"] or 0)
        extra = max(0, amount - already)
        if owner["balance"] < extra:
            raise ServiceError(
                f"Hamyonda mablag' yetarli emas. Kerak: {_money(extra)}, mavjud: {_money(owner['balance'])}. "
                "Balansni to'ldiring.")
        if extra > 0:
            conn.execute("UPDATE users SET balance = balance - ? WHERE id = ?", (extra, uid))
            _tx(conn, uid, -extra, "escrow_hold",
                f"Escrow band qilindi: «{task['title']}»", task["id"])
        if already > amount:
            conn.execute("UPDATE users SET balance = balance + ? WHERE id = ?", (already - amount, uid))
            _tx(conn, uid, already - amount, "refund",
                f"Ortiqcha escrow qaytarildi: «{task['title']}»", task["id"])
    commission = round(amount * config.COMMISSION_RATE) if kind == "paid" else 0
    payout = amount - commission
    order_status = "funded" if kind == "paid" else "in_progress"
    ts = now()
    cur = conn.execute(
        """INSERT INTO orders (task_id, client_id, performer_id, application_id, amount,
                               commission, payout, status, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?)""",
        (task["id"], uid, resp["user_id"], response_id, amount,
         commission, payout, order_status, ts, ts),
    )
    order_id = cur.lastrowid
    conn.execute(
        "UPDATE responses SET status = CASE WHEN id = ? THEN 'accepted' ELSE 'rejected' END WHERE task_id = ? AND status = 'pending'",
        (response_id, task["id"]),
    )
    conn.execute("UPDATE tasks SET status = 'assigned', worker_id = ?, escrow = ?, updated_at = ? WHERE id = ?",
                 (resp["user_id"], amount if kind == "paid" else 0, ts, task["id"]))
    _order_event(conn, order_id, "ORDER_ACCEPTED", "", uid, ts)
    if kind == "paid":
        _order_event(conn, order_id, "ORDER_FUNDED", f"{_money(amount)} escrowga ushlandi", uid, ts)
    else:
        _order_event(conn, order_id, "ORDER_STARTED", "", uid, ts)
    price_text = _money(amount) if kind == "paid" else "Almashuv"
    _notify_user(conn, resp["user_id"],
                 f"✅ Siz «{task['title']}» ishiga tanlandingiz!\nShartnoma: {price_text}\n"
                 f"Hudud: {task['region']}\n\nIshni tugatgach Mini App'da «Ishni topshirdim» tugmasini bosing.")
    return order_view(conn, uid, order_id)


def close_task(conn, uid: int, task_id: int) -> dict:
    task = _task(conn, task_id)
    if task["owner_id"] != uid:
        raise ServiceError("Faqat e'lon egasi uni yopishi mumkin.", 403)
    if task["status"] != "open":
        raise ServiceError("Faqat ochiq e'lonni yopish mumkin.")
    conn.execute("UPDATE tasks SET status = 'canceled', escrow = 0, updated_at = ? WHERE id = ?",
                 (now(), task_id))
    if task["escrow"]:
        conn.execute("UPDATE users SET balance = balance + ? WHERE id = ?", (task["escrow"], uid))
        _tx(conn, uid, task["escrow"], "refund",
            f"Yopilgan e'lon uchun qaytarim: «{task['title']}»", task_id)
    pend = conn.execute("SELECT user_id FROM responses WHERE task_id = ? AND status = 'pending'",
                        (task_id,)).fetchall()
    conn.execute("UPDATE responses SET status = 'withdrawn' WHERE task_id = ? AND status = 'pending'",
                 (task_id,))
    for r in pend:
        _notify_user(conn, r["user_id"], f"⚠️ «{task['title']}» e'loni yopildi.")
    return task_detail(conn, uid, task_id)


def assign(conn, uid: int, task_id: int, response_id) -> dict:
    task = _task(conn, task_id)
    if task["owner_id"] != uid:
        raise ServiceError("Faqat e'lon egasi ijrochini tanlay oladi.", 403)
    rid = _to_int(response_id, "Taklif raqami")
    resp = conn.execute("SELECT * FROM responses WHERE id = ? AND task_id = ?", (rid, task_id)).fetchone()
    if not resp:
        raise ServiceError("Taklif topilmadi.", 404)
    accept_response(conn, uid, rid)
    return task_detail(conn, uid, task_id)


def submit(conn, uid: int, task_id: int) -> dict:
    order = conn.execute(
        "SELECT * FROM orders WHERE task_id = ? AND performer_id = ? ORDER BY id DESC LIMIT 1",
        (task_id, uid)).fetchone()
    if order:
        order_submit(conn, uid, order["id"])
        return task_detail(conn, uid, task_id)
    task = _task(conn, task_id)
    if task["status"] != "assigned":
        raise ServiceError("Faqat biriktirilgan ishni topshirish mumkin.")
    if task["worker_id"] != uid:
        raise ServiceError("Bu ish sizga biriktirilmagan.", 403)
    conn.execute("UPDATE tasks SET status = 'submitted', updated_at = ? WHERE id = ?", (now(), task_id))
    _notify_user(conn, task["owner_id"],
                 f"📤 «{task['title']}» ishi topshirildi.\nTekshirib, Mini App'da tasdiqlang va baho qo'ying.")
    return task_detail(conn, uid, task_id)


def complete(conn, uid: int, task_id: int, stars, comment="") -> dict:
    order = conn.execute(
        "SELECT * FROM orders WHERE task_id = ? AND client_id = ? ORDER BY id DESC LIMIT 1",
        (task_id, uid)).fetchone()
    if order:
        order_confirm(conn, uid, order["id"])
        if stars is not None:
            try:
                create_review(conn, uid, order["id"], stars, comment)
            except ServiceError:
                pass
        return task_detail(conn, uid, task_id)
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
    order = conn.execute(
        "SELECT * FROM orders WHERE task_id = ? AND client_id = ? AND status IN ('funded','in_progress','submitted','disputed') ORDER BY id DESC LIMIT 1",
        (task_id, uid)).fetchone()
    if order:
        order_refund(conn, uid, order["id"])
        return task_detail(conn, uid, task_id)
    return close_task(conn, uid, task_id)


def my_applications(conn, uid: int) -> list:
    rows = conn.execute(
        """SELECT r.*, t.title, t.kind, t.region, t.budget, t.status AS task_status
           FROM responses r JOIN tasks t ON t.id = r.task_id
           WHERE r.user_id = ? ORDER BY r.id DESC""", (uid,)).fetchall()
    out = []
    for r in rows:
        out.append({
            "id": r["id"],
            "task_id": r["task_id"],
            "task_title": r["title"],
            "kind": r["kind"],
            "region": r["region"],
            "budget": r["budget"],
            "task_status": r["task_status"],
            "message": r["message"],
            "proposed_price": r["proposed_price"],
            "status": r["status"],
            "created_at": r["created_at"],
        })
    return out


def my_tasks(conn, uid: int) -> dict:
    posted = [task_view(r) for r in conn.execute(
        TASK_VIEW_SQL + " WHERE t.owner_id = ? ORDER BY t.id DESC", (now(), uid)).fetchall()]
    working = [task_view(r) for r in conn.execute(
        TASK_VIEW_SQL + " WHERE t.worker_id = ? ORDER BY t.id DESC", (now(), uid)).fetchall()]
    return {"posted": posted, "working": working}


# ------------------------------------------------------------------ buyurtmalar

def _order_event(conn, order_id: int, event_type: str, note: str, actor_id, ts: str | None = None) -> None:
    conn.execute(
        "INSERT INTO order_events (order_id, event_type, note, actor_id, created_at) VALUES (?,?,?,?,?)",
        (order_id, event_type, note or "", actor_id, ts or now()),
    )


def _order_row(conn, order_id: int):
    row = conn.execute("SELECT o.*, t.title AS listing_title, t.kind AS kind FROM orders o "
                       "JOIN tasks t ON t.id = o.task_id WHERE o.id = ?", (order_id,)).fetchone()
    if not row:
        raise ServiceError("Buyurtma topilmadi.", 404)
    return row


def order_view(conn, uid: int, order_id: int) -> dict:
    row = _order_row(conn, order_id)
    viewer = _user(conn, uid)
    is_admin = (viewer["role"] or "USER") == "ADMIN"
    if uid == row["client_id"]:
        role = "client"
        counterpart_id = row["performer_id"]
    elif uid == row["performer_id"]:
        role = "performer"
        counterpart_id = row["client_id"]
    elif is_admin:
        role = "client"
        counterpart_id = row["performer_id"]
    else:
        raise ServiceError("Bu buyurtma sizga tegishli emas.", 403)
    cp = _public_user(_user(conn, counterpart_id))
    events = [{
        "id": e["id"], "event_type": e["event_type"],
        "label": EVENT_LABEL.get(e["event_type"], e["event_type"]),
        "note": e["note"], "created_at": e["created_at"],
    } for e in conn.execute("SELECT * FROM order_events WHERE order_id = ? ORDER BY id ASC", (order_id,)).fetchall()]
    review_left = bool(conn.execute(
        "SELECT 1 FROM reviews WHERE order_id = ? AND reviewer_id = ?", (order_id, uid)).fetchone())
    my_review = conn.execute(
        "SELECT stars, comment, created_at FROM reviews WHERE order_id = ? AND reviewer_id = ?",
        (order_id, uid)).fetchone()
    status = row["status"]
    is_client = role == "client"
    return {
        "id": row["id"],
        "task_id": row["task_id"],
        "listing_title": row["listing_title"],
        "kind": row["kind"],
        "status": status,
        "viewer_role": role,
        "amount": row["amount"],
        "commission": row["commission"],
        "payout": row["payout"],
        "counterpart": cp,
        "events": events,
        "review_left": review_left,
        "my_review": dict(my_review) if my_review else None,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "completed_at": row["completed_at"],
        "can": {
            "submit": (not is_client) and status in ("funded", "in_progress"),
            "confirm": is_client and status in ("submitted", "disputed"),
            "dispute": (is_client and status in ("funded", "in_progress", "submitted"))
            or ((not is_client) and status in ("in_progress", "submitted")),
            "refund": is_client and status in ESCROW_ORDER_STATUSES,
            "review": status == "completed" and not review_left,
        },
    }


def my_orders(conn, uid: int) -> list:
    rows = conn.execute(
        "SELECT id FROM orders WHERE client_id = ? OR performer_id = ? ORDER BY id DESC",
        (uid, uid)).fetchall()
    return [order_view(conn, uid, r["id"]) for r in rows]


def order_submit(conn, uid: int, order_id: int, note: str = "") -> dict:
    row = _order_row(conn, order_id)
    if row["performer_id"] != uid:
        raise ServiceError("Faqat bajaruvchi ishni topshirishi mumkin.", 403)
    if row["status"] not in ("funded", "in_progress"):
        raise ServiceError("Ishni hozirgi holatda topshirib bo'lmaydi.")
    ts = now()
    note = str(note or "").strip()[:500]
    conn.execute("UPDATE orders SET status = 'submitted', updated_at = ? WHERE id = ?", (ts, order_id))
    _order_event(conn, order_id, "WORK_SUBMITTED", note, uid, ts)
    _notify_user(conn, row["client_id"],
                 f"📤 «{row['listing_title']}» ishi topshirildi.\nTekshirib, Mini App'da tasdiqlang va baho qo'ying."
                 + (f"\nIzoh: {note}" if note else ""))
    return order_view(conn, uid, order_id)


def order_confirm(conn, uid: int, order_id: int, note: str = "") -> dict:
    row = _order_row(conn, order_id)
    actor = _user(conn, uid)
    is_admin = (actor["role"] or "USER") == "ADMIN"
    if row["client_id"] != uid and not is_admin:
        raise ServiceError("Faqat buyurtma egasi yoki administrator tasdiqlashi mumkin.", 403)
    if row["status"] not in ("submitted", "disputed"):
        raise ServiceError("Ish hali topshirilmagan yoki buyurtma yopilgan.")
    ts = now()
    conn.execute("UPDATE orders SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?",
                 (ts, ts, order_id))
    if row["amount"] > 0 and row["payout"] > 0:
        conn.execute("UPDATE users SET balance = balance + ? WHERE id = ?", (row["payout"], row["performer_id"]))
        _tx(conn, row["performer_id"], row["payout"], "escrow_release",
            f"Ish haqi: «{row['listing_title']}» (komissiya {_money(row['commission'])})",
            row["task_id"], order_id)
    conn.execute("UPDATE users SET completed_count = completed_count + 1 WHERE id = ?", (row["performer_id"],))
    conn.execute("UPDATE tasks SET status = 'completed', fee = ?, escrow = 0, updated_at = ? WHERE id = ?",
                 (row["commission"], ts, row["task_id"]))
    _order_event(conn, order_id, "ORDER_COMPLETED", note, uid, ts)
    pay_text = f"\n💰 Hisobingizga {_money(row['payout'])} o'tkazildi." if row["payout"] > 0 else ""
    _notify_user(conn, row["performer_id"],
                 f"🎉 «{row['listing_title']}» ishi tasdiqlandi!{pay_text}")
    return order_view(conn, uid, order_id)


def order_dispute(conn, uid: int, order_id: int, note: str = "") -> dict:
    row = _order_row(conn, order_id)
    if uid not in (row["client_id"], row["performer_id"]):
        raise ServiceError("Bu buyurtma sizga tegishli emas.", 403)
    allowed = ("funded", "in_progress", "submitted") if uid == row["client_id"] else ("in_progress", "submitted")
    if row["status"] not in allowed:
        raise ServiceError("Bu buyurtma uchun nizo ochib bo'lmaydi.")
    ts = now()
    note = str(note or "").strip()[:500]
    conn.execute("UPDATE orders SET status = 'disputed', updated_at = ? WHERE id = ?", (ts, order_id))
    _order_event(conn, order_id, "DISPUTE_OPENED", note, uid, ts)
    other = row["performer_id"] if uid == row["client_id"] else row["client_id"]
    _notify_user(conn, other, f"⚠️ «{row['listing_title']}» buyurtmasida nizo ochildi."
                 + (f"\nIzoh: {note}" if note else ""))
    return order_view(conn, uid, order_id)


def order_refund(conn, uid: int, order_id: int, note: str = "") -> dict:
    row = _order_row(conn, order_id)
    actor = _user(conn, uid)
    is_admin = (actor["role"] or "USER") == "ADMIN"
    if row["client_id"] != uid and not is_admin:
        raise ServiceError("Faqat buyurtma egasi pulni qaytarib olishi mumkin.", 403)
    if row["status"] not in ESCROW_ORDER_STATUSES:
        raise ServiceError("Bu buyurtmani hozirgi holatda qaytarib bo'lmaydi.")
    ts = now()
    note = str(note or "").strip()[:500]
    conn.execute("UPDATE orders SET status = 'refunded', updated_at = ? WHERE id = ?", (ts, order_id))
    if row["amount"] > 0:
        conn.execute("UPDATE users SET balance = balance + ? WHERE id = ?", (row["amount"], row["client_id"]))
        _tx(conn, row["client_id"], row["amount"], "refund",
            f"Buyurtma uchun qaytarim: «{row['listing_title']}»", row["task_id"], order_id)
    conn.execute("UPDATE tasks SET status = 'open', worker_id = NULL, escrow = 0, updated_at = ? WHERE id = ?",
                 (ts, row["task_id"]))
    _order_event(conn, order_id, "ORDER_REFUNDED", note, uid, ts)
    _notify_user(conn, row["performer_id"],
                 f"↩️ «{row['listing_title']}» buyurtmasi puli buyurtmachiga qaytarildi. E'lon qayta ochildi.")
    return order_view(conn, uid, order_id)


def create_review(conn, uid: int, order_id: int, rating, comment="") -> dict:
    row = _order_row(conn, order_id)
    if uid not in (row["client_id"], row["performer_id"]):
        raise ServiceError("Faqat buyurtma ishtirokchilari sharh qoldirishi mumkin.", 403)
    if row["status"] != "completed":
        raise ServiceError("Sharh faqat yakunlangan buyurtmadan keyin qoldiriladi.")
    stars = _to_int(rating, "Baho")
    if not (1 <= stars <= 5):
        raise ServiceError("Baho 1 dan 5 gacha bo'lsin.")
    if conn.execute("SELECT 1 FROM reviews WHERE order_id = ? AND reviewer_id = ?",
                    (order_id, uid)).fetchone():
        raise ServiceError("Siz bu buyurtmaga allaqachon sharh qoldirgansiz.")
    target = row["performer_id"] if uid == row["client_id"] else row["client_id"]
    text = str(comment or "").strip()[:500]
    conn.execute(
        "INSERT INTO reviews (task_id, order_id, reviewer_id, worker_id, stars, comment, created_at) VALUES (?,?,?,?,?,?,?)",
        (row["task_id"], order_id, uid, target, stars, text, now()))
    conn.execute(
        "UPDATE users SET rating_sum = rating_sum + ?, rating_count = rating_count + 1 WHERE id = ?",
        (stars, target))
    return order_view(conn, uid, order_id)


# --------------------------------------------------------------------- admin

def _require_admin(conn, uid: int):
    actor = _user(conn, uid)
    if (actor["role"] or "USER") != "ADMIN":
        raise ServiceError("Faqat administrator uchun.", 403)
    return actor


def _admin_user(row) -> dict:
    return {
        "id": row["id"],
        "full_name": row["full_name"],
        "email": row["email"] or row["login"] or "",
        "username": row["username"],
        "role": row["role"] or "USER",
        "image": row["image"],
        "pro": pro_active(row),
        "pro_until": row["pro_until"],
        "region": row["region"],
        "rating": _avg(row["rating_sum"], row["rating_count"]),
        "rating_count": row["rating_count"],
        "created_at": row["created_at"],
    }


def admin_overview(conn, uid: int) -> dict:
    _require_admin(conn, uid)
    ts = now()
    users = conn.execute("SELECT * FROM users ORDER BY id DESC").fetchall()
    task_rows = conn.execute(TASK_VIEW_SQL + " ORDER BY t.id DESC", (ts,)).fetchall()
    order_rows = conn.execute(
        """SELECT o.*, t.title AS listing_title, t.kind AS kind,
                  c.full_name AS client_name, p.full_name AS performer_name
           FROM orders o JOIN tasks t ON t.id = o.task_id
           JOIN users c ON c.id = o.client_id
           JOIN users p ON p.id = o.performer_id
           ORDER BY (CASE o.status WHEN 'disputed' THEN 0
                       WHEN 'funded' THEN 1 WHEN 'in_progress' THEN 1 WHEN 'submitted' THEN 1
                       ELSE 3 END), o.id DESC""").fetchall()
    orders = [{
        "id": r["id"],
        "task_id": r["task_id"],
        "listing_title": r["listing_title"],
        "kind": r["kind"],
        "status": r["status"],
        "amount": r["amount"],
        "commission": r["commission"],
        "payout": r["payout"],
        "client": {"id": r["client_id"], "full_name": r["client_name"]},
        "performer": {"id": r["performer_id"], "full_name": r["performer_name"]},
        "created_at": r["created_at"],
        "updated_at": r["updated_at"],
        "can_release": r["status"] in ("submitted", "disputed"),
        "can_refund": r["status"] in ESCROW_ORDER_STATUSES,
    } for r in order_rows]
    listings = [{
        "id": r["id"],
        "title": r["title"],
        "kind": r["kind"],
        "status": r["status"],
        "region": r["region"],
        "budget": r["budget"],
        "author": {"id": r["owner_id"], "full_name": r["owner_name"]},
        "hidden": bool(r["hidden_by_admin"]),
        "view_count": r["view_count"] or 0,
        "response_count": r["response_count"] or 0,
        "created_at": r["created_at"],
    } for r in task_rows]
    audit_rows = conn.execute(
        """SELECT a.*, u.full_name AS actor_name FROM admin_audit a
           LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 100""").fetchall()
    audit = [{
        "id": r["id"], "action": r["action"], "target_type": r["target_type"],
        "target_id": r["target_id"], "target_label": r["target_label"],
        "actor_name": r["actor_name"] or "Administrator", "created_at": r["created_at"],
    } for r in audit_rows]
    pro_revenue = conn.execute(
        "SELECT COALESCE(SUM(-amount), 0) AS s FROM transactions WHERE kind IN ('pro','pro_subscription')"
    ).fetchone()["s"]
    stats = {
        "users": len(users),
        "pro_users": len([u for u in users if pro_active(u)]),
        "listings": len(listings),
        "open_listings": len([l for l in listings if l["status"] == "open" and not l["hidden"]]),
        "hidden_listings": len([l for l in listings if l["hidden"]]),
        "orders": len(orders),
        "active_orders": len([o for o in orders if o["status"] in ACTIVE_ORDER_STATUSES]),
        "disputes": len([o for o in orders if o["status"] == "disputed"]),
        "escrow_held": sum(o["amount"] for o in orders if o["status"] in ESCROW_ORDER_STATUSES),
        "gmv": sum(o["amount"] for o in orders if o["status"] == "completed"),
        "commission": sum(o["commission"] for o in orders if o["status"] == "completed"),
        "pro_revenue": pro_revenue,
    }
    return {
        "stats": stats,
        "orders": orders,
        "users": [_admin_user(u) for u in users],
        "listings": listings,
        "audit": audit,
    }


def admin_set_role(conn, uid: int, target_id: int, role: str) -> dict:
    _require_admin(conn, uid)
    role = str(role or "").upper()
    if role not in ("USER", "ADMIN"):
        raise ServiceError("Rol noto'g'ri.")
    target = _user(conn, target_id)
    if target["id"] == uid and role != "ADMIN":
        raise ServiceError("O'z administrator rolini olib tashlay olmaysiz.")
    if (target["role"] or "USER") != role:
        conn.execute("UPDATE users SET role = ? WHERE id = ?", (role, target_id))
        _audit(conn, uid, "USER_ROLE_SET", "USER", target_id, target["full_name"])
    return _admin_user(_user(conn, target_id))


def admin_set_pro(conn, uid: int, target_id: int, grant: bool) -> dict:
    _require_admin(conn, uid)
    target = _user(conn, target_id)
    if grant:
        base = datetime.now(timezone.utc)
        if target["pro_until"]:
            try:
                current = datetime.fromisoformat(target["pro_until"])
                if current > base:
                    base = current
            except ValueError:
                pass
        until = (base + timedelta(days=config.PRO_DAYS)).isoformat(timespec="seconds")
        conn.execute("UPDATE users SET pro_until = ? WHERE id = ?", (until, target_id))
        _audit(conn, uid, "USER_PRO_GRANTED", "USER", target_id, target["full_name"])
    else:
        conn.execute("UPDATE users SET pro_until = NULL WHERE id = ?", (target_id,))
        _audit(conn, uid, "USER_PRO_REVOKED", "USER", target_id, target["full_name"])
    return _admin_user(_user(conn, target_id))


def admin_set_hidden(conn, uid: int, task_id: int, hidden: bool) -> dict:
    _require_admin(conn, uid)
    task = _task(conn, task_id)
    conn.execute("UPDATE tasks SET hidden_by_admin = ? WHERE id = ?", (1 if hidden else 0, task_id))
    _audit(conn, uid, "LISTING_HIDDEN" if hidden else "LISTING_RESTORED", "LISTING", task_id, task["title"])
    return {"ok": True, "hidden": hidden}


def admin_release_order(conn, uid: int, order_id: int) -> dict:
    _require_admin(conn, uid)
    row = _order_row(conn, order_id)
    was_done = row["status"] == "completed"
    if not was_done:
        order_confirm(conn, uid, order_id)
        _audit(conn, uid, "ORDER_RELEASED", "ORDER", order_id, row["listing_title"])
    return {"ok": True}


def admin_refund_order(conn, uid: int, order_id: int) -> dict:
    _require_admin(conn, uid)
    row = _order_row(conn, order_id)
    was_refunded = row["status"] == "refunded"
    if not was_refunded:
        order_refund(conn, uid, order_id)
        _audit(conn, uid, "ORDER_REFUNDED", "ORDER", order_id, row["listing_title"])
    return {"ok": True}
