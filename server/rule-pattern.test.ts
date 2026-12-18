import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, expect, it } from "vitest";

import { patternIsQuick, timedPatterns } from "./rule-pattern.ts";

const dir = mkdtempSync(join(tmpdir(), "omini-rules-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

it("interrompe uma expressão catastrófica e para de gastar tempo", () => {
  const match = timedPatterns(100, 150);
  const started = Date.now();
  expect(match("(a+)+$", `${"a".repeat(60)}!`)).toBeNull();
  expect(match("(a+)+$", `${"a".repeat(60)}!`)).toBeNull();
  expect(match("a", "a")).toBeNull();
  expect(Date.now() - started).toBeLessThan(2_000);
});

it("responde como a expressão normal, sem dar ao padrão nada além do texto", () => {
  expect(timedPatterns()("SENHA\\s*=", "x\nsenha = 1")).toBe(true);
  expect(timedPatterns()("senha", "nada")).toBe(false);
  expect(patternIsQuick("senha\\s*=\\s*\\S+", ["senha = 1"])).toBe(true);
});

const hook = (rules: unknown, tool_name: string, tool_input: unknown) => {
  const file = join(dir, "r.json");
  writeFileSync(file, JSON.stringify(rules));
  const run = spawnSync(process.execPath, ["--experimental-strip-types", resolve(import.meta.dirname, "hooks/omini-rules-hook.ts")], {
    input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name, tool_input }), env: { ...process.env, OMINI_RULES_FILE: file }, encoding: "utf8",
  });
  return { status: run.status, out: run.stdout ? JSON.parse(run.stdout).hookSpecificOutput : null };
};

it("o hook barra, avisa sem decidir nada, ou fica quieto", () => {
  const custom = [
    { id: "a", title: "A", enabled: true, message: "para", when: { on: "content", tests: [{ is: "regex", pattern: "senha\\s*=" }] } },
    { id: "b", title: "B", enabled: true, message: "cuidado", effect: "warn", when: { on: "command", tests: [{ is: "any", words: ["deploy"] }] } },
  ];
  expect(hook({ custom }, "Write", { file_path: "x", content: "senha = 1" }).out).toEqual({ hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: "para" });
  expect(hook({ custom }, "Bash", { command: "deploy" }).out).toEqual({ hookEventName: "PreToolUse", additionalContext: "cuidado" });
  expect(hook({ custom }, "Bash", { command: "ls" })).toEqual({ status: 0, out: null });
}, 30_000);
