"use client";

import { TitleLinkButton } from "@/components/Ui";
import { useAuth } from "@/lib/providers/AuthContext";

export default function SiteEditLink({ siteId, ownerId }: { siteId: string; ownerId: string }) {
  const { user } = useAuth();
  if (!user || (!user.is_admin && user.user_id !== ownerId)) return null;

  return <TitleLinkButton href={`/sites/${siteId}/edit`}>edit details</TitleLinkButton>;
}
