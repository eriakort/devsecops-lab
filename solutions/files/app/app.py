"""ShopFast - a tiny online shop API (fixed version, see solutions/05)."""
import hmac
import ipaddress
import os
import re
import sqlite3
import subprocess

from flask import Flask, jsonify, request

from config import API_TOKEN, DB_PASSWORD

app = Flask(__name__)

# A hostname is letters, digits, dots and hyphens - nothing else.
HOSTNAME_RE = re.compile(r"^(?=.{1,253}$)[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$")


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


def valid_host(host):
    try:
        ipaddress.ip_address(host)
        return True
    except ValueError:
        return bool(HOSTNAME_RE.match(host))


@app.route("/health")
def health():
    return jsonify(status="ok")


@app.route("/products")
def products():
    q = request.args.get("q", "")
    conn = get_db()
    # Parameterised query: the database treats q as data, never as SQL
    rows = conn.execute(
        "SELECT id, name, price FROM products WHERE hidden = 0 AND name LIKE ?",
        ("%" + q + "%",),
    ).fetchall()
    return jsonify([{"id": r[0], "name": r[1], "price": r[2]} for r in rows])


@app.route("/ping")
def ping():
    host = request.args.get("host", "127.0.0.1")
    if not valid_host(host):
        return jsonify(error="invalid host"), 400
    # Argument list + no shell: host can never be interpreted as a command
    try:
        out = subprocess.run(["ping", "-c", "1", "--", host], capture_output=True, text=True, timeout=5)
    except subprocess.TimeoutExpired:
        return jsonify(error="ping timed out"), 504
    return jsonify(output=out.stdout + out.stderr)


# /debug/env removed: it exposed every environment variable, including secrets.


@app.route("/admin")
def admin():
    supplied = request.headers.get("X-Api-Token", "")
    if not API_TOKEN or not hmac.compare_digest(supplied, API_TOKEN):
        return jsonify(error="unauthorized"), 401
    return jsonify(message="welcome admin", db_password_set=bool(DB_PASSWORD))


if __name__ == "__main__":
    # Bind address comes from the environment: 127.0.0.1 by default (safe), and the
    # Dockerfile sets HOST=0.0.0.0 because inside a container the app must listen
    # on all interfaces to be reachable. (Semgrep flags a hard-coded 0.0.0.0.)
    app.run(host=os.environ.get("HOST", "127.0.0.1"), port=5000)
