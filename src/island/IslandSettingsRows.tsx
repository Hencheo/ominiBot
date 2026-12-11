// OminiBot: as opções da ilha dinâmica em Configurações › Geral. Salvar é otimista: se falhar, volta ao valor anterior.
import { useEffect, useState } from "react";

import { t } from "@/lib/i18n";
import { SettingRow, Switch } from "@/components/SettingsPrimitives";
import { islandBridge, ISLAND_SIZE_LIMITS, type IslandPreference } from "./bridge";

const DEFAULT_SIZE = 100;

export function IslandSettingsRows() {
  const bridge = islandBridge();
  const [preference, setPreference] = useState<IslandPreference | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    void bridge.getPreference().then((value) => { if (alive && value) setPreference(value); });
    const off = bridge.onPreference((value) => setPreference(value));
    return () => { alive = false; off(); };
  }, [bridge]);

  if (!bridge || !preference) return null;

  const save = (patch: Partial<IslandPreference>) => {
    const before = preference;
    setPreference({ ...preference, ...patch });
    setFailed(false);
    void bridge.setPreference(patch).then((value) => { if (value) setPreference(value); else { setPreference(before); setFailed(true); } }, () => { setPreference(before); setFailed(true); });
  };

  const slider = (key: "widthPercent" | "heightPercent", label: string, limits: { min: number; max: number; step: number }) => (
    <label className="flex items-center gap-2 text-[13px] text-ink-secondary">
      <span className="w-14 shrink-0">{label}</span>
      <input type="range" min={limits.min} max={limits.max} step={limits.step} value={preference[key]} disabled={!preference.enabled}
        onChange={(event) => save({ [key]: Number(event.target.value) })} className="w-40" aria-label={label} />
      <span className="w-10 text-right tabular-nums">{preference[key]}%</span>
    </label>
  );

  return <>
    <SettingRow title={t("island.settings.enabled")} subtitle={t("island.settings.enabledHint")}
      message={failed ? <span role="alert" className="text-danger">{t("island.settings.failed")}</span> : undefined}>
      <Switch checked={preference.enabled} aria-label={t("island.settings.enabled")} onClick={() => save({ enabled: !preference.enabled })} />
    </SettingRow>
    <SettingRow title={t("island.settings.idle")}>
      <Switch checked={preference.idleVisible} disabled={!preference.enabled} aria-label={t("island.settings.idle")} onClick={() => save({ idleVisible: !preference.idleVisible })} />
    </SettingRow>
    <SettingRow title={t("island.settings.displays")}>
      <Switch checked={preference.additionalDisplaysEnabled} disabled={!preference.enabled} aria-label={t("island.settings.displays")} onClick={() => save({ additionalDisplaysEnabled: !preference.additionalDisplaysEnabled })} />
    </SettingRow>
    <SettingRow title={t("island.settings.size")} subtitle={
      <span className="flex flex-col gap-1.5 pt-1">
        {slider("widthPercent", t("island.settings.width"), ISLAND_SIZE_LIMITS.width)}
        {slider("heightPercent", t("island.settings.height"), ISLAND_SIZE_LIMITS.height)}
      </span>
    }>
      <button type="button" disabled={!preference.enabled || (preference.widthPercent === DEFAULT_SIZE && preference.heightPercent === DEFAULT_SIZE)}
        onClick={() => save({ widthPercent: DEFAULT_SIZE, heightPercent: DEFAULT_SIZE })} className="settings-quiet cursor-pointer disabled:opacity-50">{t("island.settings.reset")}</button>
    </SettingRow>
  </>;
}
