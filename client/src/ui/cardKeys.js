// Playing a card from the keyboard (docs/roadmap.md, M5): type what's on
// it. Decks run to 13 cards and some say ½, 100 or XS, so number keys by
// position wouldn't do: you type the label instead ("1" then "3" for 13,
// "x" "s" for XS, "?" for unsure, "c" or "b" for the coffee break, "h" or
// "." for ½).
//
// `matchCard(labels, typed)` → { pick: label | null, wait: boolean }: `pick`
// is the card `typed` names; `wait` that a longer card starts the same way
// ("1" with 13 in the deck), so wait a moment for another key (WAIT_MS)
// before playing `pick`. Nothing matching: { pick: null, wait: false }.

/** How long (ms) to wait for the next key of a longer card. */
export const WAIT_MS = 700;

/** Keys that stand for a card you can't type. */
const ALIASES = { c: '☕', b: '☕', h: '½', '.': '½' };

export function matchCard(labels, typed) {
  const t = typed.toLowerCase();
  const alias = ALIASES[t];
  if (alias && labels.includes(alias)) return { pick: alias, wait: false };
  const pick = labels.find(l => l.toLowerCase() === t) ?? null;
  const longer = labels.some(l => l.length > t.length && l.toLowerCase().startsWith(t));
  return { pick, wait: longer };
}
