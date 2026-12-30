import { BusinessDataState } from "@/components/BusinessDataState";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createCustomRole,
  inviteBusinessMember,
  listBusinessStaff,
  removeBusinessMember,
  updateBusinessMember,
} from "@/lib/finance.functions";
import { BUSINESS_PERMISSIONS } from "@/lib/business-permissions";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { ConfirmDialog, DataColumn, DataTable, StatusBadge } from "@/components/ds";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Check, Minus, Plus, ShieldCheck, Trash2, UserCog } from "lucide-react";

export const Route = createFileRoute("/_authenticated/staff")({
  component: StaffRoute,
});

function StaffRoute() {
  const [open, setOpen] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);

  return (
    <BusinessPageShell
      title="Staff & Permissions"
      subtitle="Invite team members, configure custom roles & permission matrices, and review audit logs."
      requiredPermission="staff:manage"
      actions={
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setRoleOpen(true)}>
            + Custom Role
          </Button>
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="mr-1.5 h-4 w-4" /> Invite Staff
          </Button>
        </div>
      }
    >
      {({ businessId }) => (
        <StaffContent
          businessId={businessId}
          open={open}
          setOpen={setOpen}
          roleOpen={roleOpen}
          setRoleOpen={setRoleOpen}
        />
      )}
    </BusinessPageShell>
  );
}

function StaffContent({
  businessId,
  open,
  setOpen,
  roleOpen,
  setRoleOpen,
}: {
  businessId: string;
  open: boolean;
  setOpen: (v: boolean) => void;
  roleOpen: boolean;
  setRoleOpen: (v: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [roleId, setRoleId] = useState("");
  const [confirmRemove, setConfirmRemove] = useState<any | null>(null);

  const [roleName, setRoleName] = useState("");
  const [roleDesc, setRoleDesc] = useState("");
  const [selectedPerms, setSelectedPerms] = useState<string[]>([
    "dashboard:view",
    "sales:read",
    "sales:write",
  ]);

  const { data, isLoading, isPending, isError, refetch } = useQuery({
    queryKey: ["business_staff", businessId],
    queryFn: () => listBusinessStaff({ data: { business_id: businessId } }),
  });

  const members = data?.members ?? [];
  const roles = data?.roles ?? [];
  const assignableRoles = roles.filter((r: { key: string }) => r.key !== "owner");
  const logs = data?.logs ?? [];

  const inviteMutation = useMutation({
    mutationFn: () =>
      inviteBusinessMember({
        data: {
          business_id: businessId,
          email,
          display_name: displayName,
          role_id: roleId || assignableRoles[0]?.id,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["business_staff", businessId] });
      toast.success(
        "Invitation recorded. Ask the staff member to sign in using their verified email.",
      );
      setOpen(false);
      setEmail("");
      setDisplayName("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Invite failed"),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: {
      member_id: string;
      role_id?: string;
      status?: "active" | "disabled";
    }) => updateBusinessMember({ data: { business_id: businessId, ...payload } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["business_staff", businessId] });
      toast.success("Member updated.");
    },
  });

  const removeMutation = useMutation({
    mutationFn: (memberId: string) =>
      removeBusinessMember({ data: { business_id: businessId, member_id: memberId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["business_staff", businessId] });
      toast.success("Staff member removed.");
      setConfirmRemove(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Remove failed"),
  });

  const createRoleMutation = useMutation({
    mutationFn: () =>
      createCustomRole({
        data: {
          business_id: businessId,
          name: roleName,
          description: roleDesc || undefined,
          permissions: selectedPerms,
        },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["business_staff", businessId] });
      toast.success("Custom role created.");
      setRoleOpen(false);
      setRoleName("");
      setRoleDesc("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Role creation failed"),
  });

  const filteredMembers = members.filter(
    (m: any) =>
      !search ||
      (m.display_name ?? "").toLowerCase().includes(search.toLowerCase()) ||
      m.invited_email.toLowerCase().includes(search.toLowerCase()),
  );

  const memberColumns: DataColumn<any>[] = [
    {
      key: "name",
      header: "Member",
      sortValue: (m) => m.display_name || "",
      render: (m) => (
        <div>
          <div className="font-medium">{m.display_name || "Member"}</div>
          <div className="text-xs text-muted-foreground">{m.invited_email}</div>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      render: (m) => (
        <Select
          value={m.role_id}
          onValueChange={(rid) => updateMutation.mutate({ member_id: m.id, role_id: rid })}
        >
          <SelectTrigger className="h-11 sm:h-8 w-full sm:w-36 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {assignableRoles.map((r: any) => (
              <SelectItem key={r.id} value={r.id}>
                {r.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (m) => m.status,
      render: (m) => <StatusBadge status={m.status} />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (m) =>
        m.roles?.key !== "owner" ? (
          <div className="inline-flex items-center gap-1">
            <Button
              size="sm"
              variant="outline"
              className="h-10 sm:h-7 text-xs"
              onClick={() =>
                updateMutation.mutate({
                  member_id: m.id,
                  status: m.status === "disabled" ? "active" : "disabled",
                })
              }
            >
              {m.status === "disabled" ? "Enable" : "Disable"}
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-10 w-10 sm:h-7 sm:w-7"
              title="Remove Staff"
              onClick={() => setConfirmRemove(m)}
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </Button>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Owner</span>
        ),
    },
  ];

  const logColumns: DataColumn<any>[] = [
    {
      key: "time",
      header: "Timestamp",
      sortValue: (l) => l.created_at,
      render: (l) => (
        <span className="text-xs text-muted-foreground">
          {new Date(l.created_at).toLocaleString()}
        </span>
      ),
    },
    {
      key: "action",
      header: "Action",
      sortValue: (l) => l.action,
      render: (l) => <span className="font-mono text-xs font-semibold">{l.action}</span>,
    },
    {
      key: "entity",
      header: "Entity",
      render: (l) => <span className="text-xs">{l.entity_type}</span>,
    },
    {
      key: "meta",
      header: "Details",
      render: (l) => (
        <span className="font-mono text-[11px] text-muted-foreground">
          {JSON.stringify(l.metadata)}
        </span>
      ),
    },
  ];

  if (isError || isPending)
    return (
      <BusinessDataState label="staff records" failed={isError} retry={() => void refetch()} />
    );

  return (
    <div className="space-y-6">
      <Tabs defaultValue="members">
        <TabsList className="w-full sm:w-fit">
          <TabsTrigger value="members">Team Members</TabsTrigger>
          <TabsTrigger value="matrix">Permission Matrix</TabsTrigger>
          <TabsTrigger value="activity">Staff Activity</TabsTrigger>
        </TabsList>

        <TabsContent value="members" className="mt-4">
          <DataTable
            data={filteredMembers}
            columns={memberColumns}
            getRowKey={(m) => m.id}
            loading={isLoading}
            searchPlaceholder="Search staff name or email..."
            searchValue={search}
            onSearchChange={setSearch}
            emptyIcon={<UserCog className="h-5 w-5" />}
            emptyTitle="No team members yet"
            emptyDescription="Invite managers, cashiers, or accountants with least-privilege permissions."
            mobileCard={(m) => (
              <div className="card-elevated p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-sm truncate">{m.display_name || "Member"}</div>
                    <div className="text-xs text-muted-foreground truncate">{m.invited_email}</div>
                  </div>
                  <StatusBadge status={m.status} />
                </div>
                <div className="space-y-2 border-t border-border pt-2">
                  <Select
                    value={m.role_id}
                    disabled={m.roles?.key === "owner"}
                    onValueChange={(rid) =>
                      updateMutation.mutate({ member_id: m.id, role_id: rid })
                    }
                  >
                    <SelectTrigger className="h-11 w-full text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {assignableRoles.map((r: any) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {m.roles?.key !== "owner" && (
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-11 flex-1 text-xs"
                        onClick={() =>
                          updateMutation.mutate({
                            member_id: m.id,
                            status: m.status === "disabled" ? "active" : "disabled",
                          })
                        }
                      >
                        {m.status === "disabled" ? "Enable" : "Disable"}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-11 w-11 shrink-0"
                        title="Remove Staff"
                        aria-label="Remove Staff"
                        onClick={() => setConfirmRemove(m)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )}
          />
        </TabsContent>

        <TabsContent value="matrix" className="mt-4">
          <div className="md:hidden space-y-3">
            {roles.map((r: any) => {
              const granted = BUSINESS_PERMISSIONS.filter((perm) =>
                (r.role_permissions ?? []).some((rp: any) => rp.permission_code === perm),
              );
              return (
                <div key={r.id} className="card-elevated p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
                      <span className="font-semibold text-sm truncate">{r.name}</span>
                    </div>
                    <span className="text-xs font-mono text-muted-foreground shrink-0">
                      {granted.length}/{BUSINESS_PERMISSIONS.length} perms
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {granted.map((perm) => (
                      <span
                        key={perm}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-1 font-mono text-[11px]"
                      >
                        <Check className="h-3 w-3 text-success shrink-0" />
                        {perm}
                      </span>
                    ))}
                    {granted.length === 0 && (
                      <span className="text-xs text-muted-foreground">No permissions granted.</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="hidden md:block card-elevated overflow-x-auto">
            <div className="p-4 border-b border-border flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              <span className="section-title">Role Permission Matrix</span>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/30 text-left text-muted-foreground">
                  <th className="p-3">Permission</th>
                  {roles.map((r: any) => (
                    <th key={r.id} className="p-3 text-center">
                      {r.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {BUSINESS_PERMISSIONS.map((perm) => (
                  <tr key={perm} className="border-b border-border/50">
                    <td className="p-3 font-mono text-[11px]">{perm}</td>
                    {roles.map((r: any) => {
                      const has = (r.role_permissions ?? []).some(
                        (rp: any) => rp.permission_code === perm,
                      );
                      return (
                        <td key={r.id} className="p-3 text-center">
                          {has ? (
                            <Check className="h-4 w-4 text-success mx-auto" />
                          ) : (
                            <Minus className="h-3.5 w-3.5 text-muted-foreground/40 mx-auto" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="activity" className="mt-4">
          <DataTable
            data={logs}
            columns={logColumns}
            getRowKey={(l) => l.id}
            loading={isLoading}
            emptyTitle="No activity logged yet"
            emptyDescription="Sensitive operations (invoices, payments, role updates, settings) appear here."
            mobileCard={(l) => (
              <div className="card-elevated p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono text-xs font-semibold">{l.action}</span>
                  <span className="text-xs text-muted-foreground shrink-0">{l.entity_type}</span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {new Date(l.created_at).toLocaleString()}
                </div>
                <div className="font-mono text-[11px] text-muted-foreground break-all rounded-md bg-muted/40 p-2">
                  {JSON.stringify(l.metadata)}
                </div>
              </div>
            )}
          />
        </TabsContent>
      </Tabs>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Invite Staff Member</DialogTitle>
            <p className="text-sm text-muted-foreground">
              Access is activated when the staff member signs in with the matching verified email.
              No email is sent automatically.
            </p>
          </DialogHeader>
          <form
            className="space-y-3 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              inviteMutation.mutate();
            }}
          >
            <div className="space-y-1">
              <Label>Staff Name *</Label>
              <Input
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Sita Gurung"
              />
            </div>
            <div className="space-y-1">
              <Label>Email *</Label>
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@business.com"
              />
            </div>
            <div className="space-y-1">
              <Label>Role</Label>
              <Select value={roleId || assignableRoles[0]?.id || ""} onValueChange={setRoleId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {assignableRoles.map((r: any) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" disabled={inviteMutation.isPending} className="w-full">
              Send Staff Invite
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={roleOpen} onOpenChange={setRoleOpen}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Custom Staff Role</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              createRoleMutation.mutate();
            }}
          >
            <div className="space-y-1">
              <Label>Role Name *</Label>
              <Input
                required
                value={roleName}
                onChange={(e) => setRoleName(e.target.value)}
                placeholder="e.g. Store Supervisor"
              />
            </div>
            <div className="space-y-1">
              <Label>Description</Label>
              <Input value={roleDesc} onChange={(e) => setRoleDesc(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Permissions ({selectedPerms.length} selected)</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2 rounded-xl border border-border p-3 max-h-56 overflow-y-auto text-xs">
                {BUSINESS_PERMISSIONS.map((perm) => (
                  <label
                    key={perm}
                    className="flex items-center gap-2.5 min-h-11 sm:min-h-0 px-2 py-1 rounded-lg hover:bg-muted/40 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      className="h-5 w-5 sm:h-4 sm:w-4 shrink-0"
                      checked={selectedPerms.includes(perm)}
                      onChange={(e) =>
                        setSelectedPerms((prev) =>
                          e.target.checked ? [...prev, perm] : prev.filter((p) => p !== perm),
                        )
                      }
                    />
                    <span className="font-mono text-[11px]">{perm}</span>
                  </label>
                ))}
              </div>
            </div>
            <Button
              type="submit"
              disabled={createRoleMutation.isPending || selectedPerms.length === 0}
              className="w-full"
            >
              Create Role
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmRemove)}
        onOpenChange={(o) => !o && setConfirmRemove(null)}
        title="Remove Staff Member?"
        description={`Remove ${confirmRemove?.invited_email} from this business workspace? They will immediately lose access.`}
        confirmLabel="Remove Member"
        onConfirm={() => confirmRemove && removeMutation.mutate(confirmRemove.id)}
      />
    </div>
  );
}
