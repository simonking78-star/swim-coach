import { FIELD_LABEL, TECH_AREAS, filledTech, monthLabelLong, type MonthlyLog, type PublishedLog, type Snapshot, type Technique, type TextField } from "../lib/monthlyLog";
import { fmtSecs, gapText, levelText, posText, squadGap, testResultText, byEvent } from "../lib/profileResults";
import { fmtDate } from "../lib/util";

// Read-only pieces shared by the profile's "Coach's monthly log", the swimmer history and the form.

const READ_FIELDS: TextField[] = ["attendance_consistency", "effort_focus", "response_to_feedback", "goals_competition", "readiness_to_move_up", "next_focus", "parents_help"];

/** Technique as a 6 × 2 table (Strengths / Main thing to work on). Empty areas left out unless `all`. */
export function TechniqueTable({ value, all = false }: { value: Technique | null | undefined; all?: boolean }) {
  const rows = all ? TECH_AREAS.map(a => ({ ...a, v: value?.[a.key] ?? {} })) : filledTech(value);
  if (!rows.length) return null;
  return (
    <div className="table-wrap">
      <table className="data ml-tech">
        <caption className="sr-only">Technique</caption>
        <thead><tr><th scope="col">Area</th><th scope="col">Strengths</th><th scope="col">Main thing to work on</th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.key}><th scope="row">{r.label}</th><td>{r.v.strengths || "—"}</td><td>{r.v.work_on || "—"}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One month's entry, read-only. Coach-only parts show only when `coach` and labelled. */
export function LogEntryView({ entry, coach = false }: { entry: PublishedLog | MonthlyLog; coach?: boolean }) {
  const full = entry as MonthlyLog;
  const fields = READ_FIELDS.filter(f => ((entry as unknown as Record<string, string | null>)[f] ?? "").trim());
  const q9 = coach && (full.anything_else ?? "").trim();
  const empty = !fields.length && !filledTech(entry.technique).length && !q9;
  return (
    <div className="ml-entry">
      {empty && <p className="dim">Nothing written yet.</p>}
      {fields.slice(0, 1).map(f => <Field key={f} label={FIELD_LABEL[f]} text={(entry as unknown as Record<string, string>)[f]} />)}
      {filledTech(entry.technique).length > 0 && (
        <div className="ml-field"><h4>Technique</h4><TechniqueTable value={entry.technique} /></div>
      )}
      {fields.slice(1).map(f => <Field key={f} label={FIELD_LABEL[f]} text={(entry as unknown as Record<string, string>)[f]} />)}
      {q9 && <div className="ml-field coach-only"><h4>Anything else <span className="chip coach">Coaches only</span></h4><p>{full.anything_else}</p></div>}
    </div>
  );
}
function Field({ label, text }: { label: string; text: string }) {
  return <div className="ml-field"><h4>{label}</h4><p>{text}</p></div>;
}

export function LogMeta({ entry, draft }: { entry: { month: string; coach_name: string | null; squad?: string | null }; draft?: boolean }) {
  return (
    <span className="ml-meta">
      <strong>{monthLabelLong(entry.month)}</strong>
      {draft && <span className="chip draft">Draft</span>}
      <span className="dim">{[entry.coach_name, entry.squad].filter(Boolean).join(" · ")}</span>
    </span>
  );
}

/** The frozen data snapshot on the form. Levels only, never ages. */
export function SnapshotView({ snap, takenAt, squad }: { snap: Snapshot | null; takenAt: string | null; squad: string | null }) {
  if (!snap) return <p className="dim">No data snapshot yet.</p>;
  const a = snap.attendance;
  const st = snap.squad_times;
  const gaps = (st?.rows ?? []).slice().sort(byEvent).map(r => squadGap(r, st?.own_level));
  return (
    <div className="ml-snap">
      <p className="hint top">Frozen {takenAt ? fmtDate(takenAt.slice(0, 10)) : ""} · {fmtDate(snap.from)} to {fmtDate(snap.to)}</p>
      <dl className="ml-snap-list">
        <dt>Attendance</dt>
        <dd>{a.recorded ? `${a.attended} of ${a.recorded} recorded (${a.pct ?? 0}%)` : "No sessions recorded"}{a.expected != null ? ` · ${a.expected} expected` : ""}</dd>
        <dt>PBs swum</dt>
        <dd>{snap.pbs.length ? (
          <ul>{snap.pbs.map((p, i) => <li key={i}>{p.event} {p.course} {p.time}{p.meet ? ` · ${p.meet}` : ""}</li>)}</ul>
        ) : "None this month"}</dd>
        <dt>Test results</dt>
        <dd>{snap.tests.length ? (
          <ul>{snap.tests.map(t => <li key={t.code}>{t.code}: {levelText(t)}, {testResultText(t)}{t.squad ? ` · ${posText(t.squad_pos, t.squad_n, t.squad_ties)} (${t.squad})` : ""}</li>)}</ul>
        ) : "None this month"}</dd>
        <dt>Squad times</dt>
        <dd>{st?.available && gaps.length ? (
          <ul>{gaps.map((g, i) => <li key={i}>{g.row.event} {g.row.course} {fmtSecs(g.row.time_s)}: {gapText(g, st.own_level)}</li>)}</ul>
        ) : st && !st.available ? "Not available (no sex or year of birth on record)" : "No swims yet"}</dd>
      </dl>
      {squad && <p className="hint">Squad that month: {squad}</p>}
    </div>
  );
}
