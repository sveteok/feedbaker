"use client";

import { useVerifiedSite } from "@/features/sites/useVerifiedSite";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { Loading, RequestError } from "@/components/Loading";
import { QueryBoundary } from "@/components/QueryBoundary";
import Search from "@/components/Search";
import FeedbackList from "@/components/feedback/FeedbackList";
import PageNavigator, {
  Ago,
  cn,
  SectionContent,
  TableHolder,
  Title,
  TitleButton,
  TitleLinkButton,
} from "../Ui";
import { DEFAULT_QUERY, FEEDBACK_PAGE_SIZE } from "@/config/constants";
import { useFeedbackQuery } from "@/features/feedback/useFeedbackQuery";
import { useAuth } from "@/lib/providers/AuthContext";
import { SvgRobot } from "../Svg";
import { Site } from "@/types/sites";
import type { UserPayload } from "@/types/users";
import { useSiteMutation } from "@/features/sites/mutations";

type FeedbackPageProps = {
  site: Site;
  initialPage: number;
  initialSearch: string;
};

export default function FeedbackMainPage(props: FeedbackPageProps) {
  const { user, scope } = useAuth();
  const verification = useVerifiedSite(props.site.site_id);

  if (verification.isError) {
    return <RequestError retry={() => void verification.refetch()} />;
  }
  if (verification.data === null) {
    return <p role="status">Site Not Found</p>;
  }

  const verified = verification.isSuccess && !verification.isFetching;
  const site = verified ? verification.data : props.site;
  const moderator = verified && user && (user.is_admin || user.user_id === site.owner_id) ? user : null;
  const feedbackScope = moderator ? scope : null;
  return (
    <QueryBoundary key={feedbackScope}>
      <FeedbackContent {...props} site={site} verified={verified} moderator={moderator} scope={feedbackScope} />
    </QueryBoundary>
  );
}

function FeedbackContent({ site, initialPage, initialSearch, verified, moderator, scope }: FeedbackPageProps & {
  verified: boolean;
  moderator: UserPayload | null;
  scope: string | null;
}) {
  const summarizeFeedbackMutation = useSiteMutation("onSummarizeFeedback");
  const router = useRouter();
  const searchParams = useSearchParams();

  const search = searchParams.get("search") ?? initialSearch;
  const page = Number(searchParams.get("page") ?? initialPage);

  const query = useMemo(
    () => ({
      ...DEFAULT_QUERY,
      page,
      search,
      site_id: site.site_id,
    }),
    [page, search, site.site_id]
  );

  const handleNext = () => updateParams({ page: page + 1 });
  const handlePrev = () => updateParams({ page: Math.max(1, page - 1) });

  const updateParams = (updates: Record<string, string | number | null>) => {
    const params = new URLSearchParams(searchParams.toString());

    for (const [key, value] of Object.entries(updates)) {
      const current = params.get(key);
      const newVal = value === null ? null : String(value);

      if (newVal === null || newVal === "") {
        if (current !== null) {
          params.delete(key);
        }
      } else if (current !== newVal) {
        params.set(key, newVal);
      }
    }

    router.push(`?${params.toString()}`, { scroll: false });
  };

  const handleSearch = (value: string) => {
    updateParams({ page: 0, search: value });
  };

  const summarizeTimeoutMs = 5 * 60 * 1000;
  const [currentTime, setCurrentTime] = useState(0);

  useEffect(() => {
    const updateCurrentTime = () => {
      setCurrentTime(Date.now());
    };

    updateCurrentTime();
    const intervalId = window.setInterval(updateCurrentTime, 30_000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, []);

  const summStart = site?.summary_started_on?.getTime() || 0;
  const summEnd = site?.summary_updated_on?.getTime() || 0;
  const now = currentTime || Math.max(summStart, summEnd);
  const summarizing =
    Boolean(summStart) &&
    summEnd < summStart &&
    now - summStart <= summarizeTimeoutMs;
  const hasSummaryState = verified && (summarizing || Boolean(site.summary) || Boolean(site.summary_error));

  const summarizable =
    moderator &&
    !summarizing &&
    now - Math.max(summEnd, summStart) > summarizeTimeoutMs;

  const { data: feedback, isFetching: checkingFeedback } = useFeedbackQuery(query, scope);
  return (
    <>
      <Title>
        <div className="flex-1">Feedback</div>
        {summarizable && (
          <TitleButton
            onClick={() => summarizeFeedbackMutation.mutate(site.site_id)}
            disabled={summarizeFeedbackMutation.isPending}
          >
            <SvgRobot />
            summarize
          </TitleButton>
        )}
        <TitleLinkButton href={`/sites/${site.site_id}/feedback/new`}>
          add new
        </TitleLinkButton>
      </Title>

      {hasSummaryState && (
        <SectionContent>
          <TableHolder>
            <div className="text-sky-800 italic bg-gray-50 flex ">
              <div className="bg-amber-100 p-6 text-3xl border-r border-gray-200 text-amber-600">
                <SvgRobot />
              </div>

              <div className="p-4 block overflow-auto whitespace-pre-line flex-1">
                <h1 className="text-xs font-bold pb-2 opacity-50">
                  AI Summary
                </h1>

                <div
                  className={cn(
                    !site.summary && !site.summary_error && "opacity-50",
                    summarizing && "animate-pulse"
                  )}
                >
                  {site.summary || site.summary_error || "..."}
                </div>

                {!summarizing && (
                  <div className="italic text-xs text-right p-2">
                    {site.summary ? "generated" : "last attempt"}&nbsp;
                    {site.summary_updated_on && <Ago date={site.summary_updated_on} />}
                  </div>
                )}
                {summarizing && (
                  <div className="italic text-xs text-right p-2 animate-pulse">
                    summarizing, refresh page to update
                  </div>
                )}
              </div>
            </div>
          </TableHolder>
        </SectionContent>
      )}

      <SectionContent>
        {feedback && !(scope && checkingFeedback) ? (
          <>
            <Search
              searchQuery={search}
              setSearchQuery={handleSearch}
              placeholder="Filter feedback..."
              statusText={`feedback found: ${feedback.totalCount}`}
            />
            <FeedbackList feedback={feedback} user={moderator} />
            <PageNavigator
              onNext={handleNext}
              onPrev={handlePrev}
              currPage={Number(query.page || 1)}
              totalPages={Math.ceil(feedback.totalCount / FEEDBACK_PAGE_SIZE)}
            />
          </>
        ) : <Loading />}
      </SectionContent>
    </>
  );
}
