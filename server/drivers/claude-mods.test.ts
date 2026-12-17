import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { claudeModDirs } from "./claude-mods.ts";

const SEP = process.platform === "win32" ? ";" : ":";

function mod(root: string, name: string): string {
  const dir = join(root, name);
  mkdirSync(join(dir, ".claude-plugin"), { recursive: true });
  writeFileSync(join(dir, ".claude-plugin", "plugin.json"), JSON.stringify({ name }));
  return dir;
}

describe("claudeModDirs", () => {
  it("takes the mods Claude Code is set to load, from the environment and settings.json, existing ones only", () => {
    const root = mkdtempSync(join(tmpdir(), "omini-mods-")), a = mod(root, "a"), b = mod(root, "b");
    writeFileSync(join(root, "settings.json"), JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: [b, a, join(root, "missing")].join(SEP) } }));
    expect(claudeModDirs(root, { CLAUDE_CODE_PLUGIN_DIRS: a })).toEqual([a, b]);
  });

  it("follows OMINI_CLAUDE_MODS: off, or an explicit list", () => {
    const root = mkdtempSync(join(tmpdir(), "omini-mods-")), a = mod(root, "a"), b = mod(root, "b");
    writeFileSync(join(root, "settings.json"), JSON.stringify({ env: { CLAUDE_CODE_PLUGIN_DIRS: a } }));
    expect(claudeModDirs(root, { OMINI_CLAUDE_MODS: "off" })).toEqual([]);
    expect(claudeModDirs(root, { OMINI_CLAUDE_MODS: b })).toEqual([b]);
  });

  it("loads nothing from a missing or broken settings file", () => {
    const root = mkdtempSync(join(tmpdir(), "omini-mods-"));
    expect(claudeModDirs(root, {})).toEqual([]);
    writeFileSync(join(root, "settings.json"), "{");
    expect(claudeModDirs(root, {})).toEqual([]);
  });
});
