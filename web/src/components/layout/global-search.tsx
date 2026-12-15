import { useQuery } from "@tanstack/react-query";
import { FileText, Home, Landmark, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, buildQuery } from "../../lib/api";
import { Dialog } from "../ui/dialog";
import { Input } from "../ui/input";
import { InlineLoading } from "../states";

interface SearchResults {
  households: { id: number; household_id: string; head_name: string }[];
  issues: { id: number; issue_id: string; title: string; status: string }[];
  schemes: { id: number; scheme_id: string; name: string }[];
}

export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [debounced, setDebounced] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(term.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [term]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const { data, isFetching, isError } = useQuery({
    queryKey: ["global-search", debounced],
    queryFn: () => api.get<SearchResults>(`/sarpanch/search${buildQuery({ q: debounced })}`),
    enabled: open && debounced.length >= 2,
    staleTime: 30_000,
  });

  const go = (path: string) => {
    setOpen(false);
    setTerm("");
    navigate(path);
  };

  const hasResults = !!data && (data.households.length + data.issues.length + data.schemes.length > 0);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden h-9 items-center gap-2 rounded-md border border-border bg-card px-3 text-xs text-muted-foreground transition-colors hover:bg-muted md:flex md:w-60"
      >
        <Search className="h-3.5 w-3.5" />
        <span className="flex-1 text-left">Search records…</span>
        <kbd className="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground">⌘K</kbd>
      </button>
      <button
        type="button"
        aria-label="Search"
        onClick={() => setOpen(true)}
        className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground md:hidden"
      >
        <Search className="h-4 w-4" />
      </button>

      <Dialog open={open} onOpenChange={setOpen} title="Search administrative records" description="Households, grievances and government schemes.">
        <Input
          autoFocus
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Enter at least 2 characters"
        />
        <div className="mt-4 max-h-80 overflow-y-auto scrollbar-thin">
          {debounced.length < 2 && (
            <p className="py-6 text-center text-sm text-muted-foreground">Type a name, household ID, issue ID or scheme.</p>
          )}
          {isFetching && <InlineLoading label="Searching…" />}
          {isError && <p className="py-6 text-center text-sm text-destructive">Search failed. Please try again.</p>}
          {!isFetching && debounced.length >= 2 && !hasResults && (
            <p className="py-6 text-center text-sm text-muted-foreground">No matches found.</p>
          )}
          {data && data.households.length > 0 && (
            <div className="mb-3">
              <p className="px-1 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Households</p>
              {data.households.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => go(`/admin/households/${item.id}`)}
                  className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm hover:bg-muted"
                >
                  <Home className="h-4 w-4 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{item.head_name}</span>
                  <span className="text-xs text-muted-foreground">{item.household_id}</span>
                </button>
              ))}
            </div>
          )}
          {data && data.issues.length > 0 && (
            <div className="mb-3">
              <p className="px-1 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Grievances</p>
              {data.issues.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => go(`/admin/grievances/${item.id}`)}
                  className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm hover:bg-muted"
                >
                  <FileText className="h-4 w-4 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{item.title}</span>
                  <span className="text-xs text-muted-foreground">{item.issue_id}</span>
                </button>
              ))}
            </div>
          )}
          {data && data.schemes.length > 0 && (
            <div>
              <p className="px-1 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Schemes</p>
              {data.schemes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => go(`/admin/schemes?q=${encodeURIComponent(item.name)}`)}
                  className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm hover:bg-muted"
                >
                  <Landmark className="h-4 w-4 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{item.name}</span>
                  <span className="text-xs text-muted-foreground">{item.scheme_id}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </Dialog>
    </>
  );
}
