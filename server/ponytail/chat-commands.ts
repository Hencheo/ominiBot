import type { PonytailMode } from "../../shared/ponytail.ts";
import type { BotRecord, Message, Store } from "../store.ts";
import { serverLine } from "../server-lines.ts";
import { auditTurnText, collectDebt, DEBT_ROWS_SHOWN, debtRows, parsePonytailCommand, reviewDiff, reviewTurnText, runGit, type DebtResult, type DiffResult, type GitRun } from "./commands.ts";
import type { PonytailThreadModes } from "./thread-modes.ts";

export type LocalCommandAnswer = { status: number; message: Message };

export interface PonytailChatDeps {
  store: Pick<Store, "appendMessage" | "messagesFor" | "groupByThread">;
  modes: PonytailThreadModes;
  /** The mode this conversation runs on without a `/ponytail` choice of its own. */
  botMode(bot: BotRecord, threadId: string): PonytailMode;
  /** The folder the conversation's tools work in, if it has one. */
  folder(bot: BotRecord, threadId: string): string | undefined;
  language(threadId: string): string | undefined;
  git?: GitRun;
}

/** `/ponytail [mode]`, `/ponytail-debt`, and `/ponytail-review` with nothing to review are answered here, with no turn; any
 * other line (and a review or audit that needs the model) returns null and is sent as usual. */
export function createPonytailChat(deps: PonytailChatDeps) {
  const git = deps.git ?? runGit;

  async function answer(bot: BotRecord, threadId: string, text: string): Promise<string | null> {
    const command = parsePonytailCommand(text);
    if (!command || command.kind === "audit") return null;
    const language = deps.language(threadId);
    if (command.kind === "follow-bot") {
      deps.modes.forget(threadId);
      return serverLine(language, "server.ponytail.mode.followBot", { mode: deps.botMode(bot, threadId) });
    }
    if (command.kind === "mode") {
      if (command.invalid !== undefined) return serverLine(language, "server.ponytail.mode.invalid");
      if (!command.mode) return serverLine(language, "server.ponytail.mode.current", { mode: deps.modes.get(threadId) ?? deps.botMode(bot, threadId) });
      deps.modes.set(threadId, command.mode);
      return serverLine(language, "server.ponytail.mode.set", { mode: command.mode });
    }
    if (command.kind === "review" && command.invalid !== undefined) return serverLine(language, "server.ponytail.review.invalid");
    const folder = deps.folder(bot, threadId);
    if (!folder) return serverLine(language, "server.ponytail.noFolder");
    if (command.kind === "review") {
      const diff = await reviewDiff(folder, command.scope, git);
      if (diff.ok) return diff.diff.trim() ? null : serverLine(language, "server.ponytail.review.empty", { label: diff.label, folder });
      return failure(language, folder, diff);
    }
    const debt = await collectDebt(folder, git);
    if (!debt.ok) return failure(language, folder, debt);
    if (!debt.markers.length) return serverLine(language, "server.ponytail.debt.none", { folder });
    const open = debt.markers.filter((marker) => !marker.upgrade).length;
    const summary = serverLine(language, "server.ponytail.debt.summary", { count: debt.markers.length, open });
    const more = debt.markers.length > DEBT_ROWS_SHOWN ? ` ${serverLine(language, "server.ponytail.debt.more", { shown: DEBT_ROWS_SHOWN })}` : "";
    return `\`\`\`\n${debtRows(debt.markers, serverLine(language, "server.ponytail.debt.noTrigger"))}\n\`\`\`\n\n${summary}${more}`;
  }

  return async function ponytailCommand(bot: BotRecord, threadId: string, text: string, line: { sendId?: string; sender?: Message["sender"] }): Promise<LocalCommandAnswer | null> {
    if (deps.store.groupByThread(threadId) || !parsePonytailCommand(text)) return null;
    const again = line.sendId ? deps.store.messagesFor(threadId).find((message) => message.sendId === line.sendId) : undefined;
    if (again) return { status: 202, message: again };
    const reply = await answer(bot, threadId, text);
    if (reply === null) return null;
    const posted = deps.store.appendMessage(threadId, { role: "user", kind: "text", text,
      ...(line.sendId ? { sendId: line.sendId } : {}), ...(line.sender ? { sender: line.sender } : {}) });
    deps.store.appendMessage(threadId, { role: "bot", kind: "text", text: reply });
    return { status: 202, message: posted };
  };
}

function failure(language: string | undefined, folder: string, result: Extract<DiffResult | DebtResult, { ok: false }>): string {
  if (result.reason === "not-a-repo") return serverLine(language, "server.ponytail.notRepo", { folder });
  if (result.reason === "no-base") return serverLine(language, "server.ponytail.review.noBase");
  return serverLine(language, "server.ponytail.gitFailed", { folder, detail: result.detail ?? "" });
}

/** The turn text for `/ponytail-review` and `/ponytail-audit`; any other text is returned as it is. */
export async function expandPonytailTurnText(text: string, folder: string | undefined, git: GitRun = runGit): Promise<string> {
  const command = parsePonytailCommand(text);
  if (command?.kind === "audit") return auditTurnText(folder, command.focus);
  if (command?.kind !== "review" || command.invalid !== undefined || !folder) return text;
  const diff = await reviewDiff(folder, command.scope, git);
  return diff.ok && diff.diff.trim() ? reviewTurnText(diff, folder) : text;
}
