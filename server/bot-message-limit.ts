export const BOT_MESSAGE_MAX = 1_500;

/** config.json `botMessageMax`: absent is the default, 0 is no limit. */
export function botMessageMax(configured: number | undefined): number {
  return configured ?? BOT_MESSAGE_MAX;
}

/** Why one bot's message to another is refused for its length; undefined when it fits. */
export function botMessageRefusal(message: string, max: number, tool: string): string | undefined {
  if (max <= 0 || message.length <= max) return undefined;
  return `${tool}: this message has ${message.length} characters, over the ${max}-character limit for messages between bots, so nothing was sent. `
    + "Summarize it and call again: result first, no introduction, no repeating the request, no pleasantries; keep exact paths, numbers and names. "
    + "Files, paths and links go by reference: name them instead of pasting their contents.";
}

/** Fixed lines for the coordination section, so they ride the cached half of the prompt. */
export function botToBotStylePrompt(max: number): string {
  return [
    "",
    "Messages to other bots (coordinate_bots, post_to_thread, the reply that answers a teammate's hand-off) are lean; with the person you talk as usual:",
    "- Result or request first. No introduction, no repeating what they asked, no thanks or pleasantries.",
    "- Exact paths, numbers, names and ids; files, paths and links by reference, never pasted.",
    "- Cut only the filler, never information the other bot needs to act.",
    max > 0 ? `- A message over ${max} characters is refused: summarize and send again.` : "",
  ].filter((line, index) => index === 0 || line).join("\n");
}
