"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ExternalLink, Loader2 } from "lucide-react";
import { api, type Me } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { useRequireSession } from "@/lib/use-session";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const NOTION_MESSAGES: Record<string, string> = {
  connected: "Notion is connected. Alfred set up your databases.",
  cancelled: "Notion connection was cancelled.",
  error: "Couldn't finish connecting Notion. Try again, and share at least one page with Alfred.",
  invalid_state: "That connection link expired. Try again.",
};

function NotionStatus() {
  const params = useSearchParams();
  const status = params.get("notion");
  if (!status || !NOTION_MESSAGES[status]) return null;
  return (
    <p className={status === "connected" ? "text-sm" : "text-sm text-destructive"}>{NOTION_MESSAGES[status]}</p>
  );
}

export default function SettingsPage() {
  const ready = useRequireSession();
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (ready) api.me().then(setMe).catch(() => setError("Couldn't reach Alfred"));
  }, [ready]);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      const { url } = await api.notionAuthorize();
      window.location.href = url;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't start Notion connection");
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    await api.notionDisconnect().catch(() => null);
    setMe(await api.me());
    setBusy(false);
  };

  if (!ready) return null;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-4 px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-8">
      <header className="flex items-center gap-2">
        <Link href="/" aria-label="Back" className="rounded-lg p-2 text-muted-foreground hover:bg-muted">
          <ArrowLeft className="size-5" />
        </Link>
        <h1 className="text-lg font-semibold">Settings</h1>
      </header>

      <Suspense>
        <NotionStatus />
      </Suspense>

      <Card>
        <CardHeader>
          <CardTitle>Notion</CardTitle>
          <CardDescription>
            Alfred creates an &quot;Alfred&quot; page with Inbox, Tasks, Journal, Goals, Habits and Ideas &amp; Memories
            databases.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          {!me ? (
            <Loader2 className="size-4 animate-spin" />
          ) : me.notion.connected ? (
            <>
              <p>
                Connected to <span className="font-medium">{me.notion.workspace_name ?? "your workspace"}</span>.
              </p>
              <div className="flex flex-wrap gap-2">
                {me.notion.root_page_url && (
                  <Button variant="outline" size="sm" render={<a href={me.notion.root_page_url} target="_blank" rel="noreferrer" />}>
                    Open in Notion <ExternalLink />
                  </Button>
                )}
                <Button variant="ghost" size="sm" disabled={busy} onClick={disconnect}>
                  Disconnect
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-muted-foreground">
                When Notion asks which pages to share, pick any page. Alfred builds its workspace there.
              </p>
              <Button onClick={connect} disabled={busy} className="self-start">
                {busy && <Loader2 className="animate-spin" />} Connect Notion
              </Button>
            </>
          )}
          {error && <p className="text-destructive">{error}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Voice</CardTitle>
          <CardDescription>
            {me?.server_transcription
              ? "Recordings are transcribed on the server."
              : "Using your browser's speech recognition."}
          </CardDescription>
        </CardHeader>
      </Card>

      {supabase && (
        <Button
          variant="outline"
          onClick={async () => {
            await supabase!.auth.signOut();
            router.replace("/login");
          }}
        >
          Sign out
        </Button>
      )}
    </main>
  );
}
