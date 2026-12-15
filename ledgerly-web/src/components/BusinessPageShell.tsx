import { useState, type ReactNode } from "react";
import { useBusiness } from "@/hooks/useBusiness";
import { BusinessOnboardingModal } from "@/components/BusinessOnboardingModal";
import { BusinessPermission } from "@/lib/business-permissions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Building2, Lock, Plus, Store } from "lucide-react";

interface BusinessPageShellProps {
  title: string;
  subtitle?: string;
  requiredPermission?: BusinessPermission;
  actions?: ReactNode;
  children: (ctx: {
    businessId: string;
    currency: string;
    can: (perm: BusinessPermission) => boolean;
    roleName: string;
  }) => ReactNode;
}

export function BusinessPageShell({
  title,
  subtitle,
  requiredPermission,
  actions,
  children,
}: BusinessPageShellProps) {
  const {
    businesses,
    activeBusinessId,
    business,
    currency,
    roleName,
    can,
    isLoading,
    switchBusiness,
  } = useBusiness();
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-4">
        <div className="h-8 w-56 rounded-lg bg-muted animate-pulse" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-muted animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-muted animate-pulse" />
      </div>
    );
  }

  if (!activeBusinessId || !business) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-accent text-primary">
          <Store className="h-7 w-7" />
        </div>
        <h1 className="mt-5 text-2xl font-bold tracking-tight">Create Your First Business</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Set up a multi-tenant business workspace to track sales invoices, purchases, stock inventory,
          customer/supplier ledgers, and P&L reports.
        </p>
        <Button onClick={() => setOnboardingOpen(true)} className="mt-6">
          <Plus className="mr-2 h-4 w-4" /> Create Business Workspace
        </Button>
        <BusinessOnboardingModal
          open={onboardingOpen}
          onOpenChange={setOnboardingOpen}
          onCreated={switchBusiness}
        />
      </div>
    );
  }

  if (requiredPermission && !can(requiredPermission)) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-destructive/10 text-destructive">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-xl font-bold">Access Restricted</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Your current role (<span className="font-semibold text-foreground">{roleName}</span>) does not
          have permission (<code className="text-xs">{requiredPermission}</code>) to view this module.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-border pb-4 no-print">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
            <Badge variant="outline" className="text-[11px] bg-accent text-primary border-primary/20">
              {roleName}
            </Badge>
          </div>
          {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Building2 className="h-4 w-4 text-muted-foreground hidden sm:block" />
            <Select value={activeBusinessId} onValueChange={switchBusiness}>
              <SelectTrigger className="h-9 w-48 text-xs font-semibold">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {businesses.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9"
              title="Add New Business"
              onClick={() => setOnboardingOpen(true)}
            >
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          {actions}
        </div>
      </div>

      {children({
        businessId: activeBusinessId,
        currency,
        can,
        roleName,
      })}

      <BusinessOnboardingModal
        open={onboardingOpen}
        onOpenChange={setOnboardingOpen}
        onCreated={switchBusiness}
      />
    </div>
  );
}
