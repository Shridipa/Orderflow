# OrderFlow AI

AI-assisted order management for India's WhatsApp- and Instagram-first small businesses. The MVP turns customer messages into editable orders, tracks fulfilment and payments, and gives owners a simple business overview.

## Product workflow
1. Paste a customer message from WhatsApp or Instagram.
2. Extract customer, product, quantity, price, delivery and customisation details.
3. Review and correct the extracted fields before saving.
4. Track order status and outstanding payment.
5. Review order volume, revenue and pending balances from the dashboard.

## Stack
- Frontend: Next.js 15, React 19, TypeScript, Tailwind CSS, Lucide
- Backend: FastAPI, Python, Pydantic
- AI: OpenAI-compatible structured extraction with deterministic fallback
- Database design: Supabase PostgreSQL with business-scoped RLS policies

## Local setup

### 1. Backend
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

### 2. Frontend
```bash
cd frontend
npm install
cp .env.local.example .env.local
npm run dev
```
Open http://localhost:3000.

### Environment
Backend `backend/.env`:
- `FRONTEND_ORIGIN=http://localhost:3000`
- `OPENAI_API_KEY` (optional; deterministic extraction fallback is used when absent)
- `OPENAI_BASE_URL` and `OPENAI_MODEL` for an OpenAI-compatible endpoint

Frontend `frontend/.env.local`:
- `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000/api/v1`

Run `database/schema.sql` in the Supabase SQL editor to create the business, profile, customer, order and payment tables with row-level security policies.

## API
- `GET /health`
- `POST /api/v1/ai/extract-order`
- `GET /api/v1/orders`
- `POST /api/v1/orders`
- `PATCH /api/v1/orders/{order_id}/status`
- `POST /api/v1/orders/{order_id}/payments`
- `GET /api/v1/dashboard/summary`

## Demo and security notes
The current backend stores orders in process memory, so data resets when the server restarts. The SQL schema is a foundation; database persistence and Supabase authentication are not yet connected to the API. Configure real authentication, tenant isolation, persistence, privacy controls and operational monitoring before handling real customer information. Extraction output is a draft and must be reviewed by a person before saving. Payment recording is manual; no payment gateway or WhatsApp/Instagram webhook is connected.

## AI attribution
AI-assisted tools may support planning, implementation, debugging and documentation. AI extraction is a product feature. Users must verify extracted details before saving orders.
