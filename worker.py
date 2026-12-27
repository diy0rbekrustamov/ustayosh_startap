"""Cloudflare Workers kirish nuqtasi.

Flask ilovasi (REST API + Telegram bot webhook) `ustayosh.server` dan olinadi.
Statik fayllar (`web/`) esa Workers Assets orqali beriladi.
"""
from workers import wsgi

from ustayosh.server import app

Default = wsgi.entrypoint(app)
