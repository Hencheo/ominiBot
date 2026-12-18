import { describe, expect, it } from "vitest";

import { parseSelector } from "./selectors.ts";

describe("a bot's selectors", () => {
  it("reads Playwright's text and visible filters at the end of a CSS selector", () => {
    expect(parseSelector("li.active-result:has-text('Exame')")).toEqual({ engine: "css", css: "li.active-result", texts: ["Exame"] });
    expect(parseSelector("li.active-result >> text=EXAME")).toEqual({ engine: "css", css: "li.active-result", texts: ["EXAME"] });
    expect(parseSelector('tr.linha:has-text("O \\"x\\""):visible')).toEqual({ engine: "css", css: "tr.linha", texts: ['O "x"'], visible: true });
    expect(parseSelector(':has-text("Salvar")')).toEqual({ engine: "css", css: "*", texts: ["Salvar"] });
  });

  it("leaves plain CSS, role and text selectors as they were", () => {
    expect(parseSelector("#a > li:nth-child(2)")).toEqual({ engine: "css", css: "#a > li:nth-child(2)" });
    expect(parseSelector("css=a[title=':visible x']")).toEqual({ engine: "css", css: "a[title=':visible x']" });
    expect(parseSelector('role=button[name="Save"]')).toEqual({ engine: "role", role: "button", name: "Save", partial: false });
    expect(parseSelector("text=Save")).toEqual({ engine: "text", text: "Save", exact: false });
  });
});
