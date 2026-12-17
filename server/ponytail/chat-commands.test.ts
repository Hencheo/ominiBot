import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import type { PonytailMode } from "../../shared/ponytail.ts";
import type { BotRecord, Message } from "../store.ts";
import { createPonytailChat, expandPonytailTurnText } from "./chat-commands.ts";
import type { GitRun } from "./commands.ts";
import { effectivePonytailMode } from "./rules.ts";
import { ponytailThreadModesFile, type PonytailThreadModes } from "./thread-modes.ts";

const dir = mkdtempSync(join(tmpdir(), "ponytail-modes-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const memoryModes = (): PonytailThreadModes => {
  const modes = new Map<string, PonytailMode>();
  return { get: (threadId) => modes.get(threadId), set: (threadId, mode) => void modes.set(threadId, mode), forget: (threadId) => void modes.delete(threadId) };
};

function harness(options: { git?: GitRun; folder?: string; botMode?: PonytailMode; rooms?: string[] } = {}) {
  const lines: Array<Omit<Message, "id" | "at"> & { id: string }> = [];
  const store = {
    appendMessage: (_threadId: string, message: Omit<Message, "id" | "at">) => {
      const line = { ...message, id: `m${lines.length}`, at: 0 } as Message;
      lines.push(line);
      return line;
    },
    messagesFor: () => lines as Message[],
    groupByThread: (threadId: string) => (options.rooms?.includes(threadId) ? { id: threadId } : undefined),
  };
  const modes = memoryModes();
  const chat = createPonytailChat({
    store: store as never, modes, language: () => undefined, git: options.git,
    folder: () => ("folder" in options ? options.folder : "/work"),
    botMode: () => options.botMode ?? "full",
  });
  const bot = { id: "bot-1", name: "Dev" } as BotRecord;
  const send = (text: string, sendId?: string) => chat(bot, "thread-1", text, { ...(sendId ? { sendId } : {}) });
  const replies = () => lines.filter((line) => line.role === "bot").map((line) => line.text);
  return { send, replies, lines, modes };
}

describe("/ponytail in the chat", () => {
  it("sets this conversation's mode with no turn and confirms in one line", async () => {
    const h = harness();
    const answered = await h.send("/ponytail ultra");
    expect(answered?.status).toBe(202);
    expect(answered?.message.role).toBe("user");
    expect(h.modes.get("thread-1")).toBe("ultra");
    expect(h.replies()).toEqual(["Ponytail is now ultra in this conversation."]);
  });

  it("reports the current mode without an argument: the bot's until the conversation picks one", async () => {
    const h = harness({ botMode: "lite" });
    await h.send("/ponytail");
    await h.send("/ponytail off");
    await h.send("/ponytail");
    expect(h.replies()).toEqual([
      "Ponytail is lite in this conversation. Change it with /ponytail lite, full, ultra or off; /ponytail bot follows the bot again.",
      "Ponytail is now off in this conversation.",
      "Ponytail is off in this conversation. Change it with /ponytail lite, full, ultra or off; /ponytail bot follows the bot again.",
    ]);
  });

  it("overrides the bot's setting for that conversation only", async () => {
    const h = harness({ botMode: "full" });
    await h.send("/ponytail lite");
    expect(effectivePonytailMode({ thread: h.modes.get("thread-1"), bot: "full", buildsCode: true })).toBe("lite");
    expect(effectivePonytailMode({ thread: h.modes.get("thread-2"), bot: "full", buildsCode: true })).toBe("full");
  });

  it("goes back to the bot's mode on /ponytail bot", async () => {
    const h = harness({ botMode: "lite" });
    await h.send("/ponytail ultra");
    await h.send("/ponytail bot");
    expect(h.modes.get("thread-1")).toBeUndefined();
    await h.send("/ponytail");
    expect(h.replies().slice(1)).toEqual([
      "This conversation follows the bot again: ponytail is lite.",
      "Ponytail is lite in this conversation. Change it with /ponytail lite, full, ultra or off; /ponytail bot follows the bot again.",
    ]);
  });

  it("answers a wrong level with the usage and changes nothing", async () => {
    const h = harness();
    await h.send("/ponytail max");
    expect(h.modes.get("thread-1")).toBeUndefined();
    expect(h.replies()[0]).toMatch(/^Use \/ponytail lite, full, ultra or off/);
  });

  it("returns the same line for a retried send instead of posting twice", async () => {
    const h = harness();
    const first = await h.send("/ponytail full", "send-1");
    const again = await h.send("/ponytail full", "send-1");
    expect(again?.message.id).toBe(first?.message.id);
    expect(h.replies()).toHaveLength(1);
  });

  it("leaves ordinary lines, the audit and rooms to the usual send", async () => {
    const h = harness({ rooms: ["thread-1"] });
    expect(await h.send("/ponytail full")).toBeNull();
    const plain = harness();
    expect(await plain.send("make it faster")).toBeNull();
    expect(await plain.send("/ponytail-audit")).toBeNull();
    expect(plain.lines).toHaveLength(0);
  });
});

describe("/ponytail-debt and /ponytail-review in the chat", () => {
  it("lists the ponytail: markers from git grep with no model", async () => {
    const git: GitRun = async () => ({ ok: true, out: "a.ts:3:// ponytail: naive scan, index it past 10k rows\nb.py:7:# ponytail: global lock\n" });
    const h = harness({ git });
    await h.send("/ponytail-debt");
    const reply = h.replies()[0]!;
    expect(reply).toContain("a.ts:3, naive scan, index it past 10k rows");
    expect(reply).toContain("b.py:7, global lock [no trigger]");
    expect(reply).toContain("2 markers, 1 with no trigger.");
  });

  it("says when there is no debt, no folder or no repository", async () => {
    const clean = harness({ git: async () => ({ ok: false, code: 1, err: "" }) });
    await clean.send("/ponytail-debt");
    expect(clean.replies()[0]).toBe("No ponytail: debt in /work. Clean ledger.");
    const noFolder = harness({ folder: undefined });
    await noFolder.send("/ponytail-debt");
    expect(noFolder.replies()[0]).toMatch(/no working folder/);
    const outside = harness({ git: async () => ({ ok: false, code: 128, err: "fatal: not a git repository" }) });
    await outside.send("/ponytail-debt");
    expect(outside.replies()[0]).toBe("/work is not a git repository.");
  });

  it("answers an empty review itself, and leaves one with a diff to a turn", async () => {
    const empty = harness({ git: async () => ({ ok: true, out: "" }) });
    await empty.send("/ponytail-review staged");
    expect(empty.replies()[0]).toBe("Nothing to review: git diff --cached is empty in /work.");
    const changed = harness({ git: async () => ({ ok: true, out: "+const x = 1;\n" }) });
    expect(await changed.send("/ponytail-review")).toBeNull();
  });

  it("turns a review into the review instructions with the diff, and an audit into the audit instructions", async () => {
    const git: GitRun = async () => ({ ok: true, out: "+export class Factory {}\n" });
    const review = await expandPonytailTurnText("/ponytail-review", "/work", git);
    expect(review).toMatch(/unnecessary complexity only/);
    expect(review).toMatch(/delete:.*stdlib:.*native:.*reuse:.*yagni:.*shrink:/s);
    expect(review).toContain("net: -<N> lines possible.");
    expect(review).toContain("+export class Factory {}");
    const audit = await expandPonytailTurnText("/ponytail-audit", "/work", git);
    expect(audit).toMatch(/Scan the whole tree/);
    expect(audit).toContain("/work");
    expect(await expandPonytailTurnText("fix the login bug", "/work", git)).toBe("fix the login bug");
  });
});

describe("ponytail modes file", () => {
  it("keeps each conversation's choice across restarts and ignores anything else in the file", () => {
    const path = join(dir, "modes.json");
    ponytailThreadModesFile(path).set("t1", "lite");
    ponytailThreadModesFile(path).set("t2", "off");
    const reopened = ponytailThreadModesFile(path);
    expect(reopened.get("t1")).toBe("lite");
    expect(reopened.get("t2")).toBe("off");
    expect(reopened.get("t3")).toBeUndefined();
  });

  it("forgets a conversation for good, as /ponytail bot and a deleted conversation do", () => {
    const path = join(dir, "forget.json");
    ponytailThreadModesFile(path).set("t1", "ultra");
    ponytailThreadModesFile(path).set("t2", "lite");
    const modes = ponytailThreadModesFile(path);
    modes.forget("t1");
    modes.forget("never-set");
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ t2: "lite" });
    expect(ponytailThreadModesFile(path).get("t1")).toBeUndefined();
  });
});
