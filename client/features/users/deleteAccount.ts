import type { QueryClient } from "@tanstack/react-query";

import { queryKeys } from "@/lib/react-query/queryKeys";
import { currentSessionScope, profileKey, type Session } from "@/lib/react-query/session";
import type { UserPayload } from "@/types/users";

type ChangeSession = <T>(request: () => Promise<T>, signedOut: boolean) => Promise<T | null>;

export async function deleteAccount(
  client: QueryClient,
  targetId: string,
  request: () => Promise<UserPayload | null>,
  changeSession: ChangeSession
) {
  const scope = currentSessionScope(client);
  const user = client.getQueryData<Session>(profileKey)?.user;
  if (!scope || !user) return null;

  const self = targetId === user.user_id;
  const deletedUser = await (self ? changeSession(request, true) : request());
  if (!deletedUser) return null;

  if (self) {
    const isSignedOut = client.getQueryData<Session>(profileKey)?.signedOut;
    return isSignedOut ? { deletedUser, self } : null;
  }

  if (scope !== currentSessionScope(client)) return null;

  // Deleting an account can cascade to its sites, feedback, and summaries.
  for (const queryKey of [queryKeys.users.lists.root(), queryKeys.sites.all, queryKeys.feedback.all]) {
    const criteria = {
      queryKey,
      predicate: (query: { queryKey: readonly unknown[] }) => {
        const owner = query.queryKey.at(-1);
        return owner === scope || owner === null || query.queryKey[0] === "sites" && query.queryKey[1] === "byId";
      },
    };
    void client.cancelQueries(criteria);
    void client.invalidateQueries(criteria);
  }
  return { deletedUser, self };
}
