"use client";

import { useMemo, useState } from "react";


import { Loading } from "@/components/Loading";
import { QueryBoundary } from "@/components/QueryBoundary";
import Search from "@/components/Search";
import SiteList from "@/components/sites/SiteList";

import {
  Section,
  SectionContent,
  Title,
  TitleButton,
  TitleLinkButton,
} from "../Ui";
import { useRouter, useSearchParams } from "next/navigation";
import { SITE_QUERY } from "@/config/constants";
import { useSitesQuery } from "@/features/sites/useSitesQuery";
import PageNavigator from "../Ui";
import { SITE_PAGE_SIZE } from "@/config/constants";
import { useAuth } from "@/lib/providers/AuthContext";

export default function SitesMainPage() {
  const { scope } = useAuth();
  return (
    <QueryBoundary key={scope}>
      <SitesContent />
    </QueryBoundary>
  );
}

function SitesContent() {
  const { user, scope } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const search = searchParams.get("search") || SITE_QUERY.search;
  const page = Number(searchParams.get("page")) || SITE_QUERY.page;
  const owner_id = searchParams.get("owner_id") || SITE_QUERY.owner_id;

  const [ownSite, setOwnSite] = useState(owner_id !== "");

  const query = useMemo(
    () => ({
      ...SITE_QUERY,
      page,
      search,
      owner_id,
    }),
    [page, search, owner_id]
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
    updateParams({ search: value, page: 0 });
  };

  const { data: sites, isFetching } = useSitesQuery(query, user?.is_admin ? scope : null);

  if (!sites || user?.is_admin && isFetching) return <Loading />;

  return (
    <Section>
      <Title>
        <div className="flex-1">Sites</div>
        {user && (
          <>
            {ownSite && (
              <TitleButton
                onClick={() => {
                  updateParams({ owner_id: "", page: 0 });
                  setOwnSite(false);
                }}
              >
                show all
              </TitleButton>
            )}
            {!ownSite && (
              <TitleButton
                onClick={() => {
                  updateParams({ owner_id: user.user_id, page: 0 });
                  setOwnSite(true);
                }}
              >
                show own
              </TitleButton>
            )}
            <TitleLinkButton href={`/sites/new`}>register new</TitleLinkButton>
          </>
        )}
      </Title>

      <SectionContent>
        <Search
          searchQuery={search}
          setSearchQuery={handleSearch}
          placeholder="search in name or description..."
          statusText={`sites found: ${sites.totalCount}`}
        />

            <SiteList sites={sites} user={isFetching ? null : user} />

        <PageNavigator
          onNext={handleNext}
          onPrev={handlePrev}
          currPage={Number(page || 1)}
          totalPages={Math.ceil(sites.totalCount / SITE_PAGE_SIZE)}
        />
      </SectionContent>
    </Section>
  );
}
