// Read before main.tsx's first-paint writes: applySkin stamps omini-skin on every boot.
const PRIOR_RUN_KEYS = ["omini-skin", "omini-installed", "omini-email-gate", "omini-drafts", "omini-show-threads"];

export function hasPriorRun(store: Pick<Storage, "getItem"> | undefined): boolean {
  try {
    return PRIOR_RUN_KEYS.some((key) => store?.getItem(key) != null);
  } catch {
    return false;
  }
}
