import { describe, expect, it } from "vitest";

import { BOT_MESSAGE_MAX, botMessageMax, botMessageRefusal, botToBotStylePrompt } from "./bot-message-limit.ts";
import { postToThread } from "./host/thread-posts.ts";
import { messageTextRefusal } from "./message-text.ts";

describe("messages between bots", () => {
  it("defaults to 1500 characters, takes config.json botMessageMax, and 0 turns the limit off", () => {
    expect(botMessageMax(undefined)).toBe(BOT_MESSAGE_MAX);
    expect(BOT_MESSAGE_MAX).toBe(1_500);
    expect(botMessageMax(3_000)).toBe(3_000);
    expect(botMessageRefusal("x".repeat(50_000), botMessageMax(0), "coordinate_bots")).toBeUndefined();
  });

  it("passes a message at or under the limit and refuses one over it, asking for a summary by reference", () => {
    expect(botMessageRefusal("x".repeat(1_500), 1_500, "coordinate_bots")).toBeUndefined();
    const refused = botMessageRefusal("x".repeat(1_501), 1_500, "coordinate_bots")!;
    expect(refused).toContain("coordinate_bots");
    expect(refused).toContain("1501 characters");
    expect(refused).toContain("1500-character limit");
    expect(refused).toMatch(/nothing was sent/);
    expect(refused).toMatch(/summarize/i);
    expect(refused).toMatch(/by reference/);
  });

  it("leaves a person's message unlimited: only the bots' routes check the length", () => {
    const long = "y".repeat(20_000);
    expect(messageTextRefusal(long)).toBeNull();
    expect(botMessageRefusal(long, BOT_MESSAGE_MAX, "post_to_thread")).toBeDefined();
  });

  it("refuses a long post_to_thread before anything is delivered", async () => {
    const calls: unknown[] = [];
    const deps = {
      senderId: "bot-a", fromThreadId: "from-run", waitsOn: () => false,
      store: { botByThread: () => ({ id: "bot-b", name: "Writer" }), groupByThread: () => undefined, messagesFor: () => [] },
      coordinateBots: async (call: unknown) => { calls.push(call); return { status: 200, body: { receipts: [{ outcome: "delivered", requestId: "r1" }] } }; },
      tooLong: (message: string) => botMessageRefusal(message, 100, "post_to_thread"),
    } as unknown as Parameters<typeof postToThread>[1];
    const refused = await postToThread({ toThreadId: "t-1", message: "z".repeat(101), deliveryId: "long-1" }, deps);
    expect(refused.status).toBe(400);
    expect(String(refused.body.error)).toContain("post_to_thread");
    expect(calls).toHaveLength(0);
    const sent = await postToThread({ toThreadId: "t-1", message: "z".repeat(100), deliveryId: "short-1" }, deps);
    expect(sent.status).toBe(200);
    expect(calls).toHaveLength(1);
  });

  it("gives the coordination section fixed lines that name the limit and drop it when off", () => {
    const text = botToBotStylePrompt(1_500);
    expect(text).toBe(botToBotStylePrompt(1_500));
    expect(text.split("\n").filter(Boolean).length).toBeLessThanOrEqual(5);
    expect(text).toMatch(/result or request first/i);
    expect(text).toMatch(/no thanks or pleasantries/i);
    expect(text).toMatch(/never information/i);
    expect(text).toContain("1500 characters");
    expect(botToBotStylePrompt(0)).not.toMatch(/refused/);
  });
});
