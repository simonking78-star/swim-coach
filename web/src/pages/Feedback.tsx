import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthProvider";
import { useClub } from "../club/ClubProvider";
import { ClubPicker } from "../club/ClubPicker";
import { LEVEL_NOTE, canEdit, sectionLevel } from "../lib/access";
import { loadPlanOptions, loadSquadNames } from "../lib/attendance";
import {
  CATEGORIES, MAX_FILE_MB, catLabel, loadCriteria, loadDrills, loadFbSwimmers, loadRecentSwimmerFeedback, loadSwimmerHistory,
  saveSwimmerFeedback, toThreads, validateSwimmerDraft,
  type Drill, type EntryType, type FbEntry, type SwimmerLite, type Thread
} from "../lib/feedback";
import { RemedialPicker, composeRemedial, cueFrom } from "../components/RemedialPicker";
import { quickMeasureFor } from "../lib/measures";
import { shareFeedbackPdf } from "../lib/feedbackPdf";
import { fmtDate, logEvent, todayLocal, useCoachName } from "../lib/util";
import { EntryBody, StatusBadge, StatusPicker, StepTabs, StrokeChips, ThreadCard, TypeToggle } from "../components/feedbackParts";
import { SquadFeedback } from "./SquadFeedback";
import { ParentUpdates } from "../components/ParentUpdates";
import { clubIdOf } from "../lib/clubs";
import { useMinWidth } from "../lib/device";
import { useArrowSelect } from "../lib/useArrowSelect";
import { confirmLeave, useLeaveGuard } from "../lib/leaveGuard";

type Mode = "swimmers" | "squads";

/** Tracks unsaved work in the side-by-side view's form and parent update. */
function useDirtyFlags() {
  const flags = useRef({ form: false, update: false });
  const set = (kind: "form" | "update", v: boolean) => { flags.current[kind] = v; };
  const clear = () => { flags.current = { form: false, update: false }; };
  return { flags, set, clear };
}

export function Feedback() {
  const { access } = useAuth();
  const level = sectionLevel(access, "feedback");
  const [params, setParams] = useSearchParams();
  const mode: Mode = params.get("mode") === "squads" ? "squads" : "swimmers";
  // Parents and swimmers (CR) only read their own record: no squad mode.
  const squadsAllowed = level !== "CR" && level !== "N";
  // A-123 part 4: switching to Squads asks before an unsaved entry is lost.
  const setMode = (m: Mode) => { if (m === mode || !confirmLeave()) return; const p = new URLSearchParams(params); m === "squads" ? p.set("mode", "squads") : p.delete("mode"); setParams(p, { replace: true }); scrollTo(0, 0); };
  // A-123 part 3: on screens 1280px and wider, coaches get the swimmer list beside the
  // feedback pane. Parents and swimmers keep the single-column view.
  const wide = useMinWidth(1280);
  const split = wide && squadsAllowed && mode === "swimmers";

  if (level === "N") {
    return <><div className="page-head"><h1>Feedback</h1></div><p className="notice warn">Your role doesn't have access to feedback.</p></>;
  }

  return (
    <div className={split ? "fb-split" : "fb-narrow"}>
      <div className="page-head">
        <h1><span aria-hidden="true">💬</span> Feedback</h1>
        {!split && <p className="dim">Every save adds a new dated entry — nothing is overwritten</p>}
      </div>
      {LEVEL_NOTE[level] && <p className="notice">{LEVEL_NOTE[level]}</p>}

      {squadsAllowed && (
        <div className="seg seg-2 fb-mode" role="tablist" aria-label="Feedback for">
          <button type="button" role="tab" aria-selected={mode === "swimmers"} className={"seg-btn" + (mode === "swimmers" ? " on" : "")} onClick={() => setMode("swimmers")}>👤 Swimmers</button>
          <button type="button" role="tab" aria-selected={mode === "squads"} className={"seg-btn" + (mode === "squads" ? " on" : "")} onClick={() => setMode("squads")}>👥 Squads</button>
        </div>
      )}

      {mode === "squads" && squadsAllowed
        ? <SquadFeedback editable={canEdit(level)} />
        : split ? <SwimmerFeedbackSplit editable={canEdit(level)} /> : <SwimmerFeedback editable={canEdit(level)} />}
    </div>
  );
}

// ===========================================================================
// Swimmer feedback
// ===========================================================================
type Tab = "pick" | "history" | "form" | "update";

/** A-159: AI parent updates — coaches who can write feedback, in clubs with the feature switched on. */
function useAiUpdates(editable: boolean) {
  const { club } = useClub();
  const { features } = useAuth();
  return editable && !!club && !!features?.some(f => f.feature === "ai_parent_updates" && (f.all_features || f.club_id === clubIdOf(club)));
}

function SwimmerFeedback({ editable }: { editable: boolean }) {
  const { club } = useClub();
  const aiUpdates = useAiUpdates(editable);
  const [params] = useSearchParams();
  const [squad, setSquad] = useState<string>("");
  const [swimmer, setSwimmer] = useState<SwimmerLite | null>(null);
  const [tab, setTab] = useState<Tab>("pick");
  const [updating, setUpdating] = useState<Thread | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  // A-123 part 4: leaving Feedback with a half-written entry or parent update asks first.
  const { flags: dirty, set: setDirty, clear: clearDirty } = useDirtyFlags();
  const leaveMessage = () => {
    const d = dirty.current;
    if (!d.form && !d.update) return null;
    return `Discard the unsaved ${d.form ? "entry" : "parent update"} for ${swimmer?.full_name ?? "this swimmer"}?`;
  };
  useLeaveGuard(leaveMessage, clearDirty, false, true);
  // On phones only the current step is mounted, so leaving the step (or changing
  // swimmer) loses what's in it: ask first.
  const okToLeaveStep = () => {
    const m = leaveMessage();
    if (!m) return true;
    if (!confirm(m)) return false;
    clearDirty();
    return true;
  };
  const changeSwimmer = () => { if (okToLeaveStep()) clearSwimmer(); };

  const squads = useQuery({ queryKey: ["fb_squads", club], enabled: !!club, queryFn: () => loadSquadNames(club!) });
  const swimmers = useQuery({ queryKey: ["fb_swimmers", club, squad], enabled: !!club, queryFn: () => loadFbSwimmers(club!, squad || null) });
  const history = useQuery({ queryKey: ["fb_history", swimmer?.id], enabled: !!swimmer, queryFn: () => loadSwimmerHistory(swimmer!.id) });
  const rows = history.data ?? [];

  // A new club or squad means a different pool of swimmers.
  useEffect(() => { setSquad(""); }, [club]);
  useEffect(() => { clearSwimmer(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [club, squad]);

  // Opened from a swimmer's profile (?swimmer=<id>): go straight to their history.
  const wanted = params.get("swimmer");
  const [usedWanted, setUsedWanted] = useState(false);
  useEffect(() => {
    if (!wanted || usedWanted || !swimmers.data) return;
    const s = swimmers.data.find(x => x.id === wanted);
    if (s) { setUsedWanted(true); pick(s); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, usedWanted, swimmers.data]);

  const pick = (s: SwimmerLite) => { setSwimmer(s); setUpdating(null); setFlash(null); setTab("history"); scrollTo(0, 0); };
  function clearSwimmer() { setSwimmer(null); setUpdating(null); setTab("pick"); }

  const startUpdate = (t: Thread) => { setUpdating(t); setFlash(null); setTab("form"); scrollTo(0, 0); };
  const onSaved = (text: string) => { setFlash(text); setUpdating(null); setTab("history"); scrollTo(0, 0); };

  return (
    <>
      <StepTabs<Tab>
        value={tab}
        onChange={t => { if (t === tab || !okToLeaveStep()) return; setTab(t); scrollTo(0, 0); }}
        tabs={[
          { key: "pick", label: "Swimmer", num: 1 },
          { key: "history", label: "History", badge: rows.length, disabled: !swimmer },
          ...(editable ? [{ key: "form" as Tab, label: "Stroke / skill", num: 2, disabled: !swimmer }] : []),
          ...(aiUpdates ? [{ key: "update" as Tab, label: "Parent update", disabled: !swimmer }] : [])
        ]}
      />

      {tab === "pick" && (
        <>
          <div className="card">
            <h2 className="card-title">1 · Swimmer</h2>
            <ClubPicker />
            <label htmlFor="fb-squad">Squad</label>
            <select id="fb-squad" value={squad} onChange={e => setSquad(e.target.value)}>
              <option value="">All squads (whole club)</option>
              {(squads.data ?? []).map(n => <option key={n} value={n}>{n}</option>)}
            </select>
            {swimmer
              ? <SelectedPill swimmer={swimmer} onClear={changeSwimmer} />
              : <SwimmerSearch swimmers={swimmers.data ?? []} loading={swimmers.isLoading} onPick={pick} />}
          </div>
          {!swimmer && club && <RecentSwimmerFeedback club={club} onOpen={id => { const s = swimmers.data?.find(x => x.id === id); if (s) pick(s); }} />}
        </>
      )}

      {tab === "history" && swimmer && (
        <SwimmerHistory swimmer={swimmer} rows={rows} loading={history.isLoading} error={history.error as Error | null}
          flash={flash} onClear={changeSwimmer} onUpdate={editable ? startUpdate : undefined} />
      )}

      {tab === "update" && swimmer && aiUpdates && <ParentUpdates key={swimmer.id} swimmer={swimmer} history={rows} onDirtyChange={d => setDirty("update", d)} />}

      {tab === "form" && swimmer && editable && (
        <SwimmerForm key={swimmer.id + (updating?.id ?? "")} swimmer={swimmer} history={rows} updating={updating}
          initialPlan={params.get("plan") ?? ""} onCancelUpdate={() => setUpdating(null)} onSaved={onSaved} onClear={changeSwimmer} onDirtyChange={d => setDirty("form", d)} />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// A-123 part 3: list beside the feedback pane (screens 1280px and wider, coaches).
// The open swimmer lives in the URL (?swimmer=<id>), so links from the swimmer
// profile and ?plan= from Attendance keep working. The whole club's list loads once
// and the squad filter and search narrow it here, so filtering never closes the
// open swimmer. The form stays mounted while you look at History, so checking an
// earlier entry doesn't lose a half-written one; leaving the swimmer asks first.
// ---------------------------------------------------------------------------
function SwimmerFeedbackSplit({ editable }: { editable: boolean }) {
  const { club } = useClub();
  const aiUpdates = useAiUpdates(editable);
  const [params, setParams] = useSearchParams();
  const id = params.get("swimmer") || undefined;
  const [q, setQ] = useState("");
  const [squad, setSquad] = useState("");
  const [tab, setTab] = useState<Tab>("history");
  // Updating-thread and "Saved" message belong to one swimmer: if the swimmer in the URL
  // changes any other way (browser Back), they don't carry over.
  const [upd, setUpd] = useState<{ sid?: string; thread: Thread | null }>({ thread: null });
  const [fl, setFl] = useState<{ sid?: string; text: string | null }>({ text: null });
  // Each form gets a run number: bumped after a save (so it starts empty), on "Discard",
  // and when the swimmer changes. A save that finishes after you've moved on carries the
  // old run number and is ignored here (the entry is still saved for its own swimmer).
  const [formRun, setFormRun] = useState(0);
  const formRunNow = useRef(formRun);
  formRunNow.current = formRun;
  const idNow = useRef(id);
  idNow.current = id;
  const { flags: dirty, set: setDirty, clear: clearDirty } = useDirtyFlags();
  const updating = upd.sid === id ? upd.thread : null;
  const flash = fl.sid === id ? fl.text : null;
  const setUpdating = (th: Thread | null) => setUpd({ sid: id, thread: th });
  const paneRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const squads = useQuery({ queryKey: ["fb_squads", club], enabled: !!club, queryFn: () => loadSquadNames(club!) });
  const swimmers = useQuery({ queryKey: ["fb_swimmers", club, ""], enabled: !!club, queryFn: () => loadFbSwimmers(club!, null) });
  const all = swimmers.data ?? [];
  const swimmer = id ? all.find(s => s.id === id) ?? null : null;
  const history = useQuery({ queryKey: ["fb_history", swimmer?.id], enabled: !!swimmer, queryFn: () => loadSwimmerHistory(swimmer!.id) });
  const rows = history.data ?? [];
  const t = q.trim().toLowerCase();
  const shown = all.filter(s => (!squad || s.squad === squad) && (!t || s.full_name.toLowerCase().includes(t)));

  const leaveMessage = () => {
    const d = dirty.current;
    if (!d.form && !d.update) return null;
    return `Discard the unsaved ${d.form ? "entry" : "parent update"} for ${swimmer?.full_name ?? "this swimmer"}?`;
  };
  const okToLeave = () => {
    const m = leaveMessage();
    if (!m) return true;
    if (!confirm(m)) return false;
    clearDirty();
    return true;
  };
  // Leaving Feedback (menu, links, closing the tab) asks the same question.
  useLeaveGuard(leaveMessage, clearDirty, true, true);
  const toTop = () => paneRef.current?.scrollTo(0, 0);
  // Choosing a swimmer replaces the history entry, so browser Back leaves Feedback
  // instead of swapping swimmers underneath a half-written entry.
  const open = (sid: string | null) => {
    if ((sid ?? undefined) === id || !okToLeave()) return;
    setUpd({ thread: null }); setFl({ text: null }); setFormRun(n => n + 1);
    // First pick opens History; moving between swimmers keeps the tab you're on.
    if (!id || !sid) setTab("history");
    const p = new URLSearchParams(params);
    if (sid) p.set("swimmer", sid); else p.delete("swimmer");
    setParams(p, { replace: true });
    toTop();
  };

  // A club change clears the filters and closes the open swimmer (they belong to the old
  // club). The first club to arrive on a fresh load isn't a change, so deep links stay open.
  const prevClub = useRef(club);
  useEffect(() => {
    if (prevClub.current === club) return;
    if (prevClub.current == null) { prevClub.current = club; return; }
    prevClub.current = club;
    setSquad(""); setQ("");
    clearDirty();
    if (id) { const p = new URLSearchParams(params); p.delete("swimmer"); setParams(p, { replace: true }); }
  }, [club]); // eslint-disable-line react-hooks/exhaustive-deps

  useArrowSelect({ ids: shown.map(s => s.id), selectedId: id, onSelect: sid => open(sid), enabled: true, searchId: "fb-search", paneSelector: ".pane-detail" });

  // Keep the open swimmer's row in view (deep links, arrow keys).
  useEffect(() => {
    if (!id) return;
    listRef.current?.querySelector<HTMLElement>(`tr[data-id="${id}"]`)?.scrollIntoView({ block: "nearest" });
  }, [id, swimmers.data]);

  const startUpdate = (th: Thread) => {
    if (dirty.current.form && !confirm(`Discard the unsaved entry for ${swimmer?.full_name ?? "this swimmer"}?`)) return;
    setDirty("form", false);
    // A new run each time, so "Discard" really clears the form even for the same string.
    setUpdating(th); setFl({ text: null }); setFormRun(n => n + 1); setTab("form"); toTop();
  };
  // savedFor: the swimmer the save was for. A save that finishes after you've moved on
  // must not touch the swimmer now open.
  const onSaved = (text: string, savedFor: string, run: number) => {
    if (savedFor !== idNow.current || run !== formRunNow.current) return;
    setDirty("form", false); setFl({ sid: savedFor, text }); setUpdating(null); setFormRun(n => n + 1); setTab("history"); toTop();
  };

  return (
    <div className="pane-layout split">
      <div className="pane-list" ref={listRef}>
        <section className="card filter-bar" aria-labelledby="fb-filters">
          <h2 id="fb-filters" className="card-title filter-title">Filters</h2>
          <ClubPicker />
          <div className="filter-fields">
            <div className="ff-search">
              <label htmlFor="fb-search">Search by name</label>
              <input id="fb-search" data-shortcut="search" type="search" placeholder="Type a name…" autoComplete="off" value={q} onChange={e => setQ(e.target.value)} />
            </div>
            <div className="field-pair">
              <div>
                <label htmlFor="fb-squad">Squad</label>
                <select id="fb-squad" value={squad} onChange={e => setSquad(e.target.value)}>
                  <option value="">All squads</option>
                  {(squads.data ?? []).map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
            </div>
          </div>
        </section>

        <section className="card">
          <h2 className="card-title">Swimmers {swimmers.data && <span className="dim">({shown.length})</span>}</h2>
          {swimmers.isLoading && <p className="dim">Loading…</p>}
          {swimmers.error && <p className="msg error">Couldn't load swimmers.</p>}
          {swimmers.data && (
            <div className="table-wrap">
              <table className="data roster">
                <caption className="sr-only">Swimmers, filtered</caption>
                <thead><tr><th scope="col">Name</th><th scope="col">Squad</th></tr></thead>
                <tbody>
                  {shown.length === 0 && <tr><td colSpan={2} className="dim">No swimmers match{t ? ` “${q.trim()}”` : " these filters"}.</td></tr>}
                  {shown.map(s => (
                    <tr key={s.id} data-id={s.id} className={"click-row" + (s.id === id ? " selected" : "")} aria-current={s.id === id ? "true" : undefined} onClick={() => open(s.id)}>
                      <th scope="row"><button type="button" className="link-btn" onClick={e => { e.stopPropagation(); open(s.id); }}>{s.full_name}</button></th>
                      <td>{s.squad || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="pane-detail fb-pane" aria-label="Swimmer feedback" ref={paneRef}>
        {!id && (
          <>
            <p className="dim fb-pane-hint">Choose a swimmer from the list to see their history{editable ? " or add feedback" : ""}.</p>
            {club && <RecentSwimmerFeedback club={club} onOpen={sid => open(sid)} />}
          </>
        )}
        {id && !swimmer && (!swimmers.data
          ? (swimmers.error ? null : <p className="dim">Loading…</p>)
          : <>
              <div className="pane-close"><button type="button" className="btn small" aria-label="Close feedback" onClick={() => open(null)}>Close ✕</button></div>
              <p className="msg error">That swimmer isn't in this club's list.</p>
            </>)}
        {swimmer && (
          <>
            <div className="fb-pane-head">
              <h2>{swimmer.full_name}{swimmer.squad && <span className="chip">{swimmer.squad}</span>}</h2>
              <button type="button" className="btn small" aria-label="Close feedback" onClick={() => open(null)}>Close ✕</button>
            </div>
            <StepTabs<Tab>
              value={tab}
              onChange={k => { setTab(k); toTop(); }}
              tabs={[
                { key: "history", label: "History", badge: rows.length },
                ...(editable ? [{ key: "form" as Tab, label: "Stroke / skill" }] : []),
                ...(aiUpdates ? [{ key: "update" as Tab, label: "Parent update" }] : [])
              ]}
            />
            <div hidden={tab !== "history"}>
              <SwimmerHistory swimmer={swimmer} rows={rows} loading={history.isLoading} error={history.error as Error | null}
                flash={flash} onClear={() => open(null)} onUpdate={editable ? startUpdate : undefined} inPane />
            </div>
            {editable && (
              <div hidden={tab !== "form"}>
                <SwimmerForm key={swimmer.id + (updating?.id ?? "") + ":" + formRun} run={formRun} swimmer={swimmer} history={rows} updating={updating}
                  initialPlan={params.get("plan") ?? ""} onCancelUpdate={() => {
                    if (dirty.current.form && !confirm("Discard what you've written and start a new entry?")) return;
                    setDirty("form", false); setUpdating(null); setFormRun(n => n + 1);
                  }} onSaved={onSaved}
                  onClear={() => open(null)} inPane onDirtyChange={d => setDirty("form", d)} />
              </div>
            )}
            {aiUpdates && (
              <div hidden={tab !== "update"}>
                <ParentUpdates key={swimmer.id} swimmer={swimmer} history={rows} onDirtyChange={d => setDirty("update", d)} />
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}


function SelectedPill({ swimmer, onClear }: { swimmer: SwimmerLite; onClear: () => void }) {
  return (
    <div className="selected-pill">
      <span><strong>{swimmer.full_name}</strong>{swimmer.squad && <span className="dim"> · {swimmer.squad}</span>}</span>
      <button type="button" className="link-btn" onClick={onClear}>Change</button>
    </div>
  );
}

function SwimmerSearch({ swimmers, loading, onPick }: { swimmers: SwimmerLite[]; loading: boolean; onPick: (s: SwimmerLite) => void }) {
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const hits = t ? swimmers.filter(s => s.full_name.toLowerCase().includes(t)).slice(0, 25) : [];
  return (
    <div className="search-box">
      <label htmlFor="fb-search">Find a swimmer</label>
      <input id="fb-search" data-shortcut="search" type="search" placeholder={loading ? "Loading swimmers…" : "Start typing a name…"} autoComplete="off"
        value={q} onChange={e => setQ(e.target.value)} aria-controls={t ? "fb-search-results" : undefined} />
      {t && (
        <ul className="search-results" id="fb-search-results">
          {hits.length === 0 && <li className="dim">No matches</li>}
          {hits.map(s => (
            <li key={s.id}>
              <button type="button" onClick={() => onPick(s)}>
                <span>{s.full_name}</span>{s.squad && <span className="chip">{s.squad}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!t && !loading && <p className="hint">{swimmers.length} swimmer{swimmers.length === 1 ? "" : "s"} in this list.</p>}
    </div>
  );
}

function RecentSwimmerFeedback({ club, onOpen }: { club: string; onOpen: (swimmerId: string) => void }) {
  const q = useQuery({ queryKey: ["fb_recent", club], queryFn: () => loadRecentSwimmerFeedback(club) });
  return (
    <section className="card">
      <h2 className="card-title">Recently logged (all swimmers)</h2>
      {q.isLoading && <p className="dim">Loading…</p>}
      {q.error && <p className="msg error">Couldn't load recent entries.</p>}
      {q.data && q.data.length === 0 && <p className="dim">No entries logged yet.</p>}
      {q.data?.map(r => (
        <div key={r.id} className="recent-item">
          <button type="button" className="link-btn recent-name" onClick={() => onOpen(r.swimmer_id)}>{r.swimmer_name}</button>
          <EntryBody e={r} />
        </div>
      ))}
    </section>
  );
}

function SwimmerHistory({ swimmer, rows, loading, error, flash, onClear, onUpdate, inPane }: {
  swimmer: SwimmerLite; rows: FbEntry[]; loading: boolean; error: Error | null; flash: string | null;
  onClear: () => void; onUpdate?: (t: Thread) => void; inPane?: boolean;
}) {
  const [stroke, setStroke] = useState<string | null>(null);
  const [pdf, setPdf] = useState<{ busy: boolean; msg?: string }>({ busy: false });
  const cats = useMemo(() => [...new Set(rows.map(r => r.category).filter(Boolean))], [rows]);
  const threads = useMemo(() => toThreads(rows, stroke), [rows, stroke]);

  const makePdf = async () => {
    setPdf({ busy: true });
    try { await shareFeedbackPdf(swimmer, rows); setPdf({ busy: false }); }
    catch (e) { console.error(e); setPdf({ busy: false, msg: "Couldn't create the PDF — " + (e as Error).message }); }
  };

  return (
    <div className="card">
      {!inPane && <SelectedPill swimmer={swimmer} onClear={onClear} />}
      {flash && <p className="msg" role="status">{flash}</p>}
      <div className="card-head">
        <h2 className="card-title">History {rows.length > 0 && <span className="dim">({rows.length} entr{rows.length === 1 ? "y" : "ies"})</span>}</h2>
        <button type="button" className="btn small" onClick={makePdf} disabled={pdf.busy || rows.length === 0}>{pdf.busy ? "Making…" : "PDF"}</button>
      </div>
      {pdf.msg && <p className="msg error" role="alert">{pdf.msg}</p>}
      <StrokeChips categories={cats} value={stroke} onChange={setStroke} />
      {loading && <p className="dim">Loading…</p>}
      {error && <p className="msg error">Couldn't load history.</p>}
      {!loading && !error && rows.length === 0 && <p className="dim">No feedback on record yet for this swimmer.</p>}
      {rows.length > 0 && threads.length === 0 && <p className="dim">No feedback for that stroke.</p>}
      {threads.map(t => <ThreadCard key={t.id} thread={t} onUpdate={onUpdate} />)}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Form
// ---------------------------------------------------------------------------
function SwimmerForm({ swimmer, history, updating, initialPlan, onCancelUpdate, onSaved, onClear, inPane, onDirtyChange, run = 0 }: {
  swimmer: SwimmerLite; history: FbEntry[]; updating: Thread | null; initialPlan: string;
  onCancelUpdate: () => void; onSaved: (msg: string, savedFor: string, run: number) => void; onClear: () => void;
  inPane?: boolean; onDirtyChange?: (dirty: boolean) => void; run?: number;
}) {
  const { session } = useAuth();
  const { club } = useClub();
  const coach = useCoachName();
  const qc = useQueryClient();
  const latest = updating?.entries[0];

  // Updating a string: keep stroke, type, criterion, status and the fix; observation starts fresh.
  const [category, setCategory] = useState(latest?.category ?? "");
  const [entryType, setEntryType] = useState<EntryType>(latest?.entry_type === "note" ? "note" : "status");
  const [criterion, setCriterion] = useState(latest?.criterion ?? "");
  const [status, setStatus] = useState<string | null>(latest?.status ?? null);
  const [observation, setObservation] = useState("");
  // Remedial action = drills/skills from the library + an optional cue.
  const [fixIds, setFixIds] = useState<string[]>(latest?.remedial_drill_ids ?? []);
  const [cue, setCue] = useState(latest?.remedial_drill_ids?.length ? "" : latest?.remedial_action ?? "");
  const library = useQuery({ queryKey: ["drills", club], enabled: !!club, queryFn: () => loadDrills(club!), staleTime: 5 * 60 * 1000 });
  const byId = useMemo(() => new Map((library.data ?? []).map(d => [d.id, d])), [library.data]);
  const fixDrills = fixIds.map(id => byId.get(id)).filter((d): d is Drill => !!d);
  // Once the library loads, split a continued string's stored text back into its cue.
  // What the form opened with, so changing only the status of a string counts as unsaved work.
  const start = useRef({ category, entryType, criterion, status, fixIds: fixIds.join(","), cue });
  const cueSeed = useRef<FbEntry | null>(latest?.remedial_drill_ids?.length ? latest : null);
  useEffect(() => {
    if (!cueSeed.current || !library.data) return;
    const e = cueSeed.current; cueSeed.current = null;
    start.current.cue = cueFrom(e.remedial_action, (e.remedial_drill_ids ?? []).map(id => byId.get(id)).filter((d): d is Drill => !!d));
    setCue(cueFrom(e.remedial_action, (e.remedial_drill_ids ?? []).map(id => byId.get(id)).filter((d): d is Drill => !!d)));
  }, [library.data, byId]);
  const loadFix = (e: FbEntry) => {
    const ids = e.remedial_drill_ids ?? [];
    setFixIds(ids);
    setCue(ids.length ? cueFrom(e.remedial_action, ids.map(id => byId.get(id)).filter((d): d is Drill => !!d)) : e.remedial_action || "");
  };
  const [notes, setNotes] = useState("");
  const [qmValue, setQmValue] = useState<string>("");
  const qm = quickMeasureFor(category);
  useEffect(() => { setQmValue(""); }, [category]);
  const [date, setDate] = useState(todayLocal().date);
  const [planId, setPlanId] = useState(initialPlan);
  const [files, setFiles] = useState<File[]>([]);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Unsaved work = anything typed or chosen beyond what the form opened with (the
  // defaulted date and plan don't count). Reported up so the list can ask before switching.
  const s0 = start.current;
  const isDirty = observation.trim() !== "" || notes.trim() !== "" || files.length > 0 || qmValue !== ""
    || category !== s0.category || entryType !== s0.entryType || criterion.trim() !== s0.criterion.trim() || status !== s0.status
    || fixIds.join(",") !== s0.fixIds || cue.trim() !== s0.cue.trim();
  const dirtyCb = useRef(onDirtyChange);
  dirtyCb.current = onDirtyChange;
  useEffect(() => { dirtyCb.current?.(isDirty); }, [isDirty]);
  useEffect(() => () => dirtyCb.current?.(false), []);

  const criteria = useQuery({ queryKey: ["fb_criteria", category], enabled: !!category, queryFn: () => loadCriteria(category) });
  const plans = useQuery({ queryKey: ["att_plans", club], enabled: !!club, queryFn: () => loadPlanOptions(club!) });

  // "Last reviewed" — same stroke and criterion already on this swimmer's record.
  const match = useMemo(() => {
    if (updating || entryType !== "status" || !category || !criterion.trim()) return null;
    const c = criterion.trim().toLowerCase();
    return history.find(r => r.category === category && r.criterion?.trim().toLowerCase() === c) ?? null;
  }, [updating, entryType, category, criterion, history]);

  const save = async () => {
    const remedial = composeRemedial(fixDrills, cue) ?? "";
    const qmNum = qm && qmValue !== "" ? Number(qmValue) : null;
    if (qm && qmNum != null && (!Number.isFinite(qmNum) || qmNum < qm.min || qmNum > qm.max)) { setMsg({ text: `${qm.label}: enter a number from ${qm.min} to ${qm.max}.`, error: true }); return; }
    const draft = { swimmerId: swimmer.id, threadId: updating?.id ?? null, entryType, category, criterion, status, observation, remedial, remedialDrillIds: fixDrills.map(d => d.id), notes, date, planId, files, coach,
      measureCode: qm && qmNum != null ? qm.code : null, measureValue: qmNum };
    const problem = validateSwimmerDraft(draft);
    if (problem) { setMsg({ text: problem, error: true }); return; }
    setMsg(null);
    setBusy("Saving…");
    try {
      const r = await saveSwimmerFeedback(draft, (i, n) => setBusy(`Uploading ${i} of ${n}…`));
      logEvent(session?.user.id, club, "core_task", "swimmer_feedback_save", { swimmer_id: swimmer.id, is_update: !!draft.threadId });
      await qc.invalidateQueries({ queryKey: ["fb_history", swimmer.id] });
      qc.invalidateQueries({ queryKey: ["fb_recent"] });
      qc.invalidateQueries({ queryKey: ["home_stats"] });
      onSaved(r === "queued"
        ? `Saved on this phone — will sync when you're back online (dated ${fmtDate(date)}).`
        : draft.threadId ? `Update added to the string — dated ${fmtDate(date)}.` : `Saved — dated ${fmtDate(date)}.`, swimmer.id, run);
    } catch (e) {
      setMsg({ text: "Save failed — " + (e as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="card fb-form">
      {!inPane && <SelectedPill swimmer={swimmer} onClear={onClear} />}
      {updating && latest && (
        <div className="updating-banner">
          <div>
            <strong>Updating: {catLabel(latest.category)}{latest.criterion ? ` — ${latest.criterion}` : ""}</strong>
            <span className="dim">Adds a new dated entry to this string (started {fmtDate(updating.entries[updating.entries.length - 1].session_date)})</span>
          </div>
          <button type="button" className="btn small" onClick={onCancelUpdate}>Start new instead</button>
        </div>
      )}

      <h2 className="card-title">{inPane ? "Stroke / skill" : "2 · Stroke / skill"}</h2>
      <label htmlFor="fb-cat" className="sr-only">Stroke or skill</label>
      <select id="fb-cat" value={category} onChange={e => setCategory(e.target.value)}>
        <option value="" disabled>Choose one…</option>
        {CATEGORIES.map(c => <option key={c} value={c}>{catLabel(c)}</option>)}
      </select>

      <TypeToggle value={entryType} onChange={setEntryType} />

      {entryType === "status" && (
        <>
          <label htmlFor="fb-crit">Criterion</label>
          <input id="fb-crit" list="fb-crit-list" autoComplete="off" placeholder="e.g. Backstroke push-off position" value={criterion} onChange={e => setCriterion(e.target.value)} />
          <datalist id="fb-crit-list">{(criteria.data ?? []).map(c => <option key={c} value={c} />)}</datalist>
          {match && (
            <div className="match-banner">
              <p><strong>Last reviewed {fmtDate(match.session_date)}</strong> <StatusBadge status={match.status} /></p>
              {(match.observation || match.note) && <p className="dim">{(match.observation || match.note)!.slice(0, 160)}</p>}
              <button type="button" className="btn small" onClick={() => {
                setObservation(match.observation || match.note || ""); loadFix(match); if (match.status) setStatus(match.status);
              }}>Load into fields to edit</button>
            </div>
          )}
          <StatusPicker value={status} onChange={setStatus} />
        </>
      )}

      <label htmlFor="fb-obs">Observation</label>
      <textarea id="fb-obs" rows={3} placeholder="What did you see? The fact of the session…" value={observation} onChange={e => setObservation(e.target.value)} />
      {qm && (
        <fieldset className="choice-set">
          <legend>Quick measure <span className="dim">(optional — tracked as a trend in Metrics &amp; Measures)</span></legend>
          {qm.kind === "legal"
            ? <div className="seg">{[["1", "Legal"], ["0", "Illegal"], ["", "Not checked"]].map(([v, l]) => (
                <button key={l} type="button" className={"seg-btn" + (qmValue === v ? " on" : "")} aria-pressed={qmValue === v} onClick={() => setQmValue(v)}>{l}</button>))}</div>
            : <label htmlFor="fb-qm">{qm.label}<input id="fb-qm" type="number" inputMode="numeric" min={qm.min} max={qm.max} value={qmValue} onChange={e => setQmValue(e.target.value)} /></label>}
          <p className="hint">{qm.kind === "legal" ? qm.label + " " : ""}{qm.hint}.</p>
        </fieldset>
      )}
      <fieldset className="choice-set">
        <legend>Remedial action <span className="dim">(optional — drills &amp; skills from the library)</span></legend>
        <RemedialPicker club={club!} category={category} idPrefix="fb-fix" value={fixDrills} onChange={ds => setFixIds(ds.map(d => d.id))} />
        <label htmlFor="fb-cue">Coaching cue <span className="dim">(optional)</span></label>
        <input id="fb-cue" type="text" placeholder="e.g. Keep the head still, lead with the hips" value={cue} onChange={e => setCue(e.target.value)} />
      </fieldset>
      <label htmlFor="fb-notes">Additional notes <span className="dim">(optional)</span></label>
      <textarea id="fb-notes" rows={2} placeholder="Anything else — effort, attitude, context…" value={notes} onChange={e => setNotes(e.target.value)} />

      <MediaPicker files={files} setFiles={setFiles} onTooBig={name => setMsg({ text: `${name} is over ${MAX_FILE_MB}MB and wasn't added — try a shorter clip or a smaller photo.`, error: true })} />

      <label htmlFor="fb-date">Date</label>
      <input id="fb-date" type="date" value={date} onChange={e => setDate(e.target.value)} />
      <label htmlFor="fb-plan">Session plan <span className="dim">(optional — the plan the swimmer worked from)</span></label>
      <select id="fb-plan" value={planId} onChange={e => setPlanId(e.target.value)}>
        <option value="">— none / not linked —</option>
        {(plans.data ?? []).map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
      </select>

      <p className="hint">Saving always adds a new dated entry — it never overwrites a previous one.</p>
      <button type="button" className="btn primary wide" onClick={save} disabled={!!busy}>{busy ?? "Save entry"}</button>
      {msg && <p className={"msg" + (msg.error ? " error" : "")} role={msg.error ? "alert" : "status"}>{msg.text}</p>}
    </div>
  );
}

function MediaPicker({ files, setFiles, onTooBig }: { files: File[]; setFiles: (f: File[]) => void; onTooBig: (name: string) => void }) {
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const previews = useMemo(() => files.map(f => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach(u => URL.revokeObjectURL(u)), [previews]);

  const add = (list: FileList | null) => {
    const next = [...files];
    for (const f of Array.from(list ?? [])) {
      if (f.size > MAX_FILE_MB * 1024 * 1024) { onTooBig(f.name); continue; }
      next.push(f);
    }
    setFiles(next);
  };

  return (
    <fieldset className="choice-set">
      <legend>Photo / video <span className="dim">(optional)</span></legend>
      <div className="seg seg-2">
        <button type="button" className="seg-btn media-btn" onClick={() => gallery.current?.click()}>🖼️ Choose from gallery</button>
        <button type="button" className="seg-btn media-btn" onClick={() => camera.current?.click()}>📷 Take photo / video</button>
      </div>
      <input ref={gallery} type="file" accept="image/*,video/*" multiple hidden onChange={e => { add(e.target.files); e.target.value = ""; }} />
      <input ref={camera} type="file" accept="image/*,video/*" capture="environment" hidden onChange={e => { add(e.target.files); e.target.value = ""; }} />
      {files.length > 0 && (
        <div className="media-grid">
          {files.map((f, i) => (
            <div key={i} className="media-item">
              {f.type.startsWith("video/") ? <video src={previews[i]} muted /> : <img src={previews[i]} alt="" />}
              {f.type.startsWith("video/") && <span className="media-play" aria-hidden="true">▶</span>}
              <button type="button" className="media-remove" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>×</button>
            </div>
          ))}
        </div>
      )}
    </fieldset>
  );
}
