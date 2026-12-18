import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CircleHelp } from "lucide-react";

import { HOVER_CLOSE_GRACE_MS, HOVER_OPEN_DELAY_MS, placeCard } from "./LinkHoverCard";

/** A "?" that explains what is beside it: on hover, on keyboard focus, and on a click or tap, which keeps it open. */
export function HelpTip({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const kept = useRef(false);
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const show = (value: boolean, ms = 0) => {
    clearTimeout(timer.current);
    if (ms) timer.current = setTimeout(() => setOpen(value), ms);
    else setOpen(value);
  };
  const close = () => { kept.current = false; show(false); };
  useEffect(() => () => clearTimeout(timer.current), []);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      if (!button.current || !card.current) return;
      const spot = placeCard(button.current.getBoundingClientRect(), { width: card.current.offsetWidth, height: card.current.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
      card.current.style.left = `${spot.left}px`;
      card.current.style.top = `${spot.top}px`;
      card.current.style.visibility = "visible";
    };
    place();
    const shut = () => { kept.current = false; setOpen(false); };
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!button.current?.contains(target) && !card.current?.contains(target)) shut();
    };
    window.addEventListener("resize", place);
    window.addEventListener("scroll", shut, true);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", shut, true);
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={button}
        type="button"
        data-help-tip=""
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onPointerEnter={(event) => { if (event.pointerType !== "touch") show(true, HOVER_OPEN_DELAY_MS); }}
        onPointerLeave={(event) => { if (event.pointerType !== "touch" && !kept.current) show(false, HOVER_CLOSE_GRACE_MS); }}
        onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) show(true); }}
        onBlur={close}
        onClick={() => { kept.current = !kept.current; show(kept.current); }}
        onKeyDown={(event) => { if (event.key === "Escape" && open) { event.stopPropagation(); close(); } }}
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-ink-tertiary hover:bg-ink/[0.06] hover:text-ink touch:size-10"
      >
        <CircleHelp size={16} aria-hidden="true" />
      </button>
      {open && createPortal(
        <div
          ref={card}
          id={id}
          role="tooltip"
          className="popover-surface fixed z-50 flex w-[min(20rem,calc(100vw-1rem))] flex-col gap-2 rounded-xl border border-hairline/50 bg-menu p-3 text-start text-[13px] leading-[18px] text-ink"
          style={{ left: 0, top: 0, visibility: "hidden" }}
          onPointerEnter={() => clearTimeout(timer.current)}
          onPointerLeave={(event) => { if (event.pointerType !== "touch" && !kept.current) show(false, HOVER_CLOSE_GRACE_MS); }}
        >
          {children}
        </div>,
        document.body,
      )}
    </>
  );
}
