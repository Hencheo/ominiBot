import { describe, expect, it } from "vitest";
import { cleanThreadTitle, handedThreadTitle, withoutHandedPrefix } from "./thread-title.ts";

describe("a thread's title, cleaned", () => {
  it("drops the hand-off's \"@Sender · \" in front and keeps the rest", () => {
    expect(withoutHandedPrefix("@Moderninho · SMS 2649148 relatório")).toBe("SMS 2649148 relatório");
    expect(withoutHandedPrefix("Plan · Results")).toBe("Plan · Results");
    expect(withoutHandedPrefix("#5 bug")).toBe("#5 bug");
  });

  it("drops a leading #, @ and the hand-off prefix", () => {
    expect(cleanThreadTitle("  @Moderninho · work ")).toBe("work");
    expect(cleanThreadTitle("## SMS 2649148")).toBe("SMS 2649148");
    expect(cleanThreadTitle("@Zeus revisar PR")).toBe("Zeus revisar PR");
    expect(cleanThreadTitle("@Moderninho · # SMS 1")).toBe("SMS 1");
    expect(cleanThreadTitle("Fix #12 today")).toBe("Fix #12 today");
    expect(cleanThreadTitle("#@ ")).toBe("");
  });

  it("names a handed thread from the start of its brief, on one line, else from who sent it", () => {
    expect(handedThreadTitle("SMS 2649148\n\nO relatório   não abre", "Moderninho")).toBe("SMS 2649148 O relatório não abre");
    expect(handedThreadTitle("# Analisar", "Moderninho")).toBe("Analisar");
    expect(handedThreadTitle("x".repeat(100), "Moderninho")).toBe(`${"x".repeat(59)}…`);
    expect(handedThreadTitle("SHIP-CHECK: run the test suite and say whether the export can ship.", "Clive"))
      .toBe("SHIP-CHECK: run the test suite and say whether the export…");
    expect(handedThreadTitle("  \n ", "Moderninho")).toBe("From Moderninho");
  });
});
