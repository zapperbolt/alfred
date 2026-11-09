import { supabase } from "./supabase";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export type Kind = "task" | "journal" | "goal" | "habit" | "habit_checkin" | "idea" | "memory" | "note";
export type CaptureStatus = "processing" | "needs_review" | "saving" | "saved" | "failed" | "discarded";

export interface Item {
  kind: Kind;
  title: string;
  details: string;
  intent: "commitment" | "passing_thought" | "observation" | "reflection" | "reference";
  due_date: string | null;
  priority: "high" | "medium" | "low" | null;
  project: string | null;
  horizon: "short_term" | "long_term" | null;
  frequency: string | null;
  entry_date: string | null;
  tags: string[];
  related_goal_id: string | null;
  related_habit_id: string | null;
  duplicate_of_id: string | null;
}

export interface ReviewItem extends Item {
  action: "create" | "skip";
}

export interface Capture {
  id: string;
  source: "voice" | "text";
  raw_input: string;
  status: CaptureStatus;
  proposal: { summary: string; items: Item[]; clarifying_question: string | null } | null;
  answers: string[];
  saved: { kind: string; title: string; page_id: string; url: string | null }[];
  error: string | null;
  created_at: string;
}

export interface Me {
  user_id: string;
  notion: { connected: boolean; workspace_name: string | null; root_page_url: string | null };
  server_transcription: boolean;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function authHeader(): Promise<Record<string, string>> {
  if (!supabase) return {};
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { ...(await authHeader()) };
  if (init.body && !(init.body instanceof FormData)) headers["Content-Type"] = "application/json";
  const res = await fetch(`${API_URL}${path}`, { ...init, headers: { ...headers, ...init.headers } });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail : detail;
    } catch {}
    throw new ApiError(detail || "Request failed", res.status);
  }
  return res.json() as Promise<T>;
}

const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export const api = {
  me: () => request<Me>("/me"),
  captures: () => request<Capture[]>("/captures"),
  capture: (text: string, source: "voice" | "text") =>
    request<Capture>("/captures", {
      method: "POST",
      body: JSON.stringify({ text, source, timezone: timezone() }),
    }),
  answer: (id: string, answer: string) =>
    request<Capture>(`/captures/${id}/answer`, { method: "POST", body: JSON.stringify({ answer }) }),
  confirm: (id: string, items: ReviewItem[]) =>
    request<Capture>(`/captures/${id}/confirm`, { method: "POST", body: JSON.stringify({ items }) }),
  retry: (id: string) => request<Capture>(`/captures/${id}/retry`, { method: "POST" }),
  discard: (id: string) => request<Capture>(`/captures/${id}/discard`, { method: "POST" }),
  transcribe: (audio: Blob, filename: string) => {
    const form = new FormData();
    form.append("audio", audio, filename);
    return request<{ text: string }>("/transcribe", { method: "POST", body: form });
  },
  notionAuthorize: () => request<{ url: string }>("/notion/authorize"),
  notionDisconnect: () => request<{ ok: boolean }>("/notion/connection", { method: "DELETE" }),
};
