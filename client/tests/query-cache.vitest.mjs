/* global describe, expect, it, vi */

import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { refreshFeedbackCaches } from "../features/feedback/cache";
import { prefetchFeedbackDetailQuery } from "../features/feedback/prefetchQuery";
import { queryKeys } from "../lib/react-query/queryKeys";
import { currentSessionScope, profileKey, removeSessionQueries } from "../lib/react-query/session";
import { getFeedbackDetail } from "../lib/fetchers/feedback/feedback.client";

vi.mock("../lib/fetchers/feedback/feedback.client", () => ({
  getFeedbackDetail: vi.fn(),
}));

const publicItem = { feedback_id: "example", site_id: "site", public: true };
const ownerScope = "session:owner";
const adminScope = "session:admin";

function makeClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

describe("feedback query caching", () => {
  it("prefetches details under the authorized feedback namespace and propagates failures", async () => {
    const client = makeClient();
    const privateItem = { ...publicItem, public: false };
    vi.mocked(getFeedbackDetail).mockResolvedValueOnce(privateItem);
    await prefetchFeedbackDetailQuery(client, publicItem.feedback_id, ownerScope);
    expect(getFeedbackDetail).toHaveBeenLastCalledWith(publicItem.feedback_id, true, expect.any(AbortSignal));
    expect(client.getQueryData(queryKeys.feedback.detail(publicItem.feedback_id, ownerScope))).toEqual(privateItem);
    expect(client.getQueryData(queryKeys.feedback.detail(publicItem.feedback_id))).toBeUndefined();
    expect(client.getQueryData(queryKeys.sites.detail(publicItem.feedback_id))).toBeUndefined();

    vi.mocked(getFeedbackDetail).mockRejectedValueOnce(new Error("network"));
    await expect(prefetchFeedbackDetailQuery(client, publicItem.feedback_id)).rejects.toThrow("network");
    expect(getFeedbackDetail).toHaveBeenLastCalledWith(publicItem.feedback_id, false, expect.any(AbortSignal));
  });

  it("removes a newly private or deleted item immediately even when a refetch fails", async () => {
    const client = makeClient();
    const publicPage = queryKeys.feedback.lists.filtered({ page: 1 });
    const publicSearch = queryKeys.feedback.lists.filtered({ search: "filtered" });
    const ownerPage = queryKeys.feedback.lists.filtered({ page: 1 }, ownerScope);
    const publicDetail = queryKeys.feedback.detail(publicItem.feedback_id);
    const pending = client.fetchQuery({
      queryKey: publicSearch,
      queryFn: () => new Promise(() => {}),
    });
    void pending.catch(() => {});

    for (const key of [publicPage, publicSearch, ownerPage]) {
      client.setQueryData(key, { feedback: [publicItem], totalCount: 1 });
    }
    client.setQueryData(publicDetail, publicItem);
    const observer = new QueryObserver(client, {
      queryKey: publicPage,
      queryFn: async () => { throw new Error("offline"); },
      staleTime: Infinity,
    });
    const unsubscribe = observer.subscribe(() => {});
    await refreshFeedbackCaches(client, ownerScope, { feedbackId: publicItem.feedback_id });
    unsubscribe();

    for (const key of [publicPage, publicSearch, ownerPage]) {
      expect(client.getQueryData(key)).toEqual({ feedback: [], totalCount: 0 });
      expect(client.getQueryState(key).isInvalidated).toBe(true);
    }
    expect(client.getQueryData(publicDetail)).toBeNull();
    expect(client.getQueryState(publicPage).status).toBe("error");
    expect(client.getQueryData(queryKeys.feedback.lists.root())).toBeUndefined();
  });

  it("uses authorized refetches to publish feedback to each affected active scope", async () => {
    const client = makeClient();
    const publicPage = queryKeys.feedback.lists.filtered({ page: 1 });
    const ownerPage = queryKeys.feedback.lists.filtered({ page: 1 }, ownerScope);
    const privateItem = { ...publicItem, public: false };
    client.setQueryData(publicPage, { feedback: [], totalCount: 0 });
    client.setQueryData(ownerPage, { feedback: [privateItem], totalCount: 1 });

    const publicFetch = vi.fn(async () => ({ feedback: [publicItem], totalCount: 1 }));
    const ownerFetch = vi.fn(async () => ({ feedback: [publicItem], totalCount: 1 }));
    const publicObserver = new QueryObserver(client, {
      queryKey: publicPage, queryFn: publicFetch, staleTime: Infinity,
    });
    const ownerObserver = new QueryObserver(client, {
      queryKey: ownerPage, queryFn: ownerFetch, staleTime: Infinity,
    });
    const unsubscribePublic = publicObserver.subscribe(() => {});
    const unsubscribeOwner = ownerObserver.subscribe(() => {});
    await refreshFeedbackCaches(client, ownerScope, { feedbackId: publicItem.feedback_id });
    unsubscribePublic();
    unsubscribeOwner();

    expect(publicFetch).toHaveBeenCalledOnce();
    expect(ownerFetch).toHaveBeenCalledOnce();
    expect(client.getQueryData(publicPage)).toEqual({ feedback: [publicItem], totalCount: 1 });
    expect(client.getQueryData(ownerPage)).toEqual({ feedback: [publicItem], totalCount: 1 });
  });

  it("isolates owner and admin scopes and drops old requests without losing public data", async () => {
    const client = makeClient();
    const publicPage = queryKeys.feedback.lists.filtered({});
    const ownerPage = queryKeys.feedback.lists.filtered({}, ownerScope);
    const adminPage = queryKeys.feedback.lists.filtered({}, adminScope);
    client.setQueryData(publicPage, { feedback: [publicItem], totalCount: 1 });
    client.setQueryData(adminPage, { feedback: [], totalCount: 0 });
    client.setQueryData(profileKey, { scope: ownerScope, user: { exp: 1 } });
    expect(currentSessionScope(client)).toBeNull();

    let finishMutation;
    const mutations = client.getMutationCache();
    const oldMutation = mutations.build(client, {
      onMutate: () => ownerScope,
      mutationFn: () => new Promise((resolve) => { finishMutation = resolve; }),
    });
    const mutationResult = oldMutation.execute();
    await vi.waitFor(() => expect(finishMutation).toBeTypeOf("function"));

    let finish;
    const pending = client.fetchQuery({
      queryKey: ownerPage,
      queryFn: () => new Promise((resolve) => { finish = resolve; }),
    });
    void pending.catch(() => {});
    removeSessionQueries(client, ownerScope);
    client.setQueryData(profileKey, { scope: adminScope, user: { exp: Date.now() / 1000 + 60 } });
    finish({ feedback: [{ ...publicItem, public: false }], totalCount: 1 });

    finishMutation({ ...publicItem, public: false });
    await mutationResult;
    expect(mutations.getAll()).toEqual([]);
    await expect(pending).rejects.toThrow();
    expect(currentSessionScope(client)).toBe(adminScope);
    expect(client.getQueryData(ownerPage)).toBeUndefined();
    expect(client.getQueryData(adminPage)).toEqual({ feedback: [], totalCount: 0 });
    expect(client.getQueryData(publicPage)).toEqual({ feedback: [publicItem], totalCount: 1 });
  });
});
