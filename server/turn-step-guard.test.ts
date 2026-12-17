import { describe, expect, it } from "vitest";
import { createStepGuard, stepGuardQuestion, stepGuardSettings } from "./turn-step-guard.ts";

describe("stepGuardSettings", () => {
  it("has no step limit by default and stops on the third identical failure", () => {
    expect(stepGuardSettings(undefined, "b")).toEqual({ repeatFailures: 3 });
  });

  it("takes a bot's own step limit over the workspace's", () => {
    expect(stepGuardSettings({ maxSteps: 200, bots: { b: { maxSteps: 60 } } }, "b")).toEqual({ maxSteps: 60, repeatFailures: 3 });
    expect(stepGuardSettings({ maxSteps: 200, bots: { b: { maxSteps: 0 } } }, "b")).toEqual({ repeatFailures: 3 });
    expect(stepGuardSettings({ maxSteps: 200 }, "other")).toEqual({ maxSteps: 200, repeatFailures: 3 });
  });
});

describe("createStepGuard", () => {
  const off = { repeatFailures: 3 };

  it("never stops a long run of working steps without a limit", () => {
    const guard = createStepGuard();
    for (let i = 0; i < 500; i++) {
      expect(guard.toolStarted("t", off)).toBeNull();
      expect(guard.toolCompleted("t", "screenshot", true, "ok", off)).toBeNull();
    }
  });

  it("stops once, past the step limit", () => {
    const guard = createStepGuard(), limited = { maxSteps: 2, repeatFailures: 3 };
    expect(guard.toolStarted("t", limited)).toBeNull();
    expect(guard.toolStarted("t", limited)).toBeNull();
    expect(guard.toolStarted("t", limited)).toEqual({ reason: "steps", steps: 2 });
    expect(guard.toolStarted("t", limited)).toBeNull();
    guard.turnStarted("t");
    expect(guard.toolStarted("t", limited)).toBeNull();
  });

  it("stops on the same tool failing with the same error three times in a row", () => {
    const guard = createStepGuard();
    expect(guard.toolCompleted("t", "Bash", false, "exit 1:  denied", off)).toBeNull();
    expect(guard.toolCompleted("t", "Bash", false, "exit 1: denied", off)).toBeNull();
    expect(guard.toolCompleted("t", "Bash", false, "exit 1: denied ", off)).toMatchObject({ reason: "repeat", tool: "Bash", times: 3 });
  });

  it("starts the count over on a success, another error or another tool", () => {
    const guard = createStepGuard();
    guard.toolCompleted("t", "Bash", false, "e", off);
    guard.toolCompleted("t", "Bash", false, "e", off);
    guard.toolCompleted("t", "Bash", true, "fine", off);
    guard.toolCompleted("t", "Bash", false, "e", off);
    guard.toolCompleted("t", "Read", false, "e", off);
    guard.toolCompleted("t", "Bash", false, "other", off);
    expect(guard.toolCompleted("t", "Bash", false, "e", off)).toBeNull();
    expect(guard.toolCompleted("t", "Bash", false, "e", { repeatFailures: 0 })).toBeNull();
  });

  it("keeps threads apart", () => {
    const guard = createStepGuard();
    guard.toolCompleted("a", "Bash", false, "e", off);
    guard.toolCompleted("a", "Bash", false, "e", off);
    expect(guard.toolCompleted("b", "Bash", false, "e", off)).toBeNull();
  });
});

describe("stepGuardQuestion", () => {
  it("asks in the conversation's language", () => {
    expect(stepGuardQuestion({ reason: "steps", steps: 60 }, "pt-BR")).toContain("Quer que eu continue?");
    expect(stepGuardQuestion({ reason: "repeat", tool: "Bash", error: "denied", times: 3 }, "en")).toContain("Bash failed 3 times");
  });
});
