import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Receipt, ShoppingBag, Wallet, Users, Package } from "lucide-react";
import { availableBusinessWorkflows } from "@/lib/business-workflows";
import { useBusiness } from "@/hooks/useBusiness";

const icons = {
  "/sales": Receipt,
  "/purchases": ShoppingBag,
  "/expenses": Wallet,
  "/parties": Users,
  "/inventory": Package,
};

export function BusinessQuickActions() {
  const { can, activeBusinessId, isLoading, supportsBusinessModules } = useBusiness();
  const actions = availableBusinessWorkflows(
    can,
    supportsBusinessModules && Boolean(activeBusinessId) && !isLoading,
  );

  if (!actions.length) return null;
  return (
    <section aria-labelledby="business-quick-actions" className="no-print space-y-3">
      <h2 id="business-quick-actions" className="text-sm font-semibold">
        Quick actions
      </h2>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">
        {actions.map((action) => {
          const Icon = icons[action.to];
          return (
            <Link
              key={action.to}
              to={action.to}
              search={{ create: true }}
              className="group flex min-h-20 items-center gap-3 rounded-xl border border-border bg-card p-3 transition hover:border-primary/50 hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{action.label}</span>
                <span className="block text-xs text-muted-foreground">{action.description}</span>
              </span>
              <ArrowUpRight
                className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-primary"
                aria-hidden="true"
              />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
