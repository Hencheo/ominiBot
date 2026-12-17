import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { harnessMcpRequest } from "../harness-mcp-request.ts";
import { claudeBrowserMount } from "../drivers/claude-tool-search.ts";
import { ownMcpOverHttp } from "../drivers/turn-mcp.ts";
import { BROWSER_DISPATCH_ENV, BROWSER_DISPATCH_HEADER, browserDispatchTool, readBrowserDispatch } from "./dispatcher.ts";
import { TOOL_LIST } from "./tools.ts";

let server: Server;
let url = "";
let callResult: unknown = { content: [{ type: "text", text: "clicked" }] };
const received: Array<{ method: string; params: unknown }> = [];
beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      const request = JSON.parse(body) as { method: string; params: unknown };
      received.push(request);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ result: request.method === "tools/list" ? { tools: TOOL_LIST } : callResult }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); });

const connection = (browserDispatch: boolean) => ({ url, token: "capability", kind: "browser" as const, browserDispatch });
const frame = (method: string, params: unknown = {}) => ({ jsonrpc: "2.0", id: 1, method, params });
const text = (answer: unknown) => ((answer as { result: { content: Array<{ text: string }> } }).result.content.map((part) => part.text).join("\n"));

describe("the browser dispatcher", () => {
  it("lists every browser tool as an action of one tool, in a fraction of their bytes", () => {
    const tool = browserDispatchTool(TOOL_LIST);
    const actions = (tool.inputSchema.properties as { action: { enum: string[] } }).action.enum;
    expect(actions).toEqual([...TOOL_LIST.map((entry) => entry.name.replace(/^agent_browser_/u, "")), "help"]);
    for (const action of actions.slice(0, -1)) expect(tool.description).toContain(`\n${action}(`);
    expect(tool.description).toContain("fill(ref?, selector?, text, submit?, tab?)");
    expect(JSON.stringify(tool).length).toBeLessThan(JSON.stringify(TOOL_LIST).length / 5);
  });

  it("reads an action as the browser tool of that name, and refuses a call it cannot read", () => {
    expect(readBrowserDispatch({ action: "click", args: { ref: "e3" } })).toEqual({ call: { name: "agent_browser_click", arguments: { ref: "e3" } } });
    expect(readBrowserDispatch({ action: "agent_browser_open" })).toEqual({ call: { name: "agent_browser_open", arguments: {} } });
    expect(readBrowserDispatch({ action: "restart_browser" })).toEqual({ call: { name: "restart_browser", arguments: {} } });
    expect(readBrowserDispatch({ action: "help", args: { action: "click" } })).toEqual({ help: ["click"] });
    expect(readBrowserDispatch({ action: "../etc" })).toMatchObject({ error: expect.stringContaining("no browser action") });
    expect(readBrowserDispatch({ action: "click", args: [1] })).toMatchObject({ error: expect.stringContaining("JSON object") });
    expect(readBrowserDispatch({})).toMatchObject({ error: expect.stringContaining("needs") });
    expect(readBrowserDispatch({ action: "frobnicate" }, ["agent_browser_click"])).toMatchObject({ error: expect.stringContaining("Actions: click") });
  });

  it("lists agent_browser alone and sends the server only the original tool's name and arguments", async () => {
    const listed = await harnessMcpRequest(frame("tools/list"), connection(true)) as { result: { tools: Array<{ name: string }> } };
    expect(listed.result.tools.map((tool) => tool.name)).toEqual(["agent_browser"]);
    callResult = { content: [{ type: "text", text: "clicked" }] };
    received.length = 0;
    const answer = await harnessMcpRequest(frame("tools/call", { name: "agent_browser", arguments: { action: "click", args: { ref: "e3" } } }), connection(true));
    expect(text(answer)).toBe("clicked");
    expect(received).toEqual([{ method: "tools/call", params: { name: "agent_browser_click", arguments: { ref: "e3" } } }]);
  });

  it("answers help and a call whose arguments do not fit with the action's schema", async () => {
    const help = text(await harnessMcpRequest(frame("tools/call", { name: "agent_browser", arguments: { action: "help", args: { action: "fill" } } }), connection(true)));
    expect(JSON.parse(help)).toEqual([expect.objectContaining({ action: "fill", inputSchema: expect.objectContaining({ required: ["text"] }) })]);
    callResult = { isError: true, content: [{ type: "text", text: "agent_browser_fill got arguments it cannot use (text: Required)." }] };
    const refused = await harnessMcpRequest(frame("tools/call", { name: "agent_browser", arguments: { action: "fill", args: { ref: "e1" } } }), connection(true));
    expect(text(refused)).toMatch(/Schema of fill: \{.*"text"/su);
    received.length = 0;
    const bad = await harnessMcpRequest(frame("tools/call", { name: "agent_browser", arguments: { action: "Click!" } }), connection(true));
    expect((bad as { result: { isError: boolean } }).result.isError).toBe(true);
    expect(received).toEqual([]);
  });

  it("leaves the list and every call alone without the switch, and a direct tool call alone with it", async () => {
    const listed = await harnessMcpRequest(frame("tools/list"), connection(false)) as { result: { tools: unknown[] } };
    expect(listed.result.tools).toHaveLength(TOOL_LIST.length);
    callResult = { content: [{ type: "text", text: "ok" }] };
    received.length = 0;
    await harnessMcpRequest(frame("tools/call", { name: "agent_browser_snapshot", arguments: {} }), connection(true));
    expect(received).toEqual([{ method: "tools/call", params: { name: "agent_browser_snapshot", arguments: {} } }]);
  });

  it("is mounted on a Claude turn only when asked, and carried to the URL form", () => {
    const spec = { command: "node", args: ["harness-mcp-proxy.ts", "browser"], env: { OMINI_HARNESS_URL: "http://127.0.0.1:4000", OMINI_MCP_TOKEN_BROWSER: "t" } };
    expect(claudeBrowserMount(spec, { preload: true, dispatch: true })).toEqual({ ...spec, env: { ...spec.env, [BROWSER_DISPATCH_ENV]: "1" }, alwaysLoad: true });
    expect(claudeBrowserMount(spec, { preload: false, dispatch: false })).toEqual(spec);
    const mounted = claudeBrowserMount(spec, { preload: false, dispatch: true });
    expect(ownMcpOverHttp({ name: "browser", ...mounted, env: mounted.env! })?.headers).toMatchObject({ [BROWSER_DISPATCH_HEADER]: "1" });
    expect(ownMcpOverHttp({ name: "browser", ...spec })?.headers).not.toHaveProperty(BROWSER_DISPATCH_HEADER);
  });
});

describe("a Claude row for an agent_browser call", () => {
  it("reads as the browser tool it ran", async () => {
    const { dispatchedBrowserTitle } = await import("./dispatcher.ts");
    expect(dispatchedBrowserTitle("mcp__browser__agent_browser", { action: "click", args: { ref: "e1" } })).toBe("mcp__browser__agent_browser_click");
    expect(dispatchedBrowserTitle("mcp__browser__agent_browser", '{\n  "action": "fill",\n  "args": {"text": "cut')).toBe("mcp__browser__agent_browser_fill");
    expect(dispatchedBrowserTitle("mcp__browser__agent_browser", { action: "help" })).toBe("mcp__browser__agent_browser");
    expect(dispatchedBrowserTitle("mcp__browser__agent_browser_click", {})).toBeUndefined();
  });
});
