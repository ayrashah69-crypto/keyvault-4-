import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { safeError } from "./security.server";

export const myNotifications = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.from("notifications").select("id,title,body,destination,read_at,created_at").eq("user_id", context.userId).order("created_at", { ascending: false }).limit(100);
  if (error) safeError(error);
  return data ?? [];
});
export const markNotificationRead = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(d => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", data.id).eq("user_id", context.userId).is("read_at", null);
    if (error) safeError(error);
    return { ok: true };
  });