import pytest
from fastapi.testclient import TestClient
import app.store as store
import app.auth as auth
import app.main as main_module
from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def isolate_test_workspace(tmp_path, monkeypatch):
    """Keep API tests away from a developer's real SQLite workspace."""
    monkeypatch.setattr(store, "DB_PATH", tmp_path / "test-workspace.db")
    monkeypatch.setattr(auth, "AUTH_DB", tmp_path / "accounts.db")
    monkeypatch.setattr(main_module, "workspace_path", lambda user_id: tmp_path / "workspaces" / (user_id + ".db"))
    client.headers.clear()
    account = client.post("/api/v1/auth/register", json={"email": "owner@example.com", "password": "correct-horse-battery"})
    assert account.status_code == 200
    client.headers["Authorization"] = "Bearer " + account.json()["access_token"]
    yield
    client.headers.clear()


def test_health():
    assert client.get("/health").json()["status"] == "ok"


def test_extract_rejects_too_short_message():
    assert client.post("/api/v1/ai/extract-order", json={"message": "short"}).status_code == 422


def test_create_and_list_order():
    payload = {"customer_name": "Demo Customer", "product": "Cake", "quantity": 1, "unit_price": "1200", "advance_payment": "200"}
    response = client.post("/api/v1/orders", json=payload)
    assert response.status_code == 201
    assert response.json()["outstanding"] == "1000"
    assert response.json()["items"][0]["product"] == "Cake"
    assert len(client.get("/api/v1/orders").json()) == 1


def test_order_status_workflow_and_rejects_invalid_status():
    payload = {"customer_name": "Status Customer", "product": "Cake", "unit_price": "500"}
    created = client.post("/api/v1/orders", json=payload)
    assert created.status_code == 201
    order_id = created.json()["id"]

    for status in ["confirmed", "in_progress", "ready", "delivered"]:
        response = client.patch(f"/api/v1/orders/{order_id}/status", json={"status": status})
        assert response.status_code == 200
        assert response.json()["status"] == status

    invalid = client.patch(f"/api/v1/orders/{order_id}/status", json={"status": "shipped"})
    assert invalid.status_code == 422


def test_create_multi_item_order_and_delete():
    payload = {
        "customer_name": "Priya",
        "delivery_date": "Friday",
        "items": [
            {"product": "Chocolate cakes", "quantity": 2, "line_total": "1200"},
            {"product": "Cupcakes", "quantity": 12, "line_total": "480"},
        ],
        "advance_payment": "500",
        "customisation": "Eggless",
        "raw_message": "Original customer message",
    }
    response = client.post("/api/v1/orders", json=payload)
    assert response.status_code == 201
    order = response.json()
    assert len(order["items"]) == 2
    assert order["total"] == "1680"
    assert order["amount_paid"] == "500"
    assert order["outstanding"] == "1180"
    assert order["delivery_date"] == "Friday"

    deleted = client.delete(f"/api/v1/orders/{order['id']}")
    assert deleted.status_code == 204
    assert client.get("/api/v1/orders").json() == []


def test_rejects_advance_greater_than_order_total():
    response = client.post("/api/v1/orders", json={
        "customer_name": "Test", "items": [{"product": "Cake", "quantity": 1, "line_total": "500"}],
        "advance_payment": "600"
    })
    assert response.status_code == 422


def test_demo_workspace_loads_24_labelled_fictional_orders():
    response = client.post("/api/v1/demo/load")
    assert response.status_code == 200
    orders = response.json()
    assert len(orders) == 24
    assert all(order["is_demo"] is True for order in orders)
    assert len({order["order_number"] for order in orders}) == 24
    assert {order["status"] for order in orders} == {"pending", "confirmed", "in_progress", "ready", "delivered"}
    assert all(float(order["total"]) >= float(order["amount_paid"]) for order in orders)


def test_demo_workspace_does_not_overwrite_existing_orders():
    client.post("/api/v1/orders", json={"customer_name": "Existing", "product": "Cake", "unit_price": "500"})
    response = client.post("/api/v1/demo/load")
    assert response.status_code == 409
    assert len(client.get("/api/v1/orders").json()) == 1



def test_collect_payment_updates_paid_and_outstanding_balances():
    created = client.post("/api/v1/orders", json={
        "customer_name": "Payment Customer",
        "items": [{"product": "Cake", "quantity": 1, "line_total": "1000"}],
        "advance_payment": "200"
    })
    order_id = created.json()["id"]

    payment = client.post(f"/api/v1/orders/{order_id}/payments", json={"amount": "300"})
    assert payment.status_code == 200
    assert payment.json()["amount_paid"] == "500"
    assert payment.json()["outstanding"] == "500"
    assert payment.json()["payment_status"] == "partially_paid"

    final_payment = client.post(f"/api/v1/orders/{order_id}/payments", json={"amount": "500"})
    assert final_payment.status_code == 200
    assert final_payment.json()["amount_paid"] == "1000"
    assert final_payment.json()["outstanding"] == "0"
    assert final_payment.json()["payment_status"] == "paid"


def test_payment_cannot_exceed_outstanding_balance():
    created = client.post("/api/v1/orders", json={
        "customer_name": "Overpayment Customer",
        "items": [{"product": "Cake", "quantity": 1, "line_total": "1000"}],
        "advance_payment": "200"
    })
    order_id = created.json()["id"]
    response = client.post(f"/api/v1/orders/{order_id}/payments", json={"amount": "801"})
    assert response.status_code == 422
    current = client.get("/api/v1/orders").json()[0]
    assert current["amount_paid"] == "200"
    assert current["outstanding"] == "800"


def test_payment_history_records_advance_and_later_collections():
    created = client.post("/api/v1/orders", json={
        "customer_name": "History Customer",
        "items": [{"product": "Cake", "quantity": 1, "line_total": "1000"}],
        "advance_payment": "200"
    })
    order_id = created.json()["id"]
    initial = created.json()["payments"]
    assert len(initial) == 1
    assert initial[0]["amount"] == "200"
    assert initial[0]["method"] == "Advance"

    response = client.post(f"/api/v1/orders/{order_id}/payments", json={
        "amount": "300", "method": "UPI", "note": "Paid at pickup"
    })
    assert response.status_code == 200
    history = response.json()["payments"]
    assert len(history) == 2
    assert history[1]["amount"] == "300"
    assert history[1]["method"] == "UPI"
    assert history[1]["note"] == "Paid at pickup"


def test_demo_orders_include_payment_history_for_simulated_advances():
    response = client.post("/api/v1/demo/load")
    assert response.status_code == 200
    for order in response.json():
        if float(order["amount_paid"]) > 0:
            assert sum(float(payment["amount"]) for payment in order["payments"]) == float(order["amount_paid"])


def test_operational_alerts_flag_overdue_delivery_and_open_balance():
    from datetime import date, timedelta
    created = client.post("/api/v1/orders", json={
        "customer_name": "Alert Customer",
        "items": [{"product": "Cake", "quantity": 1, "line_total": "1200"}],
        "delivery_date": (date.today() - timedelta(days=2)).isoformat(),
        "advance_payment": "200"
    })
    assert created.status_code == 201
    alerts = client.get("/api/v1/alerts")
    assert alerts.status_code == 200
    codes = {alert["code"] for alert in alerts.json()}
    assert "delivery_overdue" in codes
    assert "payment_due" in codes
    overdue = next(alert for alert in alerts.json() if alert["code"] == "delivery_overdue")
    assert overdue["severity"] == "high"
    assert overdue["order_number"] == created.json()["order_number"]


def test_operational_alerts_resolve_after_delivery_and_full_payment():
    from datetime import date, timedelta
    created = client.post("/api/v1/orders", json={
        "customer_name": "Resolved Alert Customer",
        "items": [{"product": "Cake", "quantity": 1, "line_total": "1000"}],
        "delivery_date": (date.today() - timedelta(days=1)).isoformat()
    })
    order_id = created.json()["id"]
    client.patch(f"/api/v1/orders/{order_id}/status", json={"status": "delivered"})
    client.post(f"/api/v1/orders/{order_id}/payments", json={"amount": "1000"})
    assert client.get("/api/v1/alerts").json() == []


def test_sqlite_store_restores_order_and_payment_history(tmp_path):
    from app.store import load_orders, save_orders
    from decimal import Decimal
    from datetime import datetime, timezone

    sample = [{
        "id": "persist-1",
        "order_number": "OF-PERSIST-1",
        "customer_name": "Persistence Customer",
        "customer_phone": None,
        "product": "Cake",
        "quantity": 1,
        "unit_price": Decimal("1200"),
        "items": [{"product": "Cake", "quantity": 1, "line_total": Decimal("1200")}],
        "total": Decimal("1200"),
        "amount_paid": Decimal("300"),
        "outstanding": Decimal("900"),
        "payments": [{
            "id": "payment-1", "amount": Decimal("300"), "method": "UPI",
            "note": "Advance", "received_at": datetime.now(timezone.utc)
        }],
        "payment_status": "partially_paid",
        "status": "confirmed",
        "delivery_location": None,
        "delivery_date": "2030-01-01",
        "customisation": None,
        "created_at": datetime.now(timezone.utc),
        "raw_message": None,
    }]
    database = tmp_path / "test-orderflow.db"
    save_orders(sample, database)
    restored = load_orders(database)
    assert len(restored) == 1
    assert restored[0]["id"] == "persist-1"
    assert restored[0]["total"] == Decimal("1200")
    assert restored[0]["outstanding"] == Decimal("900")
    assert restored[0]["payments"][0]["amount"] == Decimal("300")
    assert restored[0]["payments"][0]["method"] == "UPI"



def test_order_numbers_are_not_reused_after_deletion():
    first = client.post("/api/v1/orders", json={
        "customer_name": "First", "product": "Cake", "unit_price": "500"
    })
    assert first.status_code == 201
    first_number = first.json()["order_number"]
    assert client.delete(f"/api/v1/orders/{first.json()['id']}").status_code == 204

    second = client.post("/api/v1/orders", json={
        "customer_name": "Second", "product": "Cake", "unit_price": "600"
    })
    assert second.status_code == 201
    assert second.json()["order_number"] != first_number
    assert second.json()["order_number"] == "OF-1002"


def test_dashboard_reports_order_value_without_inventing_profit():
    created = client.post("/api/v1/orders", json={
        "customer_name": "Dashboard Customer",
        "items": [{"product": "Cake", "quantity": 1, "line_total": "1000"}],
        "advance_payment": "250",
    })
    assert created.status_code == 201
    summary = client.get("/api/v1/dashboard/summary")
    assert summary.status_code == 200
    assert summary.json()["order_value"] == "1000"
    assert summary.json()["outstanding"] == "750"
    assert "estimated_profit" not in summary.json()


def test_order_creation_rejects_invalid_quantities_and_negative_prices():
    invalid_quantity = client.post("/api/v1/orders", json={
        "customer_name": "Invalid Quantity",
        "items": [{"product": "Cake", "quantity": 0, "line_total": "500"}],
    })
    negative_price = client.post("/api/v1/orders", json={
        "customer_name": "Negative Price",
        "items": [{"product": "Cake", "quantity": 1, "line_total": "-1"}],
    })
    assert invalid_quantity.status_code == 422
    assert negative_price.status_code == 422



def test_accounts_have_isolated_order_workspaces():
    first = client.post("/api/v1/orders", json={
        "customer_name": "Private Customer", "product": "Cake", "unit_price": "500"
    })
    assert first.status_code == 201
    first_order_id = first.json()["id"]

    second_client = TestClient(app)
    second = second_client.post("/api/v1/auth/register", json={
        "email": "second@example.com", "password": "another-secure-password"
    })
    assert second.status_code == 200
    second_client.headers["Authorization"] = "Bearer " + second.json()["access_token"]

    assert second_client.get("/api/v1/orders").json() == []
    assert second_client.patch(
        f"/api/v1/orders/{first_order_id}/status", json={"status": "delivered"}
    ).status_code == 404
    assert second_client.delete(f"/api/v1/orders/{first_order_id}").status_code == 404
    assert len(client.get("/api/v1/orders").json()) == 1


def test_protected_order_endpoints_reject_missing_authentication():
    anonymous = TestClient(app)
    assert anonymous.get("/api/v1/orders").status_code == 401
    assert anonymous.post("/api/v1/demo/load").status_code == 401


def test_registration_rejects_weak_password_and_duplicate_email():
    weak = client.post("/api/v1/auth/register", json={
        "email": "weak@example.com", "password": "short"
    })
    duplicate = client.post("/api/v1/auth/register", json={
        "email": "owner@example.com", "password": "another-secure-password"
    })
    assert weak.status_code == 422
    assert duplicate.status_code == 409
