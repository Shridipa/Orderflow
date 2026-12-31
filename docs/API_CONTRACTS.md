# API contracts

Base path: `/api/v1`

- `POST /ai/extract-order` — `{"message":"..."}`; returns a reviewable structured extraction.
- `GET /orders` — list orders.
- `POST /orders` — create an order.
- `PATCH /orders/{id}/status` — update fulfilment status.
- `POST /orders/{id}/payments` — record a payment.
- `GET /dashboard/summary` — dashboard totals.
- `GET /health` — service health (outside API prefix).

All currency values are INR. Validate and confirm extracted fields before saving.
