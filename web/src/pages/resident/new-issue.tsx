import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Info } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PageHeader } from "../../components/page-header";
import { ErrorState, InlineLoading } from "../../components/states";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Field, Input, Select, Textarea } from "../../components/ui/input";
import { useToast } from "../../components/ui/toast";
import { ApiError, api } from "../../lib/api";
import { ISSUE_CATEGORIES, useMyHouseholds } from "../../lib/hooks";
import { useI18n } from "../../lib/i18n";
import type { Issue } from "../../lib/types";

export function NewIssue() {
  const households = useMyHouseholds();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { lang } = useI18n();
  const [form, setForm] = useState({
    household_id: "",
    category: "Water",
    title: "",
    description: "",
    affected_count: "1",
  });
  const [error, setError] = useState("");

  const submit = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      api.post<Issue>(`/household/${payload.household_id}/issues`, {
        category: payload.category,
        title: payload.title,
        description: payload.description,
        affected_count: payload.affected_count,
        language: lang,
      }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["my-issues"] });
      queryClient.invalidateQueries({ queryKey: ["my-notifications"] });
      toast({
        title: "Grievance submitted",
        description: `Reference ${created.issue_id}. The Panchayat will review it.`,
        variant: "success",
      });
      navigate("/app/issues");
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "The grievance could not be submitted."),
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const householdId = form.household_id || String(households.data?.[0]?.id ?? "");
    if (!householdId) return setError("Register your household before reporting an issue.");
    if (form.title.trim().length < 5) return setError("The title must be at least 5 characters.");
    if (form.description.trim().length < 10) return setError("Describe the problem in at least 10 characters.");
    const affected = Number(form.affected_count);
    if (!Number.isFinite(affected) || affected < 1) return setError("Affected households must be at least 1.");
    submit.mutate({ ...form, title: form.title.trim(), description: form.description.trim(), affected_count: affected, household_id: householdId });
  };

  if (households.isLoading) return <InlineLoading />;
  if (households.isError) return <ErrorState message="Your household could not be loaded." onRetry={() => households.refetch()} />;

  if (!households.data || households.data.length === 0) {
    return (
      <div>
        <PageHeader title="Report an issue" description="A household record is needed before you can submit a grievance." />
        <Card>
          <CardContent className="flex flex-col items-start gap-3 p-6">
            <p className="text-sm font-medium">Register your household first</p>
            <p className="text-sm text-muted-foreground">
              The grievance register links each complaint to a household and ward.
            </p>
            <Button asChild>
              <Link to="/app/household">Register household</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Report a village issue"
        description="Give clear details so the Panchayat can assess urgency and assign the right department."
      />

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Grievance details</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
              {households.data.length > 1 && (
                <div className="sm:col-span-2">
                  <Field label="Household" htmlFor="household" required>
                    <Select id="household" value={form.household_id} onChange={(e) => setForm({ ...form, household_id: e.target.value })}>
                      {households.data.map((household) => (
                        <option key={household.id} value={household.id}>
                          {household.household_id} — {household.head_name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
              )}
              <Field label="Category" htmlFor="category" required>
                <Select id="category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {ISSUE_CATEGORIES.map((category) => (
                    <option key={category}>{category}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Households affected" htmlFor="affected" required hint="An estimate is acceptable.">
                <Input id="affected" type="number" min={1} value={form.affected_count} onChange={(e) => setForm({ ...form, affected_count: e.target.value })} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Title" htmlFor="title" required>
                  <Input id="title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Broken water pipeline near the school" maxLength={200} />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Description" htmlFor="description" required hint="Include the location, how long the problem has existed, and who is affected.">
                  <Textarea id="description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={6} />
                </Field>
              </div>

              {error && (
                <p role="alert" className="flex items-start gap-2 rounded-md border border-[#f3cdca] bg-[#fdeceb] p-3 text-xs text-[#9c1c13] dark:border-[#4c2723] dark:bg-[#2d1614] dark:text-[#f0978d] sm:col-span-2">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error}
                </p>
              )}

              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <Button type="submit" disabled={submit.isPending}>
                  {submit.isPending ? "Submitting…" : "Submit grievance"}
                </Button>
                <Button type="button" variant="secondary" asChild>
                  <Link to="/app/issues">Cancel</Link>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>What happens next</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p className="flex gap-2">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              The grievance is recorded with a reference number and appears in the Panchayat register.
            </p>
            <p className="flex gap-2">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              The Panchayat reviews urgency and may assign an officer.
            </p>
            <p className="flex gap-2">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              Status changes and resolution notes appear in “My grievances”.
            </p>
            <p className="rounded border border-border bg-muted/50 p-3 text-xs">
              The AI decision support module may rank this issue. It supports the Panchayat; it does not approve work or
              release funds.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
