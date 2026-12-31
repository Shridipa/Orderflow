# OrderFlow Studio

A lightweight order-intake workspace for small businesses. The white-and-maroon Studio interface turns a customer message into an editable order slip and saves verified orders through the FastAPI backend.

## Frontend

- React 18 + Vite
- Responsive OrderFlow Studio design
- Rule-based message parser that drafts fields from the message entered by the user
- Editable customer, delivery, line items, advance and notes
- Multi-item orders with live subtotal and balance calculations
- Order book, search, status filters, backend-backed status updates and delete
- No seeded/demo orders and no browser localStorage order store: the order book is loaded from the API

The sample-message chips are illustrative input templates only. They do not create orders unless the user explicitly saves the draft.

## Run locally

Start the backend in one terminal:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Start the frontend in a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The frontend defaults to the API at http://localhost:8000/api/v1.

To use another API URL, create `frontend/.env.local` (or `.env`) with:

```dotenv
VITE_API_BASE_URL=http://localhost:8000/api/v1
```

API docs: http://localhost:8000/docs

## API integration

- `GET /api/v1/orders` — load the order book
- `POST /api/v1/orders` — create a multi-item order and record its advance
- `PATCH /api/v1/orders/{order_id}/status` — update fulfilment status
- `DELETE /api/v1/orders/{order_id}` — delete an order
- `POST /api/v1/orders/{order_id}/payments` — record a further payment
- `GET /api/v1/dashboard/summary` — backend summary
- `POST /api/v1/ai/extract-order` — backend extraction endpoint

Order creation, listing, status changes and deletion in the Studio use the live FastAPI API. The UI does not show hard-coded example orders. If the API is unavailable, it shows a connection error rather than falling back to sample data.

## Current limitations

- The backend store is currently in process memory. Real API-created orders are visible to the frontend, but are lost when the backend process restarts. SQLite/Supabase persistence is the next required step.
- The Studio's message-to-draft parser is deterministic and rule-based, not an LLM. The sample chips are example customer messages; verify every extracted field.
- The API has multi-item order support, but authentication, business workspaces and tenant isolation are not implemented yet.
- Further payment collection is available in the API but is not yet exposed as an action in the Studio UI.

## AI attribution

The current Studio message parser is deterministic and rule-based; it does not call an AI model. Users should verify all extracted details before saving an order.
