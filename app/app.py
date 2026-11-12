"""ShopFast - a tiny online shop API.

WARNING: This application is INTENTIONALLY VULNERABLE.
It exists only for the DevSecOps practice lab. Never deploy it anywhere real.
"""
import os
import sqlite3
import subprocess

from flask import Flask, jsonify, request

from config import API_TOKEN, DB_PASSWORD

app = Flask(__name__)


def get_db():
    conn = sqlite3.connect(":memory:")
    conn.execute("CREATE TABLE products (id INTEGER, name TEXT, price REAL, hidden INTEGER)")
    conn.executemany(
        "INSERT INTO products VALUES (?, ?, ?, ?)",
        [
            (1, "Coffee mug", 9.99, 0),
            (2, "T-shirt", 19.99, 0),
            (3, "Sticker pack", 4.99, 0),
            (4, "INTERNAL - staff discount voucher", 0.0, 1),
        ],
    )
    return conn


@app.route("/health")
def health():
    return jsonify(status="ok")


@app.route("/products")
def products():
    q = request.args.get("q", "")
    conn = get_db()
    # Search visible products by name
    sql = "SELECT id, name, price FROM products WHERE hidden = 0 AND name LIKE '%" + q + "%'"
    rows = conn.execute(sql).fetchall()
    return jsonify([{"id": r[0], "name": r[1], "price": r[2]} for r in rows])


@app.route("/ping")
def ping():
    # Ops team uses this to check connectivity to a supplier host
    host = request.args.get("host", "127.0.0.1")
    out = subprocess.run("ping -c 1 " + host, shell=True, capture_output=True, text=True)
    return jsonify(output=out.stdout + out.stderr)


@app.route("/debug/env")
def debug_env():
    # "Temporary" endpoint a developer added while troubleshooting
    return jsonify(dict(os.environ))


@app.route("/admin")
def admin():
    if request.headers.get("X-Api-Token") != API_TOKEN:
        return jsonify(error="unauthorized"), 401
    return jsonify(message="welcome admin", db_password_set=bool(DB_PASSWORD))


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
