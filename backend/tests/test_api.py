from fastapi.testclient import TestClient
from app.main import app
from app.store import ORDERS

client = TestClient(app)

def test_health():
    assert client.get("/health").json()["status"] == "ok"

def test_extract_rejects_too_short_message():
    assert client.post("/api/v1/ai/extract-order", json={"message":"short"}).status_code == 422

def test_create_and_list_order():
    ORDERS.clear()
    payload = {"customer_name":"Demo Customer","product":"Cake","quantity":1,"unit_price":"1200","advance_payment":"200"}
    response = client.post("/api/v1/orders", json=payload)
    assert response.status_code == 201
    assert response.json()["outstanding"] == "1000"
    assert len(client.get("/api/v1/orders").json()) == 1
