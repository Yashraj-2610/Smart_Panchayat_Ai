import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Info } from "lucide-react";
import { useMemo, useState } from "react";
import { PageHeader } from "../../components/page-header";
import { EmptyState, ErrorState, InlineLoading } from "../../components/states";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Select } from "../../components/ui/input";
import { useToast } from "../../components/ui/toast";
import { ApiError, api } from "../../lib/api";
import { formatDate } from "../../lib/format";
import type { Recommendation } from "../../lib/types";

const DEPARTMENT_BY_CATEGORY: Record<string, string> = {
  Water: "Water Supply & Sanitation Department",
  Sanitation: "Water Supply & Sanitation Department",
  Health: "Primary Health Centre",
  Education: "Zilla Parishad Education Department",
  "Road & Infrastructure": "Public Works Department",
  Agriculture: "Agriculture Department",
  Electricity: "Electricity Distribution Company",
  Other: "Gram Panchayat General Fund",
};

export function Planning() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [filter, setFilter] = useState("");

  const recommendations = useQuery({
    queryKey: ["recommendations"],
    queryFn: () =>
      api.get<{ recommendations: Recommendation[] }>("/sarpanch/ai/recommendations"),
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) =>
      api.patch(`/sarpanch/ai/recommendations/${id}`, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["recommendations"] });
      toast({ title: "Plan status updated", variant: "success" });
    },
    onError: (err) => toast({ title: "Update failed", description: err instanceof ApiError ? err.message : undefined, variant: "error" }),
  });

  const proposals = useMemo(() => {
    const rows = recommendations.data?.recommendations ?? [];
    return filter ? rows.filter((row) => row.status === filter) : rows;
  }, [recommendations.data, filter]);

  return (
    <div>
      <PageHeader
        title="Development proposals"
        description="Prioritised proposals derived from AI recommendations. Approve or return each proposal for review."
        actions={
          <Select value={filter} onChange={(event) => setFilter(event.target.value)} className="w-48" aria-label="Filter by status">
            <option value="">All states</option>
            {["Generated", "Under Review", "Approved", "Implemented", "Rejected"].map((item) => <option key={item}>{item}</option>)}
          </Select>
        }
      />

      <Card className="mb-4 border-primary/25 bg-muted/35">
        <CardContent className="flex flex-col gap-2 p-4 text-xs text-muted-foreground sm:flex-row">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <p className="leading-relaxed">
            Proposals inherit their priority score from the decision support analysis. Costs and timelines appear only
            when an official enters a validated estimate. Budget-constrained annual optimisation is future work and is
            not implemented here.
          </p>
        </CardContent>
      </Card>

      {recommendations.isLoading ? (
        <InlineLoading />
      ) : recommendations.isError ? (
        <Card><ErrorState message="Proposals could not be loaded." onRetry={() => recommendations.refetch()} /></Card>
      ) : proposals.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CalendarClock className="h-5 w-5" />}
            title="No proposals"
            description="Generate recommendations from unresolved grievances in AI decision support."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {proposals.map((proposal, index) => (
            <Card key={proposal.id} className="print-block">
              <CardContent className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Priority {index + 1}</span>
                      <Badge tone={proposal.priority_score >= 75 ? "danger" : proposal.priority_score >= 60 ? "warning" : "neutral"}>
                        Score {Math.round(proposal.priority_score)}
                      </Badge>
                      <Badge tone={proposal.status === "Approved" || proposal.status === "Implemented" ? "success" : proposal.status === "Rejected" ? "danger" : "info"}>
                        {proposal.status}
                      </Badge>
                    </div>
                    <h2 className="mt-2 text-sm font-semibold">{proposal.issue_title ?? `Issue #${proposal.issue_id}`}</h2>
                    <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{proposal.recommendation_text}</p>
                  </div>
                  <Select
                    value={proposal.status}
                    onChange={(event) => updateStatus.mutate({ id: proposal.id, status: event.target.value })}
                    className="w-44"
                    aria-label={`Plan status for ${proposal.issue_title ?? proposal.id}`}
                  >
                    {["Generated", "Under Review", "Approved", "Implemented", "Rejected"].map((item) => <option key={item}>{item}</option>)}
                  </Select>
                </div>

                <dl className="mt-4 grid gap-3 border-t border-border pt-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <dt className="text-muted-foreground">Responsible department</dt>
                    <dd className="mt-0.5 font-medium">{DEPARTMENT_BY_CATEGORY[proposal.category ?? "Other"] ?? DEPARTMENT_BY_CATEGORY.Other}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Ward</dt>
                    <dd className="mt-0.5 font-medium">{proposal.ward_number ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Households affected</dt>
                    <dd className="mt-0.5 font-medium">{proposal.affected_households ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Estimated cost</dt>
                    <dd className="mt-0.5 font-medium">{proposal.estimated_cost ? `₹${proposal.estimated_cost}` : "Not entered"}</dd>
                  </div>
                </dl>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <span>Matched schemes: {proposal.suggested_schemes?.length ? proposal.suggested_schemes.join(", ") : "None"}</span>
                  <span>·</span>
                  <span>Created {formatDate(proposal.created_at)}</span>
                  {proposal.status === "Generated" && (
                    <Button size="sm" variant="secondary" className="ml-auto" onClick={() => updateStatus.mutate({ id: proposal.id, status: "Under Review" })}>
                      Send for review
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
