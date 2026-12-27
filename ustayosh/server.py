"""UstaYosh veb-server: REST API va Web/Mini App fayllari (Flask)."""
from flask import Flask, jsonify, request, send_from_directory

from . import auth, config, service
from .db import db, init_db
from .service import ServiceError

app = Flask(__name__, static_folder=str(config.BASE_DIR / "web"), static_url_path="")
app.json.ensure_ascii = False
app.config["MAX_CONTENT_LENGTH"] = 1_000_000

_WORKER_ATTRS = ("BOT_TOKEN", "BOT_USERNAME", "WEBAPP_URL", "SECRET_KEY", "WEBHOOK_SECRET")


@app.before_request
def _apply_worker_env():
    """Cloudflare Workers'da sozlamalarni env bindinglardan oladi."""
    env = request.environ.get("workers.env")
    if env is None:
        return
    for attr in _WORKER_ATTRS:
        value = getattr(env, attr, None)
        if value:
            setattr(config, attr, str(value))


from .tg_bot import register_webhook  # noqa: E402

register_webhook(app)


def api_error(message: str, status: int = 400):
    return jsonify({"error": message}), status


@app.errorhandler(ServiceError)
def handle_service(e: ServiceError):
    return api_error(e.message, e.status)


@app.errorhandler(auth.AuthError)
def handle_auth(e: auth.AuthError):
    return api_error(str(e), 401)


def _json() -> dict:
    return request.get_json(silent=True) or {}


def current_uid() -> int:
    header = request.headers.get("Authorization", "")
    token = header[7:].strip() if header.startswith("Bearer ") else ""
    if not token:
        raise auth.AuthError("Avval tizimga kiring.")
    return auth.read_token(token)


# ------------------------------------------------------------------ meta/auth

@app.get("/")
def index():
    return send_from_directory(app.static_folder, "index.html")


@app.get("/api/health")
def health():
    return jsonify({"ok": True})


@app.get("/api/meta")
def meta():
    return jsonify({
        "regions": service.REGIONS,
        "categories": service.CATEGORIES,
        "commission_rate": config.COMMISSION_RATE,
        "pro_price": config.PRO_PRICE,
        "pro_days": config.PRO_DAYS,
        "signup_bonus": config.SIGNUP_BONUS,
        "ref_bonus": config.REF_BONUS,
        "min_budget": config.MIN_BUDGET,
        "max_budget": config.MAX_BUDGET,
        "bot_username": config.BOT_USERNAME,
    })


@app.post("/api/auth/telegram")
def auth_telegram():
    data = _json()
    tg_user = auth.validate_init_data(data.get("init_data", ""))
    with db() as conn:
        row = service.get_or_create_tg(conn, tg_user, ref=data.get("ref"))
        return jsonify({"token": auth.make_token(row["id"]), "user": service.user_dict(row)})


@app.post("/api/auth/demo")
def auth_demo():
    data = _json()
    with db() as conn:
        row = service.demo_login(conn, data.get("name", ""))
        return jsonify({"token": auth.make_token(row["id"]), "user": service.user_dict(row)})


# -------------------------------------------------------------------- profil

@app.get("/api/me")
def get_me():
    uid = current_uid()
    with db() as conn:
        return jsonify(service.user_dict(service._user(conn, uid)))


@app.patch("/api/me")
def patch_me():
    uid = current_uid()
    with db() as conn:
        return jsonify(service.user_dict(service.update_me(conn, uid, _json())))


@app.get("/api/wallet")
def get_wallet():
    uid = current_uid()
    with db() as conn:
        return jsonify(service.wallet(conn, uid))


@app.post("/api/wallet/topup")
def post_topup():
    uid = current_uid()
    with db() as conn:
        return jsonify(service.topup(conn, uid, _json().get("amount")))


@app.post("/api/pro")
def post_pro():
    uid = current_uid()
    with db() as conn:
        return jsonify({"user": service.buy_pro(conn, uid)})


@app.get("/api/users/<int:user_id>")
def get_user(user_id: int):
    current_uid()
    with db() as conn:
        return jsonify(service.profile(conn, user_id))


# ------------------------------------------------------------------ e'lonlar

@app.get("/api/tasks")
def get_tasks():
    args = request.args
    with db() as conn:
        tasks = service.list_tasks(
            conn,
            kind=args.get("kind") or None,
            region=args.get("region") or None,
            category=args.get("category") or None,
            q=(args.get("q") or "").strip() or None,
        )
    return jsonify({"tasks": tasks})


@app.post("/api/tasks")
def post_task():
    uid = current_uid()
    with db() as conn:
        return jsonify(service.create_task(conn, uid, _json()))


@app.get("/api/my-tasks")
def get_my_tasks():
    uid = current_uid()
    with db() as conn:
        return jsonify(service.my_tasks(conn, uid))


@app.get("/api/tasks/<int:task_id>")
def get_task(task_id: int):
    uid = current_uid()
    with db() as conn:
        return jsonify(service.task_detail(conn, uid, task_id))


@app.post("/api/tasks/<int:task_id>/respond")
def post_respond(task_id: int):
    uid = current_uid()
    with db() as conn:
        return jsonify(service.respond(conn, uid, task_id, _json().get("message")))


@app.post("/api/tasks/<int:task_id>/assign")
def post_assign(task_id: int):
    uid = current_uid()
    with db() as conn:
        return jsonify(service.assign(conn, uid, task_id, _json().get("response_id")))


@app.post("/api/tasks/<int:task_id>/submit")
def post_submit(task_id: int):
    uid = current_uid()
    with db() as conn:
        return jsonify(service.submit(conn, uid, task_id))


@app.post("/api/tasks/<int:task_id>/complete")
def post_complete(task_id: int):
    uid = current_uid()
    data = _json()
    with db() as conn:
        return jsonify(service.complete(conn, uid, task_id, data.get("stars"), data.get("comment", "")))


@app.post("/api/tasks/<int:task_id>/cancel")
def post_cancel(task_id: int):
    uid = current_uid()
    with db() as conn:
        return jsonify(service.cancel(conn, uid, task_id))


def main() -> None:
    init_db()
    print(f"UstaYosh server: http://127.0.0.1:{config.PORT}")
    app.run(host="127.0.0.1", port=config.PORT, debug=False, threaded=True)


if __name__ == "__main__":
    main()
