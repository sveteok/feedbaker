import { useQuery } from "@tanstack/react-query";

import { ApiRequestError } from "@/lib/utils/errors";
import { queryKeys } from "@/lib/react-query/queryKeys";
import { getFeedback } from "@/lib/fetchers/feedback/feedback.client";
import { FeedbackSearchUiQueryProps } from "@/validations/feedback";

export function useFeedbackQuery(
  query: FeedbackSearchUiQueryProps,
  scope: string | null
) {
  return useQuery({
    queryKey: queryKeys.feedback.lists.filtered(query, scope),
    meta: { siteId: query.site_id },
    queryFn: async ({ signal }) => {
      const feedback = await getFeedback(query, scope !== null, signal);
      if (scope && feedback.canManage !== true) {
        throw new ApiRequestError(new Error("Site permissions could not be verified"), 403);
      }
      return feedback;
    },
    staleTime: 60_000,
    networkMode: "always",
    throwOnError: true,
  });
}
