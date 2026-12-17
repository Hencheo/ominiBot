import { DATA_DIR } from "../config.ts";
import { disabledNativeSkillNames } from "../native-skill-choices.ts";
import { engineSkillNames } from "../native-skills.ts";
import { skillsStartOff } from "../skill-start-off.ts";

// Built-in Claude Code tools that work only in Claude Code's own terminal or app, yet ride every model call of a bot turn at
// about 4,900 tokens: Workflow runs in the background, which a turn turns off, and needs a person opting in at /workflows;
// ScheduleWakeup paces a /loop, where a bot has wait_until; ReportFindings draws in a host UI there is none of; ListAgents
// lists this machine's other Claude sessions. An engine or a guest turn that lists its own tools has left them out already,
// and a bot that inherits this machine's setup keeps them.
export const BUILT_INS_NO_BOT_CAN_USE = ["Workflow", "ScheduleWakeup", "ReportFindings", "ListAgents"] as const;

export function unusableBuiltIns(turn: { isolated: boolean; listsTools: boolean; guest: boolean }): readonly string[] {
  return turn.isolated && !turn.listsTools && !turn.guest ? BUILT_INS_NO_BOT_CAN_USE : [];
}

/** A deny rule per native skill this bot switched off: Claude Code then refuses that skill both as a tool call and as a typed /name. */
export function claudeDisabledNativeSkillRules(botId: string | undefined, turn: { cwd?: string; environment?: Record<string, string | undefined> } = {}): string[] {
  if (!botId) return [];
  const present = skillsStartOff(botId)
    ? engineSkillNames({ driverKind: "claudeAgent", ...(turn.environment ? { environment: turn.environment } : {}) }, { cwd: turn.cwd ?? null, dataDir: DATA_DIR })
    : [];
  return disabledNativeSkillNames(botId, present).map((name) => `Skill(${name})`);
}
