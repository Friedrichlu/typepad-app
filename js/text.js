// Reine Textfunktionen, ohne Browser testbar (test/text.test.mjs)
import { CHARSET } from "./charset.js";

const TYPABLE = new Set([...CHARSET.typable, 13]);
const REPLACE = new Map(Object.entries(CHARSET.replace).map(([cp, s]) => [Number(cp), s]));

// Zusammengesetzte Zeichen (e + ´) vereinheitlichen, Zeilenenden auf \n
export const normalize = (text) => text.normalize("NFC").replace(/\r\n?/g, "\n");

// Was ersetzt die Firmware, was kann sie nicht tippen?
export function inspect(text) {
  const replaced = new Set(), missing = new Set();
  for (const ch of normalize(text)) {
    const cp = ch.codePointAt(0);
    if (TYPABLE.has(cp)) continue;
    if (!REPLACE.has(cp)) missing.add(ch);
    else if (REPLACE.get(cp) !== "" && REPLACE.get(cp) !== " ") replaced.add(ch);
  }
  return { replaced: [...replaced], missing: [...missing] };
}

export const encode = (text) => new TextEncoder().encode(normalize(text));

export function formatDuration(seconds) {
  const s = Math.max(1, Math.round(seconds));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}
