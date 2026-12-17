import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";

const markPath = (botId: string): string | null =>
  /^[\w-]+$/.test(botId) ? join(DATA_DIR, "skill-state", botId, "skills-start-off.json") : null;

/** A bot made with this mark has each skill it did not get itself (this computer's, the engine's own, the library's
 * every-bot ones, the person's all-bots copies) off until a person switches it on for that bot, including skills that
 * arrive later. A bot without it keeps each of those on until it is switched off. */
export function skillsStartOff(botId: string): boolean {
  const path = markPath(botId);
  return path !== null && existsSync(path);
}

export function markSkillsStartOff(botId: string): void {
  const path = markPath(botId);
  if (!path) return;
  mkdirSync(join(DATA_DIR, "skill-state", botId), { recursive: true, mode: 0o700 });
  writeFileAtomic(path, `${JSON.stringify({ startOff: true }, null, 2)}\n`, { mode: 0o600 });
}
