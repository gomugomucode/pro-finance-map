import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  inviteBusinessMember,
  listBusinessStaff,
  updateBusinessMember,
} from "@/lib/finance.functions";
import { BusinessPageShell } from "@/components/BusinessPageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Plus, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/_authenticated/staff")({
  component: StaffRoute,
});

function StaffRoute() {
  const [open, setOpen] = useState(false);

  return (
    <BusinessPageShell
      title="Staff & Role Permissions"
      subtitle="Invite team members, assign roles, restrict sensitive financials, and audit activity logs."
      requiredPermission="staff:manage"
      actions={
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> Invite Staff
        </Button>
      }
    >
      {({ businessId }) => <StaffContent businessId={businessId} open={open} setOpen={setOpen} />}
    </BusinessPageShell>
  );
}

function StaffContent({
  businessId,
  open,
  setOpen,
}: {
  businessId: string;
  open: boolean;
  setOpen: (v: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [roleId, setRoleId] = useState("");

  const { data } = useQuery({
    queryKey: ["business_staff", businessId],
    queryFn: () => listBusinessStaff({ data: { business_id: businessId } }),
  });

  const members = data?.members ?? [];
  const roles = data?.roles ?? [];
  const logs = data?.logs ?? [];

  const inviteMutation = useMutation({
    mutationFn: () =>
      inviteBusinessMember({
        data: {
          business_id: businessId,
          email,
          display_name: displayName,
          role_id: roleId || roles[0]?.id,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["business_staff", businessId] });
      toast.success("Staff member invited!");
      setOpen(false);
      setEmail("");
      setDisplayName("");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Invite failed"),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { member_id: string; role_id?: string; status?: "active" | "disabled" }) =>
      updateBusinessMember({ data: { business_id: businessId, ...payload } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["business_staff", businessId] });
      toast.success("Member updated.");
    },
  });

  return (
    <div className="space-y-6">
      <div className="card-elevated overflow-x-auto">
        <div className="p-4 border-b border-border font-bold text-sm">Team Members</div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="p-3.5">Member</th>
              <th className="p-3.5">Email</th>
              <th className="p-3.5">Role</th>
              <th className="p-3.5">Status</th>
              <th className="p-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m: any) => (
              <tr key={m.id} className="border-b border-border/60">
                <td className="p-3.5 font-semibold">{m.display_name || "Member"}</td>
                <td className="p-3.5 text-xs text-muted-foreground">{m.invited_email}</td>
                <td className="p-3.5">
                  <Select
                    value={m.role_id}
                    onValueChange={(rid) => updateMutation.mutate({ member_id: m.id, role_id: rid })}
                  >
                    <SelectTrigger className="h-8 w-36 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {roles.map((r: any) => (
                        <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </td>
                <td className="p-3.5">
                  <Badge variant="outline" className="capitalize text-[11px]">{m.status}</Badge>
                </td>
                <td className="p-3.5 text-right">
                  {m.roles?.key !== "owner" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() =>
                        updateMutation.mutate({
                          member_id: m.id,
                          status: m.status === "disabled" ? "active" : "disabled",
                        })
                      }
                    >
                      {m.status === "disabled" ? "Enable" : "Disable"}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Role Permissions Reference */}
      <div className="card-elevated p-5">
        <h2 className="text-sm font-bold flex items-center gap-2 mb-3">
          <ShieldCheck className="h-4 w-4 text-primary" /> Role Permissions Overview
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {roles.map((r: any) => (
            <div key={r.id} className="rounded-xl border border-border bg-surface p-3.5 text-xs">
              <div className="font-bold text-sm">{r.name}</div>
              <p className="text-muted-foreground mt-1">{r.description}</p>
              <p className="mt-2 font-mono text-[11px] text-primary">
                {(r.role_permissions ?? []).length} permissions
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Activity Audit Logs */}
      <div className="card-elevated overflow-x-auto">
        <div className="p-4 border-b border-border font-bold text-sm">Activity Audit Log</div>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border text-left text-muted-foreground">
              <th className="p-3">Timestamp</th>
              <th className="p-3">Action</th>
              <th className="p-3">Entity</th>
              <th className="p-3">Details</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((l: any) => (
              <tr key={l.id} className="border-b border-border/50">
                <td className="p-3 text-muted-foreground">{new Date(l.created_at).toLocaleString()}</td>
                <td className="p-3 font-mono font-semibold">{l.action}</td>
                <td className="p-3">{l.entity_type}</td>
                <td className="p-3 font-mono text-muted-foreground">{JSON.stringify(l.metadata)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Invite Staff Member</DialogTitle></DialogHeader>
          <form
            className="space-y-3 mt-2"
            onSubmit={(e) => {
              e.preventDefault();
              inviteMutation.mutate();
            }}
          >
            <div className="space-y-1">
              <Label>Staff Name *</Label>
              <Input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="e.g. Sita Gurung" />
            </div>
            <div className="space-y-1">
              <Label>Email *</Label>
              <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="staff@business.com" />
            </div>
            <div className="space-y-1">
              <Label>Role</Label>
              <Select value={roleId || roles[1]?.id || roles[0]?.id || ""} onValueChange={setRoleId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {roles.map((r: any) => (
                    <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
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
    </div>
  );
}
