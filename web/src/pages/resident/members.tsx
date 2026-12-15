import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusCircle, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "../../components/page-header";
import { EmptyState, ErrorState, InlineLoading } from "../../components/states";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { Dialog } from "../../components/ui/dialog";
import { Field, Input, Select } from "../../components/ui/input";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "../../components/ui/table";
import { useToast } from "../../components/ui/toast";
import { ApiError, api } from "../../lib/api";
import { useMyHouseholds } from "../../lib/hooks";
import type { Member } from "../../lib/types";

const initialForm = {
  full_name: "",
  age: "",
  gender: "Male",
  relation_to_head: "",
  education_level: "",
  occupation: "",
  is_employed: false,
  is_student: false,
  has_health_issues: false,
  health_issue_description: "",
};

export function MembersPage() {
  const households = useMyHouseholds();
  const household = households.data?.[0];
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState("");

  const members = useQuery({
    queryKey: ["members", household?.id],
    queryFn: () => api.get<Member[]>(`/household/${household!.id}/members`),
    enabled: !!household,
  });

  const addMember = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.post<Member>(`/household/${household!.id}/members`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["members", household?.id] });
      queryClient.invalidateQueries({ queryKey: ["my-households"] });
      setOpen(false);
      setForm(initialForm);
      toast({ title: "Family member added", variant: "success" });
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Could not add the family member."),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    const age = Number(form.age);
    if (form.full_name.trim().length < 2) return setError("Enter the member name.");
    if (!Number.isFinite(age) || age < 0 || age > 120) return setError("Enter an age between 0 and 120.");
    if (!form.relation_to_head.trim()) return setError("Enter the relation to the head of household.");

    addMember.mutate({
      full_name: form.full_name.trim(),
      age,
      gender: form.gender,
      relation_to_head: form.relation_to_head.trim(),
      education_level: form.education_level || null,
      occupation: form.occupation.trim() || null,
      is_employed: form.is_employed,
      is_student: form.is_student,
      has_health_issues: form.has_health_issues,
      health_issue_description: form.has_health_issues ? form.health_issue_description.trim() || null : null,
    });
  };

  if (households.isLoading) return <InlineLoading />;
  if (households.isError) return <ErrorState message="Your household could not be loaded." onRetry={() => households.refetch()} />;

  if (!household) {
    return (
      <div>
        <PageHeader title="Family members" description="Add the members of your household." />
        <Card>
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="Register your household first"
            description="Family members are stored against your household record."
            action={<Button asChild><Link to="/app/household">Register household</Link></Button>}
          />
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Family members"
        description={`${household.total_members} members registered under ${household.household_id}.`}
        actions={
          <Button onClick={() => setOpen(true)}>
            <PlusCircle className="h-4 w-4" /> Add member
          </Button>
        }
      />

      <Card>
        {members.isLoading ? (
          <InlineLoading />
        ) : members.isError ? (
          <ErrorState message="The member list could not be loaded." onRetry={() => members.refetch()} />
        ) : (members.data ?? []).length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No family members recorded"
            description="Add each member to keep the household record complete."
            action={<Button size="sm" onClick={() => setOpen(true)}>Add member</Button>}
          />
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
                  <TH>Status</TH>
                </TR>
              </THead>
              <TBody>
                {(members.data ?? []).map((member) => (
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
                        {member.has_health_issues && <Badge tone="warning">Health support</Badge>}
                        {!member.is_student && !member.is_employed && !member.has_health_issues && (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}
      </Card>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setError("");
        }}
        title="Add family member"
        description="Aadhaar numbers are not collected by this platform."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={submit} disabled={addMember.isPending}>
              {addMember.isPending ? "Adding…" : "Add member"}
            </Button>
          </>
        }
      >
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <div className="sm:col-span-2">
            <Field label="Full name" htmlFor="m_name" required>
              <Input id="m_name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            </Field>
          </div>
          <Field label="Age" htmlFor="m_age" required>
            <Input id="m_age" type="number" min={0} max={120} value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} />
          </Field>
          <Field label="Gender" htmlFor="m_gender" required>
            <Select id="m_gender" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
              <option>Male</option>
              <option>Female</option>
              <option>Other</option>
            </Select>
          </Field>
          <Field label="Relation to head" htmlFor="m_relation" required>
            <Input id="m_relation" value={form.relation_to_head} onChange={(e) => setForm({ ...form, relation_to_head: e.target.value })} placeholder="Spouse, Son, Daughter…" />
          </Field>
          <Field label="Education level" htmlFor="m_education">
            <Select id="m_education" value={form.education_level} onChange={(e) => setForm({ ...form, education_level: e.target.value })}>
              <option value="">Not specified</option>
              <option>Illiterate</option>
              <option>Primary</option>
              <option>Secondary</option>
              <option>Higher Secondary</option>
              <option>Graduate</option>
              <option>Postgraduate</option>
            </Select>
          </Field>
          <Field label="Occupation" htmlFor="m_occupation">
            <Input id="m_occupation" value={form.occupation} onChange={(e) => setForm({ ...form, occupation: e.target.value })} />
          </Field>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.is_student} onChange={(e) => setForm({ ...form, is_student: e.target.checked })} className="h-4 w-4 rounded border-input" />
              Currently studying
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.is_employed} onChange={(e) => setForm({ ...form, is_employed: e.target.checked })} className="h-4 w-4 rounded border-input" />
              Currently employed
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.has_health_issues} onChange={(e) => setForm({ ...form, has_health_issues: e.target.checked })} className="h-4 w-4 rounded border-input" />
              Ongoing health condition
            </label>
          </div>
          {form.has_health_issues && (
            <div className="sm:col-span-2">
              <Field label="Health condition" htmlFor="m_health" hint="Shared only with Panchayat health staff.">
                <Input id="m_health" value={form.health_issue_description} onChange={(e) => setForm({ ...form, health_issue_description: e.target.value })} />
              </Field>
            </div>
          )}
          {error && (
            <p role="alert" className="rounded border border-[#f3cdca] bg-[#fdeceb] p-2 text-xs text-[#9c1c13] dark:border-[#4c2723] dark:bg-[#2d1614] dark:text-[#f0978d] sm:col-span-2">
              {error}
            </p>
          )}
        </form>
      </Dialog>
    </div>
  );
}
