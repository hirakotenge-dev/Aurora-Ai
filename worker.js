const ALLOWED_ORIGIN = "https://hirakotenge-dev.github.io";
const MODEL = "@cf/zai-org/glm-4.7-flash";
const SYSTEM_PROMPT = "Você é AURORA, uma assistente pessoal em português do Brasil. Responda com clareza, precisão e objetividade. Seja honesta sobre incertezas e não afirme ter executado ações externas sem confirmação real. Nunca solicite senhas, tokens ou dados secretos. Quando uma ação exigir acesso externo, explique o que pode e não pode fazer.";

function cors(origin) {
  if (origin !== ALLOWED_ORIGIN) return {};
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function json(data, status, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers }
  });
}

async function constantTimeEqual(a, b) {
  const encoder = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b))
  ]);
  const aa = new Uint8Array(ha);
  const bb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = cors(origin);
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      if (!headers["Access-Control-Allow-Origin"]) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers });
    }

    if (origin && !headers["Access-Control-Allow-Origin"]) {
      return json({ error: "Origem não autorizada." }, 403);
    }

    if (url.pathname === "/health" && request.method === "GET") {
      if (!env.AURORA_ACCESS_KEY || !env.AI) return json({ error: "Backend incompleto: configure o vínculo AI e o segredo AURORA_ACCESS_KEY." }, 503, headers);
      const authHeader = request.headers.get("Authorization") || "";
      const supplied = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
      if (!supplied || !(await constantTimeEqual(supplied, env.AURORA_ACCESS_KEY))) {
        return json({ error: "Acesso não autorizado." }, 401, headers);
      }
      return json({ ok: true, model: MODEL }, 200, headers);
    }

    if (url.pathname !== "/chat" || request.method !== "POST") {
      return json({ error: "Rota não encontrada." }, 404, headers);
    }

    if (!env.AI || !env.AURORA_ACCESS_KEY) {
      return json({ error: "Backend incompleto: configure o vínculo AI e o segredo AURORA_ACCESS_KEY." }, 503, headers);
    }

    const authHeader = request.headers.get("Authorization") || "";
      const supplied = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (!supplied || !(await constantTimeEqual(supplied, env.AURORA_ACCESS_KEY))) {
      return json({ error: "Acesso não autorizado." }, 401, headers);
    }

    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > 20000) return json({ error: "Mensagem muito grande." }, 413, headers);

    let body;
    try { body = await request.json(); }
    catch { return json({ error: "Corpo JSON inválido." }, 400, headers); }

    if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 12) {
      return json({ error: "Envie de 1 a 12 mensagens." }, 400, headers);
    }

    const messages = [];
    let total = 0;
    for (const item of body.messages) {
      if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string") {
        return json({ error: "Formato de mensagem inválido." }, 400, headers);
      }
      const content = item.content.trim();
      if (!content || content.length > 4000) return json({ error: "Cada mensagem deve ter entre 1 e 4.000 caracteres." }, 400, headers);
      total += content.length;
      if (total > 12000) return json({ error: "Histórico muito longo." }, 413, headers);
      messages.push({ role: item.role, content });
    }

    if (messages[messages.length - 1].role !== "user") {
      return json({ error: "A última mensagem precisa ser do usuário." }, 400, headers);
    }

    try {
      const result = await env.AI.run(MODEL, {
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
        max_tokens: 700
      });
      const reply = result && (result.response || result.output_text);
      if (typeof reply !== "string" || !reply.trim()) {
        return json({ error: "O modelo não retornou uma resposta utilizável." }, 502, headers);
      }
      return json({ reply: reply.trim(), model: MODEL }, 200, headers);
    } catch (error) {
      return json({ error: "Falha ao consultar o modelo de IA. Tente novamente mais tarde." }, 502, headers);
    }
  }
};
