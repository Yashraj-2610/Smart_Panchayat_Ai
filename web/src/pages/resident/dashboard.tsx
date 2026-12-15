import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Bell,
  ClipboardList,
  Home,
  Landmark,
  PlusCircle,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import { PageHeader } from "../../components/page-header";
import { StatCard } from "../../components/stat-card";
import { EmptyState, ErrorState } from "../../components/states";
import { StatusBadge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { CardsSkeleton, Skeleton } from "../../components/ui/skeleton";
import { api } from "../../lib/api";
import { formatDate } from "../../lib/format";
import { useMyHouseholds, useMyIssues } from "../../lib/hooks";
import { useAuth } from "../../lib/auth";
import type { Scheme } from "../../lib/types";

export function ResidentDashboard() {
  const { user } = useAuth();
  const households = useMyHouseholds();
  const issues = useMyIssues();
  const schemes = useQuery({
    queryKey: ["schemes", 50],
    queryFn: () => api.get<Scheme[]>("/schemes/?limit=50"),
    staleTime: 5 * 60_000,
  });

  const household = households.data?.[0];
  const myIssues = issues.data ?? [];
  const openIssues = myIssues.filter((issue) => !["Resolved", "Rejected"].includes(issue.status));
  const resolvedIssues = myIssues.filter((issue) => issue.status === "Resolved");
  const firstName = user?.full_name.split(" ")[0] ?? "Resident";
  const hasError = households.isError || issues.isError;

  return (
    <div>
      <PageHeader
        title={`Namaskar, ${firstName}`}
        description="Your household, grievances and Panchayat services in one place."
        actions={
          <Button asChild>
            <Link to="/app/issues/new">
              <PlusCircle className="h-4 w-4" /> Report an issue
            </Link>
          </Button>
        }
      />

      {hasError && (
        <Card className="mb-6">
          <ErrorState
            message="Your account details could not be loaded."
            onRetry={() => {
              households.refetch();
              issues.refetch();
            }}
          />
        </Card>
      )}

      {!hasError && households.isLoading ? (
        <CardsSkeleton />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Household"
            value={household ? household.household_id : "Not registered"}
            hint={household ? `${household.ward_id ? `Ward ${household.ward_id}` : "Alandi"} · ${household.household_type}` : "Register your household to begin"}
            icon={<Home className="h-4 w-4" />}
          />
          <StatCard
            label="Family members"
            value={household?.total_members ?? 0}
            hint="Registered in your household"
            icon={<Users className="h-4 w-4" />}
          />
          <StatCard
            label="Open grievances"
            value={openIssues.length}
            hint={`${myIssues.length} submitted in total`}
            icon={<ClipboardList className="h-4 w-4" />}
            tone={openIssues.length > 0 ? "warning" : "default"}
          />
          <StatCard
            label="Resolved"
            value={resolvedIssues.length}
            hint="Closed by the Panchayat"
            icon={<ClipboardList className="h-4 w-4" />}
            tone="positive"
          />
        </div>
      )}

      {!households.isLoading && !household && (
        <Card className="mt-6 border-primary/30">
          <CardContent className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold">Register your household</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Add your household record first. It is required to report a grievance.
              </p>
            </div>
            <Button asChild>
              <Link to="/app/household">
                Register household <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Recent grievances</CardTitle>
            <Link to="/app/issues" className="text-xs font-medium text-primary hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {issues.isLoading ? (
              <div className="space-y-3 px-5 pb-5">
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
                <Skeleton className="h-10" />
              </div>
            ) : myIssues.length === 0 ? (
              <EmptyState
                title="No grievances yet"
                description="Report a water, road, sanitation or health problem in your ward."
                action={
                  <Button asChild size="sm" variant="secondary">
                    <Link to="/app/issues/new">Report an issue</Link>
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {myIssues.slice(0, 5).map((issue) => (
                  <li key={issue.id} className="flex items-start gap-3 px-5 py-3">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded bg-muted text-muted-foreground">
                      <ClipboardList className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{issue.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {issue.issue_id} · {issue.category} · {formatDate(issue.created_at)}
                      </p>
                    </div>
                    <StatusBadge status={issue.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Household summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {household ? (
                <>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Head of household</span>
                    <span className="text-right font-medium">{household.head_name}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Address</span>
                    <span className="max-w-[60%] text-right">{household.address}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Type</span>
                    <span>{household.household_type}</span>
                  </div>
                  <Button asChild variant="secondary" size="sm" className="w-full">
                    <Link to="/app/household">Open household record</Link>
                  </Button>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">No household record is linked to your account.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Quick links</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm">
              <Link to="/app/household/members" className="flex items-center justify-between rounded border border-border px-3 py-2 hover:bg-muted">
                <span className="flex items-center gap-2"><Users className="h-3.5 w-3.5 text-muted-foreground" /> Family members</span>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
              </Link>
              <Link to="/app/schemes" className="flex items-center justify-between rounded border border-border px-3 py-2 hover:bg-muted">
                <span className="flex items-center gap-2"><Landmark className="h-3.5 w-3.5 text-muted-foreground" /> {schemes.data ? `${schemes.data.length} schemes` : "Government schemes"}</span>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
              </Link>
              <Link to="/app/notifications" className="flex items-center justify-between rounded border border-border px-3 py-2 hover:bg-muted">
                <span className="flex items-center gap-2"><Bell className="h-3.5 w-3.5 text-muted-foreground" /> Notifications</span>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
