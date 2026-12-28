import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";

import { ApiRequestError } from "@/lib/utils/errors";
import type { PaginatedSites, Site } from "@/types/sites";
import { queryKeys } from "./queryKeys";
import { currentSessionScope, profileKey, type Session } from "./session";
import { refreshSiteAccess, retireSiteFeedback } from "./siteAccess";

export function createQueryClient() {
  // A persistent resource-specific denial must not refetch the profile on every mount.
  const reconciledQueries = new WeakSet();
  let pendingScope: string | null = null;

  const reconcile = (error: unknown, scope: unknown) => {
    if (
      !(error instanceof ApiRequestError) ||
      (error.status !== 401 && error.status !== 403) ||
      typeof scope !== "string" || scope !== currentSessionScope(client)
    ) return false;

    if (pendingScope !== scope) {
      pendingScope = scope;
      queueMicrotask(() => {
        if (pendingScope !== scope) return;
        pendingScope = null;
        if (scope !== currentSessionScope(client)) return;

        const profile = { queryKey: profileKey, exact: true };
        // Cancel even an initial fetch with no data, then start a post-denial check.
        void client.cancelQueries(profile);
        void client.invalidateQueries(profile);
      });
    }
    return true;
  };

  const reconcileSite = (siteId: unknown, site: Site | null) => {
    if (typeof siteId !== "string") return;
    const scope = currentSessionScope(client);
    const user = client.getQueryData<Session>(profileKey)?.user;
    if (scope && user && (!site || !user.is_admin && user.user_id !== site.owner_id)) {
      retireSiteFeedback(client, siteId, scope);
    }
    // A cached directory can still hold the previous owner's management link.
    void client.invalidateQueries({
      queryKey: queryKeys.sites.lists.root(),
      predicate: (query) => {
        const list = query.state.data as PaginatedSites | undefined;
        return list?.sites.some((entry) => entry.site_id === siteId && entry.owner_id !== site?.owner_id) ?? false;
      },
      refetchType: "active",
    });
  };

  const client = new QueryClient({
    defaultOptions: {
      queries: { refetchOnWindowFocus: false, retry: false },
      mutations: { retry: false },
    },
    queryCache: new QueryCache({
      onSuccess: (data, query) => {
        reconciledQueries.delete(query);
        if (query.queryKey[0] === "sites" && query.queryKey[1] === "byId") {
          reconcileSite(query.queryKey[2], data as Site | null);
        }
      },
      onError: (error, query) => {
        if (query.queryKey[0] === "sites" && query.queryKey[1] === "byId") {
          reconcileSite(query.queryKey[2], null);
        }

        if (!reconciledQueries.has(query) && reconcile(error, query.queryKey.at(-1))) {
          reconciledQueries.add(query);
          const siteId = query.meta?.siteId;
          if (typeof siteId === "string" && error instanceof ApiRequestError && error.status === 403) {
            refreshSiteAccess(client, siteId);
          }
        }
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, scope) => { reconcile(error, scope); },
    }),
  });
  return client;
}
