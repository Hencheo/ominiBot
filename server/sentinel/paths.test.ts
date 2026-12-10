import { describe, expect, it } from "vitest";

import { defaultSentinelOut, isInside } from "./paths.ts";

describe("sentinel paths", () => {
  it("keeps Sentinel's files in the platform's state folder, outside the data dir", () => {
    expect(defaultSentinelOut("/Users/omini/.ominibot", "darwin", "/Users/omini", {})).toBe("/Users/omini/Library/Application Support/ominibot-sentinel");
    expect(defaultSentinelOut("/home/omini/.ominibot", "linux", "/home/omini", {})).toBe("/home/omini/.local/state/ominibot-sentinel");
    expect(defaultSentinelOut("/home/omini/.ominibot", "linux", "/home/omini", { XDG_STATE_HOME: "/var/state/omini" })).toBe("/var/state/omini/ominibot-sentinel");
    // a relative XDG_STATE_HOME is invalid by the spec and ignored
    expect(defaultSentinelOut("/home/omini/.ominibot", "linux", "/home/omini", { XDG_STATE_HOME: "state" })).toBe("/home/omini/.local/state/ominibot-sentinel");
    expect(defaultSentinelOut("C:\\Users\\omini\\.ominibot", "win32", "C:\\Users\\omini", { LOCALAPPDATA: "D:\\Local" })).toBe("D:\\Local\\ominibot-sentinel");
  });

  it("gives any other data dir its own subfolder, the same one every time", () => {
    const other = defaultSentinelOut("/srv/omini-data", "linux", "/home/omini", {});
    expect(other).toMatch(/^\/home\/omini\/\.local\/state\/ominibot-sentinel\/data-[0-9a-f]{12}$/);
    expect(defaultSentinelOut("/srv/omini-data", "linux", "/home/omini", {})).toBe(other);
    expect(defaultSentinelOut("/srv/omini-data-2", "linux", "/home/omini", {})).not.toBe(other);
  });

  it("knows when a folder is inside another", () => {
    expect(isInside("/d/omini/sentinel", "/d/omini", "linux")).toBe(true);
    expect(isInside("/d/omini", "/d/omini", "linux")).toBe(true);
    expect(isInside("/d/omini-sentinel", "/d/omini", "linux")).toBe(false);
    expect(isInside("/d", "/d/omini", "linux")).toBe(false);
    expect(isInside("C:\\d\\omini\\x", "C:\\d\\omini", "win32")).toBe(true);
  });
});
