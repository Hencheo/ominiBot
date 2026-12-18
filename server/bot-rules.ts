// OminiBot: onde ficam as regras de cada bot (página "Regras" do painel) e qual arquivo o hook do Claude lê.
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";
import { anyRuleEnabled, emptyBotRules, parseBotRules, type BotRules } from "../shared/bot-rules.ts";

const BOT_ID = /^[\w-]{1,128}$/;

export function botRulesDir(dataDir: string = DATA_DIR): string {
  return join(dataDir, "bot-rules");
}

export function botRulesFile(botId: string, dataDir: string = DATA_DIR): string | null {
  return BOT_ID.test(botId) ? join(botRulesDir(dataDir), `${botId}.json`) : null;
}

export function readBotRules(botId: string, dataDir: string = DATA_DIR): BotRules {
  const file = botRulesFile(botId, dataDir);
  if (!file || !existsSync(file)) return emptyBotRules();
  try {
    return parseBotRules(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return emptyBotRules();
  }
}

export function saveBotRules(botId: string, value: unknown, dataDir: string = DATA_DIR): BotRules {
  const file = botRulesFile(botId, dataDir);
  if (!file) throw new Error("invalid bot id");
  const rules = parseBotRules(value);
  mkdirSync(botRulesDir(dataDir), { recursive: true, mode: 0o700 });
  writeFileAtomic(file, `${JSON.stringify(rules, null, 2)}\n`, { mode: 0o600 });
  return rules;
}

export function removeBotRules(botId: string, dataDir: string = DATA_DIR): void {
  const file = botRulesFile(botId, dataDir);
  if (file) rmSync(file, { force: true });
}

/** O arquivo que o hook PreToolUse lê, quando o bot tem ao menos uma regra ligada; senão null (nenhum hook a mais). */
export function activeBotRulesFile(botId: string | undefined, dataDir: string = DATA_DIR): string | null {
  if (!botId) return null;
  const file = botRulesFile(botId, dataDir);
  return file && existsSync(file) && anyRuleEnabled(readBotRules(botId, dataDir)) ? file : null;
}
