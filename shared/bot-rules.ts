// OminiBot: regras prontas por bot (página "Regras" do painel). O servidor guarda o estado de cada bot em
// DATA_DIR/bot-rules/<botId>.json; o hook PreToolUse (server/hooks/omini-rules-hook.ts) lê esse arquivo a cada ação
// e barra o comando ou a edição que uma regra ligada proíbe. Vale para bots que rodam no Claude.

import { readRuleWhen, ruleCatches, type PatternMatcher, type RuleAction, type RuleWhen } from "./rule-check.ts";

export const BOT_RULES_VERSION = 1 as const;
export const MAX_RULE_WORDS = 50;
export const MAX_RULE_WORD = 200;
export const MAX_RULE_MESSAGE = 600;
export const MAX_CUSTOM_RULES = 30;
export const MAX_RULE_TITLE = 120;
/** Lembretes entram no prompt do bot a cada conversa, por isso poucos e curtos. */
export const MAX_REMINDERS = 12;
export const MAX_REMINDER = 160;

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
  /** A condição de uma regra instalada pelo Chefe de Gabinete. Com ela, `words` não é usado. */
  when?: RuleWhen;
  /** "warn" deixa a ação seguir e só avisa o bot. Sem o campo, barra. */
  effect?: "warn";
  /** O pedido da área de regras que a instalou. */
  request?: string;
}

/** Uma frase que o bot lê e tenta seguir; nada a garante. */
export interface BotReminder {
  id: string;
  text: string;
  enabled: boolean;
  request?: string;
}

export interface BotRules {
  version: typeof BOT_RULES_VERSION;
  presets: PresetRuleState[];
  custom: CustomRule[];
  reminders?: BotReminder[];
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

export function defaultRuleMessage(title: string, effect?: "warn"): string {
  return effect === "warn"
    ? `Regra do OminiBot "${title}": confira se o que você está fazendo respeita esta regra antes de seguir.`
    : `Regra do OminiBot "${title}": ação bloqueada. Avise o usuário.`;
}

const ITEM_ID = /^[\w-]{1,64}$/;
const requestOf = (value: unknown): { request?: string } => typeof value === "string" && ITEM_ID.test(value) ? { request: value } : {};

/** Uma linha só, sem marca de lista. */
export function reminderLine(value: unknown): string {
  return typeof value === "string" ? value.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " ").replace(/^[-*•\s]+/, "").trim() : "";
}

/** Os lembretes ligados, para a parte estável do prompt; vazio quando não há nenhum. */
export function remindersPrompt(rules: BotRules): string {
  const lines = (rules.reminders ?? []).filter((reminder) => reminder.enabled).map((reminder) => `- ${reminder.text}`);
  return lines.length ? `\n\nReminders from the person, to follow in all your work:\n${lines.join("\n")}\n` : "";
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
      const id = typeof entry.id === "string" && ITEM_ID.test(entry.id) ? entry.id : null;
      const title = typeof entry.title === "string" ? entry.title.trim().slice(0, MAX_RULE_TITLE) : "";
      if (!id || !title || rules.custom.some((rule) => rule.id === id)) continue;
      const read = entry.when === undefined ? null : readRuleWhen(entry.when);
      if (read && "problem" in read) continue;
      const effect = entry.effect === "warn" ? "warn" as const : undefined;
      rules.custom.push({
        id, title, enabled: entry.enabled === true,
        words: cleanWords(entry.words) ?? [],
        message: cleanMessage(entry.message) ?? defaultRuleMessage(title, effect),
        ...(read ? { when: read.when } : {}), ...(effect ? { effect } : {}), ...requestOf(entry.request),
      });
    }
  }
  if (Array.isArray((raw as { reminders?: unknown }).reminders)) {
    const reminders: BotReminder[] = [];
    for (const item of (raw as { reminders: unknown[] }).reminders) {
      if (!item || typeof item !== "object" || reminders.length >= MAX_REMINDERS) continue;
      const entry = item as Record<string, unknown>;
      const text = reminderLine(entry.text).slice(0, MAX_REMINDER);
      if (typeof entry.id !== "string" || !ITEM_ID.test(entry.id) || !text || reminders.some((reminder) => reminder.id === entry.id)) continue;
      reminders.push({ id: entry.id, text, enabled: entry.enabled === true, ...requestOf(entry.request) });
    }
    if (reminders.length) rules.reminders = reminders;
  }
  return rules;
}

/** Os ids que uma página aberta conhece, para o servidor saber o que ela não viu. */
export function ruleIds(rules: BotRules): string[] {
  return [...rules.custom, ...rules.reminders ?? []].map((item) => item.id);
}

/** O que a página salvou, mais o que o Chefe de Gabinete instalou depois que ela abriu: sem isso, salvar apagaria a regra nova. */
export function keepUnseenRules(saved: BotRules, stored: BotRules, seen: readonly string[]): BotRules {
  const missed = <T extends { id: string; request?: string }>(items: readonly T[], kept: readonly T[]) =>
    items.filter((item) => item.request !== undefined && !seen.includes(item.id) && !kept.some((other) => other.id === item.id));
  const reminders = [...saved.reminders ?? [], ...missed(stored.reminders ?? [], saved.reminders ?? [])];
  return { ...saved, custom: [...saved.custom, ...missed(stored.custom, saved.custom)], ...(reminders.length ? { reminders } : {}) };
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
  /** Roda uma expressão regular com tempo limitado (server/rule-pattern.ts). */
  matchPattern?: PatternMatcher;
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

const str = (value: unknown): string | null => typeof value === "string" ? value : null;

/** O arquivo depois das trocas, ou null quando ele não pode ser lido ou o trecho não está nele. */
function afterEdits(file: string | null, edits: ReadonlyArray<Record<string, unknown>>): string | null {
  let text = file === null ? null : file.replaceAll("\r\n", "\n");
  for (const edit of edits) {
    const from = str(edit.old_string)?.replaceAll("\r\n", "\n") ?? null, to = str(edit.new_string)?.replaceAll("\r\n", "\n") ?? null;
    if (from === null || to === null) return null;
    if (from === "") { text = to; continue; }
    const at = text?.indexOf(from) ?? -1;
    if (text === null || at === -1) return null;
    text = edit.replace_all === true ? text.split(from).join(to) : text.slice(0, at) + to + text.slice(at + from.length);
  }
  return text;
}

function actionOf(tool: string, input: Record<string, unknown>, context: RuleCheckContext): RuleAction {
  const { command, path } = toolText(tool, input);
  const none = () => null;
  if (path === null) return { command, path, content: null, result: none };
  if (tool === "Write") { const content = str(input.content); return { command, path, content, result: () => content }; }
  if (tool === "NotebookEdit") return { command, path, content: str(input.new_source), result: none };
  const edits = tool === "MultiEdit" && Array.isArray(input.edits)
    ? input.edits.filter((edit): edit is Record<string, unknown> => Boolean(edit) && typeof edit === "object") : [input];
  const added = edits.map((edit) => str(edit.new_string)).filter((text) => text !== null);
  const where = isAbsolutePath(path) || !context.cwd ? path : joinPath(context.cwd, path);
  return { command, path, content: added.length ? added.join("\n") : null, result: () => afterEdits(context.readFile?.(where) ?? null, edits) };
}

export interface RuleVerdict {
  /** O motivo para barrar, ou null. */
  block: string | null;
  /** O que avisar ao bot sem barrar. */
  warnings: string[];
}

/** O motivo para barrar a ação, ou null quando nenhuma regra ligada a proíbe. */
export function checkBotRules(rules: BotRules, tool: string, input: Record<string, unknown>, context: RuleCheckContext = {}): string | null {
  return judgeAction(rules, tool, input, context).block;
}

/** O que as regras ligadas dizem desta ação. É a função que o hook usa e que prova os exemplos antes de instalar. */
export function judgeAction(rules: BotRules, tool: string, input: Record<string, unknown>, context: RuleCheckContext = {}): RuleVerdict {
  const warnings: string[] = [];
  const block = blockReason(rules, tool, input, context, warnings);
  return { block, warnings: block === null ? warnings : [] };
}

function blockReason(rules: BotRules, tool: string, input: Record<string, unknown>, context: RuleCheckContext, warnings: string[]): string | null {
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
  const action = actionOf(tool, input, context);
  for (const rule of rules.custom) {
    if (!rule.enabled) continue;
    if (!(rule.when ? ruleCatches(rule.when, action, context.matchPattern) : rule.words.some((word) => mentions(text, word)))) continue;
    if (rule.effect !== "warn") return rule.message;
    warnings.push(rule.message);
  }
  return null;
}

// ---------------------------------------------------------------- prova com exemplos

export interface RuleExample { command?: string; file?: string; content?: string }

function tryExample(rule: CustomRule, example: RuleExample, context: RuleCheckContext): boolean | null {
  const on = rule.when?.on;
  const shown = on === "command" ? example.command : on === "content" ? example.content : example.file;
  if (!shown?.trim() || (on !== "command" && !example.file?.trim())) return null;
  const [tool, input] = on === "command"
    ? ["Bash", { command: shown }] as const
    : ["Write", { file_path: example.file, content: example.content ?? "" }] as const;
  const verdict = judgeAction({ ...emptyBotRules(), custom: [{ ...rule, enabled: true }] }, tool, input, context);
  return verdict.block === rule.message || verdict.warnings.includes(rule.message);
}

/** Roda a regra nos dois exemplos que vieram com ela. null quando ela pega o primeiro e deixa passar o segundo. */
export function proveRule(rule: CustomRule, caught: RuleExample, allowed: RuleExample, context: RuleCheckContext = {}): string | null {
  const needs = rule.when?.on === "command" ? "command" : rule.when?.on === "content" ? "file and content" : "file";
  const first = tryExample(rule, caught, context), second = tryExample(rule, allowed, context);
  if (first === null || second === null) return `both examples need ${needs}`;
  if (!first) return "the caught example was not caught by the rule";
  return second ? "the allowed example was caught by the rule" : null;
}
