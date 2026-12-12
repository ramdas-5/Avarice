import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, RefreshCw } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { useToast } from "@/contexts/ToastContext";
import { ApiError, describeApiError, notificationsApi } from "@/lib/api";
import { formatDateTime, humanize } from "@/lib/utils";

export default function NotificationsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [busy, setBusy] = useState(false);

  const query = useQuery({
    queryKey: ["notifications", unreadOnly],
    queryFn: () => notificationsApi.list({ page_size: 50, unread_only: unreadOnly }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });

  async function invalidate() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["notifications"] }),
      queryClient.invalidateQueries({ queryKey: ["notifications", "unread"] }),
    ]);
  }

  async function markRead(id: string) {
    try {
      await notificationsApi.markRead(id);
      await invalidate();
    } catch (caught) {
      toast({
        title: "Mark read failed",
        description: caught instanceof ApiError ? describeApiError(caught) : "Try again later.",
        variant: "error",
      });
    }
  }

  async function markAll() {
    setBusy(true);
    try {
      await notificationsApi.markAllRead();
      toast({ title: "All caught up", description: "Every notification is marked as read.", variant: "success" });
      await invalidate();
    } catch (caught) {
      toast({
        title: "Mark all failed",
        description: caught instanceof ApiError ? describeApiError(caught) : "Try again later.",
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Inbox"
        title="Notifications"
        description="Approval results, KYC decisions, loan events, and deposit notices appear here."
        actions={
          <div className="flex flex-wrap items-center gap-space-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => query.refetch()}
              loading={query.isFetching}
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Refresh
            </Button>
            <Button size="sm" onClick={markAll} loading={busy}>
              <CheckCheck aria-hidden="true" className="size-4" />
              Mark all read
            </Button>
          </div>
        }
      />

      <div className="flex w-full max-w-xs flex-col gap-space-3">
        <Label htmlFor="notification-filter">Show</Label>
        <Select
          id="notification-filter"
          value={unreadOnly ? "unread" : "all"}
          onChange={(event) => setUnreadOnly(event.target.value === "unread")}
        >
          <option value="all">All notifications</option>
          <option value="unread">Unread only</option>
        </Select>
      </div>

      {query.isError ? (
        <Alert variant="error" title="Notifications unavailable">
          The notification list could not be loaded.
        </Alert>
      ) : (query.data?.items ?? []).length === 0 ? (
        <div className="flex flex-col items-center gap-space-6 rounded-lg border border-border bg-card p-space-8 py-16 text-center">
          <span className="inline-flex size-12 items-center justify-center rounded-full bg-brand-accent/10 text-brand-accent">
            <Bell aria-hidden="true" className="size-5" />
          </span>
          <div className="flex flex-col gap-space-3">
            <p className="text-lg font-semibold text-ink-secondary">
              {query.isLoading ? "Loading notifications…" : "Nothing new"}
            </p>
            <p className="text-sm text-ink-tertiary">
              Decisions on your requests and banking alerts will appear here.
            </p>
          </div>
        </div>
      ) : (
        <ul className="flex flex-col gap-space-4">
          {(query.data?.items ?? []).map((notification) => (
            <li
              key={notification.id}
              className="flex flex-col gap-space-4 rounded-lg border border-border bg-card p-space-8"
            >
              <div className="flex flex-wrap items-start justify-between gap-space-6">
                <div className="flex min-w-0 flex-col gap-space-3">
                  <div className="flex flex-wrap items-center gap-space-4">
                    <span className="text-sm font-semibold text-ink-secondary">
                      {notification.title}
                    </span>
                    <span className="rounded-sm border border-border px-space-4 py-space-2 text-[10px] uppercase tracking-[0.12em] text-ink-tertiary">
                      {humanize(notification.category)}
                    </span>
                    {!notification.is_read ? (
                      <span className="rounded-sm bg-brand-accent/15 px-space-4 py-space-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-brand-accent">
                        Unread
                      </span>
                    ) : null}
                  </div>
                  <p className="text-sm leading-relaxed text-ink-tertiary">
                    {notification.message}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-space-3">
                  <span className="text-xs text-ink-tertiary">
                    {formatDateTime(notification.created_at)}
                  </span>
                  {!notification.is_read ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => markRead(notification.id)}
                    >
                      Mark read
                    </Button>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
