// OminiBot: rede de segurança. Nenhum pedido sai para os serviços do projeto de origem (nuvem, contas, relay,
// relatórios, Composio gerenciado, telemetria). O código já não aponta para eles; isto cobre endereços antigos
// guardados em configuração ou em dados do usuário. Plain ESM para o processo principal e o servidor usarem igual.

/** Domínios bloqueados (o próprio domínio e todos os subdomínios). */
export const BLOCKED_HOST_SUFFIXES = Object.freeze([
  "openmausbot.com", "mausbot.com", "mausbot.si", "ominibot.cloud",
  "milindsoni201.workers.dev", "omb-cloud-staging.fly.dev", "i.posthog.com",
  "desativado.invalid",
]);

export function isBlockedHost(host) {
  const h = String(host ?? "").toLowerCase().replace(/\.$/, "");
  return BLOCKED_HOST_SUFFIXES.some((s) => h === s || h.endsWith(`.${s}`));
}

export function isBlockedUrl(target) {
  try {
    const raw = typeof target === "string" ? target : target?.url ?? target?.href ?? String(target);
    return isBlockedHost(new URL(raw).hostname);
  } catch { return false; }
}

/** Troca o fetch global por um que recusa os domínios bloqueados. Idempotente. */
export function installFetchBlock(scope = globalThis) {
  const original = scope.fetch;
  if (typeof original !== "function" || original.__ominiBlocked) return;
  const guarded = function fetch(input, init) {
    if (isBlockedUrl(input)) return Promise.reject(new TypeError("OminiBot: endereço bloqueado"));
    return original.call(this, input, init);
  };
  guarded.__ominiBlocked = true;
  scope.fetch = guarded;
}

