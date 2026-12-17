export interface StepGuardSettings {
  /** Tool calls one turn may make before it stops and asks; absent or 0, no limit. */
  maxSteps?: number;
  /** The same tool failing with the same error this many times in a row stops the turn and asks. */
  repeatFailures: number;
}

export type StepGuardStop =
  | { reason: "steps"; steps: number }
  | { reason: "repeat"; tool: string; error: string; times: number };

export const DEFAULT_REPEAT_FAILURES = 3;

/** config.json `turnGuard`: `maxSteps` is off unless set, for every bot or per bot id in `bots`; `repeatFailures`
 * defaults to 3, and 0 turns that check off. */
export function stepGuardSettings(
  guard: { maxSteps?: number; repeatFailures?: number; bots?: Record<string, { maxSteps?: number }> } | undefined,
  botId: string,
): StepGuardSettings {
  const maxSteps = guard?.bots?.[botId]?.maxSteps ?? guard?.maxSteps;
  return { ...(maxSteps ? { maxSteps } : {}), repeatFailures: guard?.repeatFailures ?? DEFAULT_REPEAT_FAILURES };
}

const failureKey = (tool: string, error: string) => `${tool}\u0000${error.replace(/\s+/g, " ").trim().slice(0, 500)}`;

export function createStepGuard() {
  const turns = new Map<string, { steps: number; lastFailure?: string; streak: number; stopped: boolean }>();
  const state = (threadId: string) => {
    let turn = turns.get(threadId);
    if (!turn) turns.set(threadId, turn = { steps: 0, streak: 0, stopped: false });
    return turn;
  };
  return {
    turnStarted(threadId: string): void {
      turns.delete(threadId);
    },
    turnEnded(threadId: string): void {
      turns.delete(threadId);
    },
    toolStarted(threadId: string, settings: StepGuardSettings): StepGuardStop | null {
      const turn = state(threadId);
      turn.steps += 1;
      if (turn.stopped || !settings.maxSteps || turn.steps <= settings.maxSteps) return null;
      turn.stopped = true;
      return { reason: "steps", steps: settings.maxSteps };
    },
    toolCompleted(threadId: string, tool: string, ok: boolean, output: string | undefined, settings: StepGuardSettings): StepGuardStop | null {
      const turn = state(threadId);
      if (ok) {
        turn.lastFailure = undefined;
        turn.streak = 0;
        return null;
      }
      const key = failureKey(tool, output ?? "");
      turn.streak = key === turn.lastFailure ? turn.streak + 1 : 1;
      turn.lastFailure = key;
      if (turn.stopped || settings.repeatFailures <= 0 || turn.streak < settings.repeatFailures) return null;
      turn.stopped = true;
      return { reason: "repeat", tool, error: (output ?? "").trim().slice(0, 300), times: turn.streak };
    },
  };
}

export function stepGuardQuestion(stop: StepGuardStop, language?: string): string {
  if (!language?.toLowerCase().startsWith("pt")) {
    return stop.reason === "steps"
      ? `I stopped after ${stop.steps} steps in this turn, the configured limit. Should I continue?`
      : `I stopped: ${stop.tool} failed ${stop.times} times in a row with the same error${stop.error ? ` (${stop.error})` : ""}. Should I try another way, keep going, or stop here?`;
  }
  return stop.reason === "steps"
    ? `Parei depois de ${stop.steps} passos neste turno, o limite configurado. Quer que eu continue?`
    : `Parei: a ferramenta ${stop.tool} falhou ${stop.times} vezes seguidas com o mesmo erro${stop.error ? ` (${stop.error})` : ""}. Quer que eu tente outro caminho, continue assim ou pare aqui?`;
}
