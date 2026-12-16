import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { addTask, nextTaskId, type DevTask } from "../lib/admin";
import { loadAllSuggestions, reviewSuggestion, suggestionFileUrl, SUGG_KINDS, SUGG_STATUS_LABEL, type Suggestion } from "../lib/suggestions";
import { fmtDate } from "../lib/util";

// App dev (developer level only): the roadmap as three columns, and the suggestions inbox.

const COLS: { key: string; title: string; statuses: string[] }[] = [
  { key: "todo", title: "To develop", statuses: ["todo", "blocked"] },
  { key: "doing", title: "In development", statuses: ["doing"] },
  { key: "done", title: "Completed", statuses: ["done"] },
];
const PRI_ORDER: Record<string, number> = { Must: 0, Should: 1, Could: 2, "Won't-now": 3 };

export function RoadmapBoard({ tasks, onOpen }: { tasks: DevTask[]; onOpen: (id: string) => void }) {
  const [area, setArea] = useState("");
  const areas = useMemo(() => [...new Set(tasks.map(t => t.area).filter(Boolean))].sort(), [tasks]);
  const cols = COLS.map(c => ({
    ...c,
    items: tasks.filter(t => c.statuses.includes(t.status) && (!area || t.area === area))
      .sort((a, b) => (a.status === "blocked" ? 1 : 0) - (b.status === "blocked" ? 1 : 0) || (PRI_ORDER[a.priority] ?? 9) - (PRI_ORDER[b.priority] ?? 9) || a.id.localeCompare(b.id)),
  }));
  return (
    <section className="card">
      <div className="roadmap-head">
        <h2 className="card-title">Roadmap</h2>
        <label className="sr-only" htmlFor="rm-area">Area</label>
        <select id="rm-area" value={area} onChange={e => setArea(e.target.value)}>
          <option value="">All areas</option>
          {areas.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>
      <div className="roadmap">
        {cols.map(c => (
          <div key={c.key} className={"rm-col rm-" + c.key}>
            <h3>{c.title} <span className="rm-count">{c.items.length}</span></h3>
            <ul>
              {c.items.map(t => (
                <li key={t.id}>
                  <button type="button" className="rm-card" onClick={() => onOpen(t.id)}>
                    <span className="rm-title">{t.title}</span>
                    <span className="rm-meta">
                      <span className="dim">{t.id}</span>
                      {t.area && <span className="chip">{t.area}</span>}
                      {t.priority === "Must" && c.key !== "done" && <span className="chip rm-must">Must</span>}
                      {t.status === "blocked" && <span className="chip rm-blocked">Blocked</span>}
                    </span>
                  </button>
                </li>
              ))}
              {!c.items.length && <li className="dim small">Nothing here.</li>}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

export function SuggestionsInbox({ tasks, onAdded }: { tasks: DevTask[]; onAdded: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["all_suggestions"], queryFn: loadAllSuggestions });
  const [show, setShow] = useState<"new" | "all">("new");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const kindLabel = Object.fromEntries(SUGG_KINDS);
  const list = (q.data ?? []).filter(s => show === "all" || s.status === "new");
  const waiting = (q.data ?? []).filter(s => s.status === "new").length;

  const act = async (s: Suggestion, status: "added" | "declined") => {
    setBusy(s.id); setMsg(null);
    try {
      let taskId: string | null = null;
      if (status === "added") {
        taskId = nextTaskId(tasks);
        const title = s.message.split(/\n/)[0].slice(0, 90);
        await addTask({ id: taskId, title, milestone: "Later", area: "Specification", priority: s.kind === "problem" ? "Should" : "Could",
          status: "todo", due_on: null, owner_role: null, gate: false, evidence: null,
          notes: `From a suggestion sent ${fmtDate(s.created_at.slice(0, 10))}${s.page ? ` on ${s.page}` : ""}: ${s.message}${s.attachment_name ? ` (document: ${s.attachment_name})` : ""}` });
        onAdded();
      }
      await reviewSuggestion(s.id, status, taskId, status === "added" ? `Added as ${taskId}` : "Not taken forward for now");
      setMsg({ text: status === "added" ? `Added to the roadmap as ${taskId}.` : "Marked as not taken forward." });
      qc.invalidateQueries({ queryKey: ["all_suggestions"] });
    } catch (e) { setMsg({ text: "Couldn't update: " + (e as Error).message, error: true }); }
    finally { setBusy(null); }
  };

  const openFile = async (path: string) => {
    const url = await suggestionFileUrl(path);
    if (url) window.open(url, "_blank", "noopener");
    else setMsg({ text: "Couldn't open the document.", error: true });
  };

  return (
    <section className="card">
      <div className="roadmap-head">
        <h2 className="card-title">Suggestions {waiting > 0 && <span className="badge">{waiting} new</span>}</h2>
        <div className="seg" role="group" aria-label="Show">
          <button type="button" className="btn small" aria-pressed={show === "new"} onClick={() => setShow("new")}>Waiting</button>
          <button type="button" className="btn small" aria-pressed={show === "all"} onClick={() => setShow("all")}>All</button>
        </div>
      </div>
      <p className="hint top">Sent from the Suggestions button. The daily review adds good ones to the roadmap; you can also add or decline them here.</p>
      {q.isLoading && <p className="dim">Loading…</p>}
      {q.error && <p className="msg error">Couldn't load suggestions: {(q.error as Error).message}</p>}
      {q.data && !list.length && <p className="dim">{show === "new" ? "No suggestions waiting." : "No suggestions yet."}</p>}
      <ul className="sugg-list">
        {list.map(s => (
          <li key={s.id}>
            <span className={"chip sugg-" + s.status}>{SUGG_STATUS_LABEL[s.status] ?? s.status}</span>
            <span className="sugg-text">{s.message}</span>
            <span className="dim small">
              {fmtDate(s.created_at.slice(0, 10))} · {kindLabel[s.kind] ?? s.kind}{s.page ? ` · ${s.page}` : ""}{s.task_id ? ` · ${s.task_id}` : ""}
            </span>
            {s.attachment_path && <button type="button" className="link-btn" onClick={() => openFile(s.attachment_path!)}>Open {s.attachment_name ?? "document"}</button>}
            {s.status === "new" && (
              <span className="sugg-actions">
                <button type="button" className="btn small primary" disabled={busy === s.id} onClick={() => act(s, "added")}>Add to roadmap</button>
                <button type="button" className="btn small" disabled={busy === s.id} onClick={() => act(s, "declined")}>Decline</button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {msg && <p className={"msg" + (msg.error ? " error" : "")} role={msg.error ? "alert" : "status"}>{msg.text}</p>}
    </section>
  );
}
