import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Home, Pencil, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "../../components/page-header";
import { ErrorState, InlineLoading } from "../../components/states";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Dialog } from "../../components/ui/dialog";
import { Field, Input, Select } from "../../components/ui/input";
import { useToast } from "../../components/ui/toast";
import { ApiError, api } from "../../lib/api";
import { formatDate } from "../../lib/format";
import { useMyHouseholds, useWards } from "../../lib/hooks";
import type { Household } from "../../lib/types";

const emptyForm = {
  head_name: "",
  head_age: "",
  head_gender: "Male",
  head_occupation: "",
  contact_number: "",
  address: "",
  ward_id: "",
  household_type: "APL",
  annual_income: "",
  ration_card_number: "",
};

export function HouseholdPage() {
  const households = useMyHouseholds();
  const wards = useWards();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ head_name: "", contact_number: "", address: "", annual_income: "" });

  const household = households.data?.[0];

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.post<Household>("/household/register", payload),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["my-households"] });
      queryClient.invalidateQueries({ queryKey: ["my-issues"] });
      setForm(emptyForm);
      toast({ title: "Household registered", description: `${created.household_id} is now linked to your account.`, variant: "success" });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Registration failed."),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.patch<Household>(`/household/${household?.id}`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-households"] });
      setEditing(false);
      toast({ title: "Household updated", variant: "success" });
    },
    onError: (err) => toast({ title: "Update failed", description: err instanceof ApiError ? err.message : undefined, variant: "error" }),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const age = Number(form.head_age);
    if (form.head_name.trim().length < 2) return setError("Enter the head of household name.");
    if (!Number.isFinite(age) || age < 18 || age > 120) return setError("Head of household age must be between 18 and 120.");
    if (!/^\+?[0-9]{10,15}$/.test(form.contact_number.trim())) return setError("Enter a valid contact number (10 to 15 digits, optional +).");
    if (form.address.trim().length < 5) return setError("Enter the household address.");
    if (!form.ward_id) return setError("Select a ward.");

    createMutation.mutate({
      head_name: form.head_name.trim(),
      head_age: age,
      head_gender: form.head_gender,
      head_occupation: form.head_occupation.trim() || null,
      contact_number: form.contact_number.trim(),
      address: form.address.trim(),
      ward_id: Number(form.ward_id),
      household_type: form.household_type,
      annual_income: form.annual_income ? Number(form.annual_income) : null,
      ration_card_number: form.ration_card_number.trim() || null,
    });
  };

  if (households.isLoading) return <InlineLoading />;
  if (households.isError) return <ErrorState message="Your household record could not be loaded." onRetry={() => households.refetch()} />;

  if (!household) {
    return (
      <div>
        <PageHeader
          title="Household registration"
          description="Register your household once. The Panchayat uses this record for ward planning and service delivery."
        />
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle>Household details</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
              <Field label="Head of household" htmlFor="head_name" required>
                <Input id="head_name" value={form.head_name} onChange={(e) => setForm({ ...form, head_name: e.target.value })} />
              </Field>
              <Field label="Age" htmlFor="head_age" required>
                <Input id="head_age" type="number" min={18} max={120} value={form.head_age} onChange={(e) => setForm({ ...form, head_age: e.target.value })} />
              </Field>
              <Field label="Gender" htmlFor="head_gender" required>
                <Select id="head_gender" value={form.head_gender} onChange={(e) => setForm({ ...form, head_gender: e.target.value })}>
                  <option>Male</option>
                  <option>Female</option>
                  <option>Other</option>
                </Select>
              </Field>
              <Field label="Occupation" htmlFor="occupation">
                <Input id="occupation" value={form.head_occupation} onChange={(e) => setForm({ ...form, head_occupation: e.target.value })} placeholder="e.g. Farmer" />
              </Field>
              <Field label="Contact number" htmlFor="contact" required hint="10 to 15 digits. Visible to Panchayat officials only.">
                <Input id="contact" value={form.contact_number} onChange={(e) => setForm({ ...form, contact_number: e.target.value })} placeholder="+91XXXXXXXXXX" />
              </Field>
              <Field label="Ward" htmlFor="ward" required>
                <Select id="ward" value={form.ward_id} onChange={(e) => setForm({ ...form, ward_id: e.target.value })}>
                  <option value="">Select ward</option>
                  {(wards.data ?? []).map((ward) => (
                    <option key={ward.id} value={ward.id}>
                      Ward {ward.ward_number} — {ward.ward_name}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="sm:col-span-2">
                <Field label="Address" htmlFor="address" required>
                  <Input id="address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="House number, landmark, ward" />
                </Field>
              </div>
              <Field label="Household category" htmlFor="type">
                <Select id="type" value={form.household_type} onChange={(e) => setForm({ ...form, household_type: e.target.value })}>
                  <option value="APL">APL — Above Poverty Line</option>
                  <option value="BPL">BPL — Below Poverty Line</option>
                  <option value="Antodaya">Antodaya</option>
                </Select>
              </Field>
              <Field label="Annual income (₹)" htmlFor="income" hint="Leave empty if unknown.">
                <Input id="income" type="number" min={0} value={form.annual_income} onChange={(e) => setForm({ ...form, annual_income: e.target.value })} />
              </Field>
              <Field label="Ration card number" htmlFor="ration">
                <Input id="ration" value={form.ration_card_number} onChange={(e) => setForm({ ...form, ration_card_number: e.target.value })} />
              </Field>

              {error && (
                <p role="alert" className="rounded-md border border-[#f3cdca] bg-[#fdeceb] p-3 text-xs text-[#9c1c13] dark:border-[#4c2723] dark:bg-[#2d1614] dark:text-[#f0978d] sm:col-span-2">
                  {error}
                </p>
              )}

              <div className="sm:col-span-2">
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? "Registering…" : "Register household"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="My household"
        description={`Household record ${household.household_id}`}
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setEditForm({
                  head_name: household.head_name,
                  contact_number: household.contact_number,
                  address: household.address,
                  annual_income: "",
                });
                setEditing(true);
              }}
            >
              <Pencil className="h-3.5 w-3.5" /> Edit details
            </Button>
            <Button asChild>
              <Link to="/app/household/members">
                <Users className="h-3.5 w-3.5" /> Manage members
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Household profile</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              {[
                ["Head of household", household.head_name],
                ["Household ID", household.household_id],
                ["Age", String(household.head_age)],
                ["Gender", household.head_gender],
                ["Contact", household.contact_number],
                ["Ward", `Ward ${household.ward_id}`],
                ["Category", household.household_type],
                ["Address", household.address],
                ["Registered on", formatDate(household.created_at)],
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
          <CardHeader>
            <CardTitle>Household composition</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3 rounded-md border border-border bg-muted/40 p-3">
              <span className="flex h-9 w-9 items-center justify-center rounded bg-card text-primary">
                <Home className="h-4 w-4" />
              </span>
              <div>
                <p className="text-lg font-semibold leading-tight">{household.total_members}</p>
                <p className="text-xs text-muted-foreground">registered members</p>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Add every family member to keep ward population and scheme eligibility accurate. Changes are visible to
              Panchayat officials.
            </p>
            <Button asChild variant="secondary" size="sm" className="w-full">
              <Link to="/app/household/members">Open member register</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Dialog
        open={editing}
        onOpenChange={setEditing}
        title="Edit household details"
        description="Contact details and address can be changed. Use the Panchayat office for ownership changes."
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(false)}>Cancel</Button>
            <Button
              onClick={() => {
                const payload: Record<string, unknown> = {};
                if (editForm.head_name.trim()) payload.head_name = editForm.head_name.trim();
                if (editForm.contact_number.trim()) payload.contact_number = editForm.contact_number.trim();
                if (editForm.address.trim()) payload.address = editForm.address.trim();
                if (editForm.annual_income) payload.annual_income = Number(editForm.annual_income);
                updateMutation.mutate(payload);
              }}
              disabled={updateMutation.isPending}
            >
              {updateMutation.isPending ? "Saving…" : "Save changes"}
            </Button>
          </>
        }
      >
        <div className="grid gap-4">
          <Field label="Head of household" htmlFor="edit_name">
            <Input id="edit_name" value={editForm.head_name} onChange={(e) => setEditForm({ ...editForm, head_name: e.target.value })} />
          </Field>
          <Field label="Contact number" htmlFor="edit_contact">
            <Input id="edit_contact" value={editForm.contact_number} onChange={(e) => setEditForm({ ...editForm, contact_number: e.target.value })} />
          </Field>
          <Field label="Address" htmlFor="edit_address">
            <Input id="edit_address" value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} />
          </Field>
          <Field label="Annual income (₹)" htmlFor="edit_income" hint="Leave empty to keep the current value.">
            <Input id="edit_income" type="number" min={0} value={editForm.annual_income} onChange={(e) => setEditForm({ ...editForm, annual_income: e.target.value })} />
          </Field>
        </div>
      </Dialog>
    </div>
  );
}
