"""UstaYosh Telegram boti (python-telegram-bot, long polling).

Ishga tushirish: python bot.py
Mini App havolasi .env dagi WEBAPP_URL dan olinadi (HTTPS bo'lishi kerak).
"""
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update, WebAppInfo
from telegram.ext import Application, CommandHandler, ContextTypes, MessageHandler, filters
import requests

from ustayosh import config, service
from ustayosh.db import db, init_db


def money(amount: int) -> str:
    return f"{amount:,}".replace(",", " ") + " so'm"


def app_keyboard() -> InlineKeyboardMarkup:
    url = config.WEBAPP_URL.rstrip("/") + "/"
    rows = []
    if url.startswith("https://"):
        rows.append([InlineKeyboardButton("🚀 UstaYosh'ni ochish", web_app=WebAppInfo(url=url))])
    else:
        # HTTPS bo'lmasa Telegram web_app tugmasini rad etadi; demo uchun oddiy havola.
        rows.append([InlineKeyboardButton("🌐 Veb versiya (demo)", url=url)])
    return InlineKeyboardMarkup(rows)


async def cmd_start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    u = update.effective_user
    ref = context.args[0] if context.args else None
    with db() as conn:
        row = service.get_or_create_tg(
            conn,
            {"id": u.id, "username": u.username, "first_name": u.first_name or "", "last_name": u.last_name or ""},
            ref=ref,
        )
        first_name = row["full_name"].split(" ")[0]
    text = (
        f"Salom, {first_name}! 👋\n\n"
        "UstaYosh — 16–30 yoshlar uchun tezkor mikrovazifalar va ko'nikma almashish platformasi.\n\n"
        "• «Ish bor» — pul evaziga kichik vazifalar\n"
        "• «Almashuv» — bilim evaziga bilim\n"
        "• Reyting, portfel va xavfsiz to'lov (escrow)\n\n"
        "Hammasi shu yerda — Mini App ichida. Boshlash uchun tugmani bosing 👇"
    )
    await update.message.reply_text(text, reply_markup=app_keyboard())


async def cmd_help(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    await update.message.reply_text(
        "Buyruqlar:\n"
        "/start — boshlash va Mini App'ni ochish\n"
        "/tasks — oxirgi 5 ta e'lon\n"
        "/balance — hamyon balansi\n"
        "/pro — PRO obuna haqida\n"
        "/help — yordam\n\n"
        "E'lon joylash, taklif yuborish va baholash Mini App ichida bo'ladi."
    )


async def cmd_balance(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    u = update.effective_user
    with db() as conn:
        row = service.get_or_create_tg(
            conn,
            {"id": u.id, "username": u.username, "first_name": u.first_name or "", "last_name": u.last_name or ""},
        )
        pro = "PRO faol" if service.pro_active(row) else "PRO yo'q"
        await update.message.reply_text(
            f"💰 Balansingiz: {money(row['balance'])} (demo hamyon)\n"
            f"⭐ Reyting: {service.user_dict(row)['rating']} ({row['rating_count']} baho)\n"
            f"✅ Bajarilgan ishlar: {row['completed_count']}\n"
            f"👑 {pro}\n\n"
            f"Referal kodingiz: {row['ref_code']}\n"
            f"Do'stingizni taklif qilsangiz: {money(config.REF_BONUS)} bonus."
        )


async def cmd_tasks(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    with db() as conn:
        tasks = service.list_tasks(conn, limit=5)
    if not tasks:
        await update.message.reply_text("Hozircha e'lonlar yo'q. Birinchi bo'lib e'lon joylang — Mini App'ni oching.")
        return
    lines = ["🔥 Eng yangi e'lonlar:\n"]
    for t in tasks:
        price = money(t["budget"]) if t["kind"] == "paid" else "Almashuv"
        lines.append(f"#{t['id']} • {price}\n{t['title']}\n📍 {t['region']} · {t['category']}\n")
    lines.append("Batafsil ko'rish va taklif yuborish — Mini App ichida.")
    await update.message.reply_text("\n".join(lines))


async def cmd_pro(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    await update.message.reply_text(
        "👑 PRO-profil\n\n"
        f"Narxi: {money(config.PRO_PRICE)} / {config.PRO_DAYS} kun.\n"
        "PRO bo'lsangiz, e'lonlaringiz lentaning yuqori qismida turadi va ko'proq mijoz oladi.\n\n"
        "Mini App → Profil bo'limida faollashtirasiz."
    )


async def on_text(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    await update.message.reply_text(
        "Mini App ichida e'lon joylash, taklif yuborish va ishni yakunlash mumkin. "
        "Boshlash uchun /start buyrug'ini yuboring."
    )


def setup_menu_button() -> None:
    """Chat menyusidagi tugmani Mini App qilib o'rnatadi (Telegramdagi «Menu» tugmasi)."""
    url = config.WEBAPP_URL.rstrip("/") + "/"
    if not url.startswith("https://"):
        return
    try:
        r = requests.post(
            f"https://api.telegram.org/bot{config.BOT_TOKEN}/setChatMenuButton",
            json={"menu_button": {"type": "web_app", "text": "UstaYosh", "web_app": {"url": url}}},
            timeout=10,
        )
        if r.ok:
            print("Mini App menyu tugmasi yangilandi:", url)
    except Exception as exc:  # tarmoq yo'q bo'lsa ham bot ishlayveradi
        print("Menyu tugmasini yangilab bo'lmadi:", exc)


def main() -> None:
    if not config.BOT_TOKEN:
        raise SystemExit("BOT_TOKEN topilmadi. .env fayliga BOT_TOKEN=... qo'ying.")
    init_db()
    setup_menu_button()
    app = Application.builder().token(config.BOT_TOKEN).build()
    app.add_handler(CommandHandler("start", cmd_start))
    app.add_handler(CommandHandler("help", cmd_help))
    app.add_handler(CommandHandler("balance", cmd_balance))
    app.add_handler(CommandHandler("tasks", cmd_tasks))
    app.add_handler(CommandHandler("pro", cmd_pro))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, on_text))
    print("Bot ishga tushdi (long polling). To'xtatish: Ctrl+C")
    app.run_polling(allowed_updates=Update.ALL_TYPES)


if __name__ == "__main__":
    main()
