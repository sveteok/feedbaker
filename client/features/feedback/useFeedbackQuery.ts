import { useQuery } from "@tanstack/react-query";

import { queryKeys } from "@/lib/react-query/queryKeys";
import { getFeedback } from "@/lib/fetchers/feedback/feedback.client";
import { FeedbackSearchUiQueryProps } from "@/validations/feedback";

export function useFeedbackQuery(
  query: FeedbackSearchUiQueryProps,
  scope: string | null
) {
  return useQuery({
    queryKey: queryKeys.feedback.lists.filtered(query, scope),
    queryFn: ({ signal }) => getFeedback(query, scope !== null, signal),
    staleTime: 60_000,
    networkMode: "always",
    throwOnError: true,
  });
}
