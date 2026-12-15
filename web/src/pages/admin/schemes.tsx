import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Landmark, Search, Sparkles } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "../../components/page-header";
import { EmptyState, ErrorState, InlineLoading } from "../../components/states";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Input, Select } from "../../components/ui/input";
import { api, buildQuery } from "../../lib/api";
import type { Scheme } from "../../lib/types";

const DOMAINS = ["Water", "Sanitation", "Health", "Education", "Agriculture", "Infrastructure", "Electricity"];

export function AdminSchemes() {
  const [search, setSearch] = useState("");
  const [matchQuery, setMatchQuery] = useState("");
  const [domain, setDomain] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");

  const schemes = useQuery({
    queryKey: ["schemes", 50],
    queryFn: () => api.get<Scheme[]>("/schemes/?limit=50"),
    staleTime: 5 * 60_000,
  });

  const matches = useQuery({
    queryKey: ["scheme-matches", submittedQuery, domain],
    queryFn: () =>
      api.get<{ matched_schemes: Scheme[] }>(
        `/schemes/search${buildQuery({ query: submittedQuery, domain, top_k: 5 })}`,
      ),
    enabled: submittedQuery.length >= 3,
  });

  const filtered = (schemes.data ?? []).filter((scheme) => {
    if (!search.trim()) return true;
    const term = search.trim().toLowerCase();
    return scheme.name.toLowerCase().includes(term) || scheme.description.toLowerCase().includes(term);
  });

  return (
    <div>
      <PageHeader
        title="Government scheme intelligence"
        description="Scheme knowledge base and keyword matching. Recommendations are advisory; approval rests with the implementing department."
      />

      <Card className="mb-4">
        <CardHeader>
          <CardTitle>Match schemes to a problem statement</CardTitle>
          <p className="text-xs text-muted-foreground">
            Enter a grievance description or a village need. Matching uses recorded keywords and domain, not an external AI model.
          </p>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(event) => {
              event.preventDefault();
              setSubmittedQuery(matchQuery.trim());
            }}
          >
            <div className="relative sm:flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input value={matchQuery} onChange={(event) => setMatchQuery(event.target.value)} placeholder="e.g. drinking water pipeline leak affecting 25 families" className="pl-9" aria-label="Problem description" />
            </div>
            <Select value={domain} onChange={(event) => setDomain(event.target.value)} className="sm:w-44" aria-label="Domain">
              <option value="">Any domain</option>
              {DOMAINS.map((item) => <option key={item}>{item}</option>)}
            </Select>
            <Button type="submit" disabled={matchQuery.trim().length < 3}>Match schemes</Button>
          </form>

          <div className="mt-4">
            {submittedQuery.length < 3 ? (
              <p className="text-xs text-muted-foreground">Enter at least 3 characters to run matching.</p>
            ) : matches.isLoading ? (
              <InlineLoading />
            ) : matches.isError ? (
              <ErrorState message="Scheme matching failed." onRetry={() => matches.refetch()} />
            ) : (matches.data?.matched_schemes ?? []).length === 0 ? (
              <EmptyState className="py-8" title="No matching schemes" description="Try different keywords or select a domain." />
            ) : (
              <ul className="grid gap-3 md:grid-cols-2">
                {(matches.data?.matched_schemes ?? []).map((scheme) => (
                  <li key={scheme.scheme_id} className="rounded-md border border-border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium">{scheme.name}</p>
                      <Badge tone="info">{scheme.level}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{scheme.category} · {scheme.scheme_id}</p>
                    <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{scheme.description}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative sm:max-w-sm sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search the scheme catalogue" className="pl-9" aria-label="Search schemes" />
        </div>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Sparkles className="h-3.5 w-3.5" /> {filtered.length} schemes in the knowledge base
        </p>
      </div>

      {schemes.isLoading ? (
        <InlineLoading />
      ) : schemes.isError ? (
        <Card><ErrorState message="The scheme catalogue could not be loaded." onRetry={() => schemes.refetch()} /></Card>
      ) : filtered.length === 0 ? (
        <Card><EmptyState icon={<Landmark className="h-5 w-5" />} title="No schemes found" description="Change the search term." /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((scheme) => (
            <Card key={scheme.id} className="flex flex-col">
              <CardContent className="flex flex-1 flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono text-[11px] text-muted-foreground">{scheme.scheme_id}</span>
                  <Badge tone="info">{scheme.level}</Badge>
                </div>
                <h2 className="mt-2 text-sm font-semibold leading-snug">{scheme.name}</h2>
                <p className="mt-1 text-xs text-muted-foreground">{scheme.category}</p>
                <p className="mt-3 line-clamp-3 flex-1 text-sm text-muted-foreground">{scheme.description}</p>
                <details className="mt-3 text-xs">
                  <summary className="cursor-pointer text-primary">Eligibility and benefits</summary>
                  <div className="mt-2 space-y-2 border-t border-border pt-2">
                    <p><span className="font-medium">Eligibility:</span> {scheme.eligibility_criteria || "Not recorded"}</p>
                    <p><span className="font-medium">Benefits:</span> {scheme.benefits || "Not recorded"}</p>
                    {scheme.official_link && (
                      <a href={scheme.official_link} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-primary hover:underline">
                        Official website <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </details>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
