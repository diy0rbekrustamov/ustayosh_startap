"""Telegram bot webhook: bot.py buyruqlari bilan bir xil, lekin HTTP orqali (Workers uchun)."""
import requests
from flask import jsonify, request

from . import config, service
from .db import db

HELP_TEXT = (
    "Buyruqlar:\n"
    "/start — boshlash va Mini App'ni ochish\n"
    "/tasks — oxirgi 5 ta e'lon\n"
    "/balance — hamyon balansi\n"
    "/pro — PRO obuna haqida\n"
    "/help — yordam\n\n"
    "E'lon joylash, taklif yuborish va baholash Mini App ichida bo'ladi."
)


def _money(amount: int) -> str:
    return f"{amount:,}".replace(",", " ") + " so'm"


def tg_api(method: str, payload: dict) -> dict:
    if not config.BOT_TOKEN:
        return {}
    try:
        r = requests.post(
            f"https://api.telegram.org/bot{config.BOT_TOKEN}/{method}",
            json=payload,
            timeout=10,
        )
        return r.json()
    except Exception:
        return {}


def app_keyboard() -> dict:
    url = config.WEBAPP_URL.rstrip("/") + "/"
    if url.startswith("https://"):
        button = {"text": "🚀 UstaYosh'ni ochish", "web_app": {"url": url}}
    else:
        # HTTPS bo'lmasa Telegram web_app tugmasini rad etadi; demo uchun oddiy havola.
        button = {"text": "🌐 Veb versiya (demo)", "url": url}
    return {"inline_keyboard": [[button]]}


def send(chat_id, text: str, keyboard: dict | None = None) -> None:
    payload = {"chat_id": chat_id, "text": text, "disable_web_page_preview": True}
    if keyboard:
        payload["reply_markup"] = keyboard
    tg_api("sendMessage", payload)


def _tg_user(tg_user: dict) -> dict:
    return {
        "id": tg_user.get("id"),
        "username": tg_user.get("username"),
        "first_name": tg_user.get("first_name") or "",
        "last_name": tg_user.get("last_name") or "",
    }


def _cmd_start(chat_id, tg_user: dict, ref: str | None) -> None:
    with db() as conn:
        row = service.get_or_create_tg(conn, tg_user, ref=ref)
        first_name = row["full_name"].split(" ")[0]
    text = (
        f"Salom, {first_name}! 👋\n\n"
        "UstaYosh — 16–30 yoshlar uchun tezkor mikrovazifalar va ko'nikma almashish platformasi.\n\n"
        "• «Ish bor» — pul evaziga kichik vazifalar\n"
        "• «Almashuv» — bilim evaziga bilim\n"
        "• Reyting, portfel va xavfsiz to'lov (escrow)\n\n"
        "Hammasi shu yerda — Mini App ichida. Boshlash uchun tugmani bosing 👇"
    )
    send(chat_id, text, app_keyboard())


def _cmd_balance(chat_id, tg_user: dict) -> None:
    with db() as conn:
        row = service.get_or_create_tg(conn, tg_user)
        pro = "PRO faol" if service.pro_active(row) else "PRO yo'q"
        text = (
            f"💰 Balansingiz: {_money(row['balance'])} (demo hamyon)\n"
            f"⭐ Reyting: {service.user_dict(row)['rating']} ({row['rating_count']} baho)\n"
            f"✅ Bajarilgan ishlar: {row['completed_count']}\n"
            f"👑 {pro}\n\n"
            f"Referal kodingiz: {row['ref_code']}\n"
            f"Do'stingizni taklif qilsangiz: {_money(config.REF_BONUS)} bonus."
        )
    send(chat_id, text)


def _cmd_tasks(chat_id) -> None:
    with db() as conn:
        tasks = service.list_tasks(conn, limit=5)
    if not tasks:
        send(chat_id, "Hozircha e'lonlar yo'q. Birinchi bo'lib e'lon joylang — Mini App'ni oching.")
        return
    lines = ["🔥 Eng yangi e'lonlar:\n"]
    for t in tasks:
        price = _money(t["budget"]) if t["kind"] == "paid" else "Almashuv"
        lines.append(f"#{t['id']} • {price}\n{t['title']}\n📍 {t['region']} · {t['category']}\n")
    lines.append("Batafsil ko'rish va taklif yuborish — Mini App ichida.")
    send(chat_id, "\n".join(lines))


def _cmd_pro(chat_id) -> None:
    send(
        chat_id,
        "👑 PRO-profil\n\n"
        f"Narxi: {_money(config.PRO_PRICE)} / {config.PRO_DAYS} kun.\n"
        "PRO bo'lsangiz, e'loningiz lentaning yuqori qismida turadi va ko'proq mijoz oladi.\n\n"
        "Mini App → Profil bo'limida faollashtirasiz.",
    )


def process_update(update: dict) -> None:
    message = update.get("message")
    if not message:
        return
    chat_id = (message.get("chat") or {}).get("id")
    tg_user = _tg_user(message.get("from") or {})
    if not chat_id or not tg_user["id"]:
        return
    text = (message.get("text") or "").strip()
    parts = text.split()
    cmd = parts[0].lower().split("@")[0] if parts else ""
    arg = parts[1] if len(parts) > 1 else None

    if cmd == "/start":
        _cmd_start(chat_id, tg_user, arg)
    elif cmd == "/help":
        send(chat_id, HELP_TEXT)
    elif cmd == "/balance":
        _cmd_balance(chat_id, tg_user)
    elif cmd == "/tasks":
        _cmd_tasks(chat_id)
    elif cmd == "/pro":
        _cmd_pro(chat_id)
    else:
        send(
            chat_id,
            "Mini App ichida e'lon joylash, taklif yuborish va ishni yakunlash mumkin. "
            "Boshlash uchun /start buyrug'ini yuboring.",
        )


def register_webhook(app) -> None:
    @app.post("/telegram/webhook")
    def telegram_webhook():
        if config.WEBHOOK_SECRET:
            got = request.headers.get("X-Telegram-Bot-Api-Secret-Token", "")
            if got != config.WEBHOOK_SECRET:
                return jsonify({"ok": False}), 403
        update = request.get_json(silent=True) or {}
        try:
            process_update(update)
        except Exception as exc:  # webhook Telegram'ga 500 qaytarmasin
            print("Webhook xatosi:", exc)
        return jsonify({"ok": True})
