const HANDED_PREFIX = /^@[^·]{1,80} · /;
const HANDED_TITLE_MAX = 60;

export function withoutHandedPrefix(title: string): string {
  return title.replace(HANDED_PREFIX, "");
}

export function cleanThreadTitle(title: string): string {
  return withoutHandedPrefix(title.trim()).replace(/^[#@\s]+/, "").trim();
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1), space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export function handedThreadTitle(brief: string, from: string): string {
  return clip(cleanThreadTitle(brief.replace(/\s+/g, " ")), HANDED_TITLE_MAX) || `From ${from}`;
}
