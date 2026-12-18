import { useEffect, useId, useRef, useState, type ReactNode } from "react";

// Native <dialog>: focus is trapped, Escape closes, the page behind is inert.
// Tapping the backdrop also closes. Children render only while open.
//
// variant="drawer" (A-124): from 900px wide the dialog becomes a full-height panel
// on the right, with a fixed title bar, its own scrolling body and an optional
// sticky footer, so the page stays visible behind it. Below 900px it is the same
// centred card as every other dialog.
//
// dirty: when true, closing (✕, Escape or a click on the page behind) first asks
// "Discard changes?" inside the dialog instead of closing straight away.
export function Modal({ open, onClose, title, children, wide, variant, footer, dirty }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean;
  variant?: "drawer"; footer?: ReactNode; dirty?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const downOnBackdrop = useRef(false);
  const titleId = useId();
  const [asking, setAsking] = useState(false);
  const drawer = variant === "drawer";

  // Give focus back to whatever opened the dialog when it closes or unmounts.
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => () => { if (opener.current?.isConnected) opener.current.focus(); }, []);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      d.showModal();
      // With a mouse, start in the first field of a drawer. Never on touch: it would pop the keyboard up.
      if (drawer && window.matchMedia?.("(min-width: 900px) and (pointer: fine) and (hover: hover)").matches) {
        const first = bodyRef.current?.querySelector<HTMLElement>("input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled])");
        first?.focus();
      }
    }
    if (!open && d.open) { d.close(); if (opener.current?.isConnected) opener.current.focus(); }
    if (!open) setAsking(false);
  }, [open, drawer]);

  // Bring the question into view: on a phone the dialog may be scrolled down.
  const askRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (asking) askRef.current?.scrollIntoView({ block: "nearest" }); }, [asking]);

  const requestClose = () => {
    if (dirty && !asking) { setAsking(true); return; }
    onClose();
  };

  return (
    <dialog
      ref={ref}
      className={"modal" + (wide ? " wide" : "") + (drawer ? " drawer" : "")}
      aria-labelledby={titleId}
      onClose={onClose}
      // Escape is handled here, not by the native cancel event: Chrome lets a page cancel that only
      // once per user action, so repeated Escapes would otherwise close past the "Discard?" question.
      // Escape while the question is showing means keep editing.
      onKeyDown={e => { if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); if (asking) setAsking(false); else requestClose(); } }}
      onCancel={e => { e.preventDefault(); if (asking) setAsking(false); else requestClose(); }}
      // Close on the backdrop only when the press started there too, so a text-selection
      // drag that ends outside the card doesn't throw the form away.
      onPointerDown={e => { downOnBackdrop.current = e.target === ref.current; }}
      onClick={e => { if (e.target === ref.current && downOnBackdrop.current) requestClose(); downOnBackdrop.current = false; }}
    >
      {open && (
        <div className="modal-card">
          <div className="modal-head">
            <h2 id={titleId}>{title}</h2>
            <button type="button" className="icon-btn plain" aria-label="Close" onClick={requestClose}>✕</button>
          </div>
          {asking && (
            <div className="confirm-box modal-discard" role="alert" ref={askRef}>
              <p>Discard your changes?</p>
              <div className="btn-row">
                <button type="button" className="btn danger" onClick={() => { setAsking(false); onClose(); }}>Discard</button>
                <button type="button" className="btn" autoFocus onClick={() => setAsking(false)}>Keep editing</button>
              </div>
            </div>
          )}
          <div className="modal-body" ref={bodyRef}>{children}</div>
          {footer && <div className="modal-foot">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}
