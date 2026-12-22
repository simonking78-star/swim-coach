import { useEffect, useRef } from "react";
import { readShortcutsOn } from "./device";
import { isTyping } from "./useShortcuts";

// Up / Down move the selection through a list shown beside a detail pane (A-123).
// Ignored while typing (except in the list's own search box), with a modifier held,
// on key repeat (so a held key doesn't fire a load per row), with a dialog open,
// with focus inside the detail pane (arrows scroll it there), or with shortcuts off.
export function useArrowSelect(opts: { ids: string[]; selectedId?: string; onSelect: (id: string) => void; enabled: boolean; searchId?: string; paneSelector?: string }) {
  const ref = useRef(opts);
  ref.current = opts;
  useEffect(() => {
    if (!opts.enabled) return;
    // Clicking plain text in the pane leaves focus on the page body, so remember where the
    // last click was: after a click inside the pane, arrows scroll it until the list is clicked.
    let inPane = false;
    const onDown = (e: PointerEvent) => {
      const sel = ref.current.paneSelector;
      inPane = !!(sel && e.target instanceof Element && e.target.closest(sel));
    };
    const onKey = (e: KeyboardEvent) => {
      const o = ref.current;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing || e.repeat) return;
      const t = e.target as HTMLElement | null;
      const inSearch = !!(o.searchId && t instanceof HTMLElement && t.id === o.searchId);
      if ((isTyping(t) && !inSearch) || !readShortcutsOn() || document.querySelector("dialog[open]")) return;
      if (o.paneSelector && ((t instanceof HTMLElement && t.closest(o.paneSelector)) || (inPane && !(t instanceof HTMLElement && t !== document.body)))) return;
      if (!o.ids.length) return;
      const i = o.selectedId ? o.ids.indexOf(o.selectedId) : -1;
      const next = i < 0 ? (e.key === "ArrowDown" ? 0 : o.ids.length - 1) : Math.max(0, Math.min(o.ids.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)));
      e.preventDefault();
      if (o.ids[next] !== o.selectedId) o.onSelect(o.ids[next]);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown, true);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown, true); };
  }, [opts.enabled]);
}
