// OminiBot: a condição de uma regra de código (`when` em bot-rules.ts): em que ação ela vale e o que procura.
// É só dado. Quem escreve pode ser um modelo lendo um documento qualquer, então tudo passa por readRuleWhen.

/** Comando de terminal, caminho do arquivo ou o texto que o bot está gravando nele. */
export type RuleOn = "command" | "path" | "content";
export type RuleTestKind = "any" | "all" | "none" | "regex";

export interface RuleTest {
  /** any: tem alguma palavra. all: tem todas. none: não tem nenhuma. regex: casa com `pattern`. */
  is: RuleTestKind;
  words?: string[];
  pattern?: string;
}

export interface RuleWhen {
  on: RuleOn;
  /** Só nestes arquivos ou pastas ("Contratos", "*.sql"). Não vale para comando. */
  files?: string[];
  /** A regra pega quando todos os testes são verdadeiros. */
  tests: RuleTest[];
}

/** true, false, ou null quando não deu para decidir a tempo. */
export type PatternMatcher = (pattern: string, text: string) => boolean | null;

export const MAX_RULE_TESTS = 4;
export const MAX_RULE_FILES = 20;
export const MAX_TEST_WORDS = 50;
export const MAX_TEST_WORD = 200;
export const MAX_RULE_PATTERN = 200;
/** Pedaço de texto entregue de uma vez à expressão, com sobra para o que cai na emenda. */
export const PATTERN_TEXT_CHUNK = 50_000;
const PATTERN_CHUNK_OVERLAP = 1_000;
const MAX_UNBOUNDED_REPEATS = 3;
const MAX_COUNTED_REPEAT = 100;
export const PATTERN_FLAGS = "im";

const ONS: readonly string[] = ["command", "path", "content"];
const KINDS: readonly string[] = ["any", "all", "none", "regex"];

/** Por que esta expressão não é aceita, ou null. Recusa a forma das que podem levar tempo exponencial. */
export function patternProblem(pattern: string): string | null {
  if (!pattern) return "the pattern is empty";
  if (pattern.length > MAX_RULE_PATTERN) return `the pattern is longer than ${MAX_RULE_PATTERN} characters`;
  try {
    if (new RegExp(pattern, PATTERN_FLAGS).test("")) return "the pattern matches empty text, so it would match everything";
  } catch {
    return "the pattern is not a valid regular expression";
  }
  const groups: Array<{ repeats: boolean; choice: boolean }> = [];
  let unbounded = 0;
  let closed: { repeats: boolean; choice: boolean } | null = null;
  for (let i = 0; i < pattern.length;) {
    const char = pattern[i]!;
    const counted = char === "{" ? /^\{(\d+)(,(\d*))?\}/.exec(pattern.slice(i)) : null;
    if (char === "*" || char === "+" || char === "?" || counted) {
      const most = char === "?" ? 1 : !counted ? Infinity : counted[2] === undefined ? Number(counted[1]) : counted[3] ? Number(counted[3]) : Infinity;
      if (most > 1 && closed && (closed.repeats || closed.choice)) return "a repeated group may not contain another repetition or a choice (|)";
      if (most === Infinity) unbounded += 1;
      else if (most > MAX_COUNTED_REPEAT) return `a counted repetition may go up to ${MAX_COUNTED_REPEAT}`;
      for (const group of groups) group.repeats = true;
      closed = null;
      i += counted ? counted[0].length : 1;
      if (pattern[i] === "?") i += 1;
      continue;
    }
    closed = null;
    if (char === "\\") {
      if (/[1-9k]/.test(pattern[i + 1] ?? "")) return "back-references are not allowed";
      i += 2;
    } else if (char === "[") {
      i += 1;
      while (i < pattern.length && pattern[i] !== "]") i += pattern[i] === "\\" ? 2 : 1;
      i += 1;
    } else if (char === "(") {
      if (pattern.startsWith("(?", i) && !pattern.startsWith("(?:", i)) return "only plain groups ( ) and (?: ) are allowed";
      groups.push({ repeats: false, choice: false });
      i += pattern.startsWith("(?:", i) ? 3 : 1;
    } else if (char === ")") {
      closed = groups.pop() ?? null;
      i += 1;
    } else {
      if (char === "|") for (const group of groups) group.choice = true;
      i += 1;
    }
  }
  return unbounded > MAX_UNBOUNDED_REPEATS ? `at most ${MAX_UNBOUNDED_REPEATS} open-ended repetitions (* + {n,}) are allowed` : null;
}

function cleanList(value: unknown, most: number): string[] {
  if (!Array.isArray(value)) return [];
  const list = value.filter((item): item is string => typeof item === "string").map((item) => item.trim().slice(0, MAX_TEST_WORD)).filter(Boolean);
  return [...new Set(list)].slice(0, most);
}

/** Aceita só o formato conhecido. O motivo da recusa é para quem escreveu a regra corrigir. */
export function readRuleWhen(value: unknown): { when: RuleWhen } | { problem: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { problem: "the condition is missing" };
  const raw = value as Record<string, unknown>;
  if (typeof raw.on !== "string" || !ONS.includes(raw.on)) return { problem: "on must be command, path or content" };
  const on = raw.on as RuleOn;
  const files = cleanList(raw.files, MAX_RULE_FILES);
  if (files.length && on === "command") return { problem: "files only applies to path and content rules; for a command, test for the file's name" };
  if (files.some((file) => !/[^*?/\\.\s]/.test(file))) return { problem: "a files entry must name a file, a folder or an extension" };
  const listed = raw.tests === undefined ? [] : raw.tests;
  if (!Array.isArray(listed) || listed.length > MAX_RULE_TESTS) return { problem: `tests must be a list of up to ${MAX_RULE_TESTS}` };
  const tests: RuleTest[] = [];
  for (const item of listed) {
    const test = item && typeof item === "object" ? item as Record<string, unknown> : {};
    if (typeof test.is !== "string" || !KINDS.includes(test.is)) return { problem: "each test's is must be any, all, none or regex" };
    if (test.is === "regex") {
      const pattern = typeof test.pattern === "string" ? test.pattern : "";
      const problem = patternProblem(pattern);
      if (problem) return { problem };
      tests.push({ is: "regex", pattern });
      continue;
    }
    const words = cleanList(test.words, MAX_TEST_WORDS);
    if (!words.length) return { problem: `a test with is: ${test.is} needs words` };
    tests.push({ is: test.is as RuleTestKind, words });
  }
  if (!tests.length && !(on === "path" && files.length)) return { problem: "the rule needs at least one test" };
  if (!files.length && tests.every((test) => test.is === "none")) return { problem: "a rule that only says what is missing would stop everything: add files, or a test for what the action contains" };
  return { when: { on, ...(files.length ? { files } : {}), tests } };
}

// ---------------------------------------------------------------- avaliação

const slashes = (text: string): string => text.replaceAll("\\", "/");
const plain = (text: string): string => slashes(text.normalize("NFC")).replace(/\s+/g, " ").toLowerCase();
const WORD_CHAR = /[\p{L}\p{N}_]/u;

/** `needle` inteiro em `text`: "rm" não é achado em "firmware". Os dois já normalizados. */
function hasWhole(text: string, needle: string): boolean {
  const opens = WORD_CHAR.test(needle[0]!), closes = WORD_CHAR.test(needle.at(-1)!);
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + 1)) {
    const before = text[at - 1], after = text[at + needle.length];
    if (!(opens && before && WORD_CHAR.test(before)) && !(closes && after && WORD_CHAR.test(after))) return true;
  }
  return false;
}

/** `*` vale qualquer trecho e `?` um caractere; tempo no máximo proporcional a texto × padrão. */
function wildcard(pattern: string, text: string): boolean {
  let p = 0, t = 0, star = -1, mark = 0;
  while (t < text.length) {
    if (pattern[p] === "*") { star = p++; mark = t; }
    else if (p < pattern.length && (pattern[p] === "?" || pattern[p] === text[t])) { p += 1; t += 1; }
    else if (star !== -1) { p = star + 1; t = ++mark; }
    else return false;
  }
  while (pattern[p] === "*") p += 1;
  return p === pattern.length;
}

function inFiles(path: string, files: readonly string[]): boolean {
  const full = `/${plain(path)}`;
  return files.some((file) => {
    const wanted = plain(file).replace(/^(?:\.?\/)+|\/+$/g, "").replace(/\*+/g, "*");
    return /[*?]/.test(wanted) ? wildcard(`*/${wanted}`, full) : `${full}/`.includes(`/${wanted}/`);
  });
}

const plainMatcher: PatternMatcher = (pattern, text) => new RegExp(pattern, PATTERN_FLAGS).test(text);

function matchesPattern(pattern: string, text: string, match: PatternMatcher): boolean {
  for (let from = 0; ; from += PATTERN_TEXT_CHUNK - PATTERN_CHUNK_OVERLAP) {
    // Segurança: sem resposta a tempo conta como achado, senão bastaria um texto grande para escapar da regra.
    if (match(pattern, text.slice(from, from + PATTERN_TEXT_CHUNK)) !== false) return true;
    if (from + PATTERN_TEXT_CHUNK >= text.length) return false;
  }
}

export interface RuleAction {
  command: string | null;
  path: string | null;
  /** O texto novo que entra no arquivo. */
  content: string | null;
  /** O arquivo inteiro como vai ficar; null quando não dá para saber. */
  result: () => string | null;
}

/** Se a ação cai na condição. */
export function ruleCatches(when: RuleWhen, action: RuleAction, match: PatternMatcher = plainMatcher): boolean {
  const text = action[when.on];
  if (text === null) return false;
  if (when.files && (action.path === null || !inFiles(action.path, when.files))) return false;
  const searched = plain(text);
  const has = (word: string, where = searched): boolean => hasWhole(where, plain(word));
  return when.tests.every((test) => {
    const words = test.words ?? [];
    if (test.is === "any") return words.some((word) => has(word));
    if (test.is === "all") return words.every((word) => has(word));
    if (test.is === "regex") return matchesPattern(test.pattern ?? "", when.on === "path" ? slashes(text) : text, match);
    // O que falta só se vê no arquivo inteiro: um trecho editado quase nunca traz tudo.
    const whole = when.on === "content" ? action.result() : text;
    return whole !== null && !words.some((word) => has(word, plain(whole)));
  });
}
