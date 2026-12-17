/** One bot's running browser as the Computer screen's grid shows it: GET /api/browser/thumbnails?bots=a,b answers these. */
export interface BrowserThumbnail {
  botId: string;
  /** Open tabs, the one in front included. */
  tabs: number;
  /** The tab in front. */
  title: string;
  url: string;
  /** A JPEG of the tab in front, base64; null until one was taken. */
  image: string | null;
  /** When `image` was taken, in ms since the epoch. */
  at: number | null;
  /** A bot or a person is using the browser now, so `image` may be older than a second. */
  busy: boolean;
}

export interface BrowserThumbnails {
  browsers: BrowserThumbnail[];
}
