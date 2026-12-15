import { useQuery } from "@tanstack/react-query";
import { Bell, ClipboardCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { PageHeader } from "../../components/page-header";
import { EmptyState, ErrorState, InlineLoading } from "../../components/states";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { api } from "../../lib/api";
import { relativeTime } from "../../lib/format";
import type { NotificationItem } from "../../lib/types";

export function Notifications() {
  const notifications = useQuery({
    queryKey: ["my-notifications"],
    queryFn: () => api.get<NotificationItem[]>("/household/my/notifications"),
  });

  return (
    <div>
      <PageHeader
        title="Notifications"
        description="Updates generated from your household's grievance activity."
      />

      {notifications.isLoading ? (
        <InlineLoading />
      ) : notifications.isError ? (
        <Card><ErrorState message="Notifications could not be loaded." onRetry={() => notifications.refetch()} /></Card>
      ) : (notifications.data ?? []).length === 0 ? (
        <Card>
          <EmptyState
            icon={<Bell className="h-5 w-5" />}
            title="No notifications"
            description="Activity on your grievances will appear here."
            action={<Button asChild size="sm" variant="secondary"><Link to="/app/issues/new">Report an issue</Link></Button>}
          />
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {(notifications.data ?? []).map((item) => (
              <li key={item.id} className="flex items-start gap-3 p-4">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded bg-secondary text-secondary-foreground">
                  <ClipboardCheck className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{item.title}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{item.body}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{relativeTime(item.created_at)}</p>
                </div>
                <Link to="/app/issues" className="text-xs font-medium text-primary hover:underline">
                  View
                </Link>
              </li>
            ))}
          </ul>
          <CardContent className="border-t border-border py-3">
            <p className="text-[11px] text-muted-foreground">
              Notifications are derived from real grievance events. Email or SMS delivery is not enabled.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
