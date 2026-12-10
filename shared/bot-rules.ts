// OminiBot: regras prontas por bot (página "Regras" do painel). O servidor guarda o estado de cada bot em
// DATA_DIR/bot-rules/<botId>.json; o hook PreToolUse (server/hooks/omini-rules-hook.ts) lê esse arquivo a cada ação
// e barra o comando ou a edição que uma regra ligada proíbe. Vale para bots que rodam no Claude.

export const BOT_RULES_VERSION = 1 as const;
export const MAX_RULE_WORDS = 50;
export const MAX_RULE_WORD = 200;
export const MAX_RULE_MESSAGE = 600;
export const MAX_CUSTOM_RULES = 30;

export interface RulePreset {
  id: string;
  title: string;
  description: string;
  /** O que o bot lê quando a regra barra a ação. */
  message: string;
  /** Lista editável (palavras, comandos, servidores) que a regra usa. */
  words: string[];
  wordsLabel: string;
  /** Rodapé explicando o limite da regra. */
  note?: string;
}

export interface PresetRuleState {
  id: string;
  enabled: boolean;
  message?: string;
  words?: string[];
}

export interface CustomRule {
  id: string;
  title: string;
  enabled: boolean;
  words: string[];
  message: string;
}

export interface BotRules {
  version: typeof BOT_RULES_VERSION;
  presets: PresetRuleState[];
  custom: CustomRule[];
}

/** Marca que libera um SQL de escrita depois do OK da pessoa (mesmo esquema do mod do Moderna.Net). */
export const DB_OK_MARKER = "OMINI_OK_BANCO";

export const RULE_PRESETS: readonly RulePreset[] = [
  {
    id: "banco-somente-leitura",
    title: "Banco só leitura (SELECT)",
    description: "Em sqlcmd, osql, Invoke-Sqlcmd, sqlplus, psql, mysql e sqlite3, barra comandos que alteram dados ou estrutura. Lê também o arquivo passado em -i.",
    message: `Regra do OminiBot: este bot só pode consultar o banco (SELECT). Mostre o script ao usuário e peça autorização antes de alterar dados ou estrutura. Com o OK explícito dele, inclua o comentário -- ${DB_OK_MARKER} no SQL.`,
    words: ["INSERT", "UPDATE", "DELETE", "DROP", "ALTER", "TRUNCATE", "MERGE", "CREATE", "EXEC", "EXECUTE", "GRANT", "REVOKE", "DENY"],
    wordsLabel: "Comandos SQL barrados",
    note: `Texto entre aspas e comentários não conta. Um SQL com a marca ${DB_OK_MARKER} passa (use só depois do OK da pessoa).`,
  },
  {
    id: "git-arquivos-proibidos",
    title: "Não versionar arquivos sensíveis",
    description: "Barra git add, git commit e git stage que citem um destes arquivos.",
    message: "Regra do OminiBot: este arquivo não pode ir para o git. Tire-o do comando e avise o usuário.",
    words: ["Web.config"],
    wordsLabel: "Arquivos que nunca vão para o git",
    note: "A regra lê o comando: um git add . ou git commit -a que leve o arquivo sem citá-lo não é barrado.",
  },
  {
    id: "producao-proibida",
    title: "Nunca tocar em produção",
    description: "Barra qualquer comando que cite um servidor, base ou endereço de produção da lista.",
    message: "Regra do OminiBot: acesso a produção é proibido para este bot. Não tente outro caminho; avise o usuário.",
    words: [],
    wordsLabel: "Servidores, bases ou endereços de produção (um por linha)",
    note: "Com a lista vazia a regra não barra nada.",
  },
  {
    id: "comandos-destrutivos",
    title: "Sem comandos destrutivos",
    description: "Barra comandos que apagam histórico ou arquivos em massa.",
    message: "Regra do OminiBot: comando destrutivo bloqueado. Explique ao usuário o que pretende fazer e peça que ele mesmo execute, se concordar.",
    words: ["git push --force", "git push -f", "git reset --hard", "git clean -f", "git clean -fd", "git branch -D", "rm -rf", "rm -fr", "Remove-Item -Recurse -Force", "del /s /q", "rmdir /s /q"],
    wordsLabel: "Comandos barrados",
  },
];

export function presetById(id: string): RulePreset | undefined {
  return RULE_PRESETS.find((preset) => preset.id === id);
}

export function emptyBotRules(): BotRules {
  return { version: BOT_RULES_VERSION, presets: [], custom: [] };
}

export function anyRuleEnabled(rules: BotRules): boolean {
  return rules.presets.some((rule) => rule.enabled && presetById(rule.id)) || rules.custom.some((rule) => rule.enabled);
}

function cleanWords(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const words = value.filter((word): word is string => typeof word === "string").map((word) => word.trim()).filter(Boolean).map((word) => word.slice(0, MAX_RULE_WORD));
  return [...new Set(words)].slice(0, MAX_RULE_WORDS);
}

function cleanMessage(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, MAX_RULE_MESSAGE) : undefined;
}

/** Aceita só o formato conhecido; o que vier a mais é descartado. */
export function parseBotRules(value: unknown): BotRules {
  const rules = emptyBotRules();
  if (!value || typeof value !== "object") return rules;
  const raw = value as { presets?: unknown; custom?: unknown };
  if (Array.isArray(raw.presets)) {
    for (const item of raw.presets) {
      if (!item || typeof item !== "object") continue;
      const entry = item as Record<string, unknown>;
      if (typeof entry.id !== "string" || !presetById(entry.id) || rules.presets.some((rule) => rule.id === entry.id)) continue;
      const words = cleanWords(entry.words), message = cleanMessage(entry.message);
      rules.presets.push({ id: entry.id, enabled: entry.enabled === true, ...(words ? { words } : {}), ...(message ? { message } : {}) });
    }
  }
  if (Array.isArray(raw.custom)) {
    for (const item of raw.custom) {
      if (!item || typeof item !== "object" || rules.custom.length >= MAX_CUSTOM_RULES) continue;
      const entry = item as Record<string, unknown>;
      const id = typeof entry.id === "string" && /^[\w-]{1,64}$/.test(entry.id) ? entry.id : null;
      const title = typeof entry.title === "string" ? entry.title.trim().slice(0, 120) : "";
      if (!id || !title || rules.custom.some((rule) => rule.id === id)) continue;
      rules.custom.push({
        id, title, enabled: entry.enabled === true,
        words: cleanWords(entry.words) ?? [],
        message: cleanMessage(entry.message) ?? `Regra do OminiBot "${title}": ação bloqueada. Avise o usuário.`,
      });
    }
  }
  return rules;
}

/** O preset com o que a pessoa editou por cima. */
export function effectivePreset(rules: BotRules, preset: RulePreset): { enabled: boolean; words: string[]; message: string } {
  const state = rules.presets.find((rule) => rule.id === preset.id);
  return { enabled: state?.enabled === true, words: state?.words ?? preset.words, message: state?.message ?? preset.message };
}

// ---------------------------------------------------------------- avaliação

const SHELL_TOOLS = new Set(["Bash", "PowerShell"]);
const FILE_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const DB_CLIENT = /(?:^|[\s"'`/\\;&|(])(?:sqlcmd|osql|invoke-sqlcmd|sqlplus|psql|mysql|sqlite3)(?:\.exe)?(?=$|[\s"'`;&|)])/i;
/** O próprio arquivo de regras: o bot não pode mudar as regras que o vigiam. */
const RULES_STORE = /bot-rules/i;

export interface RuleCheckContext {
  /** Lê um arquivo citado num comando (o SQL de um -i); null quando não dá. */
  readFile?: (path: string) => string | null;
  cwd?: string;
}

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").toLowerCase();
}

function mentions(text: string, word: string): boolean {
  const needle = normalize(word.trim());
  return needle.length > 0 && normalize(text).includes(needle);
}

/** Tira comentários e textos entre aspas do SQL, para "SELECT 'delete'" não contar como DELETE. */
export function sqlWithoutLiterals(sql: string): string {
  return sql.replace(/N?'(?:[^']|'')*'|--[^\n]*|\/\*[\s\S]*?\*\//g, " ");
}

function sqlFilesOf(command: string): string[] {
  const files: string[] = [];
  const pattern = /(?:^|\s)(?:-i|-InputFile)\s+("([^"]+)"|'([^']+)'|(\S+))/gi;
  for (const match of command.matchAll(pattern)) files.push(match[2] ?? match[3] ?? match[4] ?? "");
  return files.filter(Boolean);
}

function lastCd(command: string): string | null {
  let dir: string | null = null;
  for (const match of command.matchAll(/(?:^|[;&|]\s*)(?:cd|Set-Location|sl|pushd)\s+("([^"]+)"|'([^']+)'|([^\s;&|]+))/gi)) dir = match[2] ?? match[3] ?? match[4] ?? dir;
  return dir;
}

function isAbsolutePath(path: string): boolean {
  return /^(?:[a-zA-Z]:[\\/]|[\\/])/.test(path);
}

function joinPath(base: string, path: string): string {
  return `${base.replace(/[\\/]+$/, "")}/${path}`;
}

function dbText(command: string, context: RuleCheckContext): string {
  const parts = [command];
  if (!context.readFile) return command;
  const cd = lastCd(command);
  for (const file of sqlFilesOf(command)) {
    const candidates = isAbsolutePath(file) ? [file] : [cd && isAbsolutePath(cd) ? joinPath(cd, file) : null, cd && context.cwd ? joinPath(joinPath(context.cwd, cd), file) : null, context.cwd ? joinPath(context.cwd, file) : null].filter((path): path is string => Boolean(path));
    for (const candidate of candidates) {
      const text = context.readFile(candidate);
      if (text !== null) { parts.push(text); break; }
    }
  }
  return parts.join("\n");
}

function checkDatabase(command: string, words: string[], context: RuleCheckContext): boolean {
  if (!DB_CLIENT.test(command)) return false;
  const text = dbText(command, context);
  if (text.includes(DB_OK_MARKER)) return false;
  const code = sqlWithoutLiterals(text);
  return words.some((word) => {
    const escaped = word.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return escaped.length > 0 && new RegExp(`\\b${escaped}\\b`, "i").test(code);
  });
}

function checkGitFiles(command: string, words: string[]): boolean {
  if (!/\bgit\b[^\n]*\b(?:add|commit|stage)\b/i.test(command)) return false;
  return words.some((word) => mentions(command, word));
}

function toolText(tool: string, input: Record<string, unknown>): { command: string | null; path: string | null } {
  if (SHELL_TOOLS.has(tool)) return { command: typeof input.command === "string" ? input.command : null, path: null };
  if (FILE_TOOLS.has(tool)) {
    const path = typeof input.file_path === "string" ? input.file_path : typeof input.notebook_path === "string" ? input.notebook_path : null;
    return { command: null, path };
  }
  return { command: null, path: null };
}

/** O motivo para barrar a ação, ou null quando nenhuma regra ligada a proíbe. */
export function checkBotRules(rules: BotRules, tool: string, input: Record<string, unknown>, context: RuleCheckContext = {}): string | null {
  if (!anyRuleEnabled(rules)) return null;
  const { command, path } = toolText(tool, input);
  if (command === null && path === null) return null;
  const text = command ?? path ?? "";
  if (RULES_STORE.test(text)) return "Regra do OminiBot: as regras deste bot só mudam pela página Regras do painel. Não mexa nesses arquivos.";
  for (const preset of RULE_PRESETS) {
    const rule = effectivePreset(rules, preset);
    if (!rule.enabled) continue;
    if (preset.id === "banco-somente-leitura") { if (command !== null && checkDatabase(command, rule.words, context)) return rule.message; continue; }
    if (preset.id === "git-arquivos-proibidos") { if (command !== null && checkGitFiles(command, rule.words)) return rule.message; continue; }
    if (command !== null && rule.words.some((word) => mentions(command, word))) return rule.message;
  }
  for (const rule of rules.custom) {
    if (rule.enabled && rule.words.some((word) => mentions(text, word))) return rule.message;
  }
  return null;
}
