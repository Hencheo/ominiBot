import { describe, expect, it } from "vitest";
import type { Task } from "@/state/store";
import { newChatThreadId } from "@/state/new-chat";
import { botShowsTabs, MOST_TABS, neighbourOf, showsTabs, splitTabs, stripTabs, tabMark, threadTabs, topMark, type TabsBot } from "./thread-tabs";

const task = (threadId: string, at: number, extra: Partial<Task> = {}): Task => ({ threadId, title: threadId, createdAt: at, lastThreadOrderAt: at, ...extra });

const bot = (tasks: Task[], extra: Partial<TabsBot> = {}): TabsBot => ({ id: "kiwi", threadId: tasks[0]?.threadId ?? "", tasks, ...extra });

describe("thread tabs", () => {
  it("lists pinned threads first, then the rest by recent use, as the sidebar does", () => {
    const tabs = threadTabs(bot([task("old", 1), task("launch", 2, { pinned: true }), task("new", 5), task("mid", 3)], { threadId: "mid" }));
    expect(tabs.map((tab) => tab.threadId)).toEqual(["launch", "new", "mid", "old"]);
    expect(tabs[0].pinned).toBe(true);
  });

  it("leaves out archived, snoozed, closed, routine and burst threads, unless one is open", () => {
    const tasks = [
      task("mine", 9), task("gone", 8, { archivedAt: 1 }), task("later", 7, { snoozedUntil: 0 }), task("run", 6, { routineRunId: "r1" }),
      task("burst", 5, { openedBy: { botId: "b", name: "Rio", at: 1, burstId: "x" } }), task("closed", 4, { closedBy: { botId: "b", name: "Rio", at: 1 } }),
    ];
    expect(threadTabs(bot(tasks, { threadId: "mine" })).map((tab) => tab.threadId)).toEqual(["mine"]);
    expect(threadTabs(bot(tasks, { threadId: "gone" })).map((tab) => tab.threadId)).toEqual(["mine", "gone"]);
    expect(threadTabs(bot(tasks, { threadId: "mine", switchingTo: "run" })).map((tab) => tab.threadId)).toEqual(["mine", "run"]);
  });

  it("gives a tab to every thread behind the bot's own dot, even a snoozed or closed one, but not archived or routine ones", () => {
    const lead = { botId: "b", name: "Rio", at: 1 };
    const tasks = [
      task("mine", 9), task("later", 8, { snoozedUntil: 0, unread: true }), task("closed", 7, { closedBy: lead, waitingForTeammates: true }),
      task("gone", 6, { archivedAt: 1, unread: true }), task("run", 5, { routineRunId: "r1", unread: true }),
    ];
    expect(threadTabs(bot(tasks)).map((tab) => [tab.threadId, tabMark(tab)])).toEqual([["mine", undefined], ["later", "unread"], ["closed", "teammate"]]);
  });

  it("marks the most pressing thing: waiting on you, working, waiting on a bot, unread", () => {
    const all = { unread: true, waitingForTeammates: true, busy: true };
    const marks = (extra: Partial<Task>) => tabMark(threadTabs(bot([task("a", 1, extra)]))[0]!);
    expect(marks({ ...all, activity: "waiting-on-you" })).toBe("you");
    expect(marks(all)).toBe("working");
    expect(marks({ ...all, busy: false })).toBe("teammate");
    expect(marks({ unread: true })).toBe("unread");
    expect(marks({})).toBeUndefined();
    expect(topMark(threadTabs(bot([task("a", 1), task("b", 2, { unread: true }), task("c", 3, { waitingForTeammates: true })])))).toBe("teammate");
    expect(topMark(threadTabs(bot([task("a", 1)])))).toBeUndefined();
  });

  it("leaves out a thread another bot opened until it needs a look, as the sidebar does", () => {
    const lead = { botId: "lead", name: "Lead", at: 1 };
    const tasks = [task("main", 1, { openedBy: lead }), task("steer", 3, { openedBy: lead }), task("gemini", 2, { openedBy: lead }), task("done", 4, { openedBy: lead, closedBy: lead })];
    const helper = bot(tasks, { threadId: "main", mainThreadId: "main" });
    expect(threadTabs(helper).map((tab) => tab.threadId)).toEqual(["main"]);
    expect(botShowsTabs(helper, null)).toBe(false);

    const asking = bot([...tasks.slice(0, 1), task("steer", 3, { openedBy: lead, activity: "waiting-on-you" }), task("gemini", 2, { openedBy: lead, unread: true }),
      task("busy", 5, { openedBy: lead, busy: true }), task("pinned", 6, { openedBy: lead, pinned: true })], { threadId: "main", mainThreadId: "main" });
    expect(threadTabs(asking).map((tab) => tab.threadId)).toEqual(["pinned", "busy", "steer", "gemini", "main"]);
    expect(threadTabs({ ...helper, threadId: "gemini" }).map((tab) => tab.threadId)).toEqual(["gemini", "main"]);
  });

  it("gives a filed thread another bot opened its tab", () => {
    const lead = { botId: "lead", name: "Lead", at: 1 };
    const filed = bot([task("mine", 1), task("report", 2, { openedBy: lead, projectId: "taxes" })], { threadId: "mine", projects: [{ id: "taxes", name: "Taxes" }] });
    expect(threadTabs(filed).map((tab) => tab.threadId)).toEqual(["report", "mine"]);
  });

  it("keeps the main thread whoever opened it, even when another thread is on screen", () => {
    const tasks = [task("main", 1, { routineRunId: "r" }), task("other", 2)];
    expect(threadTabs(bot(tasks, { threadId: "other", mainThreadId: "main" })).map((tab) => tab.threadId)).toEqual(["other", "main"]);
  });

  it("shows the strip only for two threads or more, the blank New thread chat counted", () => {
    const one = bot([task("only", 1)]);
    expect(showsTabs(threadTabs(one))).toBe(false);
    expect(botShowsTabs(one, null)).toBe(false);
    expect(botShowsTabs(one, { session: 1, botId: "kiwi", held: [] })).toBe(true);
    expect(botShowsTabs(one, { session: 1, botId: "other", held: [] })).toBe(false);
  });

  it("gives the strip a tab for a bot's one thread, with no close", () => {
    const one = bot([task("only", 1)], { mainThreadId: "elsewhere" });
    expect(stripTabs(one)).toEqual(threadTabs(one));
    expect(stripTabs(one)).toEqual([expect.objectContaining({ threadId: "only", closable: false, draft: false })]);
  });

  it("gives the strip a tab for the open thread before it has a thread row, after the pinned ones", () => {
    expect(stripTabs(bot([], { threadId: "fresh", busy: true }))).toEqual([
      { threadId: "fresh", title: "New thread", pinned: false, working: true, draft: false, closable: false, renamable: false },
    ]);
    const tabs = stripTabs(bot([task("pin", 1, { pinned: true }), task("a", 2)], { threadId: "fresh" }));
    expect(tabs.map((tab) => tab.threadId)).toEqual(["pin", "fresh", "a"]);
    expect(stripTabs(bot([], { threadId: "" }))).toEqual([]);
  });

  it("puts the blank New thread tab where its thread will land: after the pinned ones", () => {
    const tabs = threadTabs(bot([task("pin", 1, { pinned: true }), task("a", 3), task("b", 2)], { threadId: newChatThreadId("kiwi") }));
    expect(tabs.map((tab) => tab.threadId)).toEqual(["pin", newChatThreadId("kiwi"), "a", "b"]);
    expect(tabs[1]).toMatchObject({ draft: true, closable: true, renamable: false });
  });

  it("has no close on the main thread, a running one, a shared chat or the last one left", () => {
    const tabs = threadTabs(bot([
      task("main", 5), task("busy", 4, { busy: true }), task("shared", 3, { sharedChat: true }), task("plain", 2),
    ], { mainThreadId: "main", threadId: "plain" }));
    expect(Object.fromEntries(tabs.map((tab) => [tab.threadId, tab.closable]))).toEqual({ main: false, busy: false, shared: false, plain: true });
    expect(threadTabs(bot([task("only", 1)], { mainThreadId: "elsewhere" }))[0].closable).toBe(false);
  });

  it("marks the open thread running while its bot is busy", () => {
    const tabs = threadTabs(bot([task("a", 2), task("b", 1)], { threadId: "a", busy: true }));
    expect(tabs.map((tab) => tab.working)).toEqual([true, false]);
  });

  it("moves to the tab after a closed one, else the one before", () => {
    const tabs = threadTabs(bot([task("a", 3), task("b", 2), task("c", 1)]));
    expect(neighbourOf(tabs, "a")).toBe("b");
    expect(neighbourOf(tabs, "c")).toBe("b");
    expect(neighbourOf(tabs, "nope")).toBeUndefined();
  });
});

describe("tabs past the strip's room", () => {
  const many = threadTabs(bot(Array.from({ length: MOST_TABS + 3 }, (_, at) => task(`t${at}`, 100 - at)), { threadId: "t0" }));

  it("draws every tab while they fit", () => {
    const few = many.slice(0, MOST_TABS);
    expect(splitTabs(few, "t0")).toEqual({ shown: few, more: [] });
  });

  it("draws the first ones and puts the oldest in More threads", () => {
    const { shown, more } = splitTabs(many, "t0");
    expect(shown.map((tab) => tab.threadId)).toEqual(many.slice(0, MOST_TABS).map((tab) => tab.threadId));
    expect(more.map((tab) => tab.threadId)).toEqual(["t8", "t9", "t10"]);
  });

  it("keeps the open tab on the strip even when it is among the oldest", () => {
    const { shown, more } = splitTabs(many, "t10");
    expect(shown).toHaveLength(MOST_TABS);
    expect(shown.at(-1)?.threadId).toBe("t10");
    expect(more.map((tab) => tab.threadId)).toEqual(["t7", "t8", "t9"]);
  });
});
