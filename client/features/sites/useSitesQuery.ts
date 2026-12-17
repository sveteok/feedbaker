import { useQuery } from "@tanstack/react-query";

import { getSites } from "@/lib/fetchers/sites/sites.client";
import { queryKeys } from "@/lib/react-query/queryKeys";
import { SearchUiQueryProps } from "@/validations/sites";

export function useSitesQuery(query: SearchUiQueryProps, scope: string | null) {
  return useQuery({
    queryKey: queryKeys.sites.lists.filtered(query, scope),
    queryFn: ({ signal }) => getSites(query, scope !== null, signal),
    staleTime: 60_000,
    networkMode: "always",
    throwOnError: true,
  });
}
