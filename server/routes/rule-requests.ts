// OminiBot: a área de regras do Chefe de Gabinete (/api/bots/:chefe/rule-requests) e a entrega do Chefe (install_rules).
import { existsSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { basename, dirname, resolve } from "node:path";

import { atLeast, type BotAccessLevel } from "../../shared/bot-access.ts";
import { MAX_RULE_REQUEST_FILES, MAX_RULE_REQUEST_TEXT } from "../../shared/rule-requests.ts";
import { composeMessage, type Attachment } from "../../src/lib/composer-attachments.ts";
import type { json as sendJson } from "../harness/http.ts";
import type { RequestAuth } from "../request-auth.ts";
import type { RuleRequest, RuleRequests } from "../rule-requests.ts";
import type { BotRecord } from "../store.ts";
import { PASS, type RouteHandler } from "./table.ts";

export const RULE_INSTALL_PATH = "/api/internal/rule-install";

export interface RuleRequestRouteDeps {
  requests: RuleRequests;
  bot(id: string): BotRecord | null | undefined;
  bots(): readonly BotRecord[];
  levelOf(auth: RequestAuth, botId: string): BotAccessLevel;
  /** Quem pede, num servidor com várias pessoas. */
  person(auth: RequestAuth): string | undefined;
  attachmentsDir: string;
  openThread(auth: RequestAuth, chiefId: string, title: string): string | null;
  dropThread(chiefId: string, threadId: string): void;
  send(auth: RequestAuth, chiefId: string, threadId: string, text: string): Promise<unknown>;
}

const isChief = (bot: BotRecord | null | undefined): bot is BotRecord => bot?.chiefOfStaff === true && !bot.hidden;

export function createRuleRequestRoutes(deps: RuleRequestRouteDeps) {
  const { requests } = deps;
  /** O mesmo que mudar as regras de um bot pela página dele pede. */
  const mayChange = (auth: RequestAuth, botId: string) => atLeast(deps.levelOf(auth, botId), "chat");
  const sees = (auth: RequestAuth, request: RuleRequest) => auth.scopes.includes("admin") || (request.by !== undefined && request.by === deps.person(auth));
  const changeable = (auth: RequestAuth) => deps.bots().filter((bot) => !bot.hidden && mayChange(auth, bot.id)).map((bot) => bot.id);

  /** Os destinos pedidos, se a pessoa pode mudar todos; null quando não. */
  function targetsOf(auth: RequestAuth, value: unknown): string[] | null {
    const can = changeable(auth);
    if (value === "all") return can.length ? can : null;
    if (!Array.isArray(value) || !value.length || value.some((id) => typeof id !== "string" || !can.includes(id))) return null;
    return [...new Set(value as string[])];
  }

  function filesOf(value: unknown): Attachment[] | null {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > MAX_RULE_REQUEST_FILES) return null;
    const files: Attachment[] = [];
    for (const item of value) {
      const { path, name, kind } = (item ?? {}) as Record<string, unknown>;
      // Segurança: só um arquivo que a pessoa enviou agora, nunca um caminho qualquer do computador.
      if (typeof path !== "string" || typeof name !== "string" || resolve(dirname(path)) !== resolve(deps.attachmentsDir) || !existsSync(path)) return null;
      const file = { id: basename(path), path, name: name.slice(0, 200), size: 0 };
      files.push(kind === "image" ? { ...file, kind: "image", mime: "" } : { ...file, kind: "file" });
    }
    return files;
  }

  const route: RouteHandler = async ({ req, res, path, method, auth, json, readBody }) => {
    const m = path.match(/^\/api\/bots\/([\w-]+)\/rule-requests(?:\/([\w-]+)\/(targets|undo))?$/);
    if (!m) return PASS;
    const chief = deps.bot(m[1]!);
    if (!isChief(chief)) return json(res, 404, { error: "no such Chief of Staff" });
    if (!m[2] && method === "GET") {
      return json(res, 200, { requests: requests.of(chief.id).filter((request) => sees(auth, request)).map(requests.wire) });
    }
    if (method !== "POST") return PASS;
    const body = (await readBody(req) ?? {}) as Record<string, unknown>;

    if (!m[2]) {
      const text = typeof body.text === "string" ? body.text.trim() : "", files = filesOf(body.files);
      if (text.length > MAX_RULE_REQUEST_TEXT) return json(res, 400, { error: `text may have up to ${MAX_RULE_REQUEST_TEXT} characters` });
      if (!files) return json(res, 400, { error: `files must be up to ${MAX_RULE_REQUEST_FILES} uploaded attachments` });
      if (!text && !files.length) return json(res, 400, { error: "write a rule or attach a document" });
      const targets = body.targets === "ask" ? null : targetsOf(auth, body.targets);
      if (body.targets !== "ask" && !targets) return json(res, 400, { error: "targets must be ask, all, or bots you can change" });
      const threadId = deps.openThread(auth, chief.id, typeof body.title === "string" ? body.title.trim().slice(0, 80) : "");
      if (!threadId) return json(res, 500, { error: "couldn't open the conversation for this request" });
      const by = deps.person(auth);
      const request = requests.create({ chiefId: chief.id, threadId, text, files: files.map((file) => "name" in file ? String(file.name) : ""), targets, allowed: changeable(auth), ...(by ? { by } : {}) });
      try {
        await deps.send(auth, chief.id, threadId, composeMessage(text, files));
      } catch (error) {
        requests.discard(request.id);
        deps.dropThread(chief.id, threadId);
        throw error;
      }
      return json(res, 201, { request: requests.wire(request) });
    }

    const request = requests.get(m[2]);
    if (!request || request.chiefId !== chief.id || !sees(auth, request)) return json(res, 404, { error: "no such request" });
    if (m[3] === "targets") {
      const targets = targetsOf(auth, body.targets);
      if (!targets) return json(res, 400, { error: "targets must be all, or bots you can change" });
      if (!requests.choose(request, targets)) return json(res, 409, { error: "this request is not waiting for a choice" });
      return json(res, 200, { request: requests.wire(request) });
    }
    if ((request.installed ?? []).some(({ botId }) => deps.bot(botId) && !mayChange(auth, botId))) return json(res, 403, { error: "you can't change every bot this request reached" });
    requests.undo(request);
    return json(res, 200, { request: requests.wire(request) });
  };

  /** A chamada da ferramenta. O turno diz quem chama e de qual conversa; o corpo não diz nem um nem outro. */
  async function internal(ctx: {
    method: string; path: string; res: ServerResponse; json: typeof sendJson; readBody(): Promise<unknown>;
    turn: { botId: string; threadId: string; depth: number }; requireActive(): void;
  }): Promise<typeof PASS | void> {
    if (ctx.method !== "POST" || ctx.path !== RULE_INSTALL_PATH) return PASS;
    const body = await ctx.readBody();
    ctx.requireActive();
    if (!isChief(deps.bot(ctx.turn.botId))) return ctx.json(ctx.res, 403, { error: "Only the Chief of Staff can install rules." });
    const request = requests.forThread(ctx.turn.threadId);
    if (!request || request.chiefId !== ctx.turn.botId || ctx.turn.depth !== 0) {
      return ctx.json(ctx.res, 403, { error: "Rules are installed only from a request the person opened in the Rules area." });
    }
    const result = requests.deliver(request, body);
    return "error" in result ? ctx.json(ctx.res, 400, result) : ctx.json(ctx.res, 200, result);
  }

  return { route, internal };
}
