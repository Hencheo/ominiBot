// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BrowserThumbnail } from "../../../shared/browser-thumbnail";
import type { Bot } from "@/state/store";

const fixture = vi.hoisted(() => ({
  engine: { engine: "chrome", kind: "engine" } as Record<string, unknown>,
  bots: [] as Bot[],
  help: {} as Record<string, unknown>,
  visible: true,
  answers: [] as Array<BrowserThumbnail[] | Error>,
  asked: [] as string[],
  panels: [] as Array<{ bot: string; startMaximized?: boolean; signIn?: unknown; onBack?: () => void; switcher?: ReactNode }>,
}));
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return {
    ...original,
    useStore: () => ({ state: { ...original.initialState, bots: fixture.bots, computerControl: fixture.help, config: { browserEngine: fixture.engine } }, dispatch: vi.fn() }),
    api: async (path: string) => {
      fixture.asked.push(path);
      const answer = fixture.answers.length > 1 ? fixture.answers.shift()! : fixture.answers[0] ?? [];
      if (answer instanceof Error) throw answer;
      return { browsers: answer };
    },
  };
});
vi.mock("@/lib/page-visible", () => ({ usePageVisible: () => fixture.visible }));
vi.mock("../Avatar", () => ({ BotAvatar: () => null }));
vi.mock("../BrowserPanel", () => ({
  BrowserPanel: (props: { bot: Bot; startMaximized?: boolean; signIn?: unknown; onBack?: () => void; switcher?: ReactNode }) => {
    fixture.panels.push({ bot: props.bot.id, startMaximized: props.startMaximized, signIn: props.signIn, onBack: props.onBack });
    return createElement("div", { "data-testid": "panel" }, `PANEL ${props.bot.id}`, props.switcher);
  },
}));

const { BrowserPlace, ACTIVE_POLL_MS, IDLE_POLL_MS } = await import("./BrowserGrid");

const makeBot = (id: string, name: string, extra: Partial<Bot> = {}) => ({
  id, threadId: `thread-${id}`, name, title: "", description: "", soul: "", notifications: true, color: "green", unread: false, messages: [],
  modelSelection: { instanceId: "claude", model: "claude-opus-5-5" }, ...extra,
}) as Bot;
const picture = (botId: string, extra: Partial<BrowserThumbnail> = {}): BrowserThumbnail => ({ botId, tabs: 3, title: "Orders", url: "https://shop.example/orders", image: "SU1H", at: 1, busy: false, ...extra });

let host: HTMLDivElement;
let root: Root;
const settle = async () => {
  await act(async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); });
};
const render = async (props: Record<string, unknown> = {}) => {
  flushSync(() => root.render(createElement(BrowserPlace, { bot: fixture.bots[0]!, ...props })));
  await settle();
};
const cards = () => [...host.querySelectorAll("li button")] as HTMLButtonElement[];

beforeEach(() => {
  fixture.engine = { engine: "chrome", kind: "engine" };
  fixture.bots = [makeBot("scout", "Scout"), makeBot("ada", "Ada"), makeBot("off", "Off", { browser: false })];
  fixture.help = {};
  fixture.visible = true;
  fixture.answers = [];
  fixture.asked = [];
  fixture.panels = [];
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe("the Computer screen's browser grid", () => {
  it("shows one picture per bot whose browser runs, with its name, tabs and the tab in front, and no browser", async () => {
    fixture.answers = [[picture("ada"), picture("scout", { tabs: 1, title: "", url: "https://example.com/", image: null })]];
    await render();
    expect(fixture.asked[0]).toBe(`/api/browser/thumbnails?bots=${encodeURIComponent("scout,ada")}`);
    expect(cards().map((card) => card.getAttribute("aria-label"))).toEqual(["Open Ada's browser", "Open Scout's browser"]);
    expect(cards()[0]!.textContent).toContain("3 tabs");
    expect(cards()[0]!.textContent).toContain("Orders");
    expect(cards()[0]!.querySelector("img")?.getAttribute("src")).toBe("data:image/jpeg;base64,SU1H");
    expect(cards()[1]!.textContent).toContain("1 tab");
    expect(cards()[1]!.textContent).toContain("https://example.com/");
    expect(cards()[1]!.textContent).toContain("No picture yet");
    expect(fixture.panels).toEqual([]);
  });

  it("opens the chosen bot's browser over the window, and goes back to the grid", async () => {
    fixture.answers = [[picture("ada")]];
    await render();
    flushSync(() => cards()[0]!.click());
    await settle();
    expect(host.textContent).toContain("PANEL ada");
    expect(fixture.panels.at(-1)).toMatchObject({ bot: "ada", startMaximized: true, signIn: undefined });
    flushSync(() => fixture.panels.at(-1)!.onBack!());
    await settle();
    expect(host.textContent).not.toContain("PANEL");
    expect(cards()).toHaveLength(1);
  });

  it("goes straight from one bot's large browser to another's", async () => {
    fixture.answers = [[picture("ada"), picture("scout")]];
    await render();
    flushSync(() => cards()[0]!.click());
    await settle();
    const others = [...host.querySelectorAll<HTMLButtonElement>('[role="group"] button')];
    expect(others.map((one) => [one.textContent, one.getAttribute("aria-pressed")])).toEqual([["Scout", "false"], ["Ada", "true"]]);
    flushSync(() => others[0]!.click());
    await settle();
    expect(fixture.panels.at(-1)).toMatchObject({ bot: "scout", startMaximized: true });
  });

  it("says no bot has its browser open, and opens this bot's from there", async () => {
    fixture.answers = [[]];
    await render();
    expect(host.textContent).toContain("No bot has its browser open right now.");
    flushSync(() => (host.querySelector("button") as HTMLButtonElement).click());
    await settle();
    expect(fixture.panels.at(-1)).toMatchObject({ bot: "scout", startMaximized: true });
  });

  it("says when the pictures could not load, and tries again", async () => {
    fixture.answers = [new Error("offline"), [picture("ada")]];
    await render();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Couldn't load the browsers.");
    flushSync(() => (host.querySelector('[role="alert"] button') as HTMLButtonElement).click());
    await settle();
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(cards()).toHaveLength(1);
  });

  it("asks every 10 s while nothing is in use, every 3 s while a browser is, and not while the page is hidden", async () => {
    vi.useFakeTimers();
    fixture.answers = [[picture("ada")]];
    await render();
    expect(fixture.asked).toHaveLength(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(ACTIVE_POLL_MS); });
    expect(fixture.asked).toHaveLength(1);
    fixture.answers = [[picture("ada", { busy: true })]];
    await act(async () => { await vi.advanceTimersByTimeAsync(IDLE_POLL_MS - ACTIVE_POLL_MS); });
    expect(fixture.asked).toHaveLength(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(ACTIVE_POLL_MS); });
    expect(fixture.asked).toHaveLength(3);
    fixture.visible = false;
    await render();
    await act(async () => { await vi.advanceTimersByTimeAsync(IDLE_POLL_MS * 2); });
    expect(fixture.asked).toHaveLength(3);
  });

  it("asks every 3 s while one of the bots works", async () => {
    vi.useFakeTimers();
    fixture.bots[1] = makeBot("ada", "Ada", { busy: true });
    fixture.answers = [[picture("ada")]];
    await render();
    await act(async () => { await vi.advanceTimersByTimeAsync(ACTIVE_POLL_MS); });
    expect(fixture.asked).toHaveLength(2);
  });

  it("opens this bot's browser at once for a sign-in it asks for", async () => {
    await render({ signIn: { url: "https://mail.example/", site: "mail.example", nonce: 1 } });
    expect(fixture.panels.at(-1)).toMatchObject({ bot: "scout", startMaximized: true, signIn: { nonce: 1 } });
  });

  it("shows the bot's browser directly on the old engine", async () => {
    fixture.engine = { kind: "engine" };
    await render();
    expect(fixture.asked).toEqual([]);
    expect(fixture.panels.at(-1)).toMatchObject({ bot: "scout", startMaximized: undefined });
  });
});
