// SQL fragments below are composed only with model-owned placeholders and aliases.
export function currentOwnerOrAdmin(actor: string, owner: string) {
  return `EXISTS (
    SELECT 1 FROM users actor
    WHERE actor.user_id = ${actor}::uuid
      AND (actor.is_admin IS TRUE OR actor.user_id = ${owner})
    FOR SHARE
  )`;
}

export function currentSiteOwnerOrAdmin(actor: string, siteId: string) {
  return `EXISTS (
    SELECT 1 FROM sites owned
    WHERE owned.site_id = ${siteId}
      AND ${currentOwnerOrAdmin(actor, "owned.owner_id")}
    FOR SHARE
  )`;
}
