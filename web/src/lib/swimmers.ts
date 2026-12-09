import { sb } from "./supabase";
import { summarise, type AttMark } from "./attendance";
import { calcAge, type ResultRow } from "./results";
import { isoAdd, todayLocal } from "./util";
import type { FbEntry } from "./feedback";
import { clubIdOf, SWIMMER_SQUAD, flatSquad } from "./clubs";

// Swimmers roster and profile — same data and rules as the current app's
// viewSwimmers / viewSwimmerProfile. RLS decides which swimmers a role sees
// (a coach only their squads, a parent only their child).

export interface RosterSwimmer {
  id: string; full_name: string; squad: string | null; squad_id?: string | null; date_of_birth: string | null; gender: string | null;
  swim_england_id: string | null; joined_club_on: string | null;
  parent_name: string | null; parent_phone: string | null; parent_email: string | null;
  age: number | null;
}

// Parent details come from the Membership account when the user can see it (the master record);
// the old columns on the swimmer are the fallback for swimmers added before accounts existed.
const ROSTER_COLS = `id, full_name, squad_id, date_of_birth, gender, swim_england_id, joined_club_on, parent_name, parent_phone, parent_email, acct:member_accounts(first_name, last_name, title, phone_mobile, phone_other, email), ${SWIMMER_SQUAD}`;
type Acct = { first_name: string; last_name: string; title: string | null; phone_mobile: string | null; phone_other: string | null; email: string | null } | null;
type RawRoster = Omit<RosterSwimmer, "age" | "squad"> & { sq: { name: string } | null; acct?: Acct };
type Flat = Omit<RawRoster, "sq"> & { squad: string | null };
const withAccount = ({ acct, ...s }: Flat): Omit<RosterSwimmer, "age"> => acct
  ? { ...s, parent_name: [acct.title, acct.first_name, acct.last_name].filter(Boolean).join(" "), parent_phone: acct.phone_mobile || acct.phone_other || s.parent_phone, parent_email: acct.email || s.parent_email }
  : s;

export async function loadRoster(club: string): Promise<RosterSwimmer[]> {
  const { data, error } = await sb.from("swimmers")
    .select(ROSTER_COLS)
    .eq("club_id", clubIdOf(club)).eq("active", true).order("full_name");
  if (error) throw error;
  return flatSquad((data ?? []) as unknown as RawRoster[]).map(withAccount).map(s => ({ ...s, age: calcAge(s.date_of_birth) }));
}

export async function loadSwimmer(id: string): Promise<RosterSwimmer | null> {
  const { data, error } = await sb.from("swimmers")
    .select(ROSTER_COLS)
    .eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const [s] = flatSquad([data as unknown as RawRoster]).map(withAccount);
  return { ...s, age: calcAge(s.date_of_birth) };
}

/** Last 30 days per swimmer: sessions attended (fractions) and hours trained (only fetched when a column needs it). */
export async function loadRecentSessions(): Promise<Record<string, { sessions: number; hours: number }>> {
  const since = isoAdd(todayLocal().date, -30);
  const { data, error } = await sb.from("attendance_records").select("swimmer_id, status, present, minutes_attended, session_minutes").gte("session_date", since).limit(20000);
  if (error) throw error;
  const by: Record<string, AttMark[]> = {};
  for (const r of (data ?? []) as (AttMark & { swimmer_id: string })[]) (by[r.swimmer_id] ||= []).push(r);
  const m: Record<string, { sessions: number; hours: number }> = {};
  for (const [id, rows] of Object.entries(by)) { const t = summarise(rows); m[id] = { sessions: t.attended, hours: t.hours }; }
  return m;
}

/** Most recent feedback date per swimmer (only fetched when that column is on). */
export async function loadLastFeedback(): Promise<Record<string, string>> {
  const { data, error } = await sb.from("swimmer_feedback").select("swimmer_id, session_date").limit(20000);
  if (error) throw error;
  const m: Record<string, string> = {};
  for (const r of data ?? []) if (r.session_date && (!m[r.swimmer_id] || r.session_date > m[r.swimmer_id])) m[r.swimmer_id] = r.session_date;
  return m;
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------
export type AttRow = AttMark & { session_date: string };

export interface AttMonth { month: string; hours: number; sessions: number; counted: number; pct: number | null; excused: number; }

/** The swimmer's last 6 months (this month first): hours trained and sessions attended, by the one rule. */
export async function loadAttendanceMonths(swimmerId: string): Promise<AttMonth[]> {
  const t = new Date();
  const first = new Date(t.getFullYear(), t.getMonth() - 5, 1);
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const { data, error } = await sb.from("attendance_records")
    .select("session_date, status, present, minutes_attended, session_minutes")
    .eq("swimmer_id", swimmerId).gte("session_date", iso(first) + "-01");
  if (error) throw error;
  const rows = (data ?? []) as AttRow[];
  const out: AttMonth[] = [];
  for (let i = 0; i < 6; i++) {
    const m = iso(new Date(t.getFullYear(), t.getMonth() - i, 1));
    const s = summarise(rows.filter(r => r.session_date.startsWith(m)));
    out.push({ month: m, hours: s.hours, sessions: s.attended, counted: s.counted, pct: s.pct, excused: s.excused });
  }
  return out;
}
export const monthName = (m: string) => new Date(m + "-01T00:00:00").toLocaleDateString("en-GB", { month: "short", year: "numeric" });

export async function loadResults(swimmerId: string): Promise<ResultRow[]> {
  const { data, error } = await sb.from("swim_results")
    .select("event, course, swim_time_display, meet_date, meet_name, is_pb")
    .eq("swimmer_id", swimmerId).order("meet_date", { ascending: true }).limit(5000);
  if (error) throw error;
  return (data ?? []) as ResultRow[];
}

export async function loadFeedbackArchive(swimmerId: string): Promise<FbEntry[]> {
  const { data, error } = await sb.from("swimmer_feedback")
    .select("id, thread_id, entry_type, category, criterion, status, observation, remedial_action, note, media, session_date, created_at, coach")
    .eq("swimmer_id", swimmerId)
    .order("session_date", { ascending: false }).order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as FbEntry[];
}

export interface SwTime { id: string; stroke: string; distance_m: number; course: string; time_display: string; time_type: string; rep_number: number | null; rep_count: number | null; note: string | null; session_date: string; }
export async function loadStopwatchTimes(swimmerId: string): Promise<SwTime[]> {
  const { data, error } = await sb.from("stopwatch_times")
    .select("id, stroke, distance_m, course, time_display, time_type, rep_number, rep_count, note, session_date")
    .eq("swimmer_id", swimmerId)
    .order("session_date", { ascending: false }).order("recorded_at", { ascending: false }).order("rep_number", { ascending: true })
    .limit(300);
  if (error) throw error;
  return (data ?? []) as SwTime[];
}
export async function deleteStopwatchTime(id: string) {
  const { error } = await sb.from("stopwatch_times").delete().eq("id", id);
  if (error) throw error;
}
export function swTimeLabel(r: SwTime): string {
  return r.time_type === "total" ? `Total of ${r.rep_count} reps`
    : (r.rep_count ?? 0) > 1 ? `Rep ${r.rep_number}/${r.rep_count}${r.time_type === "elapsed" ? " (elapsed)" : ""}` : "";
}

/** Everything the swimmer-report PDF needs (all attendance, all results, all feedback). */
export async function loadReportData(swimmerId: string, clubId?: string | null) {
  const [at, rs, fb] = await Promise.all([
    sb.from("attendance_records").select("session_date, status, present, minutes_attended, session_minutes").eq("swimmer_id", swimmerId).limit(10000),
    sb.from("swim_results").select("event, course, swim_time_display, meet_date").eq("swimmer_id", swimmerId).limit(10000),
    sb.from("swimmer_feedback").select("id, thread_id, entry_type, category, criterion, status, observation, remedial_action, note, media, session_date, created_at").eq("swimmer_id", swimmerId)
  ]);
  for (const r of [at, rs, fb]) if (r.error) throw r.error;
  // Graded test sets with squad / age-group comparison (Metrics & Measures). Optional:
  // a failure here leaves the section out rather than stopping the report.
  const { loadSwimmerCompare } = await import("./measures");
  const tests = await loadSwimmerCompare(swimmerId).catch(() => []);
  // Club Awards progress at this club. Optional in the same way: null leaves the section out.
  let awards: import("./awards").AwardIndex | null = null;
  if (clubId) {
    try {
      const a = await import("./awards");
      const [ref, data] = await Promise.all([a.loadAwardRef(), a.loadAwardData(clubId, [swimmerId])]);
      awards = new a.AwardIndex(ref, data);
    } catch { awards = null; }
  }
  return {
    awards,
    attendance: (at.data ?? []) as AttRow[],
    results: (rs.data ?? []) as ResultRow[],
    feedback: (fb.data ?? []) as unknown as FbEntry[],
    tests
  };
}
