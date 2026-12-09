import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../auth/AuthProvider";
import { useClub } from "../../club/ClubProvider";
import { canEdit, sectionLevel } from "../../lib/access";
import { clubIdOf } from "../../lib/clubs";
import { loadClubSquads } from "../../lib/squadOrder";
import { loadFbSwimmers } from "../../lib/feedback";
import { loadSwimmer } from "../../lib/swimmers";
import { useMinWidth } from "../../lib/device";
import { fmtDate, useCoachName } from "../../lib/util";
import {
  QUESTIONS, TECH_AREAS, WELFARE_BANNER, FIELD_LABEL, createLog, fillPrompt, loadHistory, loadLog, loadMonthFeedback,
  loadMonthStatuses, loadSwimmerLogs, monthKey, monthLabelLong, nextMonth, prevMonth, refreshSnapshot, updateLog,
  type LogPatch, type MonthlyLog, type Technique, type TextField, type TechKey
} from "../../lib/monthlyLog";
import { LogEntryView, LogMeta, SnapshotView, TechniqueTable } from "../../components/monthlyLogParts";

// Coach monthly log (spec claude/specs/coach-monthly-log.md).
// Home: pick squad + month, status chip per swimmer, "Not started" filter, progress line.
//   Phone: one card per swimmer → full-page form. Desktop (≥1280px): table on the left, the form in
//   the right pane (master-detail), URL keeps ?swimmer= so a link opens the same entry.
// Form: autosaves as you type; the data snapshot is frozen on first save and changes only on
//   "Refresh data"; question 9 is coaches-only and always sits under the welfare banner.

export function useMonthlyLogAccess() {
  const { access } = useAuth();
  const lv = sectionLevel(access, "monthlylog");
  return { can: canEdit(lv), squadOnly: lv === "SE", mySquads: new Set((access?.squads ?? []) as string[]) };
}

const STATUS_CHIP = { none: "Not started", draft: "Draft", published: "Published" } as const;

export function MonthlyLogHome() {
  const { club } = useClub();
  const { can, squadOnly, mySquads } = useMonthlyLogAccess();
  const [params, setParams] = useSearchParams();
  const wide = useMinWidth(1280);
  const navigate = useNavigate();
  const month = /^\d{4}-\d{2}-01$/.test(params.get("month") ?? "") ? params.get("month")! : monthKey();
  const squads = useQuery({
    queryKey: ["ml_squads", club], enabled: !!club,
    queryFn: () => loadClubSquads<{ id: string; name: string }>(clubIdOf(club!), "id, name")
  });
  const options = (squads.data ?? []).filter(s => !/^masters/i.test(s.name) && (!squadOnly || mySquads.has(s.id)));
  const squadId = params.get("squad") && options.some(o => o.id === params.get("squad")) ? params.get("squad")! : options[0]?.id ?? null;
  const squadName = options.find(o => o.id === squadId)?.name ?? null;
  const onlyNew = params.get("filter") === "new";
  const selected = params.get("swimmer");
  const set = (p: Record<string, string | null>) => {
    const n = new URLSearchParams(params);
    for (const [k, v] of Object.entries(p)) { if (v == null) n.delete(k); else n.set(k, v); }
    setParams(n, { replace: true });
  };

  const swimmers = useQuery({ queryKey: ["fb_swimmers", club, squadName], enabled: !!club && !!squadName, queryFn: () => loadFbSwimmers(club!, squadName) });
  const ids = (swimmers.data ?? []).map(s => s.id);
  const statuses = useQuery({ queryKey: ["ml_status", month, ids.join(",")], enabled: ids.length > 0, queryFn: () => loadMonthStatuses(ids, month) });
  const rows = (swimmers.data ?? []).map(s => ({ ...s, log: statuses.data?.[s.id] ?? null }));
  const shown = onlyNew ? rows.filter(r => !r.log) : rows;
  const published = rows.filter(r => r.log?.status === "published").length;

  if (!can) return <><div className="page-head"><h1>Monthly log</h1></div><p className="notice warn">The monthly log is for coaches of a squad, head coaches and club admins.</p></>;

  const open = (sid: string) => wide ? set({ swimmer: sid }) : navigate(`/monthly-log/${sid}?month=${month}`);

  return (
    <>
      <div className="page-head">
        <h1>Monthly log</h1>
        <p className="dim">One entry a month for each swimmer: performance and development, for the head coach and (once published) parents.</p>
      </div>
      <div className="card filter-bar ml-toolbar">
        <label>Squad
          <select value={squadId ?? ""} onChange={e => set({ squad: e.target.value, swimmer: null })}>
            {options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
        <div className="ml-month-pick" role="group" aria-label="Month">
          <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => set({ month: prevMonth(month), swimmer: null })}>‹</button>
          <input type="month" aria-label="Month" value={month.slice(0, 7)} onChange={e => e.target.value && set({ month: e.target.value + "-01", swimmer: null })} />
          <button type="button" className="icon-btn" aria-label="Next month" onClick={() => set({ month: nextMonth(month), swimmer: null })}>›</button>
        </div>
        <label className="check"><input type="checkbox" checked={onlyNew} onChange={e => set({ filter: e.target.checked ? "new" : null })} /> Not started only</label>
      </div>
      {squads.data && options.length === 0 && <p className="notice warn">You aren't linked to any squads yet. A club admin can link you in Admin → Users & roles.</p>}

      <div className={"ml-layout" + (wide && selected ? " split" : "")}>
        <section className="card ml-list">
          {rows.length > 0 && <p className="ml-progress"><strong>{published} of {rows.length}</strong> published · {monthLabelLong(month)}{squadName ? ` · ${squadName}` : ""}</p>}
          {swimmers.isLoading && <p className="dim">Loading…</p>}
          {swimmers.data && rows.length === 0 && <p className="dim">No swimmers in this squad.</p>}
          {rows.length > 0 && shown.length === 0 && <p className="dim">Every swimmer has an entry for this month.</p>}
          {wide ? (
            <div className="table-wrap">
              <table className="data ml-table">
                <caption className="sr-only">Swimmers and their monthly log status</caption>
                <thead><tr><th scope="col">Swimmer</th><th scope="col">Status</th><th scope="col">Last edited by</th><th scope="col">Last edited</th></tr></thead>
                <tbody>
                  {shown.map(r => (
                    <tr key={r.id} className={r.id === selected ? "selected" : ""} onClick={() => open(r.id)}>
                      <th scope="row"><button type="button" className="link-btn" onClick={e => { e.stopPropagation(); open(r.id); }}>{r.full_name}</button></th>
                      <td><StatusChip s={r.log?.status ?? "none"} /></td>
                      <td>{r.log?.coach_name ?? "—"}</td>
                      <td>{r.log ? fmtDate(r.log.updated_at.slice(0, 10)) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <ul className="ml-cards">
              {shown.map(r => (
                <li key={r.id}>
                  <Link to={`/monthly-log/${r.id}?month=${month}`}>
                    <span className="ml-name">{r.full_name}</span>
                    <StatusChip s={r.log?.status ?? "none"} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        {wide && selected && (
          <section className="card ml-pane" aria-label="Monthly log entry">
            <div className="card-head top">
              <span />
              <button type="button" className="icon-btn plain" aria-label="Close the entry" onClick={() => set({ swimmer: null })}>✕</button>
            </div>
            <EntryForm key={selected + month} swimmerId={selected} month={month} />
          </section>
        )}
      </div>
    </>
  );
}

function StatusChip({ s }: { s: "none" | "draft" | "published" }) {
  return <span className={"chip ml-" + s}>{STATUS_CHIP[s]}</span>;
}

/** Full-page entry (phone, or a direct link). */
export function MonthlyLogEntry() {
  const { swimmerId } = useParams();
  const [params] = useSearchParams();
  const month = /^\d{4}-\d{2}-01$/.test(params.get("month") ?? "") ? params.get("month")! : monthKey();
  const { can } = useMonthlyLogAccess();
  if (!can) return <p className="notice warn">The monthly log is for coaches of a squad, head coaches and club admins.</p>;
  return (
    <>
      <p className="crumb"><Link to={`/monthly-log?month=${month}`}>‹ Monthly log</Link></p>
      <section className="card"><EntryForm key={swimmerId! + month} swimmerId={swimmerId!} month={month} /></section>
    </>
  );
}

type SaveState = { kind: "idle" | "saving" | "saved" | "offline" | "error"; msg?: string; waiting?: number };

function EntryForm({ swimmerId, month }: { swimmerId: string; month: string }) {
  const qc = useQueryClient();
  const me = useCoachName();
  const wide = useMinWidth(1440);
  const sw = useQuery({ queryKey: ["swimmer", swimmerId], queryFn: () => loadSwimmer(swimmerId) });
  const logQ = useQuery({ queryKey: ["ml_log", swimmerId, month], queryFn: () => loadLog(swimmerId, month) });
  const lastQ = useQuery({ queryKey: ["ml_log", swimmerId, prevMonth(month)], queryFn: () => loadLog(swimmerId, prevMonth(month)) });
  const fbQ = useQuery({ queryKey: ["ml_fb", swimmerId, month], queryFn: () => loadMonthFeedback(swimmerId, month) });

  const [log, setLog] = useState<MonthlyLog | null>(null);
  const [form, setForm] = useState<LogPatch>({});
  const [save, setSave] = useState<SaveState>({ kind: "idle" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const pending = useRef<LogPatch>({});
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<number | null>(null);
  const logRef = useRef<MonthlyLog | null>(null);

  // First load: take the saved entry (or an empty form).
  useEffect(() => {
    if (logQ.data === undefined) return;
    logRef.current = logQ.data;
    setLog(logQ.data);
    setForm(logQ.data ? pick(logQ.data) : { coach_name: me, technique: {} });
  }, [logQ.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const flush = useCallback(() => {
    if (timer.current) { window.clearTimeout(timer.current); timer.current = null; }
    const patch = pending.current;
    if (!Object.keys(patch).length) return chain.current;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setSave({ kind: "offline", waiting: Object.keys(patch).length });
      return chain.current;
    }
    pending.current = {};
    setSave({ kind: "saving" });
    chain.current = chain.current.then(async () => {
      try {
        let saved: MonthlyLog;
        if (!logRef.current) {
          const r = await createLog(swimmerId, month, patch);
          saved = r.existed ? await updateLog(r.log.id, patch) : r.log;
          if (r.existed) setErr("Another coach had already started this month's entry — your changes were added to it.");
        } else {
          saved = await updateLog(logRef.current.id, patch);
        }
        logRef.current = saved; setLog(saved);
        qc.setQueryData(["ml_log", swimmerId, month], saved);
        qc.invalidateQueries({ queryKey: ["ml_status"] });
        setSave(Object.keys(pending.current).length ? { kind: "saving" } : { kind: "saved" });
      } catch (e) {
        pending.current = { ...patch, ...pending.current };   // keep the change; try again on the next edit
        setSave({ kind: "error", msg: (e as Error).message });
      }
    });
    return chain.current;
  }, [swimmerId, month, qc]);

  useEffect(() => {
    const on = () => flush();
    window.addEventListener("online", on);
    return () => { window.removeEventListener("online", on); flush(); };
  }, [flush]);

  const change = (patch: LogPatch) => {
    setForm(f => ({ ...f, ...patch }));
    pending.current = { ...pending.current, ...patch };
    setSave(s => (s.kind === "offline" ? { kind: "offline", waiting: Object.keys(pending.current).length } : s));
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 1200);
  };
  const setTech = (k: TechKey, part: "strengths" | "work_on", v: string) => {
    const t: Technique = { ...(form.technique ?? {}) };
    t[k] = { ...(t[k] ?? {}), [part]: v };
    change({ technique: t });
  };

  const setStatus = async (status: "draft" | "published") => {
    setBusy(true); setErr(null);
    try {
      pending.current = { ...pending.current, status };
      await flush();
      if (logRef.current?.status !== status) throw new Error(status === "published" ? "Only the entry's author or a head coach can publish it." : "Couldn't move it back to draft.");
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); qc.invalidateQueries({ queryKey: ["ml_profile"] }); qc.invalidateQueries({ queryKey: ["results_summary"] }); }
  };
  const refresh = async () => {
    if (!logRef.current) return;
    setBusy(true); setErr(null);
    try {
      await refreshSnapshot(logRef.current.id);
      const fresh = await loadLog(swimmerId, month);
      logRef.current = fresh; setLog(fresh);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  if (sw.isLoading || logQ.isLoading) return <p className="dim">Loading…</p>;
  if (!sw.data) return <p className="notice warn">This swimmer isn't on record, or your role can't see them.</p>;
  const s = sw.data;
  const first = s.full_name.split(" ")[0];
  const published = log?.status === "published";

  const snapshotBlock = (
    <>
      <details className="ml-aside-block" open={wide}>
        <summary><h3 className="res-h3">Data snapshot</h3></summary>
        {log ? <SnapshotView snap={log.snapshot} takenAt={log.snapshot_at} squad={s.squad} /> : <p className="dim">Taken when the entry is first saved.</p>}
        {log && <button type="button" className="btn small" onClick={refresh} disabled={busy}>Refresh data</button>}
      </details>
      <details className="ml-aside-block" open={wide}>
        <summary><h3 className="res-h3">Last month's focus</h3></summary>
        {lastQ.data?.next_focus ? <p>{lastQ.data.next_focus} <span className="dim">({monthLabelLong(prevMonth(month))})</span></p> : <p className="dim">No focus recorded for {monthLabelLong(prevMonth(month))}.</p>}
      </details>
      <details className="ml-aside-block" open={false}>
        <summary><h3 className="res-h3">Session feedback this month {fbQ.data ? `(${fbQ.data.length})` : ""}</h3></summary>
        {fbQ.data?.length ? (
          <ul className="ml-fb">{fbQ.data.map(f => <li key={f.id}><span className="dim">{fmtDate(f.session_date)} · {f.category}{f.status ? ` · ${f.status}` : ""}</span> {f.note || f.observation || ""}</li>)}</ul>
        ) : <p className="dim">No session feedback this month.</p>}
      </details>
    </>
  );

  return (
    <div className="ml-form-wrap">
      <div className="ml-form-head">
        <div>
          <h2 className="card-title">{s.full_name}</h2>
          <p className="dim">{monthLabelLong(month)} · {s.squad ?? "No squad"} · {published ? <span className="chip ml-published">Published</span> : log ? <span className="chip ml-draft">Draft</span> : <span className="chip ml-none">Not started</span>}</p>
        </div>
        <span className={"ml-save " + save.kind} role="status" aria-live="polite">
          {save.kind === "saving" ? "Saving…" : save.kind === "saved" ? "Saved" : save.kind === "offline" ? `Offline – ${save.waiting ?? 0} change${save.waiting === 1 ? "" : "s"} waiting` : save.kind === "error" ? "Not saved" : ""}
        </span>
      </div>
      {save.kind === "error" && <p className="msg error" role="alert">{save.msg}</p>}
      {err && <p className="msg error" role="alert">{err}</p>}
      {published && <p className="notice">Published: parents see this entry on {first}'s profile, and changes show as they save. Every change is kept in the history.</p>}

      <div className={"ml-form-grid" + (wide ? " two" : "")}>
        <aside className="ml-aside">{snapshotBlock}</aside>
        <div className="ml-questions">
          <fieldset className="ml-header">
            <legend className="sr-only">Header</legend>
            <label>Coach<input value={form.coach_name ?? ""} onChange={e => change({ coach_name: e.target.value })} /></label>
            <label>Squad<input value={s.squad ?? ""} readOnly aria-readonly="true" /></label>
            <label>Month<input value={new Date(month + "T00:00:00").toLocaleDateString("en-GB", { month: "short", year: "numeric" })} readOnly aria-readonly="true" /></label>
          </fieldset>
          {QUESTIONS.map(q => (
            <div key={q.n} className={"ml-q" + (q.coachOnly ? " coach-only" : "")}>
              {q.coachOnly && <p className="notice warn ml-welfare" role="note">{WELFARE_BANNER}</p>}
              <label htmlFor={`mlq-${q.n}`} className="ml-prompt">
                <span className="ml-n">{q.n}</span> {fillPrompt(q.prompt, first, s.gender)}
                {q.coachOnly && <span className="chip coach">Coaches only, always</span>}
              </label>
              {q.field === "technique" ? (
                wide ? (
                  <div className="table-wrap">
                    <table className="data ml-tech-edit">
                      <thead><tr><th scope="col">Area</th><th scope="col">Strengths</th><th scope="col">Main thing to work on</th></tr></thead>
                      <tbody>
                        {TECH_AREAS.map(a => (
                          <tr key={a.key}>
                            <th scope="row">{a.label}</th>
                            <td><textarea rows={2} aria-label={`${a.label}: strengths`} value={form.technique?.[a.key]?.strengths ?? ""} onChange={e => setTech(a.key, "strengths", e.target.value)} /></td>
                            <td><textarea rows={2} aria-label={`${a.label}: main thing to work on`} value={form.technique?.[a.key]?.work_on ?? ""} onChange={e => setTech(a.key, "work_on", e.target.value)} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div id={`mlq-${q.n}`}>
                    {TECH_AREAS.map(a => {
                      const v = form.technique?.[a.key] ?? {};
                      return (
                        <details key={a.key} className="ml-acc" open={!!(v.strengths || v.work_on)}>
                          <summary>{a.label}{(v.strengths || v.work_on) ? " ✓" : ""}</summary>
                          <label className="sum-label">Strengths<textarea rows={2} value={v.strengths ?? ""} onChange={e => setTech(a.key, "strengths", e.target.value)} /></label>
                          <label className="sum-label">Main thing to work on<textarea rows={2} value={v.work_on ?? ""} onChange={e => setTech(a.key, "work_on", e.target.value)} /></label>
                        </details>
                      );
                    })}
                  </div>
                )
              ) : (
                <textarea id={`mlq-${q.n}`} rows={3} value={(form[q.field as TextField] as string | null | undefined) ?? ""}
                          onChange={e => change({ [q.field]: e.target.value } as LogPatch)} />
              )}
            </div>
          ))}
          <div className="ml-actions">
            <button type="button" className="btn" onClick={() => flush()} disabled={busy}>Save draft</button>
            {published
              ? <button type="button" className="btn" onClick={() => setStatus("draft")} disabled={busy}>Move back to draft</button>
              : <button type="button" className="btn primary" onClick={() => setStatus("published")} disabled={busy}>Publish</button>}
            <Link className="btn" to={`/monthly-log/swimmer/${swimmerId}`}>History</Link>
            {log && <button type="button" className="link-btn" onClick={() => setShowHistory(v => !v)}>{showHistory ? "Hide changes" : "Show changes"}</button>}
          </div>
          <p className="hint">Every field is optional and saves as you type. Publishing shows the entry on {first}'s profile (Results tab) without question 9.</p>
          {showHistory && log && <ChangeList logId={log.id} />}
        </div>
      </div>
    </div>
  );
}

function pick(l: MonthlyLog): LogPatch {
  return {
    coach_name: l.coach_name, attendance_consistency: l.attendance_consistency, technique: l.technique ?? {},
    effort_focus: l.effort_focus, response_to_feedback: l.response_to_feedback, goals_competition: l.goals_competition,
    readiness_to_move_up: l.readiness_to_move_up, next_focus: l.next_focus, parents_help: l.parents_help, anything_else: l.anything_else
  };
}

const HIST_LABEL: Record<string, string> = { ...FIELD_LABEL, technique: "Technique", status: "Status", coach_name: "Coach", squad_id: "Squad", snapshot_at: "Data refreshed", created: "Entry started" };

function ChangeList({ logId }: { logId: string }) {
  const q = useQuery({ queryKey: ["ml_hist", logId], queryFn: () => loadHistory(logId) });
  if (q.isLoading) return <p className="dim">Loading changes…</p>;
  if (q.error) return <p className="msg error">Couldn't load the history.</p>;
  return (
    <div className="table-wrap ml-hist">
      <table className="data">
        <caption>Changes ({q.data?.length ?? 0})</caption>
        <thead><tr><th scope="col">When</th><th scope="col">Field</th><th scope="col">Was</th><th scope="col">Now</th></tr></thead>
        <tbody>
          {q.data?.map(h => (
            <tr key={h.id}>
              <td>{new Date(h.changed_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
              <th scope="row">{HIST_LABEL[h.field] ?? h.field}</th>
              <td className="ml-hist-val">{short(h.old_value)}</td>
              <td className="ml-hist-val">{short(h.new_value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
const short = (v: string | null) => (v == null || v === "" ? "—" : v.startsWith("{") ? "(table changed)" : v.length > 120 ? v.slice(0, 117) + "…" : v);

/** Swimmer history: every month, to compare next focus and technique month to month. */
export function MonthlyLogHistory() {
  const { swimmerId } = useParams();
  const { can } = useMonthlyLogAccess();
  const wide = useMinWidth(1280);
  const sw = useQuery({ queryKey: ["swimmer", swimmerId], enabled: !!swimmerId, queryFn: () => loadSwimmer(swimmerId!) });
  const logs = useQuery({ queryKey: ["ml_all", swimmerId], enabled: !!swimmerId && can, queryFn: () => loadSwimmerLogs(swimmerId!) });
  const [start, setStart] = useState(0);
  const list = logs.data ?? [];
  const cols = useMemo(() => list.slice(start, start + 4), [list, start]);
  if (!can) return <p className="notice warn">The monthly log is for coaches of a squad, head coaches and club admins.</p>;
  return (
    <>
      <p className="crumb"><Link to="/monthly-log">‹ Monthly log</Link> · <Link to={`/swimmers/${swimmerId}?tab=results`}>Profile</Link></p>
      <div className="page-head row">
        <div><h1>{sw.data?.full_name ?? "Swimmer"}: monthly log history</h1><p className="dim">{list.length} month{list.length === 1 ? "" : "s"}</p></div>
        <Link className="btn small primary" to={`/monthly-log/${swimmerId}?month=${monthKey()}`}>This month's entry</Link>
      </div>
      {logs.isLoading && <p className="dim">Loading…</p>}
      {logs.data && list.length === 0 && <p className="dim">No entries yet.</p>}
      {wide && list.length > 0 ? (
        <>
          <div className="btn-row">
            <button type="button" className="btn small" disabled={start === 0} onClick={() => setStart(s => Math.max(0, s - 4))}>‹ Newer</button>
            <button type="button" className="btn small" disabled={start + 4 >= list.length} onClick={() => setStart(s => s + 4)}>Older ›</button>
          </div>
          <div className="ml-columns" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}>
            {cols.map(l => (
              <section key={l.id} className="card">
                <h2 className="card-title"><LogMeta entry={{ month: l.month, coach_name: l.coach_name }} draft={l.status === "draft"} /></h2>
                <h4>Next focus</h4><p>{l.next_focus || <span className="dim">—</span>}</p>
                <h4>Technique</h4><TechniqueTable value={l.technique} />
                <details><summary>Everything else</summary><LogEntryView entry={l} coach /></details>
                <Link className="btn small" to={`/monthly-log/${swimmerId}?month=${l.month}`}>Open</Link>
              </section>
            ))}
          </div>
        </>
      ) : (
        <ol className="ml-timeline">
          {list.map((l, i) => (
            <li key={l.id}>
              <details open={i === 0}>
                <summary><LogMeta entry={{ month: l.month, coach_name: l.coach_name }} draft={l.status === "draft"} /></summary>
                <LogEntryView entry={l} coach />
                <Link className="btn small" to={`/monthly-log/${swimmerId}?month=${l.month}`}>Open</Link>
              </details>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
