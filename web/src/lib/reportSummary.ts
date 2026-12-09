import { sb } from "./supabase";

// AI parent summary of all coaches' feedback for the swimmer PDF report
// (edge function ai-assist, purpose 'report_summary'). The coach reviews and can
// edit it before the PDF is made; nothing is saved.

export type AreaRating = "Strength" | "Developing" | "Focus next";
export const AREA_RATINGS: AreaRating[] = ["Focus next", "Developing", "Strength"];
export interface SummaryArea { area: string; rating: AreaRating; going_well: string; next_step: string }
export interface ReportSummary {
  headline: string;
  areas: SummaryArea[];
  priorities: string[];
  help_at_home: string;
  coach_checks: string[];
}

export async function askAIReportSummary(swimmerId: string): Promise<ReportSummary> {
  const { data, error } = await sb.functions.invoke("ai-assist", { body: { purpose: "report_summary", swimmer_id: swimmerId } });
  if (error) {
    let msg = error.message;
    try { const body = await (error as { context?: Response }).context?.json(); if (body?.error) msg = body.error; } catch { /* keep message */ }
    throw new Error(msg);
  }
  const d = (data as { draft?: Partial<ReportSummary> } | null)?.draft;
  if (!d) throw new Error((data as { error?: string })?.error || "The AI didn't return a summary. Try again.");
  const order = (r: string) => Math.max(0, AREA_RATINGS.indexOf(r as AreaRating));
  return {
    headline: d.headline ?? "",
    areas: (d.areas ?? [])
      .map(a => ({ ...a, rating: (AREA_RATINGS.includes(a.rating as AreaRating) ? a.rating : "Developing") as AreaRating }))
      .sort((a, b) => order(a.rating) - order(b.rating)),
    priorities: d.priorities ?? [],
    help_at_home: d.help_at_home ?? "",
    coach_checks: d.coach_checks ?? []
  };
}
