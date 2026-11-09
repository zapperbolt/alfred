"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, Loader2, Mic, Settings, Square } from "lucide-react";
import { api, type Capture, type Me } from "@/lib/api";
import { useRequireSession } from "@/lib/use-session";
import { useVoice } from "@/lib/use-voice";
import { CaptureCard } from "@/components/capture-card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const ACTIVE = new Set(["processing", "saving"]);

export default function Home() {
  const ready = useRequireSession();
  const [me, setMe] = useState<Me | null>(null);
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    try {
      setCaptures(await api.captures());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't reach Alfred");
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    api.me().then(setMe).catch(() => setError("Couldn't reach Alfred"));
    api.captures().then(setCaptures).catch(() => setError("Couldn't reach Alfred"));
  }, [ready]);

  // Poll while anything is being processed or saved.
  const anyActive = captures.some((c) => ACTIVE.has(c.status));
  useEffect(() => {
    if (!anyActive) return;
    const t = setInterval(refresh, 1500);
    return () => clearInterval(t);
  }, [anyActive, refresh]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [captures.length]);

  const submit = useCallback(
    async (value: string, source: "voice" | "text") => {
      const trimmed = value.trim();
      if (!trimmed) return;
      setSending(true);
      setError(null);
      try {
        const c = await api.capture(trimmed, source);
        setCaptures((prev) => [c, ...prev]);
        if (source === "text") setText("");
      } catch (e) {
        // Keep the words on screen so nothing is lost.
        if (source === "voice") setText(trimmed);
        setError(e instanceof Error ? e.message : "Couldn't send that");
      } finally {
        setSending(false);
      }
    },
    [],
  );

  const voice = useVoice(me?.server_transcription ?? false, (t) => submit(t, "voice"));
  const recording = voice.state === "recording";

  const replace = (c: Capture) =>
    setCaptures((prev) =>
      c.status === "discarded" ? prev.filter((p) => p.id !== c.id) : prev.map((p) => (p.id === c.id ? c : p)),
    );

  if (!ready) return null;

  const ordered = [...captures].reverse();

  return (
    <main className="mx-auto flex h-dvh w-full max-w-xl flex-col">
      <header className="flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-2">
        <h1 className="text-lg font-semibold tracking-tight">Alfred</h1>
        <Link href="/settings" aria-label="Settings" className="rounded-lg p-2 text-muted-foreground hover:bg-muted">
          <Settings className="size-5" />
        </Link>
      </header>

      {me && !me.notion.connected && (
        <Link
          href="/settings"
          className="mx-4 mb-2 rounded-xl border border-dashed px-3 py-2 text-sm text-muted-foreground"
        >
          Connect Notion so Alfred can file things for you →
        </Link>
      )}

      <section className="flex flex-1 flex-col gap-5 overflow-y-auto px-4 py-3">
        {ordered.length === 0 && (
          <div className="m-auto max-w-xs text-center text-sm text-muted-foreground">
            <p className="mb-1 text-base text-foreground">What&apos;s on your mind?</p>
            Tap the mic and talk. Tasks, goals, ideas, how your day went. Alfred sorts it out.
          </div>
        )}
        {ordered.map((c) => (
          <CaptureCard key={c.id} capture={c} notionConnected={!!me?.notion.connected} onChange={replace} />
        ))}
        <div ref={bottom} />
      </section>

      <footer className="border-t bg-background px-4 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
        {(error || voice.error) && (
          <div className="mb-2 flex items-center justify-between gap-2 text-xs text-destructive">
            <span>{voice.error ?? error}</span>
            {voice.canRetry && (
              <Button size="xs" variant="outline" onClick={voice.retryUpload}>
                Retry
              </Button>
            )}
          </div>
        )}

        {recording && voice.interim && (
          <p className="mb-2 line-clamp-3 text-sm text-muted-foreground italic">{voice.interim}</p>
        )}

        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submit(text, "text");
          }}
        >
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void submit(text, "text");
              }
            }}
            placeholder="Or type a thought…"
            rows={1}
            className="max-h-32 min-h-10 flex-1 resize-none"
          />
          <Button type="submit" size="icon-lg" disabled={sending || !text.trim()} aria-label="Send">
            {sending ? <Loader2 className="animate-spin" /> : <ArrowUp />}
          </Button>
        </form>

        <div className="mt-3 flex justify-center">
          <button
            type="button"
            disabled={!voice.supported || voice.state === "transcribing" || !me}
            onClick={() => (recording ? voice.stop() : voice.start())}
            aria-label={recording ? "Stop recording" : "Start recording"}
            className={cn(
              "flex size-20 items-center justify-center rounded-full shadow-lg transition-all active:scale-95 disabled:opacity-40",
              recording
                ? "animate-pulse bg-destructive text-white"
                : "bg-primary text-primary-foreground",
            )}
          >
            {voice.state === "transcribing" ? (
              <Loader2 className="size-8 animate-spin" />
            ) : recording ? (
              <Square className="size-7 fill-current" />
            ) : (
              <Mic className="size-8" />
            )}
          </button>
        </div>
      </footer>
    </main>
  );
}
