import { notFound, redirect } from "next/navigation";
import { AuthGate } from "@/components/AuthGate";
import SiteUpdateController from "@/components/sites/SiteUpdateController";
import {
  HydrationBoundary,
  dehydrate,
  QueryClient,
} from "@tanstack/react-query";

import { getUser } from "@/lib/providers/auth";
import { queryKeys } from "@/lib/react-query/queryKeys";
import { siteGetByIdSchema } from "@/validations/sites";
import { Site } from "@/types/sites";
import { prefetchSiteQuery } from "@/features/sites/prefetchQuery";

export default async function EditSitePage({
  params,
}: {
  params: Promise<{ site_id: string }>;
}) {
  const { site_id } = await params;

  const result = siteGetByIdSchema.safeParse({ site_id });
  if (!result.success) notFound();

  const user = await getUser();
  if (!user) redirect("/login");

  const queryClient = new QueryClient();
  await prefetchSiteQuery(queryClient, site_id);

  const site = queryClient.getQueryData<Site | null>(
    queryKeys.sites.detail(site_id)
  );
  if (!site) notFound();

  const isOwner = site.owner_id === user.user_id;
  const isAdmin = user.is_admin;

  if (!isOwner && !isAdmin) {
    redirect("/unauthorized");
  }

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <AuthGate ownerId={site.owner_id} redirectTo="/sites">
        <SiteUpdateController site={site} />
      </AuthGate>
    </HydrationBoundary>
  );
}
