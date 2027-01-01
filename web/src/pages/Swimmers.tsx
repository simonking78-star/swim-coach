import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthProvider";
import { useClub } from "../club/ClubProvider";
import { ClubPicker } from "../club/ClubPicker";
import { LEVEL_NOTE, sectionLevel } from "../lib/access";
import { loadSquadNames } from "../lib/attendance";
import { loadLastFeedback, loadRecentSessions, loadRoster, type RosterSwimmer } from "../lib/swimmers";
import { fmtDate } from "../lib/util";
import { fmtSessions } from "../lib/attendance";
import { useMinWidth } from "../lib/device";
import { useArrowSelect } from "../lib/useArrowSelect";
import { SortTh, useSort, type SortState, type SortVal } from "../lib/useSort";
import { SwimmerProfile } from "./SwimmerProfile";

// Roster: search, squad, age and gender filters, live count, a table whose columns the
// coach chooses (remembered on this device, same key as the current app), click-to-sort
// headers, and saved views (filters + columns + sort, kept on this device only; A-105).
// Tapping a swimmer opens their profile: full page on phones, and beside the list
// on screens 1280px and wider (A-123), where Up / Down move through the list.

type Extra = { att?: Record<string, { sessions: number; hours: number }>; fb?: Record<string, string> };
interface Col { key: string; label: string; fixed?: boolean; lazy?: "att" | "fb"; nowrap?: boolean; get: (s: RosterSwimmer, x: Extra) => string | number; }

const COLS: Col[] = [
  { key: "name", label: "Name", fixed: true, get: s => s.full_name },
  { key: "squad", label: "Squad", get: s => s.squad || "—" },
  { key: "age", label: "Age", get: s => s.age ?? "—" },
  { key: "yob", label: "Year of birth", get: s => s.date_of_birth?.slice(0, 4) || "—" },
  { key: "gender", label: "Gender", get: s => s.gender || "—" },
  { key: "seid", label: "Swim England ID", get: s => s.swim_england_id || "—" },
  { key: "joined", label: "Joined club", nowrap: true, get: s => (s.joined_club_on ? fmtDate(s.joined_club_on) : "—") },
  { key: "att30", label: "Sessions (30 days)", lazy: "att", get: (s, x) => (x.att ? fmtSessions(x.att[s.id]?.sessions ?? 0) : "…") },
  { key: "hrs30", label: "Hours (30 days)", lazy: "att", get: (s, x) => (x.att ? fmtSessions(x.att[s.id]?.hours ?? 0) : "…") },
  { key: "lastfb", label: "Last feedback", lazy: "fb", nowrap: true, get: (s, x) => (x.fb ? (x.fb[s.id] ? fmtDate(x.fb[s.id]) : "—") : "…") },
  { key: "parent", label: "Parent", get: s => s.parent_name || "—" },
  { key: "phone", label: "Parent phone", nowrap: true, get: s => s.parent_phone || "—" },
  { key: "email", label: "Parent email", get: s => s.parent_email || "—" }
];
const COLS_KEY = "rosterCols";
const DEFAULT_COLS = ["name", "squad", "age"];
const VIEWS_KEY = "rosterViews";

/** A saved roster view: filters, columns and sort. Stored on this device only. */
interface View { name: string; squad: string; age: string; gender: string; cols: string[]; sort: SortState | null; }

function readViews(): View[] {
  try {
    const v = JSON.parse(localStorage.getItem(VIEWS_KEY) || "null");
    if (Array.isArray(v)) return v.filter((x): x is View => !!x && typeof x.name === "string" && Array.isArray(x.cols));
  } catch { /* unavailable */ }
  return [];
}
function writeViews(v: View[]) {
  try { localStorage.setItem(VIEWS_KEY, JSON.stringify(v)); } catch { /* unavailable */ }
}
const sameSort = (a: SortState | null, b: SortState | null) => (a?.key ?? "") === (b?.key ?? "") && (a?.dir ?? 0) === (b?.dir ?? 0);

function readCols(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(COLS_KEY) || "null");
    if (Array.isArray(v) && v.length) return ["name", ...v.filter((k: string) => k !== "name" && COLS.some(c => c.key === k))];
  } catch { /* unavailable */ }
  return DEFAULT_COLS;
}

export function Swimmers() {
  const { access } = useAuth();
  const level = sectionLevel(access, "roster");
  const { club } = useClub();
  const navigate = useNavigate();
  const { id } = useParams();
  const { search } = useLocation();
  const wide = useMinWidth(1280);
  // Parents have one or two swimmers, so they keep the full-page profile.
  const split = wide && !!id && level !== "CR";
  const [q, setQ] = useState("");
  const [squad, setSquad] = useState("");
  const [age, setAge] = useState("");
  const [gender, setGender] = useState("");
  const [cols, setColsState] = useState<string[]>(readCols);
  const [chooser, setChooser] = useState(false);
  const [views, setViews] = useState<View[]>(readViews);
  const [viewName, setViewName] = useState("");
  const [saving, setSaving] = useState(false);
  const [newName, setNewName] = useState("");

  const roster = useQuery({ queryKey: ["roster", club], enabled: !!club && (split || !id), queryFn: () => loadRoster(club!) });
  const squads = useQuery({ queryKey: ["fb_squads", club], enabled: !!club, queryFn: () => loadSquadNames(club!) });
  const needAtt = cols.includes("att30") || cols.includes("hrs30"), needFb = cols.includes("lastfb");
  const att = useQuery({ queryKey: ["roster_att30_v2"], enabled: needAtt, staleTime: 5 * 60 * 1000, queryFn: loadRecentSessions });
  const fb = useQuery({ queryKey: ["roster_lastfb"], enabled: needFb, staleTime: 5 * 60 * 1000, queryFn: loadLastFeedback });
  const extra: Extra = { att: att.data, fb: fb.data };

  // A club change clears the filters, and closes an open profile (it belongs to the old club).
  const prevClub = useRef(club);
  useEffect(() => {
    if (prevClub.current === club) return;
    // The first club to arrive on a fresh load isn't a change (keeps deep links open).
    if (prevClub.current == null) { prevClub.current = club; return; }
    prevClub.current = club;
    setSquad(""); setAge(""); setGender(""); setViewName("");
    if (id) navigate("/swimmers");
  }, [club]); // eslint-disable-line react-hooks/exhaustive-deps

  const setCols = (next: string[]) => {
    const ordered = COLS.map(c => c.key).filter(k => next.includes(k)); // keep catalogue order
    setColsState(ordered);
    try { localStorage.setItem(COLS_KEY, JSON.stringify(ordered)); } catch { /* unavailable */ }
  };

  const all = roster.data ?? [];
  const ages = useMemo(() => [...new Set(all.map(s => s.age).filter((a): a is number => a != null))].sort((a, b) => a - b), [all]);
  const genders = useMemo(() => [...new Set(all.map(s => s.gender).filter((g): g is string => !!g))].sort(), [all]);
  const squadList = squads.data ?? [];
  const t = q.trim().toLowerCase();
  const filtered = all.filter(s => (!squad || s.squad === squad) && (!age || String(s.age) === age) && (!gender || s.gender === gender) && (!t || s.full_name.toLowerCase().includes(t)));
  const shownCols = split ? COLS.filter(c => DEFAULT_COLS.includes(c.key)) : COLS.filter(c => cols.includes(c.key));

  // Sort values: numbers for ages and counts, ISO dates for dates, the club's squad order for squads.
  const num = (v: number | undefined) => (v == null ? null : v);
  const getters: Record<string, (s: RosterSwimmer) => SortVal> = {
    name: s => s.full_name,
    squad: s => { const i = s.squad ? squadList.indexOf(s.squad) : -1; return i >= 0 ? i : s.squad || null; },
    age: s => s.age,
    yob: s => (s.date_of_birth ? Number(s.date_of_birth.slice(0, 4)) : null),
    gender: s => s.gender,
    seid: s => s.swim_england_id,
    joined: s => s.joined_club_on,
    att30: s => num(extra.att ? extra.att[s.id]?.sessions ?? 0 : undefined),
    hrs30: s => num(extra.att ? extra.att[s.id]?.hours ?? 0 : undefined),
    lastfb: s => extra.fb?.[s.id] ?? null,
    parent: s => s.parent_name,
    phone: s => s.parent_phone,
    email: s => s.parent_email
  };
  const { sorted: shown, sort, click: sortBy, setSort } = useSort(filtered, getters);

  // Saved views. Parents (CR) have one or two swimmers, so they don't get views.
  const canViews = level !== "CR";
  const current = views.find(v => v.name === viewName);
  // What a view looks like once applied here: a squad, age or gender this club doesn't have is ignored,
  // so it never becomes an invisible filter.
  const effective = (v: View | undefined) => v ? {
    squad: v.squad && squadList.includes(v.squad) ? v.squad : "",
    age: v.age && ages.some(a => String(a) === v.age) ? v.age : "",
    gender: v.gender && genders.includes(v.gender) ? v.gender : "",
    cols: ["name", ...v.cols.filter(k => k !== "name" && COLS.some(c => c.key === k))],
    sort: v.sort && getters[v.sort.key] ? v.sort : null
  } : { squad: "", age: "", gender: "", cols, sort: null }; // Default keeps the columns remembered on this device
  const base = effective(current);
  const changed = base.squad !== squad || base.age !== age || base.gender !== gender
    || base.cols.join() !== cols.join() || !sameSort(base.sort, sort);
  const applyView = (name: string) => {
    setViewName(name); setSaving(false);
    const e = effective(views.find(x => x.name === name));
    setSquad(e.squad); setAge(e.age); setGender(e.gender); setCols(e.cols); setSort(e.sort);
  };
  const saveView = () => {
    const name = newName.trim().slice(0, 40);
    if (!name) return;
    const v: View = { name, squad, age, gender, cols, sort };
    const next = [...views.filter(x => x.name !== name), v].sort((a, b) => a.name.localeCompare(b.name));
    setViews(next); writeViews(next); setViewName(name); setSaving(false); setNewName("");
  };
  const deleteView = () => {
    if (!current) return;
    const next = views.filter(x => x.name !== current.name);
    setViews(next); writeViews(next); setViewName("");
  };
  const open = (sid: string, replace = false) => navigate(`/swimmers/${sid}${search}`, { replace });

  useArrowSelect({ ids: shown.map(s => s.id), selectedId: id, onSelect: sid => open(sid, true), enabled: split, searchId: "ro-search", paneSelector: ".pane-detail" });

  // Keep the open swimmer's row in view (deep links, arrow keys).
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!split || !id) return;
    listRef.current?.querySelector<HTMLElement>(`tr[data-id="${id}"]`)?.scrollIntoView({ block: "nearest" });
  }, [split, id, roster.data]);

  if (level === "N") {
    return <><div className="page-head"><h1>Swimmers</h1></div><p className="notice warn">Your role doesn't have access to the swimmer roster.</p></>;
  }

  // Phones, narrower screens and parents: the profile is its own page.
  if (id && !split) return <SwimmerProfile key={id} />;

  return (
    <>
      <div className="page-head">
        <h1><span aria-hidden="true">🏊</span> Swimmers</h1>
        {!split && <p className="dim">Tap a swimmer for attendance, PBs, stopwatch times and feedback</p>}
      </div>
      {LEVEL_NOTE[level] && <p className="notice">{LEVEL_NOTE[level]}</p>}

      <div className={"pane-layout" + (split ? " split" : "")}>
      <div className="pane-list" ref={listRef}>
      <section className="card filter-bar" aria-labelledby="ro-filters">
        <h2 id="ro-filters" className="card-title filter-title">Filters</h2>
        <ClubPicker />
        <div className="filter-fields">
        <div className="ff-search">
          <label htmlFor="ro-search">Search by name</label>
          <input id="ro-search" data-shortcut="search" type="search" placeholder="Type a name…" autoComplete="off" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <div className="field-pair">
          <div>
            <label htmlFor="ro-squad">Squad</label>
            <select id="ro-squad" value={squad} onChange={e => setSquad(e.target.value)}>
              <option value="">All squads</option>
              {(squads.data ?? []).map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="ro-age">Age</label>
            <select id="ro-age" value={age} onChange={e => setAge(e.target.value)}>
              <option value="">All ages</option>
              {ages.map(a => <option key={a} value={String(a)}>{a}</option>)}
            </select>
          </div>
        </div>
        <div className="field-pair">
          <div>
            <label htmlFor="ro-gender">Gender</label>
            <select id="ro-gender" value={gender} onChange={e => setGender(e.target.value)}>
              <option value="">All</option>
              {genders.map(g => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          {canViews && <div>
            <label htmlFor="ro-view">View</label>
            <select id="ro-view" value={viewName} onChange={e => applyView(e.target.value)}>
              <option value="">Default{!viewName && changed ? " (changed)" : ""}</option>
              {views.map(v => <option key={v.name} value={v.name}>{v.name}{v.name === viewName && changed ? " (changed)" : ""}</option>)}
            </select>
          </div>}
        </div>
        </div>
        {canViews && <div className="view-actions">
          {saving ? (
            <form className="view-save" onSubmit={e => { e.preventDefault(); saveView(); }}>
              <label htmlFor="ro-view-name" className="sr-only">Name for this view</label>
              <input id="ro-view-name" type="text" maxLength={40} placeholder="Name this view" autoFocus value={newName} onChange={e => setNewName(e.target.value)} />
              <button type="submit" className="btn small primary" disabled={!newName.trim()}>Save</button>
              <button type="button" className="btn small" onClick={() => { setSaving(false); setNewName(""); }}>Cancel</button>
            </form>
          ) : (
            <>
              <button type="button" className="btn small" onClick={() => { setSaving(true); setNewName(current?.name ?? ""); }}>{current && changed ? "Update view" : "Save view"}</button>
              {changed && <button type="button" className="btn small" onClick={() => applyView(viewName)}>Reset</button>}
              {current && <button type="button" className="btn small" onClick={deleteView}>Delete view</button>}
              <span className="dim small">Views are kept on this device.</span>
            </>
          )}
        </div>}
      </section>

      <section className="card">
        <div className="card-head top">
          <h2 className="card-title">Swimmers {roster.data && <span className="dim">({shown.length})</span>}</h2>
          {!split && <button type="button" className="btn small" aria-expanded={chooser} aria-controls="ro-cols" onClick={() => setChooser(o => !o)}>Columns {chooser ? "▴" : "▾"}</button>}
        </div>
        {chooser && !split && (
          <div id="ro-cols" className="chip-row" role="group" aria-label="Columns to show">
            {COLS.map(c => {
              const on = cols.includes(c.key);
              return (
                <label key={c.key} className={"col-chip" + (on ? " on" : "") + (c.fixed ? " fixed" : "")}>
                  <input type="checkbox" checked={on} disabled={c.fixed} onChange={e => { setCols(e.target.checked ? [...cols, c.key] : cols.filter(k => k !== c.key)); if (!e.target.checked && sort?.key === c.key) setSort(null); }} />
                  {c.label}
                </label>
              );
            })}
          </div>
        )}
        {roster.isLoading && <p className="dim">Loading…</p>}
        {roster.error && <p className="msg error">Couldn't load swimmers.</p>}
        {roster.data && (
          <div className="table-wrap">
            <table className="data roster">
              <caption className="sr-only">Swimmers, filtered</caption>
              <thead><tr>{shownCols.map(c => <SortTh key={c.key} k={c.key} sort={sort} onSort={sortBy}>{c.label}</SortTh>)}</tr></thead>
              <tbody>
                {shown.length === 0 && <tr><td colSpan={shownCols.length} className="dim">No swimmers match{t ? ` “${q.trim()}”` : " these filters"}.</td></tr>}
                {shown.map(s => (
                  <tr key={s.id} data-id={s.id} className={"click-row" + (split && s.id === id ? " selected" : "")} aria-current={split && s.id === id ? "true" : undefined} onClick={() => open(s.id)}>
                    {shownCols.map(c => c.key === "name"
                      ? <th key={c.key} scope="row"><Link to={`/swimmers/${s.id}${search}`} onClick={e => e.stopPropagation()}>{s.full_name}</Link></th>
                      : <td key={c.key} className={c.nowrap ? "nowrap" : undefined}>{String(c.get(s, extra))}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      </div>
      {split && id && (
        <section className="pane-detail" aria-label="Swimmer profile">
          <SwimmerProfile key={id} inPane />
        </section>
      )}
      </div>
    </>
  );
}
