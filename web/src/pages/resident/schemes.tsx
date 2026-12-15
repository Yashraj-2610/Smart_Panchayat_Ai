import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Landmark, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { PageHeader } from "../../components/page-header";
import { EmptyState, ErrorState } from "../../components/states";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Dialog } from "../../components/ui/dialog";
import { Input, Select } from "../../components/ui/input";
import { CardsSkeleton } from "../../components/ui/skeleton";
import { api } from "../../lib/api";
import { useI18n } from "../../lib/i18n";
import type { Scheme } from "../../lib/types";

export function ResidentSchemes() {
  const { lang } = useI18n();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [selected, setSelected] = useState<Scheme | null>(null);

  const schemes = useQuery({
    queryKey: ["schemes", 50],
    queryFn: () => api.get<Scheme[]>("/schemes/?limit=50"),
    staleTime: 5 * 60_000,
  });

  const categories = useMemo(() => {
    const values = new Set((schemes.data ?? []).map((scheme) => scheme.category));
    return Array.from(values).sort();
  }, [schemes.data]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (schemes.data ?? []).filter((scheme) => {
      if (category && scheme.category !== category) return false;
      if (!term) return true;
      return (
        scheme.name.toLowerCase().includes(term) ||
        scheme.description.toLowerCase().includes(term) ||
        (scheme.eligibility_criteria ?? "").toLowerCase().includes(term)
      );
    });
  }, [schemes.data, search, category]);

  const localName = (scheme: Scheme) =>
    lang === "mr" ? scheme.name_marathi || scheme.name : lang === "hi" ? scheme.name_hindi || scheme.name : scheme.name;

  return (
    <div>
      <PageHeader
        title="Government schemes"
        description="Browse schemes recorded in the Panchayat knowledge base. Eligibility is indicative; final approval rests with the implementing department."
      />

      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative sm:max-w-sm sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search schemes" className="pl-9" aria-label="Search schemes" />
        </div>
        <Select value={category} onChange={(event) => setCategory(event.target.value)} className="sm:w-56" aria-label="Filter by category">
          <option value="">All categories</option>
          {categories.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </Select>
      </div>

      {schemes.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"><CardsSkeleton count={6} /></div>
      ) : schemes.isError ? (
        <Card><ErrorState message="The scheme list could not be loaded." onRetry={() => schemes.refetch()} /></Card>
      ) : filtered.length === 0 ? (
        <Card><EmptyState icon={<Landmark className="h-5 w-5" />} title="No schemes found" description="Try a different keyword or category." /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((scheme) => (
            <Card key={scheme.id} className="flex flex-col">
              <CardContent className="flex flex-1 flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono text-[11px] text-muted-foreground">{scheme.scheme_id}</span>
                  <Badge tone="info">{scheme.level}</Badge>
                </div>
                <h2 className="mt-2 text-sm font-semibold leading-snug">{localName(scheme)}</h2>
                <p className="mt-1 text-xs text-muted-foreground">{scheme.category}</p>
                <p className="mt-3 line-clamp-3 flex-1 text-sm text-muted-foreground">{scheme.description}</p>
                <Button variant="secondary" size="sm" className="mt-4 w-full" onClick={() => setSelected(scheme)}>
                  View eligibility and benefits
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog
        open={!!selected}
        onOpenChange={(open) => !open && setSelected(null)}
        title={selected ? localName(selected) : ""}
        description={selected ? `${selected.scheme_id} · ${selected.category} · ${selected.level}` : undefined}
        footer={
          <>
            {selected?.official_link && (
              <Button variant="secondary" asChild>
                <a href={selected.official_link} target="_blank" rel="noreferrer noopener">
                  <ExternalLink className="h-3.5 w-3.5" /> Official website
                </a>
              </Button>
            )}
            <Button onClick={() => setSelected(null)}>Close</Button>
          </>
        }
      >
        {selected && (
          <div className="space-y-4 text-sm">
            <p className="text-muted-foreground">{selected.description}</p>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Eligibility</p>
              <p className="mt-1">{selected.eligibility_criteria || "Not recorded in the knowledge base."}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Benefits</p>
              <p className="mt-1">{selected.benefits || "Not recorded in the knowledge base."}</p>
            </div>
            {selected.application_process && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Application process</p>
                <p className="mt-1">{selected.application_process}</p>
              </div>
            )}
            <p className="rounded border border-border bg-muted/50 p-3 text-xs text-muted-foreground">
              This is a recommendation aid, not an official approval. Confirm eligibility with the Gram Panchayat
              office or the implementing department.
            </p>
          </div>
        )}
      </Dialog>
    </div>
  );
}
