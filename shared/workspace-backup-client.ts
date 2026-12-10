// Exact app-owned browser state that belongs in an encrypted full backup.
// Never include cookies, authentication tokens, connection caches or unknown keys.
export const WORKSPACE_BACKUP_CLIENT_KEYS = [
  "omini-drafts",
  "omini-draft-attachments",
  "omini-draft-send-ids",
  "omini-draft-channel-modes",
  "omini-skin",
  "omini-show-threads",
  "omini-show-run-card",
  "omini-send-key",
  "omini-color-user-bubbles",
  "omini-chat-width",
  "ominibot.sidebarDensity",
  "ominibot.sidebarToolsLayout",
  "ominibot.sidebarCollapsedSections.v1",
  "ominibot.sidebarSectionOrder.v1",
  "omini-analytics-opt-out",
  "ominibot.remote-voice.v1",
] as const;

export type WorkspaceBackupClientState = Partial<Record<(typeof WORKSPACE_BACKUP_CLIENT_KEYS)[number], string>>;
