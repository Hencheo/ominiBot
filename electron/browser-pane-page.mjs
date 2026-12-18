// A pane's page keeps one width, a 14-inch notebook's, whatever the panel showing it measures: the panel shows it scaled,
// as DevTools' device mode does, so sites keep their desktop layout and the bot's screenshots keep their width. Its height
// follows the panel's shape within limits, so a large panel is filled edge to edge.

export const PANE_PAGE = Object.freeze({ width: 1366, height: 768 });
export const PANE_BACKGROUND = "#121212";

const PAGE_HEIGHTS = Object.freeze({ min: 540, max: 860 });

/** The page shown in `bounds`: as tall as the panel's shape asks, within PAGE_HEIGHTS. */
export function pageIn(bounds) {
  if (!(bounds.width > 0 && bounds.height > 0)) return PANE_PAGE;
  return { width: PANE_PAGE.width, height: Math.min(PAGE_HEIGHTS.max, Math.max(PAGE_HEIGHTS.min, Math.round((PANE_PAGE.width * bounds.height) / bounds.width))) };
}

/** The page's place in `bounds`: as large as fits whole, centred, and the scale it is drawn at. */
export function fitPage(bounds, page = pageIn(bounds)) {
  const scale = Math.min(bounds.width / page.width, bounds.height / page.height);
  if (!(scale > 0)) return { bounds: { x: bounds.x, y: bounds.y, width: page.width, height: page.height }, scale: 1, page };
  const width = Math.max(1, Math.round(page.width * scale));
  const height = Math.max(1, Math.round(page.height * scale));
  return {
    bounds: { x: bounds.x + Math.floor((bounds.width - width) / 2), y: bounds.y + Math.floor((bounds.height - height) / 2), width, height },
    scale,
    page,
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
