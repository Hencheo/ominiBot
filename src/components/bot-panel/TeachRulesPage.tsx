// OminiBot: a área do Chefe de Gabinete onde a pessoa escreve ou arrasta uma regra para os bots. O servidor cuida do
// pedido (server/rule-requests.ts); aqui só se escreve, escolhe para quem vale, e se vê o resultado.
import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { FileText, Lock, MessageSquareText, Paperclip, Undo2, X } from "lucide-react";

import { fileAttachmentFromFile, imageAttachmentFromFile, isImageFile, type FileAttachment, type ImageAttachment } from "@/lib/composer-attachments";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { useAdvancedMode } from "@/lib/interface-mode";
import { openThread, useStore, type Bot } from "@/state/store";
import { MAX_RULE_REQUEST_FILES, MAX_RULE_REQUEST_TEXT, type IgnoredPart, type RuleRequestWire } from "../../../shared/rule-requests";
import { BotAvatar } from "../Avatar";
import { useBotEditor } from "../bot-settings/BotEditorContext";
import { HelpTip } from "../HelpTip";
import { Block, ColRow, NoteRow } from "./rows";

type Targets = "ask" | "all" | string[];
type Attached = FileAttachment | ImageAttachment;

const POLL_MS = 2_000;
const SHOWN_REQUESTS = 5;
const helpParagraphs = (...lines: string[]) => lines.map((line) => <p key={line}>{line}</p>);

function Pick({ on, onClick, disabled, children }: { on: boolean; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full px-2.5 text-[13px] disabled:opacity-50 touch:min-h-10",
        on ? "bg-ink/[0.15] font-medium text-ink" : "bg-ink/[0.04] text-ink-secondary enabled:hover:bg-ink/[0.08] enabled:hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

/** Todos, ou um ou mais bots pelo rosto e nome; `ask` acrescenta "não sei". */
function BotTargets({ bots, value, onChange, ask, disabled }: { bots: readonly Bot[]; value: Targets; onChange: (value: Targets) => void; ask?: boolean; disabled?: boolean }) {
  const picked = Array.isArray(value) ? value : [];
  const toggle = (id: string) => {
    const next = picked.includes(id) ? picked.filter((one) => one !== id) : [...picked, id];
    onChange(next.length || !ask ? next : "ask");
  };
  return (
    <div role="group" aria-label={t("teachRules.who")} className="flex flex-wrap gap-1.5">
      {ask && <Pick on={value === "ask"} disabled={disabled} onClick={() => onChange("ask")}>{t("teachRules.who.ask")}</Pick>}
      <Pick on={value === "all"} disabled={disabled} onClick={() => onChange("all")}>{t("teachRules.who.all")}</Pick>
      {bots.map((bot) => (
        <Pick key={bot.id} on={picked.includes(bot.id)} disabled={disabled} onClick={() => toggle(bot.id)}>
          <span aria-hidden="true" className="flex shrink-0"><BotAvatar bot={bot} size={20} animated={false} label="" /></span>
          <span className="truncate">{bot.name}</span>
        </Pick>
      ))}
    </div>
  );
}

function whyText(why: IgnoredPart["why"]): string {
  if (typeof why === "string") return why;
  return t(why.code === "already" ? "teachRules.why.already" : "teachRules.why.full", { bot: why.bot });
}

function ResultList({ request }: { request: RuleRequestWire }) {
  const { locks, reminders, ignored } = request;
  const count = "text-[12px] text-ink-secondary";
  return (
    <ul className="flex flex-col gap-1.5 text-[13px] leading-[18px] text-ink">
      {locks.length > 0 && <li className={count}>{t("teachRules.result.locks", { count: locks.length })}</li>}
      {locks.map((lock, index) => (
        <li key={`lock-${index}`} className="flex gap-2">
          <Lock size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-secondary" />
          <span>{lock.title}{lock.warns && <span className="text-ink-secondary"> {t("teachRules.result.warns")}</span>}</span>
        </li>
      ))}
      {reminders.length > 0 && <li className={count}>{t("teachRules.result.reminders", { count: reminders.length })}</li>}
      {reminders.map((text, index) => (
        <li key={`reminder-${index}`} className="flex gap-2">
          <MessageSquareText size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-secondary" />
          <span>{text}</span>
        </li>
      ))}
      {ignored.length > 0 && <li className={count}>{t("teachRules.result.ignored", { count: ignored.length })}</li>}
      {ignored.map((part, index) => (
        <li key={`ignored-${index}`} className="ps-[22px] text-ink-secondary">{t("teachRules.result.ignoredPart", { text: part.text, why: whyText(part.why) })}</li>
      ))}
    </ul>
  );
}

function RequestRow({ request, bots, busy, onTargets, onUndo, onOpen }: {
  request: RuleRequestWire;
  bots: readonly Bot[];
  busy: boolean;
  onTargets: (targets: Targets) => void;
  onUndo: () => void;
  onOpen: () => void;
}) {
  const [targets, setTargets] = useState<Targets>([]);
  const { state, locks } = request;
  const name = request.text || request.files.join(", ");
  const loose = request.bots.filter((bot) => !bot.enforced);
  const installed = state === "done" && (locks.length > 0 || request.reminders.length > 0);
  const waiting = state === "reading" || state === "stopped";
  return (
    <ColRow data-panel-row={`rule-request:${state}`}>
      <p role="status" className={cn("text-[14px] font-medium", state === "stopped" ? "text-warning" : "text-ink")}>
        {t(state === "done" && !installed ? "teachRules.state.nothing" : `teachRules.state.${state}`)}
      </p>
      <p className="-mt-1.5 line-clamp-2 text-[13px] leading-[18px] text-ink-secondary" title={name}>{name}</p>
      {installed && <p className="text-[13px] text-ink-secondary">{t("teachRules.result.bots", { bots: request.bots.map((bot) => bot.name).join(", ") })}</p>}
      {(state === "done" || state === "choose") && <ResultList request={request} />}
      {installed && locks.length > 0 && loose.length > 0 && (
        <p role="note" className="text-[13px] text-warning">{t("teachRules.result.loose", { bots: loose.map((bot) => bot.name).join(", ") })}</p>
      )}
      {state === "choose" && (
        <>
          <p className="text-[13px] text-ink">{t("teachRules.choose")}</p>
          <BotTargets bots={bots} value={targets} onChange={setTargets} disabled={busy} />
        </>
      )}
      {(waiting || installed || state === "choose") && <div className="flex flex-wrap items-center justify-end gap-2">
        {waiting && <button type="button" onClick={onOpen} className="ui-button ui-button-md">{t("teachRules.openChat")}</button>}
        {(waiting || state === "choose") && <button type="button" data-panel-action="rule-drop" disabled={busy} onClick={onUndo} className="ui-button ui-button-md">{t("teachRules.drop")}</button>}
        {state === "choose" && (
          <button type="button" data-panel-action="rule-targets" disabled={busy || targets.length === 0} onClick={() => onTargets(targets)} className="ui-button ui-button-md ui-button-primary">{t("teachRules.deliver")}</button>
        )}
        {installed && (
          <>
            <button type="button" data-panel-action="rule-undo" disabled={busy} onClick={onUndo} className="ui-button ui-button-md"><Undo2 size={14} aria-hidden="true" />{t("teachRules.undo")}</button>
            <span className="-me-1 flex"><HelpTip label={t("teachRules.undo.helpLabel")}>{helpParagraphs(t("teachRules.undo.help"))}</HelpTip></span>
          </>
        )}
      </div>}
    </ColRow>
  );
}

export function TeachRulesPage({ bot }: { bot: Bot }) {
  const { request: api } = useBotEditor();
  const { state, dispatch } = useStore();
  const advanced = useAdvancedMode();
  const bots = state.bots.filter((one) => !one.hidden);
  const [requests, setRequests] = useState<RuleRequestWire[] | null>(null);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<Attached[]>([]);
  const [targets, setTargets] = useState<Targets>("ask");
  const [adding, setAdding] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const base = `/api/bots/${bot.id}/rule-requests`;

  const load = useCallback(async () => {
    try {
      setRequests((await api<{ requests: RuleRequestWire[] }>(base)).requests);
    } catch {
      setRequests((now) => now ?? []);
      setError(t("teachRules.error.load"));
    }
  }, [api, base]);
  useEffect(() => { void load(); }, [load]);
  const open = requests?.some((request) => request.state === "reading" || request.state === "stopped") ?? false;
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [open, load]);

  const act = async (path: string, body: object, failed: string): Promise<boolean> => {
    setBusy(true);
    setError("");
    try {
      const { request } = await api<{ request: RuleRequestWire }>(`${base}${path}`, { method: "POST", body: JSON.stringify(body) });
      setRequests((now) => [request, ...(now ?? []).filter((one) => one.id !== request.id)].sort((a, b) => b.createdAt - a.createdAt));
      return true;
    } catch {
      setError(failed);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (list: readonly File[]) => {
    const room = Math.max(0, MAX_RULE_REQUEST_FILES - files.length);
    setError(list.length > room ? t("teachRules.error.files", { count: MAX_RULE_REQUEST_FILES }) : "");
    for (const file of list.slice(0, room)) {
      setAdding((count) => count + 1);
      try {
        const saved = isImageFile(file) ? await imageAttachmentFromFile(file) : await fileAttachmentFromFile(file, true);
        if (!saved) throw new Error("not saved");
        setFiles((now) => [...now, saved]);
      } catch {
        setError(t("teachRules.error.file", { name: file.name }));
      } finally {
        setAdding((count) => count - 1);
      }
    }
  };

  const send = async () => {
    const words = text.trim();
    const sent = await act("", {
      text: words, targets, title: t("teachRules.threadTitle", { text: words || files[0]?.name || "" }),
      files: files.map(({ path, name, kind }) => ({ path, name, kind })),
    }, t("teachRules.error.send"));
    if (!sent) return;
    setText("");
    setFiles([]);
    setTargets("ask");
  };

  // O campo da conversa também ouve arquivos soltos na janela: o que cai aqui não pode chegar lá.
  const drag = (over: boolean) => (event: DragEvent) => {
    if (![...event.dataTransfer.types].includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    setDragging(over);
  };
  const shown = all ? requests ?? [] : (requests ?? []).slice(0, SHOWN_REQUESTS);
  const empty = !text.trim() && files.length === 0;

  return (
    <div data-own-file-drop="" className={advanced ? "flex flex-col gap-4" : undefined} onDragEnter={drag(true)} onDragOver={drag(true)} onDragLeave={drag(false)} onDrop={(event) => { drag(false)(event); void add([...event.dataTransfer.files]); }}>
      <Block anchor="teach-rule" title={t("teachRules.write")} hint={t("teachRules.intro")}
        help={<HelpTip label={t("teachRules.helpLabel")}>{helpParagraphs(t("teachRules.help.1"), t("teachRules.help.2"), t("teachRules.help.3"))}</HelpTip>}>
        <ColRow>
          <textarea
            value={text}
            rows={4}
            maxLength={MAX_RULE_REQUEST_TEXT}
            aria-label={t("teachRules.write")}
            placeholder={t("teachRules.placeholder")}
            onChange={(event) => setText(event.target.value)}
            className="w-full resize-none rounded-lg border border-hairline/40 bg-inset px-3 py-2.5 text-[14px] leading-5 text-ink outline-none placeholder:text-ink-secondary focus:border-accent-border"
          />
          <button
            type="button"
            data-panel-action="rule-file"
            onClick={() => input.current?.click()}
            className={cn("flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-dashed px-3 text-[13px]", dragging ? "border-accent-border bg-ink/[0.06] text-ink" : "border-hairline text-ink-secondary hover:bg-ink/[0.03] hover:text-ink")}
          >
            <Paperclip size={14} aria-hidden="true" className="shrink-0" />
            {t(adding > 0 ? "teachRules.adding" : dragging ? "teachRules.dropNow" : "teachRules.dropHint")}
          </button>
          <input ref={input} type="file" multiple hidden onChange={(event) => { void add([...event.target.files ?? []]); event.target.value = ""; }} />
          {files.map((file) => (
            <div key={file.id} className="flex items-center gap-2 text-[13px] text-ink">
              <FileText size={14} aria-hidden="true" className="shrink-0 text-ink-secondary" />
              <span className="min-w-0 flex-1 truncate" title={file.name}>{file.name}</span>
              <button type="button" aria-label={t("teachRules.removeFile", { name: file.name })} onClick={() => setFiles((now) => now.filter((one) => one.id !== file.id))} className="flex size-6 items-center justify-center rounded-lg text-ink-tertiary hover:bg-ink/[0.06] hover:text-ink touch:size-10"><X size={14} aria-hidden="true" /></button>
            </div>
          ))}
        </ColRow>
        <ColRow>
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 text-[14px] font-medium text-ink">{t("teachRules.who")}</span>
            <span className="-me-1 flex"><HelpTip label={t("teachRules.who.helpLabel")}>{helpParagraphs(t("teachRules.who.help.1"), t("teachRules.who.help.2"))}</HelpTip></span>
          </div>
          <BotTargets ask bots={bots} value={targets} onChange={setTargets} disabled={busy} />
          <button type="button" data-panel-action="teach-rule" disabled={busy || adding > 0 || empty} onClick={() => void send()} className="ui-button ui-button-lg ui-button-primary">{t(busy ? "teachRules.sending" : "teachRules.send")}</button>
        </ColRow>
      </Block>
      {error && <Block><div role="alert"><NoteRow tone="warn">{error}</NoteRow></div></Block>}
      <Block anchor="rule-kinds" title={t("teachRules.kinds")}>
        <ColRow>
          {([["lock", Lock], ["reminder", MessageSquareText]] as const).map(([kind, Icon]) => (
            <div key={kind} className="flex items-center gap-2 text-[13px] leading-[18px] text-ink">
              <Icon size={14} aria-hidden="true" className="shrink-0 text-ink-secondary" />
              <span className="min-w-0 flex-1">{t(`teachRules.${kind}`)}</span>
              <span className="-me-1 flex"><HelpTip label={t(`teachRules.${kind}.helpLabel`)}>{helpParagraphs(t(`teachRules.${kind}.help.1`), t(`teachRules.${kind}.help.2`))}</HelpTip></span>
            </div>
          ))}
        </ColRow>
      </Block>
      <Block title={t("teachRules.sent")} anchor="rule-requests">
        {requests === null && <NoteRow>{t("teachRules.loading")}</NoteRow>}
        {requests?.length === 0 && <NoteRow>{t("teachRules.empty")}</NoteRow>}
        {shown.map((request) => (
          <RequestRow
            key={request.id}
            request={request}
            bots={bots}
            busy={busy}
            onTargets={(picked) => void act(`/${request.id}/targets`, { targets: picked }, t("teachRules.error.choose"))}
            onUndo={() => void act(`/${request.id}/undo`, {}, t("teachRules.error.undo"))}
            onOpen={() => openThread(dispatch, { botId: bot.id, threadId: request.threadId }, state, false)}
          />
        ))}
      </Block>
      {!all && (requests?.length ?? 0) > SHOWN_REQUESTS && <button type="button" onClick={() => setAll(true)} className="ui-button mt-2">{t("teachRules.more")}</button>}
    </div>
  );
}
