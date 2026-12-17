import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hook = vi.hoisted(() => ({
  subscribe: undefined as undefined | ((listener: () => void) => () => void),
  snapshot: undefined as undefined | (() => string),
  serverSnapshot: undefined as undefined | (() => string),
}));

vi.mock("react", () => ({
  useSyncExternalStore: (
    subscribe: (listener: () => void) => () => void,
    snapshot: () => string,
    serverSnapshot: () => string,
  ) => {
    Object.assign(hook, { subscribe, snapshot, serverSnapshot });
    return snapshot();
  },
}));

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => values.set(key, value)),
    removeItem: (key: string) => values.delete(key),
    clear: () => values.clear(),
  };
}

let local: ReturnType<typeof memoryStorage>;
let browser: EventTarget;

function storageEvent(key: string | null, storageArea: unknown = local) {
  browser.dispatchEvent(Object.assign(new Event("storage"), { key, storageArea }));
}

beforeEach(() => {
  vi.resetModules();
  local = memoryStorage();
  browser = new EventTarget();
  vi.stubGlobal("localStorage", local);
  vi.stubGlobal("window", browser);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("where a bot's threads show", () => {
  it("defaults to the sidebar and ignores malformed values without writing anything", async () => {
    const preference = await import("./thread-preferences");
    expect(preference.useThreadPlace()).toBe("sidebar");
    expect(hook.serverSnapshot!()).toBe("sidebar");
    for (const value of ["", "1", "0", "Tabs", "broken"]) {
      local.setItem(preference.THREAD_PLACE_KEY, value);
      expect(preference.useThreadPlace()).toBe("sidebar");
    }
    local.setItem.mockClear();
    preference.useThreadPlace();
    expect(local.setItem).not.toHaveBeenCalled();
  });

  it("persists either choice through a renderer reload", async () => {
    let preference = await import("./thread-preferences");
    preference.setThreadPlace("tabs");
    expect(local.getItem(preference.THREAD_PLACE_KEY)).toBe("tabs");
    expect(preference.useThreadTabs()).toBe(true);

    vi.resetModules();
    preference = await import("./thread-preferences");
    expect(preference.useThreadPlace()).toBe("tabs");
    preference.setThreadPlace("sidebar");
    vi.resetModules();
    preference = await import("./thread-preferences");
    expect(preference.useThreadPlace()).toBe("sidebar");
    expect(preference.useThreadTabs()).toBe(false);
  });

  it("notifies mounted consumers immediately and unsubscribes cleanly", async () => {
    const preference = await import("./thread-preferences");
    preference.useThreadPlace();
    const first = vi.fn();
    const second = vi.fn();
    const unsubscribeFirst = hook.subscribe!(first);
    const unsubscribeSecond = hook.subscribe!(second);
    preference.setThreadPlace("tabs");
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
    expect(hook.snapshot!()).toBe("tabs");

    unsubscribeFirst();
    preference.setThreadPlace("sidebar");
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledTimes(2);
    unsubscribeSecond();
    preference.setThreadPlace("tabs");
    expect(second).toHaveBeenCalledTimes(2);
  });

  it("follows cross-window changes and clear, ignoring other storage", async () => {
    const preference = await import("./thread-preferences");
    preference.useThreadPlace();
    const listener = vi.fn();
    const unsubscribe = hook.subscribe!(listener);
    local.setItem(preference.THREAD_PLACE_KEY, "tabs");
    storageEvent(preference.THREAD_PLACE_KEY);
    expect(listener).toHaveBeenCalledOnce();
    expect(hook.snapshot!()).toBe("tabs");

    storageEvent("other-key");
    storageEvent(preference.THREAD_PLACE_KEY, memoryStorage());
    expect(listener).toHaveBeenCalledOnce();

    local.clear();
    storageEvent(null);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(hook.snapshot!()).toBe("sidebar");
    unsubscribe();
    storageEvent(null);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it.each(["getter", "read", "write", "missing"])("keeps the choice usable when storage fails at %s", async (failure) => {
    if (failure === "getter") {
      Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("blocked"); } });
    } else if (failure === "missing") {
      vi.stubGlobal("localStorage", undefined);
    } else {
      if (failure === "write") local.setItem.mockImplementation(() => { throw new Error("blocked"); });
      if (failure === "read") local.getItem.mockImplementation(() => { throw new Error("blocked"); });
    }
    const preference = await import("./thread-preferences");
    expect(preference.useThreadPlace()).toBe("sidebar");
    preference.setThreadPlace("tabs");
    expect(preference.useThreadPlace()).toBe("tabs");
    preference.setThreadPlace("sidebar");
    expect(preference.useThreadPlace()).toBe("sidebar");
  });
});

describe("a place's Thread tabs switch", () => {
  it.each([
    [true, "tabs"],
    [false, "sidebar"],
  ] as const)("starts a window with no choice of its own from threadTabs %s (%s)", async (threadTabs, place) => {
    const preference = await import("./thread-preferences");
    preference.adoptThreadTabsSwitch({ threadTabs });
    expect(preference.useThreadPlace()).toBe(place);
    expect(local.getItem(preference.THREAD_PLACE_KEY)).toBe(place);
  });

  it("never overrides a window's own choice, nor guesses from a server that does not say", async () => {
    const preference = await import("./thread-preferences");
    preference.adoptThreadTabsSwitch(undefined);
    preference.adoptThreadTabsSwitch({});
    expect(local.getItem(preference.THREAD_PLACE_KEY)).toBeNull();
    preference.setThreadPlace("sidebar");
    preference.adoptThreadTabsSwitch({ threadTabs: true });
    expect(preference.useThreadPlace()).toBe("sidebar");

    vi.resetModules();
    const reloaded = await import("./thread-preferences");
    reloaded.adoptThreadTabsSwitch({ threadTabs: true });
    expect(reloaded.useThreadPlace()).toBe("sidebar");
  });
});

describe("threads in Advanced mode's sidebar", () => {
  it.each([
    ["sidebar", true, true],
    ["sidebar", false, false],
    ["tabs", true, false],
    ["tabs", false, false],
  ])("list under each bot only for the sidebar choice in Advanced mode (%s, advanced %s → %s)", async (place, advanced, shown) => {
    vi.doMock("./interface-mode", () => ({ useAdvancedMode: () => advanced }));
    const preference = await import("./thread-preferences");
    local.setItem(preference.THREAD_PLACE_KEY, place);
    expect(preference.useShowThreads()).toBe(shown);
    vi.doUnmock("./interface-mode");
  });
});
