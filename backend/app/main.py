from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.ai import extract
from app.config import settings
from app.schemas import (
    DashboardSummary, ExtractRequest, ExtractedOrder, OrderCreate, OrderOut, OperationalAlert,
    OrderStatus, PaymentCreate, PaymentStatus, StatusUpdate,
)
from app.store import dashboard, load_orders, next_order_number, save_orders, workspace_path
from app.auth import current_user, login_account, register_account
from app.demo_data import build_demo_orders

app = FastAPI(title="OrderFlow AI API", version="0.2.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys([
        settings.frontend_origin,
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
    ])),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
router = APIRouter()



@router.post("/auth/register")
async def register(payload: dict):
    email, password = payload.get("email", ""), payload.get("password", "")
    if not isinstance(email, str) or not isinstance(password, str):
        raise HTTPException(422, "Email and password are required.")
    return register_account(email, password)


@router.post("/auth/login")
async def login(payload: dict):
    email, password = payload.get("email", ""), payload.get("password", "")
    if not isinstance(email, str) or not isinstance(password, str):
        raise HTTPException(422, "Email and password are required.")
    return login_account(email, password)


@router.get("/auth/me")
async def me(user: dict = Depends(current_user)):
    return user


@app.get("/health")
@router.get("/health")
async def health():
    return {"status": "ok", "service": "orderflow-api"}


@router.post("/ai/extract-order", response_model=ExtractedOrder)
async def extract_order(payload: ExtractRequest):
    return await extract(payload.message)


@router.post("/demo/load", response_model=list[OrderOut])
async def load_demo_workspace(user: dict = Depends(current_user)):
    """Load fictional bakery data into this account workspace."""
    path = workspace_path(user["id"])
    orders = load_orders(path)
    if orders:
        raise HTTPException(409, "Demo data can only be loaded into an empty workspace.")
    orders.extend(build_demo_orders())
    save_orders(orders, path)
    return orders


@router.get("/orders", response_model=list[OrderOut])
async def list_orders(user: dict = Depends(current_user)):
    return load_orders(workspace_path(user["id"]))


@router.post("/orders", response_model=OrderOut, status_code=201)
async def create_order(payload: OrderCreate, user: dict = Depends(current_user)):
    path = workspace_path(user["id"])
    orders = load_orders(path)
    if payload.items:
        items = [
            {"product": item.product, "quantity": item.quantity, "line_total": item.line_total}
            for item in payload.items
        ]
    elif payload.product and payload.unit_price is not None:
        items = [{
            "product": payload.product,
            "quantity": payload.quantity,
            "line_total": payload.unit_price * payload.quantity,
        }]
    else:
        raise HTTPException(422, "Add at least one item with a name and line total")

    total = sum((item["line_total"] for item in items), payload.delivery_charge)
    if payload.advance_payment > total:
        raise HTTPException(422, "Advance payment cannot exceed order total")

    paid = payload.advance_payment
    first_item = items[0]
    order = {
        "id": str(uuid4()),
        "order_number": next_order_number(path),
        "customer_name": payload.customer_name,
        "customer_phone": payload.customer_phone,
        "product": first_item["product"],
        "quantity": sum(item["quantity"] for item in items),
        "unit_price": first_item["line_total"] / first_item["quantity"],
        "items": items,
        "total": total,
        "amount_paid": paid,
        "outstanding": total - paid,
        "payments": ([{"id": str(uuid4()), "amount": paid, "method": "Advance", "note": "Advance received when order was created", "received_at": datetime.now(timezone.utc)}] if paid > 0 else []),
        "payment_status": (
            PaymentStatus.paid if paid == total
            else PaymentStatus.partially_paid if paid > 0
            else PaymentStatus.unpaid
        ),
        "status": OrderStatus.pending,
        "delivery_location": payload.delivery_location,
        "delivery_date": payload.delivery_date,
        "customisation": payload.customisation,
        "created_at": datetime.now(timezone.utc),
        "raw_message": payload.raw_message,
    }
    orders.insert(0, order)
    save_orders(orders, path)
    return order


@router.patch("/orders/{order_id}/status", response_model=OrderOut)
async def update_status(order_id: str, payload: StatusUpdate, user: dict = Depends(current_user)):
    path = workspace_path(user["id"])
    orders = load_orders(path)
    order = next((item for item in orders if item["id"] == order_id), None)
    if not order:
        raise HTTPException(404, "Order not found")
    order["status"] = payload.status
    save_orders(orders, path)
    return order


@router.delete("/orders/{order_id}", status_code=204)
async def delete_order(order_id: str, user: dict = Depends(current_user)):
    path = workspace_path(user["id"])
    orders = load_orders(path)
    order = next((item for item in orders if item["id"] == order_id), None)
    if not order:
        raise HTTPException(404, "Order not found")
    orders.remove(order)
    save_orders(orders, path)
    return None


@router.post("/orders/{order_id}/payments", response_model=OrderOut)
async def add_payment(order_id: str, payload: PaymentCreate, user: dict = Depends(current_user)):
    path = workspace_path(user["id"])
    orders = load_orders(path)
    order = next((item for item in orders if item["id"] == order_id), None)
    if not order:
        raise HTTPException(404, "Order not found")
    if payload.amount > order["outstanding"]:
        raise HTTPException(422, "Payment exceeds outstanding balance")
    order["amount_paid"] += payload.amount
    order["outstanding"] -= payload.amount
    order.setdefault("payments", []).append({
        "id": str(uuid4()), "amount": payload.amount, "method": payload.method,
        "note": payload.note, "received_at": datetime.now(timezone.utc),
    })
    order["payment_status"] = (
        PaymentStatus.paid if order["outstanding"] == 0 else PaymentStatus.partially_paid
    )
    save_orders(orders, path)
    return order




@router.get("/alerts", response_model=list[OperationalAlert])
async def operational_alerts(user: dict = Depends(current_user)):
    """Return alerts for the authenticated account only."""
    orders = load_orders(workspace_path(user["id"]))
    today = datetime.now(timezone.utc).date()
    alerts = []
    for order in orders:
        delivery_raw = order.get("delivery_date")
        delivery_day = None
        if delivery_raw:
            try:
                delivery_day = datetime.fromisoformat(str(delivery_raw)).date()
            except ValueError:
                # Free-form dates such as 'Friday' are not guessed.
                delivery_day = None
        status = order["status"]
        if delivery_day and status != OrderStatus.delivered:
            days_until = (delivery_day - today).days
            if days_until < 0:
                alerts.append({
                    "id": f"{order['id']}:delivery_overdue", "code": "delivery_overdue",
                    "severity": "high", "order_id": order["id"],
                    "order_number": order["order_number"], "customer_name": order["customer_name"],
                    "message": f"Delivery date passed by {abs(days_until)} day(s); order is not delivered.",
                    "outstanding": order["outstanding"], "delivery_date": str(delivery_raw),
                })
            elif days_until <= 1:
                alerts.append({
                    "id": f"{order['id']}:delivery_soon", "code": "delivery_soon",
                    "severity": "warning", "order_id": order["id"],
                    "order_number": order["order_number"], "customer_name": order["customer_name"],
                    "message": "Delivery is due today or tomorrow; confirm fulfilment readiness.",
                    "outstanding": order["outstanding"], "delivery_date": str(delivery_raw),
                })
        if order["outstanding"] > 0:
            alerts.append({
                "id": f"{order['id']}:payment_due", "code": "payment_due",
                "severity": "info", "order_id": order["id"],
                "order_number": order["order_number"], "customer_name": order["customer_name"],
                "message": "Payment balance remains to be collected.",
                "outstanding": order["outstanding"], "delivery_date": str(delivery_raw) if delivery_raw else None,
            })
    priority = {"high": 0, "warning": 1, "info": 2}
    return sorted(alerts, key=lambda alert: (priority[alert["severity"]], alert["delivery_date"] or "9999-12-31", alert["order_number"]))


@router.get("/dashboard/summary", response_model=DashboardSummary)
async def summary(user: dict = Depends(current_user)):
    return dashboard(load_orders(workspace_path(user["id"])))


app.include_router(router, prefix=settings.api_v1_prefix)


@app.get("/")
async def root():
    return {"name": "OrderFlow AI", "docs": "/docs"}
