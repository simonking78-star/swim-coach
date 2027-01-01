import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthProvider";
import { useClub } from "../club/ClubProvider";
import { ClubPicker } from "../club/ClubPicker";
import { canEdit, LEVEL_NOTE, sectionLevel } from "../lib/access";
import { isMouseDevice, readShortcutsOn, useMinWidth } from "../lib/device";
import { useRegisterKeys } from "../lib/useRegisterKeys";
import { loadAwardSquads, sessionKey } from "../lib/awards";
import {
  POOLS, WHOLE_CLUB, applyMark, searchGuests, type GuestCandidate, coachName, loadPlanDistance, totalDistance, fmtDay, loadPlanOptions, loadRegister, loadSquadNames, logEvent,
  loadSlots, markLabel, minutesBetween, saveMark, tally, todayLocal,
  type AttSession, type MarkExtras, type AttStatus, type AttSwimmer, type Pool, type SaveResult, type Slot
} from "../lib/attendance";

// Survives a reload mid-register; the marks themselves are re-read from the database.
const STORE_KEY = "coachToolsAttSession";
const readStored = (): { session: AttSession; stage: "mark" | "done" } | null => {
  try { const v = sessionStorage.getItem(STORE_KEY); const o = v ? JSON.parse(v) : null; if (o?.session && o.session.plannedDistance === undefined) o.session.plannedDistance = null; return o; } catch { return null; }
};
const writeStored = (v: { session: AttSession; stage: "mark" | "done" } | null) => {
  try { v ? sessionStorage.setItem(STORE_KEY, JSON.stringify(v)) : sessionStorage.removeItem(STORE_KEY); } catch { /* unavailable */ }
};

export function Attendance() {
  const { access } = useAuth();
  const { club } = useClub();
  const level = sectionLevel(access, "attendance");
  const stored = useMemo(readStored, []);
  const [session, setSession] = useState<AttSession | null>(stored?.session ?? null);
  const [stage, setStage] = useState<"setup" | "mark" | "done">(stored?.stage ?? "setup");
  const [swimmers, setSwimmers] = useState<AttSwimmer[]>([]);
  const [reloading, setReloading] = useState(!!stored);

  // Re-open a register after a reload.
  // Waits for the club list: club ids can't be looked up before it has loaded.
  const reopened = useRef(false);
  useEffect(() => {
    if (!stored || !club || reopened.current) return;
    reopened.current = true;
    loadRegister(stored.session).then(setSwimmers).catch(() => { setStage("setup"); setSession(null); writeStored(null); })
      .finally(() => setReloading(false));
  }, [stored, club]);

  const start = (s: AttSession, list: AttSwimmer[]) => {
    setSession(s); setSwimmers(list); setStage("mark"); writeStored({ session: s, stage: "mark" });
    scrollTo(0, 0);
  };
  const finish = () => { setStage("done"); if (session) writeStored({ session, stage: "done" }); scrollTo(0, 0); };
  const newRegister = () => { setSession(null); setSwimmers([]); setStage("setup"); writeStored(null); scrollTo(0, 0); };

  if (level === "N") {
    return <><div className="page-head"><h1>Attendance</h1></div><p className="notice warn">Your role doesn't have access to attendance.</p></>;
  }
  if (reloading) return <p className="dim">Re-opening your register…</p>;

  return (
    <>
      <div className="page-head row">
        <div>
          <h1><span aria-hidden="true">✅</span> Attendance</h1>
          <p className="dim">{stage === "setup" ? "Set up the session, then mark the register" : stage === "mark" ? "Every change is saved straight away" : "Session complete"}</p>
        </div>
        {stage !== "setup" && <button className="btn small" onClick={newRegister}>New register</button>}
      </div>
      {LEVEL_NOTE[level] && <p className="notice">{LEVEL_NOTE[level]}</p>}

      {stage === "setup" && <Setup onStart={start} />}
      {stage === "mark" && session && <Register session={session} swimmers={swimmers} setSwimmers={setSwimmers} onFinish={finish} setSession={s => { setSession(s); writeStored({ session: s, stage: "mark" }); }} />}
      {stage === "done" && session && <Done session={session} swimmers={swimmers} onNew={newRegister} />}
    </>
  );
}

// ===========================================================================
// Setup
// ===========================================================================
function Setup({ onStart }: { onStart: (s: AttSession, list: AttSwimmer[]) => void }) {
  const { session: auth } = useAuth();
  const { club } = useClub();
  const now = useMemo(todayLocal, []);
  const [squad, setSquad] = useState(WHOLE_CLUB);
  const [date, setDate] = useState(now.date);
  // A timetabled slot (its id), or OFF for a session that isn't on the timetable.
  const [slotId, setSlotId] = useState<string | null>(null);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [pool, setPool] = useState<Pool | null>(null);
  const [planId, setPlanId] = useState("");
  // With a mouse the tick list is quicker; touch screens start on card swipe. Either can be chosen.
  const [mode, setMode] = useState<"swipe" | "tick">(() => (isMouseDevice() ? "tick" : "swipe"));
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const squads = useQuery({ queryKey: ["att_squads", club], enabled: !!club, queryFn: () => loadSquadNames(club!) });
  const plans = useQuery({ queryKey: ["att_plans", club], enabled: !!club, queryFn: () => loadPlanOptions(club!) });
  const slots = useQuery({ queryKey: ["att_slots", club, squad, date], enabled: !!club && !!date, queryFn: () => loadSlots(club!, squad, date) });
  useEffect(() => { setSquad(WHOLE_CLUB); setPlanId(""); }, [club]);
  // A different day or squad means different timetabled sessions.
  useEffect(() => { setSlotId(null); setMsg(null); }, [club, squad, date]);

  const OFF = "off";
  const slot: Slot | undefined = slots.data?.find(x => x.id === slotId);
  const pickSlot = (s: Slot) => { setSlotId(s.id); setStart(s.start); setEnd(s.end); if (s.pool) setPool(s.pool); setMsg(null); };
  const pickOff = () => { setSlotId(OFF); setStart(""); setEnd(""); setMsg(null); };
  const offMinutes = start && end ? minutesBetween(start, end) : 0;

  const startMarking = async () => {
    setMsg(null);
    if (!club) return setMsg({ text: "Choose a club.", error: true });
    if (!date) return setMsg({ text: "Set the date.", error: true });
    if (!slotId) return setMsg({ text: "Choose the session — or “Not on the timetable” and enter its start and finish.", error: true });
    if (slotId === OFF) {
      if (!start || !end) return setMsg({ text: "Enter the session's start and finish time.", error: true });
      if (offMinutes <= 0) return setMsg({ text: "The finish time must be after the start time.", error: true });
    }
    if (!pool) return setMsg({ text: "Choose a pool size.", error: true });
    const sessionMinutes = slot ? slot.minutes : offMinutes;
    setBusy(true);
    setMsg({ text: "Loading swimmers…" });
    try {
      const coach = await coachName(auth!.user.id, auth!.user.email);
      const plannedDistance = await loadPlanDistance(planId || null);
      const s: AttSession = {
        club, squad, date, time: slot ? slot.start : start, endTime: slot ? slot.end : end,
        timetableSessionId: slot ? slot.id : null, pool, planId: planId || null, plannedDistance, sessionMinutes, mode, coach
      };
      const list = await loadRegister(s);
      if (list.length === 0) { setMsg({ text: "No active swimmers found for that squad.", error: true }); return; }
      onStart(s, list);
    } catch (e) {
      setMsg({ text: "Couldn't load swimmers — " + (e as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card att-setup">
      <ClubPicker />

      <div className="field-pair">
        <div>
          <label htmlFor="att-date">Date</label>
          <input id="att-date" type="date" value={date} onChange={e => setDate(e.target.value)} />
        </div>
        <div>
          <label htmlFor="att-squad">Squad</label>
          <select id="att-squad" value={squad} onChange={e => setSquad(e.target.value)}>
            <option value={WHOLE_CLUB}>Whole club</option>
            {(squads.data ?? []).map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
      </div>

      <fieldset className="choice-set">
        <legend>Session</legend>
        {slots.isLoading && <p className="dim">Checking the timetable…</p>}
        {slots.error && <p className="msg error">Couldn't read the timetable — use “Not on the timetable”.</p>}
        {slots.data && slots.data.length === 0 && (
          <p className="hint top">No timetabled sessions {squad === WHOLE_CLUB ? "for any squad" : `for ${squad}`} on {fmtDay(date)}. If you trained, choose “Not on the timetable”.</p>
        )}
        <div className="slot-list">
          {(slots.data ?? []).map(s => (
            <button key={s.id} type="button" className={"slot" + (slotId === s.id ? " on" : "")} aria-pressed={slotId === s.id} onClick={() => pickSlot(s)}>
              <strong>{s.start}–{s.end}</strong>
              <span>{s.minutes} min{s.pool ? ` · ${s.pool}` : ""}{squad === WHOLE_CLUB ? ` · ${s.squad}` : ""}</span>
            </button>
          ))}
          <button type="button" className={"slot off" + (slotId === OFF ? " on" : "")} aria-pressed={slotId === OFF} onClick={pickOff}>
            <strong>Not on the timetable</strong>
            <span>Enter the start and finish</span>
          </button>
        </div>
        {slotId === OFF && (
          <>
            <div className="field-pair">
              <div>
                <label htmlFor="att-start">Start</label>
                <input id="att-start" type="time" value={start} onChange={e => setStart(e.target.value)} required />
              </div>
              <div>
                <label htmlFor="att-end">Finish</label>
                <input id="att-end" type="time" value={end} onChange={e => setEnd(e.target.value)} required />
              </div>
            </div>
            {start && end && <p className={"hint" + (offMinutes <= 0 ? " warn-text" : "")}>{offMinutes > 0 ? `${offMinutes} minute session on ${fmtDay(date)}.` : "The finish must be after the start."}</p>}
          </>
        )}
      </fieldset>

      <fieldset className="choice-set">
        <legend>Pool</legend>
        <div className="seg seg-3">
          {POOLS.map(p => (
            <button key={p} type="button" className={"seg-btn" + (pool === p ? " on" : "")} aria-pressed={pool === p} onClick={() => { setPool(p); setMsg(null); }}>{p}</button>
          ))}
        </div>
      </fieldset>

      <label htmlFor="att-plan">Session plan used <span className="dim">(optional)</span></label>
      <select id="att-plan" value={planId} onChange={e => setPlanId(e.target.value)}>
        <option value="">— none / not linked —</option>
        {(plans.data ?? []).map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
      </select>

      <fieldset className="choice-set">
        <legend>Marking method</legend>
        <div className="seg seg-2">
          <button type="button" className={"seg-btn" + (mode === "swipe" ? " on" : "")} aria-pressed={mode === "swipe"} onClick={() => setMode("swipe")}>Card swipe</button>
          <button type="button" className={"seg-btn" + (mode === "tick" ? " on" : "")} aria-pressed={mode === "tick"} onClick={() => setMode("tick")}>Tick list</button>
        </div>
      </fieldset>
      <p className="hint">Swipe: right = In, left = Out. Tick list: tap In or Out beside each name. Either way, every change is saved at once with its own time stamp.</p>

      <button className="btn primary wide" onClick={startMarking} disabled={busy}>{busy ? "Loading…" : "Start marking"}</button>
      {msg && <p className={"msg" + (msg.error ? " error" : " dim")} role={msg.error ? "alert" : "status"}>{msg.text}</p>}
    </div>
  );
}

// ===========================================================================
// Register
// ===========================================================================
interface RegisterProps {
  session: AttSession;
  swimmers: AttSwimmer[];
  setSwimmers: React.Dispatch<React.SetStateAction<AttSwimmer[]>>;
  setSession: (s: AttSession) => void;
  onFinish: () => void;
}

function Register({ session, swimmers, setSwimmers, setSession, onFinish }: RegisterProps) {
  const [saveNote, setSaveNote] = useState<SaveResult | null>(null);
  const [finishing, setFinishing] = useState(false);
  const { session: auth } = useAuth();
  // Swipe position: first swimmer not yet marked.
  const [index, setIndex] = useState(() => { const i = swimmers.findIndex(s => s.status === null); return i < 0 ? swimmers.length : i; });

  const counts = tally(swimmers, session.sessionMinutes);

  const extrasOf = (s: AttSwimmer): MarkExtras => ({ note: s.note, lane: s.lane, distance_m: s.distance_m });

  const mark = (id: string, status: AttStatus, minutes: number | null = null) => {
    const cur = swimmers.find(s => s.id === id);
    if (!cur) return;
    const next = applyMark(cur, status, minutes, session);
    setSwimmers(list => list.map(s => s.id === id ? next : s));
    saveMark(session, id, status, minutes, extrasOf(next)).then(r => { if (r !== "saved") setSaveNote(r); });
  };

  /** Edit lane / distance / note on an already-marked swimmer. */
  const detail = (id: string, patch: Partial<Pick<AttSwimmer, "note" | "lane" | "distance_m">>) => {
    const cur = swimmers.find(s => s.id === id);
    if (!cur || !cur.status) return;
    const next = { ...cur, ...patch };
    setSwimmers(list => list.map(s => s.id === id ? next : s));
    saveMark(session, id, cur.status, cur.minutes_attended, extrasOf(next)).then(r => { if (r !== "saved") setSaveNote(r); });
  };

  const [addOpen, setAddOpen] = useState(false);
  const addGuests = (picked: GuestCandidate[]) => {
    setSwimmers(list => [...list, ...picked.filter(p => !list.some(s => s.id === p.id)).map(p => ({
      id: p.id, full_name: p.full_name, status: null, minutes_attended: null, note: null, lane: null, distance_m: 0,
      guest: true, squadName: p.squadName
    }))]);
    setAddOpen(false);
  };

  const allIn = async () => {
    const todo = swimmers.filter(s => s.status === null).map(s => applyMark(s, "in", null, session));
    setSwimmers(list => list.map(s => todo.find(t => t.id === s.id) ?? s));
    if (session.mode === "swipe") setIndex(swimmers.length);
    for (const s of todo) {
      const r = await saveMark(session, s.id, "in", null, extrasOf(s));
      if (r !== "saved") setSaveNote(r);
    }
  };

  const finish = async () => {
    setFinishing(true);
    // Anyone never marked this session counts as Out.
    const todo = swimmers.filter(s => s.status === null).map(s => applyMark(s, "out", null, session));
    setSwimmers(list => list.map(s => todo.find(t => t.id === s.id) ?? s));
    for (const s of todo) await saveMark(session, s.id, "out", null, extrasOf(s));
    const final = swimmers.map(s => todo.find(t => t.id === s.id) ?? s);
    const t = tally(final, session.sessionMinutes);
    logEvent(auth?.user.id, session.club, "core_task", "attendance_finish", { in: t.in, partial: t.partial, out: t.out, excused: t.excused, distance_m: totalDistance(final) });
    setFinishing(false);
    onFinish();
  };

  const switchMode = (mode: "swipe" | "tick") => {
    setSession({ ...session, mode });
    if (mode === "swipe") { const i = swimmers.findIndex(s => s.status === null); setIndex(i < 0 ? swimmers.length : i); }
  };

  // Two columns and a summary beside them: tick list, a wide screen and more than ten swimmers.
  // Held steady while Finish is saving, so its button isn't swapped out mid-save.
  const wideNow = useMinWidth(1280) && session.mode === "tick" && swimmers.length > 10;
  const wideRef = useRef(wideNow);
  if (!finishing) wideRef.current = wideNow;
  const wide = wideRef.current;

  const marked = swimmers.length - counts.unmarked;
  const progress = (
    <>
      <p className="reg-progress">
        <strong>{marked} of {swimmers.length} marked</strong>
        {!wide && counts.pct !== null && <span className="dim" title="Excused and unmarked swimmers aren't counted">{counts.pct}% here so far</span>}
      </p>
      <div className="progress-track reg-track" aria-hidden="true"><div className="progress-fill" style={{ width: `${swimmers.length ? (100 * marked) / swimmers.length : 0}%` }} /></div>
    </>
  );
  const countsLine = <p className={"reg-counts dim" + (wide ? " sr-only" : "")} aria-live="polite">{counts.in} in, {counts.partial} partial, {counts.out} out, {counts.excused} excused</p>;
  const switcher = (
    <div className="seg seg-2" role="group" aria-label="Marking method">
      <button type="button" className={"seg-btn" + (session.mode === "tick" ? " on" : "")} aria-pressed={session.mode === "tick"} onClick={() => switchMode("tick")}>Tick list</button>
      <button type="button" className={"seg-btn" + (session.mode === "swipe" ? " on" : "")} aria-pressed={session.mode === "swipe"} onClick={() => switchMode("swipe")}>Card swipe</button>
    </div>
  );
  const finishBlock = (
    <>
      {counts.unmarked > 0 && (
        <p>{counts.unmarked === 1 ? "1 swimmer isn't marked. Finishing will mark them out." : `${counts.unmarked} swimmers aren't marked. Finishing will mark them out.`}</p>
      )}
      <div className="reg-finish-row">
        {counts.unmarked > 0 && <button type="button" className="btn" onClick={allIn} disabled={finishing}>{counts.unmarked === 1 ? "Mark 1 in" : `Mark all ${counts.unmarked} in`}</button>}
        <button type="button" className="btn primary" onClick={finish} disabled={finishing}>{finishing ? "Saving…" : "Finish session"}</button>
      </div>
    </>
  );
  const notices = (
    <>
      {saveNote === "queued" && <p className="notice">No signal — marks are stored on this phone and will sync when you're back online.</p>}
      {saveNote === "failed" && <p className="notice warn" role="alert">A mark couldn't be saved. Check your connection and that you can mark this squad, then mark that swimmer again.</p>}
    </>
  );
  const addBlock = (
    <div className="att-add">
      <button type="button" className="btn wide" aria-expanded={addOpen} onClick={() => setAddOpen(o => !o)}>Add a swimmer from another squad</button>
      {addOpen && <AddGuests club={session.club} present={swimmers.map(s => s.id)} onAdd={addGuests} onClose={() => setAddOpen(false)} />}
    </div>
  );

  if (wide) {
    return (
      <div className="card att-register wide">
        <p className="session-line">{sessionLine(session)}</p>
        <div className="reg-main">
          {notices}
          <TickMode swimmers={swimmers} onMark={mark} onDetail={detail} max={session.sessionMinutes} columns busy={finishing} />
          {addBlock}
        </div>
        <aside className="reg-summary" aria-label="Register summary">
          {progress}
          {countsLine}
          <div className="reg-sum-tally">
            <div className="done-stat in"><span className="n">{counts.in}</span><span>In</span></div>
            <div className="done-stat"><span className="n">{counts.partial}</span><span>Part session</span></div>
            <div className="done-stat out"><span className="n">{counts.out}</span><span>Out</span></div>
            <div className="done-stat"><span className="n">{counts.excused}</span><span>Excused</span></div>
          </div>
          <p className="reg-sum-line"><span>Not marked: <strong>{counts.unmarked}</strong></span>{counts.pct !== null && <span title="Excused and unmarked swimmers aren't counted"><strong>{counts.pct}%</strong> here so far</span>}</p>
          <p className="reg-sum-line">Distance so far: <strong>{totalDistance(swimmers).toLocaleString()} m</strong></p>
          {switcher}
          {readShortcutsOn() && (
            <p className="reg-keys mouse-only"><span><kbd>I</kbd> In</span><span><kbd>O</kbd> Out</span><span><kbd>E</kbd> Excused</span><span><kbd>P</kbd> Part session</span><span><kbd>↑</kbd><kbd>↓</kbd> Move</span></p>
          )}
          <div className="reg-sum-finish">{finishBlock}</div>
        </aside>
      </div>
    );
  }

  return (
    <div className="card att-register">
      <p className="session-line">{sessionLine(session)}</p>

      <div className="reg-head">
        {progress}
        {countsLine}
        {switcher}
      </div>

      {notices}

      {session.mode === "swipe"
        ? <SwipeMode swimmers={swimmers} index={index} setIndex={setIndex} onMark={mark} onDetail={detail} max={session.sessionMinutes} />
        : <TickMode swimmers={swimmers} onMark={mark} onDetail={detail} max={session.sessionMinutes} busy={finishing} />}

      {addBlock}

      <div className="reg-finish">{finishBlock}</div>
    </div>
  );
}

function sessionLine(s: AttSession) {
  return [fmtDay(s.date), `${s.time}–${s.endTime ?? "?"}`, `${s.sessionMinutes} min`, s.pool, s.squad === WHOLE_CLUB ? "Whole club" : s.squad, s.club, s.timetableSessionId ? "timetabled" : "not on the timetable"].join(" · ");
}

// ---------------------------------------------------------------------------
// Swipe mode
// ---------------------------------------------------------------------------
function SwipeMode({ swimmers, index, setIndex, onMark, onDetail, max }: {
  swimmers: AttSwimmer[]; index: number; setIndex: (i: number) => void;
  onMark: (id: string, status: AttStatus, minutes?: number | null) => void; onDetail: DetailFn; max: number;
}) {
  const [dx, setDx] = useState(0);
  const [leaving, setLeaving] = useState<0 | 1 | -1>(0);
  const start = useRef<number | null>(null);
  const partialBtn = useRef<HTMLButtonElement>(null);
  const [partialOpen, setPartialOpen] = useState(false);
  const current = swimmers[index];
  const last = index > 0 ? swimmers[index - 1] : undefined;
  const THRESHOLD = 90;

  // A new swimmer never inherits the open minutes picker (a drag gives no click to close it).
  useEffect(() => { setPartialOpen(false); }, [index]);
  const commit = (status: AttStatus, minutes: number | null = null) => {
    if (!current || leaving) return;
    setPartialOpen(false);
    onMark(current.id, status, minutes);
    setLeaving(status === "out" || status === "excused" ? -1 : 1);
    setTimeout(() => { setLeaving(0); setDx(0); setIndex(index + 1); }, 200);
  };

  const onDown = (e: React.PointerEvent) => { start.current = e.clientX; (e.target as Element).setPointerCapture?.(e.pointerId); };
  const onMove = (e: React.PointerEvent) => { if (start.current !== null) setDx(e.clientX - start.current); };
  const onUp = () => {
    if (start.current === null) return;
    start.current = null;
    if (dx > THRESHOLD) commit("in");
    else if (dx < -THRESHOLD) commit("out");
    else setDx(0);
  };

  const shift = leaving ? leaving * 600 : dx;
  const amt = Math.min(Math.abs(dx) / THRESHOLD, 1);

  return (
    <div className="swipe">
      <div className="swipe-stage">
        {current ? (
          <div
            className={"swipe-card" + (start.current !== null ? " dragging" : "") + (leaving ? " leaving" : "")}
            style={{ transform: `translateX(${shift}px) rotate(${shift / 12}deg)`, opacity: leaving ? 0 : 1 }}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          >
            <span className="swipe-ov out" style={{ opacity: dx < 0 ? amt : 0 }}>OUT</span>
            <span className="swipe-ov in" style={{ opacity: dx > 0 ? amt : 0 }}>IN</span>
            <span className="swipe-name">{current.full_name}</span>
            {current.guest && <span className="swipe-sub">Guest{current.squadName ? ` · ${current.squadName}` : ""}</span>}
            {current.status
              ? <span className="swipe-sub">Already marked {markLabel(current)} — swipe or tap to change</span>
              : <span className="swipe-sub">Swipe right for in, left for out</span>}
          </div>
        ) : (
          <p className="swipe-empty">All swimmers marked — tap <strong>Finish session</strong> below.</p>
        )}
      </div>

      <div className="tap-row">
        <button type="button" className="tap out" disabled={!current} onClick={() => commit("out")}>Out</button>
        <button type="button" className="tap in" disabled={!current} onClick={() => commit("in")}>In</button>
      </div>
      <div className="tap-row">
        <button type="button" className="tap excused" disabled={!current} onClick={() => commit("excused")}>Excused</button>
        <button type="button" className="tap partial" disabled={!current} ref={partialBtn} aria-expanded={partialOpen} onClick={() => setPartialOpen(o => !o)}>Part session</button>
      </div>
      {partialOpen && <MinutesPicker onPick={m => { setPartialOpen(false); commit("partial", m); }} onClose={() => setPartialOpen(false)} max={max} />}
      {current?.status && <Details key={current.id} s={current} onDetail={onDetail} />}
      {last && (
        <div className="reg-last">
          <span>{last.full_name}: {statusWord(last)}</span>
          <button type="button" className="link-btn" onClick={() => { setPartialOpen(false); setIndex(index - 1); }}>{last.status ? "Change" : "Go back"}</button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tick list mode
// ---------------------------------------------------------------------------
function TickMode({ swimmers, onMark, onDetail, max, columns = false, busy = false }: {
  swimmers: AttSwimmer[]; onMark: (id: string, status: AttStatus, minutes?: number | null) => void; onDetail: DetailFn; max: number;
  /** Two lists side by side, split at half way (down then across). */
  columns?: boolean;
  /** Finish session is saving: the keys wait. */
  busy?: boolean;
}) {
  const [moreFor, setMoreFor] = useState<string | null>(null);
  const [minsFor, setMinsFor] = useState<string | null>(null);
  const toggleMore = (id: string) => { setMinsFor(null); setMoreFor(moreFor === id ? null : id); };

  // Keys and the current-row outline are for a mouse and keyboard only, so a phone looks as before.
  const keys = useMemo(isMouseDevice, []);
  const firstUnmarked = () => (swimmers.find(s => s.status === null) ?? swimmers[0])?.id ?? null;
  const [cur, setCur] = useState<string | null>(() => (keys ? firstUnmarked() : null));
  useEffect(() => { if (keys && (!cur || !swimmers.some(s => s.id === cur))) setCur(firstUnmarked()); });
  // Moving by key brings the row into view and puts focus on its first button, so the
  // focus ring and the outline agree and a screen reader announces the swimmer.
  // Focus goes to the row itself, never a mark button, so Space or Enter after a key move can't mark anyone.
  const focusRow = (id: string) => {
    const row = document.querySelector<HTMLElement>(`[data-reg-id="${CSS.escape(id)}"]`);
    if (!row) return;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: "nearest" });
  };
  const scrollFor = useRef<string | null>(null);
  useEffect(() => {
    if (!cur || scrollFor.current !== cur) return;
    scrollFor.current = null;
    focusRow(cur);
  }, [cur]);
  // Part session opened with P: picking minutes (or Esc) closes the row's panel and moves on.
  const partByKey = useRef<string | null>(null);
  const ids = swimmers.map(s => s.id);
  const nextId = (id: string) => { const i = ids.indexOf(id); return i >= 0 && i < ids.length - 1 ? ids[i + 1] : id; };
  const move = (id: string) => { scrollFor.current = id; setCur(id); };
  useRegisterKeys({
    ids, currentId: cur, enabled: keys, paused: busy,
    statusOf: id => swimmers.find(s => s.id === id)?.status ?? null,
    onMove: move,
    onMark: (id, status) => onMark(id, status),
    onPart: id => { partByKey.current = id; setCur(id); setMoreFor(id); setMinsFor(id); },
  });
  // A click elsewhere closes just the minutes picker (the panel stays, as with the mouse).
  // Esc after P closes the whole panel and returns focus to the row.
  const closeMins = (reason: "escape" | "outside") => {
    const byKey = partByKey.current;
    partByKey.current = null;
    setMinsFor(null);
    if (byKey && reason === "escape") { setMoreFor(null); focusRow(byKey); }
  };
  const pickMins = (id: string, m: number) => {
    const byKey = partByKey.current === id;
    partByKey.current = null;
    setMinsFor(null);
    if (byKey) setMoreFor(null);
    onMark(id, "partial", m);
    if (byKey) move(nextId(id));
  };
  const showCur = keys && readShortcutsOn();

  const row = (s: AttSwimmer) => {
    const open = moreFor === s.id;
    const isCur = showCur && cur === s.id;
    return (
      <li key={s.id} className={"reg-row" + (isCur ? " cur" : "")} aria-current={isCur ? "true" : undefined}
        data-reg-id={keys ? s.id : undefined} tabIndex={keys ? -1 : undefined}
        onClick={keys ? () => { if (cur !== s.id) setCur(s.id); } : undefined}
        onFocus={keys ? () => { if (cur !== s.id) setCur(s.id); } : undefined}>
        <span className="reg-who">
          <span className="reg-name">{s.full_name}</span>
          <span className={"reg-sub" + (s.status === "partial" ? " part" : "")}>{rowDetail(s, max)}</span>
        </span>
        <button
          type="button"
          className={"reg-mark" + (s.status === "out" ? " out" : s.status === "excused" ? " excused" : "")}
          aria-pressed={s.status === "out"}
          aria-label={`${s.full_name}: ${s.status === "excused" ? "excused, change to out" : "out"}`}
          onClick={() => { if (s.status !== "out") onMark(s.id, "out"); }}
        >{s.status === "excused" ? "Exc" : "Out"}</button>
        <button
          type="button"
          className={"reg-mark" + (s.status === "in" ? " in" : s.status === "partial" ? " partial" : "")}
          aria-pressed={s.status === "in"}
          aria-label={`${s.full_name}: ${s.status === "partial" ? `${statusWord(s)}, change to in` : "in"}`}
          onClick={() => { if (s.status !== "in") onMark(s.id, "in"); }}
        >{s.status === "partial" ? markLabel(s) : "In"}</button>
        <button type="button" className="reg-more" aria-expanded={open} aria-label={`More for ${s.full_name}`} onClick={() => toggleMore(s.id)}>
          <span aria-hidden="true">⋮</span>
        </button>
        {open && (
          <div className="reg-panel">
            <div className="seg seg-2">
              <button type="button" className={"seg-btn" + (s.status === "excused" ? " on" : "")} aria-pressed={s.status === "excused"} onClick={() => { setMinsFor(null); onMark(s.id, "excused"); }}>Excused</button>
              <button type="button" className={"seg-btn" + (s.status === "partial" ? " on" : "")} aria-pressed={s.status === "partial"} aria-expanded={minsFor === s.id} onClick={() => { partByKey.current = null; setMinsFor(minsFor === s.id ? null : s.id); }}>Part session</button>
            </div>
            {minsFor === s.id && <MinutesPicker onPick={m => pickMins(s.id, m)} onClose={closeMins} max={max} autoFocus={partByKey.current === s.id} />}
            {s.status
              ? <Details key={s.id} s={s} onDetail={onDetail} />
              : <p className="hint">Mark the swimmer first to add a lane, distance or note.</p>}
          </div>
        )}
      </li>
    );
  };

  if (!columns) return <ul className="reg-list">{swimmers.map(row)}</ul>;
  const half = Math.ceil(swimmers.length / 2);
  return (
    <div className="reg-cols">
      <ul className="reg-list">{swimmers.slice(0, half).map(row)}</ul>
      <ul className="reg-list">{swimmers.slice(half).map(row)}</ul>
    </div>
  );
}

/** The line under a swimmer's name: minutes, lane and note, or that they aren't marked. */
function rowDetail(s: AttSwimmer, max: number): string {
  const bits: string[] = [];
  if (s.guest) bits.push(s.squadName ? `Guest from ${s.squadName}` : "Guest");
  if (!s.status) bits.push("Not marked");
  if (s.status === "excused") bits.push("Excused");
  if (s.status === "partial") bits.push(`${s.minutes_attended || 0} of ${max} minutes`);
  if (s.status && s.lane) bits.push(`Lane ${s.lane}`);
  if (s.status && s.note) bits.push(s.note);
  return bits.join(", ");
}

function AddGuests({ club, present, onAdd, onClose }: { club: string; present: string[]; onAdd: (p: GuestCandidate[]) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<Map<string, GuestCandidate>>(new Map());
  const found = useQuery({ queryKey: ["att_guests", club, text, present.length], queryFn: () => searchGuests(club, text, present) });
  const toggle = (g: GuestCandidate) => setPicked(m => { const n = new Map(m); n.has(g.id) ? n.delete(g.id) : n.set(g.id, g); return n; });
  return (
    <div className="att-guests" role="group" aria-label="Add swimmers">
      <input type="search" value={text} onChange={e => setText(e.target.value)} placeholder="Search by name" aria-label="Search swimmers" />
      {found.isLoading && <p className="dim">Searching…</p>}
      {found.error && <p className="msg error">Couldn't search — check your connection.</p>}
      {found.data && found.data.length === 0 && <p className="dim">No other swimmers match.</p>}
      <ul className="guest-list">
        {(found.data ?? []).map(g => (
          <li key={g.id}><label><input type="checkbox" checked={picked.has(g.id)} onChange={() => toggle(g)} /> {g.full_name} <span className="dim">{g.squadName ?? ""}</span></label></li>
        ))}
      </ul>
      <div className="done-actions">
        <button type="button" className="btn primary small" disabled={picked.size === 0} onClick={() => onAdd([...picked.values()])}>Add {picked.size || ""} to register</button>
        <button type="button" className="btn small" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

type DetailFn = (id: string, patch: Partial<Pick<AttSwimmer, "note" | "lane" | "distance_m">>) => void;

// Lane, distance swum and a free-text note for one swimmer. Saved on leaving each box.
function Details({ s, onDetail }: { s: AttSwimmer; onDetail: DetailFn }) {
  const [dist, setDist] = useState(s.distance_m == null ? "" : String(s.distance_m));
  const [note, setNote] = useState(s.note ?? "");
  // Follow the register when the status change recomputes the default distance.
  useEffect(() => { setDist(s.distance_m == null ? "" : String(s.distance_m)); }, [s.distance_m]);
  const commitDist = () => {
    const n = dist.trim() === "" ? null : Math.round(Number(dist));
    if (n !== null && (!Number.isFinite(n) || n < 0 || n > 30000)) { setDist(s.distance_m == null ? "" : String(s.distance_m)); return; }
    if (n !== s.distance_m) onDetail(s.id, { distance_m: n });
  };
  const commitNote = () => { const v = note.trim() || null; if (v !== s.note) onDetail(s.id, { note: v }); };
  return (
    <div className="att-details">
      <label>Lane
        <select value={s.lane ?? ""} onChange={e => onDetail(s.id, { lane: e.target.value ? Number(e.target.value) : null })}>
          <option value="">—</option>
          {Array.from({ length: 10 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <label>Distance (m)
        <input type="number" inputMode="numeric" min={0} max={30000} step={50} value={dist}
          onChange={e => setDist(e.target.value)} onBlur={commitDist} />
      </label>
      <label className="att-note">Note
        <input type="text" maxLength={300} value={note} placeholder="e.g. left early, shoulder niggle"
          onChange={e => setNote(e.target.value)} onBlur={commitNote} />
      </label>
    </div>
  );
}

const statusWord = (s: AttSwimmer) =>
  !s.status ? "not marked" : s.status === "partial" ? `partial, ${s.minutes_attended || 0} minutes` : s.status === "in" ? "In" : s.status === "out" ? "Out" : "Excused";

// ---------------------------------------------------------------------------
// 15 / 30 / 45 / other minutes — a plain tap, never a long-press
// ---------------------------------------------------------------------------
function MinutesPicker({ onPick, onClose, max, autoFocus = false }: { onPick: (m: number) => void; onClose: (reason: "escape" | "outside") => void; max: number; autoFocus?: boolean }) {
  const [other, setOther] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const otherBox = useRef<HTMLInputElement>(null);
  // Opened with the P key: start in "Other minutes", so typing a number and Enter sets it.
  useEffect(() => { if (autoFocus) otherBox.current?.focus(); }, [autoFocus]);
  // Closes on Esc, or on a click outside it. A click, not a pointer-down: closing on
  // pointer-down shifted the layout under the pointer, so the click landed elsewhere.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeRef.current("escape"); };
    const onClick = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) closeRef.current("outside"); };
    addEventListener("keydown", onKey);
    const t = setTimeout(() => addEventListener("click", onClick, true), 0);
    return () => { removeEventListener("keydown", onKey); removeEventListener("click", onClick, true); clearTimeout(t); };
  }, []);
  const otherN = parseInt(other, 10);
  return (
    <div className="mins-picker" ref={box} role="group" aria-label="Minutes attended">
      {[15, 30, 45, 60, 75, 90].filter(m => m < max).slice(0, 4).map(m => <button key={m} type="button" className="btn small" onClick={() => onPick(m)}>{m}m</button>)}
      <form className="mins-other" onSubmit={e => { e.preventDefault(); if (Number.isFinite(otherN) && otherN >= 0) onPick(Math.min(max, otherN)); }}>
        <input ref={otherBox} type="number" inputMode="numeric" min={0} max={max} placeholder={`Other (≤${max})`} aria-label="Other minutes" value={other} onChange={e => setOther(e.target.value)} />
        <button type="submit" className="btn small" disabled={!Number.isFinite(otherN) || otherN < 0 || otherN > max}>Set</button>
        {Number.isFinite(otherN) && otherN > max && <span className="mins-warn" role="alert">Up to {max} minutes</span>}
      </form>
    </div>
  );
}

// ===========================================================================
// Done
// ===========================================================================
function Done({ session, swimmers, onNew }: { session: AttSession; swimmers: AttSwimmer[]; onNew: () => void }) {
  const t = tally(swimmers, session.sessionMinutes);
  return (
    <div className="card">
      <h2 className="card-title">Session complete</h2>
      <p className="session-line">{sessionLine(session)}</p>
      <div className="done-tally">
        <div className="done-stat in"><span className="n">{t.in}</span><span>In</span></div>
        <div className="done-stat"><span className="n">{t.partial}</span><span>Partial</span></div>
        <div className="done-stat out"><span className="n">{t.out}</span><span>Out</span></div>
        <div className="done-stat"><span className="n">{t.excused}</span><span>Excused</span></div>
      </div>
      {t.pct !== null && <p className="done-pct">Session attendance: <strong>{t.pct}%</strong> · <strong>{t.sessions}</strong> sessions attended · <strong>{t.hours}</strong> swimmer-hours trained ({session.sessionMinutes} min session)</p>}
      <p className="done-pct">Distance swum: <strong>{totalDistance(swimmers).toLocaleString()} m</strong> in total{session.plannedDistance != null && <> (plan {session.plannedDistance.toLocaleString()} m per swimmer)</>}. Absent swimmers count as 0.</p>
      <p className="dim">What next?</p>
      <div className="next-row">
        <Link className="tile" to={session.planId ? `/feedback?plan=${session.planId}` : "/feedback"}><span className="tile-icon" aria-hidden="true">📝</span><span className="tile-text"><strong>Feedback</strong><span className="dim">{session.planId ? "Linked to this session's plan" : "Swimmer and squad feedback"}</span></span></Link>
        <Link className="tile" to={session.planId ? `/sessions/${session.planId}` : "/sessions"}><span className="tile-icon" aria-hidden="true">🗓️</span><span className="tile-text"><strong>Session plans</strong><span className="dim">{session.planId ? "This session's plan" : "Plan and archive sessions"}</span></span></Link>
      </div>
      <AssessAwardsLink session={session} />
      <div className="done-actions">
        <button className="btn" onClick={onNew}>Mark another register</button>
        <Link className="btn" to="/">Home</Link>
      </div>
    </div>
  );
}

/** After a register: open Club Awards limited to the swimmers who were at this session. */
function AssessAwardsLink({ session }: { session: AttSession }) {
  const { access } = useAuth();
  const { clubId } = useClub();
  const can = canEdit(sectionLevel(access, "awards"));
  const squads = useQuery({ queryKey: ["aw_squads", clubId], enabled: can && !!clubId, queryFn: () => loadAwardSquads(clubId!) });
  if (!can) return null;
  const key = sessionKey(session.date, session.time);
  const squad = session.squad === WHOLE_CLUB ? null : squads.data?.find(q => q.name === session.squad);
  if (squad && !squad.club_awards) return null;
  const to = squad ? `/awards/squad/${squad.id}?session=${encodeURIComponent(key)}` : `/awards?session=${encodeURIComponent(key)}`;
  return (
    <div className="next-row">
      <Link className="tile" to={to}><span className="tile-icon" aria-hidden="true">🎖️</span><span className="tile-text"><strong>Assess Club Awards</strong><span className="dim">Only the swimmers at this session</span></span></Link>
    </div>
  );
}
