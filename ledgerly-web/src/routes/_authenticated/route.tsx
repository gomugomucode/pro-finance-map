import { WorkspaceSync } from "@/components/WorkspaceSync";
import { PendingRecovery } from "@/components/PendingRecovery";
import type { RecoveryKind } from "@/lib/offline-recovery";
import { hasPendingBusinessWrite, clearPendingBusinessWrites } from "@/lib/business-write-sync";
import { useState, useEffect, type ComponentType } from "react";
import {
  createFileRoute,
  Outlet,
  redirect,
  Link,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { listBusinessNotifications, markBusinessNotificationRead } from "@/lib/finance.functions";
import { QuickAddTransaction } from "@/features/transactions/QuickAddTransaction";
import { CommandPaletteModal } from "@/components/CommandPaletteModal";
import { UserAvatar } from "@/components/UserAvatar";
import { OnboardingModal } from "@/components/OnboardingModal";
import { BusinessOnboardingModal } from "@/components/BusinessOnboardingModal";
import { useProfile } from "@/hooks/useProfile";
import { useBusiness } from "@/hooks/useBusiness";
import { useTheme } from "@/hooks/useTheme";
import { getVisibleModules, NavigationGroup } from "@/lib/modules";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Bell,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  FolderOpen,
  HelpCircle,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Receipt,
  ScanBarcode,
  Search,
  Settings,
  ShoppingBag,
  Store,
  Sun,
  User,
  UserCog,
  Users,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  canUsePos,
  availableBusinessWorkflows,
  canOpenBusinessRoute,
} from "@/lib/business-workflows";
import { hasPendingPos, clearPendingPos } from "@/lib/pos-sync";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const supabaseConfigured = Boolean(
      import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    );
    if (!supabaseConfigured) {
      throw redirect({
        to: "/auth",
        search: { redirect: location.pathname + location.searchStr + location.hash },
      });
    }
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      throw redirect({
        to: "/auth",
        search: { redirect: location.pathname + location.searchStr + location.hash },
      });
    }
  },
  component: AppLayout,
  errorComponent: ({ reset }) => (
    <div className="flex h-screen w-full flex-col items-center justify-center p-4 bg-background">
      <h2 className="text-lg font-semibold">Something went wrong</h2>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Your workspace could not be loaded. Please try again.
      </p>
      <Button className="mt-4" onClick={reset}>
        Try again
      </Button>
    </div>
  ),
});

interface NavItemDef {
  label: string;
  to: string;
  icon: ComponentType<{ className?: string }>;
}

interface NavGroupDef {
  heading: string;
  items: NavItemDef[];
}

const BUSINESS_NAV_GROUPS: NavGroupDef[] = [
  {
    heading: "OVERVIEW",
    items: [{ label: "Dashboard", to: "/business", icon: LayoutDashboard }],
  },
  {
    heading: "TRANSACTIONS",
    items: [
      { label: "Sales", to: "/sales", icon: Receipt },
      { label: "Quick POS", to: "/pos", icon: ScanBarcode },
      { label: "Purchases", to: "/purchases", icon: ShoppingBag },
      { label: "Expenses", to: "/expenses", icon: Wallet },
    ],
  },
  {
    heading: "MANAGEMENT",
    items: [
      { label: "Customers & Suppliers", to: "/parties", icon: Users },
      { label: "Inventory", to: "/inventory", icon: Package },
      { label: "Business Accounts", to: "/business-accounts", icon: Landmark },
      { label: "Documents", to: "/documents", icon: FolderOpen },
    ],
  },
  {
    heading: "INSIGHTS",
    items: [{ label: "Reports", to: "/reports", icon: FileSpreadsheet }],
  },
  {
    heading: "ORGANIZATION",
    items: [
      { label: "Staff & Permissions", to: "/staff", icon: UserCog },
      { label: "Business Settings", to: "/business-settings", icon: Settings },
    ],
  },
];

const ROUTE_LABELS: Record<string, string> = {
  "/business": "Dashboard",
  "/sales": "Sales",
  "/pos": "Quick POS",
  "/purchases": "Purchases",
  "/expenses": "Expenses",
  "/parties": "Customers & Suppliers",
  "/inventory": "Inventory",
  "/business-accounts": "Business Accounts",
  "/documents": "Documents",
  "/reports": "Reports",
  "/staff": "Staff & Permissions",
  "/business-settings": "Business Settings",
  "/settings": "User Profile",
  "/feedback": "Help & Support",
  "/dashboard": "Personal Dashboard",
};

function AppLayout() {
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const queryClient = useQueryClient();
  const { profile, updateProfile } = useProfile();
  const {
    businesses,
    activeBusinessId,
    business,
    roleName,
    switchBusiness,
    can,
    isLoading,
    supportsBusinessModules,
  } = useBusiness();
  const { theme, setTheme } = useTheme();
  const [recoveryRevision, setRecoveryRevision] = useState(0);
  const recoveryKinds: RecoveryKind[] = [];
  if (canUsePos(can)) recoveryKinds.push("pos");
  if (can("purchases:read") && can("purchases:write")) recoveryKinds.push("purchase");
  if (can("expenses:read") && can("expenses:write")) recoveryKinds.push("expense");
  if (can("sales:read") && can("sales:write")) recoveryKinds.push("sale");
  if (can("parties:read") && can("parties:write")) recoveryKinds.push("payment");
  if (can("inventory:read") && can("inventory:write")) recoveryKinds.push("stock");
  if (can("accounts:read") && can("accounts:write")) recoveryKinds.push("transfer", "cash");

  const quickActions = availableBusinessWorkflows(
    can,
    supportsBusinessModules && Boolean(business) && !isLoading,
  );
  const canCreateSale = quickActions.some((action) => action.to === "/sales");

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem("khataflow_sidebar_collapsed") === "true";
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [newBizOpen, setNewBizOpen] = useState(false);

  const toggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        window.localStorage.setItem("khataflow_sidebar_collapsed", String(next));
      }
      return next;
    });
  };

  useEffect(() => {
    if (profile && profile.onboardingCompleted === false) {
      setOnboardingOpen(true);
    }
  }, [profile]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isInput = (e.target as HTMLElement | null)?.closest?.(
        "input, textarea, select, [contenteditable], [role=dialog]",
      );
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
        return;
      }
      if (
        !isInput &&
        !e.repeat &&
        e.key.toLowerCase() === "n" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        if ((profile?.workspaceType ?? "business") !== "business") {
          e.preventDefault();
          setQuickAddOpen(true);
        } else if (canCreateSale) {
          e.preventDefault();
          void router.navigate({ to: "/sales", search: { create: true } });
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [profile?.workspaceType, router, canCreateSale]);

  const supabaseConfigured = Boolean(
    import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  );

  const notificationsQuery = useQuery({
    queryKey: ["business_notifications", activeBusinessId],
    queryFn: () => listBusinessNotifications({ data: { business_id: activeBusinessId! } }),
    enabled: Boolean(activeBusinessId && supabaseConfigured && can("notifications:manage")),
  });
  const unreadAlerts = (notificationsQuery.data ?? []).filter(
    (n: { is_read: boolean }) => !n.is_read,
  );

  const markReadMutation = useMutation({
    mutationFn: (notificationId?: string) =>
      markBusinessNotificationRead({
        data: { business_id: activeBusinessId!, notification_id: notificationId },
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["business_notifications", activeBusinessId] }),
  });

  const onSignOut = async () => {
    try {
      if (
        (hasPendingPos(sessionStorage) || hasPendingBusinessWrite(sessionStorage)) &&
        !window.confirm(
          "Pending business records are stored in this tab. Signing out clears them; save an encrypted checkpoint first if needed. An existing encrypted device checkpoint remains until removed. Sign out?",
        )
      )
        return;
      clearPendingPos(sessionStorage);
      clearPendingBusinessWrites(sessionStorage);
    } catch {
      // Storage unavailable; continue sign-out rather than prevent account security.
    }
    await queryClient.cancelQueries();
    queryClient.clear();
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    router.navigate({ to: "/auth", replace: true });
  };

  const workspaceType = profile?.workspaceType || "business";
  const isPersonalMode = workspaceType !== "business";
  const personalModules = getVisibleModules(
    workspaceType,
    profile?.disabledModules || [],
    profile?.betaFeaturesEnabled || false,
    profile?.enabledModules || [],
  );

  const navGroups: NavGroupDef[] = isPersonalMode
    ? (
        [
          "Core",
          "Planning & Goals",
          "Evidence & Vault",
          "Business & Analytics",
          "Wealth & Liabilities",
          "System",
        ] as NavigationGroup[]
      )
        .map((g) => ({
          heading: g.toUpperCase(),
          items: personalModules
            .filter((m) => m.navigationGroup === g)
            .map((m) => ({ label: m.shortName || m.name, to: m.route, icon: m.icon })),
        }))
        .filter((g) => g.items.length > 0)
    : BUSINESS_NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) =>
          canOpenBusinessRoute(item.to, can, supportsBusinessModules, Boolean(business)),
        ),
      })).filter((group) => group.items.length > 0);

  const currentPageLabel = ROUTE_LABELS[pathname] || "Workspace";

  const renderSidebarBody = (isMobile = false) => {
    const isCollapsed = !isMobile && collapsed;
    return (
      <div className="flex h-full min-h-0 flex-col bg-sidebar text-sidebar-foreground">
        {/* Top: Logo + Collapse */}
        <div
          className={cn(
            "flex h-16 shrink-0 items-center border-b border-sidebar-border px-3",
            isCollapsed ? "justify-center" : "justify-between",
          )}
        >
          <Link
            to={isPersonalMode ? "/dashboard" : "/business"}
            onClick={() => isMobile && setMobileOpen(false)}
            aria-label="KhataFlow home"
            className="flex items-center gap-2.5 min-w-0"
          >
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
              <Store className="h-4 w-4" />
            </div>
            {!isCollapsed && (
              <span className="text-base font-bold tracking-tight truncate">KhataFlow</span>
            )}
          </Link>
          {!isMobile && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleCollapse}
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
              aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {isCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </Button>
          )}
        </div>

        {/* Business Switcher */}
        <div className={cn("border-b border-sidebar-border p-3", isCollapsed && "px-2")}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Switch workspace"
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-3 text-left text-xs transition hover:bg-muted/60",
                  isCollapsed && "justify-center px-0",
                )}
              >
                <Building2 className="h-4 w-4 shrink-0 text-primary" />
                {!isCollapsed && (
                  <>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-foreground">
                        {business?.name || "Select Business"}
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {business ? roleName : "No business yet"}
                      </div>
                    </div>
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  </>
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-60">
              <DropdownMenuLabel className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Businesses
              </DropdownMenuLabel>
              {businesses.map((b) => (
                <DropdownMenuItem
                  key={b.id}
                  onClick={() => switchBusiness(b.id)}
                  className="flex items-center justify-between text-xs cursor-pointer"
                >
                  <span className="truncate font-medium">{b.name}</span>
                  {b.id === activeBusinessId && <Check className="h-3.5 w-3.5 text-primary" />}
                </DropdownMenuItem>
              ))}
              {supportsBusinessModules && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => setNewBizOpen(true)}
                    className="text-xs cursor-pointer"
                  >
                    <Plus className="mr-2 h-3.5 w-3.5 text-primary" /> Create New Business
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() =>
                      updateProfile({ workspaceType: isPersonalMode ? "business" : "personal" })
                    }
                    className="text-xs text-muted-foreground cursor-pointer"
                  >
                    Switch to {isPersonalMode ? "Business Mode" : "Personal Finance Mode"}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Navigation Groups */}
        <nav
          aria-label="Workspace navigation"
          className="flex-1 min-h-0 overflow-y-auto px-3 py-4 space-y-5"
        >
          {navGroups.map((group) => (
            <div key={group.heading} className="space-y-1">
              {!isCollapsed && (
                <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground">
                  {group.heading}
                </div>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.to;
                const linkEl = (
                  <Link
                    key={item.to}
                    to={item.to}
                    aria-label={item.label}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => isMobile && setMobileOpen(false)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                      isMobile && "min-h-11",
                      isCollapsed && "justify-center px-0",
                      isActive
                        ? "bg-primary/10 text-primary font-semibold ring-1 ring-inset ring-primary/20"
                        : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                    )}
                  >
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        isActive ? "text-primary" : "text-muted-foreground",
                      )}
                    />
                    {!isCollapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );

                if (isCollapsed) {
                  return (
                    <Tooltip key={item.to}>
                      <TooltipTrigger asChild>{linkEl}</TooltipTrigger>
                      <TooltipContent side="right" className="text-xs">
                        {item.label}
                      </TooltipContent>
                    </Tooltip>
                  );
                }
                return linkEl;
              })}
            </div>
          ))}
        </nav>

        {/* Bottom Utility Actions */}
        <div className="border-t border-sidebar-border p-3 space-y-1 shrink-0">
          <Link
            to="/feedback"
            aria-label="Help and support"
            onClick={() => isMobile && setMobileOpen(false)}
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground transition-colors",
              isCollapsed && "justify-center px-0",
            )}
          >
            <HelpCircle className="h-4 w-4 shrink-0" />
            {!isCollapsed && <span>Help & Support</span>}
          </Link>

          <button
            type="button"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            aria-label={theme === "dark" ? "Light mode" : "Dark mode"}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground transition-colors",
              isCollapsed && "justify-center px-0",
            )}
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4 shrink-0" />
            ) : (
              <Moon className="h-4 w-4 shrink-0" />
            )}
            {!isCollapsed && <span>{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>}
          </button>

          <Link
            to="/settings"
            aria-label="User profile"
            onClick={() => isMobile && setMobileOpen(false)}
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground transition-colors",
              isCollapsed && "justify-center px-0",
            )}
          >
            <User className="h-4 w-4 shrink-0" />
            {!isCollapsed && (
              <span className="truncate">{profile?.displayName || "User Profile"}</span>
            )}
          </Link>

          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            className={cn(
              "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors",
              isCollapsed && "justify-center px-0",
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!isCollapsed && <span>Logout</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <TooltipProvider delayDuration={120}>
      <div className="flex min-h-dvh bg-background text-foreground">
        <a
          href="#workspace-main"
          className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded-lg focus:bg-card focus:p-3"
        >
          Skip to main content
        </a>
        {/* Desktop Collapsible Sidebar */}
        <aside
          className={cn(
            "hidden md:flex shrink-0 flex-col border-r border-sidebar-border transition-[width] duration-200 no-print",
            collapsed ? "w-[72px]" : "w-[256px]",
          )}
        >
          <div className="sticky top-0 h-dvh">{renderSidebarBody(false)}</div>
        </aside>

        {/* Main Viewport */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Clean Top Bar */}
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-1 sm:gap-3 border-b border-border bg-surface/95 backdrop-blur px-2 sm:px-6 no-print">
            {/* Left: Mobile Drawer + Breadcrumb */}
            <div className="flex items-center gap-1 sm:gap-3 min-w-0">
              <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                <SheetTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="md:hidden h-11 w-11 shrink-0 -ml-1.5"
                    aria-label="Open menu"
                  >
                    <Menu className="h-5 w-5" />
                  </Button>
                </SheetTrigger>
                <SheetContent
                  side="left"
                  className="p-0 w-[min(18.5rem,85vw)] pb-[env(safe-area-inset-bottom)]"
                >
                  <SheetTitle className="sr-only">Workspace navigation</SheetTitle>
                  {renderSidebarBody(true)}
                </SheetContent>
              </Sheet>

              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
                <Link
                  to="/business"
                  className="hidden sm:inline text-muted-foreground hover:text-foreground"
                >
                  KhataFlow
                </Link>
                {business && (
                  <>
                    <ChevronRight className="hidden sm:inline h-3.5 w-3.5 text-muted-foreground/60" />
                    <span className="hidden lg:inline truncate max-w-[160px] text-muted-foreground">
                      {business.name}
                    </span>
                  </>
                )}
                <ChevronRight className="hidden sm:inline h-3.5 w-3.5 text-muted-foreground/60" />
                <span className="font-semibold text-foreground truncate">{currentPageLabel}</span>
              </nav>
            </div>

            {/* Right: Search, Quick Create, Notifications, Business Pill, User */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setCmdOpen(true)}
                className="sm:hidden h-11 w-11"
                aria-label="Search pages"
              >
                <Search className="h-4 w-4" />
              </Button>
              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                className="hidden sm:flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-muted-foreground hover:border-foreground/20 transition w-48 lg:w-60"
              >
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Search pages...</span>
                <kbd className="ml-auto rounded border border-border bg-muted px-1 font-mono text-[10px]">
                  Ctrl+K
                </kbd>
              </button>

              {!isPersonalMode && quickActions.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="sm"
                      className="h-11 sm:h-8 min-w-11 sm:min-w-0 gap-1.5 text-xs font-medium"
                      aria-label="Quick Create"
                    >
                      <Plus className="h-4 w-4" />
                      <span className="hidden sm:inline">Quick Create</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    {quickActions.map((action) => (
                      <DropdownMenuItem
                        key={action.to}
                        onClick={() => router.navigate({ to: action.to, search: { create: true } })}
                      >
                        {action.label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="relative h-11 w-11 sm:h-8 sm:w-8"
                    aria-label="Notifications"
                  >
                    <Bell className="h-4 w-4" />
                    {unreadAlerts.length > 0 && (
                      <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white">
                        {unreadAlerts.length}
                      </span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-[min(20rem,calc(100vw-1rem))] p-3">
                  <div className="flex items-center justify-between border-b border-border pb-2 mb-2">
                    <span className="text-xs font-semibold">Notifications</span>
                    {unreadAlerts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => markReadMutation.mutate(undefined)}
                        className="text-[11px] font-medium text-primary hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  {unreadAlerts.length === 0 ? (
                    <p className="py-6 text-center text-xs text-muted-foreground">
                      No unread alerts.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {unreadAlerts
                        .slice(0, 6)
                        .map((n: { id: string; title: string; body: string }) => (
                          <div key={n.id} className="rounded-lg border border-border p-2.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold truncate">{n.title}</span>
                              <button
                                type="button"
                                onClick={() => markReadMutation.mutate(n.id)}
                                className="text-[10px] text-primary hover:underline shrink-0"
                              >
                                Dismiss
                              </button>
                            </div>
                            <p className="mt-0.5 text-muted-foreground">{n.body}</p>
                          </div>
                        ))}
                    </div>
                  )}
                </PopoverContent>
              </Popover>

              {business && (
                <Badge variant="outline" className="hidden xl:inline-flex text-[11px] font-medium">
                  {roleName}
                </Badge>
              )}

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="grid h-11 w-11 sm:h-auto sm:w-auto place-items-center rounded-full focus:outline-none focus:ring-2 focus:ring-ring"
                    aria-label="User menu"
                  >
                    <UserAvatar
                      displayName={profile?.displayName}
                      avatarUrl={profile?.avatarUrl}
                      size="sm"
                    />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuLabel className="text-xs">
                    <div className="font-semibold truncate">{profile?.displayName || "User"}</div>
                    <div className="font-normal text-muted-foreground truncate">
                      {profile?.email}
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => router.navigate({ to: "/settings" })}
                    className="text-xs cursor-pointer"
                  >
                    <User className="mr-2 h-3.5 w-3.5" /> User Profile
                  </DropdownMenuItem>
                  {can("settings:manage") && (
                    <DropdownMenuItem
                      onClick={() => router.navigate({ to: "/business-settings" })}
                      className="text-xs cursor-pointer"
                    >
                      <Settings className="mr-2 h-3.5 w-3.5" /> Business Settings
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                    className="text-xs cursor-pointer"
                  >
                    {theme === "dark" ? (
                      <Sun className="mr-2 h-3.5 w-3.5" />
                    ) : (
                      <Moon className="mr-2 h-3.5 w-3.5" />
                    )}
                    Switch to {theme === "dark" ? "Light" : "Dark"} Theme
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={onSignOut}
                    className="text-xs text-destructive cursor-pointer"
                  >
                    <LogOut className="mr-2 h-3.5 w-3.5" /> Sign Out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          <main id="workspace-main" className="flex-1 min-w-0 overflow-y-auto" tabIndex={-1}>
            {!isPersonalMode &&
              profile?.id &&
              activeBusinessId &&
              recoveryKinds.length > 0 &&
              [
                "/business",
                "/pos",
                "/purchases",
                "/expenses",
                "/sales",
                "/parties",
                "/inventory",
                "/business-accounts",
              ].includes(pathname) && (
                <PendingRecovery
                  key={profile.id + activeBusinessId + recoveryKinds.join()}
                  user={profile.id}
                  business={activeBusinessId}
                  allowed={recoveryKinds}
                  onRestored={() => setRecoveryRevision((n) => n + 1)}
                />
              )}
            {!isPersonalMode &&
              pathname === "/business" &&
              profile?.id &&
              activeBusinessId &&
              recoveryKinds.length > 0 && (
                <WorkspaceSync
                  key={profile.id + activeBusinessId + recoveryKinds.join() + recoveryRevision}
                  user={profile.id}
                  business={activeBusinessId}
                  allowed={recoveryKinds}
                  onSynced={() => {
                    /* dashboard queries are invalidated by WorkspaceSync */
                  }}
                />
              )}
            <Outlet key={(activeBusinessId ?? "no-business") + ":" + recoveryRevision} />
          </main>

          <QuickAddTransaction open={quickAddOpen} onOpenChange={setQuickAddOpen} />
          <CommandPaletteModal
            open={cmdOpen}
            onOpenChange={setCmdOpen}
            onOpenQuickAdd={() => setQuickAddOpen(true)}
          />
          {profile && (
            <OnboardingModal
              key={profile.id}
              open={onboardingOpen}
              onOpenChange={setOnboardingOpen}
            />
          )}
          <BusinessOnboardingModal
            open={newBizOpen}
            onOpenChange={setNewBizOpen}
            onCreated={switchBusiness}
          />
        </div>
      </div>
    </TooltipProvider>
  );
}
