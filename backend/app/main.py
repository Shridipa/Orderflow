from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.ai import extract
from app.config import settings
from app.schemas import (
    DashboardSummary, ExtractRequest, ExtractedOrder, OrderCreate, OrderOut,
    OrderStatus, PaymentCreate, PaymentStatus, StatusUpdate,
)
from app.store import ORDERS, dashboard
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


@app.get("/health")
@router.get("/health")
async def health():
    return {"status": "ok", "service": "orderflow-api"}


@router.post("/ai/extract-order", response_model=ExtractedOrder)
async def extract_order(payload: ExtractRequest):
    return await extract(payload.message)


@router.post("/demo/load", response_model=list[OrderOut])
async def load_demo_workspace():
    """Load fictional bakery data into an empty in-memory workspace."""
    if ORDERS:
        raise HTTPException(409, "Demo data can only be loaded into an empty workspace.")
    ORDERS.extend(build_demo_orders())
    return ORDERS


@router.get("/orders", response_model=list[OrderOut])
async def list_orders():
    return ORDERS


@router.post("/orders", response_model=OrderOut, status_code=201)
async def create_order(payload: OrderCreate):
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
        "order_number": f"OF-{1001 + len(ORDERS)}",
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
    ORDERS.insert(0, order)
    return order


@router.patch("/orders/{order_id}/status", response_model=OrderOut)
async def update_status(order_id: str, payload: StatusUpdate):
    order = next((item for item in ORDERS if item["id"] == order_id), None)
    if not order:
        raise HTTPException(404, "Order not found")
    order["status"] = payload.status
    return order


@router.delete("/orders/{order_id}", status_code=204)
async def delete_order(order_id: str):
    order = next((item for item in ORDERS if item["id"] == order_id), None)
    if not order:
        raise HTTPException(404, "Order not found")
    ORDERS.remove(order)
    return None


@router.post("/orders/{order_id}/payments", response_model=OrderOut)
async def add_payment(order_id: str, payload: PaymentCreate):
    order = next((item for item in ORDERS if item["id"] == order_id), None)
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
    return order


@router.get("/dashboard/summary", response_model=DashboardSummary)
async def summary():
    return dashboard()


app.include_router(router, prefix=settings.api_v1_prefix)


@app.get("/")
async def root():
    return {"name": "OrderFlow AI", "docs": "/docs"}
