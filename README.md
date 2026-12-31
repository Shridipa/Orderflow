# OrderFlow Studio

A lightweight order-intake workspace for small businesses. The Studio frontend follows the white-and-maroon design: paste a customer message, generate a draft order slip, verify the details, and save the order to a local order book.

## Current frontend

- React 18 + Vite
- Responsive white-and-maroon Studio interface
- Message parsing into customer, delivery date, item rows and advance payment
- Editable order slip with add/remove item controls
- Live subtotal, advance received and balance calculations
- Order book with search, status filters, status updates and delete
- Browser localStorage persistence

**Prototype limitation:** message extraction is a simple rule-based parser, not an AI model. Orders are stored in the current browser only. They are not yet synchronized with the FastAPI backend or Supabase.

## Run locally

### Frontend
```bash
cd frontend
npm install
npm run dev
```
Open the local Vite URL printed in the terminal (normally http://localhost:5173).

### Backend (optional; separate API foundation)
```bash
cd backend
python -m venv .venv
# Windows: .venv\\Scripts\\activate
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```
API docs: http://localhost:8000/docs

## Backend API foundation

- `GET /health`
- `POST /api/v1/ai/extract-order`
- `GET /api/v1/orders`
- `POST /api/v1/orders`
- `PATCH /api/v1/orders/{order_id}/status`
- `POST /api/v1/orders/{order_id}/payments`
- `GET /api/v1/dashboard/summary`

The backend currently stores orders in process memory. The frontend's local prototype is not yet connected to these endpoints. Supabase schema work is a foundation only; database persistence, authentication and tenant isolation are not yet wired into the API.

## Next implementation milestones

1. Connect the Studio frontend to the FastAPI endpoints and replace browser-only storage with API-backed order persistence.
2. Add full multi-item order support to the backend data model.
3. Connect Supabase persistence, authentication and business workspaces.
4. Upgrade the rule-based parser to structured AI extraction with human review.
5. Add WhatsApp/Instagram webhooks, payment links, notifications and analytics.
6. Add end-to-end tests, deployment configuration and production security controls.

## AI attribution

AI-assisted tools may support planning, implementation, debugging and documentation. The current Studio message parser is deterministic and rule-based; it does not call an AI model. Users should verify all extracted details before saving an order.
