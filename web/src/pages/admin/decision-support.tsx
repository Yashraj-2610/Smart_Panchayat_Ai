import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BrainCircuit, Info, Play, Sparkles } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "../../components/page-header";
import { EmptyState, ErrorState, InlineLoading } from "../../components/states";
import { Badge, SeverityBadge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Select } from "../../components/ui/input";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "../../components/ui/table";
import { useToast } from "../../components/ui/toast";
import { ApiError, api } from "../../lib/api";
import { formatDate } from "../../lib/format";
import type { AnalysisResult, Recommendation } from "../../lib/types";

const RECOMMENDATION_STATUSES = ["Generated", "Under Review", "Approved", "Implemented", "Rejected"];

export function DecisionSupport() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);

  const recommendations = useQuery({
    queryKey: ["recommendations"],
    queryFn: () =>
      api.get<{ total_recommendations: number; high_priority_count: number; recommendations: Recommendation[] }>(
        "/sarpanch/ai/recommendations",
      ),
  });

  const runAnalysis = useMutation({
    mutationFn: () => api.post<AnalysisResult>("/sarpanch/ai/analyze"),
    onSuccess: (result) => {
      setAnalysis(result);
      toast({ title: "Analysis complete", description: `${result.analysis_metadata.successful_agents} domain agents returned findings.`, variant: "success" });
    },
    onError: (err) => toast({ title: "Analysis failed", description: err instanceof ApiError ? err.message : undefined, variant: "error" }),
  });

  const generate = useMutation({
    mutationFn: () => api.post<{ recommendations_created: number }>("/sarpanch/ai/recommendations/generate"),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["recommendations"] });
      toast({
        title: "Recommendations generated",
        description: result.recommendations_created === 0
          ? "No new issues needed a recommendation."
          : `${result.recommendations_created} new recommendation(s) created.`,
        variant: "success",
      });
    },
    onError: (err) => toast({ title: "Generation failed", description: err instanceof ApiError ? err.message : undefined, variant: "error" }),
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) =>
      api.patch(`/sarpanch/ai/recommendations/${id}`, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["recommendations"] });
      toast({ title: "Decision state updated", variant: "success" });
    },
    onError: (err) => toast({ title: "Update failed", description: err instanceof ApiError ? err.message : undefined, variant: "error" }),
  });

  return (
    <div>
      <PageHeader
        title="AI decision support"
        description="Six rule-based domain agents inspect recorded grievances. Scores and matched schemes are advisory only."
        actions={
          <>
            <Button variant="secondary" onClick={() => generate.mutate()} disabled={generate.isPending}>
              <Sparkles className="h-3.5 w-3.5" /> {generate.isPending ? "Generating…" : "Generate recommendations"}
            </Button>
            <Button onClick={() => runAnalysis.mutate()} disabled={runAnalysis.isPending}>
              <Play className="h-3.5 w-3.5" /> {runAnalysis.isPending ? "Analysing…" : "Run analysis"}
            </Button>
          </>
        }
      />

      <Card className="mb-4 border-primary/25 bg-muted/35">
        <CardContent className="flex flex-col gap-2 p-4 text-xs text-muted-foreground sm:flex-row sm:items-start">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <p className="leading-relaxed">
            <span className="font-medium text-foreground">How this works: </span>
            five domain agents (population, water, health, education, infrastructure) and a predictive agent score
            urgency from recorded issue counts and affected households. The priority score is
            <span className="font-medium text-foreground"> severity × domain weight × affected multiplier</span>.
            Confidence reflects data completeness. These are not validated forecasts and do not approve work, costs
            or funds.
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader><CardTitle>Priority ranking by domain</CardTitle></CardHeader>
          <CardContent className="p-0">
            {!analysis ? (
              <EmptyState
                icon={<BrainCircuit className="h-5 w-5" />}
                title="No analysis in this session"
                description="Run the analysis to see domain findings, scores and evidence."
                action={<Button size="sm" onClick={() => runAnalysis.mutate()} disabled={runAnalysis.isPending}>Run analysis</Button>}
              />
            ) : (
              <TableWrap>
                <Table>
                  <THead>
                    <TR>
                      <TH>Domain</TH>
                      <TH>Severity</TH>
                      <TH className="text-right">Affected</TH>
                      <TH className="text-right">Issues</TH>
                      <TH className="text-right">Score</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {analysis.priority_analysis.scored_issues.map((row) => (
                      <TR key={`${row.domain}-${row.agent_name}`}>
                        <TD className="font-medium">{row.domain}</TD>
                        <TD><SeverityBadge severity={row.severity} /></TD>
                        <TD className="text-right tabular-nums">{row.affected_count}</TD>
                        <TD className="text-right tabular-nums">{row.issues_count}</TD>
                        <TD className="text-right font-semibold tabular-nums">{row.priority_score.toFixed(1)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </TableWrap>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Analysis metadata</CardTitle></CardHeader>
          <CardContent>
            {analysis ? (
              <dl className="space-y-3 text-sm">
                <div className="flex justify-between"><dt className="text-muted-foreground">Agents run</dt><dd className="font-medium">{analysis.analysis_metadata.total_agents}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Successful</dt><dd className="font-medium">{analysis.analysis_metadata.successful_agents}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Average confidence</dt><dd className="font-medium">{Math.round(analysis.analysis_metadata.confidence_avg * 100)}%</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Top domain</dt><dd className="text-right font-medium">{analysis.priority_analysis.top_priority_domain ?? "—"}</dd></div>
                <div className="border-t border-border pt-3">
                  <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Priority recommendations</dt>
                  <dd>
                    <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
                      {analysis.priority_recommendations.map((item) => <li key={item}>• {item}</li>)}
                    </ul>
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-sm text-muted-foreground">Run an analysis to populate metadata.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {analysis && (
        <div className="mt-4">
          <h2 className="mb-3 text-sm font-semibold">Domain agent findings</h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {analysis.agent_results.map((agent) => (
              <Card key={agent.agent_name} className="flex flex-col">
                <CardHeader className="flex-row items-start justify-between gap-2 pb-2">
                  <div>
                    <CardTitle>{agent.agent_name}</CardTitle>
                    <p className="mt-0.5 text-xs text-muted-foreground">{agent.domain}</p>
                  </div>
                  <SeverityBadge severity={agent.severity} />
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-3 text-xs">
                  <div className="flex items-center justify-between rounded border border-border bg-muted/40 px-2.5 py-1.5">
                    <span className="text-muted-foreground">Confidence</span>
                    <span className="font-semibold">{Math.round((agent.confidence_score || 0) * 100)}%</span>
                  </div>
                  <div className="flex items-center justify-between rounded border border-border bg-muted/40 px-2.5 py-1.5">
                    <span className="text-muted-foreground">Affected residents</span>
                    <span className="font-semibold tabular-nums">{agent.affected_count}</span>
                  </div>
                  {agent.error ? (
                    <p className="rounded border border-[#f3cdca] bg-[#fdeceb] p-2 text-[#9c1c13] dark:border-[#4c2723] dark:bg-[#2d1614] dark:text-[#f0978d]">
                      Agent error: {agent.error}
                    </p>
                  ) : agent.issues_found.length === 0 ? (
                    <p className="text-muted-foreground">No elevated risk found in the recorded data.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {agent.issues_found.map((finding) => (
                        <li key={finding.issue}>
                          <p className="font-medium text-foreground">{finding.issue}</p>
                          {finding.description && <p className="text-muted-foreground">{finding.description}</p>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {agent.recommendations.length > 0 && (
                    <div className="border-t border-border pt-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Recommended actions</p>
                      <ul className="mt-1 space-y-1">
                        {agent.recommendations.map((item) => <li key={item}>• {item}</li>)}
                      </ul>
                    </div>
                  )}
                  <details className="border-t border-border pt-2">
                    <summary className="cursor-pointer text-primary">Evidence</summary>
                    <pre className="mt-2 overflow-x-auto rounded bg-muted p-2 text-[10px] leading-relaxed">
                      {JSON.stringify(agent.evidence, null, 2)}
                    </pre>
                  </details>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      <Card className="mt-6">
        <CardHeader className="flex-row items-start justify-between">
          <div>
            <CardTitle>Generated recommendations</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">
              {recommendations.data?.total_recommendations ?? 0} recommendations · {recommendations.data?.high_priority_count ?? 0} high priority (score ≥ 75)
            </p>
          </div>
          <Badge tone="info">Advisory</Badge>
        </CardHeader>
        <CardContent className="p-0">
          {recommendations.isLoading ? (
            <InlineLoading />
          ) : recommendations.isError ? (
            <ErrorState message="Recommendations could not be loaded." onRetry={() => recommendations.refetch()} />
          ) : (recommendations.data?.recommendations ?? []).length === 0 ? (
            <EmptyState
              title="No recommendations yet"
              description="Generate recommendations for unresolved grievances."
              action={<Button size="sm" variant="secondary" onClick={() => generate.mutate()}>Generate recommendations</Button>}
            />
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {(recommendations.data?.recommendations ?? []).map((rec) => (
                <li key={rec.id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-muted-foreground">{rec.recommendation_id}</span>
                        <Badge tone={rec.priority_score >= 75 ? "danger" : rec.priority_score >= 60 ? "warning" : "neutral"}>
                          Score {Math.round(rec.priority_score)}
                        </Badge>
                        {rec.category && <Badge>{rec.category}</Badge>}
                      </div>
                      <p className="mt-2 text-sm font-semibold">{rec.issue_title ?? `Issue #${rec.issue_id}`}</p>
                      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{rec.recommendation_text}</p>
                    </div>
                    <div className="w-48">
                      <label className="mb-1 block text-[11px] font-medium text-muted-foreground" htmlFor={`status-${rec.id}`}>
                        Decision state
                      </label>
                      <Select
                        id={`status-${rec.id}`}
                        value={rec.status}
                        onChange={(event) => updateStatus.mutate({ id: rec.id, status: event.target.value })}
                        disabled={updateStatus.isPending}
                      >
                        {RECOMMENDATION_STATUSES.map((item) => <option key={item}>{item}</option>)}
                      </Select>
                    </div>
                  </div>

                  <dl className="mt-3 grid gap-3 border-t border-border pt-3 text-xs sm:grid-cols-4">
                    <div><dt className="text-muted-foreground">Ward</dt><dd className="mt-0.5 font-medium">{rec.ward_number ?? "—"}</dd></div>
                    <div><dt className="text-muted-foreground">Households affected</dt><dd className="mt-0.5 font-medium">{rec.affected_households ?? "—"}</dd></div>
                    <div><dt className="text-muted-foreground">Matched schemes</dt><dd className="mt-0.5 font-medium">{rec.suggested_schemes?.length ? rec.suggested_schemes.join(", ") : "None matched"}</dd></div>
                    <div><dt className="text-muted-foreground">Estimated cost</dt><dd className="mt-0.5 font-medium">{rec.estimated_cost ? `₹${rec.estimated_cost}` : "Not provided"}</dd></div>
                  </dl>

                  {rec.evidence && (
                    <details className="mt-3 text-xs">
                      <summary className="cursor-pointer text-primary">Why this score</summary>
                      <pre className="mt-2 overflow-x-auto rounded bg-muted p-3 text-[10px] leading-relaxed">
                        {JSON.stringify(rec.evidence, null, 2)}
                      </pre>
                    </details>
                  )}
                  <p className="mt-2 text-[11px] text-muted-foreground">Created {formatDate(rec.created_at)}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
