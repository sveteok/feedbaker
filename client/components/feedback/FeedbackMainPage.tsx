"use client";

import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/react-query/queryKeys";
import { getSite } from "@/lib/fetchers/sites/sites.client";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { Loading } from "@/components/Loading";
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
import { useSiteMutation } from "@/features/sites/mutations";

type FeedbackPageProps = {
  site: Site;
  initialPage: number;
  initialSearch: string;
};

export default function FeedbackMainPage(props: FeedbackPageProps) {
  const { scope } = useAuth();
  return (
    <QueryBoundary key={scope}>
      <FeedbackContent {...props} />
    </QueryBoundary>
  );
}

function FeedbackContent({ site: initialSite, initialPage, initialSearch }: FeedbackPageProps) {
  const { data: site = initialSite, isFetching: checkingSite, isError: siteUnavailable } = useQuery({
    queryKey: queryKeys.sites.detail(initialSite.site_id),
    queryFn: ({ signal }) => getSite(initialSite.site_id, signal),
    placeholderData: initialSite,
    staleTime: 60_000,
  });
  const summarizeFeedbackMutation = useSiteMutation("onSummarizeFeedback");
  const { user, scope } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const search = searchParams.get("search") ?? initialSearch;
  const page = Number(searchParams.get("page") ?? initialPage);

  const query = useMemo(
    () => ({
      ...DEFAULT_QUERY,
      page,
      search,
      site_id: initialSite.site_id,
    }),
    [page, search, initialSite.site_id]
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

  const canUpdate = site && user && (user.is_admin || (!checkingSite && !siteUnavailable && user.user_id === site.owner_id));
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
  const hasSummaryState = summarizing || Boolean(site?.summary) || Boolean(site?.summary_error);

  const summarizable =
    canUpdate &&
    !summarizing &&
    now - Math.max(summEnd, summStart) > summarizeTimeoutMs;

  const { data: feedback } = useFeedbackQuery(query, canUpdate ? scope : null);
  if (!site) return null;
  return (
    <>
      <Title>
        <div className="flex-1">Feedback</div>
        {summarizable && (
          <TitleButton
            onClick={() => summarizeFeedbackMutation.mutate(site.site_id)}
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
        {feedback ? (
          <>
            <Search
              searchQuery={search}
              setSearchQuery={handleSearch}
              placeholder="Filter feedback..."
              statusText={`feedback found: ${feedback.totalCount}`}
            />
            <FeedbackList feedback={feedback} user={user} />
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
