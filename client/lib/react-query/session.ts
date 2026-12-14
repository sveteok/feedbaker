import type { QueryClient } from "@tanstack/react-query";

import { queryKeys } from "./queryKeys";
import type { SessionUser } from "../fetchers/users/auth.client";

export const profileKey = queryKeys.users.all;

export type Session = {
  user: SessionUser | null;
  scope: string | null;
  signedOut?: boolean;
};

export function currentSessionScope(client: QueryClient) {
  const state = client.getQueryState<Session>(profileKey);
  const expiry = state?.data?.user?.exp;
  if (state?.status !== "success" || (expiry && Date.now() >= expiry * 1000)) {
    return null;
  }
  return state.data?.scope ?? null;
}

export function removeSessionQueries(client: QueryClient, scope: string) {
  client.removeQueries({
    predicate: ({ queryKey }) => queryKey.at(-1) === scope,
  });

  const mutations = client.getMutationCache();
  for (const mutation of mutations.getAll()) {
    if (mutation.state.context === scope) mutations.remove(mutation);
  }
}
