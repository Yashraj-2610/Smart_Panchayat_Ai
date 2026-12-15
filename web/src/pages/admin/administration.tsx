import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Settings, ShieldCheck, Users } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "../../components/page-header";
import { ErrorState, InlineLoading } from "../../components/states";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Dialog } from "../../components/ui/dialog";
import { Table, TableWrap, TBody, TD, TH, THead, TR } from "../../components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs";
import { useToast } from "../../components/ui/toast";
import { ApiError, api } from "../../lib/api";
import { formatDateTime, humanize } from "../../lib/format";
import type { AdminUser, AuditEvent } from "../../lib/types";

export function Administration() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [pending, setPending] = useState<AdminUser | null>(null);

  const users = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => api.get<AdminUser[]>("/sarpanch/users"),
  });
  const audit = useQuery({
    queryKey: ["audit-logs"],
    queryFn: () => api.get<AuditEvent[]>("/auth/audit-logs?limit=100"),
  });

  const toggle = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) =>
      api.patch(`/sarpanch/users/${id}/active`, { is_active: isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      queryClient.invalidateQueries({ queryKey: ["audit-logs"] });
      setPending(null);
      toast({ title: "Account state updated", variant: "success" });
    },
    onError: (err) => toast({ title: "Update failed", description: err instanceof ApiError ? err.message : undefined, variant: "error" }),
  });

  return (
    <div>
      <PageHeader
        title="Administration"
        description="Account access, the decision audit trail and platform configuration."
      />

      <Tabs defaultValue="users">
        <TabsList>
          <TabsTrigger value="users">Users and roles</TabsTrigger>
          <TabsTrigger value="audit">Audit log</TabsTrigger>
          <TabsTrigger value="config">Configuration</TabsTrigger>
        </TabsList>

        <TabsContent value="users">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Platform accounts</CardTitle>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Users className="h-3.5 w-3.5" /> {users.data?.length ?? 0} accounts</span>
            </CardHeader>
            <CardContent className="p-0">
              {users.isLoading ? (
                <InlineLoading />
              ) : users.isError ? (
                <ErrorState message="Accounts could not be loaded." onRetry={() => users.refetch()} />
              ) : (
                <TableWrap>
                  <Table>
                    <THead>
                      <TR>
                        <TH>Name</TH>
                        <TH>Username</TH>
                        <TH>Role</TH>
                        <TH>Language</TH>
                        <TH>Last sign-in</TH>
                        <TH>Status</TH>
                        <TH className="text-right">Action</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {(users.data ?? []).map((user) => (
                        <TR key={user.id}>
                          <TD>
                            <span className="font-medium">{user.full_name}</span>
                            <span className="block text-[11px] text-muted-foreground">{user.email}</span>
                          </TD>
                          <TD className="font-mono text-xs">{user.username}</TD>
                          <TD><Badge tone={user.role === "Family Head" ? "neutral" : "info"}>{user.role}</Badge></TD>
                          <TD className="uppercase text-xs text-muted-foreground">{user.preferred_language}</TD>
                          <TD className="whitespace-nowrap text-xs text-muted-foreground">{user.last_login ? formatDateTime(user.last_login) : "Never"}</TD>
                          <TD><Badge tone={user.is_active ? "success" : "danger"}>{user.is_active ? "Active" : "Disabled"}</Badge></TD>
                          <TD className="text-right">
                            <Button variant="ghost" size="sm" onClick={() => setPending(user)}>
                              {user.is_active ? "Disable" : "Enable"}
                            </Button>
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </TableWrap>
              )}
            </CardContent>
          </Card>
          <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            New staff accounts are provisioned through server environment settings. This screen manages access state
            and does not expose passwords.
          </p>
        </TabsContent>

        <TabsContent value="audit">
          <Card>
            <CardHeader>
              <CardTitle>Decision and security audit trail</CardTitle>
              <p className="text-xs text-muted-foreground">Most recent 100 events, newest first.</p>
            </CardHeader>
            <CardContent className="p-0">
              {audit.isLoading ? (
                <InlineLoading />
              ) : audit.isError ? (
                <ErrorState message="The audit log could not be loaded." onRetry={() => audit.refetch()} />
              ) : (
                <TableWrap>
                  <Table>
                    <THead>
                      <TR>
                        <TH>Timestamp</TH>
                        <TH>Action</TH>
                        <TH>Actor</TH>
                        <TH>Resource</TH>
                        <TH>Details</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {(audit.data ?? []).map((event) => (
                        <TR key={event.id}>
                          <TD className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(event.timestamp)}</TD>
                          <TD className="text-sm font-medium">{humanize(event.action)}</TD>
                          <TD className="text-xs text-muted-foreground">{event.actor_role ?? "System"} #{event.actor_id}</TD>
                          <TD className="text-xs text-muted-foreground">{event.resource_type ?? "—"} {event.resource_id ? `#${event.resource_id}` : ""}</TD>
                          <TD className="max-w-xs truncate font-mono text-[10px] text-muted-foreground">
                            {event.details ? JSON.stringify(event.details) : "—"}
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </TableWrap>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="config">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Panchayat configuration</CardTitle></CardHeader>
              <CardContent>
                <dl className="space-y-3 text-sm">
                  {[
                    ["Village", "Alandi Gram Panchayat"],
                    ["District / state", "Pune, Maharashtra"],
                    ["Wards", "6 (configurable in the database)"],
                    ["Default language", "Marathi (mr)"],
                    ["Interface languages", "English, हिंदी, मराठी"],
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-start justify-between gap-4 border-b border-border pb-2 last:border-0">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="text-right font-medium">{value}</dd>
                    </div>
                  ))}
                </dl>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Deployment notes</CardTitle></CardHeader>
              <CardContent className="space-y-3 text-sm text-muted-foreground">
                <p className="flex gap-2">
                  <Settings className="mt-0.5 h-4 w-4 shrink-0" />
                  Server settings such as database URL, JWT secret and seed keys are managed in the hosting
                  environment, not in this interface.
                </p>
                <p className="flex gap-2">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                  Role-based access is enforced by the API on every administrative request. Interface access alone
                  grants no data access.
                </p>
                <p className="rounded border border-border bg-muted/40 p-3 text-xs">
                  Demo data is synthetic. Do not enter real Aadhaar numbers or other regulated identifiers.
                </p>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog
        open={!!pending}
        onOpenChange={(open) => !open && setPending(null)}
        title={pending?.is_active ? "Disable account" : "Enable account"}
        description={pending ? `${pending.full_name} (${pending.username}) · ${pending.role}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPending(null)}>Cancel</Button>
            <Button
              variant={pending?.is_active ? "destructive" : "default"}
              onClick={() => pending && toggle.mutate({ id: pending.id, isActive: !pending.is_active })}
              disabled={toggle.isPending}
            >
              {toggle.isPending ? "Saving…" : pending?.is_active ? "Disable account" : "Enable account"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          {pending?.is_active
            ? "The user cannot sign in while the account is disabled. Existing records are kept."
            : "The user will be able to sign in again with their existing credentials."}
        </p>
      </Dialog>
    </div>
  );
}
