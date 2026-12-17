import { useSyncExternalStore } from "react";

import { useAdvancedMode } from "./interface-mode";

export type ThreadPlace = "tabs" | "sidebar";

export const THREAD_PLACE_KEY = "omini-thread-place";
export const DEFAULT_THREAD_PLACE: ThreadPlace = "sidebar";

let sessionChoice: ThreadPlace | undefined;
const listeners = new Set<() => void>();

function storage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

const isPlace = (value: unknown): value is ThreadPlace => value === "tabs" || value === "sidebar";

function storedPlace(): ThreadPlace | undefined {
  try {
    const value = storage()?.getItem(THREAD_PLACE_KEY);
    return isPlace(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function threadPlace(): ThreadPlace {
  return sessionChoice ?? storedPlace() ?? DEFAULT_THREAD_PLACE;
}

function notify() {
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  if (event.key !== THREAD_PLACE_KEY && event.key !== null) return;
  if (event.storageArea && event.storageArea !== storage()) return;
  sessionChoice = undefined;
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1 && typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

export function setThreadPlace(place: ThreadPlace): void {
  sessionChoice = place;
  try {
    storage()?.setItem(THREAD_PLACE_KEY, place);
  } catch {
  }
  notify();
}

/** A window with no choice of its own starts from its place's `features.threadTabs`. */
export function adoptThreadTabsSwitch(features: { threadTabs?: boolean } | null | undefined): void {
  if (sessionChoice !== undefined || storedPlace() !== undefined) return;
  if (typeof features?.threadTabs !== "boolean") return;
  setThreadPlace(features.threadTabs ? "tabs" : "sidebar");
}

export function useThreadPlace(): ThreadPlace {
  return useSyncExternalStore(subscribe, threadPlace, () => DEFAULT_THREAD_PLACE);
}

export function useThreadTabs(): boolean {
  return useThreadPlace() === "tabs";
}

/** Whether Advanced mode's sidebar lists each bot's threads under it. */
export function useShowThreads(): boolean {
  const place = useThreadPlace();
  return useAdvancedMode() && place === "sidebar";
}
