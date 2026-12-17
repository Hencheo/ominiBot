import { describe, expect, it } from "vitest";

import { collectDebt, debtRows, parseDebtGrep, parsePonytailCommand, reviewDiff, REVIEW_DIFF_MAX, type GitRun } from "./commands.ts";

const gitAnswering = (answers: Record<string, { ok: true; out: string } | { ok: false; code: number | string | null; err: string }>) => {
  const calls: string[][] = [];
  const git: GitRun = async (_folder, args) => {
    calls.push([...args]);
    return answers[args.join(" ")] ?? { ok: false, code: 1, err: "" };
  };
  return { git, calls };
};

describe("parsePonytailCommand", () => {
  it("reads /ponytail with a level, without one, and with something else", () => {
    expect(parsePonytailCommand("/ponytail ultra")).toEqual({ kind: "mode", mode: "ultra" });
    expect(parsePonytailCommand("  /PONYTAIL Lite ")).toEqual({ kind: "mode", mode: "lite" });
    expect(parsePonytailCommand("/ponytail off")).toEqual({ kind: "mode", mode: "off" });
    expect(parsePonytailCommand("/ponytail")).toEqual({ kind: "mode" });
    expect(parsePonytailCommand("/ponytail max")).toEqual({ kind: "mode", invalid: "max" });
    expect(parsePonytailCommand("/ponytail full please")).toEqual({ kind: "mode", invalid: "full please" });
    expect(parsePonytailCommand("/ponytail Bot")).toEqual({ kind: "follow-bot" });
    expect(parsePonytailCommand("/ponytail bot now")).toEqual({ kind: "mode", invalid: "bot now" });
  });

  it("reads the debt, review and audit commands", () => {
    expect(parsePonytailCommand("/ponytail-debt")).toEqual({ kind: "debt" });
    expect(parsePonytailCommand("/ponytail-review")).toEqual({ kind: "review", scope: { kind: "uncommitted" } });
    expect(parsePonytailCommand("/ponytail-review staged")).toEqual({ kind: "review", scope: { kind: "staged" } });
    expect(parsePonytailCommand("/ponytail-review branch")).toEqual({ kind: "review", scope: { kind: "branch" } });
    expect(parsePonytailCommand("/ponytail-review branch origin/main")).toEqual({ kind: "review", scope: { kind: "branch", base: "origin/main" } });
    expect(parsePonytailCommand("/ponytail-review branch --output=x")).toMatchObject({ kind: "review", invalid: "branch --output=x" });
    expect(parsePonytailCommand("/ponytail-audit server/")).toEqual({ kind: "audit", focus: "server/" });
  });

  it("leaves anything else alone", () => {
    for (const text of ["ponytail full", "/ponytails", "/ponytail-gain", "please /ponytail full", "/burst do it"]) expect(parsePonytailCommand(text), text).toBeNull();
  });
});

describe("ponytail debt", () => {
  const OUTPUT = [
    "server/queue.ts:12:  // ponytail: global lock, per-account locks if throughput matters",
    "scripts/sync.py:4:# ponytail: O(n^2) scan",
    "web/page.html:9:<!-- ponytail: inline styles, move to a sheet when a second page needs them -->",
    "src/a.c:3:/* ponytail: fixed buffer, grow it when inputs pass 4 KB */",
    "",
  ].join("\n");

  it("parses git grep -n rows into file, line, ceiling and upgrade", () => {
    const markers = parseDebtGrep(OUTPUT);
    expect(markers).toHaveLength(4);
    expect(markers[0]).toEqual({ file: "server/queue.ts", line: 12, note: "global lock, per-account locks if throughput matters", ceiling: "global lock", upgrade: "per-account locks if throughput matters" });
    expect(markers[1]).toEqual({ file: "scripts/sync.py", line: 4, note: "O(n^2) scan", ceiling: "O(n^2) scan" });
    expect(markers[2]!.note).toBe("inline styles, move to a sheet when a second page needs them");
    expect(markers[3]!.note).toBe("fixed buffer, grow it when inputs pass 4 KB");
  });

  it("tags a marker that names no upgrade", () => {
    expect(debtRows(parseDebtGrep(OUTPUT), "no trigger").split("\n")).toEqual([
      "server/queue.ts:12, global lock, per-account locks if throughput matters",
      "scripts/sync.py:4, O(n^2) scan [no trigger]",
      "web/page.html:9, inline styles, move to a sheet when a second page needs them",
      "src/a.c:3, fixed buffer, grow it when inputs pass 4 KB",
    ]);
  });

  it("runs git grep for comment markers only, reads exit 1 as an empty ledger and names a folder outside git", async () => {
    const { git, calls } = gitAnswering({});
    expect(await collectDebt("/work", git)).toEqual({ ok: true, markers: [] });
    expect(calls[0]!.slice(0, 2)).toEqual(["grep", "-n"]);
    expect(calls[0]!.at(-1)).toMatch(/ponytail:$/);
    const outside: GitRun = async () => ({ ok: false, code: 128, err: "fatal: not a git repository (or any of the parent directories): .git" });
    expect(await collectDebt("/tmp", outside)).toMatchObject({ ok: false, reason: "not-a-repo" });
  });
});

describe("ponytail review diff", () => {
  it("diffs the uncommitted work, the staged work or the branch against its base", async () => {
    const { git } = gitAnswering({
      "diff --no-ext-diff --no-textconv --no-color HEAD": { ok: true, out: "+a\n" },
      "diff --no-ext-diff --no-textconv --no-color --cached": { ok: true, out: "+b\n" },
      "rev-parse --verify --quiet main^{commit}": { ok: true, out: "abc\n" },
      "diff --no-ext-diff --no-textconv --no-color main...HEAD": { ok: true, out: "+c\n" },
    });
    expect(await reviewDiff("/w", { kind: "uncommitted" }, git)).toMatchObject({ ok: true, diff: "+a\n", label: "git diff HEAD" });
    expect(await reviewDiff("/w", { kind: "staged" }, git)).toMatchObject({ ok: true, diff: "+b\n", label: "git diff --cached" });
    expect(await reviewDiff("/w", { kind: "branch" }, git)).toMatchObject({ ok: true, diff: "+c\n", label: "git diff main...HEAD" });
  });

  it("cuts a huge diff and says so", async () => {
    const { git } = gitAnswering({ "diff --no-ext-diff --no-textconv --no-color HEAD": { ok: true, out: "x".repeat(REVIEW_DIFF_MAX + 10) } });
    const diff = await reviewDiff("/w", { kind: "uncommitted" }, git);
    expect(diff).toMatchObject({ ok: true, truncated: true });
    expect(diff.ok && diff.diff.length).toBe(REVIEW_DIFF_MAX);
  });

  it("reports a missing base branch", async () => {
    const { git } = gitAnswering({ "rev-parse --git-dir": { ok: true, out: ".git\n" } });
    expect(await reviewDiff("/w", { kind: "branch", base: "release" }, git)).toEqual({ ok: false, reason: "no-base", detail: "release" });
  });
});
