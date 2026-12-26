# UstaYosh — Telegram bot + Web App (Mini App)

16–30 yoshlar uchun tezkor mikrovazifalar va ko'nikma almashish platformasi (MVP).

- **Bot:** Python + `python-telegram-bot` (long polling). Buyruqlar: `/start`, `/tasks`, `/balance`, `/pro`, `/help`.
- **Web App / Telegram Mini App:** Flask REST API + bitta sahifali mobil interfeys (`web/`).
- **Baza:** SQLite (`ustayosh.db`), alohida server talab qilinmaydi.

> Eslatma: loyiha hujjatida Aiogram yozilgan edi. Bu kompyuterda `python-telegram-bot` o'rnatilgan bo'lgani uchun bot shunda yozildi. Ikkalasi ham bir xil Telegram Bot API bilan ishlaydi; keyin Aiogramga almashtirish oson.

## Nima qila oladi (MVP)

| Hujjat talabi | Kodda holati |
| --- | --- |
| Tezkor e'lonlar lentasi: «Ish bor» va «Almashuv» | ✅ `GET /api/tasks`, lentada tur va filtrlar |
| Reyting va portfel (1–5 yulduz, sharh) | ✅ `POST /api/tasks/<id>/complete`, profilda portfel va baholar |
| Xavfsiz to'lov (Escrow) | ✅ buyurtmachi balansi band qilinadi, tasdiqlangach ijrochiga 90% o'tadi, 10% komissiya |
| Hududiy filtr (shahar bo'yicha) | ✅ 13 hudud ro'yxati, lentada filtr |
| Komissiya 10% | ✅ `COMMISSION_RATE` (`ustayosh/config.py`) |
| PRO-profil obunasi (29 000 so'm/oy) | ✅ PRO e'lonlari lentada birinchi turadi |
| Referal tizimi | ✅ botda `/start KOD` — taklif qilganga 5 000 so'm bonus |
| Click / Payme | ⏳ Hozircha demo hamyon: `POST /api/wallet/topup`. Haqiqiy to'lov joyi `ustayosh/service.py` dagi `topup()` funksiyasi |

## Ishga tushirish

Kerak: Python 3.10+.

> Muhim: bu kompyuterda cmd'da `python` buyrug'i ishlamaydi (Windows do'konini ochadi).
> Shuning uchun `start_server.bat` va `start_bot.bat` fayllarini ikki marta bosing — ular to'g'ri Python'ni o'zi topadi.
> Qo'lda ishga tushirish uchun: `%LOCALAPPDATA%\Python\bin\python.exe run_server.py`

```bash
# 1. Kutubxonalar (bu kompyuterda allaqachon bor)
pip install -r requirements.txt

# 2. Sozlamalar: .env.example dan .env nusxa oling va .env ni to'ldiring
#    BOT_TOKEN, WEBAPP_URL, SECRET_KEY, BOT_USERNAME
#    Token faqat .env faylida turishi kerak — .env.example ni tahrirlamang.

# 3. Demo ma'lumot (ixtiyoriy): aziz, dilnoza, sardor hisoblari va 5 ta e'lon
python seed.py

# 4. Veb-serverni ishga tushirish (yoki start_server.bat ni bosing)
python run_server.py      # http://127.0.0.1:8000

# 5. Botni boshqa oynada ishga tushirish (yoki start_bot.bat ni bosing)
python bot.py
```

Brauzerda ochish: `http://127.0.0.1:8000` → ism kiritib **demo rejimda** kirish.
(Saytda bo'sh ism kiritilganda yangi demo hisob ochiladi, 300 000 so'm demo balans bilan.)

## Telegram Mini App qilish

1. [@BotFather](https://t.me/BotFather) → `/newbot` → tokenni `.env` dagi `BOT_TOKEN` ga yozing.
2. Internetdagi HTTPS manzil kerak. `start_tunnel.bat` faylini bosing (Cloudflare tunnel, hisob kerak emas).
   Chiqqan `https://...trycloudflare.com` manzilni `.env` dagi `WEBAPP_URL` ga yozing.
   (ngrok ham bo'ladi, lekin bepul ngrok Telegram ichida «You are about to visit» ogohlantirish sahifasini ko'rsatadi — shuning uchun Cloudflare tunnel tavsiya qilinadi.)
3. `start_server.bat` va `start_bot.bat` ni qayta ishga tushiring. Bot ishga tushganda Telegram menyu tugmasini (Menu) avtomatik Mini App qilib o'rnatadi.
4. Telegramda botga `/start` yuboring → «🚀 UstaYosh'ni ochish» tugmasi chiqadi. Tugma yoki chatdagi Menu tugmasi Mini App'ni ochadi.
5. Mini App ichida foydalanuvchi Telegram `initData` orqali avtomatik kiradi — server imzoni `BOT_TOKEN` bilan tekshiradi (`ustayosh/auth.py`). Ism so'ralmaydi.
6. `BOT_USERNAME` ni `.env` ga yozsangiz, profilda referal havolasi `t.me/BOT?start=KOD` ko'rinadi.

> Cloudflare tunnel bepul va vaqtinchalik: har ishga tushganda manzil o'zgaradi. Manzil o'zgarsa, `.env` dagi `WEBAPP_URL` ni yangilab, server va botni qayta ishga tushiring.

## Qanday ishlaydi

1. **Kirish.** Mini App Telegramdan `initData` yuboradi → server imzoni tekshiradi va yangi hisob ochadi (yoki mavjudini topadi). Vebda esa ism bilan demo kirish bor. Kirgach server 30 kunlik token beradi.
2. **E'lon.** Foydalanuvchi «E'lon» bo'limida tur tanlaydi:
   - «Ish bor»: byudjet yoziladi. Byudjet hamyondan yechiladi va **escrowda** turadi (tranzaksiya yoziladi). Pul yetmasa, e'lon rad etiladi.
   - «Almashuv»: pul yo'q, evaziga nima berishini yozadi.
3. **Taklif.** Boshqa foydalanuvchi e'lonni ochib, taklif yuboradi. Egasiga Telegramdan xabar boradi (bot tokeni sozlangan bo'lsa).
4. **Tanlash.** Ega takliflardan birini «Tanlash» bilan tanlaydi. Boshqa takliflar rad etiladi, ish «Band» bo'ladi, ijrochiga xabar boradi.
5. **Topshirish.** Ijrochi ishni tugatib «Ishni topshirdim» bosadi → ega tekshiradi.
6. **Tasdiqlash va baho.** Ega 1–5 yulduz va izoh qoldiradi. Shunda:
   - pullik ishda ijrochiga byudjetning 90% o'tadi (10% komissiya),
   - ijrochining reytingi va bajarilgan ishlar soni yangilanadi,
   - ish portfelga qo'shiladi.
7. **Bekor qilish.** Ega ishni topshirilguncha bekor qila oladi. Pullik bo'lsa, escrowdagi pul hamyonga qaytadi.
8. **PRO.** Profilda 29 000 so'mga 30 kunlik PRO olinadi. PRO foydalanuvchining e'lonlari lenta boshida turadi.
9. **Referal.** Botga `/start KOD` bilan kelgan yangi foydalanuvchi uchun taklif qilgan odam 5 000 so'm bonus oladi.
10. **Demo to'ldirish.** Profil → Hamyon bo'limida +50 000 / +100 000 / +300 000 so'm tugmalari bor. Bu demo pul.

## Fayllar

```
bot.py                  Telegram bot (buyruqlar, Mini App tugmasi, xabarlar)
run_server.py           Flask serverni ishga tushirish
seed.py                 Demo ma'lumotlar
requirements.txt        Kutubxonalar
.env.example            Sozlamalar namunasi
ustayosh/
  config.py             .env o'qish, narxlar, komissiya
  db.py                 SQLite sxemasi (users, tasks, responses, reviews, transactions)
  auth.py               Token va Telegram initData tekshiruvi
  service.py            Biznes logika: escrow, reyting, PRO, referal
  server.py             REST API + web fayllar
web/
  index.html            Mini App tuzilishi
  styles.css            Dizayn
  app.js                Interfeys logikasi (vanilla JS)
```

## API (qisqacha)

Barcha `/api/...` javoblari JSON. Kirish kerak bo'lgan joyda `Authorization: Bearer <token>`.

| Metod va yo'l | Vazifasi |
| --- | --- |
| `GET /api/meta` | Hududlar, yo'nalishlar, narxlar |
| `POST /api/auth/telegram` | `{init_data}` → token |
| `POST /api/auth/demo` | `{name}` → demo token |
| `GET /api/me`, `PATCH /api/me` | Profilni olish / tahrirlash |
| `GET /api/wallet`, `POST /api/wallet/topup` | Hamyon, demo to'ldirish |
| `POST /api/pro` | PRO olish |
| `GET /api/tasks` | Lenta: `kind`, `region`, `category`, `q` filtrlari |
| `POST /api/tasks` | Yangi e'lon |
| `GET /api/tasks/<id>` | E'lon tafsiloti, takliflar, tugmalar |
| `POST /api/tasks/<id>/respond` | Taklif yuborish |
| `POST /api/tasks/<id>/assign` | Ijrochini tanlash |
| `POST /api/tasks/<id>/submit` | Ishni topshirish |
| `POST /api/tasks/<id>/complete` | Tasdiqlash + `{stars, comment}` |
| `POST /api/tasks/<id>/cancel` | Bekor qilish va pulni qaytarish |
| `GET /api/my-tasks` | Mening e'lonlarim va bajarayotgan ishlarim |
| `GET /api/users/<id>` | Ommaviy profil: portfel, baholar |

## Click / Payme ulash (keyingi bosqich)

1. `ustayosh/service.py` dagi `topup()` — pul tushganda balansni oshiradi. Click/Payme `Prepare`/`Complete` so'rovlarida shu funksiyani chaqiring.
2. Yechib olish uchun `payout` tranzaksiyasidan keyin to'lov tizimi API siga so'rov yuboring.
3. `config.py` dagi `SECRET_KEY` va `BOT_TOKEN` ni hech kimga bermang, `.env` faylni gitga qo'shmang.
