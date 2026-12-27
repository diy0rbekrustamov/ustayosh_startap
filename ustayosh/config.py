"""UstaYosh sozlamalari (.env faylidan o'qiladi)."""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _load_env() -> None:
    env_file = BASE_DIR / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_env()

BOT_TOKEN = os.environ.get("BOT_TOKEN", "").strip()
BOT_USERNAME = os.environ.get("BOT_USERNAME", "").strip()
# Mini App uchun HTTPS manzil (masalan ngrok yoki domen).
WEBAPP_URL = os.environ.get("WEBAPP_URL", "http://127.0.0.1:8000").rstrip("/")
SECRET_KEY = os.environ.get("SECRET_KEY", "dev-secret-buni-almashtiring")
WEBHOOK_SECRET = os.environ.get("WEBHOOK_SECRET", "").strip()
DB_PATH = os.environ.get("DB_PATH", str(BASE_DIR / "ustayosh.db"))
try:
    PORT = int(os.environ.get("PORT", "8000"))
except ValueError:
    PORT = 8000
if PORT <= 0:
    PORT = 8000

COMMISSION_RATE = 0.10          # har bir pullik ishdan 10% komissiya
PRO_PRICE = 29000               # PRO obuna narxi (so'm / oy)
PRO_DAYS = 30
SIGNUP_BONUS = 300000           # demo hamyon boshlang'ich balansi
REF_BONUS = 5000                # do'st taklif qilgani uchun bonus
MIN_BUDGET = 5000
MAX_BUDGET = 10_000_000
