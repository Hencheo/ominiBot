// OminiBot: hook PreToolUse das regras do bot (página "Regras"). Claude Code roda isto com o JSON do hook no stdin.
// Lê as regras em OMINI_RULES_FILE a cada chamada (ligar/desligar vale na hora) e, se uma regra ligada proíbe a ação,
// responde "deny" com o motivo. Uma regra que só avisa manda additionalContext sem decisão: a ação segue o caminho normal
// de permissão e nada é liberado aqui. Sem regra que barre ou avise, sai 0 sem escrever nada. stdout é o canal do hook: nada mais nele.
import { readFileSync, statSync } from "node:fs";

import { judgeAction, parseBotRules } from "../../shared/bot-rules.ts";
import { timedPatterns } from "../rule-pattern.ts";

const MAX_INPUT_BYTES = 1024 * 1024;
const MAX_SQL_FILE_BYTES = 2 * 1024 * 1024;
const rulesFile = process.env.OMINI_RULES_FILE ?? "";

const done = (out?: string) => {
  if (out === undefined) process.exit(0);
  process.stdout.write(out, () => process.exit(0));
};
process.stdout.on("error", () => process.exit(0));

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    let data = "";
    let bytes = 0;
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk: string) => {
      bytes += Buffer.byteLength(chunk);
      if (bytes > MAX_INPUT_BYTES) return done();
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data));
    process.stdin.on("error", () => resolve(data));
  });
}

function readSmallFile(path: string): string | null {
  try {
    if (statSync(path).size > MAX_SQL_FILE_BYTES) return null;
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  if (!rulesFile) return done();
  const raw = await readStdin();
  let payload: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return done();
    payload = parsed as Record<string, unknown>;
  } catch {
    return done();
  }
  if (payload.hook_event_name !== "PreToolUse") return done();
  const tool = typeof payload.tool_name === "string" ? payload.tool_name : "";
  const input = payload.tool_input && typeof payload.tool_input === "object" ? payload.tool_input as Record<string, unknown> : {};
  let rulesText: string;
  try {
    rulesText = readFileSync(rulesFile, "utf8");
  } catch {
    return done();
  }
  let rules;
  try {
    rules = parseBotRules(JSON.parse(rulesText));
  } catch {
    return done();
  }
  const { block, warnings } = judgeAction(rules, tool, input, { readFile: readSmallFile, matchPattern: timedPatterns(), cwd: typeof payload.cwd === "string" ? payload.cwd : undefined });
  if (block !== null) return done(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: block } }));
  if (warnings.length) return done(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: warnings.join("\n") } }));
  return done();
}

void main();
