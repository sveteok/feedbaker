import { queryOptions, type QueryClient } from "@tanstack/react-query";

import { getSite } from "@/lib/fetchers/sites/sites.client";
import { queryKeys } from "./queryKeys";

export function retireSiteFeedback(client: QueryClient, siteId: string, scope: string) {
  client.removeQueries({
    queryKey: queryKeys.feedback.all,
    predicate: (query) => query.queryKey.at(-1) === scope &&
      (query.meta?.siteId === siteId || query.queryKey[1] === "byId" && !query.meta?.siteId),
  });
}

export function siteAccessOptions(siteId: string) {
  return queryOptions({
    queryKey: queryKeys.sites.detail(siteId),
    queryFn: ({ signal }) => getSite(siteId, signal),
    networkMode: "always",
  });
}

export async function refreshSiteAccess(client: QueryClient, siteId: string) {
  const options = siteAccessOptions(siteId);
  await client.cancelQueries({ queryKey: options.queryKey, exact: true });
  // fetchQuery also refreshes sites whose detail view has no active observer.
  await client.fetchQuery({ ...options, staleTime: 0 }).catch(() => {
    // The failed query remains available to the site's retry UI.
  });
}
