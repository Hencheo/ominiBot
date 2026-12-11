// OminiBot: o que a ilha dinâmica mostra. A janela principal calcula uma única "apresentação" a partir dos bots e da
// caixa de entrada e a manda para a ilha (via Electron). A ilha só desenha o que recebe.
// Prioridade (0 é a maior): pergunta > aprovação > assumir > falha > trabalhando (até 3) > mensagem > ociosa.
import type { InboxRow, InboxView } from "../../shared/inbox";
import type { Bot } from "@/state/store";
import { askOf, choicesOf, subjectOf, textOf } from "@/components/inbox/inbox-view";

export const ISLAND_TITLE_MAX = 180;
export const ISLAND_DETAIL_MAX = 600;
export const ISLAND_TASK_MAX = 240;
export const ISLAND_WORKING_MAX = 3;
export const ISLAND_REMAINING_MAX = 10_000;

export type IslandMode = "question" | "approval" | "takeover" | "failed" | "working" | "message" | "idle";
export const ISLAND_PRIORITY: Record<IslandMode, number> = { question: 0, approval: 1, takeover: 2, failed: 3, working: 4, message: 5, idle: 6 };
export const CRITICAL_MODES: ReadonlySet<IslandMode> = new Set(["question", "approval", "takeover", "failed"]);

/** O bot como a ilha desenha: só o que o avatar precisa. */
export interface IslandAgent {
  id: string;
  name: string;
  color: Bot["color"];
  avatarUrl: string | null;
  avatarCrop?: Bot["avatarCrop"];
  avatarZoom?: number;
  avatarFocusX?: number;
  avatarFocusY?: number;
  mascotBody?: Bot["mascotBody"];
  mascotFaceColor?: Bot["mascotFaceColor"];
  mascotBodyColor?: string | null;
  mascotMaterial?: Bot["mascotMaterial"];
}

export interface IslandWorkingItem { agent: IslandAgent; task: string; threadId: string }

export type IslandPresentation =
  | { mode: "idle" }
  | { mode: "question"; requestId: string; rowId: string; agent: IslandAgent | null; title: string; detail: string; options: string[]; remainingCount: number }
  | { mode: "approval"; requestId: string; rowId: string; agent: IslandAgent | null; title: string; detail: string; truncated: boolean; remainingCount: number }
  | { mode: "takeover"; requestId: string; agent: IslandAgent; threadId: string; title: string; detail: string; remainingCount: number }
  | { mode: "failed"; requestId: string; agent: IslandAgent; threadId: string; title: string; detail: string; remainingCount: number }
  | { mode: "working"; items: IslandWorkingItem[] }
  | { mode: "message"; messageId: string; rowId: string; agent: IslandAgent | null; botId: string | null; threadId: string | null; text: string; createdAt: number; unreadCount: number };

/** O que a ilha pede; a janela principal executa. */
export type IslandAction =
  | { type: "open-app" }
  | { type: "open-agent"; botId: string; threadId?: string }
  | { type: "stop-agent"; botId: string; threadId: string }
  | { type: "send-message"; botId: string; threadId: string | null; text: string }
  | { type: "open-message"; rowId: string }
  | { type: "answer-prompt"; rowId: string; answer: { choice: string } | { text: string } }
  | { type: "respond-approval"; rowId: string; decision: "accept" | "decline" }
  | { type: "review-attention"; rowId?: string; botId?: string; threadId?: string }
  | { type: "dismiss-failure"; requestId: string }
  | { type: "open-failure"; botId: string; threadId: string };

/** Ações que a janela principal executa sem aparecer; as outras a trazem para a frente. */
export const SILENT_ACTIONS: ReadonlySet<IslandAction["type"]> = new Set(["stop-agent", "send-message", "answer-prompt", "respond-approval", "dismiss-failure"]);

/** Identidade de uma apresentação: o que a trava de interação compara. */
export function presentationIdentity(presentation: IslandPresentation): string {
  switch (presentation.mode) {
    case "idle": return "idle";
    case "working": return `working:${presentation.items.map((item) => item.threadId).join(",")}`;
    case "message": return `message:${presentation.messageId}`;
    default: return `${presentation.mode}:${presentation.requestId}`;
  }
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export function islandAgent(bot: Bot): IslandAgent {
  return {
    id: bot.id, name: bot.name, color: bot.color, avatarUrl: bot.avatarUrl ?? null,
    ...(bot.avatarCrop !== undefined ? { avatarCrop: bot.avatarCrop } : {}),
    ...(bot.avatarZoom !== undefined ? { avatarZoom: bot.avatarZoom } : {}),
    ...(bot.avatarFocusX !== undefined ? { avatarFocusX: bot.avatarFocusX } : {}),
    ...(bot.avatarFocusY !== undefined ? { avatarFocusY: bot.avatarFocusY } : {}),
    ...(bot.mascotBody !== undefined ? { mascotBody: bot.mascotBody } : {}),
    ...(bot.mascotFaceColor !== undefined ? { mascotFaceColor: bot.mascotFaceColor } : {}),
    ...(bot.mascotBodyColor !== undefined ? { mascotBodyColor: bot.mascotBodyColor } : {}),
    ...(bot.mascotMaterial !== undefined ? { mascotMaterial: bot.mascotMaterial } : {}),
  };
}

export interface PresentationInput {
  bots: readonly Bot[];
  inbox: InboxView | null;
  /** Falhas que a pessoa dispensou na ilha (só neste app). */
  dismissedFailures: ReadonlySet<string>;
  words: { working: string; takeoverTitle: string; takeoverDetail: string; failedTitle: string; failedDetail: string };
}

const busyThreadOf = (bot: Bot): string => bot.tasks?.find((task) => task.busy)?.threadId ?? bot.threadId;
const busyTaskTitle = (bot: Bot): string | null => {
  const task = bot.tasks?.find((item) => item.busy);
  const title = (task as { title?: string } | undefined)?.title;
  return typeof title === "string" && title.trim() ? title.trim() : null;
};

/** Calcula a apresentação: o item de maior prioridade. */
export function computePresentation(input: PresentationInput): IslandPresentation {
  const { bots, inbox, dismissedFailures, words } = input;
  const byId = new Map(bots.map((bot) => [bot.id, bot]));
  const agentOf = (botId?: string): IslandAgent | null => {
    const bot = botId ? byId.get(botId) : undefined;
    return bot ? islandAgent(bot) : null;
  };
  const rows = inbox?.rows ?? [];
  const questions = rows.filter((row) => askOf(row) === "question");
  const approvals = rows.filter((row) => askOf(row) === "approval");
  const takeovers = bots.filter((bot) => bot.activity === "parked.computer");
  const failures = bots.filter((bot) => bot.activity === "dead" && !dismissedFailures.has(`failed:${bot.id}`));
  const attention = questions.length + approvals.length + takeovers.length + failures.length;
  const remainingCount = Math.min(ISLAND_REMAINING_MAX, Math.max(0, attention - 1));

  const askPresentation = (row: InboxRow, mode: "question" | "approval"): IslandPresentation => {
    const title = clip(subjectOf(row), ISLAND_TITLE_MAX);
    const fullDetail = textOf(row);
    const detail = clip(fullDetail, ISLAND_DETAIL_MAX);
    const requestId = row.card?.requestId ?? row.id;
    return mode === "question"
      ? { mode, requestId, rowId: row.id, agent: agentOf(row.from.botId), title, detail, options: choicesOf(row).slice(0, 3).map((label) => clip(label, 80)), remainingCount }
      : { mode, requestId, rowId: row.id, agent: agentOf(row.from.botId), title, detail, truncated: fullDetail.length > ISLAND_DETAIL_MAX, remainingCount };
  };

  if (questions[0]) return askPresentation(questions[0], "question");
  if (approvals[0]) return askPresentation(approvals[0], "approval");
  if (takeovers[0]) {
    const bot = takeovers[0];
    return { mode: "takeover", requestId: `takeover:${bot.id}`, agent: islandAgent(bot), threadId: busyThreadOf(bot), title: clip(words.takeoverTitle, ISLAND_TITLE_MAX), detail: clip(words.takeoverDetail, ISLAND_DETAIL_MAX), remainingCount };
  }
  if (failures[0]) {
    const bot = failures[0];
    return { mode: "failed", requestId: `failed:${bot.id}`, agent: islandAgent(bot), threadId: bot.threadId, title: clip(words.failedTitle, ISLAND_TITLE_MAX), detail: clip(words.failedDetail, ISLAND_DETAIL_MAX), remainingCount };
  }
  const working = bots.filter((bot) => bot.busy === true || bot.activity === "working").slice(0, ISLAND_WORKING_MAX);
  if (working.length) {
    return { mode: "working", items: working.map((bot) => ({ agent: islandAgent(bot), task: clip(busyTaskTitle(bot) ?? words.working, ISLAND_TASK_MAX), threadId: busyThreadOf(bot) })) };
  }
  const unread = rows.filter((row) => row.tab === "info" && row.unread && (row.kind === "message" || row.kind === "result"));
  const newest = unread.reduce<InboxRow | null>((best, row) => (!best || row.at > best.at ? row : best), null);
  if (newest) {
    return {
      mode: "message", messageId: newest.id, rowId: newest.id, agent: agentOf(newest.from.botId),
      botId: newest.origin?.botId ?? newest.from.botId ?? null, threadId: newest.origin?.threadId ?? null,
      text: clip(textOf(newest), ISLAND_DETAIL_MAX), createdAt: newest.at, unreadCount: unread.length,
    };
  }
  return { mode: "idle" };
}
