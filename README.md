# OrderFlow AI

AI-assisted order management for India's WhatsApp- and Instagram-first small businesses.

## Stack
- Next.js, TypeScript, Tailwind CSS
- FastAPI, Python, Pydantic
- Supabase PostgreSQL schema (demo API currently uses in-memory storage)
- LLM-compatible extraction endpoint with deterministic fallback

## Run locally
1. Copy `backend/.env.example` to `backend/.env`.
2. Copy `frontend/.env.local.example` to `frontend/.env.local`.
3. Backend: `cd backend && pip install -r requirements.txt && uvicorn app.main:app --reload --port 8000`
4. Frontend: `cd frontend && npm install && npm run dev`
5. Open http://localhost:3000; API docs are at http://localhost:8000/docs.

Run `database/schema.sql` in Supabase SQL Editor before implementing persistent storage.

## Demo limitations
The current API uses an in-memory store; data resets on restart. Supabase schema is provided but database persistence and Supabase JWT verification are not yet wired in. Do not use with real customer data until authentication, persistence, authorization, privacy, and operational controls are implemented. Extraction results must be reviewed before saving.

## AI attribution
AI-assisted tools may support planning, implementation, debugging, and documentation. AI extraction is a product feature; sellers must verify details before saving orders.
