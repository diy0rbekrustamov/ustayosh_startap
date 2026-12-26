"""Demo ma'lumotlar bilan bazani to'ldirish: python seed.py"""
from ustayosh import config, service
from ustayosh.db import db, init_db


def main() -> None:
    init_db()
    with db() as conn:
        if conn.execute("SELECT COUNT(*) AS c FROM users").fetchone()["c"] > 0:
            print("Baza bo'sh emas. Seed o'tkazilmadi.")
            return

        aziz = service.demo_login(conn, "aziz")
        dilnoza = service.demo_login(conn, "dilnoza")
        sardor = service.demo_login(conn, "sardor")
        service.update_me(conn, aziz["id"], {
            "region": "Buxoro", "bio": "Kafe egasiman, ijtimoiy tarmoqlar uchun kontent kerak.",
            "skills": "Biznes, marketing",
        })
        service.update_me(conn, dilnoza["id"], {
            "region": "Buxoro", "bio": "SMM va matn yozish bilan shug'ullanaman. Ingliz tilini o'rgatyapman.",
            "skills": "SMM, Matn yozish, Ingliz tili",
        })
        service.update_me(conn, sardor["id"], {
            "region": "Toshkent", "bio": "Python dasturchi, talabalar uchun amaliy vazifalar qilaman.",
            "skills": "Python, Dasturlash, Video montaj",
        })

        # 1. Yakunlangan pullik ish (reyting va portfel uchun)
        t1 = service.create_task(conn, aziz["id"], {
            "kind": "paid", "title": "5 ta Instagram postga matn yozib berish",
            "description": "Kafe uchun 5 ta postga qisqa, jozibali matn kerak. 1 kun ichida.",
            "category": "Matn yozish", "region": "Buxoro", "budget": 50000,
        })
        service.respond(conn, dilnoza["id"], t1["id"], "Tajribam bor, 2 soatda tayyorlab beraman.")
        detail = service.task_detail(conn, aziz["id"], t1["id"])
        service.assign(conn, aziz["id"], t1["id"], detail["responses"][0]["id"])
        service.submit(conn, dilnoza["id"], t1["id"])
        service.complete(conn, aziz["id"], t1["id"], 5, "Juda sifatli va tez!")

        # 2. Ochiq e'lonlar
        service.create_task(conn, aziz["id"], {
            "kind": "paid", "title": "Yangi mahsulot uchun 3 ta foto suratga olish",
            "description": "Qishloq mahsulotlari uchun 3 ta mahsulot fotosi kerak. Telefon bilan bo'lsa ham mayli.",
            "category": "Foto va video", "region": "Buxoro", "budget": 80000,
        })
        service.create_task(conn, sardor["id"], {
            "kind": "paid", "title": "Talaba uchun 1 soatlik Python darsi (online)",
            "description": "Funksiyalar va ro'yxatlar mavzusida amaliy dars kerak. Zoom orqali.",
            "category": "Repetitorlik", "region": "Toshkent", "budget": 60000,
        })
        service.create_task(conn, dilnoza["id"], {
            "kind": "swap", "title": "Ingliz tilida speaking mashqi evaziga Python asoslari",
            "description": "Har hafta 2 marta 1 soat speaking qilamiz, evaziga Python asoslarini o'rgataman.",
            "category": "Dasturlash", "region": "Buxoro", "swap_offer": "Python asoslari (8 dars)",
        })
        service.create_task(conn, sardor["id"], {
            "kind": "paid", "title": "Mahalliy kafe uchun Instagram Reels montaj",
            "description": "3 ta qisqa video montaj qilish kerak. Materiallar tayyor.",
            "category": "Video montaj", "region": "Toshkent", "budget": 120000,
        })
        service.create_task(conn, aziz["id"], {
            "kind": "swap", "title": "Kiyim do'koni uchun logotip evaziga SMM reja",
            "description": "Kichik kiyim do'koni uchun logotip kerak. Evaziga 1 oylik SMM reja tuzib beraman.",
            "category": "Dizayn", "region": "Buxoro", "swap_offer": "1 oylik SMM kontent-reja",
        })

    print("Demo ma'lumotlar qo'shildi. Demo kirish ismlari: aziz, dilnoza, sardor")
    print(f"Har bir demo hisobda {config.SIGNUP_BONUS} so'm demo balans bor.")


if __name__ == "__main__":
    main()
