import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthProvider";
import { useClub } from "../club/ClubProvider";
import { ClubPicker } from "../club/ClubPicker";
import { canEdit, LEVEL_NOTE, sectionLevel } from "../lib/access";
import { filterDrills, type FullDrill } from "../lib/drills";
import { appendDrillsToPlan, createPlanWithDrills } from "../lib/plans";
import { exportDrillPdf } from "../lib/planPdf";
import { fmtDate, logEvent, useCoachName } from "../lib/util";
import { Modal } from "../components/Modal";
import { DrillInfoModal, useDrills } from "../components/drillParts";
import { DrillEditModal } from "../components/DrillEditModal";
import { usePlans } from "./plans/PlanList";
import { useCanReview, useReviewQueue } from "../components/vocabParts";
import { ClubTerms } from "./vocab/ClubTerms";

// Drills & Skills: the club vocabulary (A-154). Drills and skills tab: stroke filter, search, info pop-up
// (what it develops, how much it's used in plans), create/edit, export to PDF, attach to a session plan.
// Club terms tab: the other shorthand coaches write. Reviewers (head coach, club admin) also see the
// review list of new entries; coaches don't see that their entries are reviewed.

export function Drills() {
  const { access, session } = useAuth();
  const level = sectionLevel(access, "plans");
  const editable = canEdit(level);
  const { club } = useClub();
  const drills = useDrills(club);
  const [stroke, setStroke] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [infoId, setInfoId] = useState<string | null>(null);
  const [editing, setEditing] = useState<FullDrill | "new" | null>(null);
  const [attaching, setAttaching] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [tab, setTab] = useState<"drills" | "terms">("drills");
  const reviewer = useCanReview(club);
  const queue = useReviewQueue(club, reviewer.data === true);

  const all = drills.data ?? [];
  const strokes = useMemo(() => [...new Set(all.map(d => d.stroke).filter((s): s is string => !!s))].sort(), [all]);
  const shown = filterDrills(all, stroke, q);

  if (level === "N") return <><div className="page-head"><h1>Drills &amp; Skills</h1></div><p className="notice warn">Your role doesn't have access to the drills library.</p></>;

  const toggle = (id: string) => setSelected(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const exportPdf = async (d: FullDrill) => { setExporting(d.id); try { await exportDrillPdf(d); } catch (e) { console.error(e); } finally { setExporting(null); } };

  return (
    <>
      <div className="page-head row">
        <div>
          <h1><span aria-hidden="true">🧩</span> Drills &amp; Skills</h1>
          <p className="dim">The club's drills, skills and shorthand{editable && tab === "drills" ? " — select drills to attach them to a session plan" : ""}</p>
        </div>
        {editable && tab === "drills" && <button type="button" className="btn primary" data-shortcut="new" onClick={() => setEditing("new")}>+ New drill / skill</button>}
      </div>
      {LEVEL_NOTE[level] && <p className="notice">{LEVEL_NOTE[level]}</p>}
      {reviewer.data === true && !!queue.data?.length && (
        <p className="notice"><strong>{queue.data.length}</strong> new {queue.data.length === 1 ? "entry" : "entries"} from coaches to look at. <Link to="/drills/review">Review now</Link></p>
      )}
      <div className="seg seg-2" role="group" aria-label="Show">
        <button type="button" className={"seg-btn" + (tab === "drills" ? " on" : "")} aria-pressed={tab === "drills"} onClick={() => setTab("drills")}>Drills &amp; skills</button>
        <button type="button" className={"seg-btn" + (tab === "terms" ? " on" : "")} aria-pressed={tab === "terms"} onClick={() => setTab("terms")}>Club terms</button>
      </div>
      {tab === "terms" ? <ClubTerms club={club} editable={editable} reviewer={reviewer.data === true} /> : <>

      <section className="card filter-bar" aria-label="Filters">
        <ClubPicker />
        <div className="filter-fields">
        <div className="ff-search">
          <label htmlFor="dl-search">Search</label>
          <input id="dl-search" data-shortcut="search" type="search" placeholder="Search drills, pseudonyms…" autoComplete="off" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <div className="chip-row ff-chips" role="group" aria-label="Stroke">
          {[null, ...strokes].map(s => (
            <button key={s ?? "all"} type="button" className={"filter-chip" + (stroke === s ? " on" : "")} aria-pressed={stroke === s} onClick={() => setStroke(s)}>{s ?? "All"}</button>
          ))}
        </div>
        </div>
      </section>

      <section aria-labelledby="dl-head" className="drill-section">
        <h2 id="dl-head" className="section-title">Drills {drills.data && <span className="dim">({shown.length})</span>}</h2>
        {drills.isLoading && <p className="dim">Loading drills…</p>}
        {drills.error && <p className="msg error">Couldn't load drills. <button type="button" className="link-btn" onClick={() => drills.refetch()}>Try again</button></p>}
        {drills.data && !shown.length && <p className="dim">No drills match.</p>}
        <ul className="drill-grid">
          {shown.map(d => {
            const on = selected.has(d.id);
            return (
              <li key={d.id} className={"drill-tile" + (on ? " selected" : "")}>
                <div className="drill-tile-top">
                  {editable
                    ? <label className="drill-check"><input type="checkbox" checked={on} onChange={() => toggle(d.id)} /><span className="sr-only">Select {d.drill_name}</span></label>
                    : <span />}
                  <span className="drill-tile-actions">
                    {editable && <button type="button" className="link-btn" onClick={() => setEditing(d)} aria-label={`Edit ${d.drill_name}`}>Edit</button>}
                    <button type="button" className="link-btn" onClick={() => exportPdf(d)} disabled={exporting === d.id} aria-label={`Export ${d.drill_name} as PDF`}>{exporting === d.id ? "…" : "Export"}</button>
                  </span>
                </div>
                <button type="button" className="drill-tile-main" onClick={() => setInfoId(d.id)}>
                  {d.stroke && <span className="drill-stroke">{d.stroke}</span>}
                  <span className="drill-name">{d.drill_name}</span>
                  {d.primary_purpose && <span className="drill-purpose">{d.primary_purpose}</span>}
                  {!!d.pseudonyms?.length && <span className="drill-aka">aka {d.pseudonyms.join(", ")}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {selected.size > 0 && (
        <div className="attach-bar" role="region" aria-label="Selected drills">
          <span><strong>{selected.size}</strong> selected</span>
          <span className="btn-row">
            <button type="button" className="btn small" onClick={() => setSelected(new Set())}>Clear</button>
            <button type="button" className="btn small primary" onClick={() => setAttaching(true)}>Attach to plan</button>
          </span>
        </div>
      )}

      </>}

      <DrillInfoModal drillId={infoId} list={all} club={club} onClose={() => setInfoId(null)} />
      {editing && <DrillEditModal drill={editing === "new" ? null : editing} club={club!} onClose={() => setEditing(null)} />}
      {attaching && <AttachModal drills={all.filter(d => selected.has(d.id))} club={club!} userId={session?.user.id}
        onClose={() => setAttaching(false)} onDone={() => setSelected(new Set())} />}
    </>
  );
}

function AttachModal({ drills, club, userId, onClose, onDone }: { drills: FullDrill[]; club: string; userId?: string; onClose: () => void; onDone: () => void }) {
  const coach = useCoachName();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const plans = usePlans(club);
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [planId, setPlanId] = useState("");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [msg, setMsg] = useState<{ text: string; error?: boolean; planId?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const n = drills.length;
  const ordered = (plans.data ?? []).slice().sort((a, b) => (b.updated_at || "").localeCompare(a.updated_at || ""));

  const go = async () => {
    setMsg(null);
    const blocks = drills.map(d => ({ type: "drill" as const, drill_id: d.id, drill_name: d.drill_name }));
    if (mode === "existing" && !planId) { setMsg({ text: "Choose a plan.", error: true }); return; }
    if (mode === "new" && !title.trim()) { setMsg({ text: "Give the new plan a name.", error: true }); return; }
    setBusy(true);
    try {
      const id = mode === "existing" ? (await appendDrillsToPlan(planId, blocks), planId) : await createPlanWithDrills(club, title.trim(), date || null, blocks, coach);
      logEvent(userId, club, "core_task", "drills_attach", { plan_id: id, count: n, mode });
      qc.invalidateQueries({ queryKey: ["plans", club] });
      qc.invalidateQueries({ queryKey: ["plan", id] });
      onDone();
      setMsg({ text: "Attached.", planId: id });
    } catch (e) { console.error(e); setMsg({ text: "Attach failed — " + ((e as Error).message || "please try again."), error: true }); }
    finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title={`Attach ${n} drill${n > 1 ? "s" : ""}`}>
      <div className="seg seg-2" role="group" aria-label="Attach to">
        <button type="button" className={"seg-btn" + (mode === "existing" ? " on" : "")} aria-pressed={mode === "existing"} onClick={() => setMode("existing")}>Existing plan</button>
        <button type="button" className={"seg-btn" + (mode === "new" ? " on" : "")} aria-pressed={mode === "new"} onClick={() => setMode("new")}>New plan</button>
      </div>
      {mode === "existing" ? (
        <>
          <label htmlFor="at-plan">Plan</label>
          <select id="at-plan" value={planId} onChange={e => setPlanId(e.target.value)}>
            <option value="">{plans.isLoading ? "Loading plans…" : plans.error ? "— could not load plans —" : "— choose a plan —"}</option>
            {ordered.map(p => <option key={p.id} value={p.id}>{p.title}{p.intended_date ? ` (${fmtDate(p.intended_date)})` : ""}</option>)}
          </select>
        </>
      ) : (
        <>
          <label htmlFor="at-title">New plan name</label>
          <input id="at-title" type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Fly drills block" />
          <label htmlFor="at-date">Session date <span className="dim">(optional)</span></label>
          <input id="at-date" type="date" value={date} onChange={e => setDate(e.target.value)} />
          <p className="hint">Open the plan afterwards to set its squad.</p>
        </>
      )}
      {!msg?.planId && <button type="button" className="btn primary wide" onClick={go} disabled={busy}>{busy ? "Attaching…" : "Attach"}</button>}
      {msg && <p className={"msg" + (msg.error ? " error" : "")} role={msg.error ? "alert" : "status"}>{msg.text}</p>}
      {msg?.planId && (
        <div className="btn-row gap-top">
          <button type="button" className="btn primary" onClick={() => navigate(`/sessions/${msg.planId}`)}>Open the plan</button>
          <button type="button" className="btn" onClick={onClose}>Done</button>
        </div>
      )}
    </Modal>
  );
}
