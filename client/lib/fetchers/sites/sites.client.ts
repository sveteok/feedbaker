import axios, { AxiosResponse } from "axios";

import {
  siteSchema,
  SiteAddFormData,
  SearchQueryProps,
  SearchUiQueryProps,
  paginatedSitesSchema,
} from "@/validations/sites";
import { absoluteURL } from "@/config/env";
import { PaginatedSites, Site } from "@/types/sites";
import { API_REQUEST_TIMEOUT_MS, SITE_PAGE_SIZE } from "@/config/constants";
import { getAxiosErrorMessage } from "@/lib/utils/errors";
import { getCsrfHeaders } from "@/lib/fetchers/csrf.client";

const baseURL = `${absoluteURL}/api/sites`;

export const getSites = async (
  searchUiQuery: SearchUiQueryProps,
  withCredentials = false,
  signal?: AbortSignal
): Promise<PaginatedSites> => {
  try {
    const { page = 1, search = "", owner_id = "" } = searchUiQuery;

    const searchRestQuery: SearchQueryProps = {
      limit: SITE_PAGE_SIZE,
      offset: Math.max((page - 1) * SITE_PAGE_SIZE, 0),
      searchText: search,
      owner_id,
    };

    const response = await axios.get(baseURL, {
      headers: { "Cache-Control": "no-cache, no-store, must-revalidate" },
      params: searchRestQuery,
      adapter: "fetch",
      signal,
      withCredentials,
      timeout: API_REQUEST_TIMEOUT_MS,
    });

    const result = paginatedSitesSchema.safeParse(response.data);

    if (!result.success) {
      console.error("getSites: invalid response", result.error);
      throw new Error("Invalid server response");
    }

    return result.data;
  } catch (error: unknown) {
    console.error("getSites error:", error);
    throw new Error(getAxiosErrorMessage(error));
  }
};

export const getSite = async (id: string, signal?: AbortSignal): Promise<Site | null> => {
  try {
    const response = await axios.get(`${baseURL}/${id}`, {
      adapter: "fetch",
      withCredentials: false,
      signal,
      timeout: API_REQUEST_TIMEOUT_MS,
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
    throw new Error(getAxiosErrorMessage(error));
  }
};

export const editSite = async (site: Site): Promise<Site | null> => {
  try {
    const csrfHeaders = await getCsrfHeaders();
    const response: AxiosResponse = await axios.put(
      `${baseURL}/${site.site_id}`,
      site,
      {
        headers: csrfHeaders,
        withCredentials: true,
        timeout: API_REQUEST_TIMEOUT_MS,
      }
    );

    const result = siteSchema.safeParse(response.data);

    if (!result.success) {
      throw new Error("Edit Site: Invalid response data");
    }

    return result.data;
  } catch (error: unknown) {
    console.error(error);
    throw new Error(getAxiosErrorMessage(error));
  }
};

export const deleteSite = async (id: string): Promise<Site | null> => {
  try {
    const csrfHeaders = await getCsrfHeaders();
    const response: AxiosResponse = await axios.delete(`${baseURL}/${id}`, {
      headers: csrfHeaders,
      withCredentials: true,
      timeout: API_REQUEST_TIMEOUT_MS,
    });

    const result = siteSchema.safeParse(response.data);

    if (!result.success) {
      throw new Error("Delete Site: Invalid response data");
    }
    return result.data;
  } catch (error: unknown) {
    console.error(error);
    throw new Error(getAxiosErrorMessage(error));
  }
};

export const addSite = async (
  content: SiteAddFormData
): Promise<Site | null> => {
  try {
    const csrfHeaders = await getCsrfHeaders();
    const response = await axios.post<Site>(baseURL, content, {
      headers: csrfHeaders,
      withCredentials: true,
      timeout: API_REQUEST_TIMEOUT_MS,
    });

    const result = siteSchema.safeParse(response.data);

    if (!result.success) {
      throw new Error("Add Site: Invalid response data");
    }

    return result.data;
  } catch (err) {
    throw new Error(getAxiosErrorMessage(err));
  }
};
