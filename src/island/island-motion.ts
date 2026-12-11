// OminiBot: o movimento da ilha dinâmica, com as mesmas molas da ilha do RayaBot.
// Uma mola (response, dampingFraction) vira keyframes lineares amostrados; a forma acompanha o tamanho do conteúdo
// (ResizeObserver) e anima largura/altura, ombros, cantos e a "viagem" do avatar da pílula para o painel.
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

export interface Spring { response: number; dampingFraction: number }
export const OPEN_SPRING: Spring = { response: 0.42, dampingFraction: 1 };
export const CLOSE_SPRING: Spring = { response: 0.45, dampingFraction: 1 };
export const HOVER_SPRING: Spring = { response: 0.5 / 1.2, dampingFraction: 0.7 };
export const CONTENT_SPRING: Spring = { response: 0.34, dampingFraction: 0.88 };
export const CONTENT_EXIT_LEAD = 90;
export const PANEL_EXIT_DURATION = 540;
const CONTENT_EXIT_DURATION = 280;
const CONTENT_EXIT_FADE_OFFSET = 0.45;
const CONTENT_BLUR = 4;
const CONTENT_ENTER_DELAY = 90;
const CONTENT_BLUR_OPEN_DURATION = 460;
const CONTENT_BLUR_CLOSE_DURATION = 450;
const COMPACT_RETURN_DURATION = 450;
const REDUCED_CONTENT_FADE_DURATION = 150;
const COMPACT_RESIZE_SETTLE = 0.6;
const COMPACT_RESIZE_FULL_MOTION_DISTANCE = 120;
const COMPACT_RESIZE_LARGE_MOTION = 0.5;
const COMPACT_SETTLED_DURATION = 700;

export interface Transform { x: number; y: number; scale: number }
export interface Silhouette { topRadius: number; bottomRadius: number; capsuleRadius?: number }
interface Size { width: number; height: number }

const IDENTITY: Transform = { x: 0, y: 0, scale: 1 };
const mix = (from: number, to: number, progress: number) => from + (to - from) * progress;
export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Posição (0→1) de uma mola no tempo t, em segundos. */
export function springProgress(time: number, spring: Spring): number {
  const omega = (2 * Math.PI) / spring.response;
  const zeta = spring.dampingFraction;
  if (zeta === 1) { const phase = omega * time; return 1 - Math.exp(-phase) * (1 + phase); }
  const damped = omega * Math.sqrt(1 - zeta * zeta);
  return 1 - Math.exp(-zeta * omega * time) * (Math.cos(damped * time) + (zeta * Math.sin(damped * time)) / Math.sqrt(1 - zeta * zeta));
}

/** Keyframes lineares que seguem a mola; o último quadro cai exatamente no alvo. */
export function springKeyframes(spring: Spring, frame: (progress: number) => Keyframe, samples = 32): Keyframe[] {
  const end = springProgress(spring.response, spring);
  return Array.from({ length: samples + 1 }, (_, index) => {
    const offset = index / samples;
    return { ...frame(index === samples ? 1 : springProgress(offset * spring.response, spring) / end), offset };
  });
}

const transformText = (value: Transform) => `translate3d(${value.x}px, ${value.y}px, 0) scale(${value.scale})`;
export function writeTransform(element: HTMLElement, value: Transform) { element.style.transform = transformText(value); }
function transformKeyframes(start: Transform, end: Transform, spring: Spring) {
  return springKeyframes(spring, (p) => ({ transform: `translate3d(${mix(start.x, end.x, p)}px, ${mix(start.y, end.y, p)}px, 0) scale(${mix(start.scale, end.scale, p)})` }));
}
const sameTransform = (a: Transform, b: Transform) => Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01 && Math.abs(a.scale - b.scale) < 0.001;

export function readTransform(element: HTMLElement | null, fallback: Transform): Transform {
  if (!element) return fallback;
  const value = getComputedStyle(element).transform;
  if (!value || value === "none") return IDENTITY;
  const m3 = value.match(/^matrix3d\(([^)]+)\)$/);
  if (m3) { const v = m3[1]!.split(",").map(Number); if (v.length === 16 && v.every(Number.isFinite)) return { x: v[12]!, y: v[13]!, scale: v[0]! }; }
  const m2 = value.match(/^matrix\(([^)]+)\)$/);
  if (m2) { const v = m2[1]!.split(",").map(Number); if (v.length === 6 && v.every(Number.isFinite)) return { x: v[4]!, y: v[5]!, scale: v[0]! }; }
  return fallback;
}
const computedBlur = (filter: string) => { const match = filter.match(/blur\(([-\d.]+)px\)/); const value = Number.parseFloat(match?.[1] ?? ""); return Number.isFinite(value) ? value : 0; };
const computedScale = (transform: string) => { if (!transform || transform === "none") return 1; const value = Number.parseFloat(transform.match(/^matrix\(([^,]+)/)?.[1] ?? ""); return Number.isFinite(value) ? value : 1; };

/** Mesmo alvo de silhueta da ilha do RayaBot: ombros e cantos de baixo na tela interna; cápsula na externa. */
export function silhouetteTarget(state: "compact" | "expanded", external: boolean, compactScale: number): Silhouette {
  if (external) return { topRadius: 0, bottomRadius: 0, capsuleRadius: state === "expanded" ? 24 : 16 * compactScale };
  if (state === "expanded") return { topRadius: 19, bottomRadius: 24 };
  return { topRadius: 6, bottomRadius: 14 * (compactScale < 1 ? compactScale * compactScale : compactScale) };
}

// ---------------------------------------------------------------- movimento do hover (o conteúdo da pílula vai para fora)
export function useHoverContentMotion(leading: RefObject<HTMLElement | null>, trailing: RefObject<HTMLElement | null>, active: boolean, expanded: boolean, motion: { leadingScale: number; trailingScale: number; outwardTranslateX: number; translateY: number }) {
  const running = useRef<Animation[]>([]);
  useEffect(() => {
    const lead = leading.current, trail = trailing.current;
    if (!lead || !trail) return;
    const spring = expanded ? OPEN_SPRING : HOVER_SPRING;
    const leadTarget = active ? { x: -motion.outwardTranslateX, y: motion.translateY, scale: motion.leadingScale } : IDENTITY;
    const trailTarget = active ? { x: motion.outwardTranslateX, y: motion.translateY, scale: motion.trailingScale } : IDENTITY;
    const leadStart = readTransform(lead, IDENTITY), trailStart = readTransform(trail, IDENTITY);
    for (const animation of running.current) animation.cancel();
    running.current = [];
    for (const [element, start, target] of [[lead, leadStart, leadTarget], [trail, trailStart, trailTarget]] as const) {
      writeTransform(element, target);
      if (reducedMotion() || sameTransform(start, target)) continue;
      const animation = element.animate(transformKeyframes(start, target, spring), { duration: spring.response * 1000, easing: "linear" });
      animation.finished.catch(() => undefined);
      running.current.push(animation);
    }
  }, [leading, trailing, active, expanded, motion]);
  useEffect(() => () => { for (const animation of running.current) animation.cancel(); }, []);
}

// ---------------------------------------------------------------- a forma acompanha o conteúdo
export interface SizeResizeOptions {
  shell: RefObject<HTMLElement | null>;
  content: RefObject<HTMLElement | null>;
  compactContent: Array<RefObject<HTMLElement | null>>;
  compactContentEnabled: boolean;
  silhouette: { root: RefObject<HTMLElement | null>; body: RefObject<HTMLElement | null>; leading: RefObject<SVGSVGElement | null>; trailing: RefObject<SVGSVGElement | null> };
  silhouetteTarget: Silhouette;
  sharedLeading: RefObject<HTMLElement | null>;
  sharedLeadingTarget: Transform | null;
  sharedTrailing: RefObject<HTMLElement | null>;
  sharedTrailingTarget: Transform | null;
  state: "compact" | "expanded";
}

function writeSilhouette(options: SizeResizeOptions, geometry: Silhouette) {
  const { root, body, leading, trailing } = options.silhouette;
  if (root.current && geometry.capsuleRadius !== undefined) root.current.style.borderRadius = `${geometry.capsuleRadius}px`;
  if (body.current) {
    body.current.style.insetInlineStart = `${geometry.topRadius}px`;
    body.current.style.insetInlineEnd = `${geometry.topRadius}px`;
    body.current.style.borderBottomLeftRadius = `${geometry.bottomRadius}px`;
    body.current.style.borderBottomRightRadius = `${geometry.bottomRadius}px`;
  }
  for (const shoulder of [leading.current, trailing.current]) {
    if (!shoulder) continue;
    shoulder.style.width = `${geometry.topRadius}px`;
    shoulder.style.height = `${geometry.topRadius}px`;
  }
}

function readSilhouette(options: SizeResizeOptions, fallback: Silhouette): Silhouette {
  const root = options.silhouette.root.current, body = options.silhouette.body.current;
  const capsule = root ? Number.parseFloat(getComputedStyle(root).borderTopLeftRadius) : Number.NaN;
  if (!body) return { ...fallback, capsuleRadius: Number.isFinite(capsule) ? capsule : fallback.capsuleRadius };
  const style = getComputedStyle(body);
  const top = Number.parseFloat(style.insetInlineStart || style.left), bottom = Number.parseFloat(style.borderBottomLeftRadius);
  return { topRadius: Number.isFinite(top) ? top : fallback.topRadius, bottomRadius: Number.isFinite(bottom) ? bottom : fallback.bottomRadius, capsuleRadius: Number.isFinite(capsule) ? capsule : fallback.capsuleRadius };
}

const sizeOf = (element: HTMLElement): Size => {
  const rect = element.getBoundingClientRect();
  const ratio = element.offsetWidth > 0 && rect.width > 0 ? rect.width / element.offsetWidth : 1;
  return { width: rect.width / ratio, height: rect.height / ratio };
};
const elementSize = (element: HTMLElement): Size | undefined => {
  const style = getComputedStyle(element); const width = Number.parseFloat(style.width), height = Number.parseFloat(style.height);
  return Number.isFinite(width) && Number.isFinite(height) ? { width, height } : undefined;
};
const sameSize = (a: Size, b: Size) => Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;
const sameSilhouette = (a: Silhouette | undefined, b: Silhouette) => !!a && Math.abs(a.topRadius - b.topRadius) < 0.5 && Math.abs(a.bottomRadius - b.bottomRadius) < 0.5 && Math.abs((a.capsuleRadius ?? 0) - (b.capsuleRadius ?? 0)) < 0.5;
const resizeKeyframes = (start: Size, end: Size, spring: Spring) => springKeyframes(spring, (p) => ({ width: `${mix(start.width, end.width, p)}px`, height: `${mix(start.height, end.height, p)}px` }), 24);

export function useSmoothSizeResize(options: SizeResizeOptions) {
  // Os alvos mudam junto com o tamanho: ficam em ref, atualizados antes do ResizeObserver ler.
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
    if (!options.sharedLeadingTarget) options.sharedLeading.current?.style.removeProperty("transform");
    if (!options.sharedTrailingTarget) options.sharedTrailing.current?.style.removeProperty("transform");
  });

  useEffect(() => {
    const content = options.content.current;
    if (!content) return;
    let animations: Animation[] = [];
    let previous: Size | undefined;
    let previousSilhouette: Silhouette | undefined;
    let previousLeading: Transform | null = null;
    let previousTrailing: Transform | null = null;
    const previousCompact = new Map<HTMLElement, Size | undefined>();
    let compactAnimating = false;
    let settleTimer: ReturnType<typeof setTimeout> | undefined, settledTimer: ReturnType<typeof setTimeout> | undefined;

    const clearSettled = () => { clearTimeout(settledTimer); settledTimer = undefined; latest.current.shell.current?.removeAttribute("data-compact-settled"); };
    const settle = () => {
      clearTimeout(settleTimer); settleTimer = undefined;
      const shell = latest.current.shell.current;
      const large = shell?.dataset.compactMotion === "large";
      shell?.removeAttribute("data-compact-resize");
      shell?.style.removeProperty("--island-compact-motion");
      shell?.removeAttribute("data-compact-motion");
      if (!shell || !large) return;
      clearSettled();
      shell.dataset.compactSettled = "true";
      settledTimer = setTimeout(clearSettled, COMPACT_SETTLED_DURATION);
    };
    const finish = (current?: Animation[]) => {
      if (current && animations !== current) return;
      animations = [];
      compactAnimating = false;
      latest.current.shell.current?.removeAttribute("data-resizing");
      settle();
    };

    const observer = new ResizeObserver(() => {
      const o = latest.current;
      const shell = o.shell.current, target = o.content.current;
      if (!shell || !target) return;
      const next = sizeOf(target);
      const geometry = o.silhouetteTarget;
      const leading = o.sharedLeadingTarget ? o.sharedLeading.current : null;
      const trailing = o.sharedTrailingTarget ? o.sharedTrailing.current : null;
      const before = previous, beforeSilhouette = previousSilhouette, beforeLeading = previousLeading, beforeTrailing = previousTrailing;
      previous = next; previousSilhouette = geometry; previousLeading = o.sharedLeadingTarget; previousTrailing = o.sharedTrailingTarget;
      const compact = o.compactContent.map((ref) => ref.current).filter((element): element is HTMLElement => Boolean(element));
      if (!before) {
        for (const element of compact) previousCompact.set(element, elementSize(element));
        shell.style.width = `${next.width}px`; shell.style.height = `${next.height}px`;
        writeSilhouette(o, geometry);
        if (leading && o.sharedLeadingTarget) writeTransform(leading, o.sharedLeadingTarget);
        if (trailing && o.sharedTrailingTarget) writeTransform(trailing, o.sharedTrailingTarget);
        return;
      }
      if (sameSize(before, next) && sameSilhouette(beforeSilhouette, geometry)) return;
      const computed = getComputedStyle(shell);
      const animatedWidth = Number.parseFloat(computed.width), animatedHeight = Number.parseFloat(computed.height);
      const start = animations.length && Number.isFinite(animatedWidth) && Number.isFinite(animatedHeight) ? { width: animatedWidth, height: animatedHeight } : before;
      const startSilhouette = animations.length ? readSilhouette(o, beforeSilhouette ?? geometry) : beforeSilhouette ?? geometry;
      const startLeading = o.sharedLeadingTarget ? (animations.length ? readTransform(leading, beforeLeading ?? o.sharedLeadingTarget) : beforeLeading ?? IDENTITY) : IDENTITY;
      const startTrailing = o.sharedTrailingTarget ? (animations.length ? readTransform(trailing, beforeTrailing ?? o.sharedTrailingTarget) : beforeTrailing ?? IDENTITY) : IDENTITY;
      const compactStarts = new Map(compact.map((element) => [element, compactAnimating ? elementSize(element) : previousCompact.get(element)]));
      for (const animation of animations) animation.cancel();
      compactAnimating = false;
      const compactTargets = new Map(compact.map((element) => [element, elementSize(element)]));
      for (const [element, size] of compactTargets) previousCompact.set(element, size);
      shell.style.width = `${next.width}px`; shell.style.height = `${next.height}px`;
      writeSilhouette(o, geometry);
      if (leading && o.sharedLeadingTarget) writeTransform(leading, o.sharedLeadingTarget);
      if (trailing && o.sharedTrailingTarget) writeTransform(trailing, o.sharedTrailingTarget);
      if (reducedMotion()) { finish(); return; }
      shell.setAttribute("data-resizing", "true");
      const opening = next.width > start.width || next.height > start.height || (geometry.capsuleRadius ?? 0) > (startSilhouette.capsuleRadius ?? 0);
      // Mudança pequena com a ilha compacta é o crescimento do hover: mola do hover.
      const spring = o.state === "compact" && Math.abs(next.height - start.height) <= 8.5 && Math.abs(next.width - start.width) <= 32.5 ? HOVER_SPRING : opening ? OPEN_SPRING : CLOSE_SPRING;
      const timing = { duration: spring.response * 1000, easing: "linear" };
      const current: Animation[] = [shell.animate(resizeKeyframes(start, next, spring), timing)];
      const { body, leading: leadShoulder, trailing: trailShoulder, root } = o.silhouette;
      if (body.current && leadShoulder.current && trailShoulder.current) {
        current.push(body.current.animate(springKeyframes(spring, (p) => ({
          insetInlineStart: `${mix(startSilhouette.topRadius, geometry.topRadius, p)}px`, insetInlineEnd: `${mix(startSilhouette.topRadius, geometry.topRadius, p)}px`,
          borderBottomLeftRadius: `${mix(startSilhouette.bottomRadius, geometry.bottomRadius, p)}px`, borderBottomRightRadius: `${mix(startSilhouette.bottomRadius, geometry.bottomRadius, p)}px`,
        })), timing));
        for (const shoulder of [leadShoulder.current, trailShoulder.current]) current.push(shoulder.animate(springKeyframes(spring, (p) => { const r = mix(startSilhouette.topRadius, geometry.topRadius, p); return { width: `${r}px`, height: `${r}px` }; }), timing));
      }
      if (root.current && startSilhouette.capsuleRadius !== undefined && geometry.capsuleRadius !== undefined) {
        const from = startSilhouette.capsuleRadius, to = geometry.capsuleRadius;
        current.push(root.current.animate(springKeyframes(spring, (p) => ({ borderRadius: `${mix(from, to, p)}px` })), timing));
      }
      if (leading && o.sharedLeadingTarget) current.push(leading.animate(transformKeyframes(startLeading, o.sharedLeadingTarget, spring), timing));
      if (trailing && o.sharedTrailingTarget) current.push(trailing.animate(transformKeyframes(startTrailing, o.sharedTrailingTarget, spring), timing));
      for (const element of o.compactContentEnabled ? compact : []) {
        const from = compactStarts.get(element), to = compactTargets.get(element);
        if (!from || !to || sameSize(from, to)) continue;
        current.push(element.animate(resizeKeyframes(from, to, spring), timing));
        compactAnimating = true;
      }
      if (compactAnimating) {
        const row = compact[0] ? compactTargets.get(compact[0]) : undefined, rowStart = compact[0] ? compactStarts.get(compact[0]) : undefined;
        clearSettled();
        shell.dataset.compactResize = row && rowStart && row.width < rowStart.width ? "shrink" : "grow";
        const travel = row && rowStart ? Math.abs(row.width - rowStart.width) : COMPACT_RESIZE_FULL_MOTION_DISTANCE;
        const motion = Math.min(1, travel / COMPACT_RESIZE_FULL_MOTION_DISTANCE);
        shell.style.setProperty("--island-compact-motion", motion.toFixed(3));
        if (motion >= COMPACT_RESIZE_LARGE_MOTION) shell.dataset.compactMotion = "large";
        clearTimeout(settleTimer);
        settleTimer = setTimeout(settle, spring.response * 1000 * COMPACT_RESIZE_SETTLE);
      } else settle();
      animations = current;
      void Promise.all(current.map((animation) => animation.finished)).then(() => {
        if (animations !== current) return;
        for (const animation of current) animation.cancel();
        finish(current);
      }).catch(() => undefined);
    });
    observer.observe(content);
    return () => { observer.disconnect(); for (const animation of animations) animation.cancel(); clearTimeout(settleTimer); clearTimeout(settledTimer); };
  }, [options.content]);
}

// ---------------------------------------------------------------- o painel entra e sai (mola, desfoque)
const motionTargets = (root: Element | null | undefined) => (root ? Array.from(root.querySelectorAll<HTMLElement>("[data-island-motion-content]")) : []);
function animateBlur(targets: HTMLElement[], endBlur: number, timing: { duration: number; delay?: number; initialBlur?: number; initialBlurs?: Map<HTMLElement, number> }) {
  return targets.map((target) => target.animate([
    { filter: `blur(${timing.initialBlur ?? timing.initialBlurs?.get(target) ?? computedBlur(getComputedStyle(target).filter)}px)`, offset: 0, easing: "ease-in-out" },
    { filter: `blur(${endBlur}px)`, offset: 1 },
  ], { duration: timing.duration, delay: timing.delay ?? 0, easing: "linear", fill: "both" }));
}

export function useSpringContentTransition(content: RefObject<HTMLElement | null>, toggle: RefObject<HTMLElement | null>, state: "compact" | "expanded", rendered: boolean) {
  const known = useRef<HTMLElement | null>(null);
  const running = useRef<Animation[]>([]);
  const previousPhase = useRef("");
  useLayoutEffect(() => {
    const phase = `${state}:${rendered ? "expanded" : "none"}`;
    if (phase === previousPhase.current) return;
    previousPhase.current = phase;
    const element = content.current;
    if (!element) return;
    const entering = state !== "compact";
    const isNew = known.current !== element;
    const style = getComputedStyle(element);
    const startOpacity = isNew && entering ? 0 : Number.parseFloat(style.opacity);
    const startScale = isNew && entering ? 0.965 : computedScale(style.transform);
    const expandedTargets = motionTargets(element), compactTargets = motionTargets(toggle.current);
    const blurs = new Map([...expandedTargets, ...compactTargets].map((target) => [target, computedBlur(getComputedStyle(target).filter)]));
    known.current = element;
    for (const animation of running.current) animation.cancel();
    const current: Animation[] = [];
    if (reducedMotion()) {
      for (const target of [...expandedTargets, ...compactTargets]) target.style.removeProperty("filter");
      current.push(element.animate([{ opacity: startOpacity, transform: "none" }, { opacity: entering ? 1 : 0, transform: "none" }], { duration: REDUCED_CONTENT_FADE_DURATION, delay: entering && isNew ? CONTENT_ENTER_DELAY : 0, easing: "linear", fill: "both" }));
    } else {
      current.push(entering
        ? element.animate(springKeyframes(CONTENT_SPRING, (p) => ({ opacity: Math.min(1, mix(startOpacity, 1, p)), transform: `scale(${mix(startScale, 1, p)})` }), 20), { duration: CONTENT_SPRING.response * 1000, delay: isNew ? CONTENT_ENTER_DELAY : 0, easing: "linear", fill: "both" })
        : element.animate([
          { opacity: startOpacity, transform: `translateY(0px) scale(${startScale})`, offset: 0 },
          { opacity: 0, transform: "translateY(-6px) scale(0.94)", offset: CONTENT_EXIT_FADE_OFFSET },
          { opacity: 0, transform: "translateY(-12px) scale(0.86)", offset: 1 },
        ], { duration: CONTENT_EXIT_DURATION, easing: "ease-in-out", fill: "both" }));
      if (entering) current.push(...animateBlur(expandedTargets, 0, { duration: CONTENT_BLUR_OPEN_DURATION, delay: isNew ? CONTENT_ENTER_DELAY : 0, initialBlur: CONTENT_BLUR }), ...animateBlur(compactTargets, CONTENT_BLUR, { duration: CONTENT_BLUR_OPEN_DURATION, initialBlurs: blurs }));
      else current.push(...animateBlur(expandedTargets, CONTENT_BLUR, { duration: CONTENT_BLUR_CLOSE_DURATION, initialBlurs: blurs }), ...animateBlur(compactTargets, 0, { duration: COMPACT_RETURN_DURATION, delay: CONTENT_EXIT_LEAD, initialBlurs: blurs }));
    }
    running.current = current;
    const reduced = reducedMotion();
    void Promise.all(current.map((animation) => animation.finished)).then(() => {
      if (running.current !== current) return;
      for (const target of expandedTargets) { if (entering) target.style.removeProperty("filter"); else target.style.filter = `blur(${CONTENT_BLUR}px)`; }
      for (const target of compactTargets) { if (entering && !reduced) target.style.filter = `blur(${CONTENT_BLUR}px)`; else target.style.removeProperty("filter"); }
      running.current = [];
      for (const animation of current) animation.cancel();
    }).catch(() => undefined);
  });
  useEffect(() => () => { for (const animation of running.current) animation.cancel(); }, []);
}
