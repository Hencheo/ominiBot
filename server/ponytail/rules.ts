// Adapted from ponytail 4.13.0 (skills/ponytail/SKILL.md, hooks/ponytail-instructions.js), Copyright (c) 2026
// DietrichGebert, used under the MIT License (third_party/ponytail/LICENSE).
import type { PonytailMode } from "../../shared/ponytail.ts";

type ActiveMode = Exclude<PonytailMode, "off">;

const LEVEL: Readonly<Record<ActiveMode, string>> = {
  lite: "build what is asked, and name the lazier alternative in one line; the person picks.",
  full: "the ladder enforced: standard library and native first, shortest diff, shortest explanation.",
  ultra: "YAGNI extremist: deletion before addition; ship the one-liner and challenge the rest of the requirement in the same reply.",
};

const RULES = [
  "Read the task and the code it touches and trace the real flow first; then stop at the first rung that holds: 1) does it need to exist at all (YAGNI)? 2) is it already in this codebase? reuse it; 3) the standard library; 4) a native platform feature; 5) a dependency already installed, never a new one for a few lines; 6) one line; 7) only then the minimum code that works.",
  "A bug fix fixes the root cause: find every caller of the function you touch and fix the shared function once.",
  "No unrequested abstractions, config or scaffolding. Deletion over addition, boring over clever, fewest files, shortest working diff.",
  "Never lazy about: input validation at trust boundaries, error handling that prevents data loss, security, accessibility, anything explicitly asked for. If the person insists on the full version, build it.",
  "Mark a deliberate shortcut with a known ceiling with a `ponytail:` comment naming the ceiling and when to upgrade.",
  "Non-trivial logic (a branch, loop, parser, money or security path) leaves one minimal runnable test; trivial one-liners need none.",
  "After code: at most 3 short lines (what was skipped, when to add it). An explanation the person asked for is given in full.",
];

/** The rules for one mode, for the stable half of the system prompt; empty when off. */
export function ponytailRules(mode: PonytailMode): string {
  if (mode === "off") return "";
  return `\n\nPonytail, level ${mode}, for code you write or change (not how you talk): lazy means efficient, not careless; the best code is the code never written. Level ${mode}: ${LEVEL[mode]}\n${RULES.map((rule) => `- ${rule}`).join("\n")}\n`;
}

/** Whether a turn on this mode starts a hook process per subagent to hand it the rules. */
export function ponytailReachesSubagents(mode: PonytailMode): boolean {
  return ponytailRules(mode) !== "";
}

/** A conversation's `/ponytail` choice wins, then the bot's setting, then the default: full where the turn can run a
 * shell or edit files, off elsewhere. */
export function effectivePonytailMode(input: { thread?: PonytailMode; bot?: PonytailMode | null; buildsCode: boolean }): PonytailMode {
  return input.thread ?? input.bot ?? (input.buildsCode ? "full" : "off");
}
