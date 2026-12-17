// A pane's page keeps one size, whatever the panel showing it measures: the panel shows it scaled to fit, as DevTools'
// device mode does, so sites keep their desktop layout and the bot's screenshots keep their width.

export const PANE_PAGE = Object.freeze({ width: 1280, height: 800 });
export const PANE_BACKGROUND = "#121212";

/** The page's place in `bounds`: as large as fits whole, centred, and the scale it is drawn at. */
export function fitPage(bounds, page = PANE_PAGE) {
  const scale = Math.min(bounds.width / page.width, bounds.height / page.height);
  if (!(scale > 0)) return { bounds: { x: bounds.x, y: bounds.y, width: page.width, height: page.height }, scale: 1 };
  const width = Math.max(1, Math.round(page.width * scale));
  const height = Math.max(1, Math.round(page.height * scale));
  return {
    bounds: { x: bounds.x + Math.floor((bounds.width - width) / 2), y: bounds.y + Math.floor((bounds.height - height) / 2), width, height },
    scale,
  };
}

/** The page's size at `scale`, as Emulation.setDeviceMetricsOverride takes it; a scale factor of 0 keeps the screen's own. */
export const pageMetrics = (scale, page = PANE_PAGE) => ({ width: page.width, height: page.height, deviceScaleFactor: 0, mobile: false, scale });

/** The page size is this module's: the server's own size or zoom for a pane is answered and not applied. */
export const SIZES_PAGE = new Set(["Emulation.setDeviceMetricsOverride", "Emulation.clearDeviceMetricsOverride"]);

const POINTED = new Set(["Input.dispatchMouseEvent", "Input.dispatchDragEvent", "Input.emulateTouchFromMouseEvent", "Input.synthesizeTapGesture", "Input.synthesizeScrollGesture", "Input.synthesizePinchGesture"]);

/**
 * Electron 43 (Chromium 150) reads the point of a CDP input command on the view, not the page: under an emulation drawn
 * at 0.5, Input.dispatchMouseEvent at (640, 400) reached the page at (1280, 800). So a CSS point is sent scaled. Wheel
 * deltas are not: the page scrolled by the delta sent.
 */
export function scaledInput(method, params, scale) {
  if (scale === 1 || !params || typeof params !== "object") return params;
  const point = (value) => (typeof value === "number" ? value * scale : value);
  if (POINTED.has(method)) return { ...params, x: point(params.x), y: point(params.y) };
  if (method === "Input.dispatchTouchEvent" && Array.isArray(params.touchPoints)) {
    return { ...params, touchPoints: params.touchPoints.map((touch) => ({ ...touch, x: point(touch.x), y: point(touch.y) })) };
  }
  return params;
}
