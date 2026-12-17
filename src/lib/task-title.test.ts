import { afterEach, expect, it } from "vitest";
import { setLocale } from "@/lib/i18n";
import { localizedTaskTitle } from "./task-title";

afterEach(() => setLocale("en"));

it("shows a saved hand-off title without its \"@Sender · \" or a leading #", () => {
  setLocale("en");
  expect(localizedTaskTitle("@Moderninho · SMS 2649148 relatório")).toBe("SMS 2649148 relatório");
  expect(localizedTaskTitle("# SMS 2649148")).toBe("SMS 2649148");
  expect(localizedTaskTitle("Fix #12")).toBe("Fix #12");
});

it("shows a title left empty, or a placeholder \"work\", as untitled", () => {
  setLocale("en");
  const untitled = localizedTaskTitle("New thread");
  expect(localizedTaskTitle("@Moderninho · work")).toBe(untitled);
  expect(localizedTaskTitle("#")).toBe(untitled);
});
