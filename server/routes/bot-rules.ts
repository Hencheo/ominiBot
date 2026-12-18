// OminiBot: GET/PUT /api/bots/:id/rules — as regras da página "Regras" do painel do bot.
import { readBotRules, saveBotRules } from "../bot-rules.ts";
import type { Store } from "../store.ts";
import { keepUnseenRules, parseBotRules, RULE_PRESETS } from "../../shared/bot-rules.ts";
import { PASS, type RouteHandler } from "./table.ts";

export function createBotRulesRoutes(deps: { store: Store; enforced(botId: string): boolean }): RouteHandler {
  const { store, enforced } = deps;
  return async ({ req, res, path, method, json, readBody }) => {
    const m = path.match(/^\/api\/bots\/([\w-]+)\/rules$/);
    if (!m) return PASS;
    const bot = store.bot(m[1]!);
    if (!bot) return json(res, 404, { error: "no such bot" });
    if (method === "GET") return json(res, 200, { rules: readBotRules(bot.id), presets: RULE_PRESETS, enforced: enforced(bot.id) });
    if (method === "PUT") {
      const body = await readBody(req);
      if (!body || typeof body !== "object") return json(res, 400, { error: "expected the rules object" });
      const { seen } = body as { seen?: unknown };
      const merged = Array.isArray(seen) ? keepUnseenRules(parseBotRules(body), readBotRules(bot.id), seen.filter((id): id is string => typeof id === "string")) : body;
      return json(res, 200, { rules: saveBotRules(bot.id, merged), presets: RULE_PRESETS, enforced: enforced(bot.id) });
    }
    return PASS;
  };
}
