"use client";

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

import { ApiRequestError } from "@/lib/utils/errors";
import { queryKeys } from "./queryKeys";
import { currentSessionScope, profileKey } from "./session";

function createQueryClient() {
  // A persistent resource-specific denial must not refetch the profile on every mount.
  const reconciledQueries = new WeakSet();
  const reconcile = (error: unknown, scope: unknown) => {
    if (
      !(error instanceof ApiRequestError) ||
      (error.status !== 401 && error.status !== 403) ||
      !scope || scope !== currentSessionScope(client)
    ) return false;

    void client.invalidateQueries({ queryKey: profileKey, exact: true }, { cancelRefetch: false });
    return true;
  };

  const client = new QueryClient({
    defaultOptions: { queries: { refetchOnWindowFocus: false, retry: false } },
    queryCache: new QueryCache({
      onSuccess: (_, query) => { reconciledQueries.delete(query); },
      onError: (error, query) => {
        if (!reconciledQueries.has(query) && reconcile(error, query.queryKey.at(-1))) {
          reconciledQueries.add(query);
        }
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, scope) => {
        if (reconcile(error, scope) && error instanceof ApiRequestError && error.status === 403) {
          // A resource-specific denial can also mean the site has a new owner.
          void client.invalidateQueries({ queryKey: queryKeys.sites.detailRoot() });
        }
      },
    }),
  });
  return client;
}

export function ReactQueryProvider({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
