import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { sb } from "../lib/supabase";
import { sectionLevel, sectionOpen, type Access } from "../lib/access";
import { SECTIONS } from "../sections";
import { useAuth } from "../auth/AuthProvider";

// ---------------------------------------------------------------------------
// What can appear on the home screen
// ---------------------------------------------------------------------------
export type PanelId = "system" | "squads" | "squadFeedback" | "feedbackCoverage";

/** Panel width on wide screens (A-129): S one column, M two, L the full row. */
export type PanelSize = "s" | "m" | "l";
export const PANEL_SIZES: PanelSize[] = ["s", "m", "l"];
const isSize = (v: unknown): v is PanelSize => typeof v === "string" && (PANEL_SIZES as string[]).includes(v);

export interface PanelDef {
  id: PanelId;
  label: string;
  description: string;
  /** "system" = across every club the user can see; "club" = follows the club picker */
  scope: "system" | "club";
  /** width on wide screens until the user picks another in Settings */
  defaultSize: PanelSize;
  /** whether this user's roles can have the panel at all */
  available: (a: Access | null) => boolean;
}

const hasRole = (a: Access | null, ...roles: string[]) => (a?.roles || []).some(r => roles.includes(r.role));
const levelIn = (a: Access | null, section: Parameters<typeof sectionLevel>[1], ...levels: string[]) =>
  levels.includes(sectionLevel(a, section));

export const PANELS: PanelDef[] = [
  {
    id: "system",
    defaultSize: "l",
    label: "System totals",
    description: "Clubs, swimmers, personal bests and feedback across everything you can see",
    scope: "system",
    available: a => hasRole(a, "superadmin", "club_admin")
  },
  {
    id: "squads",
    defaultSize: "m",
    label: "Squads at a glance",
    description: "Swimmers and feedback posts per squad",
    scope: "club",
    available: a => levelIn(a, "roster", "E", "R", "SR") || levelIn(a, "feedback", "E", "SE")
  },
  {
    id: "squadFeedback",
    defaultSize: "s",
    label: "Squad feedback",
    description: "Latest feedback for a squad from the head coach and other coaches",
    scope: "club",
    available: a => levelIn(a, "feedback", "E", "SE", "R")
  },
  {
    id: "feedbackCoverage",
    defaultSize: "s",
    label: "Feedback coverage",
    description: "Swimmers in your squads with no feedback in the last 30 days",
    scope: "club",
    available: a => levelIn(a, "feedback", "E", "SE", "R")
  }
];

/** Buttons (section shortcuts) shown by default; the rest are switched on in Settings. */
const DEFAULT_BUTTONS = ["attendance", "feedback"];

// ---------------------------------------------------------------------------
// Saved layout: order + visibility for panels and buttons
// ---------------------------------------------------------------------------
export interface LayoutItem {
  id: string;
  visible: boolean;
  /** panels only; unset means the panel's default size */
  size?: PanelSize;
}
export interface HomeLayout { panels: LayoutItem[]; buttons: LayoutItem[]; }

export function defaultLayout(): HomeLayout {
  return {
    panels: PANELS.map(p => ({ id: p.id, visible: true })),
    buttons: SECTIONS.map(s => ({ id: s.key, visible: DEFAULT_BUTTONS.includes(s.key) }))
  };
}

/** Sections that were renamed: a saved button keeps its place and visibility. */
const RENAMED: Record<string, string> = { tests: "measures" };

/** Keep the saved order, drop unknown ids, append anything new with its default. */
function mergeList(saved: LayoutItem[] | undefined, defaults: LayoutItem[]): LayoutItem[] {
  const known = new Map(defaults.map(d => [d.id, d]));
  const out: LayoutItem[] = [];
  for (const raw of saved || []) {
    const item = RENAMED[raw.id] ? { ...raw, id: RENAMED[raw.id] } : raw;
    if (known.has(item.id) && !out.some(o => o.id === item.id)) {
      const kept: LayoutItem = { id: item.id, visible: !!item.visible };
      if (isSize(item.size)) kept.size = item.size;
      out.push(kept);
    }
  }
  for (const d of defaults) if (!out.some(o => o.id === d.id)) out.push(d);
  return out;
}

/** The size a panel is shown at: the user's choice, else the panel's default. */
export function sizeOf(item: LayoutItem): PanelSize {
  if (isSize(item.size)) return item.size;
  return PANELS.find(p => p.id === item.id)?.defaultSize ?? "s";
}

/**
 * Columns each panel spans in a grid of `cols` columns, in reading order.
 * S = 1, M = 2, L = the full row (each capped at `cols`). Panels fill rows in order;
 * when the next panel doesn't fit, the last panel in the row grows to fill it, and
 * the final panel always fills its row, so the grid never has holes.
 */
export function panelSpans(sizes: PanelSize[], cols: number): number[] {
  const c = Math.max(1, Math.floor(cols));
  const want = (s: PanelSize) => Math.min(c, s === "l" ? c : s === "m" ? 2 : 1);
  const spans: number[] = [];
  let used = 0;
  sizes.forEach((s, i) => {
    const w = want(s);
    if (used > 0 && used + w > c) {
      spans[i - 1] += c - used;
      used = 0;
    }
    spans.push(w);
    used = (used + w) % c;
  });
  if (used > 0 && spans.length) spans[spans.length - 1] += c - used;
  return spans;
}

export function normaliseLayout(raw: unknown): HomeLayout {
  const d = defaultLayout();
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<HomeLayout>;
  return { panels: mergeList(r.panels, d.panels), buttons: mergeList(r.buttons, d.buttons) };
}

/** Only what this user's roles allow, in their saved order. */
export function allowedItems(layout: HomeLayout, access: Access | null) {
  const panels = layout.panels.filter(p => PANELS.find(d => d.id === p.id)?.available(access));
  const buttons = layout.buttons.filter(b => {
    const s = SECTIONS.find(x => x.key === b.id);
    return s && sectionOpen(access, s.section);
  });
  return { panels, buttons };
}

// user_home_layout is newer than the generated types (migration 20261019140000).
const layoutTable = () => (sb.from.bind(sb) as unknown as (t: string) => ReturnType<typeof sb.from>)("user_home_layout");

export function useHomeLayout() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const qc = useQueryClient();
  const key = ["home_layout", userId];

  const q = useQuery({
    queryKey: key,
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await layoutTable().select("layout").eq("user_id", userId!).maybeSingle();
      if (error) throw error;
      return normaliseLayout((data as { layout?: unknown } | null)?.layout);
    }
  });

  const mutation = useMutation({
    // One shared scope: rapid changes save one after another, so the last change always wins.
    scope: { id: "home_layout" },
    mutationFn: async ({ layout }: { layout: HomeLayout; previous: HomeLayout | undefined }) => {
      const { error } = await layoutTable().upsert({ user_id: userId, layout, updated_at: new Date().toISOString() } as never);
      if (error) throw error;
      return layout;
    },
    onError: (_e, vars) => { if (vars.previous) qc.setQueryData(key, vars.previous); }
  });

  // Update the screen immediately, then save in the background (rolled back if the save fails).
  const setLayout = (layout: HomeLayout) => {
    const previous = qc.getQueryData<HomeLayout>(key);
    qc.setQueryData(key, layout);
    mutation.mutate({ layout, previous });
  };

  return {
    // If the layout can't be read (e.g. table not migrated yet), fall back to defaults.
    layout: q.data ?? defaultLayout(),
    loading: q.isLoading,
    loadError: q.error as Error | null,
    setLayout,
    saveState: mutation
  };
}
