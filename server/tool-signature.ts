/** One tool as a line of a dispatcher's description: `name(arg, optional?): first sentence of its description`. */
export function toolSignatureLine(name: string, tool: { description?: string; inputSchema?: unknown }, summaryChars: number): string {
  return `${name}(${toolArguments(tool.inputSchema)}): ${toolSummary(tool.description, summaryChars)}`;
}

/** A schema's top-level arguments, an optional one marked with ?. */
export function toolArguments(inputSchema: unknown): string {
  const schema = (inputSchema ?? {}) as { properties?: Record<string, unknown>; required?: unknown };
  const required = new Set(Array.isArray(schema.required) ? schema.required.filter((key): key is string => typeof key === "string") : []);
  return Object.keys(schema.properties ?? {}).map((key) => (required.has(key) ? key : `${key}?`)).join(", ");
}

/** A description's first sentence, cut at a word within `maxChars`. */
export function toolSummary(description: string | undefined, maxChars: number): string {
  const first = (description ?? "").split(/(?<=[.:])\s/u)[0]!.replace(/[.:]$/u, "");
  if (first.length <= maxChars) return first;
  const cut = first.slice(0, maxChars);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;(]+$/u, "")}…`;
}
