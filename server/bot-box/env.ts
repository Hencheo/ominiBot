// The environment a boxed process gets: an allow-list, never the server's whole environment. The drivers already strip
// the workspace credentials and every OMINI_CLOUD_ setting before a spawn (server/config.ts stripWorkspaceCredentialEnv);
// this is the second gate, applied at the box boundary, so a name a driver forgot never reaches a bot's shell.

/** Names a bot's engine, its tools and the proxies OminiBot starts inside the box may read. */
export const BOX_ENV_NAMES: ReadonlySet<string> = new Set([
  "PATH", "HOME", "USER", "LOGNAME", "SHELL", "HOSTNAME", "PWD",
  "LANG", "LANGUAGE", "TZ", "TERM", "COLORTERM", "TMPDIR", "NO_COLOR", "FORCE_COLOR", "CI", "DEBUG",
  "NODE_ENV", "NODE_OPTIONS", "NODE_EXTRA_CA_CERTS", "NODE_USE_ENV_PROXY", "SSL_CERT_FILE", "SSL_CERT_DIR", "CURL_CA_BUNDLE",
  "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "no_proxy", "all_proxy",
  "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_RUNTIME_DIR", "DISPLAY", "WAYLAND_DISPLAY",
  "AGENT_BROWSER_EXECUTABLE_PATH", "BROWSER", "BASH_MAX_TIMEOUT_MS", "ELECTRON_RUN_AS_NODE", "PYTHONUNBUFFERED", "PYTHONDONTWRITEBYTECODE",
  "GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL",
  // Antigravity's native CLI keeps each profile's Google sign-in in that profile's own file only while this is set
  // (server/drivers/antigravity-acp.ts sets a fixed value); without it, it waits on an OS keyring the box does not have.
  "SSH_CONNECTION",
]);

/** The one SSH_CONNECTION value a box may see (server/drivers/antigravity-acp.ts starts the native CLI with it). */
export const BOX_SSH_CONNECTION = "127.0.0.1 0 127.0.0.1 0";

/** OminiBot's own variables a boxed process reads: what the harness sets for a bot's engine, its hooks and the MCP
 * proxies it starts. Security: no other `OMINI_` name passes, whatever the operator set on the server (an SMTP URL, a
 * token); env.test.ts lists every `OMINI_` name the server knows, so a new one needs a decision. */
export const BOX_ENV_OMINI_NAMES: ReadonlySet<string> = new Set([
  "OMINI_HARNESS_URL", "OMINI_BOT_ID", "OMINI_THREAD_ID", "OMINI_COMMS_TOKEN", "OMINI_EXTERNAL_RUNTIME",
  "OMINI_CHIEF_OF_STAFF", "OMINI_OMINIBOT", "OMINI_SKILL_AUTHORING_ENABLED", "OMINI_SKILL_BURGER", "OMINI_MEMORY_ENABLED", "OMINI_SHARED_COMPUTERS_ENABLED",
  "OMINI_VOICE_NOTES", "OMINI_X_RESEARCH", "OMINI_RESEARCH", "OMINI_TEAM_PEOPLE", "OMINI_TEAM_BOARD", "OMINI_COMPUTER_SELECTION", "OMINI_ROOM", "OMINI_RULE_REQUEST",
  "OMINI_IMAGE_GENERATION", "OMINI_MEETINGS", "OMINI_APP_HOSTING", "OMINI_TOOLS_OFF", "OMINI_LOCAL_VM", "OMINI_AGENTS_TOOL_BRIDGE", "OMINI_AGENTS_DEFER_TOOLS", "OMINI_TOOL_LIMIT", "OMINI_TOOL_SCHEMA_PROFILE",
  "OMINI_TOOL_LIST_SHARE", "OMINI_TOOL_LIST_RECORD", "OMINI_MCP_TEXT_ONLY",
  "OMINI_MCP_CONFIG", "OMINI_MCP_RESTART", "OMINI_MCP_RESULT_BUDGET",
  "OMINI_HOOK_URL", "OMINI_HOOK_TOKEN_FILE", "OMINI_HOOK_TIMEOUT_MS", "OMINI_RULES_FILE", "OMINI_PERMISSION_TOOL_SCOPE",
  "OMINI_CONNECTOR_UPSTREAM_URL", "OMINI_CONNECTOR_UPSTREAM_HEADERS", "OMINI_CONNECTOR_TOKEN", "OMINI_CONNECTOR_ALLOWED_TOOLS",
  "OMINI_CONNECTOR_SERVICE_SLUGS", "OMINI_CONNECTOR_APP_TOOLS", "OMINI_CONNECTOR_APP_TOOL_NAMES",
  "OMINI_GATE_NAME", "OMINI_GATE_UPSTREAM", "OMINI_GATE_BUDGET", "OMINI_GATE_SPILL_DIR", "OMINI_GATE_SPILL_HINT", "OMINI_GATE_TOOL_SCOPE",
  "OMINI_GATE_DIRECTORY", "OMINI_GATE_APPS", "OMINI_REMOTE_MCP_SERVER", "OMINI_REMOTE_MCP_DIRECTORY", "OMINI_REMOTE_MCP_APPS",
  "OMINI_CONTROL_URL", "OMINI_CONTROL_TOKEN", "OMINI_COMPUTER_JOURNAL", "OMINI_CUA_ARGS", "OMINI_CUA_COMMAND", "OMINI_CUA_PLATFORM", "OMINI_HOST_FILES",
  "OMINI_PHONE_TOKEN", "OMINI_ADB_PATH", "OMINI_RESOURCES_PATH", "OMINI_CODEX_AUTH_SOCKET", "OMINI_CODEX_AUTH_SECRET",
  "OMINI_COPILOT_MCP_CONFIG", "OMINI_BROWSER_PROFILE", "OMINI_BOX_PROBE", "OMINI_EXTRA_PATH", "OMINI_TEST_SEALED_PATH",
]);
/** Families of the same, one variable per server or kind: a harness MCP server's token, a gated or remote server's config,
 * and a saved Skill Burger's inputs, which its shell steps read as OMINI_ARG_<NAME> (set per step, never from the server's own environment). */
export const BOX_ENV_OMINI_PREFIXES: readonly string[] = ["OMINI_MCP_TOKEN_", "OMINI_GATE_CONFIG_", "OMINI_REMOTE_MCP_CONFIG_", "OMINI_ARG_"];

/** Prefixes of the engines' own settings and keys (T0b replaces the keys with per-turn broker tokens). */
export const BOX_ENV_PREFIXES: readonly string[] = [
  "LC_", "OMINIBOT_", "NPM_CONFIG_", "npm_config_",
  "ANTHROPIC_", "CLAUDE_", "CODEX_", "OPENAI_", "OPENCODE_", "OPENROUTER_", "GEMINI_", "GOOGLE_", "GROK_", "XAI_",
  "MISTRAL_", "CEREBRAS_", "GROQ_", "GREENFERENCE_", "MODELGO_", "META_", "MINIMAX_", "KIMI_", "MOONSHOT_", "CURSOR_", "FACTORY_", "CLINE_", "HERMES_",
  "MUSE_", "PI_", "DWEB_", "UNSLOTH_", "FAKE_CLAUDE_", "MCP_", "ANTIGRAVITY_", "AGY_",
];

/** Never, whatever the allow-list says: the control plane's settings and secrets, and the server's own placement. The
 * CLI's session token and server address (server/headless/client.ts) too: nothing in a box reads them, and one an
 * operator set on the server would otherwise pass under the engines' OMINIBOT_ prefix. */
export const BOX_ENV_NEVER: ReadonlySet<string> = new Set([
  "OMINI_LICENSE_KEY", "OMINI_INSTALLATION_CREDENTIAL", "OMINI_LOOPBACK_TRUST", "OMINI_CLOUD_SECRETS_FD", "OMINI_CLOUD_CLOCK_FD",
  "OMINI_DATA_DIR", "OMINI_STATIC_DIR", "OMINI_DUCKDB_DIR", "OMINI_PORT", "OMINI_WEBHOOK_PORT",
  "OMINIBOT_TOKEN", "OMINIBOT_URL",
]);
export const BOX_ENV_NEVER_PREFIXES: readonly string[] = ["OMINI_CLOUD_"];

/** `allow` is what one spawn vouches for: the keys the person saved for its engine, under whatever name that engine reads
 * (NANO_GPT_API_KEY, OPENCODE_API_KEY). Security: it lifts the allow-list and `deny` for that process only, and never for
 * a name of OminiBot's own (`OMINI_`) or one on the never-list. */
export function boxEnvironmentAllows(name: string, deny: ReadonlySet<string> = new Set(), allow: ReadonlySet<string> = new Set()): boolean {
  if (BOX_ENV_NEVER.has(name) || BOX_ENV_NEVER_PREFIXES.some((prefix) => name.startsWith(prefix))) return false;
  if (allow.has(name) && !name.startsWith("OMINI_")) return true;
  if (deny.has(name)) return false;
  if (name.startsWith("OMINI_")) return BOX_ENV_OMINI_NAMES.has(name) || BOX_ENV_OMINI_PREFIXES.some((prefix) => name.startsWith(prefix));
  return BOX_ENV_NAMES.has(name) || BOX_ENV_PREFIXES.some((prefix) => name.startsWith(prefix));
}

/** The box's environment: the allowed names of `env` with a value, in a fresh object. `deny` adds names (the workspace
 * credentials) that are refused even when a prefix would allow them. */
export function boxEnvironment(
  env: Record<string, string | undefined>,
  deny: ReadonlySet<string> = new Set(),
  allow: ReadonlySet<string> = new Set(),
): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined || !boxEnvironmentAllows(name, deny, allow)) continue;
    // Security: only the fixed value an engine is started with passes, never the server's own SSH session (its addresses).
    if (name === "SSH_CONNECTION" && value !== BOX_SSH_CONNECTION) continue;
    kept[name] = value;
  }
  return kept;
}

/** The names of `env` that hold the value `instance` gave them: what the environment configured for one engine instance
 * (its saved keys) put in a spawn, for that spawn's `allowEnv`. */
export function instanceEnvNames(instance: Readonly<Record<string, string>>, env: Record<string, string | undefined>): string[] {
  return Object.keys(instance).filter((name) => env[name] !== undefined && env[name] === instance[name]);
}
