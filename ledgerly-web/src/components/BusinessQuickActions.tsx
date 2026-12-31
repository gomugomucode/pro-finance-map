import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Receipt,
  ShoppingBag,
  Wallet,
  Users,
  Package,
  ScanBarcode,
} from "lucide-react";
import { availableBusinessWorkflows, canUsePos } from "@/lib/business-workflows";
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

  const showPos =
    supportsBusinessModules && Boolean(activeBusinessId) && !isLoading && canUsePos(can);
  if (!actions.length && !showPos) return null;
  return (
    <section aria-labelledby="business-quick-actions" className="no-print space-y-3">
      <h2 id="business-quick-actions" className="text-sm font-semibold">
        Quick actions
      </h2>
      <div className="grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-2 lg:grid-cols-3">
        {showPos && (
          <Link
            to="/pos"
            className="group flex min-h-20 items-center gap-3 rounded-xl bg-primary p-3 text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary-foreground/15">
              <ScanBarcode className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">Open register</span>
              <span className="block text-xs">Scan and bill at the counter</span>
            </span>
            <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        )}
        {actions.map((action) => {
          const Icon = icons[action.to];
          return (
            <Link
              key={action.to}
              to={action.to}
              search={{ create: true }}
              className="group flex min-h-20 items-center gap-3 rounded-xl border border-border bg-card p-3 transition hover:border-teal-600/50 hover:bg-teal-50 dark:hover:bg-teal-950/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{action.label}</span>
                <span className="block text-xs text-muted-foreground">{action.description}</span>
              </span>
              <ArrowUpRight
                className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-teal-700 dark:group-hover:text-teal-300"
                aria-hidden="true"
              />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
