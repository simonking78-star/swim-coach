import type { SupabaseClient } from "@supabase/supabase-js";
import { sb } from "./supabase";
import { PB_EVENTS } from "./results";

// Swimmer profile → Results tab (spec claude/specs/swimmer-profile-results.md, A-188–A-193).
// One server read: public.swimmer_results_summary(swimmer, today). The server leaves out the
// coach-only register check for parents, never returns other swimmers' names, a full date of birth
// or any age-based test wording. Squad times are County CT × (1 + squad %), worked out on the server.

const db = sb as unknown as SupabaseClient;

export interface ResultsAttendance {
  from: string; to: string;
  attended: number; recorded: number; pct: number | null;
  squad_pct: number | null; squad_pos: number | null; squad_ties: number; squad_n: number | null;
  /** Coaches only (absent for parents). */
  register?: { has_timetable: boolean; expected: number; registers: number; missing: number;
               short_weeks: { week: string; expected: number; recorded: number }[] };
}
export interface ResultsTest {
  code: string; name: string; kind: string; date: string;
  level_no: number | null; max_level: number | null; level_reps: number | null;
  value: number | null; points: number | null; set_completed: boolean | null;
  parts: { name: string; done: number | null; reps: number | null }[] | null;
  variant_times: Record<string, number> | null;
  squad: string | null; squad_pos: number; squad_n: number; squad_ties: number;
  club_pos: number; club_n: number; club_ties: number;
  bands: { squad: string; from: number; to: number; sort_order: number | null }[] | null;
}
export interface SquadTimeRow {
  event: string; course: "SC" | "LC"; time_s: number; time: string; date: string;
  ct_s: number | null; squads: Record<string, number> | null;
}
export interface SquadTimes {
  available: boolean; reason?: string;
  year?: number; age?: number; age_group?: string; gender?: string; own_level?: string | null;
  levels?: { level: string; pct: number }[];
  rows?: SquadTimeRow[];
  events?: string[];
}
export interface ResultsSummary {
  as_of: string; is_coach: boolean;
  swimmer: { id: string; full_name: string; first_name: string; year_of_birth: number | null; gender: string | null; squad_id: string | null; squad: string | null };
  pathway: { id: string; name: string }[];
  attendance: ResultsAttendance;
  ranking: { points: number | null; event: string | null; pos: number | null; ties: number; n: number | null };
  pbs: { event: string; course: string; time: string; time_s: number; meet: string | null; date: string; points: number | null }[];
  tests: ResultsTest[];
  untested: { code: string; name: string }[];
  squad_times: SquadTimes | null;
  logs: { published: number; latest: string | null };
}

export async function loadResultsSummary(swimmerId: string): Promise<ResultsSummary> {
  const { data, error } = await db.rpc("swimmer_results_summary", { p_swimmer: swimmerId });
  if (error) throw new Error(error.message);
  return data as ResultsSummary;
}

// ---- wording -----------------------------------------------------------------------------------

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
/** "=2nd of 8" (ties share a position). */
export const posText = (pos: number | null | undefined, n: number | null | undefined, ties = 1) =>
  pos == null || !n ? "—" : `${ties > 1 ? "=" : ""}${ordinal(pos)} of ${n}`;

export const fmtSecs = (s: number | null | undefined): string => {
  if (s == null || !isFinite(s)) return "—";
  const m = Math.floor(s / 60), r = s - m * 60;
  return m ? `${m}:${r.toFixed(2).padStart(5, "0")}` : r.toFixed(2);
};

/** Event order: the club's PB list order (50 Free … 1500 Free), then anything else by name. */
export function eventRank(event: string): number {
  const i = PB_EVENTS.findIndex(([, full]) => full === event);
  return i < 0 ? 999 : i;
}
export const byEvent = <T extends { event: string; course?: string }>(a: T, b: T) =>
  eventRank(a.event) - eventRank(b.event) || a.event.localeCompare(b.event) || (b.course ?? "").localeCompare(a.course ?? "");

/** Level wording only, never ages: "Level 1". */
export const levelText = (t: Pick<ResultsTest, "level_no">) => (t.level_no ? `Level ${t.level_no}` : "—");

export function testResultText(t: ResultsTest): string {
  if (t.kind === "reps" && t.parts?.length) {
    const parts = t.parts.map(p => `${p.done ?? 0} of ${p.reps ?? "?"} ${p.name}`).join(", ");
    return `${parts}${t.set_completed === false ? " (not completed)" : t.set_completed ? " (completed)" : ""}`;
  }
  if (t.variant_times && Object.keys(t.variant_times).length) {
    const v = Object.entries(t.variant_times).map(([k, s]) => `${k.replace(/_/g, " ")} ${fmtSecs(Number(s))}s`).join(", ");
    return t.value != null ? `${v}; gap ${fmtSecs(t.value)}s` : v;
  }
  return t.value != null ? String(t.value) : "—";
}

export function repsDone(t: ResultsTest): { done: number; total: number } | null {
  if (!t.parts?.length || !t.level_reps) return null;
  return { done: t.parts.reduce((s, p) => s + (p.done ?? 0), 0), total: t.level_reps };
}

/** "Joseph is at the start of Bronze's range: Level 1, 6 of 9 reps" */
export function bandTitle(first: string, squad: string | null, t: ResultsTest): string {
  const r = repsDone(t);
  const lv = `${levelText(t)}${r ? `, ${r.done} of ${r.total} reps` : ""}`;
  const band = t.bands?.find(b => b.squad === squad);
  if (!band || t.level_no == null) return `${first}: ${lv}`;
  let where: string;
  if (t.level_no < band.from) where = `below ${squad}'s range`;
  else if (t.level_no > band.to) where = `above ${squad}'s range`;
  else {
    const span = band.to - band.from + 1;
    const at = (t.level_no - band.from + (r ? r.done / r.total : 0)) / span;
    where = at < 1 / 3 ? `at the start of ${squad}'s range` : at < 2 / 3 ? `in the middle of ${squad}'s range` : `near the top of ${squad}'s range`;
  }
  return `${first} is ${where}: ${lv}`;
}

// ---- squad consideration times -----------------------------------------------------------------

export const SQUAD_LEVELS = ["Bronze", "Silver", "Gold", "Platinum"] as const;

export interface SquadGap { row: SquadTimeRow; target: number | null; gap: number | null; pctSlower: number | null }
/** Gap to the swimmer's own squad time (positive = outside it). */
export function squadGap(row: SquadTimeRow, own: string | null | undefined): SquadGap {
  const target = own && row.squads ? row.squads[own] ?? null : null;
  return {
    row, target,
    gap: target == null ? null : Math.round((row.time_s - target) * 100) / 100,
    pctSlower: row.ct_s ? Math.round(((row.time_s / row.ct_s) - 1) * 1000) / 10 : null
  };
}
export function gapText(g: SquadGap, own: string | null | undefined): string {
  if (g.target == null || g.gap == null || !own) return "No squad time at this age";
  return g.gap > 0 ? `${g.gap.toFixed(2)}s off ${own} (${fmtSecs(g.target)})` : `inside ${own} by ${Math.abs(g.gap).toFixed(2)}s`;
}

/** The chart title: states the finding with its number. */
export function squadTimesTitle(first: string, st: SquadTimes, gaps: SquadGap[]): string {
  const own = st.own_level;
  const withT = gaps.filter(g => g.gap != null);
  if (!own || !withT.length) return `${first}'s swims against the squad consideration times`;
  const inside = withT.filter(g => (g.gap as number) <= 0);
  const closest = withT.slice().sort((a, b) => (a.gap as number) - (b.gap as number))[0];
  const ev = closest.row.event.toLowerCase() + (withT.some(g => g !== closest && g.row.event === closest.row.event) ? ` ${closest.row.course}` : "");
  if (inside.length) return `${first} is inside the ${own} squad time in ${inside.length} of ${withT.length} event${withT.length === 1 ? "" : "s"}`;
  return `${first}'s ${ev} is ${(closest.gap as number).toFixed(2)}s off the ${own} squad time; no swim has reached it yet`;
}

/** Strokes and distances with a Surrey time at this age that the swimmer hasn't raced (either course). */
export function notRaced(st: SquadTimes): string[] {
  const raced = new Set((st.rows ?? []).map(r => r.event));
  return (st.events ?? []).filter(e => !raced.has(e)).sort((a, b) => eventRank(a) - eventRank(b));
}

/** Academy swimmers use Bronze; Platinum Plus uses Platinum (worked out on the server). */
export const ownLevelNote = (squad: string | null, own: string | null | undefined) =>
  own && squad && squad !== own ? ` (${squad} swimmers are compared with ${own})` : "";

export const fmtWeek = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
export const fmtLongDate = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
