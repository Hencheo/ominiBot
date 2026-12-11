// OminiBot: o coordenador da ilha dinâmica, montado na janela principal. Calcula a apresentação a partir dos bots e da
// caixa de entrada, publica no máximo a cada 100 ms (sem repetir a mesma) e executa as ações que a ilha pede.
import { useEffect, useMemo, useRef, useState } from "react";

import { t } from "@/lib/i18n";
import { openThread } from "@/state/store";
import { useStoreRef } from "@/state/store-ref";
import { sameFields, useStoreSelector } from "@/state/store-select";
import { useInboxView } from "@/state/inbox";
import { useShowThreads } from "@/lib/thread-preferences";
import { choiceResponse } from "@/components/inbox/inbox-view";
import { useInboxActions } from "@/components/inbox/use-inbox-actions";
import { islandBridge } from "./bridge";
import { computePresentation, type IslandAction } from "./presentation";

const PUBLISH_EVERY_MS = 100;

export function IslandPublisher() {
  const bridge = islandBridge();
  const store = useStoreRef(), dispatch = store.dispatch;
  const { bots } = useStoreSelector((state) => ({ bots: state.bots }), sameFields);
  const inbox = useInboxView();
  const actions = useInboxActions(inbox);
  const showThreads = useShowThreads();
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());

  const presentation = useMemo(() => computePresentation({
    bots, inbox, dismissedFailures: dismissed,
    words: {
      working: t("island.working.default"), takeoverTitle: t("island.takeover.title"), takeoverDetail: t("island.takeover.detail"),
      failedTitle: t("island.failed.title"), failedDetail: t("island.failed.detail"),
    },
  }), [bots, inbox, dismissed]);

  // Avisa o Electron que o app carregou: só então as janelas da ilha abrem a página.
  useEffect(() => { bridge?.mainReady(); }, [bridge]);

  const last = useRef({ json: "", at: 0, timer: 0 as ReturnType<typeof setTimeout> | 0 });
  useEffect(() => {
    if (!bridge) return;
    const json = JSON.stringify(presentation);
    if (json === last.current.json) return;
    const send = () => { last.current.json = json; last.current.at = Date.now(); last.current.timer = 0; bridge.publish(presentation); };
    if (last.current.timer) clearTimeout(last.current.timer);
    const wait = PUBLISH_EVERY_MS - (Date.now() - last.current.at);
    if (wait <= 0) send(); else last.current.timer = setTimeout(send, wait);
  }, [bridge, presentation]);

  const latest = useRef({ inbox, actions, showThreads });
  latest.current = { inbox, actions, showThreads };

  useEffect(() => {
    if (!bridge) return;
    const rowOf = (rowId: string) => latest.current.inbox?.rows.find((row) => row.id === rowId) ?? null;
    const open = (botId: string, threadId?: string) => {
      const bot = store.state().bots.find((item) => item.id === botId);
      if (!bot) return false;
      openThread(dispatch, { botId, threadId: threadId ?? bot.threadId }, store.state(), latest.current.showThreads);
      return true;
    };
    const run = (action: IslandAction): Promise<boolean> | boolean => {
      const { actions: inboxActions } = latest.current;
      switch (action.type) {
        case "open-app": return true;
        case "open-agent": return open(action.botId, action.threadId);
        case "open-failure": return open(action.botId, action.threadId);
        case "dismiss-failure": setDismissed((current) => new Set([...current, action.requestId])); return true;
        case "stop-agent": return new Promise((resolve) => {
          dispatch({ type: "interrupt", botId: action.botId, threadId: action.threadId, onError: () => resolve(false) });
          setTimeout(() => resolve(true), 600);
        });
        case "send-message": return new Promise((resolve) => {
          const bot = store.state().bots.find((item) => item.id === action.botId);
          if (!bot || !action.text.trim()) return resolve(false);
          dispatch({ type: "send", botId: action.botId, threadId: action.threadId ?? bot.threadId, text: action.text.trim(), onError: () => resolve(false) });
          setTimeout(() => resolve(true), 600);
        });
        case "open-message": case "review-attention": {
          const row = action.type === "open-message" || action.rowId ? rowOf(action.type === "open-message" ? action.rowId : action.rowId!) : null;
          if (row) { inboxActions.openInChat(row); return true; }
          return action.type === "review-attention" && action.botId ? open(action.botId, action.threadId) : false;
        }
        case "answer-prompt": case "respond-approval": {
          const row = rowOf(action.rowId);
          if (!row) return false;
          return new Promise((resolve) => {
            const response = action.type === "respond-approval"
              ? { behavior: action.decision === "accept" ? "allow" as const : "deny" as const }
              : "choice" in action.answer ? choiceResponse(row, action.answer.choice) : { behavior: "answer" as const, message: action.answer.text };
            inboxActions.answer(row, response, () => resolve(false));
            setTimeout(() => resolve(true), 600);
          });
        }
      }
    };
    return bridge.onAction(({ id, action }) => {
      void Promise.resolve(run(action)).then((ok) => bridge.actionResult(id, ok), () => bridge.actionResult(id, false));
    });
  }, [bridge, store, dispatch]);

  return null;
}
