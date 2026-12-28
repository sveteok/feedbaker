import type { QueryClient } from "@tanstack/react-query";

import { queryKeys } from "./queryKeys";

export function retireSiteFeedback(client: QueryClient, siteId: string, scope: string) {
  client.removeQueries({
    queryKey: queryKeys.feedback.all,
    predicate: (query) => query.queryKey.at(-1) === scope &&
      (query.meta?.siteId === siteId || query.queryKey[1] === "byId" && !query.meta?.siteId),
  });
}

export function refreshSiteAccess(client: QueryClient, siteId: string) {
  const criteria = { queryKey: queryKeys.sites.detail(siteId), exact: true };
  void client.cancelQueries(criteria);
  void client.invalidateQueries(criteria);
}
