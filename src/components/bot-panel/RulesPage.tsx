// OminiBot: página "Regras" do painel do bot. Regras prontas para ligar, desligar e editar, e regras próprias.
// O servidor guarda em DATA_DIR/bot-rules/<botId>.json; o hook PreToolUse do Claude aplica (server/hooks/omini-rules-hook.ts).
import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";

import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { useAdvancedMode } from "@/lib/interface-mode";
import type { Bot } from "@/state/store";
import { effectivePreset, emptyBotRules, ruleIds, type BotReminder, type BotRules, type CustomRule, type RulePreset } from "../../../shared/bot-rules";
import { useBotEditor } from "../bot-settings/BotEditorContext";
import { HelpTip } from "../HelpTip";
import { Block, buttonCls, ColRow, LinkRow, NoteRow, SwitchRow, TrashButton } from "./rows";

type Editing = { kind: "preset"; id: string } | { kind: "custom"; id: string | null };
interface Draft { title: string; words: string; message: string }

const fieldCls = "w-full rounded-lg border border-hairline bg-inset px-2.5 py-2 text-[13px] text-ink outline-none placeholder:text-ink-tertiary focus:border-accent-border";
const labelCls = "text-[12px] font-medium text-ink-secondary";
const smallButtonCls = "rounded-md px-2 py-1 text-[12px] text-ink-secondary hover:bg-ink/[0.05] hover:text-ink disabled:opacity-50";

const lines = (text: string) => text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

export function RulesPage({ bot }: { bot: Bot }) {
  const { request: api } = useBotEditor();
  const advanced = useAdvancedMode();
  const [rules, setRules] = useState<BotRules | null>(null);
  const [presets, setPresets] = useState<readonly RulePreset[]>([]);
  const [enforced, setEnforced] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [draft, setDraft] = useState<Draft>({ title: "", words: "", message: "" });

  useEffect(() => {
    let live = true;
    api<{ rules: BotRules; presets: RulePreset[]; enforced?: boolean }>(`/api/bots/${bot.id}/rules`)
      .then((result) => { if (live) { setRules(result.rules); setPresets(result.presets); setEnforced(result.enforced !== false); } })
      .catch(() => { if (live) { setRules(emptyBotRules()); setError(t("botPanel.rules.loadFailed")); } });
    return () => { live = false; };
  }, [api, bot.id]);

  const save = useCallback(async (next: BotRules) => {
    setSaving(true);
    setError("");
    try {
      const result = await api<{ rules: BotRules }>(`/api/bots/${bot.id}/rules`, { method: "PUT", body: JSON.stringify({ ...next, seen: rules ? ruleIds(rules) : [] }) });
      setRules(result.rules);
      return true;
    } catch {
      setError(t("botPanel.rules.saveFailed"));
      return false;
    } finally {
      setSaving(false);
    }
  }, [api, bot.id, rules]);

  if (!rules) return <Block><NoteRow>{t("botPanel.rules.loading")}</NoteRow></Block>;

  const presetState = (id: string) => rules.presets.find((rule) => rule.id === id);
  const withPreset = (id: string, change: (current: { id: string; enabled: boolean; words?: string[]; message?: string }) => { id: string; enabled: boolean; words?: string[]; message?: string } | null): BotRules => {
    const current = presetState(id) ?? { id, enabled: false };
    const changed = change(current);
    const others = rules.presets.filter((rule) => rule.id !== id);
    return { ...rules, presets: changed ? [...others, changed] : others };
  };

  const togglePreset = (preset: RulePreset) => void save(withPreset(preset.id, (current) => ({ ...current, enabled: !effectivePreset(rules, preset).enabled })));
  const toggleCustom = (rule: CustomRule) => void save({ ...rules, custom: rules.custom.map((item) => item.id === rule.id ? { ...item, enabled: !item.enabled } : item) });
  const removeCustom = (rule: CustomRule) => {
    if (!window.confirm(t("botPanel.rules.removeConfirm", { name: rule.title }))) return;
    void save({ ...rules, custom: rules.custom.filter((item) => item.id !== rule.id) });
  };

  const reminders = rules.reminders ?? [];
  const toggleReminder = (reminder: BotReminder) => void save({ ...rules, reminders: reminders.map((item) => item.id === reminder.id ? { ...item, enabled: !item.enabled } : item) });
  const removeReminder = (reminder: BotReminder) => {
    if (!window.confirm(t("botPanel.rules.removeConfirm", { name: reminder.text }))) return;
    void save({ ...rules, reminders: reminders.filter((item) => item.id !== reminder.id) });
  };

  const openPreset = (preset: RulePreset) => {
    const rule = effectivePreset(rules, preset);
    setDraft({ title: preset.title, words: rule.words.join("\n"), message: rule.message });
    setEditing({ kind: "preset", id: preset.id });
  };
  const openCustom = (rule: CustomRule | null) => {
    setDraft(rule ? { title: rule.title, words: rule.words.join("\n"), message: rule.message } : { title: "", words: "", message: "" });
    setEditing({ kind: "custom", id: rule?.id ?? null });
  };

  const submit = async () => {
    if (!editing) return;
    let next: BotRules;
    if (editing.kind === "preset") {
      const preset = presets.find((item) => item.id === editing.id);
      if (!preset) return;
      const words = lines(draft.words), message = draft.message.trim();
      next = withPreset(editing.id, (current) => ({
        id: current.id, enabled: current.enabled,
        ...(words.join("\n") !== preset.words.join("\n") ? { words } : {}),
        ...(message && message !== preset.message ? { message } : {}),
      }));
    } else {
      const title = draft.title.trim();
      if (!title) return;
      const rule: CustomRule = {
        id: editing.id ?? `regra-${Date.now().toString(36)}`,
        title,
        enabled: editing.id ? rules.custom.find((item) => item.id === editing.id)?.enabled ?? true : true,
        words: lines(draft.words),
        message: draft.message.trim() || t("botPanel.rules.defaultMessage", { name: title }),
      };
      next = { ...rules, custom: editing.id ? rules.custom.map((item) => item.id === editing.id ? rule : item) : [...rules.custom, rule] };
    }
    if (await save(next)) setEditing(null);
  };

  const resetPreset = async (id: string) => {
    if (await save(withPreset(id, (current) => ({ id: current.id, enabled: current.enabled })))) setEditing(null);
  };

  const editor = (preset?: RulePreset) => (
    <ColRow data-panel-row="rule-editor">
      {!preset && (
        <label className="flex flex-col gap-1">
          <span className={labelCls}>{t("botPanel.rules.name")}</span>
          <input value={draft.title} maxLength={120} onChange={(event) => setDraft({ ...draft, title: event.target.value })} className={fieldCls} />
        </label>
      )}
      <label className="flex flex-col gap-1">
        <span className={labelCls}>{preset?.wordsLabel ?? t("botPanel.rules.words")}</span>
        <textarea value={draft.words} rows={Math.min(10, Math.max(3, lines(draft.words).length + 1))} onChange={(event) => setDraft({ ...draft, words: event.target.value })} className={`${fieldCls} font-mono`} />
      </label>
      <label className="flex flex-col gap-1">
        <span className={labelCls}>{t("botPanel.rules.message")}</span>
        <textarea value={draft.message} rows={3} onChange={(event) => setDraft({ ...draft, message: event.target.value })} className={fieldCls} />
      </label>
      {preset?.note && <p className="text-[12px] leading-snug text-ink-secondary">{preset.note}</p>}
      <div className="flex items-center justify-end gap-2">
        {preset && <button type="button" disabled={saving} onClick={() => void resetPreset(preset.id)} className={smallButtonCls}>{t("botPanel.rules.reset")}</button>}
        <button type="button" disabled={saving} onClick={() => setEditing(null)} className={buttonCls}>{t("common.cancel")}</button>
        <button type="button" disabled={saving || (!preset && !draft.title.trim())} onClick={() => void submit()} className={buttonCls}>{t("common.save")}</button>
      </div>
    </ColRow>
  );

  const editButton = (onClick: () => void, name: string) => (
    <button type="button" aria-label={t("botPanel.rules.editName", { name })} disabled={saving} onClick={onClick} className={smallButtonCls}>{t("botPanel.rules.edit")}</button>
  );

  return (
    <>
      <p className={cn("text-[13px] leading-normal text-ink-secondary", !advanced && "mx-1")}>{t("botPanel.rules.intro")}</p>
      {!enforced && <Block><div role="note"><NoteRow tone="warn">{t("botPanel.rules.notEnforced")}</NoteRow></div></Block>}
      <Block title={t("botPanel.rules.presets")} anchor="rule-presets">
        {presets.map((preset) => {
          const rule = effectivePreset(rules, preset);
          return (
            <div key={preset.id}>
              <SwitchRow
                data-panel-row={`rule:${preset.id}`}
                title={preset.title}
                hint={preset.description}
                color={bot.color}
                checked={rule.enabled}
                disabled={saving}
                onChange={() => togglePreset(preset)}
                extra={editButton(() => openPreset(preset), preset.title)}
              />
              {editing?.kind === "preset" && editing.id === preset.id && editor(preset)}
            </div>
          );
        })}
      </Block>
      <Block title={t("botPanel.rules.custom")} anchor="rule-custom">
        {rules.custom.length === 0 && editing?.kind !== "custom" && <NoteRow>{t("botPanel.rules.customHint")}</NoteRow>}
        {rules.custom.map((rule) => (
          <div key={rule.id}>
            <SwitchRow
              data-panel-row={`rule:${rule.id}`}
              title={rule.title}
              hint={rule.when ? t(rule.effect === "warn" ? "botPanel.rules.fromChiefWarns" : "botPanel.rules.fromChief") : rule.words.length ? rule.words.join(", ") : t("botPanel.rules.noWords")}
              color={bot.color}
              checked={rule.enabled}
              disabled={saving}
              onChange={() => toggleCustom(rule)}
              extra={<>
                {!rule.when && editButton(() => openCustom(rule), rule.title)}
                <TrashButton label={t("botPanel.rules.remove", { name: rule.title })} disabled={saving} onClick={() => removeCustom(rule)} />
              </>}
            />
            {editing?.kind === "custom" && editing.id === rule.id && editor()}
          </div>
        ))}
        {editing?.kind === "custom" && editing.id === null ? editor() : <LinkRow data-panel-link="new-rule" icon={Plus} onClick={() => openCustom(null)}>{t("botPanel.rules.add")}</LinkRow>}
      </Block>
      {reminders.length > 0 && (
        <Block
          title={t("botPanel.rules.reminders")}
          help={<HelpTip label={t("teachRules.reminder.helpLabel")}><p>{t("teachRules.reminder.help.1")}</p><p>{t("teachRules.reminder.help.2")}</p></HelpTip>}
          anchor="rule-reminders"
        >
          {reminders.map((reminder) => (
            <SwitchRow
              key={reminder.id}
              data-panel-row={`reminder:${reminder.id}`}
              title={reminder.text}
              color={bot.color}
              checked={reminder.enabled}
              disabled={saving}
              onChange={() => toggleReminder(reminder)}
              extra={<TrashButton label={t("botPanel.rules.remove", { name: reminder.text })} disabled={saving} onClick={() => removeReminder(reminder)} />}
            />
          ))}
        </Block>
      )}
      {error && <Block><NoteRow tone="warn">{error}</NoteRow></Block>}
      <p className={cn("text-[12px] leading-normal text-ink-tertiary", !advanced && "mx-1")}>{t("botPanel.rules.footer")}</p>
    </>
  );
}
