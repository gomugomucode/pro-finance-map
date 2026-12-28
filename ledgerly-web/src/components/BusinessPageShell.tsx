import { useState, type ReactNode } from "react";
import { useBusiness } from "@/hooks/useBusiness";
import { BusinessOnboardingModal } from "@/components/BusinessOnboardingModal";
import { BusinessPermission } from "@/lib/business-permissions";
import { PageHeader, EmptyState } from "@/components/ds";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Lock, Plus, Store } from "lucide-react";

interface BusinessPageShellProps {
  title: string;
  subtitle?: string;
  requiredPermission?: BusinessPermission;
  actions?: ReactNode;
  actionPermission?: BusinessPermission;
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
  actionPermission,
  children,
}: BusinessPageShellProps) {
  const {
    activeBusinessId,
    business,
    currency,
    roleName,
    can,
    isLoading,
    switchBusiness,
    supportsBusinessModules,
    error,
    retry,
  } = useBusiness();
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  if (!supportsBusinessModules) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <EmptyState
          icon={<Store className="h-6 w-6 text-primary" />}
          title="Business module unavailable"
          description="This module requires the Supabase business workspace. Your Neon ledger remains available from the dashboard."
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <EmptyState
          title="Could not load business"
          description="Check your connection and try again."
          action={<Button onClick={retry}>Try again</Button>}
        />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <div className="flex items-center justify-between border-b border-border pb-5">
          <div className="space-y-2">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-72" />
          </div>
          <Skeleton className="h-9 w-28" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-80 rounded-xl" />
      </div>
    );
  }

  if (!activeBusinessId || !business) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <EmptyState
          icon={<Store className="h-6 w-6 text-primary" />}
          title="Set up your first business workspace"
          description="Create a multi-tenant business profile to manage sales invoices, purchases, inventory stock, customer/supplier ledgers, and P&L reports."
          action={
            <Button onClick={() => setOnboardingOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Create Business
            </Button>
          }
        />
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
      <div className="mx-auto max-w-xl px-4 py-16">
        <EmptyState
          icon={<Lock className="h-6 w-6 text-destructive" />}
          title="Access restricted"
          description={`Your current role (${roleName}) does not have the "${requiredPermission}" permission required for this section.`}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <PageHeader
        title={title}
        subtitle={subtitle}
        badge={
          <Badge variant="outline" className="text-[11px] font-medium text-muted-foreground">
            {business.name} · {roleName}
          </Badge>
        }
        actions={!actionPermission || can(actionPermission) ? actions : undefined}
      />

      {children({
        businessId: activeBusinessId,
        currency,
        can,
        roleName,
      })}
    </div>
  );
}
