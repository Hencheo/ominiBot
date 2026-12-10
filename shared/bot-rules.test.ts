import { describe, expect, it } from "vitest";

import { anyRuleEnabled, checkBotRules, DB_OK_MARKER, emptyBotRules, parseBotRules, type BotRules } from "./bot-rules";

const on = (...ids: string[]): BotRules => ({ ...emptyBotRules(), presets: ids.map((id) => ({ id, enabled: true })) });
const bash = (command: string) => ({ command });

describe("regras do bot", () => {
  it("sem regra ligada não barra nada", () => {
    expect(anyRuleEnabled(emptyBotRules())).toBe(false);
    expect(checkBotRules(emptyBotRules(), "Bash", bash("sqlcmd -Q \"DELETE FROM X\""))).toBeNull();
  });

  it("banco só leitura: barra escrita e deixa SELECT", () => {
    const rules = on("banco-somente-leitura");
    expect(checkBotRules(rules, "Bash", bash("sqlcmd -S srv -Q \"SELECT * FROM T\""))).toBeNull();
    expect(checkBotRules(rules, "Bash", bash("sqlcmd -S srv -Q \"SELECT 'delete' AS x -- drop\""))).toBeNull();
    expect(checkBotRules(rules, "Bash", bash("sqlcmd -S srv -Q \"DELETE FROM T WHERE ID=1\""))).toContain("SELECT");
    expect(checkBotRules(rules, "PowerShell", bash("Invoke-Sqlcmd -Query 'x' ; Invoke-Sqlcmd -Query \"drop table T\""))).not.toBeNull();
    expect(checkBotRules(rules, "Bash", bash("echo DELETE"))).toBeNull();
    expect(checkBotRules(rules, "Bash", bash(`sqlcmd -Q "UPDATE T SET A=1 WHERE B=2 -- ${DB_OK_MARKER}"`))).toBeNull();
  });

  it("banco só leitura: lê o SQL do -i a partir do cd", () => {
    const files: Record<string, string> = { "C:/x/q.sql": "UPDATE T SET A = 1", "C:/x/s.sql": "SELECT 1" };
    const readFile = (path: string) => files[path.replace(/\\/g, "/")] ?? null;
    const rules = on("banco-somente-leitura");
    expect(checkBotRules(rules, "Bash", bash("cd C:/x && sqlcmd -S srv -d B -i q.sql -W"), { readFile })).not.toBeNull();
    expect(checkBotRules(rules, "Bash", bash("cd C:/x && sqlcmd -S srv -d B -i s.sql -W"), { readFile })).toBeNull();
    expect(checkBotRules(rules, "Bash", bash("sqlcmd -i q.sql"), { readFile, cwd: "C:/x" })).not.toBeNull();
  });

  it("git: não deixa versionar arquivo da lista", () => {
    const rules = on("git-arquivos-proibidos");
    expect(checkBotRules(rules, "Bash", bash("git add src/Web.config"))).not.toBeNull();
    expect(checkBotRules(rules, "Bash", bash("git add src/Program.cs"))).toBeNull();
    expect(checkBotRules(rules, "Bash", bash("cat Web.config"))).toBeNull();
  });

  it("produção: só barra com a lista preenchida", () => {
    expect(checkBotRules(on("producao-proibida"), "Bash", bash("sqlcmd -S 10.0.0.9"))).toBeNull();
    const rules = parseBotRules({ presets: [{ id: "producao-proibida", enabled: true, words: ["10.0.0.9"] }] });
    expect(checkBotRules(rules, "Bash", bash("sqlcmd -S 10.0.0.9 -Q \"SELECT 1\""))).not.toBeNull();
  });

  it("comandos destrutivos e regra própria", () => {
    expect(checkBotRules(on("comandos-destrutivos"), "Bash", bash("git  push   --force origin x"))).not.toBeNull();
    expect(checkBotRules(on("comandos-destrutivos"), "Bash", bash("git push origin x"))).toBeNull();
    const custom = parseBotRules({ custom: [{ id: "r1", title: "Sem segredos", enabled: true, words: [".env"], message: "não" }] });
    expect(checkBotRules(custom, "Edit", { file_path: "C:/app/.env" })).toBe("não");
    expect(checkBotRules(custom, "Read", { file_path: "C:/app/.env" })).toBeNull();
  });

  it("o bot não mexe no arquivo das próprias regras", () => {
    expect(checkBotRules(on("comandos-destrutivos"), "Write", { file_path: "C:/Users/u/.ominibot/bot-rules/b.json" })).not.toBeNull();
  });

  it("descarta o que não é do formato", () => {
    const rules = parseBotRules({ presets: [{ id: "nao-existe", enabled: true }, { id: "banco-somente-leitura", enabled: "sim" }], custom: [{ id: "../x", title: "a" }], extra: 1 });
    expect(rules).toEqual({ version: 1, presets: [{ id: "banco-somente-leitura", enabled: false }], custom: [] });
  });
});
