import { describe, expect, it } from "vitest";

import { buildSystemPrompt } from "../system-prompt.ts";
import { effectivePonytailMode, ponytailReachesSubagents, ponytailRules } from "./rules.ts";

describe("ponytail mode", () => {
  it("defaults to full for a bot whose turn has a shell or file editing, off for the rest", () => {
    expect(effectivePonytailMode({ buildsCode: true })).toBe("full");
    expect(effectivePonytailMode({ buildsCode: false })).toBe("off");
    expect(effectivePonytailMode({ bot: null, buildsCode: true })).toBe("full");
  });

  it("takes the bot's setting over the default, and the conversation's /ponytail over both", () => {
    expect(effectivePonytailMode({ bot: "lite", buildsCode: true })).toBe("lite");
    expect(effectivePonytailMode({ bot: "ultra", buildsCode: false })).toBe("ultra");
    expect(effectivePonytailMode({ bot: "off", buildsCode: true })).toBe("off");
    expect(effectivePonytailMode({ thread: "ultra", bot: "lite", buildsCode: false })).toBe("ultra");
    expect(effectivePonytailMode({ thread: "off", bot: "full", buildsCode: true })).toBe("off");
  });

  it("starts a hook process per subagent only when the turn's mode is not off", () => {
    expect(ponytailReachesSubagents("off")).toBe(false);
    for (const mode of ["lite", "full", "ultra"] as const) expect(ponytailReachesSubagents(mode)).toBe(true);
    expect(ponytailReachesSubagents(effectivePonytailMode({ thread: "off", bot: "ultra", buildsCode: true }))).toBe(false);
    expect(ponytailReachesSubagents(effectivePonytailMode({ thread: "lite", bot: "off", buildsCode: false }))).toBe(true);
    expect(ponytailReachesSubagents(effectivePonytailMode({ buildsCode: false }))).toBe(false);
  });
});

describe("ponytail rules", () => {
  it("are empty when off", () => {
    expect(ponytailRules("off")).toBe("");
  });

  it("keep only the current level's line", () => {
    const lite = ponytailRules("lite"), full = ponytailRules("full"), ultra = ponytailRules("ultra");
    expect(lite).toContain("level lite");
    expect(lite).toMatch(/name the lazier alternative/);
    expect(lite).not.toMatch(/YAGNI extremist|the ladder enforced/);
    expect(full).toMatch(/the ladder enforced/);
    expect(full).not.toMatch(/YAGNI extremist|lazier alternative/);
    expect(ultra).toMatch(/YAGNI extremist/);
    expect(ultra).not.toMatch(/the ladder enforced|lazier alternative/);
  });

  it("carry the ladder, root cause, what is never cut, the output cap, the ponytail: marker and one test", () => {
    const text = ponytailRules("full");
    for (const rung of ["1) does it need to exist", "2) is it already in this codebase", "3) the standard library", "4) a native platform feature", "5) a dependency already installed", "6) one line", "7) only then"]) {
      expect(text).toContain(rung);
    }
    expect(text).toMatch(/root cause/);
    expect(text).toMatch(/validation at trust boundaries/);
    expect(text).toMatch(/security/);
    expect(text).toMatch(/at most 3 short lines/);
    expect(text).toContain("`ponytail:` comment");
    expect(text).toMatch(/one minimal runnable test/);
  });

  it("ride the stable, cacheable half of the system prompt", () => {
    const built = buildSystemPrompt("You are Ada.", "", [
      { id: "shell", label: "Long-running commands", text: " Run long commands in the background." },
      { id: "ponytail", label: "Ponytail", text: ponytailRules("full") },
      { id: "memory", label: "Memory", text: "\n\nNotes: none." },
    ]);
    expect(built.stable).toContain(ponytailRules("full"));
    expect(built.volatile).not.toContain("Ponytail");
    expect(buildSystemPrompt("You are Ada.", "", [{ id: "ponytail", label: "Ponytail", text: ponytailRules("off") }]).sections.map((s) => s.id)).not.toContain("ponytail");
  });
});
