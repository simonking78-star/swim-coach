import { sb } from "./supabase";

// Suggestions box (16 Dec 2026). Sent from any page into app_feedback.
// The person who sent it sees their own suggestions and the outcome;
// the superadmin reviews them into the App dev roadmap (app_dev_tasks).

export const SUGG_BUCKET = "app-suggestions";
export const SUGG_KINDS: [string, string][] = [["suggestion", "Idea or improvement"], ["problem", "Something isn't working"], ["other", "Something else"]];
export const SUGG_STATUS_LABEL: Record<string, string> = {
  new: "Waiting for review", added: "Added to the roadmap", merged: "Joined with a roadmap item", declined: "Not taken forward", done: "Done",
};
export const SUGG_ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,image/*";
export const SUGG_MAX_BYTES = 10 * 1024 * 1024;

export interface Suggestion {
  id: string; created_at: string; user_id: string | null; club_id: string | null; page: string | null; message: string;
  kind: string; status: string; task_id: string | null; review_note: string | null; reviewed_at: string | null;
  attachment_path: string | null; attachment_name: string | null;
}

export async function sendSuggestion(p: { userId: string; clubId: string | null; page: string; kind: string; message: string; file: File | null }) {
  let attachment_path: string | null = null, attachment_name: string | null = null;
  if (p.file) {
    if (p.file.size > SUGG_MAX_BYTES) throw new Error("The document is over 10 MB.");
    const safe = p.file.name.replace(/[^\w.\-]+/g, "_").slice(-80);
    attachment_path = `${p.userId}/${Date.now()}-${safe}`;
    const up = await sb.storage.from(SUGG_BUCKET).upload(attachment_path, p.file, { contentType: p.file.type || undefined });
    if (up.error) throw up.error;
    attachment_name = p.file.name;
  }
  const { error } = await sb.from("app_feedback").insert({
    user_id: p.userId, club_id: p.clubId, page: p.page, kind: p.kind, message: p.message, attachment_path, attachment_name,
  } as never);
  if (error) {
    if (attachment_path) await sb.storage.from(SUGG_BUCKET).remove([attachment_path]);
    throw error;
  }
}

export async function loadMySuggestions(userId: string): Promise<Suggestion[]> {
  const { data, error } = await sb.from("app_feedback").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(20);
  if (error) throw error;
  return (data ?? []) as unknown as Suggestion[];
}

/** Superadmin only (RLS): every suggestion, newest first. */
export async function loadAllSuggestions(): Promise<Suggestion[]> {
  const { data, error } = await sb.from("app_feedback").select("*").order("created_at", { ascending: false }).limit(300);
  if (error) throw error;
  return (data ?? []) as unknown as Suggestion[];
}

export async function reviewSuggestion(id: string, status: string, taskId: string | null, note: string | null) {
  const { error } = await sb.from("app_feedback")
    .update({ status, task_id: taskId, review_note: note, reviewed_at: new Date().toISOString() } as never).eq("id", id);
  if (error) throw error;
}

export async function suggestionFileUrl(path: string): Promise<string | null> {
  const { data } = await sb.storage.from(SUGG_BUCKET).createSignedUrl(path, 600);
  return data?.signedUrl ?? null;
}
