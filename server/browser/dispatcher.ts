// The browser's tools behind one tool, agent_browser { action, args }, for an engine that pays for every listed schema.
// Security invariant: the dispatcher only rewrites a call into the browser tool it names before the call leaves the
// engine's proxy, so the server's gates (seats, control, holds, uploads, rooms) judge the original name and arguments.
// Mount it only where nothing in the engine judges a browser tool by its own name (no tool selection, the whole
// browser server pre-allowed).

import { toolSignatureLine } from "../tool-signature.ts";

/** The proxy's switch: "1" lists the browser as agent_browser alone. */
export const BROWSER_DISPATCH_ENV = "OMINI_BROWSER_DISPATCH";
/** The same switch on the own-MCP HTTP endpoint. */
export const BROWSER_DISPATCH_HEADER = "x-omini-browser-dispatch";
export const BROWSER_DISPATCH_TOOL = "agent_browser";
export const BROWSER_HELP_ACTION = "help";

const PREFIX = "agent_browser_";
const SUMMARY_CHARS = 72;

export type ListedBrowserTool = { name: string; description?: string; inputSchema?: unknown };

export function browserAction(toolName: string): string {
  return toolName.startsWith(PREFIX) ? toolName.slice(PREFIX.length) : toolName;
}

/** The one tool listed in place of `tools`. */
export function browserDispatchTool(tools: readonly ListedBrowserTool[]): { name: string; description: string; inputSchema: Record<string, unknown> } {
  const actions = tools.map((tool) => browserAction(tool.name));
  const lines = tools.map((tool) => toolSignatureLine(browserAction(tool.name), tool, SUMMARY_CHARS));
  return {
    name: BROWSER_DISPATCH_TOOL,
    description: [
      `Your own web browser. Call it with an action and its args, e.g. {"action":"open","args":{"url":"example.com"}}; an agent_browser_X tool named anywhere is action X.`,
      "Refs such as e12 come from open or snapshot; tab is t1, t2…; ? marks an optional arg. Actions:",
      ...lines,
      `For an action's full description and argument schema: {"action":"${BROWSER_HELP_ACTION}","args":{"action":"click"}}. A call whose args do not fit answers with that schema too. Every action keeps its own permissions, limits and refusals.`,
    ].join("\n"),
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        action: { type: "string", enum: [...actions, BROWSER_HELP_ACTION] },
        args: { type: "object", additionalProperties: true, description: "The action's arguments. Leave out for none." },
      },
      required: ["action"],
    },
  };
}

/** A tools/list result with its tools replaced by the dispatcher; anything else as it came. */
export function browserDispatchList(result: unknown): unknown {
  const tools = (result as { tools?: unknown } | null)?.tools;
  if (!Array.isArray(tools)) return result;
  const listed = tools.filter((tool): tool is ListedBrowserTool => typeof (tool as { name?: unknown } | null)?.name === "string");
  return { ...(result as object), tools: [browserDispatchTool(listed)] };
}

const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

/** What one agent_browser call comes to: the browser tool to call, help for an action, or a refusal. */
export type BrowserDispatch =
  | { call: { name: string; arguments: Record<string, unknown> } }
  | { help: string[] }
  | { error: string };

const RESTART_NAMES: ReadonlySet<string> = new Set(["restart", "restart_browser", `${PREFIX}restart`]);

/** The browser tool an action names, e.g. click is agent_browser_click; the server refuses a name it does not have. */
export function toolForAction(action: string, names?: readonly string[]): string | undefined {
  if (names) return names.find((name) => name === action || name === `${PREFIX}${action}`);
  if (!/^[a-z][a-z0-9_]{0,63}$/u.test(action)) return undefined;
  if (RESTART_NAMES.has(action)) return "restart_browser";
  return action.startsWith(PREFIX) ? action : `${PREFIX}${action}`;
}

/** Reads an agent_browser call; with `names`, an action outside them is refused here. */
export function readBrowserDispatch(rawArgs: unknown, names?: readonly string[]): BrowserDispatch {
  const args = record(rawArgs) ? rawArgs : {};
  const action = typeof args.action === "string" ? args.action.trim() : "";
  const inner = args.args ?? args.arguments;
  const known = names ? `Actions: ${names.map(browserAction).join(", ")}, ${BROWSER_HELP_ACTION}.` : `See ${BROWSER_DISPATCH_TOOL}'s description for the actions.`;
  if (!action) return { error: `${BROWSER_DISPATCH_TOOL} needs {"action": "...", "args": {...}}. ${known}` };
  if (inner !== undefined && inner !== null && !record(inner)) return { error: `args must be a JSON object, not ${Array.isArray(inner) ? "an array" : typeof inner}.` };
  if (action === BROWSER_HELP_ACTION) {
    const asked = record(inner) ? [inner.action, ...(Array.isArray(inner.actions) ? inner.actions : [])].filter((value): value is string => typeof value === "string") : [];
    return { help: asked };
  }
  const name = toolForAction(action, names);
  if (!name) return { error: `There is no browser action ${action}. ${known}` };
  return { call: { name, arguments: record(inner) ? inner : {} } };
}

/** The full description and schema of each asked action, as tool result text. */
export function browserHelpText(asked: readonly string[], tools: readonly ListedBrowserTool[]): string {
  if (!asked.length) return `Name the action: {"action":"${BROWSER_HELP_ACTION}","args":{"action":"click"}}. Actions: ${tools.map((tool) => browserAction(tool.name)).join(", ")}.`;
  const found = asked.flatMap((action) => {
    const name = toolForAction(action, tools.map((tool) => tool.name));
    const tool = tools.find((entry) => entry.name === name);
    return tool ? [{ action: browserAction(tool.name), description: tool.description, inputSchema: tool.inputSchema }] : [];
  });
  return found.length ? JSON.stringify(found) : `No such action. Actions: ${tools.map((tool) => browserAction(tool.name)).join(", ")}.`;
}

/** A refused call's result with the action's schema added, so the next call can fit it. */
export function withActionSchema(result: unknown, tool: ListedBrowserTool | undefined): unknown {
  if (!tool || !record(result) || result.isError !== true || !Array.isArray(result.content)) return result;
  const text = result.content.map((part) => (record(part) && typeof part.text === "string" ? part.text : "")).join(" ");
  if (!/argument|needs|pass /iu.test(text)) return result;
  return { ...result, content: [...result.content, { type: "text", text: `Schema of ${browserAction(tool.name)}: ${JSON.stringify(tool.inputSchema)}` }] };
}

const CLAUDE_TITLE = `mcp__browser__${BROWSER_DISPATCH_TOOL}`;

/** A Claude row's title for an agent_browser call, as the browser tool it ran (mcp__browser__agent_browser_click);
 * undefined for any other title. `input` may be a driver's JSON preview. */
export function dispatchedBrowserTitle(title: string, input: unknown): string | undefined {
  if (title !== CLAUDE_TITLE) return undefined;
  let args = input;
  if (typeof input === "string") {
    try { args = JSON.parse(input); } catch { args = { action: /"action":\s*"([a-z_]{1,64})"/u.exec(input)?.[1] }; }
  }
  const action = record(args) && typeof args.action === "string" ? args.action : "";
  const name = action === BROWSER_HELP_ACTION ? undefined : toolForAction(action);
  return name ? `mcp__browser__${name}` : title;
}
