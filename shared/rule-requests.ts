// OminiBot: o que a área "Ensinar uma regra aos bots" do Chefe de Gabinete recebe do servidor.

/** reading: o Chefe está lendo. stopped: ele parou sem entregar. choose: falta escolher os bots. */
export type RuleRequestState = "reading" | "stopped" | "choose" | "done" | "undone";

export interface IgnoredPart {
  text: string;
  /** O motivo nas palavras do Chefe, ou o código de um motivo do próprio OminiBot. */
  why: string | { code: "already" | "full"; bot: string };
}

export interface RuleRequestWire {
  id: string;
  state: RuleRequestState;
  threadId: string;
  createdAt: number;
  /** O começo do que a pessoa escreveu. */
  text: string;
  files: string[];
  /** Regras de código instaladas, ou prontas para instalar em "choose". */
  locks: Array<{ title: string; warns?: true }>;
  reminders: string[];
  ignored: IgnoredPart[];
  /** `enforced` é false no bot cuja IA não aplica regras de código. */
  bots: Array<{ id: string; name: string; enforced: boolean }>;
}

export const MAX_RULE_REQUEST_TEXT = 20_000;
export const MAX_RULE_REQUEST_FILES = 10;
