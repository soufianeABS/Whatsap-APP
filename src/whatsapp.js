import pkg from "whatsapp-web.js";
const { Client, LocalAuth } = pkg;

/** @type {import('socket.io').Server | null} */
let ioRef = null;
/** @type {import('whatsapp-web.js').Client | null} */
let clientRef = null;

let waSessionReady = false;

/** @type {Map<string, boolean>} */
const aiModeByChatId = new Map();
/** @type {Map<string, { role: 'user' | 'model'; text: string }[]>} */
const geminiHistoryByChatId = new Map();

const MAX_HISTORY = 20;

function pushHistory(chatId, role, text) {
  const key = chatId;
  if (!geminiHistoryByChatId.has(key)) geminiHistoryByChatId.set(key, []);
  const arr = geminiHistoryByChatId.get(key);
  arr.push({ role, text });
  while (arr.length > MAX_HISTORY) arr.shift();
}

function getHistoryForGemini(chatId) {
  return geminiHistoryByChatId.get(chatId) ?? [];
}

function randomTypingDelayMs() {
  const min = Number(process.env.AI_TYPING_DELAY_MIN_MS) || 1500;
  const max = Number(process.env.AI_TYPING_DELAY_MAX_MS) || 4000;
  return min + Math.floor(Math.random() * (max - min + 1));
}

function emitTyping(chatId, isTyping) {
  ioRef?.emit("typing", { chatId, isTyping });
}

/**
 * @param {import('whatsapp-web.js').Message} msg
 */
async function handleIncomingMessage(msg) {
  if (!clientRef || !ioRef) return;
  if (msg.fromMe) return;

  const chat = await msg.getChat();
  const chatId = chat.id._serialized;
  const body = msg.body || "";
  if (!body.trim()) return;

  const payload = {
    id: msg.id._serialized,
    body,
    from: msg.from,
    fromMe: false,
    timestamp: msg.timestamp,
    chatId,
    notifyName: msg._data?.notifyName ?? null,
  };

  ioRef.emit("message", payload);

  pushHistory(chatId, "user", body);

  if (!aiModeByChatId.get(chatId)) return;

  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  const systemPrompt = process.env.GEMINI_SYSTEM_PROMPT || "";

  emitTyping(chatId, true);
  try {
    await chat.sendStateTyping();
  } catch {
    /* ignore */
  }

  await new Promise((r) => setTimeout(r, randomTypingDelayMs()));

  let replyText;
  try {
    const { generateGeminiReply } = await import("./gemini.js");
    const history = getHistoryForGemini(chatId).slice(0, -1);
    replyText = await generateGeminiReply(apiKey, systemPrompt, history, body);
  } catch (e) {
    console.error("Gemini error:", e);
    replyText = "Désolé, l’assistant IA n’a pas pu répondre pour le moment.";
  }

  emitTyping(chatId, false);

  try {
    await clientRef.sendMessage(chatId, replyText);
    pushHistory(chatId, "model", replyText);
    ioRef.emit("message", {
      id: `local-${Date.now()}`,
      body: replyText,
      from: clientRef.info?.wid?._serialized ?? chatId,
      fromMe: true,
      timestamp: Math.floor(Date.now() / 1000),
      chatId,
      notifyName: null,
    });
  } catch (e) {
    console.error("sendMessage error:", e);
    emitTyping(chatId, false);
  }
}

async function serializeChats() {
  if (!clientRef) return [];
  const chats = await clientRef.getChats();
  const out = [];
  for (const c of chats.slice(0, 80)) {
    let preview = null;
    try {
      const lm = c.lastMessage;
      if (lm?.body) preview = lm.body.slice(0, 100);
    } catch {
      /* ignore */
    }
    out.push({
      id: c.id._serialized,
      name: c.name || c.id.user || c.id._serialized,
      unreadCount: c.unreadCount ?? 0,
      lastMessagePreview: preview,
      timestamp: c.timestamp ?? 0,
      aiEnabled: aiModeByChatId.get(c.id._serialized) ?? false,
    });
  }
  out.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  return out;
}

/**
 * @param {import('socket.io').Server} io
 */
export function initWhatsApp(io) {
  ioRef = io;

  const clientId = process.env.WA_CLIENT_ID || "session";
  const puppeteerConfig = {
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  };
  if (process.env.PUPPETEER_EXECUTABLE_PATH) {
    puppeteerConfig.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
  }

  const authDataPath = process.env.WA_DATA_PATH || ".wwebjs_auth";

  const client = new Client({
    authStrategy: new LocalAuth({ clientId, dataPath: authDataPath }),
    puppeteer: puppeteerConfig,
  });

  clientRef = client;

  client.on("qr", (qr) => {
    io.emit("qr", { qr });
  });

  client.on("ready", async () => {
    waSessionReady = true;
    io.emit("ready", { connected: true });
    try {
      io.emit("chats", { chats: await serializeChats() });
    } catch (e) {
      console.error("getChats on ready:", e);
    }
  });

  client.on("authenticated", () => {
    io.emit("authenticated", {});
  });

  client.on("auth_failure", (msg) => {
    io.emit("auth_failure", { message: String(msg) });
  });

  client.on("disconnected", (reason) => {
    waSessionReady = false;
    io.emit("disconnected", { reason: String(reason) });
  });

  client.on("message", async (msg) => {
    try {
      await handleIncomingMessage(msg);
    } catch (e) {
      console.error("handleIncomingMessage:", e);
    }
  });

  client.initialize().catch((e) => {
    console.error("WhatsApp init:", e);
    io.emit("init_error", { message: e?.message ?? String(e) });
  });

  io.on("connection", (socket) => {
    socket.emit("session", { whatsappReady: waSessionReady });

    socket.on("get-chats", async () => {
      try {
        io.emit("chats", { chats: await serializeChats() });
      } catch (e) {
        socket.emit("error", { message: e?.message ?? String(e) });
      }
    });

    socket.on("set-ai-mode", ({ chatId, enabled }) => {
      if (!chatId || typeof enabled !== "boolean") return;
      aiModeByChatId.set(chatId, enabled);
      io.emit("ai-mode", { chatId, enabled });
    });

    socket.on("send-message", async ({ chatId, text }) => {
      if (!clientRef || !chatId || !text?.trim()) return;
      try {
        await clientRef.sendMessage(chatId, text.trim());
        pushHistory(chatId, "model", text.trim());
        io.emit("message", {
          id: `local-${Date.now()}`,
          body: text.trim(),
          from: clientRef.info?.wid?._serialized ?? "",
          fromMe: true,
          timestamp: Math.floor(Date.now() / 1000),
          chatId,
          notifyName: null,
        });
      } catch (e) {
        socket.emit("error", { message: e?.message ?? String(e) });
      }
    });

    socket.on("get-messages", async ({ chatId }, cb) => {
      if (!clientRef || !chatId) {
        if (typeof cb === "function") cb({ messages: [] });
        return;
      }
      try {
        const chat = await clientRef.getChatById(chatId);
        const messages = await chat.fetchMessages({ limit: 50 });
        const mapped = messages.map((m) => ({
          id: m.id._serialized,
          body: m.body || "",
          from: m.from,
          fromMe: m.fromMe,
          timestamp: m.timestamp,
          chatId,
        }));
        if (typeof cb === "function") cb({ messages: mapped });
      } catch (e) {
        if (typeof cb === "function") cb({ messages: [], error: e?.message });
      }
    });
  });
}

export async function shutdownWhatsApp() {
  waSessionReady = false;
  try {
    await clientRef?.destroy();
  } catch {
    // ignore
  } finally {
    clientRef = null;
  }
}
