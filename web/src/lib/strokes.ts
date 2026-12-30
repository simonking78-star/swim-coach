// A-212: the one stroke lookup. Every screen takes its stroke labels from here.
// Dropdowns use the long form; compact spaces (tags, tick boxes, set notation,
// summary lines, PDF meta lines) use the compact form.
//
// Display only. Each table stores its own form of a stroke (plans "FR", micro-cycles
// "Free", feedback "Breast", stopwatch "Freestyle"), so modules keep their own stored
// lists and call strokeLong / strokeCompact only when rendering. There is deliberately
// no function that produces a stored value.

export type StrokeKey = "free" | "back" | "breast" | "fly" | "im" | "dolphin";

/** Canonical order. */
export const STROKE_KEYS: readonly StrokeKey[] = ["free", "back", "breast", "fly", "im", "dolphin"];

export const STROKE_LONG: Record<StrokeKey, string> = {
  free: "Freestyle", back: "Backstroke", breast: "Breaststroke", fly: "Butterfly", im: "Individual Medley", dolphin: "Dolphin"
};

export const STROKE_COMPACT: Record<StrokeKey, string> = {
  free: "Fr", back: "Bk", breast: "Brs", fly: "Fly", im: "IM", dolphin: "DLK"
};

/** The five race strokes, long form (no Dolphin). */
export const RACE_STROKES_LONG: readonly string[] = (["free", "back", "breast", "fly", "im"] as StrokeKey[]).map(k => STROKE_LONG[k]);

/** All six, long form (only the Metrics & Measures protocol picker offers Dolphin). */
export const ALL_STROKES_LONG: readonly string[] = STROKE_KEYS.map(k => STROKE_LONG[k]);

// Every stored or written variant found in the app, matched on the whole string only
// (so "Turn - Backstroke", "Fly + turns" or the drill library's "Frontcrawl" are never relabelled).
const ALIASES: Record<string, StrokeKey> = {
  fr: "free", free: "free", freestyle: "free",
  bk: "back", back: "back", backstroke: "back",
  br: "breast", brs: "breast", breast: "breast", breaststroke: "breast",
  fl: "fly", fly: "fly", butterfly: "fly",
  im: "im", "individual medley": "im",
  dlk: "dolphin", dolphin: "dolphin"
};

export function strokeKey(stored: string | null | undefined): StrokeKey | null {
  if (!stored) return null;
  return ALIASES[stored.trim().toLowerCase()] ?? null;
}

/** Long form for dropdowns and headings. Anything that isn't a stroke comes back unchanged; null gives "". */
export function strokeLong(stored: string | null | undefined): string {
  const k = strokeKey(stored);
  return k ? STROKE_LONG[k] : stored ?? "";
}

/** Compact form (Fr, Bk, Brs, Fly, IM, DLK). Anything that isn't a stroke comes back unchanged; null gives "". */
export function strokeCompact(stored: string | null | undefined): string {
  const k = strokeKey(stored);
  return k ? STROKE_COMPACT[k] : stored ?? "";
}
