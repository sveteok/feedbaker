import type { QueryClient } from "@tanstack/react-query";

import { queryKeys } from "@/lib/react-query/queryKeys";
import { getFeedbackDetail } from "@/lib/fetchers/feedback/feedback.client";

export function prefetchFeedbackDetailQuery(
  client: QueryClient,
  feedbackId: string,
  scope: string | null = null
) {
  return client.fetchQuery({
    queryKey: queryKeys.feedback.detail(feedbackId, scope),
    queryFn: ({ signal }) => getFeedbackDetail(feedbackId, scope !== null, signal),
    retry: false,
  });
}
