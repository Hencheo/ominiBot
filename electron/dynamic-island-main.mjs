// OminiBot: a ilha dinâmica. Uma janela transparente, sem moldura e sempre no topo em cada tela elegível, centralizada no
// alto da área de trabalho. Deixa o clique passar até o ponteiro ou o foco entrar na ilha; a janela principal calcula o que
// mostrar (presentation) e executa o que a ilha pede (action).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

export const ISLAND_WIDTH = 614;
export const ISLAND_HEIGHT = 380;
const COMPACT_BASE = 32;
const COMPACT_PAD = 18;
const COMPACT_MIN = 50;
const COLLAPSE_AFTER_MS = 700;
const TOPMOST_EVERY_MS = 2000;
const GATE_MIN_MS = 50;
const GATE_MAX_MS = 250;
const GATE_PX_PER_MS = 4;
const GATE_OUTSIDE_READS = 2;
const ACTION_TIMEOUT_MS = 20_000;
export const ISLAND_SIZE_LIMITS = { width: { min: 20, max: 130, step: 5 }, height: { min: 75, max: 125, step: 5 } };
const PREFERENCE_FILE = "ominibot-dynamic-island-preference.json";
const PREFERENCE_VERSION = 1;

export function defaultIslandPreference(packaged) {
  return { version: PREFERENCE_VERSION, enabled: packaged, idleVisible: true, additionalDisplaysEnabled: true, widthPercent: 100, heightPercent: 100 };
}

function sizeOrDefault(value, limits, fallback) {
  return Number.isFinite(value) && value >= limits.min && value <= limits.max && (value - limits.min) % limits.step === 0 ? value : fallback;
}

export function normalizeIslandPreference(raw, packaged) {
  const base = defaultIslandPreference(packaged);
  if (!raw || typeof raw !== "object") return base;
  return {
    version: PREFERENCE_VERSION,
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : base.enabled,
    idleVisible: typeof raw.idleVisible === "boolean" ? raw.idleVisible : base.idleVisible,
    additionalDisplaysEnabled: typeof raw.additionalDisplaysEnabled === "boolean" ? raw.additionalDisplaysEnabled : base.additionalDisplaysEnabled,
    widthPercent: sizeOrDefault(raw.widthPercent, ISLAND_SIZE_LIMITS.width, base.widthPercent),
    heightPercent: sizeOrDefault(raw.heightPercent, ISLAND_SIZE_LIMITS.height, base.heightPercent),
  };
}

export function compactIslandHeight(preference) {
  return Math.max(COMPACT_MIN, Math.round((COMPACT_BASE * preference.heightPercent) / 100) + COMPACT_PAD);
}

/** Telas onde a ilha aparece: todas, ou só as internas, ou a primária quando não há interna. */
export function islandDisplays(displays, primary, preference) {
  if (preference.additionalDisplaysEnabled) return displays;
  const internal = displays.filter((display) => display.internal === true);
  return internal.length ? internal : [primary];
}

export function islandBounds(display, platform, height) {
  const area = platform === "darwin" ? display.bounds : display.workArea;
  return { x: Math.round(area.x + (area.width - ISLAND_WIDTH) / 2), y: area.y, width: ISLAND_WIDTH, height };
}

export function createDynamicIsland({ app, BrowserWindow, screen, ipcMain, Menu, powerMonitor, preload, origin, mainWindow, showMainWindow, log = () => {}, platform = process.platform }) {
  const file = path.join(app.getPath("userData"), PREFERENCE_FILE);
  /** displayId → { win, interactive, collapseTimer, gate, keeper } */
  const islands = new Map();
  let preference = readPreference();
  let presentation = { mode: "idle" };
  let presentationJson = JSON.stringify(presentation);
  let nextActionId = 1;
  const pendingActions = new Map();

  function readPreference() {
    try { return normalizeIslandPreference(JSON.parse(readFileSync(file, "utf8")), app.isPackaged); } catch { return defaultIslandPreference(app.isPackaged); }
  }
  function writePreference(next) {
    preference = normalizeIslandPreference(next, app.isPackaged);
    try { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, `${JSON.stringify(preference, null, 2)}\n`); } catch (error) { log(`dynamic island: could not save the preference: ${error?.message ?? error}`); }
    return preference;
  }

  const main = () => { const win = mainWindow(); return win && !win.isDestroyed() ? win : null; };
  const islandFor = (sender) => [...islands.values()].find((entry) => !entry.win.isDestroyed() && entry.win.webContents === sender) ?? null;
  const fromMain = (event) => event.sender === main()?.webContents;
  const broadcast = (channel, payload) => { for (const entry of islands.values()) if (!entry.win.isDestroyed()) entry.win.webContents.send(channel, payload); };

  function setCompact(entry) {
    if (entry.win.isDestroyed()) return;
    const bounds = entry.win.getBounds();
    entry.win.setBounds({ ...bounds, height: compactIslandHeight(preference) });
  }

  function setInteractive(entry, interactive, keyboard) {
    clearTimeout(entry.collapseTimer);
    entry.interactive = interactive;
    if (interactive) {
      const bounds = entry.win.getBounds();
      if (bounds.height !== ISLAND_HEIGHT) entry.win.setBounds({ ...bounds, height: ISLAND_HEIGHT });
      entry.win.setIgnoreMouseEvents(false);
      if (keyboard) { entry.win.setFocusable(true); entry.win.focus(); }
      return;
    }
    entry.win.setIgnoreMouseEvents(true, { forward: true });
    entry.win.setFocusable(false);
    // A altura volta à compacta depois da animação de fechar.
    entry.collapseTimer = setTimeout(() => setCompact(entry), COLLAPSE_AFTER_MS);
  }

  /** Windows: encaminha o mouse só com o cursor sobre a janela (lê a posição do cursor, mais rápido quando perto). */
  function startGate(entry) {
    if (platform !== "win32") return;
    let outside = 0, forwarding = true;
    const tick = () => {
      if (entry.win.isDestroyed()) return;
      const cursor = screen.getCursorScreenPoint(), bounds = entry.win.getBounds();
      const dx = Math.max(bounds.x - cursor.x, 0, cursor.x - (bounds.x + bounds.width));
      const dy = Math.max(bounds.y - cursor.y, 0, cursor.y - (bounds.y + bounds.height));
      const distance = Math.hypot(dx, dy);
      if (!entry.interactive) {
        if (distance === 0) { outside = 0; if (!forwarding) { entry.win.setIgnoreMouseEvents(true, { forward: true }); forwarding = true; } }
        else if (++outside >= GATE_OUTSIDE_READS && forwarding) { entry.win.setIgnoreMouseEvents(true); forwarding = false; }
      } else forwarding = true;
      entry.gate = setTimeout(tick, Math.min(GATE_MAX_MS, Math.max(GATE_MIN_MS, distance / GATE_PX_PER_MS)));
    };
    tick();
  }

  /** Windows: reafirma o "sempre no topo" de tempos em tempos, porque outra janela de topo pode passar à frente. */
  function startKeeper(entry) {
    if (platform !== "win32") return;
    entry.keeper = setInterval(() => {
      if (entry.win.isDestroyed() || !entry.win.isVisible()) return;
      entry.win.setAlwaysOnTop(true, "screen-saver");
      entry.win.moveTop();
    }, TOPMOST_EVERY_MS);
  }

  function hideIsland() {
    writePreference({ ...preference, enabled: false });
    reconcile();
    main()?.webContents.send("island:preference", preference);
  }

  function createIsland(display) {
    const bounds = islandBounds(display, platform, compactIslandHeight(preference));
    const type = platform === "darwin" ? "panel" : platform === "win32" ? "toolbar" : "dock";
    const win = new BrowserWindow({
      ...bounds, type, show: false, frame: false, transparent: true, backgroundColor: "#00000000", hasShadow: false,
      skipTaskbar: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
      focusable: false, alwaysOnTop: true, enableLargerThanScreen: true,
      webPreferences: { preload, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
    });
    const entry = { win, displayId: display.id, interactive: false, collapseTimer: null, gate: null, keeper: null, bounds };
    win.setAlwaysOnTop(true, platform === "darwin" ? "status" : "screen-saver");
    if (platform === "darwin") win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.setIgnoreMouseEvents(true, { forward: true });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (event) => event.preventDefault());
    win.on("moved", () => { if (!win.isDestroyed()) win.setBounds({ ...win.getBounds(), x: entry.bounds.x, y: entry.bounds.y }); });
    win.on("blur", () => { if (!win.isDestroyed()) win.webContents.send("island:blur"); });
    win.webContents.on("context-menu", (_event, params) => {
      if (params.isEditable) return;
      Menu.buildFromTemplate([{ label: "Ocultar ilha dinâmica", click: hideIsland }]).popup({ window: win });
    });
    // Fundo transparente antes do primeiro quadro (o tema escuro do app pintaria a janela); só aparece depois de carregar.
    win.webContents.on("dom-ready", () => { void win.webContents.insertCSS("html, body, #root { background: transparent !important; overflow: hidden !important; } :root { color-scheme: only light !important; }").catch(() => {}); });
    win.webContents.on("console-message", (details) => { const level = details?.level; if (level === "error" || level === "warning" || level === 2 || level === 3) log("dynamic island page: " + (details?.message ?? "")); });
    win.webContents.on("render-process-gone", (_event, info) => log("dynamic island: page gone (" + (info?.reason ?? "?") + ")"));
    win.webContents.on("did-fail-load", (_event, code, description) => log("dynamic island: load failed " + code + " " + description));
    let shown = false;
    const showOnce = () => { if (shown || win.isDestroyed()) return; shown = true; win.showInactive(); log("dynamic island: shown on display " + display.id + " at " + JSON.stringify(win.getBounds())); };
    win.webContents.on("did-finish-load", () => {
      win.webContents.send("island:preference", preference);
      win.webContents.send("island:presentation", presentation);
      setTimeout(showOnce, 150);
    });
    win.on("closed", () => { clearTimeout(entry.collapseTimer); clearTimeout(entry.gate); clearInterval(entry.keeper); islands.delete(display.id); });
    const kind = display.internal ? "notch" : "island";
    void win.loadURL(`${origin()}/island?display=${kind}`).catch((error) => log(`dynamic island: ${error?.message ?? error}`));
    startGate(entry);
    startKeeper(entry);
    islands.set(display.id, entry);
  }

  /** Recalcula as janelas: liga, desliga, cria uma por tela elegível e reposiciona. */
  function reconcile() {
    if (!preference.enabled) {
      for (const entry of [...islands.values()]) if (!entry.win.isDestroyed()) entry.win.destroy();
      islands.clear();
      return;
    }
    const wanted = islandDisplays(screen.getAllDisplays(), screen.getPrimaryDisplay(), preference);
    const ids = new Set(wanted.map((display) => display.id));
    for (const [id, entry] of [...islands]) if (!ids.has(id)) { if (!entry.win.isDestroyed()) entry.win.destroy(); islands.delete(id); }
    for (const display of wanted) {
      const entry = islands.get(display.id);
      if (!entry) { createIsland(display); continue; }
      entry.bounds = islandBounds(display, platform, entry.interactive ? ISLAND_HEIGHT : compactIslandHeight(preference));
      if (!entry.win.isDestroyed()) entry.win.setBounds(entry.bounds);
    }
  }

  ipcMain.handle("island:get-presentation", (event) => (islandFor(event.sender) ? presentation : null));
  ipcMain.handle("island:get-preference", (event) => (islandFor(event.sender) || fromMain(event) ? preference : null));
  ipcMain.handle("island:set-preference", (event, next) => {
    if (!fromMain(event)) return null;
    writePreference({ ...preference, ...(next && typeof next === "object" ? next : {}) });
    reconcile();
    broadcast("island:preference", preference);
    return preference;
  });
  ipcMain.on("island:publish-presentation", (event, next) => {
    if (!fromMain(event) || !next || typeof next !== "object") return;
    const json = JSON.stringify(next);
    if (json === presentationJson) return;
    presentation = next;
    presentationJson = json;
    broadcast("island:presentation", presentation);
  });
  ipcMain.handle("island:set-interactive", (event, state) => {
    const entry = islandFor(event.sender);
    if (!entry) return false;
    setInteractive(entry, Boolean(state?.interactive), Boolean(state?.keyboard));
    return true;
  });
  ipcMain.handle("island:perform-action", (event, action) => {
    if (!islandFor(event.sender) || !action || typeof action.type !== "string") return false;
    const win = main();
    if (action.type === "open-app") { showMainWindow(); return true; }
    if (!win) return false;
    if (!["stop-agent", "send-message", "answer-prompt", "respond-approval", "dismiss-failure"].includes(action.type)) showMainWindow();
    const id = nextActionId++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => { pendingActions.delete(id); resolve(false); }, ACTION_TIMEOUT_MS);
      pendingActions.set(id, (ok) => { clearTimeout(timer); pendingActions.delete(id); resolve(Boolean(ok)); });
      win.webContents.send("island:action", { id, action });
    });
  });
  ipcMain.on("island:action-result", (event, result) => {
    if (!fromMain(event) || !result) return;
    pendingActions.get(result.id)?.(result.ok);
  });

  // A ilha carrega a página do servidor local: só começa quando a janela principal avisa que já carregou o app.
  let started = false;
  ipcMain.on("island:main-ready", (event) => { if (!fromMain(event) || started) return; started = true; log("dynamic island: main window ready; enabled=" + preference.enabled); reconcile(); });
  const again = () => { if (started) reconcile(); };
  screen.on("display-added", again);
  screen.on("display-removed", again);
  screen.on("display-metrics-changed", again);
  powerMonitor?.on?.("resume", again);

  return {
    /** A janela da ilha é transparente: o tema do app não pinta o fundo dela. */
    owns: (contents) => [...islands.values()].some((entry) => !entry.win.isDestroyed() && entry.win.webContents === contents),
    preference: () => preference,
    destroy() { for (const entry of islands.values()) if (!entry.win.isDestroyed()) entry.win.destroy(); islands.clear(); },
  };
}
