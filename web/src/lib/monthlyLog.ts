import type { SupabaseClient } from "@supabase/supabase-js";
import { sb } from "./supabase";
import type { ResultsTest, SquadTimes } from "./profileResults";

// Coach monthly log (spec claude/specs/coach-monthly-log.md, A-195–A-200).
// One entry per swimmer per calendar month (month = first day). Coaches of the swimmer read and
// write swimmer_monthly_logs (drafts and the coach-only question 9 included). Everyone else who can
// see the swimmer reads published entries, without question 9, from swimmer_monthly_logs_public.

const db = sb as unknown as SupabaseClient;

export type LogStatus = "draft" | "published";
export const TECH_AREAS = [
  { key: "freestyle", label: "Freestyle" },
  { key: "backstroke", label: "Backstroke" },
  { key: "breaststroke", label: "Breaststroke" },
  { key: "butterfly", label: "Butterfly" },
  { key: "starts_turns", label: "Starts and turns" },
  { key: "kick_underwater", label: "Kick and underwater work" }
] as const;
export type TechKey = (typeof TECH_AREAS)[number]["key"];
export type Technique = Partial<Record<TechKey, { strengths?: string; work_on?: string }>>;

export type TextField =
  | "attendance_consistency" | "effort_focus" | "response_to_feedback" | "goals_competition"
  | "readiness_to_move_up" | "next_focus" | "parents_help" | "anything_else";

export interface Snapshot {
  from: string; to: string;
  attendance: { attended: number; recorded: number; pct: number | null; expected: number | null };
  pbs: { event: string; course: string; time: string; meet: string | null; date: string }[];
  tests: ResultsTest[];
  squad_times: SquadTimes | null;
}

export interface MonthlyLog {
  id: string; club_id: string; swimmer_id: string; month: string; squad_id: string | null;
  coach_user_id: string | null; coach_name: string | null; status: LogStatus;
  attendance_consistency: string | null; technique: Technique; effort_focus: string | null;
  response_to_feedback: string | null; goals_competition: string | null; readiness_to_move_up: string | null;
  next_focus: string | null; parents_help: string | null; anything_else: string | null;
  snapshot: Snapshot | null; snapshot_at: string | null;
  published_at: string | null; created_at: string; updated_at: string;
}
/** What the profile and parents see (no question 9, no snapshot). */
export type PublishedLog = Omit<MonthlyLog, "anything_else" | "snapshot" | "snapshot_at" | "coach_user_id" | "status" | "created_at"> & { squad: string | null };

/** The questions, in form order. {first}/{pron}/{poss} are filled from the swimmer. */
export const QUESTIONS: { n: number; field: TextField | "technique"; prompt: string; coachOnly?: boolean }[] = [
  { n: 1, field: "attendance_consistency", prompt: "How often does {first} attend, and is {pron} consistent from week to week?" },
  { n: 2, field: "technique", prompt: "Technique: for each area, strengths and the main thing to work on." },
  { n: 3, field: "effort_focus", prompt: "How does {pron} approach sets? Does {pron} hold focus and effort through a session?" },
  { n: 4, field: "response_to_feedback", prompt: "Does {pron} take on coaching points and apply them? Any examples?" },
  { n: 5, field: "goals_competition", prompt: "Does {first} seem keen to compete, or more interested in training and fitness? Has {pron} mentioned any goals?" },
  { n: 6, field: "readiness_to_move_up", prompt: "What would {pron} need to show, against the squad criteria, to be ready for the next squad?" },
  { n: 7, field: "next_focus", prompt: "One or two clear priorities for the next training block." },
  { n: 8, field: "parents_help", prompt: "How {poss} parents could help: any practical support at home, such as attendance, rest, nutrition or encouragement." },
  { n: 9, field: "anything_else", prompt: "Anything else the head coach should know.", coachOnly: true }
];
/** Short headings for read-only views. */
export const FIELD_LABEL: Record<TextField, string> = {
  attendance_consistency: "Attendance and consistency",
  effort_focus: "Effort and focus",
  response_to_feedback: "Response to feedback",
  goals_competition: "Goals and competition",
  readiness_to_move_up: "Ready for the next squad",
  next_focus: "Next focus",
  parents_help: "How parents can help",
  anything_else: "Anything else (coaches only)"
};
export const WELFARE_BANNER = "Any welfare concern goes straight to the club welfare officer, not on this form.";

export function fillPrompt(p: string, first: string, gender: string | null): string {
  const m = gender === "Male", f = gender === "Female";
  const pron = m ? "he" : f ? "she" : "they", poss = m ? "his" : f ? "her" : "their";
  return p.replace(/\{first\}/g, first).replace(/\{pron\}/g, pron).replace(/\{poss\}/g, poss)
    .replace(/^they /, "They ").replace(/^he /, "He ").replace(/^she /, "She ");
}

export const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
export const monthLabelLong = (m: string) => new Date(m + "T00:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" });
export const prevMonth = (m: string) => { const d = new Date(m + "T00:00:00"); d.setMonth(d.getMonth() - 1); return monthKey(d); };
export const nextMonth = (m: string) => { const d = new Date(m + "T00:00:00"); d.setMonth(d.getMonth() + 1); return monthKey(d); };
export const monthEnd = (m: string) => { const d = new Date(m + "T00:00:00"); d.setMonth(d.getMonth() + 1); d.setDate(0); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

const FULL = "id, club_id, swimmer_id, month, squad_id, coach_user_id, coach_name, status, attendance_consistency, technique, effort_focus, response_to_feedback, goals_competition, readiness_to_move_up, next_focus, parents_help, anything_else, snapshot, snapshot_at, published_at, created_at, updated_at";
const LIGHT = "id, swimmer_id, month, status, coach_name, updated_at, published_at";

export interface LogLite { id: string; swimmer_id: string; month: string; status: LogStatus; coach_name: string | null; updated_at: string; published_at: string | null }

/** Status of every swimmer's entry for one month (the home screen). */
export async function loadMonthStatuses(swimmerIds: string[], month: string): Promise<Record<string, LogLite>> {
  if (!swimmerIds.length) return {};
  const { data, error } = await db.from("swimmer_monthly_logs").select(LIGHT).eq("month", month).in("swimmer_id", swimmerIds);
  if (error) throw new Error(error.message);
  return Object.fromEntries(((data ?? []) as LogLite[]).map(r => [r.swimmer_id, r]));
}

export async function loadLog(swimmerId: string, month: string): Promise<MonthlyLog | null> {
  const { data, error } = await db.from("swimmer_monthly_logs").select(FULL).eq("swimmer_id", swimmerId).eq("month", month).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as MonthlyLog) ?? null;
}

/** All months for one swimmer (coach view, drafts included), newest first. */
export async function loadSwimmerLogs(swimmerId: string): Promise<MonthlyLog[]> {
  const { data, error } = await db.from("swimmer_monthly_logs").select(FULL).eq("swimmer_id", swimmerId).order("month", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as MonthlyLog[];
}

/** Published entries (profile; the only read a parent has). */
export async function loadPublishedLogs(swimmerId: string): Promise<PublishedLog[]> {
  const { data, error } = await db.from("swimmer_monthly_logs_public").select("*").eq("swimmer_id", swimmerId).order("month", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as PublishedLog[];
}

export type LogPatch = Partial<Pick<MonthlyLog, TextField | "technique" | "status" | "coach_name">>;

/** Creates the entry; if another coach created it first, opens theirs instead (one per swimmer per month). */
export async function createLog(swimmerId: string, month: string, patch: LogPatch = {}): Promise<{ log: MonthlyLog; existed: boolean }> {
  const { data, error } = await db.from("swimmer_monthly_logs").insert({ swimmer_id: swimmerId, month, ...patch }).select(FULL).single();
  if (error) {
    if (error.code === "23505") {
      const log = await loadLog(swimmerId, month);
      if (log) return { log, existed: true };
    }
    throw new Error(error.code === "42501" ? "You can only write monthly logs for swimmers in your squads." : error.message);
  }
  return { log: data as MonthlyLog, existed: false };
}

export async function updateLog(id: string, patch: LogPatch): Promise<MonthlyLog> {
  const { data, error } = await db.from("swimmer_monthly_logs").update(patch).eq("id", id).select(FULL).single();
  if (error) throw new Error(error.code === "42501" ? "Only the entry's author or a head coach can publish it." : error.message);
  return data as MonthlyLog;
}

export async function refreshSnapshot(id: string): Promise<Snapshot> {
  const { data, error } = await db.rpc("monthly_log_refresh_snapshot", { p_log: id });
  if (error) throw new Error(error.message);
  return data as Snapshot;
}

export interface HistoryRow { id: number; changed_by: string | null; changed_at: string; field: string; old_value: string | null; new_value: string | null }
export async function loadHistory(logId: string): Promise<HistoryRow[]> {
  const { data, error } = await db.from("swimmer_monthly_log_history").select("id, changed_by, changed_at, field, old_value, new_value")
    .eq("log_id", logId).order("changed_at", { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []) as HistoryRow[];
}

/** That month's session-level feedback notes, read-only context for the coach. */
export async function loadMonthFeedback(swimmerId: string, month: string): Promise<{ id: string; session_date: string; category: string; note: string | null; observation: string | null; status: string | null; coach: string | null }[]> {
  const { data, error } = await db.from("swimmer_feedback").select("id, session_date, category, note, observation, status, coach")
    .eq("swimmer_id", swimmerId).gte("session_date", month).lte("session_date", monthEnd(month)).order("session_date");
  if (error) throw new Error(error.message);
  return (data ?? []) as never;
}

/** Text fields that have something in them (empty fields are left out of read-only views). */
export function filledTech(t: Technique | null | undefined) {
  return TECH_AREAS.map(a => ({ ...a, v: t?.[a.key] ?? {} })).filter(a => (a.v.strengths ?? "").trim() || (a.v.work_on ?? "").trim());
}
