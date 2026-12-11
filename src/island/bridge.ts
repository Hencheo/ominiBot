// OminiBot: a ponte da ilha dinâmica (electron/preload.cjs, chave `island`).
import type { IslandAction, IslandPresentation } from "./presentation";

export interface IslandPreference {
  version: number;
  enabled: boolean;
  idleVisible: boolean;
  additionalDisplaysEnabled: boolean;
  widthPercent: number;
  heightPercent: number;
}

export const ISLAND_SIZE_LIMITS = { width: { min: 20, max: 130, step: 5 }, height: { min: 75, max: 125, step: 5 } } as const;

export interface IslandBridge {
  getPresentation(): Promise<IslandPresentation | null>;
  getPreference(): Promise<IslandPreference | null>;
  setPreference(preference: Partial<IslandPreference>): Promise<IslandPreference | null>;
  setInteractive(state: { interactive: boolean; keyboard?: boolean }): Promise<boolean>;
  performAction(action: IslandAction): Promise<boolean>;
  publish(presentation: IslandPresentation): void;
  mainReady(): void;
  actionResult(id: number, ok: boolean): void;
  onPresentation(cb: (presentation: IslandPresentation) => void): () => void;
  onPreference(cb: (preference: IslandPreference) => void): () => void;
  onAction(cb: (request: { id: number; action: IslandAction }) => void): () => void;
  onBlur(cb: () => void): () => void;
}

export const islandBridge = (): IslandBridge | null => (typeof window !== "undefined" ? window.omini?.island ?? null : null);
