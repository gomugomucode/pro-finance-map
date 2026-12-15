import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getBusinessContext, listMyBusinesses } from "@/lib/finance.functions";
import { BusinessPermission } from "@/lib/business-permissions";

const ACTIVE_BIZ_KEY = "khataflow_active_business_id";

export function useBusiness() {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(ACTIVE_BIZ_KEY);
  });

  const businessesQuery = useQuery({
    queryKey: ["my_businesses"],
    queryFn: () => listMyBusinesses(),
  });

  const businesses = businessesQuery.data ?? [];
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
    enabled: Boolean(activeBusinessId),
  });

  const switchBusiness = (id: string) => {
    setSelectedId(id);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(ACTIVE_BIZ_KEY, id);
    }
    queryClient.invalidateQueries({ queryKey: ["business_context"] });
  };

  const permissions = contextQuery.data?.permissions ?? [];
  const can = (perm: BusinessPermission) => permissions.includes(perm);

  return {
    businesses,
    activeBusinessId,
    business: contextQuery.data?.business ?? null,
    settings: contextQuery.data?.settings ?? null,
    roleKey: contextQuery.data?.roleKey ?? "owner",
    roleName: contextQuery.data?.roleName ?? "Owner",
    permissions,
    can,
    currency: contextQuery.data?.settings?.currency ?? "NPR",
    isLoading: businessesQuery.isLoading || (Boolean(activeBusinessId) && contextQuery.isLoading),
    switchBusiness,
  };
}
