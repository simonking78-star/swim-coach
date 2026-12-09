import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useClub } from "../../club/ClubProvider";
import {
  byEvent, fmtLongDate, fmtSecs, fmtWeek, gapText, levelText, loadResultsSummary, notRaced, ownLevelNote, posText,
  squadGap, squadTimesTitle, testResultText, SQUAD_LEVELS, type ResultsSummary
} from "../../lib/profileResults";
import { loadPublishedLogs, loadSwimmerLogs, type MonthlyLog, type PublishedLog } from "../../lib/monthlyLog";
import { LevelGraphic, SquadTimesChart } from "../../components/resultsCharts";
import { LogEntryView, LogMeta } from "../../components/monthlyLogParts";
import { fmtDate } from "../../lib/util";

// Swimmer profile → Results (spec claude/specs/swimmer-profile-results.md).
// Phone: sections stacked, 3–7 collapsible. Desktop ≥1440px: left sticky column (header, pathway,
// summary, PDF) and a main column for sections 3–7. Nothing is editable here.

export function ResultsTab({ swimmerId }: { swimmerId: string }) {
  const q = useQuery({ queryKey: ["results_summary", swimmerId], queryFn: () => loadResultsSummary(swimmerId) });
  if (q.isLoading) return <section className="card"><p className="dim">Loading results…</p></section>;
  if (q.error || !q.data) return <section className="card"><p className="msg error">Couldn't load results — {(q.error as Error)?.message ?? "no data"}.</p></section>;
  return <ResultsBody s={q.data} />;
}

function ResultsBody({ s }: { s: ResultsSummary }) {
  const { club } = useClub();
  const first = s.swimmer.first_name;
  const logs = useQuery({
    queryKey: ["ml_profile", s.swimmer.id, s.is_coach],
    queryFn: async (): Promise<{ entry: PublishedLog | MonthlyLog; draft: boolean }[]> => {
      if (s.is_coach) return (await loadSwimmerLogs(s.swimmer.id)).map(e => ({ entry: e, draft: e.status === "draft" }));
      return (await loadPublishedLogs(s.swimmer.id)).map(e => ({ entry: e, draft: false }));
    }
  });
  const [pdf, setPdf] = useState<{ busy: boolean; msg?: string; withForm: boolean }>({ busy: false, withForm: false });
  const makePdf = async () => {
    setPdf(p => ({ ...p, busy: true, msg: undefined }));
    try {
      const { buildResultsPdf } = await import("../../lib/resultsPdf");
      const published = (logs.data ?? []).filter(l => !l.draft).map(l => l.entry);
      await buildResultsPdf(s, club ?? "", published, { withForm: s.is_coach && pdf.withForm });
      setPdf(p => ({ ...p, busy: false }));
    } catch (e) { setPdf(p => ({ ...p, busy: false, msg: "Couldn't create the PDF — " + (e as Error).message })); }
  };

  return (
    <div className="results-layout">
      <aside className="results-side">
        <section className="card">
          <h2 className="card-title">{s.swimmer.full_name}</h2>
          <p className="dim">{[s.swimmer.squad, s.swimmer.year_of_birth ? `Born ${s.swimmer.year_of_birth}` : null].filter(Boolean).join(" · ")}</p>
          <p className="hint top">Data as of {fmtLongDate(s.as_of)}</p>
          <h3 className="res-h3">Where {first} sits now</h3>
          <Pathway s={s} />
          <SummaryTable s={s} />
          <div className="res-pdf">
            {s.is_coach && (
              <label className="pdf-part"><input type="checkbox" checked={pdf.withForm} onChange={e => setPdf(p => ({ ...p, withForm: e.target.checked }))} /> Include the coach feedback form questions</label>
            )}
            <button type="button" className="btn primary wide" onClick={makePdf} disabled={pdf.busy}>{pdf.busy ? "Building PDF…" : "Download PDF"}</button>
            {pdf.msg && <p className="msg error" role="alert">{pdf.msg}</p>}
          </div>
        </section>
      </aside>

      <div className="results-main">
        <Section title="Attendance" open>
          <AttendanceSection s={s} />
        </Section>
        <Section title="Personal bests" open>
          <PbTable s={s} />
        </Section>
        <Section title="Test set positions" open>
          <TestsSection s={s} />
        </Section>
        <Section title="Against the squad consideration times" open>
          <SquadTimesSection s={s} />
        </Section>
        <Section title="Coach's monthly log" open>
          {logs.isLoading && <p className="dim">Loading…</p>}
          {logs.error && <p className="msg error">Couldn't load the monthly log.</p>}
          {logs.data && logs.data.length === 0 && <p className="dim">No monthly log entries published yet.</p>}
          {logs.data?.map(({ entry, draft }, i) => (
            <details key={entry.id} className="ml-month" open={i === 0}>
              <summary><LogMeta entry={{ month: entry.month, coach_name: entry.coach_name, squad: (entry as PublishedLog).squad }} draft={draft} /></summary>
              <LogEntryView entry={entry} coach={s.is_coach} />
            </details>
          ))}
          {s.is_coach && <p className="hint"><Link to={`/monthly-log/${s.swimmer.id}`}>Edit in monthly log</Link></p>}
        </Section>
      </div>
    </div>
  );
}

function Section({ title, open, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details className="card res-section" open={open}>
      <summary><h2 className="card-title">{title}</h2></summary>
      {children}
    </details>
  );
}

function Pathway({ s }: { s: ResultsSummary }) {
  return (
    <ol className="pathway" aria-label="Squad pathway, youngest first">
      {s.pathway.map(p => (
        <li key={p.id} className={p.id === s.swimmer.squad_id ? "on" : ""} aria-current={p.id === s.swimmer.squad_id ? "true" : undefined}>{p.name}</li>
      ))}
    </ol>
  );
}

function SummaryTable({ s }: { s: ResultsSummary }) {
  const a = s.attendance, r = s.ranking;
  const best = s.tests.slice().sort((x, y) => x.squad_pos / x.squad_n - y.squad_pos / y.squad_n)[0];
  return (
    <div className="table-wrap">
      <table className="data res-summary">
        <caption className="sr-only">Summary</caption>
        <thead><tr><th scope="col">Measure</th><th scope="col">{s.swimmer.first_name}</th><th scope="col">Squad comparison</th></tr></thead>
        <tbody>
          <tr>
            <th scope="row">Attendance, last 90 days</th>
            <td>{a.recorded ? `${a.attended} of ${a.recorded} (${a.pct}%)` : "None recorded"}</td>
            <td>{a.squad_pct != null ? `Squad ${a.squad_pct}%; ${posText(a.squad_pos, a.squad_n, a.squad_ties)}` : "—"}</td>
          </tr>
          <tr>
            <th scope="row">Best ranking points, 12 months</th>
            <td>{r.points != null ? `${r.points}${r.event ? ` (${r.event})` : ""}` : "No ranked swims"}</td>
            <td>{r.pos != null ? `${posText(r.pos, r.n, r.ties)} with results` : "—"}</td>
          </tr>
          <tr>
            <th scope="row">Test sets recorded</th>
            <td>{s.tests.length}</td>
            <td>{best ? `${posText(best.squad_pos, best.squad_n, best.squad_ties)}${best.squad ? ` (${best.squad})` : ""}` : "—"}</td>
          </tr>
          <tr>
            <th scope="row">Monthly logs published</th>
            <td>{s.logs.published}</td>
            <td>{s.logs.latest ? `Latest: ${new Date(s.logs.latest + "T00:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" })}` : "—"}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function AttendanceSection({ s }: { s: ResultsSummary }) {
  const a = s.attendance, reg = a.register;
  const low = reg && reg.expected ? Math.round((100 * a.attended) / reg.expected) : null;
  return (
    <>
      <p>{a.recorded
        ? <><strong>{a.attended} of {a.recorded}</strong> recorded sessions attended ({a.pct}%), {fmtWeek(a.from)} to {fmtWeek(a.to)}.</>
        : <>No sessions recorded between {fmtWeek(a.from)} and {fmtWeek(a.to)}.</>}</p>
      {reg && (
        <div className="coach-only-panel">
          <h3 className="res-h3">Register check <span className="chip coach">Coaches only</span></h3>
          {!reg.has_timetable ? <p className="notice warn">Timetable not set up for {s.swimmer.squad ?? "this squad"} — expected sessions can't be counted.</p> : (
            <>
              <div className="stat-row">
                <div className="stat"><span className="stat-label">Expected sessions</span><span className="stat-value">{reg.expected}</span><span className="stat-note">timetable, less breaks and cancellations</span></div>
                <div className="stat"><span className="stat-label">Registers recorded</span><span className="stat-value">{reg.registers}</span></div>
                <div className="stat"><span className="stat-label">Registers missing</span><span className="stat-value">{reg.missing}</span></div>
                <div className="stat"><span className="stat-label">Attendance</span><span className="stat-value">{reg.missing > 0 && low != null ? `${low}–${a.pct ?? 0}%` : `${a.pct ?? 0}%`}</span><span className="stat-note">{reg.missing > 0 ? "range: missing registers" : "all registers in"}</span></div>
              </div>
              {reg.missing > 0 && low != null && (
                <p className="hint">With {reg.missing} register{reg.missing === 1 ? "" : "s"} missing, {s.swimmer.first_name}'s true attendance is between {low}% (missed every unrecorded session) and {a.pct ?? 0}% (attended them at the recorded rate).</p>
              )}
              {reg.short_weeks.length > 0 && (
                <p className="hint">Weeks with missing or short registers: {reg.short_weeks.map(w => `w/c ${fmtWeek(w.week)} (${w.recorded} of ${w.expected})`).join(", ")}.</p>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}

function PbTable({ s }: { s: ResultsSummary }) {
  const rows = s.pbs.slice().sort(byEvent);
  if (!rows.length) return <p className="dim">No personal bests on record.</p>;
  return (
    <div className="table-wrap">
      <table className="data res-pbs">
        <caption className="sr-only">Personal bests</caption>
        <thead><tr><th scope="col">Event</th><th scope="col">Course</th><th scope="col" className="num">Time</th><th scope="col" className="res-wide">Meet</th><th scope="col">Date</th><th scope="col" className="num">Points</th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.event + r.course}>
              <th scope="row">{r.event}</th><td><span className={"course " + r.course}>{r.course}</span></td>
              <td className="num">{r.time}</td><td className="res-wide">{r.meet ?? "—"}</td><td>{fmtDate(r.date)}</td><td className="num">{r.points ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TestsSection({ s }: { s: ResultsSummary }) {
  const first = s.swimmer.first_name;
  return (
    <>
      {s.tests.length === 0 && <p className="dim">No test sets recorded yet.</p>}
      {s.tests.length > 0 && (
        <div className="table-wrap">
          <table className="data res-tests">
            <caption className="sr-only">Test set positions</caption>
            <thead><tr><th scope="col">Test</th><th scope="col" className="res-wide">Date</th><th scope="col">Level</th><th scope="col">Result</th><th scope="col" className="num res-wide">Points</th><th scope="col">Squad</th><th scope="col">Club</th></tr></thead>
            <tbody>
              {s.tests.map(t => (
                <tr key={t.code}>
                  <th scope="row">{t.name}<span className="cell-sub">{t.code}</span></th>
                  <td className="res-wide">{fmtDate(t.date)}</td><td>{levelText(t)}</td><td>{testResultText(t)}</td>
                  <td className="num res-wide">{t.points ?? "—"}</td>
                  <td>{posText(t.squad_pos, t.squad_n, t.squad_ties)}{t.squad ? ` (${t.squad})` : ""}</td>
                  <td>{posText(t.club_pos, t.club_n, t.club_ties)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="res-figs">
        {s.tests.filter(t => (t.max_level ?? 0) > 1).map(t => <LevelGraphic key={t.code} test={t} first={first} squad={s.swimmer.squad} />)}
      </div>
      {s.untested.length > 0 && <p className="hint">Not yet tested: {s.untested.map(u => `${u.name} (${u.code})`).join(", ")}.</p>}
      <p className="hint">Positions are among each swimmer's latest result; the squad is the one {first} was in when tested. Equal scores share a position (=).</p>
    </>
  );
}

function SquadTimesSection({ s }: { s: ResultsSummary }) {
  const st = s.squad_times;
  const first = s.swimmer.first_name;
  const gaps = useMemo(() => (st?.rows ?? []).slice().sort(byEvent).map(r => squadGap(r, st?.own_level)), [st]);
  if (!st || !st.available) {
    return <p className="notice warn">{st?.reason === "no_standards" ? "No squad consideration times are loaded for this club." : `Squad times need ${first}'s sex and year of birth on record.`}</p>;
  }
  if (!gaps.length) return <p className="dim">No swims on record to compare yet.</p>;
  const title = squadTimesTitle(first, st, gaps);
  const missing = notRaced(st);
  const boyGirl = st.gender === "Male" ? "boys" : "girls";
  return (
    <>
      <SquadTimesChart st={st} gaps={gaps} title={title} />
      <div className="table-wrap">
        <table className="data res-st">
          <caption className="sr-only">Squad consideration times</caption>
          <thead><tr><th scope="col">Event</th><th scope="col">{first}</th>{SQUAD_LEVELS.map(l => <th key={l} scope="col" className={"num" + (l === st.own_level ? " own" : "")}>{l}</th>)}<th scope="col" className="num">Surrey CT</th></tr></thead>
          <tbody>
            {gaps.map(g => (
              <tr key={g.row.event + g.row.course}>
                <th scope="row">{g.row.event} <span className={"course " + g.row.course}>{g.row.course}</span></th>
                <td>{g.row.time}</td>
                {SQUAD_LEVELS.map(l => <td key={l} className={"num" + (l === st.own_level ? " own" : "")}>{fmtSecs(g.row.squads?.[l])}</td>)}
                <td className="num">{fmtSecs(g.row.ct_s)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">
        Squad times are the Surrey County Age Group Championships {st.year} Consideration Time plus {(st.levels ?? []).map(l => `${l.pct}% (${l.level})`).join(", ")},
        for {boyGirl} aged {st.age} on 31 December {st.year}{st.age_group === "10" && (st.age ?? 10) < 10 ? " (the 10 column is used under 10)" : ""}, rounded to the hundredth.
        Short course swims are compared with short course times and long course with long course.{ownLevelNote(s.swimmer.squad, st.own_level)}
        {gaps.some(g => g.target == null) ? " Some events have no Surrey time at this age." : ""}
      </p>
      {missing.length > 0 && <p className="hint">Not raced yet: {missing.join(", ")}.</p>}
      <ul className="sr-only">{gaps.map((g, i) => <li key={i}>{g.row.event} {g.row.course}: {gapText(g, st.own_level)}</li>)}</ul>
    </>
  );
}
