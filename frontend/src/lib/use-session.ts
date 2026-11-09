"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authEnabled, supabase } from "./supabase";

/** Redirects to /login when Supabase auth is on and there's no session. */
export function useRequireSession() {
  const router = useRouter();
  const [ready, setReady] = useState(!authEnabled);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      if (data.session) setReady(true);
      else router.replace("/login");
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) router.replace("/login");
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [router]);

  return ready;
}
