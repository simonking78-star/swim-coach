import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../auth/AuthProvider";
import { useClub } from "../../club/ClubProvider";
import { ClubPicker } from "../../club/ClubPicker";
import { canEdit, isHeadCoachUp, LEVEL_NOTE, sectionLevel } from "../../lib/access";
import { saveAwardSquads } from "../../lib/squadOrder";
import type { AwardSquad } from "../../lib/awards";
import { StatusMsg } from "../../components/seasonParts";
import {
  AwardIndex, awardsMissing, loadAwardData, loadAwardSquads, loadAwardSwimmers, loadSquadSessions, saveMarks, setActivated,
  type AwardLevel, type AwardSession, type MarkChange
} from "../../lib/awards";
import { fmtDay, todayLocal } from "../../lib/util";
import { useLeaveGuard } from "../../lib/leaveGuard";
import { AwardBar, AwardBlock, AwardToken, AwardTokens, CritDot, ScalePicker, StatusKey, useAwardRef } from "../../components/awardParts";

// Club Awards — coach assessment. Spec: claude/specs/club-awards.md
//   /awards                                    pick a squad
//   /awards/squad/:sq                          squad summary; path 1 (by award) or path 2 (by swimmer)
//   /awards/squad/:sq/award/:aw                path 1: swimmers' % for the award + squad % per criterion
//   /awards/squad/:sq/award/:aw/c/:outcome     path 1: mark every swimmer still outstanding
//   /awards/squad/:sq/swimmer/:sw?award=n      path 2: mark every criterion for one swimmer
// Save writes the marks and returns to the previous screen.
// Session picker (every squad screen): "All swimmers" or one of the squad's registers from the last
// 14 days. A register limits every list, average and "All complete" to the swimmers marked In or
// Partial, and marks saved there are dated to that session and record it. Opens on today's latest
// register when there is one. ?session=YYYY-MM-DD_HH:MM (from the register's "Assess Club Awards")
// picks one directly.

const SESSION_STORE = "coachTools.awardSession";
type SessionChoice = string | null; // session key, "all", or null = not chosen today

/** The coach's session choice for this club, kept for the rest of the day across the awards screens. */
function useSessionChoice(clubId: string | null): [SessionChoice, (k: string) => void] {
  const [params] = useSearchParams();
  const today = todayLocal().date;
  const read = (): SessionChoice => {
    try {
      const v = JSON.parse(sessionStorage.getItem(SESSION_STORE) ?? "null") as { club: string; day: string; key: string } | null;
      return v && v.club === clubId && v.day === today ? v.key : null;
    } catch { return null; }
  };
  const [choice, setChoiceState] = useState<SessionChoice>(() => params.get("session") ?? read());
  const setChoice = (key: string) => {
    setChoiceState(key);
    try { sessionStorage.setItem(SESSION_STORE, JSON.stringify({ club: clubId, day: today, key })); } catch { /* private mode */ }
  };
  // A session passed in the link (from a register) is remembered for the following screens.
  useEffect(() => { const p = params.get("session"); if (p && clubId) setChoice(p); }, [clubId]); // eslint-disable-line react-hooks/exhaustive-deps
  return [choice, setChoice];
}

function useAwardsAccess() {
  const { access } = useAuth();
  const lv = sectionLevel(access, "awards");
  return { lv, edit: canEdit(lv) };
}

/** Squad, its swimmers, the reference list, their marks and the chosen session, in one hook.
 *  `swimmers` / `ids` are the swimmers in scope (present at the session, or the whole squad). */
function useSquadAwards(squadId: string | undefined) {
  const { clubId } = useClub();
  const ref = useAwardRef();
  const squads = useQuery({ queryKey: ["aw_squads", clubId], enabled: !!clubId, queryFn: () => loadAwardSquads(clubId!) });
  const swimmers = useQuery({ queryKey: ["aw_swimmers", clubId, squadId], enabled: !!clubId && !!squadId, queryFn: () => loadAwardSwimmers(clubId!, squadId) });
  const allIds = useMemo(() => (swimmers.data ?? []).map(s => s.id), [swimmers.data]);
  const data = useQuery({ queryKey: ["award_data", clubId, "squad", squadId, allIds.join(",")], enabled: !!clubId && !!swimmers.data, queryFn: () => loadAwardData(clubId!, allIds) });
  const sessions = useQuery({ queryKey: ["aw_sessions", clubId, squadId, allIds.join(",")], enabled: !!clubId && !!swimmers.data, queryFn: () => loadSquadSessions(clubId!, allIds) });
  const [choice, setChoice] = useSessionChoice(clubId);
  const today = todayLocal().date;
  const list = sessions.data ?? [];
  // Chosen session; if none chosen today, today's latest register for this squad; else everyone.
  const session: AwardSession | null = choice === "all" ? null
    : list.find(x => x.key === choice) ?? list.find(x => x.date === today) ?? null;
  const present = useMemo(() => (session ? new Set(session.present) : null), [session]);
  const inScope = useMemo(() => (swimmers.data ?? []).filter(s => !present || present.has(s.id)), [swimmers.data, present]);
  const ids = useMemo(() => inScope.map(s => s.id), [inScope]);
  const index = ref.data && data.data ? new AwardIndex(ref.data, data.data) : null;
  const squad = squads.data?.find(s => s.id === squadId) ?? null;
  // A missing attendance read never blocks marking: the picker just offers "All swimmers".
  const error = ref.error || squads.error || swimmers.error || data.error;
  const picker = { sessions: list, session, squadCount: allIds.length, loading: sessions.isLoading, setChoice };
  return { clubId, ref, squad, swimmers: inScope, allSwimmers: swimmers.data ?? [], ids, index, session, picker, error, loading: !index && !error };
}

type Picker = ReturnType<typeof useSquadAwards>["picker"];
const shortDay = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const sessionLabel = (x: AwardSession) => `${shortDay(x.date)} · ${x.time} · ${x.present.length} present`;

/** "Marking for": All swimmers, or one of the squad's registers. Phone: full-width row; desktop: sits in the header. */
function SessionPicker({ picker, onBeforeChange }: { picker: Picker; onBeforeChange?: () => boolean }) {
  const { sessions, session, squadCount, loading, setChoice } = picker;
  return (
    <div className="aw-session">
      <label htmlFor="aw-session">Marking for</label>
      <select id="aw-session" value={session?.key ?? "all"} disabled={loading}
        onChange={e => { if (onBeforeChange && !onBeforeChange()) { e.target.value = session?.key ?? "all"; return; } setChoice(e.target.value); }}>
        <option value="all">All swimmers ({squadCount})</option>
        {sessions.map(x => <option key={x.key} value={x.key}>{sessionLabel(x)}</option>)}
      </select>
      {!loading && sessions.length === 0 && <span className="dim small">No registers for this squad in the last 14 days.</span>}
      {session && <span className="dim small">{session.present.length} of {squadCount} swimmers at this session. Marks are dated {shortDay(session.date)}.</span>}
    </div>
  );
}
const toMarkSession = (x: AwardSession | null) => (x ? { date: x.date, time: x.time, timetableSessionId: x.timetableSessionId } : null);

function Status({ error, loading }: { error: unknown; loading: boolean }) {
  if (awardsMissing(error)) return <p className="notice warn">Club Awards need the latest database update (migration <code>club_awards</code>) before they can be used.</p>;
  if (error) return <p className="msg error">Couldn't load Club Awards: {(error as Error).message}</p>;
  if (loading) return <p className="dim">Loading…</p>;
  return null;
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => { qc.invalidateQueries({ queryKey: ["award_data"] }); qc.invalidateQueries({ queryKey: ["award_progress"] }); };
}


// ---------- 1. Pick a squad ----------
export function AwardsHome() {
  const { clubId } = useClub();
  const { access } = useAuth();
  const { lv } = useAwardsAccess();
  const chooser = isHeadCoachUp(access, clubId);
  const [sessionChoice] = useSessionChoice(clubId); // remembers ?session= from a whole-club register
  const squads = useQuery({ queryKey: ["aw_squads", clubId], enabled: !!clubId, queryFn: () => loadAwardSquads(clubId!) });
  const swimmers = useQuery({ queryKey: ["aw_swimmers", clubId, undefined], enabled: !!clubId, queryFn: () => loadAwardSwimmers(clubId!) });
  const count = (id: string) => (swimmers.data ?? []).filter(s => s.squad_id === id).length;
  if (lv === "N") return <><div className="page-head"><h1>Club Awards</h1></div><p className="notice warn">Your role doesn't have access to Club Awards.</p></>;
  return (
    <>
      <div className="page-head">
        <h1>🎖️ Club Awards</h1>
        <p className="dim">Swim England Swimming Club Awards 1–6. Choose a squad to assess.</p>
      </div>
      <ClubPicker />
      {LEVEL_NOTE[lv] && <p className="notice">{LEVEL_NOTE[lv]}</p>}
      {sessionChoice && sessionChoice !== "all" && <p className="notice">Marking for the register on {fmtDay(sessionChoice.slice(0, 10))} at {sessionChoice.slice(11)}: each squad shows only the swimmers who were there. Change it with “Marking for” on the squad screen.</p>}
      {squads.error && <p className="msg error">Couldn't load squads.</p>}
      {!squads.data && !squads.error && <p className="dim">Loading…</p>}
      {squads.data && !squads.data.some(s => s.club_awards) && <p className="notice">No squads are in the Club Awards scheme yet.{chooser ? " Choose them below." : " A head coach chooses which squads use it."}</p>}
      <div className="aw-squads">
        {squads.data?.filter(s => s.club_awards).map(s => {
          const n = count(s.id);
          return (
            <Link key={s.id} to={`/awards/squad/${s.id}`} className={"aw-squad" + (n ? "" : " empty")}>
              <strong>{s.name}</strong><span className="dim">{n} swimmer{n === 1 ? "" : "s"}</span>
            </Link>
          );
        })}
      </div>
      {chooser && squads.data && clubId && <SchemeSquads clubId={clubId} squads={squads.data} count={count} />}
    </>
  );
}

/** Head coach or above: which squads use the Club Awards scheme. Phone: one tick row per squad;
 *  desktop: the same ticks in two or three columns below the squad tiles. */
function SchemeSquads({ clubId, squads, count }: { clubId: string; squads: AwardSquad[]; count: (id: string) => number }) {
  const qc = useQueryClient();
  const saved = useMemo(() => new Set(squads.filter(s => s.club_awards).map(s => s.id)), [squads]);
  const [on, setOn] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const cur = on ?? saved;
  const changed = cur.size !== saved.size || [...cur].some(id => !saved.has(id));
  const toggle = (id: string) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); setOn(n); setMsg(null); };
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      await saveAwardSquads(clubId, squads.filter(s => cur.has(s.id)).map(s => s.id));
      await qc.invalidateQueries({ queryKey: ["aw_squads"] });
      qc.invalidateQueries({ queryKey: ["award_progress"] });
      setOn(null); setMsg({ text: "Saved. Only the ticked squads show in Club Awards." });
    } catch (e) { setMsg({ text: "Save failed — " + (e as Error).message, error: true }); }
    finally { setBusy(false); }
  };
  return (
    <section className="card gap-top aw-scheme">
      <h2 className="card-title">Squads in the Club Awards scheme</h2>
      <p className="hint top">Tick the squads that use Club Awards. Unticked squads are hidden from Club Awards and its statistics; their swimmers' marks are kept if you add the squad back.</p>
      <ul className="aw-scheme-list">
        {squads.map(s => (
          <li key={s.id}>
            <label className="aw-check">
              <input type="checkbox" checked={cur.has(s.id)} disabled={busy} onChange={() => toggle(s.id)} />
              <span>{s.name}</span> <span className="dim small">{count(s.id)} swimmer{count(s.id) === 1 ? "" : "s"}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="btn-row">
        <button type="button" className="btn primary" disabled={busy || !changed} onClick={save}>{busy ? "Saving…" : "Save"}</button>
        {changed && <button type="button" className="link-btn" disabled={busy} onClick={() => { setOn(null); setMsg(null); }}>Undo changes</button>}
      </div>
      <StatusMsg msg={msg} />
    </section>
  );
}

// ---------- 2. Squad summary ----------
export function SquadAwards() {
  const { sq } = useParams();
  const [params, setParams] = useSearchParams();
  const path = params.get("by") === "swimmer" ? "swimmer" : "award";
  const { squad, swimmers, ids, index, session, picker, error, loading } = useSquadAwards(sq);
  return (
    <>
      <p className="crumb"><Link to="/awards">‹ Club Awards</Link></p>
      <div className="page-head aw-head"><div><h1>{squad?.name ?? "Squad"} · Club Awards</h1><p className="dim">{swimmers.length} swimmers. {session ? "Figures are the average across the swimmers at this session." : "Squad figures are the average across every swimmer in the squad."}</p></div>
        <SessionPicker picker={picker} /></div>
      {squad && !squad.club_awards && <p className="notice warn">{squad.name} isn't in the Club Awards scheme. Its swimmers' marks are kept; a head coach can add the squad back on the Club Awards page.</p>}
      <Status error={error} loading={loading} />
      {index && (
        <>
          <section className="card">
            <h2 className="card-title">Squad completion</h2>
            {index.ref.levels.map(l => {
              const active = index.countWith(ids, id => index.active(id, l.award));
              const got = index.countWith(ids, id => index.achieved(id, l.award));
              const pct = index.squadAwardPct(ids, l.award);
              return (
                <div key={l.award} className="aw-sum-row">
                  <span className="aw-num" style={{ background: l.colour }}>{l.award}</span>
                  <div className="aw-sum-main">
                    <div className="aw-sum-top"><strong>{l.title}</strong><span className="aw-pct">{pct}%</span></div>
                    <AwardBar level={l} pct={pct} />
                    <span className="dim small">{active} active · {got} achieved</span>
                  </div>
                </div>
              );
            })}
          </section>

          <div className="seg seg-2 aw-paths" role="tablist" aria-label="Assess by">
            <button type="button" role="tab" aria-selected={path === "award"} className={"seg-btn" + (path === "award" ? " on" : "")} onClick={() => setParams({}, { replace: true })}>By award criteria</button>
            <button type="button" role="tab" aria-selected={path === "swimmer"} className={"seg-btn" + (path === "swimmer" ? " on" : "")} onClick={() => setParams({ by: "swimmer" }, { replace: true })}>By swimmer</button>
          </div>

          {path === "award" ? (
            <div className="aw-grid">
              {index.ref.levels.map(l => (
                <Link key={l.award} to={`/awards/squad/${sq}/award/${l.award}`} className="aw-tile" style={{ borderColor: l.colour }}>
                  <AwardToken level={l} size={38} title={l.title} />
                  <strong>{l.title.replace("Swimming Club ", "")}</strong>
                  <span className="dim small">{(index.ref.byAward.get(l.award) ?? []).length} criteria · {index.squadAwardPct(ids, l.award)}%</span>
                </Link>
              ))}
            </div>
          ) : (
            <section className="card">
              {swimmers.length === 0 && <p className="dim">{session ? "No swimmers from this squad were marked present at this session." : "No swimmers in this squad."}</p>}
              <ul className="aw-swimmers">
                {swimmers.map(s => (
                  <li key={s.id}>
                    <Link to={`/awards/squad/${sq}/swimmer/${s.id}`}>
                      <span className="aw-sw-name">{s.full_name}<AwardTokens index={index} swimmerId={s.id} /></span>
                      <span className="aw-minibars">
                        {index.ref.levels.map(l => (
                          <span key={l.award} title={`${l.title}: ${index.awardPct(s.id, l.award)}%`} className={index.active(s.id, l.award) ? "on" : ""} style={index.active(s.id, l.award) ? { outlineColor: l.colour } : undefined}>
                            <AwardBar level={l} pct={index.awardPct(s.id, l.award)} />
                          </span>
                        ))}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}

// ---------- 3. Path 1: one award for the squad ----------
export function AwardSquadDetail() {
  const { sq, aw } = useParams();
  const award = Number(aw);
  const { clubId, squad, swimmers, ids, index, session, picker, error, loading } = useSquadAwards(sq);
  const { edit } = useAwardsAccess();
  const invalidate = useInvalidate();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const level = index?.ref.levels.find(l => l.award === award);
  const outcomes = index?.ref.byAward.get(award) ?? [];
  const inactive = index ? ids.filter(id => !index.active(id, award)) : [];

  const activateAll = async () => {
    setBusy(true); setMsg(null);
    try { await setActivated(clubId!, inactive, award, true); invalidate(); setMsg(`Activated for ${inactive.length} swimmer(s).`); }
    catch (e) { setMsg("Couldn't activate: " + (e as Error).message); }
    setBusy(false);
  };

  // Every criterion of this award at 100% for every swimmer in the squad (only rows not already 100%).
  const outstanding: MarkChange[] = index
    ? ids.flatMap(id => outcomes.filter(o => index.score(id, o.outcome_id) !== 5).map(o => ({ swimmer_id: id, outcome_id: o.outcome_id, score: 5 })))
    : [];
  const completeAll = async () => {
    if (!level || !outstanding.length) return;
    const who = new Set(outstanding.map(c => c.swimmer_id)).size;
    if (!confirm(`Mark all ${outcomes.length} criteria of ${level.title} as complete (100%) for ${who} swimmer(s) ${session ? `at ${sessionLabel(session)}` : `in ${squad?.name ?? "this squad"}`}?\n\n${outstanding.length} marks will be saved and the award will be achieved for each of them.`)) return;
    setBusy(true); setMsg(null);
    try { await saveMarks(clubId!, outstanding, todayLocal().date, toMarkSession(session)); invalidate(); setMsg(`Saved ${outstanding.length} marks. ${level.title} is complete for ${session ? "the swimmers at this session" : "the squad"}.`); }
    catch (e) { setMsg("Couldn't save: " + (e as Error).message); }
    setBusy(false);
  };

  return (
    <>
      <p className="crumb"><Link to={`/awards/squad/${sq}`}>‹ {squad?.name ?? "Squad"}</Link></p>
      <Status error={error} loading={loading} />
      {index && level && (
        <>
          <div className="page-head row">
            <div><h1>{level.title}</h1><p className="dim">{squad?.name} · {session ? "this session" : "squad"} {index.squadAwardPct(ids, award)}%</p></div>
            <AwardToken level={level} size={44} title={level.title} />
          </div>
          <SessionPicker picker={picker} />
          <section className="card aw-framed" style={{ borderColor: level.colour }}>
            <div className="card-head top">
              <h2 className="card-title">Swimmers</h2>
              {edit && inactive.length > 0 && <button type="button" className="btn small" disabled={busy} onClick={activateAll}>Activate for all ({inactive.length})</button>}
            </div>
            {msg && <p className="msg" role="status">{msg}</p>}
            <ul className="aw-swimmers compact">
              {swimmers.map(s => {
                const pct = index.awardPct(s.id, award);
                return (
                  <li key={s.id}>
                    <Link to={`/awards/squad/${sq}/swimmer/${s.id}?award=${award}`}>
                      <span className="aw-sw-name">{s.full_name}{index.achieved(s.id, award) && <AwardToken level={level} size={22} />}</span>
                      <span className="aw-sw-bar"><AwardBar level={level} pct={pct} /></span>
                      <span className="aw-pct">{pct}%</span>
                      {!index.active(s.id, award) && <span className="chip">not active</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
          <section className="card aw-framed" style={{ borderColor: level.colour }}>
            <div className="card-head top">
              <h2 className="card-title">Criteria <span className="dim">(squad completion — tap to assess)</span></h2>
              {edit && outstanding.length > 0 && <button type="button" className="btn small aw-allbtn" disabled={busy} onClick={completeAll}>✓ All complete</button>}
            </div>
            <ul className="aw-crit linked">
              {outcomes.map(o => {
                const pct = index.squadCritPct(ids, o.outcome_id);
                const done = index.countWith(ids, id => index.score(id, o.outcome_id) === 5);
                return (
                  <li key={o.outcome_id}>
                    <Link to={`/awards/squad/${sq}/award/${award}/c/${o.outcome_id}`}>
                      <CritDot pct={ids.some(id => index.score(id, o.outcome_id) != null) ? pct : null} />
                      <span className="aw-crit-text"><span className="aw-area">{o.award}.{o.outcome_no} · {o.area}</span>{o.outcome}</span>
                      <span className="aw-crit-pct">{pct}%<span className="cell-sub">{done}/{ids.length} done</span></span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <StatusKey />
          </section>
        </>
      )}
    </>
  );
}

/** After a save: go back where the coach came from, or to the parent screen when the page
 *  was opened directly (no in-app history). Does nothing if they've already left. */
function useBackAfterSave(parent: string) {
  const navigate = useNavigate();
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  return () => {
    if (!mounted.current) return;
    if (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0) navigate(-1);
    else navigate(parent, { replace: true });
  };
}

// ---------- 4. Path 1: mark one criterion across the squad ----------
export function CriterionMark() {
  const { sq, aw, outcome } = useParams();
  const award = Number(aw);
  const { clubId, squad, swimmers, index, session, picker, error, loading } = useSquadAwards(sq);
  const { edit, lv } = useAwardsAccess();
  const invalidate = useInvalidate();
  const [draft, setDraft] = useState<Record<string, number | null>>({});
  const [showAll, setShowAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const level = index?.ref.levels.find(l => l.award === award);
  const o = index?.ref.outcomes.find(x => x.outcome_id === outcome);

  // "Outstanding" is fixed when the screen opens, so a swimmer marked 100% stays on the list until saved.
  const [outstanding, setOutstanding] = useState<Set<string> | null>(null);
  useEffect(() => { setOutstanding(null); setDraft({}); }, [session?.key]);
  useEffect(() => {
    if (index && o && !outstanding) setOutstanding(new Set(swimmers.filter(s => index.score(s.id, o.outcome_id) !== 5).map(s => s.id)));
  }, [index, o, swimmers, outstanding]);
  const list = swimmers.filter(s => showAll || outstanding?.has(s.id));
  const changes = Object.keys(draft).length;
  const value = (id: string) => (id in draft ? draft[id] : index?.score(id, outcome!) ?? null);
  // A-215: unsaved marks ask before a link, sign-out, reload or club change loses them.
  // While a save is in flight the marks aren't being discarded, so it says so instead.
  useLeaveGuard(() => (saving ? "Marks are still saving. Leave anyway?" : changes ? `Discard ${changes} unsaved mark${changes === 1 ? "" : "s"}?` : null),
    () => { if (!saving) setDraft({}); }, false, true);
  const back = useBackAfterSave(`/awards/squad/${sq}/award/${award}`);

  const save = async () => {
    if (!o) return;
    setSaving(true); setErr(null);
    const rows: MarkChange[] = Object.entries(draft).map(([swimmer_id, score]) => ({ swimmer_id, outcome_id: o.outcome_id, score }));
    try { await saveMarks(clubId!, rows, todayLocal().date, toMarkSession(session)); invalidate(); setDraft({}); setSaving(false); back(); }
    catch (e) { setErr("Couldn't save: " + (e as Error).message); setSaving(false); }
  };

  return (
    <>
      <p className="crumb"><Link to={`/awards/squad/${sq}/award/${award}`}>‹ {level?.title ?? "Award"}</Link></p>
      <Status error={error} loading={loading} />
      {index && level && o && (
        <>
          <section className="card aw-framed" style={{ borderColor: level.colour }}>
            <span className="aw-area">{level.title} · {o.award}.{o.outcome_no} · {o.area}</span>
            <h1 className="aw-crit-h">{o.outcome}</h1>
            <p className="dim small">{squad?.name}. Each step is 20% of this criterion; tap a selected step again to clear it.</p>
          </section>
          <SessionPicker picker={picker} onBeforeChange={() => !changes || confirm("Change session? Unsaved marks will be lost.")} />
          {!edit && <p className="notice warn">{LEVEL_NOTE[lv] ?? "Read only."}</p>}
          {edit && list.length > 0 && (
            <div className="aw-bulk">
              <button type="button" className="btn small aw-allbtn" disabled={saving || list.every(s => value(s.id) === 5)}
                onClick={() => setDraft(d => { const n = { ...d }; for (const s of list) { if (index.score(s.id, o.outcome_id) === 5) delete n[s.id]; else n[s.id] = 5; } return n; })}>
                ✓ All complete (100%)
              </button>
              {changes > 0 && <button type="button" className="btn small" disabled={saving} onClick={() => setDraft({})}>Reset</button>}
              <span className="dim small">Then adjust anyone who isn't there yet, and Save.</span>
            </div>
          )}
          <div className="aw-toolbar">
            <span className="dim">{list.length} {showAll ? "swimmers" : "outstanding"}</span>
            <label className="aw-check"><input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} /> Show completed too</label>
          </div>
          {list.length === 0 && <p className="notice">{swimmers.length === 0 && session ? "No swimmers from this squad were marked present at this session." : `Every swimmer ${session ? "at this session" : "in the squad"} has completed this criterion.`}</p>}
          <ul className="aw-mark-list">
            {list.map(s => (
              <li key={s.id} className={s.id in draft ? "changed" : ""}>
                <div className="aw-mark-name"><CritDot score={value(s.id)} /><strong>{s.full_name}</strong>{!index.active(s.id, award) && <span className="chip">not active</span>}</div>
                {edit
                  ? <ScalePicker value={value(s.id)} colour={level.colour} name={s.full_name}
                      onChange={v => setDraft(d => { const n = { ...d }; if (v === (index.score(s.id, o.outcome_id) ?? null)) delete n[s.id]; else n[s.id] = v; return n; })} />
                  : <span className="aw-crit-pct">{value(s.id) == null ? "–" : `${value(s.id)! * 20}%`}</span>}
              </li>
            ))}
          </ul>
          {edit && (
            <div className="aw-savebar">
              {err && <p className="msg error" role="alert">{err}</p>}
              <button type="button" className="btn" onClick={back} disabled={saving}>Cancel</button>
              <button type="button" className="btn primary" onClick={save} disabled={saving || !changes}>{saving ? "Saving…" : `Save${changes ? ` (${changes})` : ""}`}</button>
            </div>
          )}
          <p className="hint">Marking a swimmer activates this award for them. When every criterion is at 100% the award is achieved and its token appears on their profile.</p>
        </>
      )}
    </>
  );
}

// ---------- 5. Path 2: one swimmer, every criterion ----------
export function SwimmerMark() {
  const { sq, sw } = useParams();
  const [params, setParams] = useSearchParams();
  const { clubId, squad, allSwimmers, index, session, picker, error, loading } = useSquadAwards(sq);
  const { edit, lv } = useAwardsAccess();
  const invalidate = useInvalidate();
  const swimmer = allSwimmers.find(s => s.id === sw);
  // Marks only record the session if the swimmer was there.
  const atSession = !!session && !!sw && session.present.includes(sw);
  const [draft, setDraft] = useState<Record<string, number | null>>({});
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Default award: the lowest active one not yet achieved, else Award 1.
  const award = Number(params.get("award")) || (index && sw
    ? index.ref.levels.find(l => index.active(sw, l.award) && !index.achieved(sw, l.award))?.award ?? 1 : 1);
  const level: AwardLevel | undefined = index?.ref.levels.find(l => l.award === award);
  const outcomes = index?.ref.byAward.get(award) ?? [];
  const value = (oid: string) => (oid in draft ? draft[oid] : index?.score(sw!, oid) ?? null);
  const changes = Object.keys(draft).length;
  // A-215: unsaved marks ask before a link, sign-out, reload or club change loses them.
  // While a save is in flight the marks aren't being discarded, so it says so instead.
  useLeaveGuard(() => (saving ? "Marks are still saving. Leave anyway?" : changes ? `Discard ${changes} unsaved mark${changes === 1 ? "" : "s"}?` : null),
    () => { if (!saving) setDraft({}); }, false, true);
  const back = useBackAfterSave(`/awards/squad/${sq}?by=swimmer`);

  const pickAward = (n: number) => {
    if (changes && !confirm("Switch award? Unsaved marks on this award will be lost.")) return;
    setDraft({}); setParams({ award: String(n) }, { replace: true });
  };
  const toggleActive = async (on: boolean) => {
    setErr(null);
    try { await setActivated(clubId!, [sw!], award, on); invalidate(); }
    catch (e) { setErr("Couldn't change: " + (e as Error).message); }
  };
  const save = async () => {
    setSaving(true); setErr(null);
    const rows: MarkChange[] = Object.entries(draft).map(([outcome_id, score]) => ({ swimmer_id: sw!, outcome_id, score }));
    try { await saveMarks(clubId!, rows, todayLocal().date, atSession ? toMarkSession(session) : null); invalidate(); setDraft({}); setSaving(false); back(); }
    catch (e) { setErr("Couldn't save: " + (e as Error).message); setSaving(false); }
  };
  // Live percentage including unsaved marks.
  const livePct = outcomes.length ? Math.round(outcomes.reduce((t, o) => t + (value(o.outcome_id) ?? 0) * 20, 0) / outcomes.length) : 0;

  return (
    <>
      <p className="crumb"><Link to={`/awards/squad/${sq}?by=swimmer`}>‹ {squad?.name ?? "Squad"}</Link></p>
      <Status error={error} loading={loading} />
      {index && !swimmer && !loading && <p className="notice warn">This swimmer isn't in the squad, or your role can't see them.</p>}
      {index && swimmer && level && (
        <>
          <div className="page-head row">
            <div><h1>{swimmer.full_name}</h1><p className="dim">{squad?.name} · <Link to={`/swimmers/${swimmer.id}`}>profile</Link></p></div>
            <AwardTokens index={index} swimmerId={swimmer.id} />
          </div>
          <SessionPicker picker={picker} />
          {session && !atSession && <p className="notice warn">{swimmer.full_name} wasn't marked present at this session. Marks you save here won't be linked to it.</p>}
          <div className="aw-award-tabs" role="tablist" aria-label="Award">
            {index.ref.levels.map(l => (
              <button key={l.award} type="button" role="tab" aria-selected={l.award === award}
                className={"aw-award-tab" + (l.award === award ? " on" : "")}
                style={{ borderColor: l.colour, background: l.award === award ? l.colour : undefined }}
                onClick={() => pickAward(l.award)}>
                <span>{l.award}</span><small>{index.awardPct(swimmer.id, l.award)}%</small>
              </button>
            ))}
          </div>
          <AwardBlock index={index} swimmerId={swimmer.id} level={level} open>
            <div className="aw-live"><span className="dim">With unsaved marks:</span> <strong>{livePct}%</strong></div>
            {edit && (
              <label className="aw-check">
                <input type="checkbox" checked={index.active(swimmer.id, award)} onChange={e => toggleActive(e.target.checked)} /> Award activated for this swimmer
              </label>
            )}
          </AwardBlock>
          {!edit && <p className="notice warn">{LEVEL_NOTE[lv] ?? "Read only."}</p>}
          {edit && outcomes.length > 0 && (
            <div className="aw-bulk">
              <button type="button" className="btn small aw-allbtn" disabled={saving || outcomes.every(o => value(o.outcome_id) === 5)}
                onClick={() => setDraft(d => { const n = { ...d }; for (const o of outcomes) { if (index.score(swimmer.id, o.outcome_id) === 5) delete n[o.outcome_id]; else n[o.outcome_id] = 5; } return n; })}>
                ✓ All complete (100%)
              </button>
              {changes > 0 && <button type="button" className="btn small" disabled={saving} onClick={() => setDraft({})}>Reset</button>}
              <span className="dim small">Then adjust any criterion that isn't there yet, and Save.</span>
            </div>
          )}
          <ul className="aw-mark-list">
            {outcomes.map(o => (
              <li key={o.outcome_id} className={o.outcome_id in draft ? "changed" : ""} style={index.active(swimmer.id, award) ? { borderLeftColor: level.colour } : undefined}>
                <div className="aw-mark-name"><CritDot score={value(o.outcome_id)} /><span className="aw-crit-text"><span className="aw-area">{o.award}.{o.outcome_no} · {o.area}</span>{o.outcome}</span></div>
                {edit
                  ? <ScalePicker value={value(o.outcome_id)} colour={level.colour} name={`${o.award}.${o.outcome_no}`}
                      onChange={v => setDraft(d => { const n = { ...d }; if (v === (index.score(swimmer.id, o.outcome_id) ?? null)) delete n[o.outcome_id]; else n[o.outcome_id] = v; return n; })} />
                  : <span className="aw-crit-pct">{value(o.outcome_id) == null ? "–" : `${value(o.outcome_id)! * 20}%`}</span>}
              </li>
            ))}
          </ul>
          {edit && (
            <div className="aw-savebar">
              {err && <p className="msg error" role="alert">{err}</p>}
              <button type="button" className="btn" onClick={back} disabled={saving}>Cancel</button>
              <button type="button" className="btn primary" onClick={save} disabled={saving || !changes}>{saving ? "Saving…" : `Save${changes ? ` (${changes})` : ""}`}</button>
            </div>
          )}
          <StatusKey />
        </>
      )}
    </>
  );
}
