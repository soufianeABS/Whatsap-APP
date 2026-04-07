import { GoogleGenerativeAI } from "@google/generative-ai";

const MODEL = "gemini-2.0-flash";

/**
 * @param {string} apiKey
 * @param {string} systemPrompt
 * @param {{ role: 'user' | 'model'; text: string }[]} priorHistory Messages précédents (sans le dernier message utilisateur)
 * @param {string} latestUserText Dernier message du contact
 */
export async function generateGeminiReply(apiKey, systemPrompt, priorHistory, latestUserText) {
  if (!apiKey) throw new Error("GOOGLE_GENERATIVE_AI_API_KEY manquant");

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: MODEL,
    systemInstruction: systemPrompt || "",
  });

  const history = priorHistory.map((m) => ({
    role: m.role === "user" ? "user" : "model",
    parts: [{ text: m.text }],
  }));

  const chat = model.startChat({ history });
  const result = await chat.sendMessage(latestUserText);
  return result.response.text().trim();
}
