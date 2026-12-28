import { useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getBusinessContext, listMyBusinesses } from "@/lib/finance.functions";
import { getNeonBusinessWorkspace } from "@/functions/neon";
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

  const neonWorkspaceQuery = useQuery({
    queryKey: ["neon_business_workspace"],
    queryFn: () => getNeonBusinessWorkspace(),
    enabled: !supabaseConfigured,
  });

  const businessesQuery = useQuery({
    queryKey: ["my_businesses"],
    queryFn: () => listMyBusinesses(),
    enabled: supabaseConfigured,
  });

  const businesses = supabaseConfigured
    ? (businessesQuery.data ?? [])
    : neonWorkspaceQuery.data?.business
      ? [
          {
            id: neonWorkspaceQuery.data.business.id,
            name: neonWorkspaceQuery.data.business.name,
            currency: neonWorkspaceQuery.data.business.currency,
          },
        ]
      : [];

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

  const neonBusiness = neonWorkspaceQuery.data?.business
    ? {
        ...neonWorkspaceQuery.data.business,
        logo_url: null as string | null,
        address: null as string | null,
        phone: null as string | null,
        tax_id: null as string | null,
      }
    : null;

  return {
    supportsBusinessModules: supabaseConfigured,
    businesses,
    activeBusinessId,
    business: supabaseConfigured ? (contextQuery.data?.business ?? null) : neonBusiness,
    settings: contextQuery.data?.settings ?? null,
    roleKey: contextQuery.data?.roleKey ?? "owner",
    roleName: contextQuery.data?.roleName ?? "Owner",
    permissions,
    can,
    currency: supabaseConfigured
      ? (contextQuery.data?.settings?.currency ?? "NPR")
      : (neonWorkspaceQuery.data?.business.currency ?? "NPR"),
    isLoading: supabaseConfigured
      ? businessesQuery.isLoading || (Boolean(activeBusinessId) && contextQuery.isLoading)
      : neonWorkspaceQuery.isLoading,
    error: supabaseConfigured
      ? (businessesQuery.error ?? contextQuery.error)
      : neonWorkspaceQuery.error,
    retry: () => {
      if (supabaseConfigured) {
        void businessesQuery.refetch();
        if (activeBusinessId) void contextQuery.refetch();
      } else void neonWorkspaceQuery.refetch();
    },
    switchBusiness,
  };
}
