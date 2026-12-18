import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { checkBotRules, remindersPrompt } from "../shared/bot-rules.ts";
import { readBotRules, saveBotRules } from "./bot-rules.ts";
import { createRuleRequestRoutes, RULE_INSTALL_PATH } from "./routes/rule-requests.ts";
import { PASS } from "./routes/table.ts";
import { createRuleRequests, namesBot } from "./rule-requests.ts";
import { buildSystemPrompt } from "./system-prompt.ts";
import type { BotRecord } from "./store.ts";

const CHIEF = "chief", ANA = "ana", BOB = "bob";
const lock = { title: "Não apagar a pasta Contratos", on: "command", tests: [{ is: "any", words: ["rm", "del"] }, { is: "any", words: ["Contratos"] }], caught: { command: "rm -r Contratos" }, allowed: { command: "ls Contratos" } };
const good = { rules: [lock], reminders: ["Responda em português"], ignored: [{ text: "Bom dia", why: "É só um cumprimento" }] };

let dir: string, bots: BotRecord[], levels: Record<string, string>, sent: string[], clock: number, working: boolean, sendFails: boolean;
const make = () => createRuleRequests({ dataDir: dir, bots: () => bots.filter((bot) => !bot.hidden), enforced: (id) => id !== BOB, working: () => working, now: () => clock });
let requests: ReturnType<typeof make>, routes: ReturnType<typeof createRuleRequestRoutes>;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "omini-rule-requests-"));
  mkdirSync(join(dir, "attachments"));
  bots = [{ id: CHIEF, name: "Chefe", chiefOfStaff: true }, { id: ANA, name: "Ana" }, { id: BOB, name: "Zé Bob" }] as BotRecord[];
  levels = {}; sent = []; clock = 1_000; working = true; sendFails = false;
  requests = make();
  let threads = 0;
  routes = createRuleRequestRoutes({
    requests, bot: (id) => bots.find((bot) => bot.id === id), bots: () => bots, levelOf: (_auth, id) => (levels[id] ?? "edit") as "edit", person: (auth) => auth.kind === "session" ? "p1" : undefined,
    attachmentsDir: join(dir, "attachments"), openThread: () => `t${++threads}`, dropThread: (_chief, thread) => void sent.push(`drop ${thread}`),
    send: async (_auth, _chief, _thread, text) => { if (sendFails) throw Object.assign(new Error("cap"), { status: 409 }); sent.push(text); },
  });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const admin = { kind: "loopback", scopes: ["admin"] };
async function call(method: string, path: string, body?: unknown, auth: unknown = admin) {
  let answer = { status: 0, body: {} as any };
  const json = (_res: ServerResponse, status: number, value: unknown) => { answer = { status, body: value }; };
  await routes.route({ method, path: `/api/bots/${path}`, auth, json, readBody: async () => body } as never);
  return answer;
}
async function tool(body: unknown, turn = { botId: CHIEF, threadId: "t1", depth: 0 }) {
  let answer = { status: 0, body: {} as any };
  const passed = await routes.internal({ method: "POST", path: RULE_INSTALL_PATH, res: {} as ServerResponse, json: ((_res: unknown, status: number, value: unknown) => { answer = { status, body: value }; }) as never, readBody: async () => body, turn, requireActive: () => {} });
  expect(passed).not.toBe(PASS);
  return answer;
}
const open = async (targets: unknown, text = "Nunca apague a pasta Contratos") => (await call("POST", `${CHIEF}/rule-requests`, { text, targets })).body.request;
const rules = (id: string) => readBotRules(id, dir);

describe("pedido e permissão", () => {
  it("só existe no Chefe de Gabinete", async () => {
    expect((await call("GET", `${ANA}/rule-requests`)).status).toBe(404);
    expect((await call("POST", `${ANA}/rule-requests`, { text: "x", targets: "all" })).status).toBe(404);
  });

  it("a ferramenta recusa quem não é o Chefe, outra conversa, e trabalho vindo de outro bot", async () => {
    await open([ANA]);
    for (const turn of [{ botId: ANA, threadId: "t1", depth: 0 }, { botId: CHIEF, threadId: "t9", depth: 0 }, { botId: CHIEF, threadId: "t1", depth: 1 }]) {
      expect((await tool(good, turn)).status).toBe(403);
    }
    bots[0]!.chiefOfStaff = false;
    expect((await tool(good)).status).toBe(403);
    expect(rules(ANA).custom).toEqual([]);
  });

  it("um pedido serve uma vez", async () => {
    await open([ANA]);
    expect((await tool(good)).status).toBe(200);
    expect((await tool(good)).status).toBe(400);
    expect(rules(ANA).custom).toHaveLength(1);
  });

  it("não aceita bot que a pessoa não pode mudar, nem arquivo de fora", async () => {
    levels[ANA] = "view";
    expect((await call("POST", `${CHIEF}/rule-requests`, { text: "x", targets: [ANA] })).status).toBe(400);
    expect((await call("POST", `${CHIEF}/rule-requests`, { text: "x", targets: "ask", files: [{ path: join(dir, "segredo.txt"), name: "a" }] })).status).toBe(400);
    expect((await open("all")).state).toBe("reading");
    expect(requests.forThread("t1")!.targets).toEqual([CHIEF, BOB]);
  });

  it("manda ao Chefe o texto e o documento", async () => {
    const path = join(dir, "attachments", "a.pdf");
    writeFileSync(path, "x");
    const { body } = await call("POST", `${CHIEF}/rule-requests`, { text: "", targets: "ask", files: [{ path, name: "regras.pdf" }] });
    expect(body.request.files).toEqual(["regras.pdf"]);
    expect(sent[0]).toContain("<attached-file");
  });

  it("se o turno não começa, não sobra pedido nem conversa", async () => {
    sendFails = true;
    await expect(call("POST", `${CHIEF}/rule-requests`, { text: "x", targets: "all" })).rejects.toThrow("cap");
    expect(requests.of(CHIEF)).toEqual([]);
    expect(sent).toEqual(["drop t1"]);
  });

  it("cada pessoa vê só os próprios pedidos", async () => {
    await open([ANA]);
    const member = { kind: "session", scopes: [] };
    expect((await call("GET", `${CHIEF}/rule-requests`, undefined, member)).body.requests).toEqual([]);
    expect((await call("POST", `${CHIEF}/rule-requests/${requests.of(CHIEF)[0]!.id}/undo`, {}, member)).status).toBe(404);
  });
});

describe("instalar", () => {
  it("instala nos bots do pedido, não nos que o modelo citar, e mostra o resultado", async () => {
    await open([BOB]);
    await tool({ ...good, bots: ["Ana"] });
    expect(rules(ANA).custom).toEqual([]);
    expect(checkBotRules(rules(BOB), "Bash", { command: "del Contratos\\a" })).toContain("Não apagar");
    expect(remindersPrompt(rules(BOB))).toContain("- Responda em português");
    const [shown] = (await call("GET", `${CHIEF}/rule-requests`)).body.requests;
    expect(shown).toMatchObject({ state: "done", locks: [{ title: lock.title }], reminders: good.reminders, ignored: good.ignored, bots: [{ id: BOB, name: "Zé Bob", enforced: false }] });
  });

  it("se um exemplo falha, não instala nada e diz qual regra corrigir", async () => {
    await open([ANA]);
    const answer = await tool({ ...good, rules: [lock, { ...lock, title: "Outra", allowed: lock.caught }, { ...lock, title: "Regex", tests: [{ is: "regex", pattern: "(a+)+" }] }] });
    expect(answer.status).toBe(400);
    expect(answer.body.error).toContain("Rule 2 (Outra): the allowed example was caught");
    expect(answer.body.error).toContain("Rule 3 (Regex)");
    expect(rules(ANA)).toEqual({ version: 1, presets: [], custom: [] });
    expect((await tool(good)).status).toBe(200);
  });

  it("recusa lembrete comprido e entrega vazia", async () => {
    await open([ANA]);
    expect((await tool({ reminders: ["x".repeat(161)] })).body.error).toContain("160");
    expect((await tool({})).status).toBe(400);
    expect((await tool("texto")).status).toBe(400);
  });

  it("regra repetida não entra duas vezes, e bot cheio avisa", async () => {
    await open([ANA]);
    await tool(good);
    saveBotRules(BOB, { custom: Array.from({ length: 30 }, (_, index) => ({ id: `x${index}`, title: "x", enabled: true, words: ["zzz"] })) }, dir);
    await open([ANA, BOB]);
    await tool({ rules: [lock] }, { botId: CHIEF, threadId: "t2", depth: 0 });
    const shown = requests.wire(requests.forThread("t2")!);
    expect(shown.ignored.map((part) => part.why)).toEqual([{ code: "already", bot: "Ana" }, { code: "full", bot: "Zé Bob" }]);
    expect(shown.locks).toEqual([]);
    expect(rules(ANA).custom).toHaveLength(1);
  });
});

describe("lembretes no prompt", () => {
  const built = (id: string) => buildSystemPrompt("P", "", [{ id: "reminders", label: "Reminders", text: remindersPrompt(rules(id)) }]);

  it("entram na parte estável só do bot que os tem; nos outros não mudam um byte", async () => {
    await open([ANA]);
    await tool(good);
    expect(built(ANA).stable).toContain("- Responda em português");
    expect(built(ANA).volatile).toBe("");
    expect(built(BOB).text).toBe(buildSystemPrompt("P", "", []).text);
  });

  it("os três lugares que montam o prompt os incluem: conversa, sala e pré-visualização", () => {
    const source = readFileSync(join(import.meta.dirname, "index.ts"), "utf8");
    expect(source.match(/= buildSystemPrompt\(/g)).toHaveLength(3);
    expect(source.match(/remindersPart\(bot\.id\)/g)).toHaveLength(3);
  });
});

describe("falta escolher", () => {
  it("sem bot escolhido nem citado, espera a pessoa e instala sem chamar o Chefe de novo", async () => {
    const { id } = await open("ask");
    expect((await tool({ ...good, bots: ["Ana"] })).body.text).toContain("not installed yet");
    expect(rules(ANA).custom).toEqual([]);
    expect(requests.wire(requests.get(id)!).state).toBe("choose");
    expect((await call("POST", `${CHIEF}/rule-requests/${id}/targets`, { targets: ["nada"] })).status).toBe(400);
    const { body } = await call("POST", `${CHIEF}/rule-requests/${id}/targets`, { targets: [ANA] });
    expect(body.request.state).toBe("done");
    expect(rules(ANA).custom).toHaveLength(1);
    expect((await call("POST", `${CHIEF}/rule-requests/${id}/targets`, { targets: [BOB] })).status).toBe(409);
  });

  it("o Chefe indica o bot só quando a pessoa escreveu o nome", async () => {
    await open("ask", "O ze bob nunca pode apagar Contratos");
    await tool({ ...good, bots: ["Zé Bob"] });
    expect(rules(BOB).custom).toHaveLength(1);
    expect(namesBot("A banana", "Ana")).toBe(false);
    expect(namesBot("fale com a ANA!", "Ana")).toBe(true);
  });

  it("nome repetido em dois bots não é escolha", async () => {
    bots[2]!.name = "Ana";
    await open("ask", "A Ana não pode");
    await tool({ ...good, bots: ["Ana"] });
    expect(requests.forThread("t1")!.state).toBe("choose");
  });

  it("não indica bot que quem pediu não pode mudar", async () => {
    levels[ANA] = "view";
    await open("ask", "A Ana não pode");
    await tool({ ...good, bots: ["Ana"] });
    expect(requests.forThread("t1")!.state).toBe("choose");
  });
});

describe("desfazer e retomar", () => {
  it("tira só o que o pedido pôs e deixa o que mudou depois", async () => {
    saveBotRules(ANA, { custom: [{ id: "antes", title: "Antes", enabled: true, words: ["a"] }] }, dir);
    const { id } = await open([ANA]);
    await tool(good);
    const now = rules(ANA);
    saveBotRules(ANA, { ...now, presets: [{ id: "comandos-destrutivos", enabled: true }], custom: [...now.custom, { id: "depois", title: "Depois", enabled: true, words: ["b"], message: "m" }], reminders: [...now.reminders!, { id: "meu", text: "meu", enabled: true }] }, dir);
    expect((await call("POST", `${CHIEF}/rule-requests/${id}/undo`, {})).body.request.state).toBe("undone");
    expect(rules(ANA).custom.map((rule) => rule.id)).toEqual(["antes", "depois"]);
    expect(rules(ANA).reminders!.map((reminder) => reminder.id)).toEqual(["meu"]);
    expect(rules(ANA).presets).toHaveLength(1);
  });

  it("cancelar um pedido aberto fecha a ferramenta", async () => {
    const { id } = await open([ANA]);
    await call("POST", `${CHIEF}/rule-requests/${id}/undo`, {});
    expect((await tool(good)).status).toBe(400);
  });

  it("sobrevive a reiniciar, e mostra quando o Chefe parou sem entregar", async () => {
    const { id } = await open([ANA]);
    const again = make();
    expect(again.wire(again.get(id)!).state).toBe("reading");
    working = false; clock += 60_000;
    expect(again.wire(again.get(id)!).state).toBe("stopped");
    expect(readFileSync(join(dir, "bot-rules-requests.json"), "utf8")).toContain(id);
  });

  it("só a conversa do pedido ganha instruções", async () => {
    await open("ask");
    expect(requests.prompt("t1")).toContain("The person chose no bot");
    expect(requests.prompt("t2")).toBe("");
  });
});
