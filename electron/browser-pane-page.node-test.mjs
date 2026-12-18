import assert from "node:assert/strict";
import test from "node:test";

import { fitPage, pageIn, pageMetrics, scaledInput } from "./browser-pane-page.mjs";

test("fills a window-sized panel edge to edge with a notebook-wide page", () => {
  for (const [width, height] of [[1366, 768], [1536, 678], [1920, 900], [2560, 1300]]) {
    const { bounds, scale, page } = fitPage({ x: 10, y: 20, width, height });
    assert.equal(page.width, 1366);
    assert.ok(width - bounds.width <= 2 && height - bounds.height <= 2, `${width}x${height} left ${width - bounds.width}x${height - bounds.height}`);
    assert.ok(Math.abs(scale - width / 1366) < 0.002);
  }
});

test("shows the page whole and centred in a panel of another shape", () => {
  assert.deepEqual(pageIn({ width: 683, height: 2000 }), { width: 1366, height: 860 });
  assert.deepEqual(fitPage({ x: 0, y: 0, width: 683, height: 1000 }), { bounds: { x: 0, y: 285, width: 683, height: 430 }, scale: 0.5, page: { width: 1366, height: 860 } });
  assert.deepEqual(fitPage({ x: 0, y: 0, width: 2000, height: 270 }), { bounds: { x: 658, y: 0, width: 683, height: 270 }, scale: 0.5, page: { width: 1366, height: 540 } });
  assert.deepEqual(fitPage({ x: 5, y: 5, width: 0, height: 0 }), { bounds: { x: 5, y: 5, width: 1366, height: 768 }, scale: 1, page: { width: 1366, height: 768 } });
});

test("lays the page out at 1366x768 at the screen's own scale factor", () => {
  assert.deepEqual(pageMetrics(0.75), { width: 1366, height: 768, deviceScaleFactor: 0, mobile: false, scale: 0.75 });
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
