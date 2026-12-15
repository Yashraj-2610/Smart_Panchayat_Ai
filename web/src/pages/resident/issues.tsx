import { ClipboardList, PlusCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "../../components/page-header";
import { EmptyState, ErrorState, InlineLoading } from "../../components/states";
import { PriorityBadge, StatusBadge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Input, Select } from "../../components/ui/input";
import { formatDate, formatDateTime } from "../../lib/format";
import { useMyIssues } from "../../lib/hooks";

export function MyIssues() {
  const issues = useMyIssues();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (issues.data ?? []).filter((issue) => {
      if (status && issue.status !== status) return false;
      if (!term) return true;
      return (
        issue.title.toLowerCase().includes(term) ||
        issue.issue_id.toLowerCase().includes(term) ||
        issue.category.toLowerCase().includes(term)
      );
    });
  }, [issues.data, status, search]);

  return (
    <div>
      <PageHeader
        title="My grievances"
        description="Track every issue you reported and its status history."
        actions={
          <Button asChild>
            <Link to="/app/issues/new">
              <PlusCircle className="h-4 w-4" /> Report an issue
            </Link>
          </Button>
        }
      />

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by title, ID or category"
          className="sm:max-w-xs"
          aria-label="Search grievances"
        />
        <Select value={status} onChange={(event) => setStatus(event.target.value)} className="sm:w-48" aria-label="Filter by status">
          <option value="">All statuses</option>
          <option>Submitted</option>
          <option>Under Review</option>
          <option>In Progress</option>
          <option>Resolved</option>
          <option>Rejected</option>
        </Select>
      </div>

      {issues.isLoading ? (
        <InlineLoading />
      ) : issues.isError ? (
        <Card>
          <ErrorState message="Your grievances could not be loaded." onRetry={() => issues.refetch()} />
        </Card>
      ) : (issues.data ?? []).length === 0 ? (
        <Card>
          <EmptyState
            icon={<ClipboardList className="h-5 w-5" />}
            title="No grievances recorded"
            description="Report a problem in your ward. The Panchayat reviews every submission."
            action={<Button asChild size="sm"><Link to="/app/issues/new">Report an issue</Link></Button>}
          />
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState title="No matching grievances" description="Change the filters to see other records." />
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((issue) => (
            <Card key={issue.id} className="print-block">
              <CardContent className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-muted-foreground">{issue.issue_id}</span>
                      <StatusBadge status={issue.status} />
                      <PriorityBadge priority={issue.priority} />
                    </div>
                    <h2 className="mt-2 text-sm font-semibold">{issue.title}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">{issue.description}</p>
                  </div>
                  <div className="text-right text-xs text-muted-foreground">
                    <p>{issue.category}</p>
                    <p className="mt-0.5">Ward {issue.ward_number ?? "—"}</p>
                  </div>
                </div>

                <div className="mt-4 grid gap-3 border-t border-border pt-3 text-xs text-muted-foreground sm:grid-cols-3">
                  <p><span className="font-medium text-foreground">Reported:</span> {formatDate(issue.created_at)}</p>
                  <p><span className="font-medium text-foreground">Households affected:</span> {issue.affected_count}</p>
                  <p><span className="font-medium text-foreground">Assigned to:</span> {issue.assigned_to ?? "Panchayat office"}</p>
                </div>

                {issue.resolution_notes && (
                  <div className="mt-3 rounded-md border border-[#bfe3d3] bg-[#e6f4ee] p-3 text-xs text-[#0f6b4c] dark:border-[#1c473a] dark:bg-[#0d2a22] dark:text-[#6fd3ac]">
                    <span className="font-semibold">Resolution note: </span>
                    {issue.resolution_notes}
                  </div>
                )}

                {issue.timeline && issue.timeline.length > 0 && (
                  <details className="mt-3 text-xs">
                    <summary className="cursor-pointer text-primary hover:underline">View status history</summary>
                    <ol className="mt-3 space-y-2 border-l border-border pl-4">
                      {issue.timeline.map((entry) => (
                        <li key={entry.id} className="relative">
                          <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-primary" />
                          <p className="font-medium">
                            {entry.to_status ?? "Note"}
                            {entry.from_status && entry.from_status !== entry.to_status && (
                              <span className="font-normal text-muted-foreground"> · from {entry.from_status}</span>
                            )}
                          </p>
                          {entry.note && <p className="mt-0.5 text-muted-foreground">{entry.note}</p>}
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {formatDateTime(entry.created_at)}
                            {entry.actor_role ? ` · ${entry.actor_role}` : ""}
                          </p>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
