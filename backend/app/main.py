from datetime import datetime, timezone
from uuid import uuid4
from fastapi import FastAPI, APIRouter, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.schemas import ExtractRequest, ExtractedOrder, OrderCreate, OrderOut, StatusUpdate, PaymentCreate, DashboardSummary, PaymentStatus, OrderStatus
from app.ai import extract
from app.store import ORDERS, dashboard

app = FastAPI(title="OrderFlow AI API", version="0.1.0")
app.add_middleware(CORSMiddleware, allow_origins=[settings.frontend_origin], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
router = APIRouter()

@app.get("/health")
@router.get("/health")
async def health():
    return {"status": "ok", "service": "orderflow-api"}

@router.post("/ai/extract-order", response_model=ExtractedOrder)
async def extract_order(payload: ExtractRequest):
    return await extract(payload.message)

@router.get("/orders", response_model=list[OrderOut])
async def list_orders():
    return ORDERS

@router.post("/orders", response_model=OrderOut, status_code=201)
async def create_order(payload: OrderCreate):
    total = payload.unit_price * payload.quantity + payload.delivery_charge
    if payload.advance_payment > total:
        raise HTTPException(422, "Advance payment cannot exceed order total")
    paid = payload.advance_payment
    order = dict(id=str(uuid4()), order_number=f"OF-{1001 + len(ORDERS)}",
        customer_name=payload.customer_name, customer_phone=payload.customer_phone,
        product=payload.product, quantity=payload.quantity, unit_price=payload.unit_price,
        total=total, amount_paid=paid, outstanding=total-paid,
        payment_status=PaymentStatus.paid if paid == total else PaymentStatus.partially_paid if paid > 0 else PaymentStatus.unpaid,
        status="pending", delivery_location=payload.delivery_location,
        delivery_date=payload.delivery_date, customisation=payload.customisation,
        created_at=datetime.now(timezone.utc), raw_message=payload.raw_message)
    ORDERS.insert(0, order)
    return order

@router.patch("/orders/{order_id}/status", response_model=OrderOut)
async def update_status(order_id: str, payload: StatusUpdate):
    order = next((o for o in ORDERS if o["id"] == order_id), None)
    if not order: raise HTTPException(404, "Order not found")
    order["status"] = payload.status
    return order

@router.post("/orders/{order_id}/payments", response_model=OrderOut)
async def add_payment(order_id: str, payload: PaymentCreate):
    order = next((o for o in ORDERS if o["id"] == order_id), None)
    if not order: raise HTTPException(404, "Order not found")
    if payload.amount > order["outstanding"]: raise HTTPException(422, "Payment exceeds outstanding balance")
    order["amount_paid"] += payload.amount
    order["outstanding"] -= payload.amount
    order["payment_status"] = PaymentStatus.paid if order["outstanding"] == 0 else PaymentStatus.partially_paid
    return order

@router.get("/dashboard/summary", response_model=DashboardSummary)
async def summary():
    return dashboard()

app.include_router(router, prefix=settings.api_v1_prefix)

@app.get("/")
async def root():
    return {"name": "OrderFlow AI", "docs": "/docs"}
