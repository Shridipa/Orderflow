from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import uuid4

from app.schemas import OrderStatus, PaymentStatus

# Entirely fictional bakery records, generated for demonstrations only.
CUSTOMERS = [
    ("Aarav Mehta", "Chocolate truffle cake", "Eggless, gold lettering"),
    ("Diya Sen", "Red velvet cupcakes", "Less sweet frosting"),
    ("Kabir Das", "Brownie gift box", "Walnut-free"),
    ("Mira Kapoor", "Vanilla birthday cake", "Pastel floral design"),
    ("Ishaan Roy", "Assorted pastry box", "Six chocolate, six pineapple"),
    ("Anaya Bose", "Photo cake", "Printed edible topper"),
    ("Rohan Nair", "Mini cupcakes", "Blue and white theme"),
    ("Sana Iyer", "Dessert hamper", "Add handwritten note"),
    ("Vivaan Ghosh", "Butterscotch cake", "No nuts"),
    ("Tara Malhotra", "Brownie box", "Dark chocolate"),
    ("Arjun Paul", "Custom cupcakes", "Space theme"),
    ("Nisha Roy", "Cheesecake", "Strawberry topping"),
    ("Reyansh Jain", "Chocolate cake", "Two-tier design"),
    ("Aditi Dey", "Tea-time cookies", "Assorted pack"),
    ("Neil Thomas", "Red velvet cake", "Congratulations topper"),
    ("Myra Saha", "Cupcake bouquet", "Pink buttercream"),
    ("Dev Khanna", "Bento cake", "Minimal lettering"),
    ("Ira Mukherjee", "Celebration hamper", "No gelatin"),
    ("Yash Verma", "Pineapple cake", "Fresh cream"),
    ("Kiara Banerjee", "Macaron box", "Pastel assortment"),
    ("Advik Rao", "Chocolate cupcakes", "Dark ganache"),
    ("Riya Chatterjee", "Anniversary cake", "Red roses"),
    ("Samir Dutta", "Brownie slab", "Cut into 24 pieces"),
    ("Zoya Ali", "Mixed dessert box", "Vegetarian, assorted"),
]
STATUSES = [
    OrderStatus.delivered, OrderStatus.delivered, OrderStatus.delivered,
    OrderStatus.delivered, OrderStatus.delivered, OrderStatus.delivered,
    OrderStatus.ready, OrderStatus.ready, OrderStatus.ready,
    OrderStatus.in_progress, OrderStatus.in_progress, OrderStatus.in_progress,
    OrderStatus.in_progress, OrderStatus.confirmed, OrderStatus.confirmed,
    OrderStatus.confirmed, OrderStatus.confirmed, OrderStatus.pending,
    OrderStatus.pending, OrderStatus.pending, OrderStatus.pending,
    OrderStatus.pending, OrderStatus.pending, OrderStatus.pending,
]


def build_demo_orders() -> list[dict]:
    today = datetime.now(timezone.utc).date()
    orders = []
    prices = [1450, 75, 520, 1250, 55, 1800, 35, 950, 1100, 480, 65, 1350]
    quantities = [1, 2, 6, 1, 12, 1, 24, 1, 2, 3, 12, 1]
    paid_ratios = [1, 1, 1, 1, 1, 1, .75, .5, .5, .5, .25, .5, .25, .5, .5, .25, .5, 0, 0, 0, 0, 0, 0, 0]
    for index, (customer, product, note) in enumerate(CUSTOMERS):
        quantity = quantities[index % len(quantities)]
        unit_price = prices[index % len(prices)]
        items = [{"product": product, "quantity": quantity, "line_total": Decimal(quantity * unit_price)}]
        total = items[0]["line_total"]
        if index % 4 == 0:
            items.append({"product": "Candle and topper set", "quantity": 1, "line_total": Decimal("240")})
            total += Decimal("240")
        paid = (total * Decimal(str(paid_ratios[index]))).quantize(Decimal("0.01"))
        outstanding = total - paid
        created = datetime.combine(today - timedelta(days=23-index), datetime.min.time(), tzinfo=timezone.utc)
        orders.append({
            "id": str(uuid4()), "order_number": f"DEMO-{2001+index}",
            "customer_name": customer, "customer_phone": None,
            "product": product, "quantity": sum(item["quantity"] for item in items),
            "unit_price": Decimal(unit_price), "items": items,
            "total": total, "amount_paid": paid, "outstanding": outstanding,
            "payments": ([{"id": str(uuid4()), "amount": paid, "method": "Advance", "note": "Simulated advance payment", "received_at": created}] if paid > 0 else []),
            "payment_status": PaymentStatus.paid if outstanding == 0 else PaymentStatus.partially_paid if paid > 0 else PaymentStatus.unpaid,
            "status": STATUSES[index], "delivery_location": "Kolkata (simulated)",
            "delivery_date": (today + timedelta(days=(index % 7)-2)).isoformat(),
            "customisation": note, "created_at": created,
            "raw_message": "[SIMULATED DEMO DATA] Fictional bakery order.",
            "is_demo": True,
        })
    return orders
