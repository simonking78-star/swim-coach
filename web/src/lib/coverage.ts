import { useQuery } from "@tanstack/react-query";
import { sb } from "./supabase";
import { clubIdOf } from "./clubs";
import { ACCESS_MATRIX, type Access } from "./access";

// A-163: which swimmers in the squads you can see have had no feedback in the
// last 30 days. Everything is read under the caller's own row-level security:
// a coach or helper only ever counts the swimmers they can already open.
// Squad-level coverage only; there is deliberately no per-coach count.

export const COVERAGE_DAYS = 30;
const PAGE = 1000; // PostgREST returns at most 1,000 rows a request, so read in pages.
const MAX_PAGES = 20;

export interface UncoveredSwimmer { id: string; name: string; last: string | null; }
export interface SquadCoverage {
  id: string;
  name: string;
  swimmers: number;
  covered: number;
  /** Whole-number percentage, or null when the squad has no swimmers. */
  pct: number | null;
  uncovered: UncoveredSwimmer[];
}

/**
 * Squads whose feedback this person can see at a club, or null for the whole club.
 * Feedback is "E" (whole club) for head coaches, club admins and superadmins, and "SE"
 * (own squads, from my_access().squads) for coaches. Swimmers themselves can be visible
 * more widely (attendance, statistics), so without this a coach would see other squads'
 * swimmers listed as "Never" because their feedback is hidden from them.
 */
export function feedbackScope(access: Access | null, clubId: string): Set<string> | null {
  const roles = (access?.roles ?? []).filter(r => r.role === "superadmin" || r.club_id === clubId);
  if (roles.some(r => ACCESS_MATRIX.feedback[r.role] === "E")) return null;
  if (roles.some(r => ACCESS_MATRIX.feedback[r.role] === "SE")) return new Set(((access?.squads ?? []) as unknown[]).map(String));
  return new Set();
}

/** Local date `days` ago as YYYY-MM-DD (feedback dates are plain dates). */
export function sinceDate(days: number, now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function pages<T>(run: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let p = 0; p < MAX_PAGES; p++) {
    const { data, error } = await run(p * PAGE, p * PAGE + PAGE - 1);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

interface SquadRow { id: string; name: string; sort_order: number | null; }
interface SwimmerRow { id: string; full_name: string; squad_id: string | null; }
interface FbRow { swimmer_id: string; session_date: string; }

/** Pure part, kept separate so it can be checked without a database. */
export function buildCoverage(squads: SquadRow[], swimmers: SwimmerRow[], lastBySwimmer: Map<string, string>, since: string, scope: Set<string> | null = null): SquadCoverage[] {
  const ordered = squads.filter(q => !scope || scope.has(q.id)).sort((a, b) =>
    (a.sort_order ?? 9999) - (b.sort_order ?? 9999) || a.name.localeCompare(b.name, "en-GB"));
  const out: SquadCoverage[] = [];
  for (const sq of ordered) {
    const members = swimmers.filter(s => s.squad_id === sq.id);
    // Squads with no swimmers you can see are left out: for a helper that means
    // other coaches' squads, which would otherwise read as empty.
    if (members.length === 0) continue;
    const uncovered: UncoveredSwimmer[] = [];
    let covered = 0;
    for (const s of members) {
      const last = lastBySwimmer.get(s.id) ?? null;
      if (last && last >= since) covered++;
      else uncovered.push({ id: s.id, name: s.full_name, last });
    }
    // Longest without feedback first ("never" before any date).
    uncovered.sort((a, b) => (a.last ?? "").localeCompare(b.last ?? "") || a.name.localeCompare(b.name, "en-GB"));
    out.push({ id: sq.id, name: sq.name, swimmers: members.length, covered, pct: Math.round((covered / members.length) * 100), uncovered });
  }
  return out;
}

export async function loadCoverage(club: string, access: Access | null): Promise<SquadCoverage[]> {
  const clubId = clubIdOf(club);
  const scope = feedbackScope(access, clubId);
  if (scope && scope.size === 0) return [];
  const [{ data: squads, error: sqErr }, swimmers] = await Promise.all([
    sb.from("squads").select("id, name, sort_order").eq("club_id", clubId),
    pages<SwimmerRow>((a, b) => sb.from("swimmers").select("id, full_name, squad_id")
      .eq("club_id", clubId).eq("active", true).not("squad_id", "is", null).order("id").range(a, b))
  ]);
  if (sqErr) throw sqErr;

  // Latest feedback date per swimmer: newest first, so the first row seen for a swimmer is their latest.
  const ids = new Set(swimmers.filter(s => !scope || scope.has(s.squad_id!)).map(s => s.id));
  const last = new Map<string, string>();
  if (ids.size) {
    const fb = await pages<FbRow>((a, b) => sb.from("swimmer_feedback").select("swimmer_id, session_date")
      .eq("club_id", clubId).order("session_date", { ascending: false }).order("id").range(a, b));
    for (const r of fb) if (ids.has(r.swimmer_id) && !last.has(r.swimmer_id)) last.set(r.swimmer_id, r.session_date);
  }
  return buildCoverage((squads ?? []) as SquadRow[], swimmers, last, sinceDate(COVERAGE_DAYS), scope);
}

export function useCoverage(club: string | null, access: Access | null) {
  return useQuery({
    queryKey: ["feedback_coverage", club, access?.roles, access?.squads],
    enabled: !!club && !!access,
    staleTime: 60 * 1000,
    queryFn: () => loadCoverage(club!, access)
  });
}
