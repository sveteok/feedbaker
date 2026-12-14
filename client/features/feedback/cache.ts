import type { QueryClient, QueryFilters } from "@tanstack/react-query";

import { queryKeys } from "@/lib/react-query/queryKeys";
import type { Feedback, PaginatedFeedback } from "@/types/feedback";
import type { Site } from "@/types/sites";

// Mutation results are never used as list data. Cancel pre-mutation reads before
// removing stale rows so a slow request cannot restore a newly private entry.
export function refreshFeedbackCaches(
  client: QueryClient,
  scope: string | null,
  change?: { feedbackId: string; siteId?: string }
) {
  const visibleInScope: QueryFilters["predicate"] = ({ queryKey }) =>
    queryKey.at(-1) === null || queryKey.at(-1) === scope;
  const lists = { queryKey: queryKeys.feedback.lists.root(), predicate: visibleInScope };

  if (change) {
    const { feedbackId, siteId } = change;
    const details = { queryKey: queryKeys.feedback.detailRoot(feedbackId), predicate: visibleInScope };
    void client.cancelQueries(lists);
    void client.cancelQueries(details);

    client.setQueriesData<PaginatedFeedback>(lists, (old) => {
      if (!old?.feedback.some((item) => item.feedback_id === feedbackId)) return old;
      return {
        feedback: old.feedback.filter((item) => item.feedback_id !== feedbackId),
        totalCount: Math.max(0, old.totalCount - 1),
      };
    });
    client.setQueriesData<Feedback | null>(details, null);
    void client.invalidateQueries(details);

    if (siteId) {
      const key = queryKeys.sites.detail(siteId);
      void client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData<Site | null>(key, (site) => site && {
        ...site,
        summary: null,
        summary_started_on: undefined,
        summary_updated_on: undefined,
        summary_error: null,
      });
      void client.invalidateQueries({ queryKey: key, exact: true });
    }
  }

  return client.invalidateQueries(lists);
}
