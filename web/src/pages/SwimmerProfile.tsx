import { lazyPage } from "../lib/lazyPage";
import { Suspense, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthProvider";
import { useClub } from "../club/ClubProvider";
import { canEdit, sectionLevel } from "../lib/access";
import { loadFbSwimmers } from "../lib/feedback";
import { parseTimeStr, type ResultRow } from "../lib/results";
import {
  deleteStopwatchTime, loadAttendanceMonths, monthName, loadFeedbackArchive, loadReportData, loadResults, loadStopwatchTimes, loadSwimmer, swTimeLabel
} from "../lib/swimmers";
import { PDF_SECTIONS, shareSwimmerPdf, type PdfSection } from "../lib/swimmerPdf";
import { AREA_RATINGS, askAIReportSummary, type AreaRating, type ReportSummary } from "../lib/reportSummary";
import { Modal } from "../components/Modal";
import { fmtDate } from "../lib/util";
import { fmtSessions } from "../lib/attendance";
import { EntryBody } from "../components/feedbackParts";
import { AwardsProfileCard, ProfileAwardTokens } from "../components/awardParts";

const EventChart = lazyPage(() => import("../components/EventChart"));
const TestSetCard = lazyPage(() => import("../components/TestSetCard"));
const ResultsTab = lazyPage(() => import("./swimmer/ResultsTab").then(x => ({ default: x.ResultsTab })));
const MedicalCard = lazyPage(() => import("./membership/AthleteProfile").then(x => ({ default: x.MedicalCard })));

/** Full page on phones; `inPane` when shown beside the Swimmers list on a wide screen (A-123). */
export function SwimmerProfile({ inPane = false }: { inPane?: boolean }) {
  const { id } = useParams();
  const { access } = useAuth();
  const { club, clubId } = useClub();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "results" ? "results" : "profile";
  const setTab = (t: "profile" | "results") => setParams(t === "results" ? { tab: "results" } : {}, { replace: true });
  const [event, setEvent] = useState<string | null>(null);
  const [pdf, setPdf] = useState<{ busy: boolean; msg?: string }>({ busy: false });
  const [pdfOpen, setPdfOpen] = useState(false);
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMsg, setAiMsg] = useState<string | null>(null);
  const canAI = canEdit(sectionLevel(access, "feedback"));
  // Sections to include, remembered on this device for next time.
  const canAwards = sectionLevel(access, "awards") !== "N";
  const pdfChoices = PDF_SECTIONS.filter(s => s.key !== "awards" || canAwards);
  const [parts, setParts] = useState<Record<PdfSection, boolean>>(() => {
    const all = { attendance: true, pbs: true, tests: true, awards: true, feedback: true };
    try { return { ...all, ...JSON.parse(localStorage.getItem("swimmerPdfParts") || "{}") }; } catch { return all; }
  });
  const saveParts = (next: Record<PdfSection, boolean>) => {
    setParts(next);
    try { localStorage.setItem("swimmerPdfParts", JSON.stringify(next)); } catch { /* not kept */ }
  };
  const setAll = (v: boolean) => saveParts(Object.fromEntries(PDF_SECTIONS.map(s => [s.key, v])) as Record<PdfSection, boolean>);
  const anyPart = pdfChoices.some(s => parts[s.key]);

  const swimmer = useQuery({ queryKey: ["swimmer", id], enabled: !!id, queryFn: () => loadSwimmer(id!) });
  const att = useQuery({ queryKey: ["swp_att", id], enabled: !!id, queryFn: () => loadAttendanceMonths(id!) });
  const results = useQuery({ queryKey: ["swp_results", id], enabled: !!id, queryFn: () => loadResults(id!) });
  const sw = swimmer.data;

  const makePdf = async (withSummary: ReportSummary | null) => {
    if (!sw) return;
    setPdf({ busy: true });
    try {
      await shareSwimmerPdf(sw, club ?? "", await loadReportData(sw.id, canAwards && parts.awards ? clubId : null), parts.feedback ? withSummary : null, parts);
      setPdf({ busy: false }); setPdfOpen(false); setSummary(null);
    }
    catch (e) { setPdf({ busy: false, msg: "Couldn't create the PDF — " + (e as Error).message }); }
  };
  const summarise = async () => {
    if (!sw) return;
    setAiBusy(true); setAiMsg(null);
    try { setSummary(await askAIReportSummary(sw.id)); }
    catch (e) { setAiMsg((e as Error).message); }
    finally { setAiBusy(false); }
  };

  if (sectionLevel(access, "roster") === "N") {
    return <><div className="page-head"><h1>Swimmer</h1></div><p className="notice warn">Your role doesn't have access to swimmer profiles.</p></>;
  }

  return (
    <>
      {inPane
        ? <div className="pane-close"><button type="button" className="btn small" aria-label="Close profile" onClick={() => navigate("/swimmers")}>Close ✕</button></div>
        : <p className="crumb"><Link to="/swimmers">‹ Swimmers</Link></p>}
      <section className="card">
        {!inPane && <SwitchSwimmer currentId={id} onPick={sid => { setEvent(null); navigate(`/swimmers/${sid}${tab === "results" ? "?tab=results" : ""}`); }} />}
        {swimmer.isLoading && <p className="dim">Loading…</p>}
        {swimmer.error && <p className="msg error">Couldn't load this swimmer.</p>}
        {swimmer.data === null && <p className="notice warn">This swimmer isn't on record, or your role can't see them.</p>}
        {sw && (
          <>
            <div className="profile-head">
              <div>
                {sectionLevel(access, "awards") !== "N" && <ProfileAwardTokens swimmerId={sw.id} />}
                {inPane ? <h2 className="profile-name">{sw.full_name}</h2> : <h1 className="profile-name">{sw.full_name}</h1>}
                <p className="dim">{[sw.squad, sw.age != null ? `Age ${sw.age}` : null, sw.date_of_birth ? `Born ${sw.date_of_birth.slice(0, 4)}` : null].filter(Boolean).join(" · ")}</p>
              </div>
              <button type="button" className="btn small" onClick={() => { setPdf({ busy: false }); setPdfOpen(true); }} disabled={pdf.busy}>{pdf.busy ? "Building PDF…" : "PDF report"}</button>
            </div>
            {pdf.msg && !pdfOpen && <p className="msg error" role="alert">{pdf.msg}</p>}
            <p className="hint">Choose which parts go in the PDF: attendance, personal bests, test sets, Club Awards and feedback.</p>
            <Modal open={pdfOpen} onClose={() => setPdfOpen(false)} title="PDF report" wide={!!summary}>
              {!summary && (
                <>
                  <fieldset className="pdf-parts">
                    <legend>Include</legend>
                    <div className="pdf-quick">
                      <button type="button" className="btn small" onClick={() => setAll(true)}>All</button>
                      <button type="button" className="btn small" onClick={() => setAll(false)}>None</button>
                    </div>
                    {pdfChoices.map(s => (
                      <label key={s.key} className="pdf-part">
                        <input type="checkbox" checked={parts[s.key]} onChange={e => saveParts({ ...parts, [s.key]: e.target.checked })} />
                        {s.label}
                      </label>
                    ))}
                  </fieldset>
                  {!anyPart && <p className="msg error">Tick at least one part.</p>}
                  <div className="pdf-choice">
                    {parts.feedback && canAI ? (
                      <>
                        <button type="button" className="btn" onClick={() => makePdf(null)} disabled={pdf.busy || aiBusy}>
                          {pdf.busy ? "Building PDF…" : "Create PDF – all feedback notes"}
                        </button>
                        <button type="button" className="btn primary" onClick={summarise} disabled={pdf.busy || aiBusy}>
                          {aiBusy ? "Summarising…" : "Parent summary (AI)"}
                        </button>
                      </>
                    ) : (
                      <button type="button" className="btn primary" onClick={() => makePdf(null)} disabled={pdf.busy || !anyPart}>
                        {pdf.busy ? "Building PDF…" : "Create PDF"}
                      </button>
                    )}
                  </div>
                  {parts.feedback && canAI && <p className="hint">Parent summary: AI reads every coach's feedback and writes a short, plain-English page for parents showing each area and what needs developing. You check and edit it before the PDF is made.</p>}
                  {aiMsg && <p className="msg error" role="alert">{aiMsg}</p>}
                </>
              )}
              {summary && <SummaryEditor value={summary} onChange={setSummary} />}
              {summary && (
                <div className="btn-row sum-actions">
                  <button type="button" className="btn" onClick={() => setSummary(null)} disabled={pdf.busy}>Back</button>
                  <button type="button" className="btn primary" onClick={() => makePdf(summary)} disabled={pdf.busy}>{pdf.busy ? "Building PDF…" : "Create PDF"}</button>
                </div>
              )}
              {pdf.msg && <p className="msg error" role="alert">{pdf.msg}</p>}
            </Modal>
          </>
        )}
      </section>

      {sw && (
        <div className="seg seg-2 tabs profile-tabs" role="tablist" aria-label="Swimmer profile">
          <button type="button" role="tab" aria-selected={tab === "profile"} className={"seg-btn" + (tab === "profile" ? " on" : "")} onClick={() => setTab("profile")}>Profile</button>
          <button type="button" role="tab" aria-selected={tab === "results"} className={"seg-btn" + (tab === "results" ? " on" : "")} onClick={() => setTab("results")}>Results</button>
        </div>
      )}

      {sw && tab === "results" && (
        <Suspense fallback={<section className="card"><p className="dim">Loading results…</p></section>}><ResultsTab swimmerId={sw.id} /></Suspense>
      )}

      {sw && tab === "profile" && (
        <div className="profile-grid">
          <section className="card">
            <h2 className="card-title">Attendance</h2>
            {att.error && <p className="msg error">Couldn't load attendance.</p>}
            {!att.data && !att.error && <p className="dim">Loading…</p>}
            {att.data && (
              <>
                <div className="stat-row">
                  <div className="stat"><span className="stat-label">Hours trained · {monthName(att.data[0].month)}</span><span className="stat-value">{fmtSessions(att.data[0].hours)}</span><span className="stat-note">{fmtSessions(att.data[1].hours)} last month</span></div>
                  <div className="stat"><span className="stat-label">Sessions attended · {monthName(att.data[0].month)}</span><span className="stat-value">{fmtSessions(att.data[0].sessions)}</span><span className="stat-note">{att.data[0].pct != null ? `${att.data[0].pct}% of ${att.data[0].counted}` : "none marked"}</span></div>
                </div>
                <div className="table-wrap">
                  <table className="data">
                    <caption className="sr-only">Attendance by month</caption>
                    <thead><tr><th scope="col">Month</th><th scope="col" className="num">Hours</th><th scope="col" className="num">Sessions</th><th scope="col" className="num">%</th></tr></thead>
                    <tbody>
                      {att.data.map(m => (
                        <tr key={m.month}>
                          <th scope="row">{monthName(m.month)}</th>
                          <td className="num">{fmtSessions(m.hours)}</td>
                          <td className="num">{fmtSessions(m.sessions)}{m.counted ? <span className="cell-sub">of {m.counted}</span> : null}</td>
                          <td className="num">{m.pct == null ? "–" : `${m.pct}%`}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            <p className="hint">Hours: In = the whole session, Partial = the minutes attended. Sessions: a partial counts as the part attended. Excused isn't counted.</p>
          </section>

          <section className="card">
            {event
              ? <EventDetail event={event} rows={results.data ?? []} onBack={() => setEvent(null)} />
              : <PbList rows={results.data ?? []} loading={results.isLoading} error={!!results.error} onOpen={setEvent} />}
          </section>

          {sectionLevel(access, "awards") !== "N" && <AwardsProfileCard swimmerId={sw.id} squadId={sw.squad_id ?? null} canAssess={canEdit(sectionLevel(access, "awards"))} />}
          <Suspense fallback={<section className="card"><h2 className="card-title">Test sets</h2><p className="dim">Loading…</p></section>}><TestSetCard swimmerId={sw.id} /></Suspense>
          {sectionLevel(access, "medical") !== "N" && <Suspense fallback={null}><MedicalCard swimmerId={sw.id} /></Suspense>}
          <StopwatchCard swimmerId={sw.id} canDelete={canEdit(sectionLevel(access, "stopwatch"))} />
          <FeedbackArchive swimmerId={sw.id} />
        </div>
      )}
    </>
  );
}

function SwitchSwimmer({ currentId, onPick }: { currentId?: string; onPick: (id: string) => void }) {
  const { club } = useClub();
  const [q, setQ] = useState("");
  const list = useQuery({ queryKey: ["fb_swimmers", club, ""], enabled: !!club, queryFn: () => loadFbSwimmers(club!, null) });
  const t = q.trim().toLowerCase();
  const hits = t ? (list.data ?? []).filter(s => s.id !== currentId && s.full_name.toLowerCase().includes(t)).slice(0, 12) : [];
  return (
    <div className="search-box switch">
      <label htmlFor="swp-search" className="sr-only">Find another swimmer</label>
      <input id="swp-search" data-shortcut="search" type="search" placeholder="Find another swimmer…" autoComplete="off" value={q} onChange={e => setQ(e.target.value)} />
      {t && (
        <ul className="search-results">
          {hits.length === 0 && <li className="dim">No matches</li>}
          {hits.map(s => <li key={s.id}><button type="button" onClick={() => { setQ(""); onPick(s.id); }}><span>{s.full_name}</span>{s.squad && <span className="chip">{s.squad}</span>}</button></li>)}
        </ul>
      )}
    </div>
  );
}

export function PbList({ rows, loading, error, onOpen }: { rows: ResultRow[]; loading: boolean; error: boolean; onOpen: (event: string) => void }) {
  // Current PBs = rows already flagged is_pb (the same flag the rest of the app uses).
  const pbs = rows.filter(r => r.is_pb).sort((a, b) => a.event.localeCompare(b.event) || a.course.localeCompare(b.course));
  return (
    <>
      <h2 className="card-title">Personal bests <span className="dim">(tap an event for its history)</span></h2>
      {loading && <p className="dim">Loading…</p>}
      {error && <p className="msg error">Couldn't load results.</p>}
      {!loading && !error && pbs.length === 0 && <p className="dim">No personal bests on record.</p>}
      <ul className="pb-list">
        {pbs.map(r => (
          <li key={r.event + r.course}>
            <button type="button" onClick={() => onOpen(r.event)}>
              <span className="pb-event">{r.event}</span>
              <span className={"course " + r.course}>{r.course}</span>
              <span className="pb-time">{r.swim_time_display || "—"}</span>
              <span className="pb-date">{fmtDate(r.meet_date)}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

export function EventDetail({ event, rows, onBack }: { event: string; rows: ResultRow[]; onBack: () => void }) {
  const swims = useMemo(() => rows.filter(r => r.event === event && parseTimeStr(r.swim_time_display) != null)
    .sort((a, b) => a.meet_date.localeCompare(b.meet_date)), [rows, event]);
  return (
    <>
      <button type="button" className="link-btn" onClick={onBack}>‹ Back to personal bests</button>
      <h2 className="card-title">{event}</h2>
      <Suspense fallback={<p className="dim">Loading chart…</p>}><EventChart rows={swims} /></Suspense>
      <ul className="swim-list">
        {swims.length === 0 && <li className="dim">No history for this event.</li>}
        {swims.slice().reverse().map((r, i) => (
          <li key={i}>
            <span className="fb-date">{fmtDate(r.meet_date)}</span>
            <span className={"course " + r.course}>{r.course}</span>
            {r.is_pb && <span className="pb-tag">PB</span>}
            <strong>{r.swim_time_display}</strong>
            {r.meet_name && <span className="dim">{r.meet_name}</span>}
          </li>
        ))}
      </ul>
    </>
  );
}

function StopwatchCard({ swimmerId, canDelete }: { swimmerId: string; canDelete: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["stopwatch_times", swimmerId], queryFn: () => loadStopwatchTimes(swimmerId) });
  const [confirm, setConfirm] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const del = async (id: string) => {
    setErr(null);
    try { await deleteStopwatchTime(id); setConfirm(null); qc.invalidateQueries({ queryKey: ["stopwatch_times", swimmerId] }); }
    catch (e) { setErr("Couldn't delete: " + (e as Error).message); }
  };
  return (
    <section className="card">
      <h2 className="card-title">Stopwatch times <span className="dim">(training)</span></h2>
      {q.isLoading && <p className="dim">Loading…</p>}
      {q.error && <p className="msg error">Couldn't load stopwatch times.</p>}
      {q.data && q.data.length === 0 && <p className="dim">No stopwatch times yet.</p>}
      {err && <p className="msg error" role="alert">{err}</p>}
      <ul className="swt-list">
        {q.data?.map(r => (
          <li key={r.id}>
            <div>
              <strong>{r.distance_m}m {r.stroke}</strong>
              <span className="dim">{[fmtDate(r.session_date), r.course, swTimeLabel(r)].filter(Boolean).join(" · ")}{r.note ? ` — ${r.note}` : ""}</span>
            </div>
            <div className="swt-right">
              <span className="swt-time">{r.time_display}</span>
              {canDelete && (confirm === r.id
                ? <span className="swt-confirm"><button type="button" className="btn small danger" onClick={() => del(r.id)}>Delete</button><button type="button" className="btn small" onClick={() => setConfirm(null)}>Keep</button></span>
                : <button type="button" className="link-btn swt-del" onClick={() => setConfirm(r.id)}>delete</button>)}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function FeedbackArchive({ swimmerId }: { swimmerId: string }) {
  const q = useQuery({ queryKey: ["fb_history", swimmerId], queryFn: () => loadFeedbackArchive(swimmerId) });
  return (
    <section className="card">
      <div className="card-head top">
        <h2 className="card-title">Feedback archive {q.data && q.data.length > 0 && <span className="dim">({q.data.length})</span>}</h2>
        <Link className="btn small" to={`/feedback?swimmer=${swimmerId}`}>Open in Feedback</Link>
      </div>
      {q.isLoading && <p className="dim">Loading…</p>}
      {q.error && <p className="msg error">Couldn't load feedback.</p>}
      {q.data && q.data.length === 0 && <p className="dim">No feedback on record.</p>}
      {q.data?.map(r => <div key={r.id} className="archive-item"><EntryBody e={r} /></div>)}
    </section>
  );
}

/** Coach check of the AI parent summary before it goes into the PDF.
 *  Phone: one column. Desktop (wide modal): areas in two columns. */
function SummaryEditor({ value, onChange }: { value: ReportSummary; onChange: (v: ReportSummary) => void }) {
  const set = (p: Partial<ReportSummary>) => onChange({ ...value, ...p });
  const setArea = (i: number, p: Partial<ReportSummary["areas"][number]>) => set({ areas: value.areas.map((a, k) => (k === i ? { ...a, ...p } : a)) });
  return (
    <div className="sum-edit">
      {value.coach_checks.length > 0 && (
        <div className="notice warn">
          <strong>Check before sharing</strong>
          <ul>{value.coach_checks.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </div>
      )}
      <label className="sum-label">Overall<textarea rows={3} value={value.headline} onChange={e => set({ headline: e.target.value })} /></label>
      <fieldset className="sum-fs">
        <legend>What to work on next</legend>
        {value.priorities.map((p, i) => (
          <div key={i} className="sum-pri">
            <textarea rows={2} aria-label={`Priority ${i + 1}`} value={p} onChange={e => set({ priorities: value.priorities.map((x, k) => (k === i ? e.target.value : x)) })} />
            <button type="button" className="icon-btn plain" aria-label={`Remove priority ${i + 1}`} onClick={() => set({ priorities: value.priorities.filter((_, k) => k !== i) })}>✕</button>
          </div>
        ))}
        {value.priorities.length < 3 && <button type="button" className="btn small" onClick={() => set({ priorities: [...value.priorities, ""] })}>Add priority</button>}
      </fieldset>
      <fieldset className="sum-fs">
        <legend>Areas</legend>
        <div className="sum-areas">
          {value.areas.map((a, i) => (
            <div key={i} className={"sum-area r-" + a.rating.replace(" ", "-").toLowerCase()}>
              <div className="sum-area-head">
                <input aria-label="Area" value={a.area} onChange={e => setArea(i, { area: e.target.value })} />
                <select aria-label={`Where ${a.area || "this area"} is`} value={a.rating} onChange={e => setArea(i, { rating: e.target.value as AreaRating })}>
                  {AREA_RATINGS.map(r => <option key={r}>{r}</option>)}
                </select>
                <button type="button" className="icon-btn plain" aria-label={`Remove ${a.area || "area"}`} onClick={() => set({ areas: value.areas.filter((_, k) => k !== i) })}>✕</button>
              </div>
              <label className="sum-label">Going well<textarea rows={2} value={a.going_well} onChange={e => setArea(i, { going_well: e.target.value })} /></label>
              <label className="sum-label">To develop next<textarea rows={2} value={a.next_step} onChange={e => setArea(i, { next_step: e.target.value })} /></label>
            </div>
          ))}
        </div>
      </fieldset>
      <label className="sum-label">How you can help<textarea rows={2} value={value.help_at_home} onChange={e => set({ help_at_home: e.target.value })} /></label>
    </div>
  );
}
