import { useState, useEffect } from "react";
import { useRouter } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useBusiness } from "@/hooks/useBusiness";
import { availableBusinessWorkflows, canOpenBusinessRoute } from "@/lib/business-workflows";
import { useProfile } from "@/hooks/useProfile";
import { getVisibleModules } from "@/lib/modules";
import { Search, Plus, ArrowRight } from "lucide-react";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenQuickAdd?: () => void;
}

export function CommandPaletteModal({ open, onOpenChange, onOpenQuickAdd }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const router = useRouter();
  const { profile } = useProfile();
  const { can, business, supportsBusinessModules, isLoading } = useBusiness();

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const workspaceType = profile?.workspaceType || "business";
  const visibleModules = getVisibleModules(
    workspaceType,
    profile?.disabledModules || [],
    profile?.betaFeaturesEnabled || false,
    profile?.enabledModules || [],
  );

  const navItems = visibleModules
    .filter(
      (mod) =>
        workspaceType !== "business" ||
        canOpenBusinessRoute(mod.route, can, supportsBusinessModules, Boolean(business)),
    )
    .map((mod) => ({
      label: mod.name,
      href: mod.route,
      group: mod.navigationGroup,
      icon: mod.icon,
    }));

  const canCreate = availableBusinessWorkflows(
    can,
    supportsBusinessModules && Boolean(business) && !isLoading,
  ).some((action) => action.to === "/sales");
  const filtered = navItems.filter(
    (item) =>
      item.label.toLowerCase().includes(query.toLowerCase()) ||
      item.group.toLowerCase().includes(query.toLowerCase()),
  );

  const handleNavigate = (href: string) => {
    router.navigate({ to: href });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg p-0 overflow-hidden border-border bg-popover shadow-xl">
        <DialogTitle className="sr-only">Search workspace</DialogTitle>
        <div className="flex items-center px-4 border-b border-border bg-muted/30">
          <Search className="h-4 w-4 text-muted-foreground mr-2 shrink-0" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to module, report, or action..."
            className="border-0 shadow-none focus-visible:ring-0 text-sm py-4 h-12 bg-transparent"
          />
          <kbd className="hidden sm:inline-flex h-5 items-center gap-1 rounded border border-border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {(workspaceType !== "business" || canCreate) && (
            <button
              type="button"
              onClick={() => {
                onOpenChange(false);
                if (workspaceType === "business") {
                  void router.navigate({ to: "/sales", search: { create: true } });
                } else {
                  onOpenQuickAdd?.();
                }
              }}
              className="w-full flex items-center justify-between p-2.5 rounded-lg hover:bg-accent hover:text-accent-foreground transition text-left text-sm font-medium text-foreground"
            >
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-md bg-primary/10 text-primary">
                  <Plus className="h-4 w-4" />
                </div>
                <span>{workspaceType === "business" ? "Create Sales Invoice" : "Quick Entry"}</span>
              </div>
              <kbd className="h-5 inline-flex items-center rounded border border-border bg-muted px-1.5 font-mono text-[10px] text-muted-foreground">
                N
              </kbd>
            </button>
          )}

          <div className="px-2 py-1.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
            Navigation
          </div>

          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-muted-foreground">
              No matching pages.
            </p>
          ) : (
            filtered.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  type="button"
                  key={item.href}
                  onClick={() => handleNavigate(item.href)}
                  className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-muted transition text-left text-sm text-foreground"
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 text-muted-foreground" />
                    <span>{item.label}</span>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                </button>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
