"use server";

import axios, { AxiosResponse } from "axios";

import { Site, PaginatedSites } from "@/types/sites";
import {
  SearchUiQueryProps,
  SiteAddFormData,
  siteSchema,
} from "@/validations/sites";
import { getAxiosErrorMessage } from "@/lib/utils/errors";

import { absoluteURL } from "@/config/env";
import { API_REQUEST_TIMEOUT_MS } from "@/config/constants";
import { getSites } from "./sites.client";

const baseURL = `${absoluteURL}/api/sites`;

export const getSitesServer = async (
  searchUiQuery: SearchUiQueryProps
): Promise<PaginatedSites> => {
  return getSites(searchUiQuery);
};

const axiosServer = axios.create({
  baseURL: `${absoluteURL}/api/sites`,
  headers: {
    "Cache-Control": "no-cache, no-store, must-revalidate",
  },
});

export const getSiteServer = async (id: string): Promise<Site | null> => {
  try {
    const response = await axiosServer.get(`${baseURL}/${id}`, {
      signal: AbortSignal.timeout(API_REQUEST_TIMEOUT_MS),
      headers: { "Cache-Control": "no-cache, no-store, must-revalidate" },
    });

    const result = siteSchema.safeParse(response.data);
    if (!result.success) {
      console.error("getSite: invalid response", result.error);
      throw new Error("Invalid server response");
    }
    return result.data;
  } catch (error: unknown) {
    if (axios.isAxiosError(error) && error.response?.status === 404) {
      return null;
    }
    console.error("getSites error:", error);
    throw new Error(getAxiosErrorMessage(error));
  }
};

export const editSiteServer = async (site: Site): Promise<Site | null> => {
  try {
    const response: AxiosResponse = await axios.put(
      `${baseURL}/${site.site_id}`,
      site
    );

    const result = siteSchema.safeParse(response.data);
    console.log(result);
    if (!result.success) {
      throw new Error("Edit Site: Invalid response data");
    }

    return response.data;
  } catch (error: unknown) {
    console.error(error);
    throw new Error(getAxiosErrorMessage(error));
  }
};

export const deleteSiteServer = async (id: string): Promise<Site | null> => {
  try {
    const response: AxiosResponse = await axios.delete(`${baseURL}/${id}`);

    const result = siteSchema.safeParse(response.data);

    if (!result.success) {
      throw new Error("Delete Site: Invalid response data");
    }
    return response.data;
  } catch (error: unknown) {
    console.error(error);
    throw new Error(getAxiosErrorMessage(error));
  }
};

export const addSiteServer = async (
  content: SiteAddFormData
): Promise<Site | null> => {
  try {
    const response = await axios.post<Site>(baseURL, content);

    const result = siteSchema.safeParse(response.data);

    if (!result.success) {
      throw new Error("Add Site: Invalid response data");
    }

    return response.data;
  } catch (err) {
    throw new Error(getAxiosErrorMessage(err));
  }
};
