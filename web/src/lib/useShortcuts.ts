import { useEffect } from "react";
import { readShortcutsOn } from "./device";

// Keyboard shortcuts (A-130 part 1), one listener for the whole app.
// Pages opt in by tagging elements, so a shortcut exists only where the page (and the
// user's role) shows the thing it acts on:
//   data-shortcut="search"  the page's search box   — "/" focuses it
//   data-shortcut="new"     the page's New button    — "n" presses it
// "?" opens the shortcut list. Escape closes dialogs natively and leaves a focused search box.
// Nothing fires while typing in a field, with Ctrl/Cmd/Alt held, on key repeat, or when
// the user has turned shortcuts off in Settings → This device.

export const isTyping = (el: EventTarget | null) => {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag !== "INPUT") return false;
  const type = (el as HTMLInputElement).type;
  return !["button", "checkbox", "radio", "submit", "reset", "range", "color", "file", "image"].includes(type);
};

const shown = (el: HTMLElement) =>
  typeof el.checkVisibility === "function" ? el.checkVisibility() : !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);

/** First visible tagged element: inside an open dialog if there is one, otherwise in the page. */
export function findShortcutTarget(kind: "search" | "new"): HTMLElement | null {
  const dialogs = [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")];
  const scope: ParentNode | null = dialogs.length ? dialogs[dialogs.length - 1] : document.querySelector("main") ?? document;
  if (!scope) return null;
  return [...scope.querySelectorAll<HTMLElement>(`[data-shortcut="${kind}"]`)].find(el => shown(el) && !(el as HTMLButtonElement).disabled) ?? null;
}

export function useShortcuts(onHelp: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (e.key === "Escape") {
        if (target instanceof HTMLElement && target.dataset.shortcut === "search" && !document.querySelector("dialog[open]")) target.blur();
        return;
      }
      if (isTyping(target) || !readShortcutsOn()) return;
      const inDialog = !!document.querySelector("dialog[open]");
      if (e.key === "/") {
        const el = findShortcutTarget("search");
        if (!el) return;
        e.preventDefault(); // Firefox quick-find
        el.focus();
        if (el instanceof HTMLInputElement) el.select();
      } else if ((e.key === "n" || e.key === "N") && !e.shiftKey && !inDialog) {
        const el = findShortcutTarget("new");
        if (!el) return;
        e.preventDefault();
        el.click();
      } else if (e.key === "?" && !inDialog) {
        e.preventDefault();
        onHelp();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onHelp]);
}
