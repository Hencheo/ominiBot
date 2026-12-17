/** How hard a bot holds to the ponytail rules (build the least code that works). Absent or null on a bot: "full" where
 * the turn has a shell or file editing, "off" elsewhere. */
export const PONYTAIL_MODES = ["off", "lite", "full", "ultra"] as const;
export type PonytailMode = (typeof PONYTAIL_MODES)[number];

export function isPonytailMode(value: unknown): value is PonytailMode {
  return typeof value === "string" && (PONYTAIL_MODES as readonly string[]).includes(value);
}
