"use server";

import { SearchUiQueryProps } from "@/validations/sites";
import { getSite, getSites } from "./sites.client";

export async function getSitesServer(query: SearchUiQueryProps) {
  return getSites(query);
}

export async function getSiteServer(id: string) {
  return getSite(id);
}
