"use client";

import { TitleLinkButton } from "@/components/Ui";
import { useVerifiedSite } from "@/features/sites/useVerifiedSite";
import { useAuth } from "@/lib/providers/AuthContext";

export default function SiteEditLink({ siteId }: { siteId: string }) {
  const { user } = useAuth();
  const { data: site, isSuccess, isFetching } = useVerifiedSite(siteId, Boolean(user));
  if (!user || !site || !isSuccess || isFetching) return null;
  if (!user.is_admin && user.user_id !== site.owner_id) return null;

  return <TitleLinkButton href={`/sites/${siteId}/edit`}>edit details</TitleLinkButton>;
}
