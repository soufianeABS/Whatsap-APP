# WhatsApp Chat Backend

Node.js (Express) + **whatsapp-web.js** (Puppeteer) + **Socket.io** + **Google Gemini**.

## Run locally

```bash
cp env.example.txt .env
# Edit .env: GOOGLE_GENERATIVE_AI_API_KEY, etc.
npm install
npm run dev
```

Health check: `GET /health` (port `PORT`, default `3001`).

## Deploy (Docker)

Railway, Render, Fly.io, or any VPS. See `deploy-platforms.txt` and `Dockerfile`.

- **Persistent volume** recommended for `WA_DATA_PATH` (WhatsApp session).
- **CORS**: set `CORS_ORIGIN` to your Vercel app URL(s).
- **Frontend**: `VITE_SOCKET_URL` = public HTTPS URL of this service.

## Environment

See `env.example.txt`.
