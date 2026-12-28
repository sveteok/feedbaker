/* global describe, expect, it, vi */

import { QueryObserver } from "@tanstack/react-query";

import { getSite } from "../lib/fetchers/sites/sites.client";
import { refreshSiteAccess } from "../lib/react-query/siteAccess";
import { deleteAccount } from "../features/users/deleteAccount";
import { createQueryClient } from "../lib/react-query/createQueryClient";
import { queryKeys } from "../lib/react-query/queryKeys";
import { profileKey, removeSessionQueries } from "../lib/react-query/session";
import { ApiRequestError } from "../lib/utils/errors";
import { profileSchema } from "../validations/users";

vi.mock("../lib/fetchers/sites/sites.client", () => ({ getSite: vi.fn() }));

const oldScope = "session:old";
const admin = {
  user_id: "11b9a740-bec2-4cbe-958a-3bd0ebda6263",
  name: "Administrator",
  email: "admin@example.com",
  is_admin: true,
  exp: 4_102_444_800,
};
const session = { user: admin, scope: oldScope };

function deferred() {
  let resolve;
  const promise = new Promise((finish) => { resolve = finish; });
  return { promise, resolve };
}

describe("permission reconciliation", () => {
  it("supersedes a held pre-denial profile and isolates a late privileged response", async () => {
    const client = createQueryClient();
    const olderProfile = deferred();
    const olderList = deferred();
    const currentProfile = deferred();
    const loader = vi.fn().mockReturnValueOnce(olderProfile.promise).mockReturnValueOnce(currentProfile.promise);
    client.setQueryData(profileKey, session);
    const observer = new QueryObserver(client, {
      queryKey: profileKey, queryFn: loader, staleTime: Infinity,
    });
    const unsubscribe = observer.subscribe(() => {});
    const oldRequest = observer.refetch();
    const users = queryKeys.users.lists.filtered({ page: 1 }, oldScope);
    const pendingUsers = client.fetchQuery({ queryKey: users, queryFn: () => olderList.promise });
    void pendingUsers.catch(() => {});

    const deniedQuery = queryKeys.users.lists.filtered({ page: 2 }, oldScope);
    await expect(client.fetchQuery({
      queryKey: deniedQuery,
      queryFn: async () => { throw new ApiRequestError(new Error("Forbidden"), 403); },
    })).rejects.toThrow("Forbidden");
    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2));
    expect(loader.mock.calls[0][0].signal.aborted).toBe(true);

    const demoted = { user: { ...admin, is_admin: false }, scope: "session:demoted" };
    currentProfile.resolve(demoted);
    await vi.waitFor(() => expect(client.getQueryData(profileKey)).toEqual(demoted));
    // AuthProvider retires the previous session when the profile changes scope.
    removeSessionQueries(client, oldScope);
    olderProfile.resolve(session);
    olderList.resolve({ users: [admin] });
    await oldRequest;
    await expect(pendingUsers).rejects.toThrow();
    expect(client.getQueryData(profileKey)).toEqual(demoted);
    expect(client.getQueryData(users)).toBeUndefined();
    unsubscribe();
    client.clear();
  });

  it("coalesces denials in the same turn and suppresses repeated query-level 403s", async () => {
    const client = createQueryClient();
    client.setQueryData(profileKey, session);
    const loader = vi.fn(async () => session);
    const observer = new QueryObserver(client, { queryKey: profileKey, queryFn: loader, staleTime: Infinity });
    const unsubscribe = observer.subscribe(() => {});
    const error = new ApiRequestError(new Error("Forbidden"), 403);
    const queryCache = client.getQueryCache();
    const first = queryCache.build(client, { queryKey: queryKeys.users.lists.filtered({}, oldScope) });
    const second = queryCache.build(client, { queryKey: queryKeys.users.lists.filtered({ page: 2 }, oldScope) });
    queryCache.config.onError(error, first);
    queryCache.config.onError(error, second);
    await vi.waitFor(() => expect(loader).toHaveBeenCalledOnce());
    queryCache.config.onError(error, first);
    await Promise.resolve();
    expect(loader).toHaveBeenCalledOnce();
    unsubscribe();
    client.clear();
  });

  it("retires the former owner's feedback and refreshes the active directory containing the transferred site", async () => {
    const client = createQueryClient();
    client.setQueryData(profileKey, { ...session, user: { ...admin, is_admin: false } });
    const site = "transferred-site";
    const directory = queryKeys.sites.lists.filtered({});
    const unrelated = queryKeys.sites.lists.filtered({ page: 2 });
    const privateFeedback = queryKeys.feedback.lists.filtered({ site_id: site }, oldScope);
    const publicFeedback = queryKeys.feedback.lists.filtered({ site_id: site });
    client.setQueryData(directory, { sites: [{ site_id: site, owner_id: admin.user_id }] });
    client.setQueryData(unrelated, { sites: [{ site_id: "different-site", owner_id: admin.user_id }] });
    client.setQueryData(publicFeedback, { feedback: [] });
    const updatedDirectory = deferred();
    const reloadDirectory = vi.fn(() => updatedDirectory.promise);
    const reloadUnrelated = vi.fn(async () => ({ sites: [] }));
    const directoryObserver = new QueryObserver(client, {
      queryKey: directory, queryFn: reloadDirectory, staleTime: Infinity,
    });
    const unrelatedObserver = new QueryObserver(client, {
      queryKey: unrelated, queryFn: reloadUnrelated, staleTime: Infinity,
    });
    const unsubscribe = directoryObserver.subscribe(() => {});
    const stopUnrelated = unrelatedObserver.subscribe(() => {});

    await client.fetchQuery({
      queryKey: privateFeedback, meta: { siteId: site }, queryFn: async () => ({ feedback: [] }),
    });
    await client.fetchQuery({
      queryKey: queryKeys.sites.detail(site),
      queryFn: async () => ({ site_id: site, owner_id: "new-owner" }),
    });
    expect(client.getQueryData(privateFeedback)).toBeUndefined();
    expect(client.getQueryData(publicFeedback)).toEqual({ feedback: [] });
    expect(reloadDirectory).toHaveBeenCalledOnce();
    expect(directoryObserver.getCurrentResult().isFetching).toBe(true);
    expect(reloadUnrelated).not.toHaveBeenCalled();
    const updatedSite = { site_id: site, owner_id: "new-owner" };
    updatedDirectory.resolve({ sites: [updatedSite] });
    await vi.waitFor(() => {
      expect(directoryObserver.getCurrentResult().data).toEqual({ sites: [updatedSite] });
      expect(directoryObserver.getCurrentResult().isFetching).toBe(false);
    });
    unsubscribe();
    stopUnrelated();
    client.clear();
  });

  it.each(["inactive", "absent"])("verifies ownership with an %s site-detail query", async (state) => {
    const client = createQueryClient();
    const site = "transferred-site";
    const detail = queryKeys.sites.detail(site);
    if (state === "inactive") client.setQueryData(detail, { site_id: site, owner_id: "previous-owner" });
    vi.mocked(getSite).mockClear();
    const updatedSite = { site_id: site, owner_id: "new-owner" };
    vi.mocked(getSite).mockResolvedValueOnce(updatedSite);

    await refreshSiteAccess(client, site);

    expect(getSite).toHaveBeenCalledExactlyOnceWith(site, expect.any(AbortSignal));
    expect(client.getQueryData(detail)).toEqual(updatedSite);
    client.clear();
  });

  it("requires a role and valid expiration in a successful profile response", () => {
    expect(profileSchema.safeParse(admin).success).toBe(true);
    for (const invalid of [{ exp: undefined }, { exp: 0 }, { exp: "123" }, { is_admin: undefined }]) {
      expect(profileSchema.safeParse({ ...admin, ...invalid }).success).toBe(false);
    }
  });
});

describe("account deletion", () => {
  it("keeps the admin signed in and invalidates caches affected by a cascading deletion", async () => {
    const client = createQueryClient();
    client.setQueryData(profileKey, session);
    const site = queryKeys.sites.detail("site");
    const users = queryKeys.users.lists.filtered({}, oldScope);
    const feedback = queryKeys.feedback.lists.filtered({}, oldScope);
    for (const key of [site, users, feedback]) client.setQueryData(key, {});
    const other = { ...admin, user_id: "other" };
    const changeSession = vi.fn();
    const result = await deleteAccount(client, other.user_id, async () => other, changeSession);
    expect(result).toEqual({ deletedUser: other, self: false });
    expect(changeSession).not.toHaveBeenCalled();
    for (const key of [site, users, feedback]) expect(client.getQueryState(key).isInvalidated).toBe(true);
    expect(client.getQueryData(profileKey)).toEqual(session);
    client.clear();
  });

  it("uses the sign-out lifecycle for self-deletion and ignores a late deletion from another session", async () => {
    const client = createQueryClient();
    client.setQueryData(profileKey, session);
    const changeSession = vi.fn(async (request) => {
      const result = await request();
      client.setQueryData(profileKey, { user: null, scope: null, signedOut: true });
      removeSessionQueries(client, oldScope);
      return result;
    });
    expect(await deleteAccount(client, admin.user_id, async () => admin, changeSession))
      .toEqual({ deletedUser: admin, self: true });
    expect(changeSession).toHaveBeenCalledWith(expect.any(Function), true);

    client.setQueryData(profileKey, session);
    const pending = deferred();
    const started = deleteAccount(client, "other", () => pending.promise, changeSession);
    const newSession = { user: { ...admin, user_id: "new" }, scope: "session:new" };
    client.setQueryData(profileKey, newSession);
    pending.resolve({ ...admin, user_id: "other" });
    expect(await started).toBeNull();
    expect(client.getQueryData(profileKey)).toEqual(newSession);
    client.clear();
  });
});
