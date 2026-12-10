// @vitest-environment happy-dom
import { expect, it } from "vitest";

it("reads a key written on localStorage back through window.localStorage", () => {
  localStorage.setItem("omini", "kept");
  expect(window.localStorage.getItem("omini")).toBe("kept");
  localStorage.removeItem("omini");
  expect(window.localStorage.getItem("omini")).toBeNull();
});
