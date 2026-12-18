// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ptBr from "@/locales/pt-br.json";
import en from "@/locales/en.json";
import type { Bot } from "@/state/store";
import type { RuleRequestWire } from "../../../shared/rule-requests";

const fixture = vi.hoisted(() => ({ bots: [] as unknown[], opened: [] as unknown[], uploads: [] as string[] }));
vi.mock("@/state/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/state/store")>(),
  useStore: () => ({ state: { bots: fixture.bots, groups: [] }, dispatch: () => {} }),
  openThread: (_dispatch: unknown, target: unknown) => void fixture.opened.push(target),
}));
vi.mock("@/lib/composer-attachments", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/composer-attachments")>(),
  fileAttachmentFromFile: async (file: File) => {
    if (file.name.startsWith("ruim")) throw new Error("x");
    fixture.uploads.push(file.name);
    return { kind: "file", id: file.name, path: `/a/${file.name}`, name: file.name, size: 1 };
  },
}));
vi.mock("../Avatar", () => ({ BotAvatar: () => createElement("i", { "data-avatar": "" }) }));

const { BotEditorContext } = await import("../bot-settings/BotEditorContext");
const { TeachRulesPage } = await import("./TeachRulesPage");
const { RulesPage } = await import("./RulesPage");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const bot = (id: string, name: string, extra = {}) => ({ id, name, threadId: `t-${id}`, color: "blue", messages: [], ...extra }) as unknown as Bot;
const chief = bot("chief", "Chefe", { chiefOfStaff: true });
const wire = (over: Partial<RuleRequestWire>): RuleRequestWire => ({ id: "p1", state: "done", threadId: "t1", createdAt: 1, text: "Nunca apague", files: [], locks: [], reminders: [], ignored: [], bots: [], ...over });

let host: HTMLDivElement, root: Root, listed: RuleRequestWire[], calls: Array<{ path: string; method: string; body: any }>, fails: boolean, rules: object;
const request = (async (path: string, init?: { method?: string; body?: string }) => {
  const method = init?.method ?? "GET";
  if (method !== "GET") calls.push({ path, method, body: JSON.parse(init!.body!) });
  if (path.endsWith("/rules")) return { rules: method === "PUT" ? JSON.parse(init!.body!) : rules, presets: [], enforced: false };
  if (method === "GET") return { requests: listed };
  if (fails) throw new Error("x");
  return { request: wire({ id: path.split("/")[5] ?? "novo", state: path.endsWith("undo") ? "undone" : path.endsWith("targets") ? "done" : "reading", createdAt: 9 }) };
}) as never;

beforeEach(() => {
  fixture.bots = [chief, bot("ana", "Ana"), bot("velho", "Velho", { hidden: true })];
  fixture.opened = []; fixture.uploads = [];
  listed = []; calls = []; fails = false;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const render = (page: typeof TeachRulesPage = TeachRulesPage, of = chief) => act(async () => root.render(createElement(BotEditorContext.Provider, { value: { request } }, createElement(page, { bot: of }))));
const button = (text: string) => [...host.querySelectorAll("button")].find((one) => one.textContent?.includes(text) || one.getAttribute("aria-label") === text) as HTMLButtonElement;
const click = (one: Element) => act(async () => (one as HTMLElement).click());
const type = (text: string) => act(async () => {
  const area = host.querySelector("textarea")!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, text);
  area.dispatchEvent(new Event("input", { bubbles: true }));
});
const tip = () => document.querySelector('[role="tooltip"]');

describe("ensinar uma regra", () => {
  it("explica o que é sem precisar de nada, e começa vazia", async () => {
    await render();
    expect(host.textContent).toContain(en["teachRules.intro"]);
    expect(host.textContent).toContain(en["teachRules.lock"]);
    expect(host.textContent).toContain(en["teachRules.reminder"]);
    expect(host.textContent).toContain(en["teachRules.empty"]);
    expect(button(en["teachRules.send"]).disabled).toBe(true);
  });

  it("o ? abre no clique ou toque, e fecha no Esc e no clique fora", async () => {
    await render();
    const help = button(en["teachRules.helpLabel"]);
    await click(help);
    expect(tip()?.textContent).toContain(en["teachRules.help.1"]);
    expect(help.getAttribute("aria-describedby")).toBe(tip()!.id);
    await act(async () => void help.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(tip()).toBeNull();
    await click(help);
    await act(async () => void document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })));
    expect(tip()).toBeNull();
  });

  it("mostra rosto e nome dos bots, sem os arquivados, e manda a escolha", async () => {
    await render();
    expect(host.querySelectorAll("[data-avatar]")).toHaveLength(2);
    expect(button(en["teachRules.who.ask"]).getAttribute("aria-pressed")).toBe("true");
    await type("Nunca apague");
    await click(button("Ana"));
    await click(button("Chefe"));
    await click(button("Chefe"));
    await click(button(en["teachRules.send"]));
    expect(calls).toEqual([{ path: "/api/bots/chief/rule-requests", method: "POST", body: { text: "Nunca apague", targets: ["ana"], title: "Rule: Nunca apague", files: [] } }]);
    expect(host.querySelector("textarea")!.value).toBe("");
    expect(host.textContent).toContain(en["teachRules.state.reading"]);
  });

  it("documento arrastado entra aqui e não chega à conversa", async () => {
    await render();
    const heard = vi.fn();
    window.addEventListener("drop", heard);
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.assign(drop, { dataTransfer: { types: ["Files"], files: [new File(["x"], "regras.pdf"), new File(["x"], "ruim.pdf")] } });
    await act(async () => void host.querySelector("[data-own-file-drop]")!.dispatchEvent(drop));
    window.removeEventListener("drop", heard);
    expect(heard).not.toHaveBeenCalled();
    expect(drop.defaultPrevented).toBe(true);
    expect(fixture.uploads).toEqual(["regras.pdf"]);
    expect(host.querySelector('[role="alert"]')!.textContent).toContain("ruim.pdf");
    await click(button(en["teachRules.send"]));
    expect(calls[0]!.body.files).toEqual([{ path: "/a/regras.pdf", name: "regras.pdf", kind: "file" }]);
  });

  it("se não deu para enviar, diz e guarda o que foi escrito", async () => {
    fails = true;
    await render();
    await type("abc");
    await click(button(en["teachRules.send"]));
    expect(host.querySelector('[role="alert"]')!.textContent).toContain(en["teachRules.error.send"]);
    expect(host.querySelector("textarea")!.value).toBe("abc");
  });
});

describe("pedidos", () => {
  it("falta escolher: pergunta ali mesmo e entrega só depois da escolha", async () => {
    listed = [wire({ state: "choose", locks: [{ title: "Não apagar" }] })];
    await render();
    expect(host.textContent).toContain(en["teachRules.choose"]);
    const row = host.querySelector('[data-panel-row="rule-request:choose"]')!;
    const deliver = row.querySelector<HTMLButtonElement>('[data-panel-action="rule-targets"]')!;
    expect(deliver.disabled).toBe(true);
    await click([...row.querySelectorAll("button")].find((one) => one.textContent === "Ana")!);
    await click(deliver);
    expect(calls).toEqual([{ path: "/api/bots/chief/rule-requests/p1/targets", method: "POST", body: { targets: ["ana"] } }]);
  });

  it("pronto: conta, diz em quais bots, por que algo ficou de fora, onde a Trava não vale, e desfaz", async () => {
    listed = [wire({
      locks: [{ title: "Não apagar" }, { title: "Cuidado", warns: true }], reminders: ["Seja educado"],
      ignored: [{ text: "Bom dia", why: "É só um cumprimento" }, { text: "Outra", why: { code: "already", bot: "Ana" } }],
      bots: [{ id: "ana", name: "Ana", enforced: true }, { id: "ze", name: "Zé", enforced: false }],
    })];
    await render();
    const text = host.textContent!;
    for (const part of ["Locks: 2", "Reminders: 1", "Left out: 2", "For: Ana, Zé", "Bom dia: É só um cumprimento", "Outra: Ana already has this rule", en["teachRules.result.warns"]]) expect(text).toContain(part);
    expect(host.querySelector('[role="note"]')!.textContent).toContain("don't work on Zé,");
    await click(button(en["teachRules.undo"]));
    expect(calls[0]!.path).toBe("/api/bots/chief/rule-requests/p1/undo");
    expect(host.textContent).toContain(en["teachRules.state.undone"]);
  });

  it("parado: mostra e abre a conversa", async () => {
    listed = [wire({ state: "stopped" })];
    await render();
    expect(host.textContent).toContain(en["teachRules.state.stopped"]);
    await click(button(en["teachRules.openChat"]));
    expect(fixture.opened).toEqual([{ botId: "chief", threadId: "t1" }]);
  });
});

it("a página Regras do bot mostra o que o Chefe instalou, liga, remove e avisa quando a trava não vale", async () => {
  vi.stubGlobal("confirm", () => true);
  rules = {
    version: 1, presets: [],
    custom: [{ id: "r1", title: "Não apagar", enabled: true, words: [], message: "m", when: { on: "path", files: ["a"], tests: [] } }],
    reminders: [{ id: "l1", text: "Seja educado", enabled: true }],
  };
  await render(RulesPage, bot("ana", "Ana"));
  expect(host.querySelector('[role="note"]')!.textContent).toBe(en["botPanel.rules.notEnforced"]);
  expect(host.textContent).toContain(en["botPanel.rules.fromChief"]);
  expect(button("Edit Não apagar")).toBeUndefined();
  await click(host.querySelector('[data-panel-row="reminder:l1"] [role="switch"]')!);
  expect(calls.at(-1)!.body.reminders).toEqual([{ id: "l1", text: "Seja educado", enabled: false }]);
  expect(calls.at(-1)!.body.custom[0].when).toEqual({ on: "path", files: ["a"], tests: [] });
  await click(button("Remove Seja educado"));
  expect(calls.at(-1)!.body.reminders).toEqual([]);
  vi.unstubAllGlobals();
});

it("os textos não usam jargão", () => {
  for (const pack of [en, ptBr] as Array<Record<string, string>>) {
    for (const [key, text] of Object.entries(pack)) if (key.startsWith("teachRules.")) expect(text, key).not.toMatch(/\b(hooks?|mods?|regex|determin\w+|prompt|json|token|script)\b/i);
  }
});
