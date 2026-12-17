import assert from "node:assert/strict";
import test from "node:test";

import { fitPage, pageMetrics, scaledInput } from "./browser-pane-page.mjs";

test("fits the 1280x800 page whole into a panel of any shape, centred", () => {
  assert.deepEqual(fitPage({ x: 10, y: 20, width: 1280, height: 800 }), { bounds: { x: 10, y: 20, width: 1280, height: 800 }, scale: 1 });
  assert.deepEqual(fitPage({ x: 0, y: 0, width: 640, height: 900 }), { bounds: { x: 0, y: 250, width: 640, height: 400 }, scale: 0.5 });
  assert.deepEqual(fitPage({ x: 0, y: 0, width: 2000, height: 400 }), { bounds: { x: 680, y: 0, width: 640, height: 400 }, scale: 0.5 });
  assert.deepEqual(fitPage({ x: 0, y: 0, width: 2560, height: 1600 }).scale, 2);
  assert.deepEqual(fitPage({ x: 5, y: 5, width: 0, height: 0 }), { bounds: { x: 5, y: 5, width: 1280, height: 800 }, scale: 1 });
});

test("lays the page out at 1280x800 at the screen's own scale factor", () => {
  assert.deepEqual(pageMetrics(0.75), { width: 1280, height: 800, deviceScaleFactor: 0, mobile: false, scale: 0.75 });
});

test("scales the points of a bot's input by the page's drawn scale, never a wheel's deltas or a key", () => {
  assert.deepEqual(scaledInput("Input.dispatchMouseEvent", { type: "mouseMoved", x: 100, y: 50 }, 0.5), { type: "mouseMoved", x: 50, y: 25 });
  assert.deepEqual(scaledInput("Input.dispatchMouseEvent", { type: "mouseWheel", x: 10, y: 10, deltaY: 200 }, 0.5), { type: "mouseWheel", x: 5, y: 5, deltaY: 200 });
  assert.deepEqual(scaledInput("Input.synthesizeTapGesture", { x: 8, y: 4 }, 0.25), { x: 2, y: 1 });
  assert.deepEqual(scaledInput("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }, 0.5), { type: "touchEnd", touchPoints: [] });
  const key = { type: "keyDown", key: "a" };
  assert.equal(scaledInput("Input.dispatchKeyEvent", key, 0.5), key);
  const same = { type: "mouseMoved", x: 1, y: 1 };
  assert.equal(scaledInput("Input.dispatchMouseEvent", same, 1), same);
});
