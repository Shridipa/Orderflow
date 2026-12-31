import json
import sqlite3
from datetime import datetime
from decimal import Decimal
from pathlib import Path
from typing import Any

from .schemas import DashboardSummary

DB_PATH = Path(__file__).resolve().parents[1] / "orderflow.db"
ORDERS: list[dict] = []


def _connect(path: str | Path | None = None) -> sqlite3.Connection:
    db_path = Path(path) if path else DB_PATH
    db_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(db_path)
    connection.execute("CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, payload TEXT NOT NULL)")
    return connection


def _json_default(value: Any):
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, datetime):
        return value.isoformat()
    raise TypeError(f"Unsupported value for order storage: {type(value).__name__}")


def _restore_order(payload: dict) -> dict:
    for key in ("total", "amount_paid", "outstanding", "unit_price"):
        if payload.get(key) is not None:
            payload[key] = Decimal(str(payload[key]))
    for item in payload.get("items", []):
        item["line_total"] = Decimal(str(item["line_total"]))
    for payment in payload.get("payments", []):
        payment["amount"] = Decimal(str(payment["amount"]))
        if payment.get("received_at"):
            payment["received_at"] = datetime.fromisoformat(payment["received_at"])
    if payload.get("created_at"):
        payload["created_at"] = datetime.fromisoformat(payload["created_at"])
    return payload


def load_orders(path: str | Path | None = None) -> list[dict]:
    with _connect(path) as connection:
        rows = connection.execute("SELECT payload FROM orders ORDER BY rowid").fetchall()
    return [_restore_order(json.loads(row[0])) for row in rows]


def save_orders(orders: list[dict] | None = None, path: str | Path | None = None) -> None:
    current_orders = ORDERS if orders is None else orders
    with _connect(path) as connection:
        connection.execute("DELETE FROM orders")
        connection.executemany(
            "INSERT INTO orders (id, payload) VALUES (?, ?)",
            [(order["id"], json.dumps(order, default=_json_default)) for order in current_orders],
        )


def next_order_number() -> str:
    """Return the next human-readable number without reusing deleted numbers."""
    used_numbers = []
    for order in ORDERS:
        number = str(order.get("order_number", ""))
        if number.startswith("OF-") and number[3:].isdigit():
            used_numbers.append(int(number[3:]))
    return f"OF-{max(used_numbers, default=1000) + 1}"


def dashboard() -> DashboardSummary:
    order_value = sum((o["total"] for o in ORDERS), Decimal("0"))
    outstanding = sum((o["outstanding"] for o in ORDERS), Decimal("0"))
    return DashboardSummary(
        total_orders=len(ORDERS),
        pending_orders=sum(o["status"] == "pending" for o in ORDERS),
        order_value=order_value,
        outstanding=outstanding,
    )
