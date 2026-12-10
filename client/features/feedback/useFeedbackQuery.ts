import { useSuspenseQuery } from "@tanstack/react-query";

import { queryKeys } from "@/lib/react-query/queryKeys";
import { getFeedback } from "@/lib/fetchers/feedback";
import { FeedbackSearchUiQueryProps } from "@/validations/feedback";

export function useFeedbackQuery(
  query: FeedbackSearchUiQueryProps,
  viewer: string | null
) {
  return useSuspenseQuery({
    queryKey: queryKeys.feedback.lists.filtered(query, viewer),
    queryFn: () => getFeedback(query, viewer !== null),
    staleTime: 60_000,
    networkMode: "always",
  });
}
