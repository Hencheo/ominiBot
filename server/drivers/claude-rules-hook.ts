// OminiBot: o hook PreToolUse que aplica as regras do bot (página "Regras"). Mesmo jeito de chamar do claude-hooks.ts:
// no Windows `command` + `args` (Claude Code inicia o processo ele mesmo); fora dele, uma linha de shell com aspas simples.
const RULE_TOOLS = "Bash|PowerShell|Edit|Write|MultiEdit|NotebookEdit";

export function claudeRulesHookSettings(helperPath: string, platform: NodeJS.Platform = process.platform): Record<string, unknown> {
  const hook = platform === "win32"
    ? { type: "command", command: process.execPath, args: [helperPath], timeout: 10 }
    : { type: "command", command: [process.execPath, helperPath].map((path) => `'${path.replace(/'/g, "'\\''")}'`).join(" "), timeout: 10 };
  return { PreToolUse: [{ matcher: RULE_TOOLS, hooks: [hook] }] };
}

/** Junta o PreToolUse das regras aos hooks que o OminiBot já pôs, sem tirar nenhum. */
export function withRulesHook(hooks: unknown, helperPath: string, platform: NodeJS.Platform = process.platform): Record<string, unknown> {
  const current = hooks && typeof hooks === "object" ? { ...(hooks as Record<string, unknown>) } : {};
  const rules = claudeRulesHookSettings(helperPath, platform).PreToolUse as unknown[];
  const existing = Array.isArray(current.PreToolUse) ? current.PreToolUse : [];
  return { ...current, PreToolUse: [...existing, ...rules] };
}
