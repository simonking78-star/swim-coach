import { useState } from "react";
import { useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthProvider";
import { sectionLevel } from "../lib/access";
import { useClub } from "../club/ClubProvider";
import { logEvent, fmtDate } from "../lib/util";
import { clubIdSafe } from "../lib/clubs";
import { loadMySuggestions, sendSuggestion, SUGG_ACCEPT, SUGG_KINDS, SUGG_MAX_BYTES, SUGG_STATUS_LABEL } from "../lib/suggestions";
import { Modal } from "./Modal";

// Suggestions box (A-043, extended 16 Dec 2026): open from any page, write a suggestion
// and optionally attach a document. Goes to app_feedback for review into the roadmap,
// never to other coaches. You see your own suggestions and what happened to them.
export function SendFeedback({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { session, access } = useAuth();
  // The suggestions history is developer level only; everyone else can just send.
  const isDev = sectionLevel(access, "appdev") === "E";
  const { club } = useClub();
  const { pathname } = useLocation();
  const qc = useQueryClient();
  const uid = session?.user.id;
  const [kind, setKind] = useState("suggestion");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const mine = useQuery({ queryKey: ["my_suggestions", uid], enabled: open && !!uid && isDev, queryFn: () => loadMySuggestions(uid!) });
  const close = () => { setText(""); setFile(null); setKind("suggestion"); setMsg(null); onClose(); };

  const pick = (f: File | null) => {
    setMsg(null);
    if (f && f.size > SUGG_MAX_BYTES) { setFile(null); setMsg({ text: "That document is over 10 MB. Try a smaller copy or a PDF.", error: true }); return; }
    setFile(f);
  };

  const send = async () => {
    const message = text.trim();
    if (!message) { setMsg({ text: "Write a line or two about your suggestion.", error: true }); return; }
    setBusy(true); setMsg(null);
    try {
      await sendSuggestion({ userId: uid!, clubId: clubIdSafe(club), page: pathname, kind, message, file });
      logEvent(uid, club, "core_task", "feedback_submitted", { page: pathname, kind, attachment: !!file });
      setText(""); setFile(null);
      setMsg({ text: isDev ? "Sent. It's in the suggestions inbox below." : "Sent, thanks. It'll be reviewed for the app's roadmap." });
      qc.invalidateQueries({ queryKey: ["my_suggestions", uid] });
    } catch (e) {
      setMsg({ text: "Couldn't send: " + (e as Error).message, error: true });
    } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={close} title={isDev ? "Suggestions" : "Send feedback"}>
      <p className="hint top">Ideas, problems or anything you'd change. Suggestions go to the app's developer for review, not to other coaches.</p>
      <label htmlFor="sf-kind">What kind?</label>
      <select id="sf-kind" value={kind} onChange={e => setKind(e.target.value)}>
        {SUGG_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <label htmlFor="sf-text">Your suggestion</label>
      <textarea id="sf-text" rows={5} placeholder="What would make the app better?" value={text} onChange={e => setText(e.target.value)} autoFocus />
      <label htmlFor="sf-file">Attach a document <span className="dim">(optional, up to 10 MB)</span></label>
      <input id="sf-file" type="file" accept={SUGG_ACCEPT} onChange={e => pick(e.target.files?.[0] ?? null)} />
      {file && <p className="dim small">Attached: {file.name} <button type="button" className="link-btn" onClick={() => pick(null)}>Remove</button></p>}
      <button type="button" className="btn primary wide" onClick={send} disabled={busy}>{busy ? "Sending…" : "Send suggestion"}</button>
      {msg && <p className={"msg" + (msg.error ? " error" : "")} role={msg.error ? "alert" : "status"}>{msg.text}</p>}

      {isDev && !!mine.data?.length && (
        <div className="sugg-mine">
          <h3 className="card-title">Your suggestions</h3>
          <ul className="sugg-list">
            {mine.data.map(s => (
              <li key={s.id}>
                <span className={"chip sugg-" + s.status}>{SUGG_STATUS_LABEL[s.status] ?? s.status}</span>
                <span className="sugg-text">{s.message.length > 140 ? s.message.slice(0, 140) + "…" : s.message}</span>
                <span className="dim small">{fmtDate(s.created_at.slice(0, 10))}{s.attachment_name ? ` · ${s.attachment_name}` : ""}{s.review_note ? ` · ${s.review_note}` : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}
