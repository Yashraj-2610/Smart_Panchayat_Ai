import { useQuery } from "@tanstack/react-query";
import { Info, MapPin } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "../../components/page-header";
import { EmptyState, ErrorState, InlineLoading } from "../../components/states";
import { PriorityBadge, StatusBadge } from "../../components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "../../components/ui/table";
import { api, buildQuery } from "../../lib/api";
import { formatDate, formatNumber } from "../../lib/format";
import type { Issue, WardAnalytics } from "../../lib/types";

function heatClass(ratio: number): string {
  if (ratio === 0) return "bg-muted text-muted-foreground";
  if (ratio < 0.15) return "bg-[#e6f4ee] text-[#0f6b4c] dark:bg-[#0d2a22] dark:text-[#6fd3ac]";
  if (ratio < 0.35) return "bg-[#fdf3e3] text-[#8a4b06] dark:bg-[#2c2113] dark:text-[#e6b877]";
  return "bg-[#fdeceb] text-[#9c1c13] dark:bg-[#2d1614] dark:text-[#f0978d]";
}

export function Wards() {
  const wards = useQuery({
    queryKey: ["ward-analytics"],
    queryFn: () => api.get<WardAnalytics[]>("/sarpanch/analytics/wards"),
  });
  const [selected, setSelected] = useState<number | null>(null);

  const wardIssues = useQuery({
    queryKey: ["ward-issues", selected],
    queryFn: () => api.get<Issue[]>(`/sarpanch/issues${buildQuery({ ward_id: selected, limit: 200 })}`),
    enabled: selected !== null,
  });

  const rows = wards.data ?? [];
  const totalIssues = rows.reduce((sum, ward) => sum + ward.issues_count, 0);
  const maxRatio = Math.max(
    0.01,
    ...rows.map((ward) => (ward.households > 0 ? ward.issues_count / ward.households : ward.issues_count > 0 ? 1 : 0)),
  );
  const selectedWard = rows.find((ward) => ward.ward_id === selected);

  return (
    <div>
      <PageHeader
        title="Ward intelligence"
        description="Compare wards on households, population and grievance load before planning or a Gram Sabha."
      />

      {wards.isLoading ? (
        <InlineLoading />
      ) : wards.isError ? (
        <Card><ErrorState message="Ward analytics could not be loaded." onRetry={() => wards.refetch()} /></Card>
      ) : rows.length === 0 ? (
        <Card><EmptyState icon={<MapPin className="h-5 w-5" />} title="No wards configured" description="Wards are created during database initialisation." /></Card>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
            <Card>
              <CardHeader><CardTitle>Ward comparison</CardTitle></CardHeader>
              <CardContent className="p-0">
                <TableWrap>
                  <Table>
                    <THead>
                      <TR>
                        <TH>Ward</TH>
                        <TH className="text-right">Households</TH>
                        <TH className="text-right">Population</TH>
                        <TH className="text-right">Grievances</TH>
                        <TH className="text-right">High priority</TH>
                        <TH />
                      </TR>
                    </THead>
                    <TBody>
                      {rows.map((ward) => (
                        <TR key={ward.ward_id} className={selected === ward.ward_id ? "bg-muted/60" : undefined}>
                          <TD>
                            <span className="font-medium">Ward {ward.ward_number}</span>
                            <span className="block max-w-[12rem] truncate text-[11px] text-muted-foreground">{ward.ward_name}</span>
                          </TD>
                          <TD className="text-right tabular-nums">{formatNumber(ward.households)}</TD>
                          <TD className="text-right tabular-nums">{formatNumber(ward.population)}</TD>
                          <TD className="text-right tabular-nums">{formatNumber(ward.issues_count)}</TD>
                          <TD className="text-right tabular-nums">{ward.high_priority_issues > 0 ? <span className="font-medium text-warning">{ward.high_priority_issues}</span> : "0"}</TD>
                          <TD className="text-right">
                            <button type="button" onClick={() => setSelected(selected === ward.ward_id ? null : ward.ward_id)} className="text-xs font-medium text-primary hover:underline">
                              {selected === ward.ward_id ? "Hide" : "View issues"}
                            </button>
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </TableWrap>
                <div className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
                  {formatNumber(totalIssues)} grievances recorded across {rows.length} wards.
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Schematic ward map</CardTitle>
                <p className="text-xs text-muted-foreground">Colour shows grievances per household in each ward.</p>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {rows.map((ward) => {
                    const ratio = ward.households > 0 ? ward.issues_count / ward.households : ward.issues_count > 0 ? 1 : 0;
                    return (
                      <button
                        key={ward.ward_id}
                        type="button"
                        onClick={() => setSelected(selected === ward.ward_id ? null : ward.ward_id)}
                        className={`rounded-md border border-border p-3 text-left transition-all hover:ring-2 hover:ring-ring/40 ${heatClass(ratio / maxRatio)} ${selected === ward.ward_id ? "ring-2 ring-ring" : ""}`}
                      >
                        <p className="text-[11px] font-semibold uppercase tracking-wide">Ward {ward.ward_number}</p>
                        <p className="mt-2 text-lg font-semibold leading-none tabular-nums">{ward.issues_count}</p>
                        <p className="mt-1 text-[10px] opacity-80">grievances</p>
                        <p className="mt-2 text-[10px] opacity-80">{ward.households} households</p>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-3 flex items-start gap-1.5 border-t border-border pt-3 text-[11px] text-muted-foreground">
                  <Info className="mt-0.5 h-3 w-3 shrink-0" />
                  Boundaries are not geocoded in the database, so this is a schematic density view, not a geographic map.
                </p>
              </CardContent>
            </Card>
          </div>

          {selected !== null && selectedWard && (
            <Card className="mt-4">
              <CardHeader>
                <CardTitle>Ward {selectedWard.ward_number} grievance hotspots</CardTitle>
                <p className="text-xs text-muted-foreground">{selectedWard.ward_name} · {selectedWard.issues_count} grievances</p>
              </CardHeader>
              <CardContent className="p-0">
                {wardIssues.isLoading ? (
                  <InlineLoading />
                ) : (wardIssues.data ?? []).length === 0 ? (
                  <EmptyState title="No grievances in this ward" description="Nothing has been reported from this ward." />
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
                        {(wardIssues.data ?? []).map((issue) => (
                          <TR key={issue.id}>
                            <TD className="font-medium">{issue.title}</TD>
                            <TD className="text-muted-foreground">{issue.category}</TD>
                            <TD><PriorityBadge priority={issue.priority} /></TD>
                            <TD><StatusBadge status={issue.status} /></TD>
                            <TD className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(issue.created_at)}</TD>
                            <TD className="text-right">
                              <Link to={`/admin/grievances/${issue.id}`} className="text-xs font-medium text-primary hover:underline">Open</Link>
                            </TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                  </TableWrap>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
