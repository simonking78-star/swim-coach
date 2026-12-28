import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthProvider";
import { useClub } from "../club/ClubProvider";
import { canEdit, sectionLevel } from "../lib/access";
import { DESIGNATIONS, fmtRange, loadClubCompInfo, loadCompetitions, type ClubCompInfo, type CompFile, type Competition } from "../lib/season";
import { todayLocal } from "../lib/util";
import { useMinWidth } from "../lib/device";
import { useArrowSelect } from "../lib/useArrowSelect";
import { CompDocLink, QtModal } from "../components/seasonParts";
import { CompMacroModal } from "./season/CompMacroModal";

// Upcoming licensed meets (scraped into public.competitions): search, course and
// level filters; each opens to venue, licence, website, files and QTs.
// Season editors can add a meet to a macro (with type, link, notes, documents);
// anyone who can read season plans sees the club's macros, notes and documents for it.
// A-123 part 6: at 1280px and wider a selected meet (?focus=<id>) shows beside the
// list, and Up / Down move through the filtered meets; narrower screens keep the accordion.

const FILE_ICON: Record<string, string> = { conditions: "📄", timetable: "🗓️", results: "🏁", qts: "⏱️" };

const ELIGIBILITY_NOTE = "The eligibility report isn't built yet — its rule needs your sign-off first.";
const ENTRY_NOTE = "The competition entry page hasn't been built yet. Parents will land on it from here once it is.";

/** A meet's name line: date range plus level, course and "In macro" pills. */
function MeetSummary({ c, inMacro }: { c: Competition; inMacro: boolean }) {
  return (
    <span className="dim small block">{fmtRange(c.date_start, c.date_end || c.date_start)}
      {c.level && <span className="tt-pill upcoming">L{c.level}</span>}{c.course && <span className="tt-pill current">{c.course}</span>}
      {inMacro && <span className="tt-pill upcoming">In macro</span>}</span>
  );
}

/** A meet's details and actions: the accordion body on narrower screens, the pane at 1280px+. */
function MeetDetail({ c, id, files, mine, inMacro, nQt, editSeason, note, status, onMacro, onQt, onNote }: {
  c: Competition; id?: string; files: CompFile[]; mine: ClubCompInfo[]; inMacro: boolean; nQt: number; editSeason: boolean;
  note: string | null; status?: ReactNode; onMacro: () => void; onQt: () => void; onNote: (text: string) => void;
}) {
  return (
    <div id={id} className="more-body">
      {status}
      {c.town_city && <p><strong>Venue:</strong> {c.town_city}{c.pool_length_m ? ` · ${c.pool_length_m}m pool` : ""}</p>}
      {c.license_number && <p><strong>Licence:</strong> {c.license_number}</p>}
      {c.website_url ? <p><a href={c.website_url} target="_blank" rel="noopener noreferrer">Meet website ↗<span className="sr-only"> (opens in a new tab)</span></a></p> : <p className="dim">No website found yet.</p>}
      {files.length > 0 && (
        <>
          <h3 className="sec-title">Files</h3>
          <ul className="cp-files">
            {files.map((f, i) => { const href = f.public_url || f.source_url; return href ? <li key={i}><a href={href} target="_blank" rel="noopener noreferrer">{FILE_ICON[f.file_kind || ""] || "📎"} {f.file_name || f.file_kind || "File"}</a></li> : null; })}
          </ul>
        </>
      )}
      {mine.map(m => (
        <div key={m.seasonCompId} className="cp-club">
          <h3 className="sec-title">{m.seasonTitle}</h3>
          {m.links.length
            ? <div className="chip-row tight">{m.links.map(l => <span key={l.macroId} className="chip">{l.macroTitle} · {DESIGNATIONS[l.designation] || l.designation}</span>)}</div>
            : <p className="dim small">In the season plan, not in a macro yet.</p>}
          {m.url && m.url !== c.website_url && <p><a href={m.url} target="_blank" rel="noopener noreferrer">Club link ↗<span className="sr-only"> (opens in a new tab)</span></a></p>}
          {m.notes && <p className="cp-notes"><strong>Notes:</strong> {m.notes}</p>}
          {m.docs.length > 0 && <ul className="cp-files">{m.docs.map(d => <li key={d.id}><CompDocLink doc={d} /></li>)}</ul>}
        </div>
      ))}
      <div className="btn-row gap-top">
        {editSeason && <button type="button" className="btn small primary" onClick={onMacro}>{inMacro ? "Macros, notes & docs" : "Add to macro"}</button>}
        <button type="button" className="btn small" disabled={!nQt} onClick={onQt}>QTs{nQt ? "" : " —"}</button>
        <button type="button" className="btn small" onClick={() => onNote(ELIGIBILITY_NOTE)}>Eligibility</button>
        <button type="button" className="btn small" onClick={() => onNote(ENTRY_NOTE)}>Entry</button>
      </div>
      {note && <p className="hint" role="status">{note}</p>}
    </div>
  );
}

export function Competitions() {
  const { access } = useAuth();
  const level = sectionLevel(access, "timetables");
  const seasonLevel = sectionLevel(access, "season");
  const { club } = useClub();
  const [params, setParams] = useSearchParams();
  const focus = params.get("focus");
  const wide = useMinWidth(1280);
  const today = todayLocal().date;
  const q = useQuery({ queryKey: ["competitions", today], staleTime: 10 * 60 * 1000, queryFn: () => loadCompetitions(today) });
  const [search, setSearch] = useState(params.get("q") || "");
  const [course, setCourse] = useState("");
  const [lvl, setLvl] = useState("");
  const [open, setOpen] = useState<Set<string>>(() => new Set(focus ? [focus] : []));
  const [qt, setQt] = useState<Competition | null>(null);
  const [note, setNote] = useState<{ id: string; text: string } | null>(null);
  const [macroFor, setMacroFor] = useState<Competition | null>(null);
  const [flash, setFlash] = useState("");
  const focused = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const clubInfo = useQuery({ queryKey: ["club_comp_info", club], enabled: !!club && seasonLevel !== "N", staleTime: 60 * 1000, retry: false,
    queryFn: () => loadClubCompInfo(club!) });

  // Split only when the focused meet is in the upcoming list; an unknown one keeps the list whole.
  const selected = focus ? q.data?.items.find(c => c.id === focus) ?? null : null;
  const split = wide && !!selected;

  // Select (or with null, close) a meet: replaces ?focus and keeps any other params (q).
  const select = (id: string | null) => setParams(p => {
    const n = new URLSearchParams(p);
    if (id) n.set("focus", id); else n.delete("focus");
    return n;
  }, { replace: true });

  useEffect(() => {
    if (!focus || !q.data) return;
    if (split) {
      // Beside the pane: keep the row in view inside the list, on every change of meet.
      focused.current = true;
      document.getElementById("cp-" + focus)?.scrollIntoView({ block: "nearest" });
      paneRef.current?.scrollTo({ top: 0 });
      return;
    }
    if (focused.current) return;
    focused.current = true;
    const el = document.getElementById("cp-" + focus);
    if (el) { el.scrollIntoView({ behavior: "smooth", block: "start" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1600); }
    else setNote({ id: "", text: "That competition is no longer in the upcoming list." });
  }, [focus, q.data, split]);

  // A new selection starts clean: the last meet's note and save message don't follow it.
  const prevFocus = useRef(focus);
  useEffect(() => {
    if (prevFocus.current === focus) return;
    prevFocus.current = focus;
    setNote(null); setFlash("");
  }, [focus]);

  // Narrowing the window with a meet selected: open it in the accordion.
  const wasSplit = useRef(split);
  useEffect(() => {
    if (wasSplit.current && !split && focus) setOpen(o => new Set(o).add(focus));
    wasSplit.current = split;
  }, [split]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = search.trim().toLowerCase();
  const rows = (q.data?.items ?? []).filter(c => (!course || c.course === course) && (!lvl || String(c.level) === lvl) &&
    (!t || (c.name || "").toLowerCase().includes(t) || (c.town_city || "").toLowerCase().includes(t)));

  useArrowSelect({ ids: rows.map(c => c.id), selectedId: focus ?? undefined, onSelect: id => select(id), enabled: split, searchId: "cp-search", paneSelector: ".pane-detail" });

  if (level === "N") return <><div className="page-head"><h1>Competitions</h1></div><p className="notice warn">Your role doesn't have access to competitions.</p></>;

  const toggle = (id: string) => setOpen(o => {
    const n = new Set(o);
    if (n.has(id)) n.delete(id);
    else { if (window.matchMedia("(max-width: 767px)").matches) n.clear(); n.add(id); }
    return n;
  });
  const editSeason = canEdit(seasonLevel);
  const detailProps = (c: Competition) => {
    const mine = clubInfo.data?.[c.id] ?? [];
    return {
      c, files: q.data!.files[c.id] || [], mine, inMacro: mine.some(m => m.links.length),
      nQt: c.gala_id ? q.data!.qtCount[c.gala_id] || 0 : 0, editSeason,
      note: note?.id === c.id ? note.text : null,
      onMacro: () => { setFlash(""); setMacroFor(c); }, onQt: () => setQt(c), onNote: (text: string) => setNote({ id: c.id, text })
    };
  };
  const flashMsg = flash ? <p className="msg" role="status">{flash}</p> : null;

  return (
    <>
      <div className="page-head">
        <h1><span aria-hidden="true">🏆</span> Competitions</h1>
        <p className="dim">Upcoming licensed meets</p>
      </div>
      <div className={"pane-layout" + (split ? " split" : "")}>
      <div className="pane-list" ref={listRef}>
      <section className="card filter-bar" aria-label="Filters">
        <div className="filter-fields">
        <div className="ff-search">
          <label htmlFor="cp-search">Search</label>
          <input id="cp-search" data-shortcut="search" type="search" placeholder="Search meets by name or town" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="field-pair">
          <div><label htmlFor="cp-course">Course</label>
            <select id="cp-course" value={course} onChange={e => setCourse(e.target.value)}><option value="">All courses</option><option value="SC">Short course</option><option value="LC">Long course</option></select></div>
          <div><label htmlFor="cp-level">Level</label>
            <select id="cp-level" value={lvl} onChange={e => setLvl(e.target.value)}><option value="">All levels</option>{["1", "2", "3", "4"].map(l => <option key={l} value={l}>Level {l}</option>)}</select></div>
        </div>
        </div>
        {q.data && <p className="hint" aria-live="polite">{rows.length} upcoming meet{rows.length === 1 ? "" : "s"}</p>}
      </section>
      {note && !note.id && <p className="msg error">{note.text}</p>}
      {!split && flashMsg}
      {clubInfo.error && editSeason && <p className="msg error">Couldn't load your club's macro links for these meets. <button type="button" className="link-btn" onClick={() => clubInfo.refetch()}>Try again</button></p>}
      {q.isLoading && <p className="dim">Loading competitions…</p>}
      {q.error && <p className="msg error">Couldn't load competitions. <button type="button" className="link-btn" onClick={() => q.refetch()}>Try again</button></p>}
      {q.data && !rows.length && <p className="dim card">No upcoming meets match. Try another search, course or level.</p>}
      <ul className="cp-list">
        {rows.map(c => {
          const d = detailProps(c);
          if (split) {
            const sel = c.id === focus;
            return (
              <li key={c.id} id={"cp-" + c.id} className={"card cp-item compact" + (sel ? " selected" : "")}>
                <button type="button" className="more-btn head" aria-current={sel ? "true" : undefined} onClick={() => select(c.id)}>
                  <span><strong>{c.name}</strong><MeetSummary c={c} inMacro={d.inMacro} /></span>
                </button>
              </li>
            );
          }
          const isOpen = !wide && open.has(c.id);
          return (
            <li key={c.id} id={"cp-" + c.id} className="card cp-item">
              <button type="button" className="more-btn head" aria-expanded={wide ? undefined : isOpen} aria-controls={wide ? undefined : "cpb-" + c.id}
                onClick={() => wide ? select(c.id) : toggle(c.id)}>
                <span><strong>{c.name}</strong><MeetSummary c={c} inMacro={d.inMacro} /></span>
                <span aria-hidden="true">{isOpen ? "▴" : "▾"}</span>
              </button>
              {isOpen && <MeetDetail id={"cpb-" + c.id} {...d} />}
            </li>
          );
        })}
      </ul>
      </div>
      {split && selected && (
        <section className="pane-detail cp-pane" aria-label="Meet details" ref={paneRef}>
          <div className="pane-close"><button type="button" className="btn small" aria-label="Close meet" onClick={() => select(null)}>Close ✕</button></div>
          <div className="card">
            <h2 className="cp-pane-title">{selected.name}</h2>
            <MeetSummary c={selected} inMacro={detailProps(selected).inMacro} />
            <MeetDetail key={selected.id} {...detailProps(selected)} status={flashMsg} />
          </div>
        </section>
      )}
      </div>
      <CompMacroModal comp={macroFor} club={club} info={macroFor ? clubInfo.data?.[macroFor.id] ?? [] : []} onClose={() => setMacroFor(null)}
        onSaved={t => { setMacroFor(null); setFlash(t); }} />
      <QtModal galaId={qt?.gala_id ?? null} name={qt?.name ?? ""} onClose={() => setQt(null)} />
    </>
  );
}
