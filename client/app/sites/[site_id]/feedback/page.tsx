import { notFound } from "next/navigation";

import { siteGetByIdSchema } from "@/validations/sites";
import { getSiteServer } from "@/lib/fetchers/sites/sites.server";
import FeedbackMainPage from "@/components/feedback/FeedbackMainPage";
import SiteCard from "@/components/sites/SiteCard";
import { Section, SectionContent } from "@/components/Ui";

export default async function SiteDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ site_id: string }>;
  searchParams?: Promise<{ page?: string; search?: string }>;
}) {
  const { site_id } = await params;
  const resolvedSearchParams = await searchParams;
  const result = siteGetByIdSchema.safeParse({ site_id });
  if (!result.success) notFound();

  const site = await getSiteServer(result.data.site_id);
  if (!site) notFound();

  return (
    <Section>
      <SectionContent>
        <SiteCard site={site} user={null} />
      </SectionContent>
      <FeedbackMainPage
        site={{
          site_id: site.site_id,
          owner_id: site.owner_id,
          name: site.name,
          url: site.url,
          description: site.description,
          created_on: site.created_on,
          updated_on: site.updated_on,
        }}
        initialPage={Number(resolvedSearchParams?.page ?? 1)}
        initialSearch={resolvedSearchParams?.search ?? ""}
      />
    </Section>
  );
}
