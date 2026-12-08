import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bell, Check, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { myNotifications, markNotificationRead } from "@/lib/notifications.functions";
import { fmtDate } from "@/components/dash/ui";

export function NotificationBell({ onNavigate }: { onNavigate?: (dest: string) => void }) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const getNotifs = useServerFn(myNotifications);
  const markRead = useServerFn(markNotificationRead);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const {
    data: notifications = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => getNotifs(),
    refetchInterval: 15000,
  });

  const markMutation = useMutation({
    mutationFn: (id: string) => markRead({ data: { id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to mark as read"),
  });

  const unreadCount = notifications.filter((n) => !n.read_at).length;

  return (
    <div className="relative">
      <button
        aria-label={`Notifications (${unreadCount} unread)`}
        className="relative rounded-lg p-2 text-muted-foreground transition hover:bg-secondary hover:text-foreground"
        onClick={() => setOpen(!open)}
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground animate-pulse">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border bg-background/95 p-4 shadow-2xl backdrop-blur-lg z-50">
          <div className="flex items-center justify-between pb-3 border-b mb-3">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold">Notifications</h3>
              {unreadCount > 0 && (
                <span className="rounded-full bg-primary/20 text-primary text-xs px-2 py-0.5">
                  {unreadCount} new
                </span>
              )}
            </div>
            <button
              className="text-xs text-muted-foreground hover:text-foreground"
              onClick={() => setOpen(false)}
            >
              Close
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto space-y-2.5 pr-1">
            {isLoading ? (
              <div className="space-y-2 py-2">
                <div className="h-12 animate-pulse rounded-xl bg-muted" />
                <div className="h-12 animate-pulse rounded-xl bg-muted" />
              </div>
            ) : error ? (
              <p
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
              >
                {error instanceof Error ? error.message : "Could not load notifications."}
              </p>
            ) : notifications.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No notifications yet.
              </p>
            ) : (
              notifications.slice(0, 20).map((n) => (
                <div
                  key={n.id}
                  className={`rounded-xl p-3 text-xs transition border ${
                    n.read_at
                      ? "bg-muted/30 border-transparent opacity-75"
                      : "bg-secondary/40 border-primary/20"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-foreground">{n.title}</p>
                    {!n.read_at && (
                      <button
                        title="Mark as read"
                        disabled={markMutation.isPending}
                        onClick={() => markMutation.mutate(n.id)}
                        className="text-muted-foreground hover:text-primary transition p-0.5"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-muted-foreground whitespace-pre-wrap">{n.body}</p>
                  <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground">
                    <span>{fmtDate(n.created_at)}</span>
                    {n.destination && onNavigate && (
                      <button
                        onClick={() => {
                          onNavigate(n.destination);
                          if (!n.read_at) markMutation.mutate(n.id);
                          setOpen(false);
                        }}
                        className="flex items-center gap-1 text-primary hover:underline"
                      >
                        View {n.destination} <ExternalLink className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
