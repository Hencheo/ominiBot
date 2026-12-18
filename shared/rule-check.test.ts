import { describe, expect, it } from "vitest";

import { checkBotRules, judgeAction, keepUnseenRules, parseBotRules, proveRule, remindersPrompt, ruleIds, type BotRules } from "./bot-rules";
import { patternProblem, readRuleWhen } from "./rule-check";

const rule = (when: unknown, extra: object = {}): BotRules => parseBotRules({ custom: [{ id: "r1", title: "T", enabled: true, message: "não", when, ...extra }] });
const bash = (command: string) => ({ command });

describe("condição das regras", () => {
  it("comando: precisa de todos os testes e acha só a palavra inteira", () => {
    const rules = rule({ on: "command", tests: [{ is: "any", words: ["rm", "del"] }, { is: "any", words: ["Contratos"] }] });
    expect(checkBotRules(rules, "Bash", bash("rm -r docs\\contratos\\a.txt"))).toBe("não");
    expect(checkBotRules(rules, "PowerShell", bash("del Contratos/a.txt"))).toBe("não");
    expect(checkBotRules(rules, "Bash", bash("ls Contratos"))).toBeNull();
    expect(checkBotRules(rules, "Bash", bash("cat firmware Contratos"))).toBeNull();
    expect(checkBotRules(rules, "Write", { file_path: "Contratos/rm", content: "rm" })).toBeNull();
  });

  it("não contém: só pega quando o resto da condição aparece", () => {
    const rules = rule({ on: "command", tests: [{ is: "all", words: ["git", "push"] }, { is: "none", words: ["--dry-run"] }] });
    expect(checkBotRules(rules, "Bash", bash("git push origin x"))).toBe("não");
    expect(checkBotRules(rules, "Bash", bash("git push --dry-run"))).toBeNull();
    expect(checkBotRules(rules, "Bash", bash("ls"))).toBeNull();
  });

  it("caminho: pasta, extensão e curinga, com qualquer barra", () => {
    const rules = rule({ on: "path", files: ["Contratos", "*.sql"], tests: [] });
    for (const path of ["C:\\x\\Contratos\\a.txt", "contratos/b.md", "db/q.SQL"]) expect(checkBotRules(rules, "Edit", { file_path: path }), path).toBe("não");
    for (const path of ["C:/x/MeusContratos/a.txt", "db/q.sql.txt"]) expect(checkBotRules(rules, "Edit", { file_path: path }), path).toBeNull();
  });

  it("conteúdo: olha o que é gravado, e só nos arquivos escolhidos", () => {
    const rules = rule({ on: "content", files: ["*.ts"], tests: [{ is: "any", words: ["console.log"] }] });
    expect(checkBotRules(rules, "Write", { file_path: "a.ts", content: "console.log(1)" })).toBe("não");
    expect(checkBotRules(rules, "Edit", { file_path: "a.ts", old_string: "console.log(1)", new_string: "log(1)" })).toBeNull();
    expect(checkBotRules(rules, "MultiEdit", { file_path: "a.ts", edits: [{ new_string: "a" }, { new_string: "console.log(2)" }] })).toBe("não");
    expect(checkBotRules(rules, "Write", { file_path: "a.js", content: "console.log(1)" })).toBeNull();
    expect(checkBotRules(rules, "Bash", bash("echo console.log"))).toBeNull();
  });

  it("conteúdo que falta: confere o arquivo inteiro depois da edição", () => {
    const rules = rule({ on: "content", files: ["*.cs"], tests: [{ is: "none", words: ["Copyright"] }] });
    const readFile = (path: string) => path === "C:/p/a.cs" ? "// Copyright\r\nint a;\r\n" : null;
    const edit = (old_string: string, new_string: string, file_path = "a.cs") => checkBotRules(rules, "Edit", { file_path, old_string, new_string }, { readFile, cwd: "C:/p" });
    expect(edit("int a;", "int b;")).toBeNull();
    expect(edit("// Copyright\n", "")).toBe("não");
    expect(edit("", "int c;", "novo.cs")).toBe("não");
    expect(edit("x", "y", "sumiu.cs")).toBeNull();
  });

  it("avisar não barra, e barrar vence avisar", () => {
    const when = { on: "command", tests: [{ is: "any", words: ["deploy"] }] };
    const warn = rule(when, { effect: "warn" });
    expect(judgeAction(warn, "Bash", bash("deploy"))).toEqual({ block: null, warnings: ["não"] });
    const both: BotRules = { ...warn, custom: [...warn.custom, { ...warn.custom[0]!, id: "r2", message: "para", effect: undefined }] };
    expect(judgeAction(both, "Bash", bash("deploy"))).toEqual({ block: "para", warnings: [] });
  });

  it("sem resposta da expressão a tempo, a regra vale; texto grande é lido inteiro", () => {
    const rules = rule({ on: "content", tests: [{ is: "regex", pattern: "segredo\\d" }] });
    expect(checkBotRules(rules, "Write", { file_path: "a", content: "x" }, { matchPattern: () => null })).toBe("não");
    expect(checkBotRules(rules, "Write", { file_path: "a", content: `${"x ".repeat(80_000)}segredo1` })).toBe("não");
    expect(checkBotRules(rules, "Write", { file_path: "a", content: "x ".repeat(80_000) })).toBeNull();
  });

  it("recusa condição que pararia tudo ou fora do formato", () => {
    const problem = (when: unknown) => "problem" in readRuleWhen(when);
    expect(problem({ on: "command", tests: [{ is: "none", words: ["x"] }] })).toBe(true);
    expect(problem({ on: "command", tests: [] })).toBe(true);
    expect(problem({ on: "command", files: ["a"], tests: [{ is: "any", words: ["x"] }] })).toBe(true);
    expect(problem({ on: "path", files: ["*"], tests: [] })).toBe(true);
    expect(problem({ on: "net", tests: [{ is: "any", words: ["x"] }] })).toBe(true);
    expect(problem({ on: "command", tests: [{ is: "any", words: [" "] }] })).toBe(true);
    expect(rule({ on: "command", tests: [] }).custom).toEqual([]);
  });

  it("recusa expressão que pode travar", () => {
    for (const bad of ["(a+)+$", "(a|a)*b", "(a?){30}x", "((ab)*c)+", "(.)\\1", "a(?=b)", "x*", "a.*b.*c.*d.*e", "x{1,5000}", "(", "a".repeat(201)]) expect(patternProblem(bad), bad).not.toBeNull();
    for (const good of ["senha\\s*=\\s*\\S+", "\\b\\d{3}\\.\\d{3}\\b", "(?:foo|bar)baz", "[a-z+*]+@", "a\\(b+\\)c", "a{b"]) expect(patternProblem(good), good).toBeNull();
  });
});

describe("compatibilidade, lembretes e prova", () => {
  it("um arquivo antigo volta igual, e a regra de palavras continua como era", () => {
    const old = { version: 1, presets: [{ id: "producao-proibida", enabled: true, words: ["srv"] }], custom: [{ id: "r1", title: "Sem segredos", enabled: true, words: [".env"], message: "não" }] };
    expect(parseBotRules(old)).toEqual(old);
    expect(Object.keys(parseBotRules(old).custom[0]!)).toEqual(["id", "title", "enabled", "words", "message"]);
    expect(checkBotRules(parseBotRules(old), "Bash", bash("cat meu.environment"))).toBe("não");
  });

  it("o formato novo volta igual", () => {
    const now = parseBotRules({ custom: [{ id: "r1", title: "T", enabled: true, effect: "warn", request: "p1", when: { on: "path", files: ["a"], tests: [], extra: 1 } }], reminders: [{ id: "l1", text: " - Responda\n curto ", enabled: true, request: "p1" }] });
    expect(now.custom[0]).toMatchObject({ effect: "warn", request: "p1", when: { on: "path", files: ["a"], tests: [] } });
    expect(now.reminders).toEqual([{ id: "l1", text: "Responda curto", enabled: true, request: "p1" }]);
    expect(parseBotRules(JSON.parse(JSON.stringify(now)))).toEqual(now);
  });

  it("lembretes: nada no prompt sem nenhum ligado, e limites de tamanho e quantidade", () => {
    expect(remindersPrompt(parseBotRules({}))).toBe("");
    expect(remindersPrompt(parseBotRules({ reminders: [{ id: "a", text: "x", enabled: false }] }))).toBe("");
    const many = parseBotRules({ reminders: Array.from({ length: 40 }, (_, index) => ({ id: `l${index}`, text: "y".repeat(500), enabled: true })) });
    expect(many.reminders).toHaveLength(12);
    expect(many.reminders![0]!.text).toHaveLength(160);
    expect(remindersPrompt(many)).toContain("- yyy");
  });

  it("prova: pega o exemplo errado e deixa o certo", () => {
    const [one] = rule({ on: "command", tests: [{ is: "any", words: ["deploy"] }] }).custom;
    expect(proveRule(one!, { command: "deploy prod" }, { command: "ls" })).toBeNull();
    expect(proveRule(one!, { command: "ls" }, { command: "ls" })).toContain("not caught");
    expect(proveRule(one!, { command: "deploy" }, { command: "deploy x" })).toContain("allowed example");
    expect(proveRule(one!, { file: "x" }, { command: "ls" })).toContain("need command");
  });
});

describe("saving the Rules page while the Chief installs", () => {
  const rule = (id: string, request?: string) => ({ id, title: id, enabled: true, words: ["x"], message: "m", ...(request ? { request } : {}) });
  const rules = (custom: ReturnType<typeof rule>[], reminders: Array<{ id: string; text: string; enabled: boolean; request?: string }> = []) => ({ version: 1 as const, presets: [], custom, ...(reminders.length ? { reminders } : {}) });

  it("keeps what was installed after the page opened, and removes what the person removed", () => {
    const stored = rules([rule("mine"), rule("old", "p1"), rule("new", "p2")], [{ id: "l1", text: "Be kind", enabled: true, request: "p2" }]);
    const kept = keepUnseenRules(rules([rule("mine")]), stored, ["mine", "old"]);
    expect(ruleIds(kept)).toEqual(["mine", "new", "l1"]);
    expect(keepUnseenRules(rules([]), stored, ruleIds(stored))).toEqual(rules([]));
  });
});
