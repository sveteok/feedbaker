import { useQuery } from "@tanstack/react-query";

import { getSite } from "@/lib/fetchers/sites/sites.client";
import { queryKeys } from "@/lib/react-query/queryKeys";

export function useVerifiedSite(siteId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.sites.detail(siteId),
    queryFn: ({ signal }) => getSite(siteId, signal),
    enabled,
    staleTime: 60_000,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    networkMode: "always",
  });
}
