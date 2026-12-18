import type { ToolCallContext, ToolCallResult } from "./agents-call.ts";
import type { Json } from "./agents-client.ts";

/** Listed only in the conversation of a request from the Rules area (OMINI_RULE_REQUEST); the server checks again. */
export const INSTALL_RULES_TOOL = "install_rules";

export async function callInstallRulesTool(args: Json, context: Pick<ToolCallContext, "client">): Promise<ToolCallResult> {
  const { ok, body } = await context.client.apiResponse("/api/internal/rule-install", { method: "POST", body: JSON.stringify(args) });
  return ok ? { text: String(body.text ?? "") } : { text: String(body.error ?? "The rules could not be installed. Try again shortly."), isError: true };
}

const example = (description: string) => ({
  type: "object", additionalProperties: false, description,
  properties: { command: { type: "string" }, file: { type: "string" }, content: { type: "string" } },
});

export const INSTALL_RULES_TOOL_DEFINITION = {
  name: INSTALL_RULES_TOOL,
  description: "Deliver this request's rules. OminiBot checks each action of the bots against the code rules, tries your two examples first, and installs nothing if one fails.",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      rules: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            title: { type: "string", description: "The rule in one plain sentence, up to 120 characters." },
            on: { type: "string", enum: ["command", "path", "content"], description: "command: a terminal command. path: the file being created or edited. content: the text written into it." },
            files: { type: "array", items: { type: "string" }, description: 'path and content only: limit to these, e.g. "Contracts" (folder or file) or "*.sql".' },
            tests: {
              type: "array",
              maxItems: 4,
              description: "The rule applies when all are true. May be empty for path with files.",
              items: {
                type: "object",
                additionalProperties: false,
                properties: {
                  is: { type: "string", enum: ["any", "all", "none", "regex"], description: "any, all or none of words present; none on content reads the whole resulting file." },
                  words: { type: "array", items: { type: "string" }, description: "Whole words or phrases, any case; / and \\ are the same." },
                  pattern: { type: "string", description: "For regex: up to 200 characters, any case, no lookaround, back-references or nested repetition." },
                },
                required: ["is"],
              },
            },
            effect: { type: "string", enum: ["block", "warn"], description: "block (default) stops the action. warn only tells the bot: for rules with fair exceptions." },
            caught: example("An action the rule must catch: command, or file and, for content, content."),
            allowed: example("A similar, legitimate action it must let through."),
          },
          required: ["title", "on", "tests", "caught", "allowed"],
        },
      },
      reminders: { type: "array", maxItems: 12, items: { type: "string" }, description: "Up to 160 characters each." },
      ignored: {
        type: "array",
        items: { type: "object", additionalProperties: false, properties: { text: { type: "string" }, why: { type: "string" } }, required: ["text", "why"] },
      },
      bots: { type: "array", items: { type: "string" }, description: "Only names the person typed." },
    },
  },
};
