import { describe, expect, it } from "vitest";

import { ThumbnailCache, type ThumbnailState } from "./thumbnails.ts";

function fixture(initial: ThumbnailState | null = { tab: "t1", tabs: 1, title: "Home", url: "https://example.com/", busy: false }) {
  let clock = 1_000;
  let state = initial;
  let shots = 0;
  let fails = false;
  const cache = new ThumbnailCache({
    state: () => state,
    capture: async () => {
      if (fails) throw new Error("The browser is busy with an agent action.");
      shots++;
      return { png: `shot-${shots}` };
    },
  }, { now: () => clock });
  return {
    cache,
    advance: (ms: number) => { clock += ms; },
    set: (next: Partial<ThumbnailState> | null) => { state = next && state ? { ...state, ...next } : next as ThumbnailState | null; },
    fail: (value: boolean) => { fails = value; },
    shots: () => shots,
  };
}

describe("ThumbnailCache", () => {
  it("takes one picture a second per browser and tab in front", async () => {
    const f = fixture();
    expect(await f.cache.get("bot-a", "a")).toEqual({ botId: "a", tabs: 1, title: "Home", url: "https://example.com/", image: "shot-1", at: 1_000, busy: false });
    f.advance(400);
    expect((await f.cache.get("bot-a", "a"))?.image).toBe("shot-1");
    f.set({ tab: "t2", tabs: 2 });
    expect(await f.cache.get("bot-a", "a")).toMatchObject({ image: "shot-2", tabs: 2 });
    f.advance(1_000);
    expect((await f.cache.get("bot-a", "a"))?.image).toBe("shot-3");
  });

  it("shares a capture under way between the views that ask at once", async () => {
    const f = fixture();
    const both = await Promise.all([f.cache.get("bot-a", "a"), f.cache.get("bot-a", "a")]);
    expect(both.map((answer) => answer?.image)).toEqual(["shot-1", "shot-1"]);
    expect(f.shots()).toBe(1);
  });

  it("keeps taking pictures while a bot works, and shows the last good one while a capture is refused", async () => {
    const f = fixture();
    await f.cache.get("bot-a", "a");
    f.advance(5_000);
    f.set({ busy: true, title: "Checkout" });
    expect(await f.cache.get("bot-a", "a")).toMatchObject({ image: "shot-2", at: 6_000, busy: true, title: "Checkout" });
    f.advance(5_000);
    f.fail(true);
    expect(await f.cache.get("bot-a", "a")).toMatchObject({ image: "shot-2", at: 6_000, busy: true });
    expect(f.shots()).toBe(2);
  });

  it("answers the last good picture when a capture is refused, and none before the first", async () => {
    const f = fixture();
    f.fail(true);
    expect(await f.cache.get("bot-a", "a")).toMatchObject({ image: null, at: null, busy: true });
    f.fail(false);
    await f.cache.get("bot-a", "a");
    f.advance(2_000);
    f.fail(true);
    expect(await f.cache.get("bot-a", "a")).toMatchObject({ image: "shot-1", busy: true });
  });

  it("answers null for a browser that does not run, and forgets its picture", async () => {
    const f = fixture();
    await f.cache.get("bot-a", "a");
    f.set(null);
    expect(await f.cache.get("bot-a", "a")).toBeNull();
    f.set({ tab: "t1", tabs: 1, title: "", url: "about:blank", busy: true });
    expect(await f.cache.get("bot-a", "a")).toMatchObject({ image: "shot-2" });
  });
});
