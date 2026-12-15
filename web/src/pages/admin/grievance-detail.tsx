import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, BrainCircuit, ClipboardList, Home, MapPin } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PageHeader } from "../../components/page-header";
import { ErrorState, InlineLoading } from "../../components/states";
import { Badge, PriorityBadge, StatusBadge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Field, Input, Select, Textarea } from "../../components/ui/input";
import { useToast } from "../../components/ui/toast";
import { ApiError, api } from "../../lib/api";
import { formatDate, formatDateTime } from "../../lib/format";
import type { Issue } from "../../lib/types";

const LIFECYCLE = ["Submitted", "Under Review", "In Progress", "Resolved", "Rejected"];

export function GrievanceDetail() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [form, setForm] = useState({ status: "", assigned_to: "", note: "" });

  const issue = useQuery({
    queryKey: ["admin-issue", id],
    queryFn: () => api.get<Issue>(`/sarpanch/issues/${id}`),
    enabled: !!id,
  });

  const update = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.patch<Issue>(`/sarpanch/issues/${id}`, payload),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["admin-issue", id] });
      queryClient.invalidateQueries({ queryKey: ["admin-issues"] });
      queryClient.invalidateQueries({ queryKey: ["admin-overview"] });
      setForm({ status: "", assigned_to: "", note: "" });
      toast({ title: "Grievance updated", description: `Status: ${updated.status}`, variant: "success" });
    },
    onError: (err) => toast({ title: "Update failed", description: err instanceof ApiError ? err.message : undefined, variant: "error" }),
  });

  const submitUpdate = () => {
    const payload: Record<string, unknown> = {};
    if (form.status) payload.status = form.status;
    if (form.assigned_to.trim()) payload.assigned_to = form.assigned_to.trim();
    if (form.note.trim()) payload.note = form.note.trim();
    if (Object.keys(payload).length === 0) {
      toast({ title: "Nothing to update", description: "Select a status or enter a note.", variant: "error" });
      return;
    }
    if (form.status === "Resolved" && !form.note.trim()) {
      toast({ title: "Resolution note required", description: "Describe the action taken before closing.", variant: "error" });
      return;
    }
    update.mutate(payload);
  };

  if (issue.isLoading) return <InlineLoading />;
  if (issue.isError || !issue.data) {
    return <ErrorState message="This grievance could not be loaded." onRetry={() => issue.refetch()} />;
  }

  const data = issue.data;
  const isClosed = data.status === "Resolved" || data.status === "Rejected";

  return (
    <div>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground">
        <Link to="/admin/grievances"><ArrowLeft className="h-3.5 w-3.5" /> Back to register</Link>
      </Button>

      <PageHeader
        title={data.title}
        description={`${data.issue_id} · reported ${formatDate(data.created_at)}`}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge status={data.status} />
            <PriorityBadge priority={data.priority} />
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Grievance details</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm leading-relaxed">{data.description}</p>
              <dl className="grid gap-4 border-t border-border pt-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">Category</dt>
                  <dd className="mt-1">{data.category}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">Affected households</dt>
                  <dd className="mt-1 tabular-nums">{data.affected_count}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">Ward</dt>
                  <dd className="mt-1 flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-muted-foreground" /> {data.ward_name ?? `Ward ${data.ward_number ?? "—"}`}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">Household</dt>
                  <dd className="mt-1">
                    {data.household_id ? (
                      <Link to={`/admin/households/${data.household_id}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
                        <Home className="h-3.5 w-3.5" /> {data.household_code ?? "Open record"}
                      </Link>
                    ) : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">Assigned officer</dt>
                  <dd className="mt-1">{data.assigned_to ?? "Not assigned"}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">Last updated</dt>
                  <dd className="mt-1">{formatDateTime(data.updated_at)}</dd>
                </div>
              </dl>
              {data.resolution_notes && (
                <div className="rounded-md border border-[#bfe3d3] bg-[#e6f4ee] p-3 text-sm text-[#0f6b4c] dark:border-[#1c473a] dark:bg-[#0d2a22] dark:text-[#6fd3ac]">
                  <p className="text-[11px] font-semibold uppercase tracking-wide">Resolution note</p>
                  <p className="mt-1">{data.resolution_notes}</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Action and status history</CardTitle>
            </CardHeader>
            <CardContent>
              {(data.timeline ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No recorded actions yet.</p>
              ) : (
                <ol className="space-y-4 border-l border-border pl-4">
                  {(data.timeline ?? []).map((entry) => (
                    <li key={entry.id} className="relative">
                      <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-primary" />
                      <p className="text-sm font-medium">
                        {entry.to_status ?? "Note"}
                        {entry.from_status && entry.from_status !== entry.to_status && (
                          <span className="font-normal text-muted-foreground"> · from {entry.from_status}</span>
                        )}
                      </p>
                      {entry.note && <p className="mt-1 text-sm text-muted-foreground">{entry.note}</p>}
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {formatDateTime(entry.created_at)} · {entry.actor_role ?? "System"}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>

          {data.recommendation && (
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>AI decision support</CardTitle>
                <Badge tone="accent">{Math.round(data.recommendation.priority_score)} / 100</Badge>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p>{data.recommendation.recommendation_text}</p>
                <p className="text-xs text-muted-foreground">
                  Status: {data.recommendation.status} · {data.recommendation.recommendation_id}
                </p>
                <Button asChild variant="secondary" size="sm">
                  <Link to="/admin/decision-support"><BrainCircuit className="h-3.5 w-3.5" /> Open decision support</Link>
                </Button>
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Record an action</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <Field label="New status" htmlFor="status">
                <Select id="status" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
                  <option value="">Keep current status</option>
                  {LIFECYCLE.map((item) => <option key={item}>{item}</option>)}
                </Select>
              </Field>
              <Field label="Assign to officer" htmlFor="assignee" hint="Name or designation. Appears in the timeline.">
                <Input id="assignee" value={form.assigned_to} onChange={(event) => setForm({ ...form, assigned_to: event.target.value })} placeholder="e.g. Water Supply Supervisor" />
              </Field>
              <Field
                label="Action note"
                htmlFor="note"
                hint={form.status === "Resolved" ? "Required for resolution." : "Optional for other updates."}
              >
                <Textarea id="note" value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} rows={4} placeholder="What was done, inspected or decided?" />
              </Field>
              <Button onClick={submitUpdate} disabled={update.isPending} className="w-full">
                {update.isPending ? "Saving…" : "Save action"}
              </Button>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Status changes and notes are written to the grievance timeline and the audit log. Reopen a closed
                grievance by selecting “Under Review”.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Lifecycle</CardTitle></CardHeader>
            <CardContent>
              <ol className="space-y-2 text-sm">
                {LIFECYCLE.map((step) => {
                  const active = step === data.status;
                  const passed = LIFECYCLE.indexOf(step) < LIFECYCLE.indexOf(data.status) && !isClosed;
                  return (
                    <li key={step} className="flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${active ? "bg-primary" : passed ? "bg-success" : "bg-border"}`} />
                      <span className={active ? "font-medium" : "text-muted-foreground"}>{step}</span>
                      {active && <Badge tone="info" className="ml-auto">Current</Badge>}
                    </li>
                  );
                })}
              </ol>
              <p className="mt-3 flex items-start gap-1.5 border-t border-border pt-3 text-[11px] text-muted-foreground">
                <ClipboardList className="mt-0.5 h-3 w-3 shrink-0" />
                The backend supports these five status values. “Assigned” is tracked with the assignee field.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
