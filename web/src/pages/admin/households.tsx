import { useQuery } from "@tanstack/react-query";
import { Download, Home, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "../../components/page-header";
import { EmptyState, ErrorState, InlineLoading } from "../../components/states";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { Input, Select } from "../../components/ui/input";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "../../components/ui/table";
import { api, buildQuery } from "../../lib/api";
import { downloadCsv, formatNumber } from "../../lib/format";
import type { HouseholdRow, Ward } from "../../lib/types";

const PAGE_SIZE = 15;

export function Households() {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [wardId, setWardId] = useState("");
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debounced, wardId, type]);

  const wards = useQuery({
    queryKey: ["admin-wards"],
    queryFn: () => api.get<Ward[]>("/sarpanch/wards"),
    staleTime: 10 * 60_000,
  });

  const households = useQuery({
    queryKey: ["admin-households", debounced, wardId, type],
    queryFn: () =>
      api.get<HouseholdRow[]>(
        `/sarpanch/households${buildQuery({ search: debounced, ward_id: wardId, household_type: type, limit: 500 })}`,
      ),
  });

  const rows = households.data ?? [];
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = useMemo(() => rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [rows, page]);

  const exportCsv = () => {
    downloadCsv("smart-panchayat-households.csv", [
      ["Household ID", "Head", "Ward", "Type", "Members", "Open grievances", "Contact"],
      ...rows.map((row) => [
        row.household_id,
        row.head_name,
        row.ward_number ?? "",
        row.household_type,
        row.total_members,
        row.open_issues,
        row.contact_masked ?? "",
      ]),
    ]);
  };

  return (
    <div>
      <PageHeader
        title="Households"
        description="Ward-wise household register. Contact numbers are masked and street addresses are left out of exports."
        actions={
          <Button variant="secondary" onClick={exportCsv} disabled={rows.length === 0}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
        }
      />

      <div className="mb-4 flex flex-col gap-2 lg:flex-row">
        <div className="relative lg:max-w-sm lg:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search head name, household ID or address"
            className="pl-9"
            aria-label="Search households"
          />
        </div>
        <Select value={wardId} onChange={(event) => setWardId(event.target.value)} className="lg:w-48" aria-label="Filter by ward">
          <option value="">All wards</option>
          {(wards.data ?? []).map((ward) => (
            <option key={ward.id} value={ward.id}>Ward {ward.ward_number}</option>
          ))}
        </Select>
        <Select value={type} onChange={(event) => setType(event.target.value)} className="lg:w-44" aria-label="Filter by household type">
          <option value="">All categories</option>
          <option value="APL">APL</option>
          <option value="BPL">BPL</option>
          <option value="Antodaya">Antodaya</option>
        </Select>
      </div>

      <Card>
        {households.isLoading ? (
          <InlineLoading />
        ) : households.isError ? (
          <ErrorState message="Household records could not be loaded." onRetry={() => households.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState icon={<Home className="h-5 w-5" />} title="No households match" description="Change the search or filters." />
        ) : (
          <>
            <TableWrap>
              <Table>
                <THead>
                  <TR>
                    <TH>Household</TH>
                    <TH>Head of household</TH>
                    <TH>Ward</TH>
                    <TH>Category</TH>
                    <TH className="text-right">Members</TH>
                    <TH className="text-right">Open grievances</TH>
                    <TH>Contact</TH>
                    <TH />
                  </TR>
                </THead>
                <TBody>
                  {current.map((row) => (
                    <TR key={row.id}>
                      <TD className="font-mono text-xs">{row.household_id}</TD>
                      <TD>
                        <span className="font-medium">{row.head_name}</span>
                        <span className="block max-w-[16rem] truncate text-[11px] text-muted-foreground">{row.address}</span>
                      </TD>
                      <TD className="text-muted-foreground">{row.ward_number ? `Ward ${row.ward_number}` : "—"}</TD>
                      <TD><Badge tone={row.household_type === "BPL" ? "warning" : row.household_type === "Antodaya" ? "danger" : "neutral"}>{row.household_type}</Badge></TD>
                      <TD className="text-right tabular-nums">{row.total_members}</TD>
                      <TD className="text-right tabular-nums">{row.open_issues > 0 ? <span className="font-medium text-warning">{row.open_issues}</span> : "0"}</TD>
                      <TD className="font-mono text-xs text-muted-foreground">{row.contact_masked ?? "—"}</TD>
                      <TD className="text-right">
                        <Button asChild variant="ghost" size="sm">
                          <Link to={`/admin/households/${row.id}`}>View</Link>
                        </Button>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-xs text-muted-foreground">
              <span>{formatNumber(rows.length)} households · page {page} of {totalPages}</span>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
                <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Next</Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
