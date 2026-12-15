import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, Check, FileText, Printer, Trash2, UsersRound } from "lucide-react";
import { useMemo, useState } from "react";
import { PageHeader } from "../../components/page-header";
import { EmptyState, ErrorState, InlineLoading } from "../../components/states";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Dialog } from "../../components/ui/dialog";
import { Field, Input, Select, Textarea } from "../../components/ui/input";
import { useToast } from "../../components/ui/toast";
import { ApiError, api } from "../../lib/api";
import { formatDate } from "../../lib/format";
import type { AnalysisResult, Issue, Meeting } from "../../lib/types";

interface ActionItem {
  title: string;
  owner: string;
  status: "Open" | "Done";
}

export function GramSabha() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState({ title: "", meeting_date: new Date().toISOString().slice(0, 10), agenda: "" });
  const [draft, setDraft] = useState<{ decisions: string; action_items: ActionItem[]; status: string; agenda: string }>({
    decisions: "",
    action_items: [],
    status: "Scheduled",
    agenda: "",
  });
  const [newAction, setNewAction] = useState({ title: "", owner: "" });

  const meetings = useQuery({
    queryKey: ["meetings"],
    queryFn: () => api.get<Meeting[]>("/sarpanch/gram-sabha"),
  });
  const issues = useQuery({
    queryKey: ["admin-issues", "priority"],
    queryFn: () => api.get<Issue[]>("/sarpanch/issues?limit=200"),
  });
  const topIssues = useMemo(() => {
    const order = { Critical: 0, High: 1, Medium: 2, Low: 3 } as Record<string, number>;
    return (issues.data ?? [])
      .filter((issue) => issue.status !== "Resolved" && issue.status !== "Rejected")
      .sort((a, b) => (order[a.priority] ?? 9) - (order[b.priority] ?? 9) || b.affected_count - a.affected_count)
      .slice(0, 10);
  }, [issues.data]);

  const selected = meetings.data?.find((meeting) => meeting.id === selectedId) ?? null;

  const selectMeeting = (meeting: Meeting) => {
    setSelectedId(meeting.id);
    setDraft({
      decisions: meeting.decisions ?? "",
      action_items: (meeting.action_items ?? []).map((item) => ({
        title: item.title ?? "",
        owner: item.owner ?? "",
        status: (item.status === "Done" ? "Done" : "Open") as "Open" | "Done",
      })),
      status: meeting.status,
      agenda: (meeting.agenda ?? []).join("\n"),
    });
  };

  const createMeeting = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.post<Meeting>("/sarpanch/gram-sabha", payload),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["meetings"] });
      setCreateOpen(false);
      setForm({ title: "", meeting_date: new Date().toISOString().slice(0, 10), agenda: "" });
      selectMeeting(created);
      toast({ title: "Meeting created", variant: "success" });
    },
    onError: (err) => toast({ title: "Could not create meeting", description: err instanceof ApiError ? err.message : undefined, variant: "error" }),
  });

  const saveMeeting = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.patch<Meeting>(`/sarpanch/gram-sabha/${selectedId}`, payload),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["meetings"] });
      selectMeeting(updated);
      toast({ title: "Meeting minutes saved", variant: "success" });
    },
    onError: (err) => toast({ title: "Save failed", description: err instanceof ApiError ? err.message : undefined, variant: "error" }),
  });

  const runAnalysis = useMutation({
    mutationFn: () => api.post<AnalysisResult>("/sarpanch/ai/analyze"),
    onSuccess: (result) => {
      const lines = topIssues.slice(0, 5).map((issue) => `${issue.title} (Ward ${issue.ward_number ?? "—"}, ${issue.priority})`);
      const summaryLine = `Priority domain: ${result.priority_analysis.top_priority_domain ?? "not determined"}`;
      setForm((current) => ({
        ...current,
        title: current.title || "Gram Sabha meeting — village development priorities",
        agenda: [summaryLine, ...lines].join("\n"),
      }));
      toast({ title: "Agenda prepared from current analysis", variant: "success" });
    },
    onError: (err) => toast({ title: "Analysis failed", description: err instanceof ApiError ? err.message : undefined, variant: "error" }),
  });

  const addAction = () => {
    if (!newAction.title.trim()) return;
    setDraft((current) => ({
      ...current,
      action_items: [...current.action_items, { title: newAction.title.trim(), owner: newAction.owner.trim(), status: "Open" }],
    }));
    setNewAction({ title: "", owner: "" });
  };

  const save = () => {
    saveMeeting.mutate({
      decisions: draft.decisions,
      status: draft.status,
      agenda: draft.agenda.split("\n").map((line) => line.trim()).filter(Boolean),
      action_items: draft.action_items,
    });
  };

  return (
    <div>
      <PageHeader
        title="Gram Sabha workspace"
        description="Prepare the agenda from live priorities, record decisions and track action items."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <CalendarPlus className="h-4 w-4" /> New meeting
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[0.9fr_1.6fr]">
        <Card>
          <CardHeader><CardTitle>Meetings</CardTitle></CardHeader>
          <CardContent className="p-0">
            {meetings.isLoading ? (
              <InlineLoading />
            ) : meetings.isError ? (
              <ErrorState message="Meetings could not be loaded." onRetry={() => meetings.refetch()} />
            ) : (meetings.data ?? []).length === 0 ? (
              <EmptyState
                icon={<UsersRound className="h-5 w-5" />}
                title="No meetings recorded"
                description="Create the first Gram Sabha meeting and build its agenda."
                action={<Button size="sm" onClick={() => setCreateOpen(true)}>New meeting</Button>}
              />
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {(meetings.data ?? []).map((meeting) => (
                  <li key={meeting.id}>
                    <button
                      type="button"
                      onClick={() => selectMeeting(meeting)}
                      className={`w-full px-4 py-3 text-left transition-colors hover:bg-muted/50 ${selectedId === meeting.id ? "bg-muted/60" : ""}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium">{meeting.title}</p>
                        <Badge tone={meeting.status === "Completed" ? "success" : meeting.status === "Cancelled" ? "danger" : "info"}>{meeting.status}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{formatDate(meeting.meeting_date)} · {meeting.agenda.length} agenda items</p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          {!selected ? (
            <EmptyState
              icon={<FileText className="h-5 w-5" />}
              title="Select a meeting"
              description="Choose a meeting to edit its agenda, decisions and action items."
            />
          ) : (
            <>
              <CardHeader className="flex-row items-start justify-between gap-3">
                <div>
                  <CardTitle>{selected.title}</CardTitle>
                  <p className="mt-1 text-xs text-muted-foreground">{formatDate(selected.meeting_date)}</p>
                </div>
                <div className="flex gap-2 no-print">
                  <Button variant="secondary" size="sm" onClick={() => window.print()}>
                    <Printer className="h-3.5 w-3.5" /> Print minutes
                  </Button>
                  <Button size="sm" onClick={save} disabled={saveMeeting.isPending}>
                    {saveMeeting.isPending ? "Saving…" : "Save"}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Meeting status" htmlFor="m_status">
                    <Select id="m_status" value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value })}>
                      <option>Scheduled</option>
                      <option>Completed</option>
                      <option>Cancelled</option>
                    </Select>
                  </Field>
                  <div className="flex items-end">
                    <Button variant="secondary" size="sm" onClick={() => runAnalysis.mutate()} disabled={runAnalysis.isPending}>
                      {runAnalysis.isPending ? "Preparing…" : "Pre-fill agenda from AI priorities"}
                    </Button>
                  </div>
                </div>

                <Field label="Agenda" htmlFor="agenda" hint="One item per line.">
                  <Textarea id="agenda" value={draft.agenda} onChange={(event) => setDraft({ ...draft, agenda: event.target.value })} rows={6} />
                </Field>

                <Field label="Decisions and resolutions" htmlFor="decisions">
                  <Textarea id="decisions" value={draft.decisions} onChange={(event) => setDraft({ ...draft, decisions: event.target.value })} rows={4} placeholder="Record the decision taken for each agenda item." />
                </Field>

                <div>
                  <p className="text-xs font-medium text-muted-foreground">Action items</p>
                  {draft.action_items.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">No action items recorded.</p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {draft.action_items.map((item, index) => (
                        <li key={`${item.title}-${index}`} className="flex items-center gap-2 rounded border border-border px-3 py-2">
                          <button
                            type="button"
                            aria-label={item.status === "Done" ? "Mark as open" : "Mark as done"}
                            onClick={() =>
                              setDraft((current) => ({
                                ...current,
                                action_items: current.action_items.map((entry, i) =>
                                  i === index ? { ...entry, status: entry.status === "Done" ? "Open" : "Done" } : entry,
                                ),
                              }))
                            }
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${item.status === "Done" ? "border-success bg-success text-white" : "border-input"}`}
                          >
                            {item.status === "Done" && <Check className="h-3 w-3" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <p className={`text-sm ${item.status === "Done" ? "line-through text-muted-foreground" : ""}`}>{item.title}</p>
                            {item.owner && <p className="text-[11px] text-muted-foreground">{item.owner}</p>}
                          </div>
                          <button
                            type="button"
                            aria-label="Remove action item"
                            onClick={() => setDraft((current) => ({ ...current, action_items: current.action_items.filter((_, i) => i !== index) }))}
                            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <Input value={newAction.title} onChange={(event) => setNewAction({ ...newAction, title: event.target.value })} placeholder="Action item" aria-label="Action item title" />
                    <Input value={newAction.owner} onChange={(event) => setNewAction({ ...newAction, owner: event.target.value })} placeholder="Owner (optional)" aria-label="Action item owner" className="sm:w-48" />
                    <Button variant="secondary" onClick={addAction} disabled={!newAction.title.trim()}>Add</Button>
                  </div>
                </div>
              </CardContent>
            </>
          )}
        </Card>
      </div>

      {selected && (
        <div className="hidden print:block">
          <h1 className="text-xl font-semibold">Gram Sabha minutes</h1>
          <p className="mt-1 text-sm">Alandi Gram Panchayat · {formatDate(selected.meeting_date)}</p>
          <h2 className="mt-6 text-base font-semibold">{selected.title}</h2>
          <h3 className="mt-4 text-sm font-semibold">Agenda</h3>
          <ol className="mt-1 list-decimal pl-5 text-sm">
            {draft.agenda.split("\n").filter(Boolean).map((line) => <li key={line}>{line}</li>)}
          </ol>
          <h3 className="mt-4 text-sm font-semibold">Decisions</h3>
          <p className="mt-1 whitespace-pre-wrap text-sm">{draft.decisions || "No decisions recorded."}</p>
          <h3 className="mt-4 text-sm font-semibold">Action items</h3>
          <ul className="mt-1 list-disc pl-5 text-sm">
            {draft.action_items.map((item) => (
              <li key={item.title}>{item.title}{item.owner ? ` — ${item.owner}` : ""} ({item.status})</li>
            ))}
          </ul>
        </div>
      )}

      <Dialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="New Gram Sabha meeting"
        description="Set the date and agenda. You can pre-fill the agenda from current priorities."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button
              onClick={() => {
                if (form.title.trim().length < 3) {
                  toast({ title: "Enter a meeting title", variant: "error" });
                  return;
                }
                createMeeting.mutate({
                  title: form.title.trim(),
                  meeting_date: form.meeting_date,
                  agenda: form.agenda.split("\n").map((line) => line.trim()).filter(Boolean),
                  action_items: [],
                });
              }}
              disabled={createMeeting.isPending}
            >
              {createMeeting.isPending ? "Creating…" : "Create meeting"}
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <Field label="Title" htmlFor="meeting_title" required>
            <Input id="meeting_title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
          </Field>
          <Field label="Meeting date" htmlFor="meeting_date" required>
            <Input id="meeting_date" type="date" value={form.meeting_date} onChange={(event) => setForm({ ...form, meeting_date: event.target.value })} />
          </Field>
          <Field label="Agenda" htmlFor="meeting_agenda" hint="One item per line. Leave empty to prepare later.">
            <Textarea id="meeting_agenda" value={form.agenda} onChange={(event) => setForm({ ...form, agenda: event.target.value })} rows={4} />
          </Field>
          {topIssues.length > 0 && (
            <Button variant="secondary" size="sm" onClick={() => runAnalysis.mutate()}>
              Pre-fill from top {Math.min(5, topIssues.length)} open grievances
            </Button>
          )}
        </div>
      </Dialog>
    </div>
  );
}
