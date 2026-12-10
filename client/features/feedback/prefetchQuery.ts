import { QueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/react-query/queryKeys";
import {
  getFeedbackDetailServer,
  getFeedbackServer,
} from "@/lib/fetchers/feedback";
import { FeedbackSearchUiQueryProps } from "@/validations/feedback";

export async function prefetchFeedbackQuery(
  client: QueryClient,
  query: FeedbackSearchUiQueryProps
) {
  await client.fetchQuery({
    queryKey: queryKeys.feedback.lists.filtered(query),
    queryFn: () => getFeedbackServer(query),
  });
}

export async function prefetchFeedbackDetailQuery(
  client: QueryClient,
  feedback_id: string
) {
  try {
    await client.prefetchQuery({
      queryKey: queryKeys.sites.detail(feedback_id),
      queryFn: () => getFeedbackDetailServer(feedback_id),
    });
  } catch (error) {
    console.error("Prefetch feedback datail failed:", error);
  }
}
