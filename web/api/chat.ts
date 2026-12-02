import { CATALOG } from "./_catalog.js";
import { catalogIds, cleanMessages, parseReply, RESPONSE_TOOL, systemPrompt } from "./_chat.js";

// La llave nunca va al navegador ni al repositorio: se lee de la variable de entorno ANTHROPIC_API_KEY
// (en Vercel: Settings > Environment Variables; en local: web/.env.local o web/.env).
export const config = { maxDuration: 60 };

// Se prueban en orden hasta que uno responda (ANTHROPIC_MODEL se prueba primero): el rápido y barato, y uno mayor de respaldo.
const MODELS = [process.env.ANTHROPIC_MODEL, "claude-haiku-5-5", "claude-sonnet-5-5"].filter(Boolean);
const TRY_MS = 20_000; // por modelo
const TOTAL_MS = 52_000; // por pregunta, dentro de maxDuration
const URL = "https://api.anthropic.com/v1/messages";
const known = catalogIds(CATALOG);
// Caché de prompt: el catálogo (≈40 000 tokens) va en el bloque de sistema con cache_control, que es lo que se guarda (junto con la
// herramienta, que va antes). Las preguntas siguientes leen el catálogo del caché (≈10 % del precio y mucho más rápido) y solo
// procesan la pregunta. El caché dura 5 minutos desde el último uso. No pongas nada que cambie (fechas, ids de sesión…) antes
// del bloque cacheado. shortcut: TTL de 5 min; con poco tráfico se escribe de nuevo cada vez (ttl "1h" lo alarga a mayor costo de escritura).
const system = [{ type: "text", text: systemPrompt(CATALOG), cache_control: { type: "ephemeral" } }];
// El caché es por modelo: se empieza por el último que respondió para no repartir las preguntas entre modelos (y cachés).
let lastGood: string | undefined;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

// shortcut: sin límite de uso por visitante (la función no guarda estado); poner uno (p. ej. Upstash) si la página se hace pública.
export async function POST(request: Request): Promise<Response> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return json({ error: "El asistente no está configurado en el servidor." }, 503);

  const messages = cleanMessages(await request.json().catch(() => null));
  if (!messages.length) return json({ error: "Escribe una pregunta." }, 400);

  const body = (model: string) =>
    JSON.stringify({
      model,
      max_tokens: 2048,
      system,
      messages: messages.map((m) => ({ role: m.role, content: m.text })),
      tools: [RESPONSE_TOOL],
      tool_choice: { type: "tool", name: RESPONSE_TOOL.name },
    });
  const models = [...new Set([lastGood, ...MODELS])].filter(Boolean) as string[];
  let upstream: Response | null = null;
  let used = "";
  const deadline = Date.now() + TOTAL_MS;
  // Rondas sobre la lista hasta que uno responda o se acabe el plazo: los 429 y 529 (saturación) suelen pasar en segundos.
  for (let i = 0; deadline - Date.now() >= 3000; i++) {
    const model = models[i % models.length];
    used = model;
    const left = deadline - Date.now();
    upstream = await fetch(URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: body(model),
      signal: AbortSignal.timeout(Math.min(TRY_MS, left)),
    }).catch((error) => {
      console.error("chat: falló", model, String(error));
      return null;
    });
    if (upstream && !upstream.ok) console.error("chat:", model, upstream.status, (await upstream.clone().text()).slice(0, 300));
    // Si el modelo no existe, está saturado o tardó, se prueba el siguiente; otros errores (llave, petición) no mejoran.
    if (upstream && ![404, 429, 500, 502, 503, 504, 529].includes(upstream.status)) break;
    if (i % models.length === models.length - 1) await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  if (!upstream?.ok) return json({ error: "El asistente no pudo responder. Intenta de nuevo." }, 502);

  lastGood = used;
  const data = await upstream.json().catch(() => null);
  const u = data?.usage ?? {};
  const read = u.cache_read_input_tokens ?? 0;
  const written = u.cache_creation_input_tokens ?? 0;
  console.log(`chat: ${used} entrada=${(u.input_tokens ?? 0) + read + written} leídos de caché=${read} escritos en caché=${written}`);
  const answer = data?.content?.find((block: { type?: string }) => block.type === "tool_use")?.input;
  const reply = parseReply(answer, known);
  return json(reply.answer ? reply : { error: "No entendí la respuesta del asistente. Intenta reformular." }, reply.answer ? 200 : 502);
}
