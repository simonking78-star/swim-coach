import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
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
import { DrillInfo, DrillInfoModal, useDrills } from "../components/drillParts";
import { useMinWidth } from "../lib/device";
import { useArrowSelect } from "../lib/useArrowSelect";
import { DrillEditModal } from "../components/DrillEditModal";
import { usePlans } from "./plans/PlanList";
import { useCanReview, useReviewQueue } from "../components/vocabParts";
import { ClubTerms } from "./vocab/ClubTerms";

// Drills & Skills: the club vocabulary (A-154). Drills and skills tab: stroke filter, search, info pop-up
// (what it develops, how much it's used in plans), create/edit, export to PDF, attach to a session plan.
// Club terms tab: the other shorthand coaches write. Reviewers (head coach, club admin) also see the
// review list of new entries; coaches don't see that their entries are reviewed.
//
// A-123 part 5: the open drill is ?drill=<id>. On screens 1280px and wider it shows beside a compact
// list (Up / Down move through the filtered list); narrower screens get the pop-up as before. The open
// drill is looked up in the whole library, so changing the search or stroke filter never closes it.

export function Drills() {
  const { access, session } = useAuth();
  const level = sectionLevel(access, "plans");
  const editable = canEdit(level);
  const { club } = useClub();
  const drills = useDrills(club);
  const wide = useMinWidth(1280);
  const [params, setParams] = useSearchParams();
  const openId = params.get("drill");
  const [stroke, setStroke] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<FullDrill | "new" | null>(null);
  const [attaching, setAttaching] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [tab, setTab] = useState<"drills" | "terms">("drills");
  const reviewer = useCanReview(club);
  const queue = useReviewQueue(club, reviewer.data === true);
  const listRef = useRef<HTMLDivElement>(null);
  const [listMax, setListMax] = useState<number | null>(null);
  const paneRef = useRef<HTMLElement>(null);

  const all = drills.data ?? [];
  const strokes = useMemo(() => [...new Set(all.map(d => d.stroke).filter((s): s is string => !!s))].sort(), [all]);
  const shown = filterDrills(all, stroke, q);
  const openDrill = (tab === "drills" && openId && all.find(d => d.id === openId)) || null;
  const split = wide && !!openDrill;

  // Opening, moving and closing replace the history entry: browser Back leaves the page.
  const setOpen = (id: string | null) => {
    if ((id ?? null) === openId) return;
    const p = new URLSearchParams(params);
    if (id) p.set("drill", id); else p.delete("drill");
    setParams(p, { replace: true });
  };

  useArrowSelect({ ids: shown.map(d => d.id), selectedId: openDrill?.id, onSelect: id => setOpen(id), enabled: split, searchId: "dl-search", paneSelector: ".pane-detail" });

  // A link to a drill that isn't in this club's library (or one since removed): plain grid.
  useEffect(() => {
    if (openId && drills.data && !drills.data.some(d => d.id === openId)) setOpen(null);
  }, [openId, drills.data]); // eslint-disable-line react-hooks/exhaustive-deps

  // A club change closes the open drill and clears ticked drills (they belong to the old club).
  // The first club arriving on load is not a change, so a link to a drill stays open.
  const prevClub = useRef(club);
  useEffect(() => {
    if (prevClub.current === club) return;
    if (prevClub.current == null) { prevClub.current = club; return; }
    prevClub.current = club;
    setTicked(new Set());
    setOpen(null);
  }, [club]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the open drill's row in view (links, arrow keys, filter changes) and start its pane at the top.
  useEffect(() => {
    if (!split || !openId) return;
    listRef.current?.querySelector<HTMLElement>(`li[data-id="${openId}"]`)?.scrollIntoView({ block: "nearest" });
  }, [split, openId, drills.data, stroke, q, listMax]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { paneRef.current?.scrollTo(0, 0); }, [openId]);

  // The split list's shared max-height assumes it sits just under the top bar, but here the page
  // head and tabs sit above it, so its foot (and the sticky "Attach to plan" bar) would start below
  // the screen. Size it to end at the bottom of the screen from where it starts on the page.
  useLayoutEffect(() => {
    if (!split) return;
    const fit = () => {
      // Measure the layout, not the list: a stuck sticky list reports its stuck position.
      const el = listRef.current?.parentElement;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const h = Math.max(240, Math.floor(window.innerHeight - top - 12));
      setListMax(m => (m === h ? m : h));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  });

  if (level === "N") return <><div className="page-head"><h1>Drills &amp; Skills</h1></div><p className="notice warn">Your role doesn't have access to the drills library.</p></>;

  const toggle = (id: string) => setTicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const exportPdf = async (d: FullDrill) => { setExporting(d.id); try { await exportDrillPdf(d); } catch (e) { console.error(e); } finally { setExporting(null); } };
  // Close ✕: back to the full grid, with focus on the drill that was open.
  const close = () => {
    const id = openId;
    setOpen(null);
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`li[data-id="${id}"] .drill-tile-main`)?.focus());
  };
  const showTab = (t: "drills" | "terms") => { setTab(t); if (t === "terms") setOpen(null); };
  const actions = (d: FullDrill) => <>
    {editable && <button type="button" className="link-btn" onClick={() => setEditing(d)} aria-label={`Edit ${d.drill_name}`}>Edit</button>}
    <button type="button" className="link-btn" onClick={() => exportPdf(d)} disabled={exporting === d.id} aria-label={`Export ${d.drill_name} as PDF`}>{exporting === d.id ? "…" : "Export"}</button>
  </>;
  const check = (d: FullDrill, on: boolean) => editable
    ? <label className="drill-check"><input type="checkbox" checked={on} onChange={() => toggle(d.id)} /><span className="sr-only">Select {d.drill_name}</span></label>
    : <span />;

  return (
    <>
      <div className="page-head row">
        <div>
          <h1><span aria-hidden="true">🧩</span> Drills &amp; Skills</h1>
          {!split && <p className="dim">The club's drills, skills and shorthand{editable && tab === "drills" ? " — select drills to attach them to a session plan" : ""}</p>}
        </div>
        {editable && tab === "drills" && <button type="button" className="btn primary" data-shortcut="new" onClick={() => setEditing("new")}>+ New drill / skill</button>}
      </div>
      {LEVEL_NOTE[level] && <p className="notice">{LEVEL_NOTE[level]}</p>}
      {reviewer.data === true && !!queue.data?.length && (
        <p className="notice"><strong>{queue.data.length}</strong> new {queue.data.length === 1 ? "entry" : "entries"} from coaches to look at. <Link to="/drills/review">Review now</Link></p>
      )}
      <div className="seg seg-2" role="group" aria-label="Show">
        <button type="button" className={"seg-btn" + (tab === "drills" ? " on" : "")} aria-pressed={tab === "drills"} onClick={() => showTab("drills")}>Drills &amp; skills</button>
        <button type="button" className={"seg-btn" + (tab === "terms" ? " on" : "")} aria-pressed={tab === "terms"} onClick={() => showTab("terms")}>Club terms</button>
      </div>
      {tab === "terms" ? <ClubTerms club={club} editable={editable} reviewer={reviewer.data === true} /> : <>

      <div className={"pane-layout drill-layout" + (split ? " split" : "")}>
      <div className="pane-list" ref={listRef} style={split && listMax ? { maxHeight: listMax } : undefined}>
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
            const on = ticked.has(d.id);
            if (split) {
              const cur = d.id === openDrill?.id;
              return (
                <li key={d.id} data-id={d.id} className={"drill-tile compact" + (on ? " ticked" : "") + (cur ? " current" : "")}>
                  {check(d, on)}
                  <button type="button" className="drill-tile-main" aria-current={cur ? "true" : undefined} onClick={() => setOpen(d.id)}>
                    <span className="drill-name">{d.drill_name}</span>
                    {d.stroke && <span className="chip">{d.stroke}</span>}
                  </button>
                </li>
              );
            }
            return (
              <li key={d.id} data-id={d.id} className={"drill-tile" + (on ? " ticked" : "")}>
                <div className="drill-tile-top">
                  {check(d, on)}
                  <span className="drill-tile-actions">{actions(d)}</span>
                </div>
                <button type="button" className="drill-tile-main" onClick={() => setOpen(d.id)}>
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

      {ticked.size > 0 && (
        <div className="attach-bar" role="region" aria-label="Selected drills">
          <span><strong>{ticked.size}</strong> selected</span>
          <span className="btn-row">
            <button type="button" className="btn small" onClick={() => setTicked(new Set())}>Clear</button>
            <button type="button" className="btn small primary" onClick={() => setAttaching(true)}>Attach to plan</button>
          </span>
        </div>
      )}
      </div>

      {split && openDrill && (
        <section className="pane-detail drill-pane" aria-label="Drill details" ref={paneRef}>
          <div className="pane-close"><button type="button" className="btn small" aria-label="Close drill" onClick={close}>Close ✕</button></div>
          <div className="card">
            <div className="drill-pane-head">
              <h2>{openDrill.drill_name}</h2>
              <span className="drill-tile-actions">{actions(openDrill)}</span>
            </div>
            <DrillInfo drill={openDrill} club={club} />
          </div>
        </section>
      )}
      </div>

      </>}

      <DrillInfoModal drillId={!wide && openDrill ? openDrill.id : null} list={all} club={club} onClose={() => { if (!wide) setOpen(null); }} />
      {editing && <DrillEditModal drill={editing === "new" ? null : editing} club={club!} onClose={() => setEditing(null)} />}
      {attaching && <AttachModal drills={all.filter(d => ticked.has(d.id))} club={club!} userId={session?.user.id}
        onClose={() => setAttaching(false)} onDone={() => setTicked(new Set())} />}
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
