// Per-bot switches for skills the engine loads by itself (Codex ~/.codex/skills and ~/.agents/skills, Claude project
// skills, …). Off stays off across restarts; personal skill folders are never deleted.
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";

import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";
import { importedSkillsSwitchedOff, readImportedSkills, removedImportedSkills, switchImportedSkillBackOn } from "./imported-skills.ts";
import { skillsStartOff } from "./skill-start-off.ts";
import { isSkillName } from "../shared/skill-md.ts";

const choicesPath = (botId: string) => join(DATA_DIR, "skill-state", botId, "native-skills.json");
/** `on`: the only ones on for a bot whose skills start off. */
const choicesSchema = z.object({ off: z.array(z.string()), on: z.array(z.string()).optional() });
type Choices = { off: string[]; on: string[] };

const unreadableWarned = new Set<string>();

/** A file that is there but can't be read counts as nothing switched off, so the bot keeps working with every skill;
 * the server logs it once, and the next switch writes a good file over it. */
function readChoices(botId: string): Choices {
  const path = choicesPath(botId);
  let why = "not a list of skill names";
  try {
    const parsed = choicesSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
    if (parsed.success) return { off: parsed.data.off.filter(isSkillName).sort(), on: (parsed.data.on ?? []).filter(isSkillName).sort() };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { off: [], on: [] };
    why = (error as NodeJS.ErrnoException).code ?? why;
  }
  if (!unreadableWarned.has(path)) {
    unreadableWarned.add(path);
    console.warn(`Native skill switches at ${path} can't be read (${why}); every native skill stays on for that bot until one is switched off again.`);
  }
  return { off: [], on: [] };
}

/** Native skills this bot has off: its own switches, plus each skill from this computer it switched off or removed, with
 * the SKILL.md it was brought in from, which an engine loading that folder would still read. `present`: the names the
 * turn's engine loads by itself, each off for a bot whose skills start off unless switched on for it. */
export function deniedNativeSkills(botId: string, present: readonly string[] = []): { names: string[]; origins: string[] } {
  const { off, on } = readChoices(botId);
  const imported = [...new Set([...importedSkillsSwitchedOff(botId), ...removedImportedSkills(botId)])];
  const index = readImportedSkills();
  const origins = imported.flatMap((name) => (index[name] ? [join(index[name].origin, "SKILL.md")] : []));
  const unpicked = skillsStartOff(botId) ? present.filter((name) => isSkillName(name) && !on.includes(name) && !index[name]) : [];
  return { names: [...new Set([...off, ...imported, ...unpicked])].sort(), origins };
}

/** Names of the native skills this bot has off. */
export function disabledNativeSkillNames(botId: string, present: readonly string[] = []): string[] {
  return deniedNativeSkills(botId, present).names;
}

export function isNativeSkillEnabled(botId: string, name: string): boolean {
  return !deniedNativeSkills(botId, [name]).names.includes(name);
}

/** Persist one bot's native-skill switch. Does not create or delete skill files. */
export function setNativeSkillEnabled(botId: string, name: string, enabled: boolean): { off: string[] } | { error: string } {
  if (!isSkillName(name)) return { error: `invalid skill name "${name}"` };
  const choices = readChoices(botId);
  const off = choices.off.filter((other) => other !== name);
  const next = enabled ? off : [...off, name].sort();
  const others = choices.on.filter((other) => other !== name);
  const on = skillsStartOff(botId) ? { on: enabled ? [...others, name].sort() : others } : {};
  mkdirSync(dirname(choicesPath(botId)), { recursive: true, mode: 0o700 });
  writeFileAtomic(choicesPath(botId), `${JSON.stringify({ off: next, ...on }, null, 2)}\n`, { mode: 0o600 });
  if (enabled) switchImportedSkillBackOn(botId, name);
  return { off: next };
}
