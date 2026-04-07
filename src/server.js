import "dotenv/config";
import express from "express";
import cors from "cors";
import { createServer } from "http";
import { Server } from "socket.io";
import { initWhatsApp, shutdownWhatsApp } from "./whatsapp.js";

/** @returns {string | string[] | boolean} */
function corsOrigin() {
  const raw = process.env.CORS_ORIGIN;
  if (!raw || raw === "*") return true;
  const list = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.length === 0) return true;
  if (list.length === 1) return list[0];
  return list;
}

const corsValue = corsOrigin();

const app = express();
const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: { origin: corsValue, methods: ["GET", "POST"] },
});

app.use(cors({ origin: corsValue }));
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

initWhatsApp(io);

async function shutdown() {
  await shutdownWhatsApp();
  httpServer.close(() => process.exit(0));
  // Fallback if close hangs
  setTimeout(() => process.exit(0), 1500).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

const PORT = Number(process.env.PORT) || 3001;
httpServer.on("error", (err) => {
  if (err && typeof err === "object" && "code" in err && err.code === "EADDRINUSE") {
    console.error(
      `Port ${PORT} déjà utilisé. Fermez le process qui écoute sur ce port, ou changez PORT dans .env (ex: PORT=3002).`,
    );
    process.exit(1);
  }
  console.error("Server error:", err);
  process.exit(1);
});
const HOST = process.env.HOST || "0.0.0.0";

httpServer.listen(PORT, HOST, () => {
  console.log(`API + Socket.io: http://${HOST}:${PORT}`);
});
