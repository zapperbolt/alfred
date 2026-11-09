"use client";

import { useState } from "react";
import { ExternalLink, Loader2, RotateCcw } from "lucide-react";
import { api, type Capture, type Kind, type ReviewItem } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<Kind, string> = {
  task: "Task",
  goal: "Goal",
  habit: "Habit",
  habit_checkin: "Habit check-in",
  journal: "Journal",
  idea: "Idea",
  memory: "Memory",
  note: "Note",
};

const nativeSelect =
  "h-8 rounded-lg border border-input bg-transparent px-2 text-sm dark:bg-input/30 outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

function toReview(c: Capture): ReviewItem[] {
  return (c.proposal?.items ?? []).map((i) => ({ ...i, action: i.duplicate_of_id ? "skip" : "create" }));
}

export function CaptureCard({
  capture,
  notionConnected,
  onChange,
}: {
  capture: Capture;
  notionConnected: boolean;
  onChange: (c: Capture) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <UserBubble capture={capture} />
      <AlfredBubble capture={capture} notionConnected={notionConnected} onChange={onChange} />
    </div>
  );
}

function UserBubble({ capture }: { capture: Capture }) {
  return (
    <div className="ml-10 self-end rounded-2xl rounded-br-sm bg-primary px-3.5 py-2 text-sm text-primary-foreground whitespace-pre-wrap">
      {capture.raw_input}
      {capture.answers.map((a, i) => (
        <div key={i} className="mt-1.5 border-t border-primary-foreground/20 pt-1.5">
          {a}
        </div>
      ))}
    </div>
  );
}

function AlfredBubble({
  capture,
  notionConnected,
  onChange,
}: {
  capture: Capture;
  notionConnected: boolean;
  onChange: (c: Capture) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async (fn: () => Promise<Capture>) => {
    setBusy(true);
    setErr(null);
    try {
      onChange(await fn());
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const shell = "mr-6 self-start rounded-2xl rounded-bl-sm border bg-card px-3.5 py-3 text-sm";

  if (capture.status === "processing" || capture.status === "saving") {
    return (
      <div className={cn(shell, "flex items-center gap-2 text-muted-foreground")}>
        <Loader2 className="size-4 animate-spin" />
        {capture.status === "processing" ? "Thinking it through…" : "Filing it in Notion…"}
      </div>
    );
  }

  if (capture.status === "saved") {
    return (
      <div className={shell}>
        <p className="mb-2 text-muted-foreground">Saved to Notion.</p>
        <ul className="flex flex-col gap-1">
          {capture.saved.map((s) => (
            <li key={s.page_id + s.title} className="flex items-center gap-2">
              <Badge variant="secondary">{KIND_LABEL[s.kind as Kind] ?? s.kind}</Badge>
              <span className="truncate">{s.title}</span>
              {s.url && (
                <a href={s.url} target="_blank" rel="noreferrer" className="ml-auto text-muted-foreground" aria-label="Open in Notion">
                  <ExternalLink className="size-3.5" />
                </a>
              )}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (capture.status === "failed") {
    return (
      <div className={shell}>
        <p className="mb-2 text-destructive">{capture.error ?? "That didn't work."}</p>
        <p className="mb-3 text-xs text-muted-foreground">Your original words are kept.</p>
        <div className="flex flex-wrap gap-2">
          {capture.proposal ? (
            <ReviewForm key={reviewKey(capture)} capture={capture} notionConnected={notionConnected} busy={busy} run={run} />
          ) : (
            <>
              <Button size="sm" disabled={busy} onClick={() => run(() => api.retry(capture.id))}>
                <RotateCcw /> Try again
              </Button>
              {notionConnected && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => api.confirm(capture.id, []))}>
                  Save to Inbox as is
                </Button>
              )}
            </>
          )}
        </div>
        {err && <p className="mt-2 text-xs text-destructive">{err}</p>}
      </div>
    );
  }

  // needs_review
  return (
    <div className={shell}>
      <ReviewForm key={reviewKey(capture)} capture={capture} notionConnected={notionConnected} busy={busy} run={run} />
      {err && <p className="mt-2 text-xs text-destructive">{err}</p>}
    </div>
  );
}

function ReviewForm({
  capture,
  notionConnected,
  busy,
  run,
}: {
  capture: Capture;
  notionConnected: boolean;
  busy: boolean;
  run: (fn: () => Promise<Capture>) => void;
}) {
  const [items, setItems] = useState<ReviewItem[]>(() => toReview(capture));
  const [answer, setAnswer] = useState("");
  const proposal = capture.proposal!;
  const update = (i: number, patch: Partial<ReviewItem>) =>
    setItems((prev) => prev.map((it, j) => (j === i ? { ...it, ...patch } : it)));

  return (
    <div className="flex w-full flex-col gap-3">
      <p>{proposal.summary}</p>

      <ul className="flex flex-col gap-2">
        {items.map((it, i) => (
          <li
            key={i}
            className={cn("flex flex-col gap-2 rounded-xl border p-2.5", it.action === "skip" && "opacity-50")}
          >
            <div className="flex items-center gap-2">
              <select
                aria-label="Type"
                className={nativeSelect}
                value={it.kind}
                onChange={(e) => update(i, { kind: e.target.value as Kind })}
              >
                {(Object.keys(KIND_LABEL) as Kind[])
                  .filter((k) => k !== "habit_checkin" || it.related_habit_id)
                  .map((k) => (
                    <option key={k} value={k}>
                      {KIND_LABEL[k]}
                    </option>
                  ))}
              </select>
              {it.duplicate_of_id && <Badge variant="outline">Already in Notion</Badge>}
              <label className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={it.action === "create"}
                  onChange={(e) => update(i, { action: e.target.checked ? "create" : "skip" })}
                />
                Save
              </label>
            </div>
            <Input aria-label="Title" value={it.title} onChange={(e) => update(i, { title: e.target.value })} />
            {(it.kind === "task" || it.kind === "goal") && (
              <div className="flex gap-2">
                <Input
                  type="date"
                  aria-label="Due date"
                  className="flex-1"
                  value={it.due_date ?? ""}
                  onChange={(e) => update(i, { due_date: e.target.value || null })}
                />
                {it.kind === "task" && (
                  <select
                    aria-label="Priority"
                    className={nativeSelect}
                    value={it.priority ?? ""}
                    onChange={(e) => update(i, { priority: (e.target.value || null) as ReviewItem["priority"] })}
                  >
                    <option value="">No priority</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                )}
              </div>
            )}
            {it.kind === "habit" && (
              <Input
                aria-label="Frequency"
                placeholder="How often?"
                value={it.frequency ?? ""}
                onChange={(e) => update(i, { frequency: e.target.value || null })}
              />
            )}
          </li>
        ))}
      </ul>

      {proposal.clarifying_question && capture.status === "needs_review" && (
        <form
          className="flex flex-col gap-2 rounded-xl bg-muted p-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (answer.trim()) run(() => api.answer(capture.id, answer.trim()));
          }}
        >
          <p className="font-medium">{proposal.clarifying_question}</p>
          <div className="flex gap-2">
            <Input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Your answer" />
            <Button type="submit" size="sm" variant="secondary" disabled={busy || !answer.trim()}>
              Answer
            </Button>
          </div>
        </form>
      )}

      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={busy || !notionConnected}
          onClick={() => run(() => api.confirm(capture.id, items))}
        >
          {busy && <Loader2 className="animate-spin" />}
          Save to Notion
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => api.discard(capture.id))}>
          Discard
        </Button>
      </div>
      {!notionConnected && (
        <p className="text-xs text-muted-foreground">
          Connect Notion in <a className="underline" href="/settings">settings</a> to save.
        </p>
      )}
    </div>
  );
}

// Reset local edits whenever Alfred produces a new proposal (e.g. after an answer).
function reviewKey(c: Capture) {
  return `${c.answers.length}:${c.proposal?.summary ?? ""}`;
}
