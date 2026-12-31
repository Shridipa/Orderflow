# OrderFlow Studio

A lightweight order-intake workspace for small businesses. The white-and-maroon Studio interface turns a customer message into an editable order slip and saves verified orders through the FastAPI backend.

## Frontend

- React 18 + Vite
- Responsive OrderFlow Studio design
- Rule-based message parser that drafts fields from the message entered by the user
- Editable customer, delivery, line items, advance and notes
- Multi-item orders with live subtotal and balance calculations
- Order book, search, status filters, backend-backed status updates and delete
- One-click 24-order fictional bakery demo workspace, loaded through the backend API and visibly labelled as simulated
- No browser localStorage order store: the order book is loaded from the API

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

## Demo workspace

Open **Order book** in the Studio and select **Load 24 demo orders** when the workspace is empty. The backend creates 24 fictional bakery orders spanning pending, confirmed, in-progress, ready and delivered states, with a mix of paid, partially paid and unpaid balances. Every generated record is labelled as demo data. The endpoint refuses to load over existing orders, so it cannot silently replace a user's current workspace. The backend persists order records in a local SQLite database. The demo endpoint only seeds an empty workspace; it does not silently replace existing orders. Generated `OF-` order numbers advance beyond the highest existing `OF-` number, so deleting an order does not cause that number to be reused.

## Accounts and private workspaces

Create an account from the Studio sign-in screen using an email address and a password of at least 10 characters. Each account receives a separate private workspace. Sign in on later visits with the same credentials. Sign out from the Studio sidebar. Order listing, creation, status changes, payments, alerts, dashboard summaries and demo-data loading require a valid bearer token. Account registration and sign-in endpoints are public.

For deployment, configure `ORDERFLOW_TOKEN_SECRET` with a cryptographically random secret of at least 32 bytes and serve the app only over HTTPS. Account databases are stored under `backend/data/` and must be placed on durable private storage with restricted filesystem access and backups. Do not commit these files.

## API integration

- `GET /api/v1/orders` — load the order book
- `POST /api/v1/orders` — create a multi-item order and record its advance
- `PATCH /api/v1/orders/{order_id}/status` — update fulfilment status
- `DELETE /api/v1/orders/{order_id}` — delete an order
- `POST /api/v1/orders/{order_id}/payments` — record a further payment
- `GET /api/v1/dashboard/summary` — order-value and outstanding-balance summary (not profit reporting)
- `POST /api/v1/ai/extract-order` — backend extraction endpoint

Order creation, listing, status changes and deletion in the Studio use the live FastAPI API. The UI does not show hard-coded example orders. Demo records are created by an explicit backend action and clearly labelled as simulated. If the API is unavailable, it shows a connection error rather than falling back to sample data.

## Current limitations

- SQLite persistence is local to the backend instance; production hosting needs a durable database volume or managed database, backups and operational monitoring.
- The Studio's message-to-draft parser is deterministic and rule-based, not an LLM. The sample chips are example customer messages; verify every extracted field.
- Account registration and sign-in use PBKDF2-HMAC-SHA256 password hashing and signed 12-hour bearer tokens. Order APIs require authentication. Each account's orders and order-number counter are stored in a separate SQLite workspace database. This is an initial single-owner-per-workspace model; team invitations, roles, password reset, email verification, rate limiting and account recovery are not implemented.
- Set `ORDERFLOW_TOKEN_SECRET` to a long random secret in every deployed environment. Without it, a random process-local secret is generated and all sessions become invalid after backend restart. Use HTTPS in deployment; bearer tokens are stored in browser localStorage in this MVP.
- Existing records in the legacy `backend/orderflow.db` are not automatically assigned to a new account. Back up and explicitly migrate any records you need before switching to account workspaces. The old database is left untouched.
- This initial tenant model has not had an independent security audit. Do not expose it publicly or store real customer data until deployment hardening, rate limiting, backups and security review are complete.
- Dashboard order value is the value of saved orders, not verified cash revenue or profit. No profit estimate is shown because ingredient, labour, overhead and waste costs are not yet modelled.

## AI attribution

The current Studio message parser is deterministic and rule-based; it does not call an AI model. Users should verify all extracted details before saving an order.


## Bake-day plan

The Bake-day plan creates a date-specific production brief from saved orders. It consolidates quantities by product, keeps each order's customisation notes visible, highlights orders not yet marked as in production and unpaid balances, and supports printing a daily run sheet. It is a transparent operational checklist, not a capacity forecast or ingredient-availability guarantee. Only orders with an exact calendar delivery date are included.

## Promise Guard

The New order intake screen includes a configurable Promise Guard estimate before saving an order:

- Compares requested item quantities with active orders already booked for the exact delivery date.
- Lets the operator set a daily item-unit capacity and minimum preparation lead time.
- Labels a date feasible, risky (inside lead time or above 80% capacity), or unavailable (over capacity).
- Suggests up to three later dates within a 21-day search window that fit the configured unit capacity and lead time.
- Requires an assessment of the current draft before saving; risky dates require an explicit operator override, while over-capacity dates are blocked until the date or settings change.

The estimate treats each item quantity as one unit. It is not a validated production-capacity model: it does not account for product complexity, staff, shifts, equipment, ingredient inventory, holidays or food safety. Capacity and lead-time settings are operator-entered for the current intake session and are not yet persisted as bakery-wide settings. A feasible result is guidance, not a guarantee that an order can be fulfilled.


## Custom Order DNA

The New order screen includes an optional structured custom-cake specification:

- Size or servings, flavour, filling or frosting, and layers or structure.
- Design and decoration instructions, plus the exact message to place on the cake.
- Customer-stated dietary or allergen notes, with a reminder to verify ingredients and cross-contact separately.
- An optional shareable reference-image URL (file upload is not included).
- A manually maintained customer-approval status: not requested, awaiting approval, approved or changes requested.

The specification is stored with the order in the existing customisation field and is reconstructed in the order-details view as a kitchen-ready brief. The approval status is an internal record only; OrderFlow does not send approval requests or verify customer approval. Dietary notes are not a food-safety guarantee.
