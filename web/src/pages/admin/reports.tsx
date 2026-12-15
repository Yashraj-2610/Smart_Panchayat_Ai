import { useQuery } from "@tanstack/react-query";
import { Download, FileText, Printer } from "lucide-react";
import { PageHeader } from "../../components/page-header";
import { ErrorState, InlineLoading } from "../../components/states";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { api } from "../../lib/api";
import { downloadCsv, formatDate, formatNumber } from "../../lib/format";
import type { HouseholdRow, Issue, ReportSummary, WardAnalytics } from "../../lib/types";

export function Reports() {
  const summary = useQuery({
    queryKey: ["report-summary"],
    queryFn: () => api.get<ReportSummary>("/sarpanch/reports/summary"),
  });
  const wards = useQuery({
    queryKey: ["ward-analytics"],
    queryFn: () => api.get<WardAnalytics[]>("/sarpanch/analytics/wards"),
  });
  const issues = useQuery({
    queryKey: ["admin-issues", "reports"],
    queryFn: () => api.get<Issue[]>("/sarpanch/issues?limit=1000"),
  });
  const households = useQuery({
    queryKey: ["admin-households", "reports"],
    queryFn: () => api.get<HouseholdRow[]>("/sarpanch/households?limit=500"),
  });

  const exportIssues = () => {
    const rows = issues.data ?? [];
    downloadCsv(`grievance-report-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Issue ID", "Title", "Category", "Ward", "Priority", "Status", "Affected households", "Assigned to", "Reported", "Resolved"],
      ...rows.map((issue) => [
        issue.issue_id,
        issue.title,
        issue.category,
        issue.ward_number ?? "",
        issue.priority,
        issue.status,
        issue.affected_count,
        issue.assigned_to ?? "",
        issue.created_at,
        issue.resolved_at ?? "",
      ]),
    ]);
  };

  const exportWards = () => {
    downloadCsv(`ward-report-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Ward", "Ward name", "Households", "Population", "Grievances", "High priority"],
      ...(wards.data ?? []).map((ward) => [
        ward.ward_number,
        ward.ward_name,
        ward.households,
        ward.population,
        ward.issues_count,
        ward.high_priority_issues,
      ]),
    ]);
  };

  const exportHouseholds = () => {
    downloadCsv(`household-report-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Household ID", "Head", "Ward", "Category", "Members", "Open grievances"],
      ...(households.data ?? []).map((row) => [
        row.household_id,
        row.head_name,
        row.ward_number ?? "",
        row.household_type,
        row.total_members,
        row.open_issues,
      ]),
    ]);
  };

  const exportAi = () => {
    const recs = summary.data?.ai_recommendations.recommendations ?? [];
    downloadCsv(`ai-recommendations-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Recommendation ID", "Issue", "Category", "Ward", "Priority score", "Status", "Schemes", "Explanation"],
      ...recs.map((rec) => [
        rec.recommendation_id,
        rec.issue_title ?? "",
        rec.category ?? "",
        rec.ward_number ?? "",
        rec.priority_score,
        rec.status,
        (rec.suggested_schemes ?? []).join("; "),
        rec.recommendation_text,
      ]),
    ]);
  };

  if (summary.isLoading) return <InlineLoading />;
  if (summary.isError || !summary.data) {
    return <ErrorState message="The report data could not be loaded." onRetry={() => summary.refetch()} />;
  }

  const report = summary.data;
  const population = report.population_statistics;
  const statistics = report.issue_statistics;

  return (
    <div>
      <PageHeader
        title="Reports and exports"
        description="Generate the Gram Panchayat development report from live records. Print to PDF from the browser."
        actions={
          <Button onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> Print / save as PDF
          </Button>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4 no-print">
        {[
          { label: "Grievance report", onClick: exportIssues, disabled: !(issues.data ?? []).length, hint: `${issues.data?.length ?? 0} records` },
          { label: "Ward report", onClick: exportWards, disabled: !(wards.data ?? []).length, hint: `${wards.data?.length ?? 0} wards` },
          { label: "Household report", onClick: exportHouseholds, disabled: !(households.data ?? []).length, hint: `${households.data?.length ?? 0} households` },
          { label: "AI recommendation report", onClick: exportAi, disabled: !report.ai_recommendations.recommendations.length, hint: `${report.ai_recommendations.total_recommendations} recommendations` },
        ].map((item) => (
          <Card key={item.label} className="flex flex-col justify-between p-4">
            <div>
              <p className="text-sm font-medium">{item.label}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{item.hint}</p>
            </div>
            <Button variant="secondary" size="sm" className="mt-3" onClick={item.onClick} disabled={item.disabled}>
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
          </Card>
        ))}
      </div>

      <Card className="print-block">
        <CardHeader className="border-b border-border">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Gram Panchayat development report</p>
              <CardTitle className="mt-1 text-lg">{report.village}</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">Generated {formatDate(report.generated_on)} · Alandi, Pune, Maharashtra</p>
            </div>
            <FileText className="h-5 w-5 text-muted-foreground" />
          </div>
        </CardHeader>
        <CardContent className="space-y-6 pt-5">
          <section>
            <h2 className="text-sm font-semibold">Executive summary</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{report.executive_summary}</p>
          </section>

          <section>
            <h2 className="text-sm font-semibold">Population profile</h2>
            <dl className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Households", formatNumber(population.total_households)],
                ["Population", formatNumber(population.total_population)],
                ["Male / female", `${formatNumber(population.male_population)} / ${formatNumber(population.female_population)}`],
                ["Children", formatNumber(population.children)],
                ["Adults", formatNumber(population.adults)],
                ["Senior citizens", formatNumber(population.senior_citizens)],
                ["Literacy rate", `${population.literacy_rate}%`],
                ["Employment rate", `${population.employment_rate}%`],
              ].map(([label, value]) => (
                <div key={label} className="rounded border border-border p-3">
                  <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</dt>
                  <dd className="mt-1 text-sm font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section>
            <h2 className="text-sm font-semibold">Grievance summary</h2>
            <div className="mt-2 grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded border border-border p-3">
                <p className="text-xs text-muted-foreground">Status</p>
                <ul className="mt-1.5 space-y-1">
                  <li className="flex justify-between"><span>Total</span><span className="font-medium tabular-nums">{statistics.total_issues}</span></li>
                  <li className="flex justify-between"><span>Awaiting review</span><span className="font-medium tabular-nums">{statistics.pending_issues}</span></li>
                  <li className="flex justify-between"><span>In progress</span><span className="font-medium tabular-nums">{statistics.in_progress_issues}</span></li>
                  <li className="flex justify-between"><span>Resolved</span><span className="font-medium tabular-nums">{statistics.resolved_issues}</span></li>
                </ul>
              </div>
              <div className="rounded border border-border p-3">
                <p className="text-xs text-muted-foreground">By priority</p>
                <ul className="mt-1.5 space-y-1">
                  {Object.entries(statistics.by_priority).length === 0 ? (
                    <li className="text-muted-foreground">No records</li>
                  ) : (
                    Object.entries(statistics.by_priority).map(([key, value]) => (
                      <li key={key} className="flex justify-between"><span>{key}</span><span className="font-medium tabular-nums">{value}</span></li>
                    ))
                  )}
                </ul>
              </div>
            </div>
          </section>

          <section>
            <h2 className="text-sm font-semibold">Ward comparison</h2>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="py-2 pr-3">Ward</th>
                    <th className="py-2 pr-3 text-right">Households</th>
                    <th className="py-2 pr-3 text-right">Population</th>
                    <th className="py-2 pr-3 text-right">Grievances</th>
                    <th className="py-2 text-right">High priority</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(wards.data ?? []).map((ward) => (
                    <tr key={ward.ward_id}>
                      <td className="py-2 pr-3">{ward.ward_name}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{ward.households}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{ward.population}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{ward.issues_count}</td>
                      <td className="py-2 text-right tabular-nums">{ward.high_priority_issues}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="text-sm font-semibold">AI recommendations</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {report.ai_recommendations.total_recommendations} recommendations · {report.ai_recommendations.high_priority_count} high priority.
              Advisory only; no cost or fund allocation is approved by the model.
            </p>
            <ol className="mt-3 space-y-2">
              {report.ai_recommendations.recommendations.slice(0, 10).map((rec) => (
                <li key={rec.id} className="rounded border border-border p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">{rec.issue_title ?? rec.recommendation_id}</p>
                    <span className="text-xs font-semibold tabular-nums text-primary">Score {Math.round(rec.priority_score)}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{rec.recommendation_text}</p>
                </li>
              ))}
              {report.ai_recommendations.recommendations.length === 0 && (
                <li className="text-sm text-muted-foreground">No recommendations generated.</li>
              )}
            </ol>
          </section>

          <p className="border-t border-border pt-3 text-[10px] text-muted-foreground">
            Generated from Smart Panchayat records. Synthetic demonstration data only. Verify all figures before an
            official Gram Sabha submission.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
