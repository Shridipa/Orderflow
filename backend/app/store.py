from decimal import Decimal
from .schemas import DashboardSummary

ORDERS: list[dict] = []

def dashboard() -> DashboardSummary:
    revenue = sum((o["total"] for o in ORDERS), Decimal("0"))
    outstanding = sum((o["outstanding"] for o in ORDERS), Decimal("0"))
    return DashboardSummary(total_orders=len(ORDERS),
        pending_orders=sum(o["status"] == "pending" for o in ORDERS),
        revenue=revenue, outstanding=outstanding,
        estimated_profit=revenue * Decimal("0.45"))
