import { useSuspenseQuery } from "@tanstack/react-query";

import { getSites } from "@/lib/fetchers/sites";
import { queryKeys } from "@/lib/react-query/queryKeys";
import { SearchUiQueryProps } from "@/validations/sites";

export function useSitesQuery(query: SearchUiQueryProps, admin: boolean) {
  return useSuspenseQuery({
    queryKey: queryKeys.sites.lists.filtered(query, admin),
    queryFn: () => getSites(query, admin),
    staleTime: 60_000,
    networkMode: "always",
  });
}
