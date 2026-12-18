// OminiBot: expressões das regras de código, escritas por um modelo, rodadas com tempo contado. V8 só interrompe uma
// expressão em andamento pelo `timeout` do node:vm. Nada além do padrão e do texto entra no contexto, e só como dado.
import { createContext, Script } from "node:vm";

import { PATTERN_FLAGS, type PatternMatcher } from "../shared/rule-check.ts";

const TEST = new Script("new RegExp(pattern, flags).test(text)");

/** Um avaliador com `perCall` ms por expressão e `total` ms ao todo; null quando o tempo acaba. */
export function timedPatterns(perCall = 250, total = 2_000): PatternMatcher {
  const scope = createContext(Object.assign(Object.create(null) as Record<string, string>, { pattern: "", flags: PATTERN_FLAGS, text: "" }));
  let left = total;
  return (pattern, text) => {
    if (left < 1) return null;
    const started = performance.now();
    scope.pattern = pattern;
    scope.text = text;
    try {
      return TEST.runInContext(scope, { timeout: Math.ceil(Math.min(perCall, left)) }) === true;
    } catch {
      return null;
    } finally {
      left -= performance.now() - started;
    }
  };
}

const LONG = 20_000;

/** Se a expressão responde a tempo em textos longos e repetidos, o pior caso das que crescem rápido. */
export function patternIsQuick(pattern: string, samples: readonly string[] = []): boolean {
  const texts = ["a", " ", "0", "a ", ...samples.filter(Boolean)].map((unit) => unit.repeat(Math.ceil(LONG / unit.length)).slice(0, LONG));
  return texts.every((text) => timedPatterns()(pattern, text) !== null);
}
