import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../../auth/AuthProvider";
import { useClub } from "../../club/ClubProvider";
import { ClubPicker } from "../../club/ClubPicker";
import { isHeadCoachUp } from "../../lib/access";
import { fmtDate } from "../../lib/util";
import { secToTime } from "../../lib/results";
import { downloadCsv } from "../../lib/csv";
import { SortTh, useSort } from "../../lib/useSort";
import {
  LABELS, LABEL_KEY, LABEL_MEANING, LABEL_SHORT, W, champYear, computeStanding, loadInputs, loadTimes, pickYear, standingMissing,
  type Person, type Standing
} from "../../lib/standing";
import { StatsBack } from "./StatsHub";

// Statistics → Squad Standing (head coach and above). Spec: claude/specs/squad-standing.md.
//   ?view=squads  every Bronze / Silver / Gold / Platinum swimmer in the squad they are listed in
//   ?view=ranked  everyone shown, 1st to last, with a squad colour token
//   &squad=<level> show one squad (phones default to every squad, stacked)
// Desktop: squads side by side as four columns; the ranked list as one wide table.
// Phone: one column of swimmer cards; tap a card for the race points behind it.

const SQUAD_TOKEN: Record<string, string> = { Platinum: "plat", Gold: "gold", Silver: "silv", Bronze: "bron" };

export default function SquadStanding() {
  const { access } = useAuth();
  const { clubId } = useClub();
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "ranked" ? "ranked" : "squads";
  const squadF = params.get("squad") ?? "";
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); };
  const allowed = isHeadCoachUp(access, clubId);

  const inputs = useQuery({ queryKey: ["standing_inputs", clubId], enabled: !!clubId && allowed, queryFn: () => loadInputs(clubId!) });
  const year = inputs.data ? pickYear(inputs.data.years.map(Number), champYear(inputs.data.today).cy) : undefined;
  const times = useQuery({ queryKey: ["standing_times", clubId, year], enabled: !!clubId && allowed && year != null, staleTime: 60 * 60 * 1000, queryFn: () => loadTimes(clubId!, year!) });
  const st = useMemo(() => {
    if (!inputs.data || year === undefined) return null;
    if (year != null && !times.data) return null;
    return computeStanding(inputs.data, times.data ?? [], year);
  }, [inputs.data, times.data, year]);

  if (!allowed) return <><StatsBack /><p className="notice warn">Squad Standing is for the head coach and club admins.</p></>;
  const error = inputs.error || times.error;

  return (
    <>
      <StatsBack />
      <div className="page-head row">
        <div><h1><span aria-hidden="true">🏅</span> Squad Standing</h1><p className="dim">Where each Bronze, Silver, Gold and Platinum swimmer stands in their squad and in the club.</p></div>
        <ClubPicker />
      </div>

      {standingMissing(error) ? <p className="notice warn">Squad Standing needs the latest database update (migration <code>squad_standing</code>) first.</p>
        : error ? <p className="msg error">Couldn't load Squad Standing: {(error as Error).message}</p>
        : !st ? <p className="dim">Loading…</p>
        : st.people.length === 0 ? <p className="dim">No swimmers are listed in Bronze, Silver, Gold or Platinum.</p>
        : <Body st={st} view={view} squadF={squadF} set={set} />}
    </>
  );
}

function Body({ st, view, squadF, set }: { st: Standing; view: string; squadF: string; set: (k: string, v: string) => void }) {
  const tagged = { compete: st.people.filter(p => p.compete).length, test: st.people.filter(p => p.testNeeded).length };
  const shown = squadF ? st.squads.filter(s => s.level.level === squadF) : st.squads;
  const ranked = squadF ? st.people.filter(p => p.squad === squadF) : st.people;
  const big = st.squads.filter(s => s.people.length > 20);
  const period = st.attPeriod?.from ? `${fmtDate(st.attPeriod.from)} – ${fmtDate(st.attPeriod.to)}` : "no registers in the last 90 days";

  return (
    <>
      <div className="seg seg-2 ap-tabs" role="tablist" aria-label="View">
        <button type="button" role="tab" aria-selected={view === "squads"} className={"seg-btn" + (view === "squads" ? " on" : "")} onClick={() => set("view", "")}>By squad</button>
        <button type="button" role="tab" aria-selected={view === "ranked"} className={"seg-btn" + (view === "ranked" ? " on" : "")} onClick={() => set("view", "ranked")}>Ranked list</button>
      </div>
      <div className="ap-filters">
        <label>Squad<select value={squadF} onChange={e => set("squad", e.target.value)}>
          <option value="">All four squads</option>
          {st.squads.map(s => <option key={s.level.id} value={s.level.level}>{s.name} ({s.level.min_age}–{s.level.max_age})</option>)}
        </select></label>
      </div>

      <div className="stat-row">
        <div className="stat"><span className="stat-label">Swimmers shown</span><span className="stat-value">{st.people.length}</span>
          <span className="stat-note">{st.squads.map(s => `${s.name} ${s.people.length}`).join(" · ")}</span></div>
        <div className="stat"><span className="stat-label">Above / Meets</span><span className="stat-value">{st.people.filter(p => p.label === "Above criteria").length} / {st.people.filter(p => p.label === "Meets criteria").length}</span>
          <span className="stat-note">criteria labels</span></div>
        <div className="stat"><span className="stat-label">Needs to compete</span><span className="stat-value">{tagged.compete}</span><span className="stat-note">no race in 12 months</span></div>
        <div className="stat"><span className="stat-label">Test needed</span><span className="stat-value">{tagged.test}</span><span className="stat-note">no test set score</span></div>
      </div>

      <p className="hint ss-explain">
        Points (out of 100) = {pct(W.best)} best events + {pct(W.other)} other races + {pct(W.test)} test set + {pct(W.train)} training.
        Best events: average PB points of the best 4 (under 11), 5 (11–12) or 6 (13+) events × 10, PBs from the last 12 months scored against the {st.standardsYear ?? st.cy} county and squad consideration times.
        Other races: points from every other event, against the club's highest. Test set: points per age year, against the club's highest; no test set score counts 0.
        Training: attendance over the rolling 90 days ({period}). Age is at 31 December {st.standingYear}.
      </p>
      <ul className="ss-key">
        {LABELS.map(l => <li key={l} className={"ss-lab " + LABEL_KEY[l]} title={LABEL_MEANING[l]}><strong>{LABEL_SHORT[l]}</strong><span>{LABEL_MEANING[l]}</span></li>)}
      </ul>
      <p className="small dim"><span className="ss-tag compete">Needs to compete</span> no race at a licensed meet in the last 12 months · <span className="ss-tag test">Test needed</span> no test set score</p>

      {(st.notice || st.mismatches.length > 0 || st.movesAhead.length > 0 || big.length > 0 || st.unscored.length > 0) && (
        <div className="notice ss-checks">
          {st.notice && <p>{st.notice}</p>}
          {st.mismatches.length > 0 && <p><strong>Squad listing disagrees with the swimmer record</strong> for {st.mismatches.map(m => `${m.name} (listed ${m.listed}, record ${m.swimmerSquad ?? "none"})`).join("; ")}. Check Admin → Move squad.</p>}
          {st.movesAhead.length > 0 && <p><strong>Moves dated ahead</strong> (shown in the new squad): {st.movesAhead.map(m => `${m.name} → ${m.squad} on ${fmtDate(m.date)}`).join("; ")}.</p>}
          {big.length > 0 && <p><strong>Over 20 swimmers:</strong> {big.map(s => `${s.name} (${s.people.length})`).join(", ")}.</p>}
          {st.unscored.length > 0 && <p><strong>Races not scored:</strong> {st.unscored.map(u => `${u.name} (${u.why})`).join("; ")}.</p>}
        </div>
      )}

      {view === "squads"
        ? <div className={"ss-cols n" + shown.length}>
            {shown.map(s => (
              <section key={s.level.id} className={"ss-col " + (SQUAD_TOKEN[s.level.level] ?? "")}>
                <h2 className="ss-col-head">{s.name} <span>({s.level.min_age}–{s.level.max_age})</span><span className="ss-count">{s.people.length}</span></h2>
                <p className="small dim ss-col-sub">Median {s.median.toFixed(1)} pts · {LABELS.filter(l => s.counts[l]).map(l => `${LABEL_SHORT[l]} ${s.counts[l]}`).join(" · ")}</p>
                <ol className="ss-list">{s.people.map(p => <li key={p.id}><Card p={p} /></li>)}</ol>
              </section>
            ))}
          </div>
        : <Ranked rows={ranked} />}

      {st.notShown.length > 0 && <p className="small dim">Not shown (no squad criteria): {st.notShown.map(x => `${x.squad} ${x.n}`).join(" · ")}.</p>}
    </>
  );
}

const pct = (w: number) => `${Math.round(w * 100)}%`;

function Tags({ p }: { p: Person }) {
  return <>{p.compete && <span className="ss-tag compete">Needs to compete</span>}{p.testNeeded && <span className="ss-tag test">Test needed</span>}</>;
}

function Parts({ p }: { p: Person }) {
  return <span className="ss-parts">Best {p.bestN}: {p.best} · Other {p.other} · Test {p.testing ?? 0} · Train {p.training}</span>;
}

function Detail({ p }: { p: Person }) {
  return (
    <div className="ss-detail small">
      {p.events.length ? <table className="data ss-ev">
        <thead><tr><th>Event (last 12 months)</th><th className="num">PB</th><th className="num">Pts</th></tr></thead>
        <tbody>{p.events.map((e, i) => <tr key={e.event} className={i < p.bestN ? "best" : ""}><td>{e.event}</td><td className="num nowrap">{secToTime(e.t)} <span className={"course " + e.course}>{e.course}</span></td><td className="num"><strong>{e.points}</strong></td></tr>)}</tbody>
      </table> : <p className="dim">No scored PB in the last 12 months.</p>}
      <p className="dim">
        {p.lastRace ? `Last race ${fmtDate(p.lastRace)}` : "No race in the last 12 months"} ·{" "}
        {p.att != null ? `Attendance ${p.att}% (${Math.round(p.attended * 10) / 10} of ${p.listed} sessions)` : p.listed ? `Only ${p.listed} sessions in 90 days (needs 4)` : "No registers in 90 days"} ·{" "}
        {p.test != null ? `Test set ${p.test.toFixed(2)} pts per age year (${fmtDate(p.testDate)})` : "No test set score"}
      </p>
      <p><Link to={`/swimmers/${p.id}`}>Open profile ›</Link></p>
    </div>
  );
}

function Card({ p }: { p: Person }) {
  return (
    <details className={"ss-card " + LABEL_KEY[p.label]}>
      <summary>
        <span className="ss-name"><strong>{p.name}</strong>{p.age != null && <span className="dim"> ({p.age})</span>}</span>
        <span className="ss-line"><strong>{p.points} pts</strong> · club rank {p.rank} · {LABEL_SHORT[p.label]}</span>
        <span className="ss-line small"><Parts p={p} /> <Tags p={p} /></span>
        {p.why && <span className="ss-why small dim">{p.why}</span>}
      </summary>
      <Detail p={p} />
    </details>
  );
}

const tagText = (p: Person) => [p.compete && "Needs to compete", p.testNeeded && "Test needed"].filter(Boolean).join("; ");

function Ranked({ rows }: { rows: Person[] }) {
  // Desktop table: sortable headers and a CSV of the columns shown (A-128). Phone cards keep the ranked order.
  const { sorted, sort, click } = useSort(rows, {
    rank: p => p.rank, name: p => p.name, age: p => p.age, squad: p => p.squad, points: p => p.points, events: p => p.bestN,
    best: p => p.best, other: p => p.other, test: p => p.testing ?? 0, train: p => p.training, criteria: p => LABEL_SHORT[p.label]
  });
  const csv = () => downloadCsv("Squad Standing", ["Rank", "Swimmer", "Age", "Squad", "Points", "Events", "Best", "Other", "Test", "Train", "Criteria", "Reason", "Tags"],
    sorted.map(p => [p.rank, p.name, p.age, p.squad, p.points, p.bestN, p.best, p.other, p.testing ?? 0, p.training, LABEL_SHORT[p.label], p.why ?? "", tagText(p)]));
  const th = (k: string, label: string, num = false) => <SortTh k={k} sort={sort} onSort={click} className={num ? "num" : undefined}>{label}</SortTh>;
  return (
    <>
      <div className="table-tools ap-wide"><button type="button" className="btn small" onClick={csv} disabled={!sorted.length}>Export CSV</button></div>
      <div className="table-wrap card ap-wide">
        <table className="data ss-table">
          <thead><tr>
            {th("rank", "Rank", true)}{th("name", "Swimmer")}{th("age", "Age", true)}{th("squad", "Squad")}{th("points", "Points", true)}
            {th("events", "Events", true)}{th("best", "Best", true)}{th("other", "Other", true)}{th("test", "Test", true)}{th("train", "Train", true)}
            {th("criteria", "Criteria")}<th>Reason</th><th>Tags</th>
          </tr></thead>
          <tbody>{sorted.map(p => (
            <tr key={p.id}>
              <td className="num"><strong>{p.rank}</strong></td>
              <th scope="row"><Link to={`/swimmers/${p.id}`}>{p.name}</Link></th>
              <td className="num">{p.age ?? "–"}</td>
              <td><span className={"ss-sq " + (SQUAD_TOKEN[p.squad] ?? "")}>{p.squad}</span></td>
              <td className="num"><strong>{p.points}</strong></td>
              <td className="num">{p.bestN}</td><td className="num">{p.best}</td><td className="num">{p.other}</td><td className="num">{p.testing ?? 0}</td><td className="num">{p.training}</td>
              <td><span className={"ss-lab-chip " + LABEL_KEY[p.label]}>{LABEL_SHORT[p.label]}</span></td>
              <td className="small dim">{p.why}</td>
              <td><Tags p={p} /></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <ol className="ss-list ap-narrow">
        {rows.map(p => (
          <li key={p.id}>
            <details className={"ss-card " + LABEL_KEY[p.label]}>
              <summary>
                <span className="ss-name"><span className="ss-rank">{p.rank}</span><strong>{p.name}</strong>{p.age != null && <span className="dim"> ({p.age})</span>}
                  <span className={"ss-sq " + (SQUAD_TOKEN[p.squad] ?? "")}>{p.squad}</span></span>
                <span className="ss-line"><strong>{p.points} pts</strong> · {LABEL_SHORT[p.label]}</span>
                <span className="ss-line small"><Parts p={p} /> <Tags p={p} /></span>
                {p.why && <span className="ss-why small dim">{p.why}</span>}
              </summary>
              <Detail p={p} />
            </details>
          </li>
        ))}
      </ol>
    </>
  );
}
