import { useQuery } from "@tanstack/react-query";
import { ClipboardList, Download, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "../../components/page-header";
import { EmptyState, ErrorState, InlineLoading } from "../../components/states";
import { PriorityBadge, StatusBadge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { Input, Select } from "../../components/ui/input";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "../../components/ui/table";
import { api, buildQuery } from "../../lib/api";
import { downloadCsv, formatDate } from "../../lib/format";
import { ISSUE_CATEGORIES, ISSUE_STATUSES } from "../../lib/hooks";
import type { Issue, Ward } from "../../lib/types";

export function Grievances() {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [wardId, setWardId] = useState("");
  const [priority, setPriority] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const wards = useQuery({
    queryKey: ["admin-wards"],
    queryFn: () => api.get<Ward[]>("/sarpanch/wards"),
    staleTime: 10 * 60_000,
  });

  const issues = useQuery({
    queryKey: ["admin-issues", debounced, status, category, wardId, priority],
    queryFn: () =>
      api.get<Issue[]>(
        `/sarpanch/issues${buildQuery({ search: debounced, status, category, ward_id: wardId, priority, limit: 500 })}`,
      ),
  });

  const rows = issues.data ?? [];
  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    rows.forEach((row) => {
      map[row.status] = (map[row.status] ?? 0) + 1;
    });
    return map;
  }, [rows]);

  const exportCsv = () => {
    downloadCsv("smart-panchayat-grievances.csv", [
      ["Issue ID", "Title", "Category", "Ward", "Priority", "Status", "Affected households", "Assigned to", "Reported", "Resolved"],
      ...rows.map((row) => [
        row.issue_id,
        row.title,
        row.category,
        row.ward_number ?? "",
        row.priority,
        row.status,
        row.affected_count,
        row.assigned_to ?? "",
        row.created_at,
        row.resolved_at ?? "",
      ]),
    ]);
  };

  return (
    <div>
      <PageHeader
        title="Grievance register"
        description="Every complaint submitted from resident households, with filters for category, ward, severity and status."
        actions={
          <Button variant="secondary" onClick={exportCsv} disabled={rows.length === 0}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
        }
      />

      <div className="mb-4 grid gap-2 lg:grid-cols-[1.4fr_repeat(4,minmax(0,0.7fr))]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search title, description or issue ID" className="pl-9" aria-label="Search grievances" />
        </div>
        <Select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          {ISSUE_STATUSES.map((item) => <option key={item}>{item}</option>)}
        </Select>
        <Select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by category">
          <option value="">All categories</option>
          {ISSUE_CATEGORIES.map((item) => <option key={item}>{item}</option>)}
        </Select>
        <Select value={wardId} onChange={(event) => setWardId(event.target.value)} aria-label="Filter by ward">
          <option value="">All wards</option>
          {(wards.data ?? []).map((ward) => <option key={ward.id} value={ward.id}>Ward {ward.ward_number}</option>)}
        </Select>
        <Select value={priority} onChange={(event) => setPriority(event.target.value)} aria-label="Filter by priority">
          <option value="">All priorities</option>
          {["Critical", "High", "Medium", "Low"].map((item) => <option key={item}>{item}</option>)}
        </Select>
      </div>

      {rows.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
          <span className="rounded border border-border bg-card px-2 py-1">{rows.length} records</span>
          {Object.entries(counts).map(([key, value]) => (
            <span key={key} className="rounded border border-border bg-card px-2 py-1">{key}: {value}</span>
          ))}
        </div>
      )}

      <Card>
        {issues.isLoading ? (
          <InlineLoading />
        ) : issues.isError ? (
          <ErrorState message="The grievance register could not be loaded." onRetry={() => issues.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState icon={<ClipboardList className="h-5 w-5" />} title="No grievances match" description="Change the filters to see other records." />
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>Grievance</TH>
                  <TH>Ward</TH>
                  <TH>Category</TH>
                  <TH>Priority</TH>
                  <TH>Status</TH>
                  <TH className="text-right">Affected</TH>
                  <TH>Reported</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {rows.map((issue) => (
                  <TR key={issue.id}>
                    <TD>
                      <Link to={`/admin/grievances/${issue.id}`} className="flex flex-col hover:underline">
                        <span className="max-w-[20rem] truncate font-medium">{issue.title}</span>
                        <span className="font-mono text-[11px] text-muted-foreground">{issue.issue_id}</span>
                      </Link>
                    </TD>
                    <TD className="whitespace-nowrap text-muted-foreground">{issue.ward_number ? `Ward ${issue.ward_number}` : "—"}</TD>
                    <TD className="whitespace-nowrap text-muted-foreground">{issue.category}</TD>
                    <TD><PriorityBadge priority={issue.priority} /></TD>
                    <TD><StatusBadge status={issue.status} /></TD>
                    <TD className="text-right tabular-nums">{issue.affected_count}</TD>
                    <TD className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(issue.created_at)}</TD>
                    <TD className="text-right">
                      <Button asChild variant="ghost" size="sm"><Link to={`/admin/grievances/${issue.id}`}>Open</Link></Button>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}
      </Card>
    </div>
  );
}
