import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const LIST_SEPARATOR = process.platform === "win32" ? ";" : ":";

const splitDirs = (value: unknown): string[] =>
  typeof value === "string" ? value.split(LIST_SEPARATOR).map((dir) => dir.trim()).filter(Boolean).map((dir) => dir === "~" || /^~[\/\\]/.test(dir) ? join(homedir(), dir.slice(1)) : dir) : [];

/** The person's mods (plugin folders with a hooks module) an isolated bot still loads, each passed as `--plugin-dir`.
 * Claude Code 2.1.346 reads CLAUDE_CODE_PLUGIN_DIRS from the process environment or the `env` block of
 * ~/.claude/settings.json, never a project's settings, so `--setting-sources project` alone drops them.
 * OMINI_CLAUDE_MODS: "off" loads none; a path list loads those instead of the ones Claude Code is set to load. */
export function claudeModDirs(configDir: string, env: NodeJS.ProcessEnv): string[] {
  const chosen = env.OMINI_CLAUDE_MODS?.trim();
  if (chosen?.toLowerCase() === "off") return [];
  let candidates = splitDirs(chosen);
  if (!chosen) {
    let settingsEnv: Record<string, unknown> | undefined;
    try {
      settingsEnv = JSON.parse(readFileSync(join(configDir, "settings.json"), "utf8"))?.env;
    } catch {
      settingsEnv = undefined;
    }
    candidates = [...splitDirs(env.CLAUDE_CODE_PLUGIN_DIRS), ...splitDirs(settingsEnv?.CLAUDE_CODE_PLUGIN_DIRS)];
  }
  return [...new Set(candidates)].filter((dir) => existsSync(join(dir, ".claude-plugin", "plugin.json")));
}
