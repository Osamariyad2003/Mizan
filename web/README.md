# Mizan Next.js Web App (`web/`)

Next.js (App Router + TypeScript + Tailwind CSS) frontend for **Mizan (ميزان)**, supporting both Jordanian domestic legislation and international law instruments.

## Running locally

1. Start the Python FastAPI backend (with `.rag_index` indexed):

   ```bash
   python -m rag serve --port 8000
   ```

2. In another terminal, start the Next.js app:

   ```bash
   cd web
   npm install
   npm run dev
   ```

3. Open `http://127.0.0.1:3000`.

By default the client calls `http://127.0.0.1:8000`. To point at another backend URL, copy `.env.local.example` to `.env.local` and set `NEXT_PUBLIC_API_URL`. If the Next.js app is served from a different origin, set `RAG_CORS_ORIGINS` on the Python server (defaults to `http://localhost:3000,http://127.0.0.1:3000`).
