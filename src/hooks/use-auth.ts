import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

/** Session state for UI affordances only (header, CTAs). Authorization happens on the server. */
export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return { session, ready };
}

/** Signs out, drops cached private data and returns to the homepage (history replace). */
export function useSignOut() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return async (scope: "local" | "global" = "local") => {
    await qc.cancelQueries();
    qc.clear();
    const { error } = await supabase.auth.signOut({ scope });
    if (error) await supabase.auth.signOut({ scope: "local" }); // always clear this device
    toast.success(scope === "global" ? "Signed out on all devices" : "You've been logged out");
    navigate({ to: "/", replace: true });
  };
}
