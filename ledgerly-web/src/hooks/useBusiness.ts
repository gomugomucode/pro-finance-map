import { useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getBusinessContext, listMyBusinesses } from "@/lib/finance.functions";
import { BusinessPermission } from "@/lib/business-permissions";

const ACTIVE_BIZ_KEY = "khataflow_active_business_id";
const ACTIVE_BIZ_EVENT = "khataflow:active-business";

function subscribeToBusinessSelection(callback: () => void) {
  window.addEventListener(ACTIVE_BIZ_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(ACTIVE_BIZ_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function getSelectedBusiness() {
  return window.localStorage.getItem(ACTIVE_BIZ_KEY);
}

export function useBusiness() {
  const queryClient = useQueryClient();
  const supabaseConfigured = Boolean(
    import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  );
  const selectedId = useSyncExternalStore(
    subscribeToBusinessSelection,
    getSelectedBusiness,
    () => null,
  );

  const businessesQuery = useQuery({
    queryKey: ["my_businesses"],
    queryFn: () => listMyBusinesses(),
    enabled: supabaseConfigured,
  });
  const businesses = businessesQuery.data ?? [];

  const activeBusinessId =
    selectedId && businesses.some((b) => b.id === selectedId)
      ? selectedId
      : (businesses[0]?.id ?? null);

  const contextQuery = useQuery({
    queryKey: ["business_context", activeBusinessId],
    queryFn: () => getBusinessContext({ data: { business_id: activeBusinessId! } }),
    enabled: Boolean(activeBusinessId && supabaseConfigured),
  });

  const switchBusiness = (id: string) => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(ACTIVE_BIZ_KEY, id);
      window.dispatchEvent(new Event(ACTIVE_BIZ_EVENT));
    }
    queryClient.invalidateQueries({ queryKey: ["business_context"] });
  };

  const permissions = supabaseConfigured ? (contextQuery.data?.permissions ?? []) : [];
  const can = (perm: BusinessPermission) => permissions.includes(perm);

  return {
    supportsBusinessModules: supabaseConfigured,
    businesses,
    activeBusinessId,
    business: contextQuery.data?.business ?? null,
    settings: contextQuery.data?.settings ?? null,
    roleKey: contextQuery.data?.roleKey ?? "none",
    roleName: contextQuery.data?.roleName ?? "No access",
    permissions,
    can,
    currency: contextQuery.data?.settings?.currency ?? "NPR",
    isLoading: businessesQuery.isLoading || (Boolean(activeBusinessId) && contextQuery.isLoading),
    error: businessesQuery.error ?? contextQuery.error,
    retry: () => {
      if (!supabaseConfigured) return;
      void businessesQuery.refetch();
      if (activeBusinessId) void contextQuery.refetch();
    },
    switchBusiness,
  };
}
