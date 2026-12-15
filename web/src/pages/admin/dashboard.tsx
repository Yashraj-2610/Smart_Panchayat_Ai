import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  ClipboardList,
  Home,
  TrendingUp,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PageHeader } from "../../components/page-header";
import { SectionHeader } from "../../components/page-header";
import { StatCard } from "../../components/stat-card";
import { EmptyState, ErrorState } from "../../components/states";
import { PriorityBadge, StatusBadge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { CardsSkeleton, Skeleton } from "../../components/ui/skeleton";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "../../components/ui/table";
import { api } from "../../lib/api";
import { formatDate, formatNumber, humanize, relativeTime } from "../../lib/format";
import type { ActivityFeed, DashboardOverview, Issue, Recommendation } from "../../lib/types";

const PRIORITY_COLORS: Record<string, string> = {
  Critical: "#b42318",
  High: "#b45309",
  Medium: "#16456b",
  Low: "#8b9bb0",
};

const ACTION_LABELS: Record<string, string> = {
  ISSUE_UPDATED: "Grievance updated",
  USER_LOGIN: "User signed in",
  USER_REGISTRATION: "Resident registered",
  PROFILE_UPDATED: "Profile updated",
  RECOMMENDATION_STATUS_UPDATED: "Recommendation reviewed",
  GRAM_SABHA_CREATED: "Gram Sabha meeting created",
  GRAM_SABHA_UPDATED: "Gram Sabha meeting updated",
  USER_ACTIVE_STATE_CHANGED: "Account state changed",
};

export function AdminDashboard() {
  const overview = useQuery({
    queryKey: ["admin-overview"],
    queryFn: () => api.get<DashboardOverview>("/sarpanch/dashboard/overview"),
  });
  const recentIssues = useQuery({
    queryKey: ["admin-issues", "recent"],
    queryFn: () => api.get<Issue[]>("/sarpanch/issues?limit=6"),
  });
  const activity = useQuery({
    queryKey: ["admin-activity"],
    queryFn: () => api.get<ActivityFeed>("/sarpanch/activity?limit=8"),
  });
  const trends = useQuery({
    queryKey: ["admin-trends"],
    queryFn: () => api.get<{ daily_issue_trend: { date: string; count: number }[] }>("/sarpanch/analytics/trends?days=30"),
  });
  const recommendations = useQuery({
    queryKey: ["recommendations"],
    queryFn: () => api.get<{ total_recommendations: number; high_priority_count: number; recommendations: Recommendation[] }>("/sarpanch/ai/recommendations"),
  });

  if (overview.isError) {
    return <ErrorState message="The dashboard could not be loaded." onRetry={() => overview.refetch()} />;
  }

  const population = overview.data?.population_summary;
  const issues = overview.data?.issue_statistics;
  const activeIssues = issues ? issues.total_issues - issues.resolved_issues : 0;

  const wardData = (overview.data?.ward_summary ?? []).map((ward) => ({
    name: `W${ward.ward_number}`,
    households: ward.households,
    issues: ward.issues_count,
  }));

  const priorityData = Object.entries(issues?.by_priority ?? {}).map(([name, value]) => ({ name, value }));

  const trendData = (trends.data?.daily_issue_trend ?? []).slice().reverse().map((point) => ({
    date: point.date.slice(5),
    count: point.count,
  }));

  return (
    <div>
      <PageHeader
        title="Executive dashboard"
        description={`${overview.data?.village_name ?? "Gram Panchayat"} · ${overview.data?.district ?? ""}${overview.data?.state ? `, ${overview.data.state}` : ""} · updated ${formatDate(overview.data?.last_updated)}`}
        actions={
          <Button asChild>
            <Link to="/admin/grievances">
              Open grievance register <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        }
      />

      {overview.isLoading || !population || !issues ? (
        <CardsSkeleton />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Total households" value={formatNumber(population.total_households)} hint={`${population.bpl_households} BPL · ${population.antodaya_households} Antodaya`} icon={<Home className="h-4 w-4" />} />
          <StatCard label="Registered residents" value={formatNumber(population.total_population)} hint={`Average household ${population.avg_household_size}`} icon={<Users className="h-4 w-4" />} />
          <StatCard label="Active grievances" value={formatNumber(activeIssues)} hint={`${issues.pending_issues} awaiting review`} icon={<ClipboardList className="h-4 w-4" />} tone={activeIssues > 0 ? "warning" : "default"} />
          <StatCard label="Resolved grievances" value={formatNumber(issues.resolved_issues)} hint={issues.total_issues > 0 ? `${Math.round((issues.resolved_issues / issues.total_issues) * 100)}% of all submissions` : "No submissions yet"} icon={<ClipboardList className="h-4 w-4" />} tone="positive" />
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader className="flex-row items-start justify-between">
            <div>
              <CardTitle>Grievance reporting trend</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">New submissions per day, last 30 days</p>
            </div>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {trends.isLoading ? (
              <Skeleton className="h-56 w-full" />
            ) : trendData.length === 0 ? (
              <EmptyState className="py-10" title="No trend data" description="Daily counts appear after grievances are submitted." />
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendData} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} interval={4} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6, border: "1px solid var(--border)", background: "var(--card)" }} />
                    <Line type="monotone" dataKey="count" name="Grievances" stroke="#16456b" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Priority distribution</CardTitle>
            <p className="text-xs text-muted-foreground">All grievances by assessed priority</p>
          </CardHeader>
          <CardContent>
            {overview.isLoading ? (
              <Skeleton className="h-56 w-full" />
            ) : priorityData.length === 0 ? (
              <EmptyState className="py-10" title="No grievances" description="Priority distribution will appear here." />
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={priorityData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={76} paddingAngle={2}>
                      {priorityData.map((item) => (
                        <Cell key={item.name} fill={PRIORITY_COLORS[item.name] ?? "#8b9bb0"} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6, border: "1px solid var(--border)", background: "var(--card)" }} />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader>
            <CardTitle>Ward comparison</CardTitle>
            <p className="text-xs text-muted-foreground">Registered households and reported grievances by ward</p>
          </CardHeader>
          <CardContent>
            {overview.isLoading ? (
              <Skeleton className="h-60 w-full" />
            ) : wardData.length === 0 ? (
              <EmptyState className="py-10" title="No wards configured" description="Ward records will appear after database initialisation." />
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={wardData} margin={{ top: 6, right: 8, left: -18, bottom: 0 }} barGap={2}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6, border: "1px solid var(--border)", background: "var(--card)" }} />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="households" name="Households" fill="#16456b" radius={[3, 3, 0, 0]} maxBarSize={26} />
                    <Bar dataKey="issues" name="Grievances" fill="#0f766e" radius={[3, 3, 0, 0]} maxBarSize={26} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
            <p className="text-xs text-muted-foreground">Audit trail events</p>
          </CardHeader>
          <CardContent className="p-0">
            {activity.isLoading ? (
              <div className="space-y-3 px-5 pb-5"><Skeleton className="h-8" /><Skeleton className="h-8" /><Skeleton className="h-8" /></div>
            ) : (activity.data?.audit_events ?? []).length === 0 ? (
              <EmptyState className="py-10" title="No activity recorded" description="Administrative actions will appear here." />
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {(activity.data?.audit_events ?? []).slice(0, 6).map((event) => (
                  <li key={event.id} className="flex items-start gap-3 px-5 py-3">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded bg-muted text-muted-foreground">
                      <Activity className="h-3 w-3" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium">{ACTION_LABELS[event.action] ?? humanize(event.action)}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {event.actor_role ?? "System"} · {relativeTime(event.timestamp)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Latest grievances</CardTitle>
            <Link to="/admin/grievances" className="text-xs font-medium text-primary hover:underline">View register</Link>
          </CardHeader>
          <CardContent className="p-0">
            {recentIssues.isLoading ? (
              <div className="px-5 pb-5"><Skeleton className="h-24" /></div>
            ) : (recentIssues.data ?? []).length === 0 ? (
              <EmptyState title="No grievances yet" description="Submitted grievances will appear here." />
            ) : (
              <TableWrap>
                <Table>
                  <THead>
                    <TR>
                      <TH>Grievance</TH>
                      <TH>Ward</TH>
                      <TH>Priority</TH>
                      <TH>Status</TH>
                      <TH>Reported</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {(recentIssues.data ?? []).map((issue) => (
                      <TR key={issue.id}>
                        <TD>
                          <Link to={`/admin/grievances/${issue.id}`} className="flex flex-col hover:underline">
                            <span className="max-w-[19rem] truncate font-medium">{issue.title}</span>
                            <span className="font-mono text-[11px] text-muted-foreground">{issue.issue_id}</span>
                          </Link>
                        </TD>
                        <TD className="text-muted-foreground">{issue.ward_number ? `Ward ${issue.ward_number}` : "—"}</TD>
                        <TD><PriorityBadge priority={issue.priority} /></TD>
                        <TD><StatusBadge status={issue.status} /></TD>
                        <TD className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(issue.created_at)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </TableWrap>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Decision support</CardTitle>
            <Link to="/admin/decision-support" className="text-xs font-medium text-primary hover:underline">Open</Link>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {recommendations.isLoading ? (
              <Skeleton className="h-24" />
            ) : (
              <>
                <div className="flex items-center justify-between rounded border border-border bg-muted/40 px-3 py-2">
                  <span className="text-xs text-muted-foreground">Recommendations</span>
                  <span className="text-sm font-semibold tabular-nums">{recommendations.data?.total_recommendations ?? 0}</span>
                </div>
                <div className="flex items-center justify-between rounded border border-border bg-muted/40 px-3 py-2">
                  <span className="text-xs text-muted-foreground">High priority (≥ 75)</span>
                  <span className="text-sm font-semibold tabular-nums">{recommendations.data?.high_priority_count ?? 0}</span>
                </div>
                <SectionHeader title="Top scoring issues" />
                <ol className="space-y-2">
                  {(recommendations.data?.recommendations ?? []).slice(0, 3).map((rec) => (
                    <li key={rec.id} className="rounded border border-border px-3 py-2">
                      <div className="flex items-start justify-between gap-2">
                        <p className="line-clamp-2 text-xs font-medium">{rec.issue_title ?? rec.recommendation_id}</p>
                        <span className="text-xs font-semibold tabular-nums text-primary">{Math.round(rec.priority_score)}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">{rec.category ?? "—"} · Ward {rec.ward_number ?? "—"}</p>
                    </li>
                  ))}
                  {(recommendations.data?.recommendations ?? []).length === 0 && (
                    <li className="text-xs text-muted-foreground">Generate recommendations in decision support.</li>
                  )}
                </ol>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
