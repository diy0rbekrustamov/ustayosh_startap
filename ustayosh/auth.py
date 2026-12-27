"""Kirish tokenlari va Telegram initData tekshiruvi."""
import hashlib
import hmac
import json
import time
from urllib.parse import parse_qsl

from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

from . import config


class AuthError(Exception):
    pass


_serializer = None
_serializer_key = None


def _ser() -> URLSafeTimedSerializer:
    """SECRET_KEY o'zgarsa (masalan, Worker muhitida) serializerni qayta yaratadi."""
    global _serializer, _serializer_key
    if _serializer is None or _serializer_key != config.SECRET_KEY:
        _serializer = URLSafeTimedSerializer(config.SECRET_KEY, salt="ustayosh")
        _serializer_key = config.SECRET_KEY
    return _serializer


def make_token(user_id: int) -> str:
    return _ser().dumps({"uid": user_id})


def read_token(token: str) -> int:
    try:
        data = _ser().loads(token, max_age=60 * 60 * 24 * 30)
    except (BadSignature, SignatureExpired):
        raise AuthError("Sessiya eskirgan. Qayta kiring.")
    return int(data["uid"])


def validate_init_data(init_data: str, bot_token: str = "", max_age: int = 86400) -> dict:
    """Telegram Mini App initData imzosini tekshiradi va user ma'lumotini qaytaradi."""
    bot_token = bot_token or config.BOT_TOKEN
    if not bot_token:
        raise AuthError("BOT_TOKEN sozlanmagan.")
    if not init_data:
        raise AuthError("initData bo'sh.")
    pairs = dict(parse_qsl(init_data, keep_blank_values=True))
    got_hash = pairs.pop("hash", "")
    if not got_hash or "user" not in pairs:
        raise AuthError("initData noto'g'ri.")
    check_string = "\n".join(f"{k}={v}" for k, v in sorted(pairs.items()))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    calc_hash = hmac.new(secret, check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(calc_hash, got_hash):
        raise AuthError("initData imzosi mos emas.")
    try:
        auth_date = int(pairs.get("auth_date", "0"))
    except ValueError:
        auth_date = 0
    if max_age and time.time() - auth_date > max_age:
        raise AuthError("initData eskirgan.")
    return json.loads(pairs["user"])
