import { sb } from "./supabase";

// Squad Standing (Statistics → Squad Standing). Spec: claude/specs/squad-standing.md.
// The rules are the rrsc-squad-standing skill's, line for line (label_standing / pb_points),
// with every input read from the app:
//   squad listing   squad_memberships (latest current membership)       public.squad_standing_inputs
//   race PBs        swim_results, meets in the 12 months to today
//   attendance      attendance_records, rolling 90 days, the app's one rule (In 1, Partial fraction, Out 0)
//   test set        mm_results.points_per_age, latest per swimmer
//   standards       standing_times (County CT + squad consideration times) public.squad_standing_times
//   squads / bands  standing_levels (Bronze 8-11, Silver 9-12, Gold 10-13, Platinum 11-14)
// Head coach, club admin or development admin only (the database checks the same rule).

export type Label = "Above criteria" | "Meets criteria" | "Not meeting criteria" | "Not assessed";
export const LABELS: Label[] = ["Above criteria", "Meets criteria", "Not meeting criteria", "Not assessed"];
export const LABEL_SHORT: Record<Label, string> = { "Above criteria": "Above", "Meets criteria": "Meets", "Not meeting criteria": "Not meeting", "Not assessed": "Not assessed" };
export const LABEL_KEY: Record<Label, string> = { "Above criteria": "above", "Meets criteria": "meets", "Not meeting criteria": "notmeet", "Not assessed": "na" };
export const LABEL_MEANING: Record<Label, string> = {
  "Above criteria": "Holds a time for a higher squad open to their age, or younger than the band and at or above the next squad's median points",
  "Meets criteria": "Age within the band and holds the squad's consideration time (or younger than the band)",
  "Not meeting criteria": "Older than the band, or no PB at the squad's consideration time",
  "Not assessed": "Age within the band, but no PB in the last 12 months"
};
/** Weights of the four parts (skill: W). Change only when the head coach asks. */
export const W = { best: 0.25, other: 0.25, test: 0.25, train: 0.25 };
/** Events counted as "best" by age at 31 December (skill: best_n). */
export const bestN = (age: number | null) => (age == null ? 5 : age < 11 ? 4 : age > 12 ? 6 : 5);
export const COUNTY = "County CT";
const MIN_LISTED = 4;            // fewer sessions than this in 90 days = no attendance %

export interface StandingLevel { id: string; level: string; squad_id: string | null; sort_order: number; min_age: number; max_age: number; ct_margin: number; }
export interface ListingRow { swimmer_id: string; full_name: string; year_of_birth: number | null; gender: string | null; squad_id: string; squad: string; joined_squad_on: string | null; swimmer_squad_id: string | null; }
export interface PbRow { swimmer_id: string; event: string; course: "LC" | "SC"; t: number; }
export interface Inputs {
  today: string;
  listing: ListingRow[];
  pbs: PbRow[];
  last_race: Record<string, string>;
  attendance: Record<string, { attended: number; counted: number }>;
  att_period: { from: string | null; to: string | null; from_limit: string } | null;
  tests: Record<string, { ppa: number; date: string; code: string }>;
  levels: StandingLevel[];
  years: number[];
}
/** [level, course, event, gender, age_group, seconds or null (NO EVENT)] */
export type TimeRow = [string, "LC" | "SC", string, string, string, number | null];

export interface EventPoints { event: string; points: number; t: number; course: "LC" | "SC"; }
export interface Person {
  id: string; name: string; squad: string; squadId: string; age: number | null; gender: string | null;
  events: EventPoints[];           // scored events (one per event, the better course)
  bestN: number; best: number; otherTotal: number; other: number;
  test: number | null; testDate: string | null; testing: number | null;
  att: number | null; attended: number; listed: number; training: number;
  points: number; rank: number; squadRank: number;
  label: Label; why: string; bestSquad: string | null;
  compete: boolean; testNeeded: boolean; lastRace: string | null;
}
export interface Standing {
  people: Person[];                 // everyone shown, in club-rank order
  squads: { level: StandingLevel; name: string; people: Person[]; median: number; counts: Record<Label, number> }[];
  topOther: number; topTest: number;
  standardsYear: number | null; cy: number; standingYear: number;
  notShown: { squad: string; n: number }[];
  mismatches: { name: string; listed: string; swimmerSquad: string | null }[];
  movesAhead: { name: string; squad: string; date: string }[];
  unscored: { name: string; why: string }[];   // listed swimmers whose PBs could not be scored
  attPeriod: Inputs["att_period"];
  notice: string | null;
}

export async function loadInputs(clubId: string, today?: string): Promise<Inputs> {
  const { data, error } = await sb.rpc("squad_standing_inputs" as never, { p_club: clubId, ...(today ? { p_today: today } : {}) } as never);
  if (error) throw error;
  return data as unknown as Inputs;
}
export async function loadTimes(clubId: string, year: number): Promise<TimeRow[]> {
  const { data, error } = await sb.rpc("squad_standing_times" as never, { p_club: clubId, p_year: year } as never);
  if (error) throw error;
  return (data ?? []) as unknown as TimeRow[];
}
/** True when the database hasn't had the Squad Standing update yet. */
export const standingMissing = (e: unknown) => {
  const x = e as { code?: string; message?: string } | null;
  return !!x && (x.code === "PGRST202" || x.code === "42883" || /squad_standing_inputs|squad_standing_times/.test(x.message ?? ""));
};

/** Championship year for the PB standards (skill Step 0): 9 Feb Y - 31 Dec Y -> Y+1; 1-5 Jan Y -> Y.
 *  6 Jan - 8 Feb has no open window: the coming year is used and the page says so. */
export function champYear(today: string): { cy: number; closed: boolean } {
  const [y, m, d] = today.split("-").map(Number);
  const md = m * 100 + d;
  if (md >= 209) return { cy: y + 1, closed: false };
  if (md <= 105) return { cy: y, closed: false };
  return { cy: y, closed: true };
}

/** Standards column for an age: under the youngest column = none; above the oldest = the oldest ("18+"). */
export function ageGroup(age: number, groups: string[]): string | null {
  const nums = groups.map(g => [parseInt(g, 10), g] as const).sort((a, b) => a[0] - b[0]);
  if (!nums.length || age < nums[0][0]) return null;
  let hit: string | null = null;
  for (const [n, g] of nums) if (age >= n) hit = g;
  return hit;
}

class Times {
  private m = new Map<string, number | null>();
  groups: string[] = [];
  constructor(rows: TimeRow[]) {
    const gs = new Set<string>();
    for (const [lv, c, ev, g, ag, t] of rows) { this.m.set(`${lv}|${c}|${ev}|${g}|${ag}`, t == null ? null : Number(t)); if (lv === COUNTY) gs.add(ag); }
    this.groups = [...gs];
  }
  get(level: string, course: string, event: string, gender: string, ag: string) { return this.m.get(`${level}|${course}|${event}|${gender}|${ag}`) ?? null; }
}

/** Skill pb_points: 10 = at or inside the County CT; then the fastest squad time beaten (higher figure for
 *  200m and longer, lower for 50m and 100m), Platinum 9/8, Gold 7/6, Silver 5/4, Bronze 3/2; 1 = slower.
 *  Squad times are read as stored (= CT x (1 + margin), rounded to the hundredth); computed when missing. */
export function pbPoints(t: number, ct: number, event: string, squadTimes: { level: string; time: number | null; margin: number }[]): number {
  if (t <= ct) return 10;
  const long = parseInt(event, 10) >= 200;
  // fastest (highest) level first: Platinum, Gold, Silver, Bronze
  const n = squadTimes.length;
  for (let i = 0; i < n; i++) {
    const s = squadTimes[i];
    const lim = s.time ?? Math.round(ct * (1 + s.margin) * 100) / 100;
    const hi = 2 * (n - i) + 1, lo = 2 * (n - i);   // 4 levels: 9/8, 7/6, 5/4, 3/2
    if (t <= lim) return long ? hi : lo;
  }
  return 1;
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b), h = Math.floor(s.length / 2);
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};
/** Python's round(): nearest, exact halves to even, on the binary value (so totals match the skill's PDFs). */
export function pyRound(x: number, dp = 0): number {
  const exact = Math.abs(x).toFixed(dp + 20), cut = exact.indexOf(".") + 1 + dp;   // exact binary value, in decimal
  if (/^50*$/.test(exact.slice(cut))) {                                             // a true half: to even
    const f = Number(exact.slice(0, cut).replace(/\.$/, "")), k = 10 ** dp, n = Math.round(f * k);
    return Math.sign(x) * (n % 2 === 0 ? n : n + 1) / k;
  }
  return Number(x.toFixed(dp));
}
const r1 = (x: number) => pyRound(x, 1);
const surname = (n: string) => { const t = n.toLowerCase().split(/\s+/).filter(Boolean); return t[t.length - 1] ?? ""; };

export function computeStanding(inp: Inputs, timeRows: TimeRow[], standardsYear: number | null): Standing {
  const { cy, closed } = champYear(inp.today);
  const standingYear = Number(inp.today.slice(0, 4));
  const levels = [...inp.levels].sort((a, b) => a.sort_order - b.sort_order);   // Bronze .. Platinum
  const levelOfSquad = new Map<string, StandingLevel>();
  for (const l of levels) {
    if (l.squad_id) levelOfSquad.set(l.squad_id, l);
  }
  const byName = new Map(levels.map(l => [l.level.toLowerCase(), l]));
  const lvlFor = (r: ListingRow) => levelOfSquad.get(r.squad_id) ?? (levels.some(l => l.squad_id) ? undefined : byName.get(r.squad.toLowerCase()));

  const times = new Times(timeRows);
  const desc = [...levels].reverse();                         // Platinum first
  const pbsBy = new Map<string, PbRow[]>();
  for (const p of inp.pbs) { const a = pbsBy.get(p.swimmer_id) ?? []; a.push(p); pbsBy.set(p.swimmer_id, a); }
  const pbYear = standardsYear ?? cy;

  const unscored: Standing["unscored"] = [];
  const people: Person[] = [];
  const notShown = new Map<string, number>();
  const mismatches: Standing["mismatches"] = [], movesAhead: Standing["movesAhead"] = [];
  const squadNames = new Map(inp.listing.map(r => [r.squad_id, r.squad]));

  for (const r of inp.listing) {
    if (r.joined_squad_on && r.joined_squad_on > inp.today) movesAhead.push({ name: r.full_name, squad: r.squad, date: r.joined_squad_on });
    const lv = lvlFor(r);
    if (!lv) { notShown.set(r.squad, (notShown.get(r.squad) ?? 0) + 1); continue; }
    if (r.swimmer_squad_id !== r.squad_id) mismatches.push({ name: r.full_name, listed: r.squad, swimmerSquad: r.swimmer_squad_id ? squadNames.get(r.swimmer_squad_id) ?? "another squad" : null });

    // PB points: age at 31 Dec of the championship year, each course against its own County CT
    const events: EventPoints[] = [];
    const swims = pbsBy.get(r.swimmer_id) ?? [];
    const sex = r.gender === "Female" || r.gender === "Male" ? r.gender : null;
    if (swims.length && standardsYear != null) {
      if (!sex) unscored.push({ name: r.full_name, why: "no gender recorded" });
      else if (r.year_of_birth == null) unscored.push({ name: r.full_name, why: "no year of birth" });
      else {
        const ag = ageGroup(pbYear - r.year_of_birth, times.groups);
        if (!ag) unscored.push({ name: r.full_name, why: `age ${pbYear - r.year_of_birth} at 31 Dec ${pbYear}: no county events` });
        else {
          const best = new Map<string, EventPoints>();
          for (const s of swims) {
            const ct = times.get(COUNTY, s.course, s.event, sex, ag);
            if (ct == null) continue;                          // NO EVENT / not on the county roster
            const sq = desc.map(l => ({ level: l.level, time: times.get(l.level, s.course, s.event, sex, ag), margin: Number(l.ct_margin) }));
            const p = pbPoints(Number(s.t), ct, s.event, sq);
            const cur = best.get(s.event);
            if (!cur || p > cur.points) best.set(s.event, { event: s.event, points: p, t: Number(s.t), course: s.course });
          }
          events.push(...best.values());
        }
      }
    }
    events.sort((a, b) => b.points - a.points || a.event.localeCompare(b.event));

    const age = r.year_of_birth != null ? standingYear - r.year_of_birth : null;
    const n = bestN(age);
    const pts = events.map(e => e.points);
    const a = inp.attendance[r.swimmer_id];
    const att = a && a.counted >= MIN_LISTED ? pyRound((100 * Number(a.attended)) / a.counted) : null;
    const t = inp.tests[r.swimmer_id];
    const maxPt = pts.length ? Math.max(...pts) : null;
    // highest squad time held: 10/9/8 Platinum (a County CT is faster still), 7/6 Gold, 5/4 Silver, 3/2 Bronze, 1 none
    const bestSquad = maxPt == null || maxPt < 2 ? null : desc[Math.min(desc.length - 1, Math.max(0, Math.floor((9 - Math.min(maxPt, 9)) / 2)))]?.level ?? null;
    people.push({
      id: r.swimmer_id, name: r.full_name, squad: lv.level, squadId: r.squad_id, age, gender: r.gender, events,
      bestN: n, best: r1((pts.slice(0, n).reduce((x, y) => x + y, 0) / n) * 10), otherTotal: pts.slice(n).reduce((x, y) => x + y, 0), other: 0,
      test: t ? Number(t.ppa) : null, testDate: t?.date ?? null, testing: null,
      att, attended: a ? Number(a.attended) : 0, listed: a?.counted ?? 0, training: att ?? 0,
      points: 0, rank: 0, squadRank: 0, label: "Not assessed", why: "", bestSquad,
      compete: !inp.last_race[r.swimmer_id], testNeeded: false, lastRace: inp.last_race[r.swimmer_id] ?? null
    });
  }

  const topOther = Math.max(0, ...people.map(p => p.otherTotal));
  const topTest = Math.max(0, ...people.map(p => p.test ?? 0));
  for (const p of people) {
    p.other = topOther ? r1((p.otherTotal / topOther) * 100) : 0;
    p.testing = p.test != null && topTest ? r1((p.test / topTest) * 100) : null;
    p.points = r1(W.best * p.best + W.other * p.other + W.test * (p.testing ?? 0) + W.train * p.training);
    p.testNeeded = p.testing == null;
  }

  const order = levels.map(l => l.level);
  const med = new Map(order.map(sq => [sq, median(people.filter(p => p.squad === sq).map(p => p.points))]));
  const idx = (s: string) => order.indexOf(s);
  for (const p of people) {
    const lv = levels[idx(p.squad)]; const lo = lv.min_age, hi = lv.max_age, age = p.age, best = p.bestSquad;
    const up = idx(p.squad) < order.length - 1 ? order[idx(p.squad) + 1] : null;
    if (age != null && age < lo) {
      if (up && p.points >= (med.get(up) ?? 0)) { p.label = "Above criteria"; p.why = `age ${age}, points at or above ${up} median ${(med.get(up) ?? 0).toFixed(1)}`; }
      else { p.label = "Meets criteria"; p.why = `age ${age}, younger than ${lo}-${hi}`; }
    } else if (age != null && age > hi) { p.label = "Not meeting criteria"; p.why = `age ${age} outside ${lo}-${hi}`; }
    else if (!p.events.length) { p.label = "Not assessed"; p.why = "no PB in the last 12 months"; }
    else if (best == null || idx(best) < idx(p.squad)) { p.label = "Not meeting criteria"; p.why = `best squad time ${best ?? "none"}`; }
    else if (age != null && levels.some(l => idx(l.level) > idx(p.squad) && idx(best) >= idx(l.level) && l.min_age <= age && age <= l.max_age)) {
      p.label = "Above criteria"; p.why = `holds a ${best} time`;
    } else { p.label = "Meets criteria"; p.why = ""; }
  }

  people.sort((a, b) => b.points - a.points || surname(a.name).localeCompare(surname(b.name)) || a.name.localeCompare(b.name));
  people.forEach((p, i) => { p.rank = i && p.points === people[i - 1].points ? people[i - 1].rank : i + 1; });
  const squads = levels.map(l => {
    const list = people.filter(p => p.squad === l.level);
    list.forEach((p, i) => { p.squadRank = i && p.points === list[i - 1].points ? list[i - 1].squadRank : i + 1; });
    const counts = Object.fromEntries(LABELS.map(x => [x, list.filter(p => p.label === x).length])) as Record<Label, number>;
    const name = inp.listing.find(r => r.squad_id === l.squad_id)?.squad ?? l.level;
    return { level: l, name, people: list, median: med.get(l.level) ?? 0, counts };
  });

  let notice: string | null = null;
  if (standardsYear == null) notice = "No squad consideration times are loaded yet, so race parts score 0 and every in-band swimmer is Not assessed.";
  else if (standardsYear !== cy) notice = `PB points use the ${standardsYear} standards: the ${cy} times aren't loaded yet.`;
  else if (closed) notice = `The county qualifying window is closed until 9 February; PB points use the ${cy} standards.`;

  return {
    people, squads, topOther, topTest, standardsYear, cy, standingYear,
    notShown: [...notShown].map(([squad, n]) => ({ squad, n })),
    mismatches, movesAhead: movesAhead.sort((a, b) => a.date.localeCompare(b.date)), unscored, attPeriod: inp.att_period, notice
  };
}

/** Standards year to use: the championship year when loaded, else the latest loaded before it, else the latest. */
export function pickYear(years: number[], cy: number): number | null {
  if (!years.length) return null;
  if (years.includes(cy)) return cy;
  const before = years.filter(y => y < cy);
  return before.length ? Math.max(...before) : Math.max(...years);
}
