import { mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

import { writeFileAtomic } from "../atomic.ts";
import { isPonytailMode, type PonytailMode } from "../../shared/ponytail.ts";

export interface PonytailThreadModes {
  get(threadId: string): PonytailMode | undefined;
  set(threadId: string, mode: PonytailMode): void;
  forget(threadId: string): void;
}

/** Each conversation's `/ponytail` choice, by thread id, in one JSON file. */
export function ponytailThreadModesFile(path: string): PonytailThreadModes {
  let modes: Record<string, PonytailMode> | null = null;
  const load = (): Record<string, PonytailMode> => {
    if (modes) return modes;
    modes = {};
    try {
      const raw = JSON.parse(readFileSync(path, "utf8")) as unknown;
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        for (const [threadId, mode] of Object.entries(raw)) if (isPonytailMode(mode)) modes[threadId] = mode;
      }
    } catch {}
    return modes;
  };
  const save = () => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileAtomic(path, JSON.stringify(load()));
  };
  return {
    get: (threadId) => load()[threadId],
    set: (threadId, mode) => {
      load()[threadId] = mode;
      save();
    },
    forget: (threadId) => {
      if (!Object.hasOwn(load(), threadId)) return;
      delete load()[threadId];
      save();
    },
  };
}
