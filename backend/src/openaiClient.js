import "./envLoad.js";

function pickEnv(name, fallback = "") {
  const v = process.env[name];
  return v == null ? fallback : String(v);
}

export function hasOpenAIKey() {
  const key = pickEnv("OPENAI_API_KEY", "");
  return Boolean(key && !/\[YOUR[-_ ]?KEY\]/i.test(key));
}

export async function generateAssistantReply({ orgName, userName, userRole, message, context }) {
  const apiKey = pickEnv("OPENAI_API_KEY", "");
  if (!apiKey) {
    const err = new Error("OPENAI_API_KEY is missing");
    err.code = "NO_OPENAI_KEY";
    throw err;
  }

  const model = pickEnv("OPENAI_MODEL", "gpt-4o-mini");
  const baseUrl = pickEnv("OPENAI_BASE_URL", "https://api.openai.com/v1");

  const controller = new AbortController();
  const timeoutMs = Number(pickEnv("OPENAI_TIMEOUT_MS", "20000"));
  const t = setTimeout(() => controller.abort(), Number.isFinite(timeoutMs) ? timeoutMs : 20000);

  const system = [
    "You are FlowInsight, a concise AI work assistant.",
    "You help the user prioritize and summarize their work using the provided context.",
    "Use the retrieved context to ground your response. If context is missing, say what is missing.",
    "Always respond with two sections:",
    "1) Summary: 1-2 sentences summarizing the user's message in plain English.",
    "2) Next actions: 3-6 bullet points, prioritized, concrete.",
    "Stay practical; avoid generic advice.",
    `Tenant: ${orgName || "Unknown org"}. User: ${userName || "User"} (${userRole || "role"}).`,
  ].join("\n");

  const ctx = context ? JSON.stringify(context).slice(0, 6000) : "";

  try {
    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        messages: [
          { role: "system", content: system },
          ctx ? { role: "system", content: `Context (read-only JSON):\n${ctx}` } : null,
          { role: "user", content: message },
        ].filter(Boolean),
      }),
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => "");
      const err = new Error(`OpenAI error: ${resp.status} ${resp.statusText}${text ? ` — ${text}` : ""}`);
      err.code = "OPENAI_BAD_RESPONSE";
      throw err;
    }

    const json = await resp.json();
    const content = json?.choices?.[0]?.message?.content;
    if (!content) {
      const err = new Error("OpenAI returned no content");
      err.code = "OPENAI_NO_CONTENT";
      throw err;
    }
    return String(content).trim();
  } finally {
    clearTimeout(t);
  }
}

