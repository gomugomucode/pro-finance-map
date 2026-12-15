import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getBusinessContext, listMyBusinesses } from "@/lib/finance.functions";
import { getNeonBusinessWorkspace } from "@/functions/neon";
import { BUSINESS_PERMISSIONS, BusinessPermission } from "@/lib/business-permissions";

const ACTIVE_BIZ_KEY = "khataflow_active_business_id";

export function useBusiness() {
  const queryClient = useQueryClient();
  const supabaseConfigured = Boolean(
    import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  );
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(ACTIVE_BIZ_KEY);
  });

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

  useEffect(() => {
    if (activeBusinessId && typeof window !== "undefined") {
      window.localStorage.setItem(ACTIVE_BIZ_KEY, activeBusinessId);
    }
  }, [activeBusinessId]);

  const contextQuery = useQuery({
    queryKey: ["business_context", activeBusinessId],
    queryFn: () => getBusinessContext({ data: { business_id: activeBusinessId! } }),
    enabled: Boolean(activeBusinessId && supabaseConfigured),
  });

  const switchBusiness = (id: string) => {
    setSelectedId(id);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(ACTIVE_BIZ_KEY, id);
    }
    queryClient.invalidateQueries({ queryKey: ["business_context"] });
  };

  const permissions = supabaseConfigured
    ? (contextQuery.data?.permissions ?? [])
    : [...BUSINESS_PERMISSIONS];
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
    businesses,
    activeBusinessId,
    business: supabaseConfigured
      ? (contextQuery.data?.business ?? null)
      : neonBusiness,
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
    switchBusiness,
  };
}
