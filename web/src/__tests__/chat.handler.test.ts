import { CATALOG } from "../../api/_catalog";

// El handler real de web/api/chat.ts con `fetch` simulado: no se llama a Anthropic.
const firstId = CATALOG.split("\n")[0].split("|")[0];

const claude = (usage: object = { input_tokens: 120, cache_read_input_tokens: 57000, cache_creation_input_tokens: 0 }) =>
  new Response(
    JSON.stringify({
      content: [{ type: "tool_use", name: "responder", input: { answer: "Hola", ids: [firstId, firstId, "no-existe"] } }],
      usage,
    }),
    { status: 200 },
  );
const failure = (status: number) => new Response(JSON.stringify({ type: "error", error: { type: "x" } }), { status });

let calls: { url: string; body: any; headers: Record<string, string> }[];
function mockAnthropic(...responses: Response[]) {
  calls = [];
  const queue = [...responses];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(init.body as string), headers: init.headers as Record<string, string> });
    return queue.shift() ?? claude();
  });
}

async function load(key = "clave-de-prueba") {
  vi.resetModules(); // el handler recuerda el último modelo que respondió: cada prueba parte de cero
  vi.stubEnv("ANTHROPIC_API_KEY", key);
  vi.stubEnv("ANTHROPIC_MODEL", "");
  const { POST } = await import("../../api/chat");
  return (messages: unknown) =>
    POST(new Request("http://localhost/api/chat", { method: "POST", body: JSON.stringify({ messages }) }));
}
const ask = (text: string) => [{ role: "user", text }];

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/chat", () => {
  it("answers 503 without a key and 400 without a question, before calling Anthropic", async () => {
    mockAnthropic();
    expect((await (await load(""))(ask("hola"))).status).toBe(503);
    const post = await load();
    expect((await post([])).status).toBe(400);
    expect((await post("no es una lista")).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("returns the answer with only the ids that exist, once each, sending the key in headers and never in the URL", async () => {
    mockAnthropic(claude());
    const response = await (await load())(ask("pastelería en Cajicá"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ answer: "Hola", ids: [firstId] });
    expect(calls[0].url).toBe("https://api.anthropic.com/v1/messages");
    expect(calls[0].headers["x-api-key"]).toBe("clave-de-prueba");
    expect(calls[0].headers["anthropic-version"]).toBeTruthy();
    expect(calls[0].url).not.toContain("clave-de-prueba");
    expect(JSON.stringify(calls[0].body)).not.toContain("clave-de-prueba");
    expect(calls[0].body.messages).toEqual([{ role: "user", content: "pastelería en Cajicá" }]);
  });

  it("forces the answer tool, so the reply always arrives as {answer, ids}", async () => {
    mockAnthropic(claude());
    await (await load())(ask("hola"));
    const { tools, tool_choice } = calls[0].body;
    expect(tools.map((t: { name: string }) => t.name)).toEqual(["responder"]);
    expect(tool_choice).toEqual({ type: "tool", name: "responder" });
  });

  it("rejects a reply that has no usable answer instead of showing an empty message", async () => {
    mockAnthropic(new Response(JSON.stringify({ content: [{ type: "text", text: "sin herramienta" }], usage: {} }), { status: 200 }));
    expect((await (await load())(ask("hola"))).status).toBe(502);
  });

  it("caches the catalog: it is the first, identical block of every question and carries cache_control", async () => {
    mockAnthropic(claude(), claude());
    const post = await load();
    await post(ask("primera pregunta"));
    await post(ask("otra pregunta distinta"));
    const [a, b] = calls.map((c) => c.body);
    expect(a.system[0].text).toContain(CATALOG);
    expect(a.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(b.system).toEqual(a.system); // lo que cambia es solo la pregunta, y va después
    expect(a.messages).not.toEqual(b.messages);
  });

  it("starts the next question with the model that answered last (the cache is per model)", async () => {
    mockAnthropic(failure(529), claude(), claude());
    const post = await load();
    await post(ask("uno"));
    await post(ask("dos"));
    const models = calls.map((c) => c.body.model);
    expect(models[1]).not.toBe(models[0]); // el primero estaba saturado (529): pasó al siguiente
    expect(models[2]).toBe(models[1]); // y la siguiente pregunta empieza por el que respondió
  });

  it("logs how many input tokens were read from and written to the cache", async () => {
    mockAnthropic(claude({ input_tokens: 120, cache_read_input_tokens: 57000, cache_creation_input_tokens: 0 }));
    await (await load())(ask("hola"));
    expect(console.log).toHaveBeenCalledWith(expect.stringMatching(/entrada=57120 leídos de caché=57000 escritos en caché=0/));
  });

  it("does not try other models when the error is not about the model (bad key)", async () => {
    mockAnthropic(failure(401), claude());
    const response = await (await load())(ask("hola"));
    expect(response.status).toBe(502);
    expect(calls).toHaveLength(1);
  });
});
