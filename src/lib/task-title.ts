import { cleanThreadTitle } from "../../shared/thread-title";
import { SHARED_CHAT_TITLE } from "../../shared/wire";
import { t } from "./i18n";

const UNTITLED = new Set(["", "New thread", "work"]);

/** Localize the factory title while preserving titles chosen by the user. */
export function localizedTaskTitle(title: string): string {
  if (title === SHARED_CHAT_TITLE) return t("task.sharedChat");
  const clean = cleanThreadTitle(title);
  return UNTITLED.has(clean) ? t("task.untitledChat") : clean;
}
