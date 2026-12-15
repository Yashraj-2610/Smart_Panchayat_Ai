import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ShieldCheck, Users } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { PageHeader } from "../../components/page-header";
import { EmptyState, ErrorState, InlineLoading } from "../../components/states";
import { Badge, PriorityBadge, StatusBadge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "../../components/ui/table";
import { api } from "../../lib/api";
import { formatDate, formatNumber } from "../../lib/format";
import type { HouseholdRow, Issue, Member } from "../../lib/types";

interface HouseholdDetailResponse extends HouseholdRow {
  members: Member[];
  issues: Issue[];
}

export function HouseholdDetail() {
  const { id } = useParams();
  const household = useQuery({
    queryKey: ["admin-household", id],
    queryFn: () => api.get<HouseholdDetailResponse>(`/sarpanch/households/${id}`),
    enabled: !!id,
  });

  if (household.isLoading) return <InlineLoading />;
  if (household.isError || !household.data) {
    return <ErrorState message="This household record could not be loaded." onRetry={() => household.refetch()} />;
  }

  const data = household.data;
  const openIssues = data.issues.filter((issue) => !["Resolved", "Rejected"].includes(issue.status));

  return (
    <div>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground">
        <Link to="/admin/households"><ArrowLeft className="h-3.5 w-3.5" /> Back to households</Link>
      </Button>

      <PageHeader
        title={data.head_name}
        description={`${data.household_id} · Ward ${data.ward_number ?? "—"} · ${data.household_type}`}
        actions={<Badge tone="info">{data.total_members} members</Badge>}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Household record</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              {[
                ["Head of household", data.head_name],
                ["Age / gender", `${data.head_age} · ${data.head_gender}`],
                ["Occupation", data.head_occupation ?? "—"],
                ["Ward", data.ward_name ?? `Ward ${data.ward_number ?? "—"}`],
                ["Category", data.household_type],
                ["Address", data.address],
                ["Contact (masked)", data.contact_masked ?? "—"],
                ["Registered on", formatDate(data.created_at)],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
                  <dd className="mt-1 text-sm">{value || "—"}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Privacy</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p className="flex gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              Contact details are masked. Aadhaar numbers are not stored or displayed.
            </p>
            <p className="flex gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              Full contact data stays with the Panchayat office process.
            </p>
            <div className="rounded border border-border bg-muted/40 p-3">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Open grievances</p>
              <p className="mt-1 text-xl font-semibold text-foreground">{formatNumber(openIssues.length)}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Family members</CardTitle>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Users className="h-3.5 w-3.5" /> {data.members.length} on record</span>
        </CardHeader>
        <CardContent className="p-0">
          {data.members.length === 0 ? (
            <EmptyState title="No family members" description="The household head is added as the first member at registration." />
          ) : (
            <TableWrap>
              <Table>
                <THead>
                  <TR>
                    <TH>Name</TH>
                    <TH>Relation</TH>
                    <TH>Age</TH>
                    <TH>Gender</TH>
                    <TH>Education</TH>
                    <TH>Occupation</TH>
                    <TH>Support flags</TH>
                  </TR>
                </THead>
                <TBody>
                  {data.members.map((member) => (
                    <TR key={member.id}>
                      <TD className="font-medium">{member.full_name}</TD>
                      <TD className="text-muted-foreground">{member.relation_to_head}</TD>
                      <TD className="tabular-nums">{member.age}</TD>
                      <TD>{member.gender}</TD>
                      <TD className="text-muted-foreground">{member.education_level ?? "—"}</TD>
                      <TD className="text-muted-foreground">{member.occupation ?? "—"}</TD>
                      <TD>
                        <div className="flex flex-wrap gap-1">
                          {member.is_student && <Badge tone="info">Student</Badge>}
                          {member.is_employed && <Badge tone="success">Employed</Badge>}
                          {member.has_health_issues && <Badge tone="warning">Health</Badge>}
                          {!member.is_student && !member.is_employed && !member.has_health_issues && <span className="text-muted-foreground">—</span>}
                        </div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>
          )}
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader><CardTitle>Grievance history</CardTitle></CardHeader>
        <CardContent className="p-0">
          {data.issues.length === 0 ? (
            <EmptyState title="No grievances" description="This household has not reported an issue." />
          ) : (
            <TableWrap>
              <Table>
                <THead>
                  <TR>
                    <TH>Grievance</TH>
                    <TH>Category</TH>
                    <TH>Priority</TH>
                    <TH>Status</TH>
                    <TH>Reported</TH>
                    <TH />
                  </TR>
                </THead>
                <TBody>
                  {data.issues.map((issue) => (
                    <TR key={issue.id}>
                      <TD>
                        <span className="font-medium">{issue.title}</span>
                        <span className="block font-mono text-[11px] text-muted-foreground">{issue.issue_id}</span>
                      </TD>
                      <TD className="text-muted-foreground">{issue.category}</TD>
                      <TD><PriorityBadge priority={issue.priority} /></TD>
                      <TD><StatusBadge status={issue.status} /></TD>
                      <TD className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(issue.created_at)}</TD>
                      <TD className="text-right">
                        <Button asChild variant="ghost" size="sm">
                          <Link to={`/admin/grievances/${issue.id}`}>Open</Link>
                        </Button>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
