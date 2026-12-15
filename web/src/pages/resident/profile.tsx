import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { PageHeader } from "../../components/page-header";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Field, Input, Select } from "../../components/ui/input";
import { useToast } from "../../components/ui/toast";
import { ApiError, api } from "../../lib/api";
import { formatDate } from "../../lib/format";
import { useAuth } from "../../lib/auth";
import { LANGUAGES, useI18n, type Language } from "../../lib/i18n";
import type { User } from "../../lib/types";

export function Profile() {
  const { user, refreshUser } = useAuth();
  const { lang, setLang } = useI18n();
  const { toast } = useToast();
  const [form, setForm] = useState({
    full_name: user?.full_name ?? "",
    phone_number: user?.phone_number ?? "",
    preferred_language: user?.preferred_language ?? lang,
  });

  const save = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.patch<User>("/auth/me", payload),
    onSuccess: async (updated) => {
      await refreshUser();
      setLang(updated.preferred_language as Language);
      toast({ title: "Profile updated", variant: "success" });
    },
    onError: (err) => toast({ title: "Update failed", description: err instanceof ApiError ? err.message : undefined, variant: "error" }),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (form.full_name.trim().length < 2) {
      toast({ title: "Enter your full name", variant: "error" });
      return;
    }
    save.mutate({
      full_name: form.full_name.trim(),
      phone_number: form.phone_number.trim(),
      preferred_language: form.preferred_language,
    });
  };

  return (
    <div>
      <PageHeader title="Profile" description="Your account details and language preference." />

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader><CardTitle>Account details</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
              <div className="sm:col-span-2">
                <Field label="Full name" htmlFor="p_name" required>
                  <Input id="p_name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
                </Field>
              </div>
              <Field label="Mobile number" htmlFor="p_phone" hint="Visible to Panchayat officials only.">
                <Input id="p_phone" value={form.phone_number} onChange={(e) => setForm({ ...form, phone_number: e.target.value })} />
              </Field>
              <Field label="Preferred language" htmlFor="p_lang">
                <Select id="p_lang" value={form.preferred_language} onChange={(e) => setForm({ ...form, preferred_language: e.target.value })}>
                  {LANGUAGES.map((item) => (
                    <option key={item.code} value={item.code}>{item.label}</option>
                  ))}
                </Select>
              </Field>
              <div className="sm:col-span-2">
                <Button type="submit" disabled={save.isPending}>
                  {save.isPending ? "Saving…" : "Save changes"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Account information</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Username</span>
              <span className="font-mono text-xs">{user?.username}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Email</span>
              <span className="truncate text-xs">{user?.email}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Role</span>
              <Badge tone="info">{user?.role}</Badge>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Registered</span>
              <span className="text-xs">{formatDate(user?.created_at)}</span>
            </div>
            <div className="rounded border border-border bg-muted/50 p-3 text-xs text-muted-foreground">
              To change your username, email or household ownership, contact the Gram Panchayat office. Those changes
              are audited.
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
