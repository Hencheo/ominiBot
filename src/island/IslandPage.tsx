// OminiBot: a página da ilha dinâmica (janela transparente no topo da tela, electron/dynamic-island-main.mjs), com a lógica
// e as medidas da ilha do RayaBot; o movimento (molas) fica em ./island-motion.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowUp, Check, Loader2, MessageCircle, MessageCircleQuestion, MousePointerClick, Square, TriangleAlert, X } from "lucide-react";

import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { BotAvatar, OminiAvatar } from "@/components/Avatar";
import { islandBridge, type IslandPreference } from "./bridge";
import { CRITICAL_MODES, ISLAND_PRIORITY, presentationIdentity, type IslandAction, type IslandAgent, type IslandPresentation } from "./presentation";
import { CONTENT_EXIT_LEAD, PANEL_EXIT_DURATION, silhouetteTarget, useHoverContentMotion, useSmoothSizeResize, useSpringContentTransition, type Transform } from "./island-motion";

// ---------------------------------------------------------------- medidas e tempos (iguais aos da ilha do RayaBot)
const HOVER_EXPAND_DELAY = 300;
const HOVER_EXIT_DELAY = 100;
const NOTCH_HEIGHT = 32;
const NOTCH_SAFE_WIDTH = 192;
const COMPACT_IDLE_WIDTH = { notch: 268, island: 212 };
const EXPANDED_WIDTH = { notch: 420, island: 420 };
const EXPANDED_WIDE_WIDTH = { notch: 590, island: 552 };
const HOVER_WIDTH_GROWTH = 32;
const HOVER_HEIGHT_GROWTH = 8;
const HOVER_HIT_TOP = 6;
const HOVER_HIT_BOTTOM = 6;
const HOVER_RETENTION_BOTTOM = 6;
const HOVER_RETENTION_INLINE_GROWTH = 24;
const SHOULDER_COMPACT = 6;
const SHOULDER_EXPANDED = 19;
const SHARED_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const HOVER_MOTION = { leadingScale: 1.22, trailingScale: 1.08, outwardTranslateX: 10, translateY: 4 };
const STATUS_COMPACT_BASE_WIDTH = { notch: 412, island: 280 };
const COMPACT_LEADING_SIZE = 20;
const WORKING_SHARED_LEADING = { notch: { x: 29, y: 52, scale: 32 / COMPACT_LEADING_SIZE }, island: { x: -52, y: 52, scale: 32 / COMPACT_LEADING_SIZE } };
const QUESTION_SHARED_LEADING = { notch: { x: -54.5, y: 49.5, scale: 35 / COMPACT_LEADING_SIZE }, island: { x: -115, y: 51, scale: 38 / COMPACT_LEADING_SIZE } };
const STATUS_SHARED_TRAILING = { notch: { x: 33.75, y: 49.5, scale: 1.08 }, island: { x: 124, y: 51, scale: 1.08 } };
const IDENTITY_TRANSFORM: Transform = { x: 0, y: 0, scale: 1 };
const STATUS_COMPACT_MIN_WIDTH = { notch: 360, island: 212 };
const STATUS_COMPACT_NAME_MAX_WIDTH = { notch: 72, island: 96 };
const STATUS_COMPACT_EDGE_PADDING = 12;
const STATUS_COMPACT_BADGE_CHROME = 32;
const STATUS_COMPACT_AVATAR = 20;
const IDLE_MIN_WIDTH = { notch: 84, island: 74 };
const WIDTH_PERCENT_MIN = 20;
const DEFAULT_PERCENT = 100;
const GREETINGS = ["👋", "😊", "🙌", "✨"];
const GREETING_EVERY_MS = 8000;
const DEFAULT_PREFERENCE: IslandPreference = { version: 1, enabled: true, idleVisible: true, additionalDisplaysEnabled: true, widthPercent: 100, heightPercent: 100 };

type DisplayMode = "notch" | "island";
type StatusMode = Exclude<IslandPresentation["mode"], "idle">;

const BADGE: Record<StatusMode, { label: string; icon: ReactNode; cls: string }> = {
  working: { label: "island.badge.working", icon: <Loader2 size={12} className="animate-spin" />, cls: "bg-emerald-500/20 text-emerald-300" },
  message: { label: "island.badge.message", icon: <MessageCircle size={12} />, cls: "bg-sky-500/20 text-sky-300" },
  question: { label: "island.badge.question", icon: <MessageCircleQuestion size={12} />, cls: "bg-violet-500/25 text-violet-200" },
  approval: { label: "island.badge.approval", icon: <Check size={12} />, cls: "bg-amber-500/20 text-amber-300" },
  takeover: { label: "island.badge.takeover", icon: <MousePointerClick size={12} />, cls: "bg-blue-500/20 text-blue-300" },
  failed: { label: "island.badge.failed", icon: <TriangleAlert size={12} />, cls: "bg-red-500/20 text-red-300" },
};
const label = (key: string, params?: Record<string, string | number>) => t(key as Parameters<typeof t>[0], params);

// ---------------------------------------------------------------- largura compacta
let measureContext: CanvasRenderingContext2D | null = null;
function measureText(text: string, weight: number): number {
  measureContext ??= document.createElement("canvas").getContext("2d");
  if (!measureContext) return text.length * 6.5;
  measureContext.font = `${weight} 11px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  return measureContext.measureText(text).width;
}
const even = (value: number) => Math.ceil(value / 2) * 2;
const clampWidth = (width: number, min: number, max: number) => Math.min(max, Math.max(min, even(width)));
function scaleCompactWidth(width: number, floor: number, percent: number, minimum = 0): number {
  return Math.max(Math.min(minimum, width), even(floor + ((width - floor) * percent) / 100));
}
function interpolateIdleWidth(defaultWidth: number, minimum: number, percent: number): number {
  const progress = Math.max(0, (percent - WIDTH_PERCENT_MIN) / (DEFAULT_PERCENT - WIDTH_PERCENT_MIN));
  return even(minimum + (defaultWidth - minimum) * progress);
}

function statusAgentOf(presentation: IslandPresentation): IslandAgent | null {
  if (presentation.mode === "idle" || presentation.mode === "working") return null;
  return presentation.agent;
}

function compactWidthFor(presentation: IslandPresentation, display: DisplayMode, percent: number): number {
  if (presentation.mode === "idle") {
    if (percent === DEFAULT_PERCENT) return COMPACT_IDLE_WIDTH[display];
    if (display === "island") return percent < DEFAULT_PERCENT ? interpolateIdleWidth(STATUS_COMPACT_MIN_WIDTH.island, IDLE_MIN_WIDTH.island, percent) : scaleCompactWidth(STATUS_COMPACT_MIN_WIDTH.island, 0, percent, IDLE_MIN_WIDTH.island);
    if (percent < DEFAULT_PERCENT) return interpolateIdleWidth(NOTCH_SAFE_WIDTH + 76, IDLE_MIN_WIDTH.notch, percent);
    const notch = scaleCompactWidth(NOTCH_SAFE_WIDTH, 0, percent);
    return scaleCompactWidth(notch + 76, notch, percent, IDLE_MIN_WIDTH.notch);
  }
  const agent = statusAgentOf(presentation);
  const workingCount = presentation.mode === "working" ? Math.min(3, presentation.items.length) : 0;
  const badgeWidth = Math.ceil(measureText(label(BADGE[presentation.mode].label), 600) + STATUS_COMPACT_BADGE_CHROME);
  const nameSource = agent?.name ?? (presentation.mode === "working" && presentation.items.length === 1 ? presentation.items[0]!.agent.name : "");
  const measuredName = nameSource ? measureText(nameSource, 600) : 0;
  const stack = STATUS_COMPACT_AVATAR + Math.max(0, workingCount - 1) * 14;
  const leading = (max: number) => (agent || (workingCount === 1 && nameSource) ? 26 + Math.min(max, Math.ceil(measuredName)) : stack);
  const notchContent = NOTCH_SAFE_WIDTH + 2 * Math.max(STATUS_COMPACT_EDGE_PADDING + leading(STATUS_COMPACT_NAME_MAX_WIDTH.notch), STATUS_COMPACT_EDGE_PADDING + badgeWidth);
  const islandContent = 16 + Math.max(leading(STATUS_COMPACT_NAME_MAX_WIDTH.island), badgeWidth) * 2;
  const geometry = display === "island"
    ? { width: clampWidth(islandContent, STATUS_COMPACT_MIN_WIDTH.island, STATUS_COMPACT_BASE_WIDTH.island), content: islandContent }
    : { width: clampWidth(notchContent, STATUS_COMPACT_MIN_WIDTH.notch, STATUS_COMPACT_BASE_WIDTH.notch), content: notchContent };
  if (percent === DEFAULT_PERCENT) return geometry.width;
  const minimum = Math.min(geometry.width, even(geometry.content));
  return scaleCompactWidth(geometry.width, display === "island" ? 0 : scaleCompactWidth(NOTCH_SAFE_WIDTH, 0, percent), percent, minimum);
}

function compactHeightFor(percent: number): number {
  return percent === DEFAULT_PERCENT ? NOTCH_HEIGHT : Math.round((NOTCH_HEIGHT * percent) / 100);
}

// ---------------------------------------------------------------- peças
function Face({ agent, size }: { agent: IslandAgent | null; size: number }) {
  if (!agent) return <span className="inline-block rounded-full bg-white/20" style={{ width: size, height: size }} />;
  return <span className="inline-flex shrink-0 rounded-full ring-1 ring-black"><BotAvatar bot={agent} size={size} label={agent.name} /></span>;
}

function IdleGreeting() {
  const [index, setIndex] = useState(0);
  useEffect(() => { const timer = setInterval(() => setIndex((value) => (value + 1) % GREETINGS.length), GREETING_EVERY_MS); return () => clearInterval(timer); }, []);
  return <span data-island-motion-content className="block text-[18px] leading-none" style={{ fontFamily: '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif' }} aria-hidden="true">{GREETINGS[index]}</span>;
}

function Identity({ title, status, description, trailing, external }: { title: string; status?: string; description?: string; trailing?: ReactNode; external: boolean }) {
  const size = external ? 38 : 35;
  return (
    <div className="grid min-h-[43px] w-full min-w-0 items-center gap-2" style={{ gridTemplateColumns: `${size}px minmax(0, 1fr) auto` }}>
      <span aria-hidden="true" style={{ width: size, height: size }} />
      <div data-island-motion-content className="grid min-w-0 gap-0.5">
        <div className="flex items-baseline gap-1 text-[13px] font-semibold leading-[18px]">
          <span className="min-w-0 max-w-[26ch] truncate text-white">{title}</span>
          {status && <span className="shrink-0 text-white/60">{status}</span>}
        </div>
        {description && <div className="line-clamp-2 break-words text-[13px] leading-[18px] text-white/60">{description}</div>}
      </div>
      {trailing && <div className="self-start whitespace-nowrap pt-0.5 text-[13px] tabular-nums leading-[18px] text-white/45">{trailing}</div>}
    </div>
  );
}

function CompactName({ name, display, hidden }: { name: string; display: DisplayMode; hidden: boolean }) {
  return <span data-island-motion-content className="absolute left-[calc(100%+6px)] top-1/2 w-max -translate-y-1/2 overflow-hidden text-ellipsis text-[13px] font-semibold leading-[18px] text-white transition-opacity duration-150" style={{ maxWidth: STATUS_COMPACT_NAME_MAX_WIDTH[display], opacity: hidden ? 0 : 1 }}>{name}</span>;
}

const actionButton = "inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-transform active:scale-[0.96] disabled:opacity-50";
const quietButton = `${actionButton} text-white/80 hover:bg-white/10`;
const primaryButton = `${actionButton} bg-white text-black hover:bg-white/90`;
const timeOf = (at: number) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

// ---------------------------------------------------------------- a página
export function IslandPage() {
  const bridge = islandBridge();
  const display: DisplayMode = new URLSearchParams(location.search).get("display") === "island" ? "island" : "notch";
  const external = display === "island";
  const [preference, setPreference] = useState<IslandPreference>(DEFAULT_PREFERENCE);
  const [presentation, setPresentation] = useState<IslandPresentation>({ mode: "idle" });
  const [viewState, setViewState] = useState<"compact" | "expanded">("compact");
  const [layoutState, setLayoutState] = useState<"compact" | "expanded">("compact");
  const [panelShown, setPanelShown] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [actionError, setActionError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");

  const presentationRef = useRef(presentation), viewRef = useRef(viewState), preferenceRef = useRef(preference);
  presentationRef.current = presentation;
  viewRef.current = viewState;
  preferenceRef.current = preference;
  const queued = useRef<IslandPresentation | undefined>(undefined);
  const pointerInside = useRef(false), focusInside = useRef(false), keyboardInside = useRef(false);
  const hoverPointer = useRef(false), hoverOpened = useRef<"expanded" | null>(null);
  const hoverExpandTimer = useRef<ReturnType<typeof setTimeout>>(undefined), hoverExitTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const actionGeneration = useRef(0);
  const layoutRef = useRef(layoutState), panelShownRef = useRef(panelShown);
  layoutRef.current = layoutState;
  panelShownRef.current = panelShown;
  const shellRef = useRef<HTMLDivElement>(null), sizeTargetRef = useRef<HTMLDivElement>(null), toggleRef = useRef<HTMLButtonElement>(null), safeZoneRef = useRef<HTMLSpanElement>(null);
  const silhouetteRootRef = useRef<HTMLSpanElement>(null), silhouetteBodyRef = useRef<HTMLSpanElement>(null), leadingShoulderRef = useRef<SVGSVGElement>(null), trailingShoulderRef = useRef<SVGSVGElement>(null);
  const sharedLeadingRef = useRef<HTMLSpanElement>(null), sharedTrailingRef = useRef<HTMLSpanElement>(null), hoverLeadingRef = useRef<HTMLSpanElement>(null), hoverTrailingRef = useRef<HTMLSpanElement>(null), panelContentRef = useRef<HTMLDivElement>(null);

  // Fundo transparente: só a forma da ilha aparece.
  // Com o esquema de cor escuro, o Chromium pinta o fundo da página de escuro mesmo transparente: a ilha usa o claro
  // (só a forma tem cor). html, body e #root ficam transparentes, como na ilha do RayaBot.
  useEffect(() => {
    const root = document.getElementById("root");
    for (const element of [document.documentElement, document.body, root]) {
      if (!element) continue;
      element.style.setProperty("background", "transparent", "important");
      element.style.setProperty("overflow", "hidden", "important");
    }
    document.documentElement.style.setProperty("color-scheme", "only light", "important");
    document.documentElement.dataset.surface = "dynamic-island";
  }, []);

  // ------------------------------------------------ interação com a janela (clique passa por fora da forma)
  const syncInteractive = useCallback(() => {
    const interactive = pointerInside.current || focusInside.current;
    return bridge?.setInteractive({ interactive, keyboard: interactive && keyboardInside.current }) ?? Promise.resolve(false);
  }, [bridge]);

  const clearActionError = () => { setActionError(false); return ++actionGeneration.current; };

  const commitPresentation = useCallback((next: IslandPresentation) => {
    if (presentationIdentity(next) !== presentationIdentity(presentationRef.current)) { setActionError(false); actionGeneration.current++; setDraft(""); }
    presentationRef.current = next;
    setPresentation(next);
    if (next.mode === "idle") {
      viewRef.current = "compact";
      setViewState("compact");
      if (!preferenceRef.current.idleVisible) { pointerInside.current = false; focusInside.current = false; keyboardInside.current = false; void syncInteractive(); }
    }
  }, [syncInteractive]);

  const applyQueued = useCallback(() => {
    const next = queued.current;
    queued.current = undefined;
    if (next) commitPresentation(next);
  }, [commitPresentation]);

  /** Trava: interagindo com um item crítico, ou digitando, outra apresentação espera (a não ser que o pedido tenha acabado). */
  const applyPresentation = useCallback((next: IslandPresentation) => {
    const current = presentationRef.current;
    const interacting = pointerInside.current || focusInside.current || viewRef.current === "expanded";
    const critical = CRITICAL_MODES.has(current.mode);
    const locked = interacting && (keyboardInside.current || critical)
      && !(critical && ISLAND_PRIORITY[next.mode] > ISLAND_PRIORITY[current.mode])
      && presentationIdentity(current) !== presentationIdentity(next);
    if (locked) { queued.current = next; return; }
    queued.current = undefined;
    commitPresentation(next);
  }, [commitPresentation]);

  const changeViewState = useCallback((next: "compact" | "expanded", reason: string) => {
    if (reason === "hover-exit" && keyboardInside.current && (document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement)) return;
    if (next === "expanded" && presentationRef.current.mode === "idle") { void bridge?.performAction({ type: "open-app" }); return; }
    viewRef.current = next;
    setViewState(next);
    if (next === "compact" && keyboardInside.current) { keyboardInside.current = false; void syncInteractive(); }
    if (next === "compact") clearActionError();
    if (next === "compact" && !pointerInside.current && !focusInside.current) applyQueued();
  }, [bridge, syncInteractive, applyQueued]);

  useEffect(() => {
    if (!bridge) return;
    void bridge.getPresentation().then((value) => value && applyPresentation(value));
    void bridge.getPreference().then((value) => value && setPreference(value));
    const offPresentation = bridge.onPresentation(applyPresentation);
    const offPreference = bridge.onPreference((value) => {
      setPreference(value);
      if (!value.idleVisible && presentationRef.current.mode === "idle") { viewRef.current = "compact"; setViewState("compact"); pointerInside.current = false; focusInside.current = false; keyboardInside.current = false; void syncInteractive(); }
    });
    const close = () => {
      pointerInside.current = false; focusInside.current = false; keyboardInside.current = false;
      clearTimeout(hoverExpandTimer.current); clearTimeout(hoverExitTimer.current);
      hoverPointer.current = false; hoverOpened.current = null; setHovered(false);
      viewRef.current = "compact"; setViewState("compact");
      clearActionError();
      applyQueued();
      void bridge.setInteractive({ interactive: false });
    };
    window.addEventListener("blur", close);
    return () => { offPresentation(); offPreference(); window.removeEventListener("blur", close); };
  }, [bridge, applyPresentation, applyQueued, syncInteractive]);

  // ------------------------------------------------ hover (igual ao componente da ilha: 300 ms para abrir, 100 ms para soltar)
  const hoverExpands = presentation.mode !== "idle";
  const beginHover = () => {
    if (hoverPointer.current) return;
    hoverPointer.current = true;
    setHovered(true);
    clearTimeout(hoverExitTimer.current);
    if (!hoverExpands || viewRef.current === "expanded") return;
    clearTimeout(hoverExpandTimer.current);
    hoverExpandTimer.current = setTimeout(() => {
      if (!hoverPointer.current || viewRef.current === "expanded") return;
      hoverOpened.current = "expanded";
      changeViewState("expanded", "hover");
    }, HOVER_EXPAND_DELAY);
  };
  const endHover = () => {
    if (!hoverPointer.current) return;
    hoverPointer.current = false;
    clearTimeout(hoverExpandTimer.current);
    const opened = hoverOpened.current;
    clearTimeout(hoverExitTimer.current);
    hoverExitTimer.current = setTimeout(() => {
      if (hoverPointer.current) return;
      setHovered(false);
      if (!opened || hoverOpened.current !== opened || viewRef.current !== opened) return;
      hoverOpened.current = null;
      changeViewState("compact", "hover-exit");
    }, HOVER_EXIT_DELAY);
  };
  useEffect(() => { if (viewState !== hoverOpened.current) hoverOpened.current = null; }, [viewState]);

  // ------------------------------------------------ fases do painel: a forma encolhe 90 ms depois; o painel sai em 540 ms
  useEffect(() => {
    if (viewState === "expanded") { setLayoutState("expanded"); setPanelShown(true); return; }
    if (!(layoutRef.current === "expanded" && panelShownRef.current)) { setLayoutState("compact"); }
    const layout = setTimeout(() => { if (viewRef.current === "compact") setLayoutState("compact"); }, CONTENT_EXIT_LEAD);
    const panel = panelShownRef.current ? setTimeout(() => setPanelShown(false), PANEL_EXIT_DURATION) : undefined;
    return () => { clearTimeout(layout); clearTimeout(panel); };
  }, [viewState]);

  // ------------------------------------------------ ações
  const perform = async (action: IslandAction) => {
    if (!bridge || busy) return false;
    const generation = clearActionError();
    setBusy(true);
    const ok = await bridge.performAction(action).catch(() => false);
    setBusy(false);
    if (!ok) { if (generation === actionGeneration.current) setActionError(true); return false; }
    pointerInside.current = false; focusInside.current = false; keyboardInside.current = false;
    setDraft("");
    viewRef.current = "compact";
    setViewState("compact");
    applyQueued();
    await bridge.setInteractive({ interactive: false });
    return true;
  };

  // ------------------------------------------------ geometria
  const compactWidth = useMemo(() => compactWidthFor(presentation, display, preference.widthPercent), [presentation, display, preference.widthPercent]);
  const compactHeight = compactHeightFor(preference.heightPercent);
  const compactScale = compactHeight / NOTCH_HEIGHT;
  const isStatus = presentation.mode !== "idle";
  const wide = isStatus && presentation.mode !== "working";
  const expandedWidth = (wide ? EXPANDED_WIDE_WIDTH : EXPANDED_WIDTH)[display];
  const sharedLeadingMotion = useMemo<Transform | null>(() => {
    if (!isStatus) return null;
    const motion = (presentation.mode === "working" ? WORKING_SHARED_LEADING : QUESTION_SHARED_LEADING)[display];
    return { ...motion, x: motion.x - (STATUS_COMPACT_BASE_WIDTH[display] - compactWidth) / 2 };
  }, [isStatus, presentation.mode, display, compactWidth]);
  const sharedTrailingMotion = useMemo<Transform | null>(() => {
    if (!isStatus) return null;
    const motion = STATUS_SHARED_TRAILING[display];
    return { ...motion, x: motion.x + (STATUS_COMPACT_BASE_WIDTH[display] - compactWidth) / 2 };
  }, [isStatus, display, compactWidth]);

  useSmoothSizeResize({
    shell: shellRef, content: sizeTargetRef, compactContent: [toggleRef, safeZoneRef], compactContentEnabled: true,
    silhouette: { root: silhouetteRootRef, body: silhouetteBodyRef, leading: leadingShoulderRef, trailing: trailingShoulderRef },
    silhouetteTarget: silhouetteTarget(viewState, external, compactScale),
    sharedLeading: sharedLeadingRef, sharedLeadingTarget: sharedLeadingMotion ? (viewState === "expanded" ? sharedLeadingMotion : IDENTITY_TRANSFORM) : null,
    sharedTrailing: sharedTrailingRef, sharedTrailingTarget: sharedTrailingMotion ? (viewState === "expanded" ? sharedTrailingMotion : IDENTITY_TRANSFORM) : null,
    state: viewState,
  });
  useHoverContentMotion(hoverLeadingRef, hoverTrailingRef, hovered && viewState !== "expanded", viewState === "expanded", HOVER_MOTION);
  useSpringContentTransition(panelContentRef, toggleRef, viewState, panelShown);

  if (!bridge) return null;
  if (presentation.mode === "idle" && !preference.idleVisible) return null;

  const layoutExpanded = layoutState === "expanded";
  const hoverGrow = !layoutExpanded && hovered;
  const targetWidth = layoutExpanded ? expandedWidth : compactWidth + (hoverGrow ? HOVER_WIDTH_GROWTH : 0);
  const targetMinHeight = compactHeight + (hoverGrow ? HOVER_HEIGHT_GROWTH : 0);
  const panelPhase = viewState === "compact" ? (layoutExpanded ? "exiting" : "leaving") : "entering";
  const sharedEars = Boolean(sharedLeadingMotion);

  // ------------------------------------------------ conteúdo compacto
  const compactLeading = (): ReactNode => {
    if (presentation.mode === "idle") return <span className="relative inline-flex size-5 shrink-0 items-center justify-center" data-island-motion-content><OminiAvatar color="blue" size={20} label="OminiBot" /></span>;
    if (presentation.mode === "working") {
      const items = presentation.items.slice(0, 3);
      return (
        <span className="relative inline-flex size-5 shrink-0 items-center justify-center whitespace-nowrap">
          <span className="absolute left-0 top-0 flex flex-row items-center">
            {items.map((item, index) => (
              <span key={item.threadId} className="inline-flex shrink-0" style={{
                marginLeft: index ? -6 : 0,
                transform: viewState === "expanded" && index ? `translate3d(${-14 * index}px, ${28.75 * index}px, 0)` : "translate3d(0, 0, 0)",
                transition: `opacity 150ms ease-out, transform ${viewState === "expanded" ? 420 : 450}ms ${SHARED_EASE}`,
              }}><Face agent={item.agent} size={20} /></span>
            ))}
          </span>
          {items.length === 1 && <CompactName name={items[0]!.agent.name} display={display} hidden={layoutExpanded} />}
        </span>
      );
    }
    const agent = statusAgentOf(presentation);
    return (
      <span className="relative inline-flex size-5 shrink-0 items-center justify-center whitespace-nowrap">
        <Face agent={agent} size={20} />
        {agent && <CompactName name={agent.name} display={display} hidden={layoutExpanded} />}
      </span>
    );
  };
  const compactTrailing = (): ReactNode => {
    if (presentation.mode === "idle") return <IdleGreeting />;
    const badge = BADGE[presentation.mode];
    return (
      <span data-island-motion-content className={cn("inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-semibold", badge.cls)} aria-hidden="true">
        {badge.icon}{label(badge.label)}
      </span>
    );
  };

  // ------------------------------------------------ painel aberto
  const replyField = (placeholder: string, onSubmit: (text: string) => void) => (
    <form data-island-motion-content className="relative m-0 grid min-w-0 gap-1.5" onSubmit={(event) => { event.preventDefault(); if (draft.trim()) onSubmit(draft.trim()); }}>
      <input
        value={draft}
        placeholder={placeholder}
        onChange={(event) => setDraft(event.target.value)}
        className="h-8 w-full select-text rounded-full border border-white/10 bg-white/[0.06] pl-3 pr-9 text-[13px] text-white outline-none placeholder:text-white/40 focus-visible:border-white/30"
      />
      <button type="submit" disabled={busy || !draft.trim()} aria-label={label("island.send")} className="absolute right-1 top-1 inline-flex size-6 items-center justify-center rounded-full bg-white text-black transition-opacity disabled:opacity-40"><ArrowUp size={14} /></button>
    </form>
  );
  const errorLine = actionError ? <p role="alert" className="m-0 mr-auto min-w-0 flex-1 self-center text-[13px] leading-[18px] text-red-300">{label("island.failedAction")}</p> : null;
  const more = (count: number) => (count > 0 && !actionError ? <span className="mr-auto self-center text-[13px] leading-[18px] text-white/35">{label("island.remaining", { count })}</span> : null);
  const actions = (children: ReactNode) => <div data-island-motion-content className="flex items-center justify-end gap-1 border-t border-white/10 pt-2">{errorLine}{children}</div>;

  const panel = (): ReactNode => {
    switch (presentation.mode) {
      case "working":
        return (
          <div className="grid gap-0.5">
            {presentation.items.map((item, index) => (
              <div key={item.threadId} className="relative min-w-0" style={{ animation: `island-row-in 300ms ease-out ${index * 40}ms both` }}>
                <button type="button" onClick={() => void perform({ type: "open-agent", botId: item.agent.id, threadId: item.threadId })}
                  className="-mx-2 grid min-h-[44px] w-[calc(100%+16px)] items-center gap-2 rounded-xl px-2 py-1.5 pr-10 text-left outline-none transition-[background-color,transform] duration-200 hover:bg-white/[0.06] active:scale-[0.98]" style={{ gridTemplateColumns: "32px minmax(0, 1fr)" }}>
                  {index < 3 ? <span className="size-8" aria-hidden="true" /> : <Face agent={item.agent} size={32} />}
                  <span data-island-motion-content className="grid w-full min-w-0 gap-px">
                    <strong className="truncate text-[13px] font-medium leading-[18px] text-white">{item.agent.name}</strong>
                    <small className="truncate text-[13px] leading-[18px] text-white/45">{item.task}</small>
                  </span>
                </button>
                <button type="button" disabled={busy} title={label("island.stop", { name: item.agent.name })} aria-label={label("island.stop", { name: item.agent.name })}
                  onClick={() => void perform({ type: "stop-agent", botId: item.agent.id, threadId: item.threadId })}
                  className="absolute right-0 top-1/2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-white/45 transition-colors hover:bg-white/10 hover:text-red-300"><Square size={12} fill="currentColor" /></button>
              </div>
            ))}
            {errorLine}
          </div>
        );
      case "message":
        return (
          <article className="grid gap-3">
            <Identity external={external} title={presentation.agent?.name ?? label("island.badge.message")} description={presentation.text} trailing={timeOf(presentation.createdAt)} />
            {presentation.botId && replyField(label("island.message.reply", { name: presentation.agent?.name ?? "" }), (text) => void perform({ type: "send-message", botId: presentation.botId!, threadId: presentation.threadId, text }))}
            <footer data-island-motion-content className="flex min-h-[34px] items-center justify-between gap-3 border-t border-white/10 pt-2">
              {errorLine ?? <span className="text-[13px] tabular-nums leading-[18px] text-white/45">{presentation.unreadCount > 1 ? label("island.message.many", { count: presentation.unreadCount }) : ""}</span>}
              <button type="button" onClick={() => void perform({ type: "open-message", rowId: presentation.rowId })} className={cn(quietButton, "min-w-[92px] justify-center")}><MessageCircle size={14} />{label("island.message.open")}</button>
            </footer>
          </article>
        );
      case "question":
        return (
          <div className="grid gap-2.5">
            <div data-island-motion-content>
              <Identity external={external} title={presentation.agent?.name ?? presentation.title} status={presentation.title} />
              <div className="mb-1.5 mt-1 max-h-[54px] overflow-y-auto whitespace-pre-line break-words text-[13px] leading-[18px] text-white/70">{presentation.detail}</div>
              {presentation.options.length >= 1 && presentation.options.length <= 3 ? (
                <ul className="m-0 grid min-w-0 list-none gap-1.5 p-0">
                  {presentation.options.map((option, index) => (
                    <li key={option} className="min-w-0">
                      <button type="button" disabled={busy} onClick={() => void perform({ type: "answer-prompt", rowId: presentation.rowId, answer: { choice: option } })}
                        className="grid min-h-[48px] w-full items-center gap-2 rounded-xl bg-violet-500/[0.14] px-2.5 py-[7px] text-left outline-none transition-[background-color,transform] duration-150 hover:bg-violet-500/25 active:scale-[0.96] active:bg-violet-500/30" style={{ gridTemplateColumns: "22px minmax(0, 1fr)" }}>
                        <span className="inline-flex size-[22px] items-center justify-center rounded-md bg-violet-500/25 text-[13px] font-semibold tabular-nums leading-none text-violet-200">{index + 1}</span>
                        <strong className="truncate text-[13px] font-medium leading-[18px] text-white">{option}</strong>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <div className="mt-1.5">{replyField(label("island.question.answer"), (text) => void perform({ type: "answer-prompt", rowId: presentation.rowId, answer: { text } }))}</div>}
            </div>
            {actions(<>
              {more(presentation.remainingCount)}
              <button type="button" onClick={() => changeViewState("compact", "later")} className={quietButton}>{label("island.later")}</button>
              <button type="button" onClick={() => void perform({ type: "review-attention", rowId: presentation.rowId })} className={quietButton}>{label("island.question.inApp")}</button>
            </>)}
          </div>
        );
      case "approval":
        return (
          <div className="grid gap-3">
            <Identity external={external} title={presentation.agent?.name ?? presentation.title} status={presentation.title} />
            <div data-island-motion-content className="grid w-full min-w-0 gap-2">
              <div className="grid min-w-0 gap-[3px] border-l border-amber-400 py-0.5 pl-2.5">
                <code className="line-clamp-3 whitespace-pre-wrap break-all font-mono text-[13px] leading-[18px] text-white">{presentation.detail}</code>
              </div>
              {presentation.truncated && <p className="m-0 text-[13px] leading-[18px] text-amber-200/90">{label("island.approval.truncated")}</p>}
            </div>
            {actions(<>
              {more(presentation.remainingCount)}
              <button type="button" onClick={() => void perform({ type: "review-attention", rowId: presentation.rowId })} className={quietButton}>{label("island.approval.review")}</button>
              <button type="button" disabled={busy} onClick={() => void perform({ type: "respond-approval", rowId: presentation.rowId, decision: "decline" })} className={quietButton}><X size={14} />{label("island.approval.decline")}</button>
              {!presentation.truncated && <button type="button" disabled={busy} onClick={() => void perform({ type: "respond-approval", rowId: presentation.rowId, decision: "accept" })} className={primaryButton}><Check size={14} />{label("island.approval.accept")}</button>}
            </>)}
          </div>
        );
      case "takeover":
        return (
          <div className="grid gap-3">
            <Identity external={external} title={presentation.agent.name} status={presentation.title} description={presentation.detail} />
            {actions(<>
              {more(presentation.remainingCount)}
              <button type="button" onClick={() => void perform({ type: "review-attention", botId: presentation.agent.id, threadId: presentation.threadId })} className={primaryButton}><MousePointerClick size={14} />{label("island.takeover.action")}</button>
            </>)}
          </div>
        );
      case "failed":
        return (
          <div className="grid gap-3">
            <Identity external={external} title={presentation.agent.name} status={presentation.title} description={presentation.detail} />
            {actions(<>
              {more(presentation.remainingCount)}
              <button type="button" onClick={() => void perform({ type: "dismiss-failure", requestId: presentation.requestId })} className={quietButton}>{label("island.failed.dismiss")}</button>
              <button type="button" onClick={() => void perform({ type: "open-failure", botId: presentation.agent.id, threadId: presentation.threadId })} className={primaryButton}>{label("island.failed.open")}</button>
            </>)}
          </div>
        );
      default:
        return null;
    }
  };

  const shoulderInset = external ? 0 : SHOULDER_EXPANDED + 20;
  const panelPadding = `14px ${external ? 20 : shoulderInset}px ${presentation.mode === "working" ? 14 : 20}px`;
  const hoverZone: CSSProperties = {
    top: external ? 0 : -HOVER_HIT_TOP,
    width: `min(${compactWidth + (hovered ? HOVER_WIDTH_GROWTH + HOVER_RETENTION_INLINE_GROWTH : 0)}px, calc(100vw - 24px))`,
    height: compactHeight + HOVER_HIT_TOP + (hovered ? HOVER_HEIGHT_GROWTH + HOVER_RETENTION_BOTTOM : HOVER_HIT_BOTTOM),
  };
  const earTransition = "color 200ms ease-out, opacity 280ms cubic-bezier(0.22, 1.08, 0.36, 1)";

  return (
    <main className="flex h-screen w-screen select-none justify-center overflow-hidden bg-transparent text-white" aria-label={label("island.label")}>
      <style>{"@keyframes island-row-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }"}</style>
      <fieldset
        className="pointer-events-none m-0 h-fit w-fit min-w-0 border-0 p-0"
        onMouseOver={(event) => { if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return; pointerInside.current = true; void syncInteractive(); }}
        onMouseOut={(event) => { if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return; pointerInside.current = false; if (viewRef.current === "compact" && !focusInside.current) applyQueued(); void syncInteractive(); }}
        onFocus={() => { focusInside.current = true; void syncInteractive(); }}
        onBlur={(event) => { if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return; keyboardInside.current = false; focusInside.current = false; if (viewRef.current === "compact" && !pointerInside.current) applyQueued(); void syncInteractive(); }}
        onPointerDown={(event) => {
          const field = event.target;
          if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
          if (!keyboardInside.current) { keyboardInside.current = true; void syncInteractive().then(() => { if (document.activeElement !== field) field.focus(); }); }
        }}
      >
        <section
          aria-label={label("island.label")}
          data-state={viewState}
          data-layout-state={layoutState}
          data-hovered={hovered || undefined}
          onPointerEnter={(event) => { if (!event.pointerType || event.pointerType === "mouse") beginHover(); }}
          onPointerLeave={(event) => { if (!event.pointerType || event.pointerType === "mouse") endHover(); }}
          onMouseEnter={beginHover}
          onMouseLeave={endHover}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || viewRef.current === "compact") return;
            event.preventDefault();
            event.stopPropagation();
            clearTimeout(hoverExpandTimer.current); clearTimeout(hoverExitTimer.current);
            hoverOpened.current = null;
            changeViewState("compact", "escape");
            queueMicrotask(() => toggleRef.current?.focus());
          }}
          className="pointer-events-none relative flex h-fit items-start justify-center border-0 bg-transparent"
          style={{
            width: `min(${expandedWidth}px, calc(100vw - 24px))`,
            paddingTop: external ? HOVER_HIT_TOP : 0,
            filter: layoutExpanded || hovered ? "drop-shadow(0 0 10px rgba(0, 0, 0, 0.5))" : "drop-shadow(0 0 0 transparent)",
            transition: "filter 200ms cubic-bezier(0.23, 1, 0.32, 1)",
          }}
        >
          {!layoutExpanded && <span aria-hidden="true" className="pointer-events-auto absolute left-1/2 -translate-x-1/2" style={hoverZone} />}
          <div ref={shellRef} data-state={viewState} className="pointer-events-auto relative block h-fit w-fit overflow-clip" style={{ contain: "layout paint", isolation: "isolate" }}>
            <span ref={silhouetteRootRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-0" style={external ? { background: "#000", boxShadow: "inset 0 -1px 0 rgba(255, 255, 255, 0.08)" } : undefined}>
              {!external && <>
                <span ref={silhouetteBodyRef} className="absolute inset-y-0 bg-black" style={{ insetInline: SHOULDER_COMPACT, borderRadius: "0 0 14px 14px", boxShadow: "inset 0 -1px 0 rgba(255, 255, 255, 0.08)" }} />
                <svg ref={leadingShoulderRef} className="absolute left-0 top-0 overflow-visible" viewBox="0 0 1 1" preserveAspectRatio="none" style={{ width: SHOULDER_COMPACT, height: SHOULDER_COMPACT }}><path d="M 0 0 Q 1 0 1 1 L 1 0 Z" fill="#000" /></svg>
                <svg ref={trailingShoulderRef} className="absolute right-0 top-0 overflow-visible" viewBox="0 0 1 1" preserveAspectRatio="none" style={{ width: SHOULDER_COMPACT, height: SHOULDER_COMPACT }}><path d="M 1 0 Q 0 0 0 1 L 0 0 Z" fill="#000" /></svg>
              </>}
            </span>
            <div ref={sizeTargetRef} className="relative left-1/2 -translate-x-1/2" style={{ width: `min(${targetWidth}px, calc(100vw - 24px))`, minHeight: targetMinHeight, paddingTop: layoutExpanded ? compactHeight : 0 }}>
              <button
                ref={toggleRef}
                type="button"
                aria-expanded={viewState === "expanded"}
                aria-label={label("island.label")}
                onClick={(event) => {
                  if (event.detail > 0 && isStatus) return;
                  clearTimeout(hoverExpandTimer.current); clearTimeout(hoverExitTimer.current);
                  hoverOpened.current = null;
                  changeViewState(viewRef.current === "expanded" ? "compact" : "expanded", event.detail === 0 ? "keyboard" : "pointer");
                }}
                className={cn("absolute left-1/2 top-0 z-[2] grid -translate-x-1/2 items-center rounded-[inherit] border-0 bg-transparent p-0 text-inherit outline-none", isStatus ? "cursor-default" : "cursor-pointer")}
                style={{
                  width: `min(${compactWidth}px, calc(100vw - 24px))`,
                  height: compactHeight,
                  gridTemplateColumns: external ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr) auto minmax(0, 1fr)",
                  paddingInline: external ? 6 : 0,
                  direction: "ltr",
                }}
              >
                <span className="flex h-full min-w-0 items-center justify-start text-white/70" style={{ paddingLeft: external ? 0 : isStatus ? 12 : 16, transition: earTransition }}>
                  <span ref={sharedLeadingRef} className="relative z-[3] inline-flex min-w-0 items-center" style={{ transformOrigin: "center", opacity: layoutExpanded && !sharedEars ? 0 : 1, transition: earTransition }}>
                    <span ref={hoverLeadingRef} className="inline-flex min-w-0 items-center" style={{ transformOrigin: "center", width: isStatus ? "100%" : undefined }}>{compactLeading()}</span>
                  </span>
                </span>
                {!external && <span ref={safeZoneRef} aria-hidden="true" className="pointer-events-none" style={{ width: NOTCH_SAFE_WIDTH, height: compactHeight }} />}
                <span className="flex h-full min-w-0 items-center justify-end text-white" style={{ paddingRight: external ? 0 : isStatus ? 12 : 16 }}>
                  <span ref={sharedTrailingRef} className="relative z-[3] inline-flex items-center justify-center" style={{ width: isStatus ? 16 : 20, height: isStatus ? 16 : 20, transformOrigin: isStatus ? "right center" : "center" }}>
                    <span className="absolute right-0 inline-flex w-max items-center justify-end" style={{ opacity: layoutExpanded && isStatus ? 0 : 1, transform: layoutExpanded && !isStatus ? "scale(0.92)" : "scale(1)", transformOrigin: "right center", transition: `opacity ${layoutExpanded ? 200 : 280}ms ${SHARED_EASE}, transform 280ms ${SHARED_EASE}` }}>
                      <span ref={hoverTrailingRef} className="inline-flex w-max items-center" style={{ transformOrigin: "right center" }}>{compactTrailing()}</span>
                    </span>
                  </span>
                </span>
              </button>
              {panelShown && isStatus && (
                <div
                  aria-hidden={viewState === "compact" || undefined}
                  inert={viewState === "compact" || undefined}
                  data-phase={panelPhase}
                  className={cn("relative z-[1] w-full", panelPhase !== "entering" && "pointer-events-none", panelPhase === "leaving" && "absolute left-1/2 -translate-x-1/2")}
                  style={{ padding: panelPadding, ...(panelPhase === "leaving" ? { top: compactHeight, width: `min(${expandedWidth}px, calc(100vw - 24px))` } : {}) }}
                >
                  <div ref={panelContentRef} style={{ transformOrigin: "top center" }}>{panel()}</div>
                </div>
              )}
            </div>
          </div>
        </section>
      </fieldset>
    </main>
  );
}
