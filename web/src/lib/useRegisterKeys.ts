import { useEffect, useRef } from "react";
import { readShortcutsOn } from "./device";
import { isTyping } from "./useShortcuts";

// Attendance tick list keys (A-130 part 2), modelled on useArrowSelect.
//   ↓ / J  next swimmer      ↑ / K  previous swimmer (list order: bottom of column 1 → top of column 2)
//   I / O / E  mark In / Out / Excused, then move to the next swimmer
//   P  open Part session with the minutes box ready
// The current row lives in the register's state, not in DOM focus.
// Nothing fires while typing, with a modifier held, while composing, with a dialog open,
// inside a row's panel, the guest search or the minutes picker, or with shortcuts off.

export type RegMarkStatus = "in" | "out" | "excused";
export type RegKeyAction =
  | { kind: "move"; delta: 1 | -1 }
  | { kind: "mark"; status: RegMarkStatus }
  | { kind: "part" };

/** What a key does on the register, or null if it isn't a register key. */
export function registerKeyAction(key: string): RegKeyAction | null {
  switch (key) {
    case "ArrowDown": case "j": case "J": return { kind: "move", delta: 1 };
    case "ArrowUp": case "k": case "K": return { kind: "move", delta: -1 };
    case "i": case "I": return { kind: "mark", status: "in" };
    case "o": case "O": return { kind: "mark", status: "out" };
    case "e": case "E": return { kind: "mark", status: "excused" };
    case "p": case "P": return { kind: "part" };
    default: return null;
  }
}

/** The id one step from `currentId`, clamped to the ends. No current row starts at the top (down) or bottom (up). */
export function stepId(ids: string[], currentId: string | null, delta: 1 | -1): string | null {
  if (!ids.length) return null;
  const i = currentId ? ids.indexOf(currentId) : -1;
  if (i < 0) return delta > 0 ? ids[0] : ids[ids.length - 1];
  return ids[Math.max(0, Math.min(ids.length - 1, i + delta))];
}

type KeyLike = Pick<KeyboardEvent, "defaultPrevented" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "isComposing" | "target">;

/** Areas of the register where keys belong to the controls inside them. */
export const REGISTER_KEY_EXCLUDE = ".reg-panel, .att-guests, .mins-picker";

/** True when the register should leave this key event alone. */
export function ignoreRegisterKey(e: KeyLike, env: { shortcutsOn: boolean; dialogOpen: boolean }): boolean {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing) return true;
  if (!env.shortcutsOn || env.dialogOpen) return true;
  const t = e.target;
  if (isTyping(t)) return true;
  if (t instanceof Element && t.closest(REGISTER_KEY_EXCLUDE)) return true;
  return false;
}

export function useRegisterKeys(opts: {
  ids: string[];
  currentId: string | null;
  statusOf: (id: string) => string | null;
  onMove: (id: string) => void;
  onMark: (id: string, status: RegMarkStatus) => void;
  onPart: (id: string) => void;
  enabled: boolean;
  /** Something is saving (Finish session): ignore the keys for now. */
  paused?: boolean;
}) {
  const ref = useRef(opts);
  ref.current = opts;
  useEffect(() => {
    if (!opts.enabled) return;
    const onKey = (e: KeyboardEvent) => {
      const action = registerKeyAction(e.key);
      if (!action) return;
      if (ignoreRegisterKey(e, { shortcutsOn: readShortcutsOn(), dialogOpen: !!document.querySelector("dialog[open]") })) return;
      // Holding an arrow walks the list; holding a letter mustn't mark a run of swimmers.
      if (e.repeat && action.kind !== "move") return;
      const o = ref.current;
      if (o.paused || !o.ids.length) return;
      if (action.kind === "move") {
        const next = stepId(o.ids, o.currentId, action.delta);
        // Already at the first or last row: let the arrow scroll the page as usual.
        if (!next || next === o.currentId) return;
        e.preventDefault();
        o.onMove(next);
        return;
      }
      e.preventDefault();
      const id = o.currentId && o.ids.includes(o.currentId) ? o.currentId : o.ids[0];
      if (action.kind === "part") { o.onPart(id); return; }
      if (o.statusOf(id) !== action.status) o.onMark(id, action.status);
      const next = stepId(o.ids, id, 1);
      if (next && next !== id) o.onMove(next);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [opts.enabled]);
}
