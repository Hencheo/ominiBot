// The small picture of each running browser that the Computer screen's grid polls: at most one capture a second per
// browser and tab in front, between a working bot's steps too; the last good picture stands in while a capture is refused
// (during a step, while a person holds the browser or a secret is on the page).
import type { BrowserThumbnail } from "../../shared/browser-thumbnail.ts";

export const THUMBNAIL_MAX_AGE_MS = 1_000;

export interface ThumbnailState {
  tab: string;
  tabs: number;
  title: string;
  url: string;
  busy: boolean;
}

export interface ThumbnailSource {
  /** The browser of `session` as it runs now, or null when it does not run. */
  state(session: string): ThumbnailState | null;
  /** A JPEG of the tab in front; throws when the browser may not be pictured now. */
  capture(session: string): Promise<{ png: string }>;
}

type Picture = { tab: string; image: string; at: number };

export class ThumbnailCache {
  readonly #source: ThumbnailSource;
  readonly #now: () => number;
  readonly #maxAgeMs: number;
  readonly #pictures = new Map<string, Picture>();
  readonly #taking = new Map<string, Promise<Picture | null>>();

  constructor(source: ThumbnailSource, { now = Date.now, maxAgeMs = THUMBNAIL_MAX_AGE_MS }: { now?: () => number; maxAgeMs?: number } = {}) {
    this.#source = source;
    this.#now = now;
    this.#maxAgeMs = maxAgeMs;
  }

  async get(session: string, botId: string): Promise<BrowserThumbnail | null> {
    const state = this.#source.state(session);
    if (!state) {
      this.#pictures.delete(session);
      return null;
    }
    const last = this.#pictures.get(session) ?? null;
    const fresh = last && last.tab === state.tab && this.#now() - last.at < this.#maxAgeMs;
    const picture = fresh ? last : await this.#take(session, state.tab);
    const shown = picture ?? last;
    return {
      botId, tabs: state.tabs, title: state.title, url: state.url,
      image: shown?.image ?? null, at: shown?.at ?? null,
      busy: state.busy || (!fresh && picture === null),
    };
  }

  #take(session: string, tab: string): Promise<Picture | null> {
    const taking = this.#taking.get(session);
    if (taking) return taking;
    const taken = this.#source.capture(session).then(
      ({ png }) => {
        const picture = { tab, image: png, at: this.#now() };
        this.#pictures.set(session, picture);
        return picture;
      },
      () => null,
    ).finally(() => this.#taking.delete(session));
    this.#taking.set(session, taken);
    return taken;
  }
}
