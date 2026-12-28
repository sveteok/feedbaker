import { useQuery } from "@tanstack/react-query";

import { siteAccessOptions } from "@/lib/react-query/siteAccess";

export function useVerifiedSite(siteId: string, enabled = true) {
  return useQuery({
    ...siteAccessOptions(siteId),
    enabled,
    staleTime: 60_000,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
  });
}
