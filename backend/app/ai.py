import json, re
from decimal import Decimal
import httpx
from app.config import settings
from app.schemas import ExtractedOrder, PaymentStatus

SYSTEM = """Extract order details from an Indian small-business customer message.
Return JSON: customer_name, customer_phone, product, quantity, unit_price,
delivery_location, delivery_date (YYYY-MM-DD or null), customisation,
advance_payment, payment_status, confidence, missing_fields.
Never invent missing facts. Currency is INR."""

def fallback(message: str) -> ExtractedOrder:
    text = message.strip()
    qty = re.search(r'\b(\d{1,3})\s*(?:x|×|pieces?|pcs?|boxes?|cakes?|hampers?)\b', text, re.I)
    price = re.search(r'(?:₹|rs\.?\s*)(\d[\d,]*)', text, re.I)
    phone = re.search(r'(?<!\d)(?:\+91[-\s]?)?[6-9]\d{9}(?!\d)', text)
    product = "Unspecified product"
    for term in ["chocolate truffle cake", "chocolate cake", "red velvet cake", "brownie box", "gift hamper", "cupcakes", "cake"]:
        if term in text.lower():
            product = term.title(); break
    advance_match = re.search(r'(?:advance|paid)\s*(?:of|:)?\s*(?:₹|rs\.?\s*)?(\d[\d,]*)', text, re.I)
    advance = Decimal(advance_match.group(1).replace(",", "")) if advance_match else Decimal("0")
    return ExtractedOrder(customer_phone=phone.group(0) if phone else None,
        product=product, quantity=int(qty.group(1)) if qty else 1,
        unit_price=Decimal(price.group(1).replace(",", "")) if price else None,
        advance_payment=advance,
        payment_status=PaymentStatus.partially_paid if advance else PaymentStatus.unpaid,
        confidence="low", missing_fields=["unit_price"] if not price else [],
        source="deterministic_fallback")

async def extract(message: str) -> ExtractedOrder:
    if not settings.openai_api_key:
        return fallback(message)
    try:
        async with httpx.AsyncClient(timeout=25) as client:
            r = await client.post(settings.openai_base_url.rstrip("/") + "/chat/completions",
                headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                json={"model": settings.openai_model, "temperature": 0,
                      "response_format": {"type": "json_object"},
                      "messages": [{"role":"system","content":SYSTEM},{"role":"user","content":message}]})
            r.raise_for_status()
            data = json.loads(r.json()["choices"][0]["message"]["content"])
            data["source"] = "llm"
            return ExtractedOrder.model_validate(data)
    except Exception:
        return fallback(message)
