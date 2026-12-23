import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../../auth/AuthProvider";
import { useClub } from "../../club/ClubProvider";
import { ClubPicker } from "../../club/ClubPicker";
import { canEdit, LEVEL_NOTE, sectionLevel } from "../../lib/access";
import { fmtDayLong, isoMonday, loadPlan, loadPlans, loadSeasonCtx, loadSquadsWithIds, microFor, type Plan } from "../../lib/plans";
import { sharePlanPdf } from "../../lib/planPdf";
import { sb } from "../../lib/supabase";
import { clubIdOf } from "../../lib/clubs";
import { todayLocal } from "../../lib/util";
import { FocusTags, MicroLine } from "../../components/planParts";
import { useMinWidth } from "../../lib/device";
import { useArrowSelect } from "../../lib/useArrowSelect";
import { PlanView } from "./PlanView";

// Shared queries for the Session plans screens.
export const usePlans = (club: string | null, enabled = true) => useQuery({ queryKey: ["plans", club], enabled: !!club && enabled, queryFn: () => loadPlans(club!) });
export const usePlanSquads = (club: string | null) => useQuery({ queryKey: ["plan_squads", club], enabled: !!club, staleTime: 10 * 60 * 1000, queryFn: () => loadSquadsWithIds(club!) });
/** Squads this person may write plans for at the club (public.my_plan_squads). Coaches: their own squads. */
export const useWritablePlanSquads = (club: string | null) => useQuery({
  queryKey: ["plan_squads_writable", club], enabled: !!club, staleTime: 5 * 60 * 1000,
  queryFn: async () => {
    const { data, error } = await sb.rpc("my_plan_squads", { p_club: clubIdOf(club!) });
    if (error) throw error;
    return new Set((data ?? []) as string[]);
  }
});
/** Squad options for a plan's squad picker: writable squads, plus the plan's current squad so it still shows. */
export function writableOptions(all: { id: string; name: string }[] | undefined, writable: Set<string> | undefined, current: string) {
  return (all ?? []).filter(s => !writable || writable.has(s.id) || s.id === current);
}
export const useSeasonCtx = (club: string | null) => useQuery({ queryKey: ["season_ctx", club], enabled: !!club, staleTime: 60 * 1000, queryFn: () => loadSeasonCtx(club!) });

export async function planPdf(plan: Plan, squadName: string | undefined) {
  const full = (await loadPlan(plan.id)) ?? plan; // the list doesn't carry notes
  await sharePlanPdf(full, squadName);
}

export function NoPlanAccess() {
  return <><div className="page-head"><h1>Session plans</h1></div><p className="notice warn">Your role doesn't have access to session plans.</p></>;
}

// The plan list, and (A-123 part 2) the plan itself at /sessions/:id: full page on
// phones, or beside the list on screens 1280px and wider, where Up / Down move through
// the plans. A plan opened from Timetables, Season or Archive keeps the full page and
// its own back link.
export function PlanList() {
  const { access } = useAuth();
  const level = sectionLevel(access, "plans");
  const { club } = useClub();
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const wide = useMinWidth(1280);
  const fromElsewhere = !!(location.state as { from?: string } | null)?.from;
  const [squad, setSquad] = useState("");
  const [when, setWhen] = useState<"upcoming" | "all">("upcoming");
  const [q, setQ] = useState("");
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);

  // On a narrow deep link the plan is its own page, so the list isn't fetched.
  const plans = usePlans(club, wide || !id);
  const squads = usePlanSquads(club);
  const season = useSeasonCtx(club);
  const squadName = useMemo(() => {
    const m = new Map((squads.data ?? []).map(s => [s.id, s.name]));
    return (id: string | null) => (id && m.get(id)) || "";
  }, [squads.data]);

  const weekStart = isoMonday(todayLocal().date);
  const t = q.trim().toLowerCase();
  const shown = (plans.data ?? []).filter(p =>
    (!squad || p.squad_id === squad) &&
    !(when === "upcoming" && p.intended_date && p.intended_date < weekStart) &&
    (!t || [p.title, p.squad_scope, squadName(p.squad_id), p.pool_size].some(x => (x || "").toLowerCase().includes(t)))
  ).sort((a, b) =>
    (a.intended_date || "9999").localeCompare(b.intended_date || "9999") ||
    squadName(a.squad_id).localeCompare(squadName(b.squad_id)) || (a.title || "").localeCompare(b.title || ""));

  const groups: { key: string; label: string; plans: Plan[] }[] = [];
  for (const p of shown) {
    const key = p.intended_date || "none";
    if (groups[groups.length - 1]?.key !== key) groups.push({ key, label: p.intended_date ? fmtDayLong(p.intended_date) : "No date set", plans: [] });
    groups[groups.length - 1].plans.push(p);
  }
  const filtered = !!squad || when === "upcoming" || !!t;

  // Split only when the open plan is one of this club's plans (optimistic while loading).
  const inClub = !id || !plans.data || plans.data.some(p => p.id === id);
  const split = wide && !!id && !fromElsewhere && !plans.error && inClub;
  const open = (pid: string, replace = false) => navigate(`/sessions/${pid}${location.search}`, { replace });

  useArrowSelect({ ids: shown.map(p => p.id), selectedId: id, onSelect: pid => open(pid, true), enabled: split, searchId: "pl-search", paneSelector: ".pane-detail" });

  // A deep link to an older plan: show all dates so its row is in the list.
  useEffect(() => {
    if (split && id && when === "upcoming" && plans.data?.some(p => p.id === id) && !shown.some(p => p.id === id)) setWhen("all");
  }, [split, id, plans.data]); // eslint-disable-line react-hooks/exhaustive-deps

  // A club change clears the filters' squad and closes an open plan (it belongs to the old club).
  const prevClub = useRef(club);
  useEffect(() => {
    if (prevClub.current === club) return;
    // The first club arriving on load is not a change: keep a deep-linked plan open.
    if (prevClub.current == null) { prevClub.current = club; return; }
    prevClub.current = club;
    setSquad("");
    if (id) navigate("/sessions");
  }, [club]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the open plan's row in view (deep links, arrow keys).
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!split || !id) return;
    listRef.current?.querySelector<HTMLElement>(`article[data-id="${id}"]`)?.scrollIntoView({ block: "nearest" });
  }, [split, id, plans.data, when]);

  if (level === "N") return <NoPlanAccess />;
  if (id && !split) return <PlanView key={id} />;

  const pdf = async (p: Plan) => {
    setPdfBusy(p.id);
    try { await planPdf(p, squadName(p.squad_id) || undefined); } catch (e) { console.error(e); }
    finally { setPdfBusy(null); }
  };

  return (
    <>
      <div className="page-head row">
        <div>
          <h1><span aria-hidden="true">📋</span> Session plans</h1>
          {!split && <p className="dim">Plans by squad and date, with that week's micro-cycle</p>}
        </div>
        <div className="btn-row">
          <Link className="btn" to="/sessions/archive">🗂️ Archive</Link>
          {canEdit(level) && <Link className="btn primary" to="/sessions/new" data-shortcut="new">+ New plan</Link>}
        </div>
      </div>
      {LEVEL_NOTE[level] && <p className="notice">{LEVEL_NOTE[level]}</p>}

      <div className={"pane-layout" + (split ? " split" : "")}>
      <div className="pane-list" ref={listRef}>
      <section className="card filter-bar" aria-labelledby="pl-filters">
        <h2 id="pl-filters" className="card-title filter-title">Filters</h2>
        <ClubPicker />
        <div className="filter-fields">
        <div className="field-pair">
          <div>
            <label htmlFor="pl-squad">Squad</label>
            <select id="pl-squad" value={squad} onChange={e => setSquad(e.target.value)}>
              <option value="">All squads</option>
              {(squads.data ?? []).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="pl-when">Dates</label>
            <select id="pl-when" value={when} onChange={e => setWhen(e.target.value as "upcoming" | "all")}>
              <option value="upcoming">This week onwards</option>
              <option value="all">All dates</option>
            </select>
          </div>
        </div>
        <div className="ff-search">
          <label htmlFor="pl-search">Search</label>
          <input id="pl-search" data-shortcut="search" type="search" placeholder="Search plans by title or tag…" autoComplete="off" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        </div>
      </section>

      <section className="card" aria-labelledby="pl-head">
        <h2 id="pl-head" className="card-title">Plans {plans.data && <span className="dim">({shown.length})</span>}</h2>
        {plans.isLoading && <p className="dim">Loading plans…</p>}
        {plans.error && <p className="msg error">Couldn't load plans. <button type="button" className="link-btn" onClick={() => plans.refetch()}>Try again</button></p>}
        {plans.data && !shown.length && (
          <p className="dim">{filtered ? "No plans match. Try “All dates” or another squad" : "No plans yet"}{canEdit(level) ? ", or tap “+ New plan”." : "."}</p>
        )}
        {groups.map(g => (
          <div key={g.key} className="plan-group">
            <h3 className="plan-group-head">{g.label}</h3>
            {g.plans.map(p => {
              const ctx = microFor(season.data, p.squad_id, p.intended_date, p.micro_session_id);
              const sq = squadName(p.squad_id);
              const sel = split && p.id === id;
              if (split) return (
                <article key={p.id} data-id={p.id} className={"plan-item compact" + (sel ? " selected" : "")} onClick={() => open(p.id)}>
                  <Link className="plan-item-title" to={`/sessions/${p.id}${location.search}`} aria-current={sel ? "true" : undefined} onClick={e => e.stopPropagation()}>{p.title}</Link>
                  <div className="plan-tags">
                    {sq ? <span className="plan-tag">{sq}</span> : <span className="plan-tag none">No squad linked</span>}
                    {!!p.total_distance_m && <span className="plan-tag dist">{p.total_distance_m.toLocaleString("en-GB")}m</span>}
                  </div>
                </article>
              );
              return (
                <article key={p.id} data-id={p.id} className="plan-item">
                  <div className="plan-item-top">
                    <Link className="plan-item-title" to={`/sessions/${p.id}${location.search}`}>{p.title}</Link>
                    <button type="button" className="btn small" onClick={() => pdf(p)} disabled={pdfBusy === p.id} aria-label={`PDF of ${p.title}`}>
                      {pdfBusy === p.id ? "…" : "PDF"}
                    </button>
                  </div>
                  <div className="plan-tags">
                    {sq ? <span className="plan-tag">{sq}</span> : <span className="plan-tag none">No squad linked</span>}
                    {p.squad_scope && <span className="plan-tag">{p.squad_scope}</span>}
                    {p.pool_size && <span className="plan-tag">{p.pool_size}</span>}
                    {!!p.total_distance_m && <span className="plan-tag dist">{p.total_distance_m.toLocaleString("en-GB")}m</span>}
                    <FocusTags skills={p.stroke_skills} zone={p.training_zone} />
                    {p.coach && <span className="plan-tag author">✍️ {p.coach}</span>}
                  </div>
                  {ctx && <MicroLine ctx={ctx} label="Stroke" />}
                </article>
              );
            })}
          </div>
        ))}
      </section>
      </div>
      {split && id && (
        <section className="pane-detail plan-pane" aria-label="Session plan">
          <PlanView key={id} inPane />
        </section>
      )}
      </div>
    </>
  );
}
