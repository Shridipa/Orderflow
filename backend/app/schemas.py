from datetime import datetime
from decimal import Decimal
from enum import Enum
from pydantic import BaseModel, Field


class PaymentStatus(str, Enum):
    unpaid = "unpaid"
    partially_paid = "partially_paid"
    paid = "paid"


class OrderStatus(str, Enum):
    pending = "pending"
    confirmed = "confirmed"
    in_progress = "in_progress"
    ready = "ready"
    delivered = "delivered"


class ExtractRequest(BaseModel):
    message: str = Field(min_length=8, max_length=6000)


class ExtractedOrder(BaseModel):
    customer_name: str | None = None
    customer_phone: str | None = None
    product: str = "Unspecified product"
    quantity: int = Field(default=1, ge=1, le=1000)
    unit_price: Decimal | None = Field(default=None, ge=0)
    delivery_location: str | None = None
    delivery_date: str | None = None
    customisation: str | None = None
    advance_payment: Decimal = Field(default=Decimal("0"), ge=0)
    payment_status: PaymentStatus = PaymentStatus.unpaid
    confidence: str = "low"
    missing_fields: list[str] = []
    source: str = "fallback"


class OrderItemCreate(BaseModel):
    product: str = Field(min_length=1, max_length=160)
    quantity: int = Field(ge=1, le=1000)
    line_total: Decimal = Field(ge=0)


class OrderItemOut(OrderItemCreate):
    pass


class OrderCreate(BaseModel):
    customer_name: str = Field(min_length=1, max_length=120)
    customer_phone: str | None = None
    # Legacy single-item fields remain accepted for existing API clients.
    product: str | None = Field(default=None, min_length=1, max_length=160)
    quantity: int = Field(default=1, ge=1, le=1000)
    unit_price: Decimal | None = Field(default=None, ge=0)
    items: list[OrderItemCreate] = Field(default_factory=list)
    delivery_location: str | None = None
    delivery_date: str | None = None
    customisation: str | None = None
    delivery_charge: Decimal = Field(default=Decimal("0"), ge=0)
    advance_payment: Decimal = Field(default=Decimal("0"), ge=0)
    raw_message: str | None = None


class StatusUpdate(BaseModel):
    status: OrderStatus


class PaymentCreate(BaseModel):
    amount: Decimal = Field(gt=0)
    method: str = Field(default="Cash", min_length=1, max_length=40)
    note: str | None = Field(default=None, max_length=200)


class PaymentTransactionOut(BaseModel):
    id: str
    amount: Decimal
    method: str = "Cash"
    note: str | None = None
    received_at: datetime


class OrderOut(BaseModel):
    is_demo: bool = False
    id: str
    order_number: str
    customer_name: str
    customer_phone: str | None = None
    product: str
    quantity: int
    unit_price: Decimal | None = None
    items: list[OrderItemOut]
    total: Decimal
    amount_paid: Decimal
    outstanding: Decimal
    payments: list[PaymentTransactionOut] = Field(default_factory=list)
    payment_status: PaymentStatus
    status: OrderStatus
    delivery_location: str | None = None
    delivery_date: str | None = None
    customisation: str | None = None
    created_at: datetime
    raw_message: str | None = None


class DashboardSummary(BaseModel):
    total_orders: int
    pending_orders: int
    revenue: Decimal
    outstanding: Decimal
    estimated_profit: Decimal


class OperationalAlert(BaseModel):
    id: str
    code: str
    severity: str
    order_id: str
    order_number: str
    customer_name: str
    message: str
    outstanding: Decimal
    delivery_date: str | None = None
