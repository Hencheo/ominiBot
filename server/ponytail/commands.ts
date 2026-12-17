// The review, audit and debt instructions adapt ponytail 4.13.0 (skills/ponytail-review, ponytail-audit, ponytail-debt),
// Copyright (c) 2026 DietrichGebert, used under the MIT License (third_party/ponytail/LICENSE).
import { execFile } from "node:child_process";

import { isPonytailMode, type PonytailMode } from "../../shared/ponytail.ts";

export type ReviewScope = { kind: "uncommitted" } | { kind: "staged" } | { kind: "branch"; base?: string };

export type PonytailCommand =
  | { kind: "mode"; mode?: PonytailMode; invalid?: string }
  | { kind: "follow-bot" }
  | { kind: "debt" }
  | { kind: "review"; scope: ReviewScope; invalid?: string }
  | { kind: "audit"; focus: string };

const REF = /^[\w./-]{1,200}$/;

export function parsePonytailCommand(text: string): PonytailCommand | null {
  const match = /^\/(ponytail(?:-debt|-review|-audit)?)(?:\s+([\s\S]*))?$/i.exec(text.trim());
  if (!match) return null;
  const name = match[1]!.toLowerCase();
  const rest = (match[2] ?? "").trim();
  const [first = "", second = "", ...more] = rest.split(/\s+/).filter(Boolean);
  if (name === "ponytail") {
    if (!rest) return { kind: "mode" };
    const mode = first.toLowerCase();
    if (mode === "bot" && !second) return { kind: "follow-bot" };
    return isPonytailMode(mode) && !second ? { kind: "mode", mode } : { kind: "mode", invalid: rest };
  }
  if (name === "ponytail-debt") return { kind: "debt" };
  if (name === "ponytail-audit") return { kind: "audit", focus: rest };
  const scope = first.toLowerCase();
  if (!rest || scope === "uncommitted") return second ? { kind: "review", scope: { kind: "uncommitted" }, invalid: rest } : { kind: "review", scope: { kind: "uncommitted" } };
  if (scope === "staged" && !second) return { kind: "review", scope: { kind: "staged" } };
  if (scope === "branch" && !more.length && (!second || (REF.test(second) && !second.startsWith("-")))) {
    return { kind: "review", scope: { kind: "branch", ...(second ? { base: second } : {}) } };
  }
  return { kind: "review", scope: { kind: "uncommitted" }, invalid: rest };
}

export interface DebtMarker {
  file: string;
  line: number;
  note: string;
  ceiling: string;
  upgrade?: string;
}

/** Comment markers only, so prose that mentions the convention stays out of the ledger. */
export const DEBT_PATTERN = "(#|//|/\\*|--|;|<!--) ?ponytail:";

/** `git grep -n` output: `path:line:text` per line. */
export function parseDebtGrep(output: string): DebtMarker[] {
  return output.split(/\r?\n/).flatMap((row) => {
    const hit = /^(.+?):(\d+):(.*)$/.exec(row);
    const note = hit ? /ponytail:\s*(.*)$/.exec(hit[3]!)?.[1]?.replace(/\s*(\*\/|-->)\s*$/, "").trim() : undefined;
    if (!hit || note === undefined) return [];
    const comma = note.indexOf(",");
    const ceiling = (comma < 0 ? note : note.slice(0, comma)).trim();
    const upgrade = comma < 0 ? "" : note.slice(comma + 1).trim();
    return [{ file: hit[1]!, line: Number(hit[2]), note, ceiling, ...(upgrade ? { upgrade } : {}) }];
  });
}

export const DEBT_ROWS_SHOWN = 200;

/** One row per marker, for the person to read: `path:line, note`, the ones naming no upgrade tagged. */
export function debtRows(markers: readonly DebtMarker[], noTriggerTag: string): string {
  return markers.slice(0, DEBT_ROWS_SHOWN).map((marker) => `${marker.file}:${marker.line}, ${marker.note}${marker.upgrade ? "" : ` [${noTriggerTag}]`}`).join("\n");
}

export type GitResult = { ok: true; out: string } | { ok: false; code: number | string | null; err: string };
export type GitRun = (folder: string, args: readonly string[]) => Promise<GitResult>;

const GIT_MAX_BUFFER = 8 * 1024 * 1024;

// A repository's own config can name programs git runs while it diffs or reads the tree (fsmonitor, external diff,
// textconv): the folder is the bot's, so none of them run here.
const NO_PROGRAMS = ["-c", "core.fsmonitor=false", "-c", "diff.external=", "-c", "core.pager=cat"];

export const runGit: GitRun = (folder, args) => new Promise((resolve) => {
  execFile("git", [...NO_PROGRAMS, ...args], {
    cwd: folder, timeout: 15_000, maxBuffer: GIT_MAX_BUFFER, windowsHide: true,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0", GIT_PAGER: "cat", LC_ALL: "C" },
  }, (error, stdout, stderr) => {
    if (!error) return resolve({ ok: true, out: String(stdout) });
    resolve({ ok: false, code: (error as NodeJS.ErrnoException).code ?? null, err: String(stderr || error.message).trim() });
  });
});

export type DebtResult = { ok: true; markers: DebtMarker[] } | { ok: false; reason: "not-a-repo" | "failed"; detail?: string };

export async function collectDebt(folder: string, git: GitRun = runGit): Promise<DebtResult> {
  const result = await git(folder, ["grep", "-n", "-I", "--untracked", "--no-color", "-E", DEBT_PATTERN]);
  if (result.ok) return { ok: true, markers: parseDebtGrep(result.out) };
  if (result.code === 1 && !result.err) return { ok: true, markers: [] };
  return { ok: false, reason: /not a git repository/i.test(result.err) ? "not-a-repo" : "failed", detail: result.err.split("\n", 1)[0] };
}

export const REVIEW_DIFF_MAX = 60_000;

export type DiffResult = { ok: true; diff: string; label: string; truncated: boolean } | { ok: false; reason: "not-a-repo" | "no-base" | "failed"; detail?: string };

async function branchBase(folder: string, git: GitRun, base: string | undefined): Promise<string | null> {
  for (const candidate of base ? [base] : ["origin/HEAD", "main", "master"]) {
    if ((await git(folder, ["rev-parse", "--verify", "--quiet", `${candidate}^{commit}`])).ok) return candidate;
  }
  return null;
}

export async function reviewDiff(folder: string, scope: ReviewScope, git: GitRun = runGit): Promise<DiffResult> {
  const flags = ["diff", "--no-ext-diff", "--no-textconv", "--no-color"];
  let args: string[];
  let label: string;
  if (scope.kind === "branch") {
    const base = await branchBase(folder, git, scope.base);
    if (!base) {
      const probe = await git(folder, ["rev-parse", "--git-dir"]);
      return probe.ok ? { ok: false, reason: "no-base", detail: scope.base } : { ok: false, reason: "not-a-repo" };
    }
    args = [...flags, `${base}...HEAD`];
    label = `git diff ${base}...HEAD`;
  } else {
    args = scope.kind === "staged" ? [...flags, "--cached"] : [...flags, "HEAD"];
    label = scope.kind === "staged" ? "git diff --cached" : "git diff HEAD";
  }
  const result = await git(folder, args);
  if (!result.ok) return { ok: false, reason: /not a git repository/i.test(result.err) ? "not-a-repo" : "failed", detail: result.err.split("\n", 1)[0] };
  const truncated = result.out.length > REVIEW_DIFF_MAX;
  return { ok: true, diff: truncated ? result.out.slice(0, REVIEW_DIFF_MAX) : result.out, label, truncated };
}

const TAGS = [
  "delete: dead code, unused flexibility, speculative feature; replacement: nothing.",
  "stdlib: hand-rolled thing the standard library ships; name the function.",
  "native: dependency or code doing what the platform already does; name the feature.",
  "reuse: an equivalent helper or pattern already in this repo; name the path.",
  "yagni: abstraction with one implementation, config nobody sets, layer with one caller.",
  "shrink: same logic in fewer lines; show the shorter form.",
].map((tag) => `- ${tag}`).join("\n");

const BOUNDARIES = "Scope: over-engineering and complexity only; correctness bugs, security holes and performance belong to a normal review. A single smoke test or assert-based self-check is the minimum, never flag it. List findings only; change nothing.";

export function reviewTurnText(diff: Extract<DiffResult, { ok: true }>, folder: string): string {
  return [
    "The person used /ponytail-review: review this diff for unnecessary complexity only. The best outcome is a shorter diff.",
    `One line per finding, numbered across the whole report so the person can say "fix 2 and 5": \`<N>. <file>:L<line>: <tag> <what>. <replacement>.\` Tags:`,
    TAGS,
    BOUNDARIES,
    "End with `net: -<N> lines possible.` Nothing to cut: say `Lean already. Ship.` and stop.",
    `Diff (${diff.label} in ${folder}${diff.truncated ? `, cut at ${REVIEW_DIFF_MAX} characters: read the rest with git yourself if you need it` : ""}):`,
    "```diff",
    diff.diff.replace(/```/g, "``​`"),
    "```",
  ].join("\n");
}

export function auditTurnText(folder: string | undefined, focus: string): string {
  return [
    `The person used /ponytail-audit: audit ${folder ? `the repository in ${folder}` : "this repository"} for over-engineering${focus ? `, focusing on: ${focus}` : ""}. Scan the whole tree, not a diff; rank findings biggest cut first.`,
    "Hunt: dependencies the stdlib or platform already ships, single-implementation interfaces, factories with one product, wrappers that only delegate, files exporting one thing, dead flags and config, hand-rolled stdlib, helpers duplicating one already in the repo. Before a delete finding, search the whole tree for the symbol, including tests, fixtures and string or dynamic references.",
    "One line per finding, numbered and ranked: `<N>. <tag> <what to cut>. <replacement>. [path]`. Tags:",
    TAGS,
    BOUNDARIES,
    "End with `net: -<N> lines, -<M> deps possible.` Nothing to cut: `Lean already. Ship.`",
  ].join("\n");
}
