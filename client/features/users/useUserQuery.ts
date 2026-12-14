"use client";

import { useQuery } from "@tanstack/react-query";

import { queryKeys } from "@/lib/react-query/queryKeys";
import { getSiteUsers } from "@/lib/fetchers/users/auth.client";
import { SearchUserUiQueryProps } from "@/validations/users";

export function useSiteUsersQuery(query: SearchUserUiQueryProps, scope: string | null) {
  return useQuery({
    queryKey: queryKeys.users.lists.filtered(query, scope ?? ""),
    queryFn: ({ signal }) => getSiteUsers(query, signal),
    enabled: scope !== null,
    staleTime: 60_000,
    networkMode: "always",
    throwOnError: true,
  });
}
