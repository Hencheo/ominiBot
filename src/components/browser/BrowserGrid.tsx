// The Computer screen's browser place: a small picture of every bot's running browser, and one bot's browser, large,
// once its picture is chosen. Polling follows openbot-upstream packages/ui/src/features/conversation/BrowserPreviewSidebar.tsx:
// often while something works, rarely while nothing does, never while the page is hidden.
import { Globe } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { BrowserThumbnail, BrowserThumbnails } from "../../../shared/browser-thumbnail";
import { BrowserPanel, type BrowserPage, type BrowserSignIn } from "../BrowserPanel";
import { BotAvatar } from "../Avatar";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { usePageVisible } from "@/lib/page-visible";
import { api, useStore, type Bot } from "@/state/store";

export type { BrowserSignIn };

export const ACTIVE_POLL_MS = 3_000;
export const IDLE_POLL_MS = 10_000;

/** Pictures of the running browsers of `bots`, fetched while `visible`: every 3 s while one is in use, else every 10 s. */
export function useBrowserThumbnails(bots: readonly Bot[], visible: boolean): { browsers: BrowserThumbnail[] | null; failed: boolean; retry: () => void } {
  const [browsers, setBrowsers] = useState<BrowserThumbnail[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const ids = bots.map((bot) => bot.id).join(",");
  const working = bots.some((bot) => bot.busy === true);
  useEffect(() => {
    if (!visible || !ids) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      let inUse = working;
      try {
        const answer = await api<BrowserThumbnails>(`/api/browser/thumbnails?bots=${encodeURIComponent(ids)}`, { background: true });
        if (disposed) return;
        setBrowsers(answer.browsers);
        setFailed(false);
        inUse ||= answer.browsers.some((browser) => browser.busy);
      } catch {
        if (!disposed) setFailed(true);
      }
      if (!disposed) timer = setTimeout(() => void refresh(), inUse ? ACTIVE_POLL_MS : IDLE_POLL_MS);
    };
    void refresh();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [ids, visible, attempt, working]);
  return { browsers: ids ? browsers : [], failed, retry: () => setAttempt((value) => value + 1) };
}

function BrowserCard({ bot, browser, onOpen }: { bot: Bot; browser: BrowserThumbnail; onOpen: () => void }) {
  const tabs = browser.tabs === 1 ? t("browser.grid.tabsOne") : t("browser.grid.tabsMany", { count: browser.tabs });
  const title = browser.title || browser.url;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-label={t("browser.grid.open", { name: bot.name })}
        className="flex w-full flex-col gap-2 rounded-xl border border-hairline p-2 text-start transition-colors duration-120 hover:bg-ink/[0.06] active:bg-ink/[0.08] motion-reduce:transition-none"
      >
        <div className="relative aspect-[8/5] w-full overflow-hidden rounded-lg bg-inset">
          {browser.image
            ? <img src={`data:image/jpeg;base64,${browser.image}`} alt="" className="size-full object-cover object-top" draggable={false} />
            : <div className="flex size-full items-center justify-center gap-2 text-[12px] text-ink-tertiary"><Globe size={14} aria-hidden="true" />{t("browser.grid.noPicture")}</div>}
        </div>
        <div className="flex min-w-0 items-center gap-2 px-1">
          <BotAvatar bot={bot} size={20} />
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink" title={bot.name}>{bot.name}</span>
          {browser.busy && <span className="size-1.5 shrink-0 rounded-full bg-success" role="img" aria-label={t("browser.grid.working")} title={t("browser.grid.working")} />}
        </div>
        <div className="flex min-w-0 gap-1 px-1 text-[12px] text-ink-tertiary">
          <span className="shrink-0 tabular-nums">{tabs}</span>
          {title && <><span aria-hidden="true">·</span><span className="min-w-0 truncate" dir="auto" title={title}>{title}</span></>}
        </div>
      </button>
    </li>
  );
}

/** The other bots' running browsers over a large one, to go straight from one to another. */
function BrowserSwitcher({ current, onOpen }: { current: Bot; onOpen: (botId: string) => void }) {
  const { state } = useStore();
  const bots = useMemo(() => state.bots.filter((one) => one.browser !== false), [state.bots]);
  const { browsers } = useBrowserThumbnails(bots, usePageVisible());
  const running = new Map((browsers ?? []).map((browser) => [browser.botId, browser]));
  const shown = bots.filter((one) => one.id === current.id || running.has(one.id));
  if (shown.length < 2) return null;
  return (
    <div role="group" aria-label={t("browser.grid.label")} className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-hairline/40 px-2 py-1 [scrollbar-width:none]">
      {shown.map((one) => {
        const on = one.id === current.id, browser = running.get(one.id);
        return (
          <button key={one.id} type="button" aria-pressed={on} title={browser?.title || one.name} onClick={() => { if (!on) onOpen(one.id); }}
            className={cn("flex h-7 max-w-44 shrink-0 items-center gap-1.5 rounded-full px-2 text-[12px]", on ? "bg-ink/[0.12] font-medium text-ink" : "text-ink-secondary hover:bg-ink/[0.06] hover:text-ink")}>
            <BotAvatar bot={one} size={18} />
            <span className="truncate">{one.name}</span>
            {browser?.busy && <span className="size-1.5 shrink-0 rounded-full bg-success" role="img" aria-label={t("browser.grid.working")} />}
          </button>
        );
      })}
    </div>
  );
}

/** Every bot's running browser, one picture each; choosing one opens it. */
export function BrowserGrid({ bot, onOpen }: { bot: Bot; onOpen: (botId: string) => void }) {
  const { state } = useStore();
  const bots = useMemo(() => state.bots.filter((one) => one.browser !== false), [state.bots]);
  const visible = usePageVisible();
  const { browsers, failed, retry } = useBrowserThumbnails(bots, visible);
  const byId = useMemo(() => new Map(bots.map((one) => [one.id, one])), [bots]);
  const shown = (browsers ?? []).flatMap((browser) => {
    const owner = byId.get(browser.botId);
    return owner ? [{ owner, browser }] : [];
  });
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto" data-testid="browser-grid">
      {failed && (
        <div role="alert" className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger">
          <span>{t("browser.grid.loadFailed")}</span>
          <button type="button" className="shrink-0 underline" onClick={retry}>{t("browser.grid.retry")}</button>
        </div>
      )}
      {shown.length > 0 ? (
        <ul aria-label={t("browser.grid.label")} className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-3">
          {shown.map(({ owner, browser }) => <BrowserCard key={owner.id} bot={owner} browser={browser} onOpen={() => onOpen(owner.id)} />)}
        </ul>
      ) : browsers !== null && (
        <div className="flex flex-col items-center gap-3 rounded-xl bg-card px-6 py-8 text-center">
          <Globe size={22} className="text-ink-secondary" aria-hidden="true" />
          <p className="text-[13px] text-ink-secondary">{t("browser.grid.empty")}</p>
          <button type="button" className="ui-button ui-button-sm" onClick={() => onOpen(bot.id)}>{t("browser.grid.open", { name: bot.name })}</button>
        </div>
      )}
    </div>
  );
}

/**
 * The browser place of `bot`'s Computer screen. On the new engine it starts at every bot's browser in small; a sign-in
 * or a page this bot asks to show opens its own browser large at once.
 */
export function BrowserPlace({ bot, signIn, page }: { bot: Bot; signIn?: BrowserSignIn; page?: BrowserPage }) {
  const { state } = useStore();
  const engine = state.config?.browserEngine;
  const gridded = engine?.engine === "chrome" && engine.kind === "engine";
  const needsHelp = state.computerControl?.[bot.id]?.help?.place === "browser";
  const [opened, setOpened] = useState<string | null>(null);
  const signInNonce = signIn?.nonce;
  const pageNonce = page?.nonce;
  useEffect(() => { if (signInNonce !== undefined || pageNonce !== undefined || needsHelp) setOpened(bot.id); }, [bot.id, signInNonce, pageNonce, needsHelp]);
  const back = useCallback(() => setOpened(null), []);
  if (!gridded) return <BrowserPanel bot={bot} signIn={signIn} page={page} />;
  const chosen = opened ? state.bots.find((one) => one.id === opened && one.browser !== false) : null;
  if (chosen) {
    const own = chosen.id === bot.id;
    return <BrowserPanel key={chosen.id} bot={chosen} {...(own ? { signIn, page } : {})} startMaximized onBack={back} switcher={<BrowserSwitcher current={chosen} onOpen={setOpened} />} />;
  }
  return <BrowserGrid bot={bot} onOpen={setOpened} />;
}
