import { TOOL_BRIDGE_ENV } from "./agents-bridge.ts";
import { TOOL_LIMIT_ENV } from "../tool-count-limit.ts";
import { TOOL_SCHEMA_PROFILE_ENV } from "../tool-schema-profile.ts";
import { DEFER_TOOLS_ENV } from "./agents-claude-defer.ts";

/** The settings the harness gives the agents MCP server, and the only ones a request may carry over HTTP. */
export const AGENTS_MCP_ENV = ["OMINI_BOT_ID", "OMINI_THREAD_ID", "OMINI_EXTERNAL_RUNTIME", "OMINI_CHIEF_OF_STAFF",
  "OMINI_SKILL_AUTHORING_ENABLED", "OMINI_SKILL_BURGER", "OMINI_MEMORY_ENABLED", "OMINI_SHARED_COMPUTERS_ENABLED", "OMINI_CLOUD_HOME", "OMINI_VOICE_NOTES",
  "OMINI_X_RESEARCH", "OMINI_RESEARCH", "OMINI_TEAM_PEOPLE", "OMINI_TEAM_BOARD", "OMINI_OMINIBOT", "OMINI_COMPUTER_SELECTION", "OMINI_ROOM", "OMINI_RULE_REQUEST", "OMINI_IMAGE_GENERATION", "OMINI_MEETINGS", "OMINI_APP_HOSTING", "OMINI_TOOLS_OFF", "OMINI_LOCAL_VM", TOOL_BRIDGE_ENV, TOOL_LIMIT_ENV,
  // The engine's schema profile: the URL form carries it as the stdio proxy's environment does.
  TOOL_SCHEMA_PROFILE_ENV,
  // Claude's deferred catalog: the URL form carries it as the stdio proxy's environment does.
  DEFER_TOOLS_ENV] as const;
