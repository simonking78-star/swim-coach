import { useEffect, useRef } from "react";

// A-123 part 4: ask before unsaved work is lost by leaving the page.
// A page registers a guard with useLeaveGuard: message() returns the question to ask
// when there is unsaved work (or null), discard() forgets it once the user agrees.
// The guard is consulted when:
//   - an in-app link (menu, page link) goes to another page — useLinkGuard, once in Layout
//   - the page itself calls confirmLeave() before switching mode
//   - the tab is closed or reloaded — the browser's own "Leave site?" prompt
// Browser Back is not covered: BrowserRouter can't cancel it.

// samePage: the work is also lost when only the query string changes (the Feedback
// side-by-side view keeps the open swimmer in ?swimmer=), so links to the same page ask too.
type Guard = { message: () => string | null; discard: () => void; samePage: boolean };
const guards = new Set<Guard>();

/** True when it's fine to leave: nothing unsaved, or the user agreed to discard it. */
export function confirmLeave(samePageOnly = false): boolean {
  for (const g of guards) {
    if (samePageOnly && !g.samePage) continue;
    const m = g.message();
    if (!m) continue;
    if (!confirm(m)) return false;
    g.discard();
  }
  return true;
}

export function useLeaveGuard(message: () => string | null, discard: () => void, samePage = false) {
  const ref = useRef({ message, discard, samePage });
  ref.current = { message, discard, samePage };
  useEffect(() => {
    const g: Guard = { message: () => ref.current.message(), discard: () => ref.current.discard(), get samePage() { return ref.current.samePage; } };
    guards.add(g);
    const onUnload = (e: BeforeUnloadEvent) => { if (g.message()) { e.preventDefault(); e.returnValue = ""; } };
    addEventListener("beforeunload", onUnload);
    return () => { guards.delete(g); removeEventListener("beforeunload", onUnload); };
  }, []);
}

/** One document-level listener: a click on a link to another page asks first.
 *  onBlocked runs when the user chooses to stay (Layout closes the phone menu). */
export function useLinkGuard(onBlocked?: () => void) {
  const blocked = useRef(onBlocked);
  blocked.current = onBlocked;
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!guards.size || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target instanceof Element ? e.target.closest("a[href]") : null) as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      // Other sites open as normal (beforeunload covers them).
      if (url.origin !== location.origin) return;
      const samePage = url.pathname === location.pathname;
      if (samePage && url.search === location.search) return;
      if (!confirmLeave(samePage)) { e.preventDefault(); e.stopPropagation(); blocked.current?.(); }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
}
