"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/react-query/queryKeys";
import { getSiteUsers } from "@lib/fetchers/users";
import { PaginatedUsers } from "@/types/users";
import { SearchUiQueryProps } from "@/validations/feedback";
import { useCallback, useMemo } from "react";

export function useSiteUsersQuery(query: SearchUiQueryProps) {
  const queryKey = useMemo(
    () => queryKeys.users.lists.filtered(query),
    [query]
  );

  const queryFn = useCallback(() => getSiteUsers(query), [query]);

  return useSuspenseQuery<PaginatedUsers>({
    queryKey,
    queryFn,
    staleTime: 60_000,
    networkMode: "always",
  });
}
