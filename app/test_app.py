"""Functional tests. Your security fixes must keep these passing."""
import pytest

from app import app


@pytest.fixture
def client():
    app.config["TESTING"] = True
    return app.test_client()


def test_health(client):
    assert client.get("/health").get_json() == {"status": "ok"}


def test_search_finds_products(client):
    names = [p["name"] for p in client.get("/products?q=mug").get_json()]
    assert names == ["Coffee mug"]


def test_search_empty_returns_visible_only(client):
    assert len(client.get("/products").get_json()) == 3


def test_admin_requires_token(client):
    assert client.get("/admin").status_code == 401
