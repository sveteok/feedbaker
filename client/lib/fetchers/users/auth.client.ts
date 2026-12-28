import axios, { AxiosResponse } from "axios";
import type { z } from "zod";
import { ApiRequestError } from "@/lib/utils/errors";
import { getCsrfHeaders } from "@/lib/fetchers/csrf.client";

import { PaginatedUsers, UserPayload } from "@/types/users";
import {
  authenticatedUserSchema,
  paginatedUsersSchema,
  profileSchema,
  SearchuserQueryProps,
  SearchUserUiQueryProps,
  userSchema,
} from "@/validations/users";
import { absoluteURL } from "@/config/env";
import { API_REQUEST_TIMEOUT_MS, SITE_PAGE_SIZE } from "@/config/constants";
const baseURL = `${absoluteURL}/api/users`;

export type SessionUser = z.infer<typeof profileSchema>;

export const fetchProfile = async (
  signal: AbortSignal
): Promise<SessionUser | null> => {
  try {
    const response = await axios.get(`${absoluteURL}/api/profile`, {
      headers: { "Cache-Control": "no-cache, no-store, must-revalidate" },
      withCredentials: true,
      signal,
      timeout: API_REQUEST_TIMEOUT_MS,
    });
    const profile = profileSchema.parse(response.data);
    return profile.exp * 1000 > Date.now() ? profile : null;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 401) return null;
    throw error;
  }
};

export const logout = async (): Promise<boolean> => {
  try {
    const csrfHeaders = await getCsrfHeaders();
    const response = await axios.post(
      `${absoluteURL}/api/profile/logout`,
      null,
      {
        headers: {
          "Cache-Control": "no-cache, no-store, must-revalidate",
          ...csrfHeaders,
        },
        withCredentials: true,
        timeout: API_REQUEST_TIMEOUT_MS,
      }
    );
    if (!response) {
      throw new Error("Invalid server response");
    }
    return true;
  } catch {
    return false;
  }
};

export const handleCredentialResponse = async (
  credential: string
): Promise<UserPayload | null> => {
  try {
    const response = await axios.post(
      `${absoluteURL}/api/auth/google`,
      { credential },
      {
        headers: { "Cache-Control": "no-cache, no-store, must-revalidate" },
        withCredentials: true,
        timeout: API_REQUEST_TIMEOUT_MS,
      }
    );
    const result = authenticatedUserSchema.safeParse(response.data);

    if (!result.success) {
      throw new Error("Invalid server response");
    }
    return result.data.userPayload;
  } catch {
    return null;
  }
};

export const deleteUser = async (id: string): Promise<UserPayload | null> => {
  try {
    const csrfHeaders = await getCsrfHeaders();
    const response: AxiosResponse = await axios.delete(`${baseURL}/${id}`, {
      headers: csrfHeaders,
      withCredentials: true,
      timeout: API_REQUEST_TIMEOUT_MS,
    });

    const result = userSchema.safeParse(response.data);

    if (!result.success) {
      throw new Error("Delete User: Invalid response data");
    }
    return result.data;
  } catch (error: unknown) {
    throw new ApiRequestError(error);
  }
};

export const getSiteUsers = async (
  searchUiQuery: SearchUserUiQueryProps,
  signal?: AbortSignal
): Promise<PaginatedUsers> => {
  try {
    const { page = 1, search = "" } = searchUiQuery;

    const searchRestQuery: SearchuserQueryProps = {
      limit: SITE_PAGE_SIZE,
      offset: Math.max((page - 1) * SITE_PAGE_SIZE, 0),
      searchText: search,
    };

    const response = await axios.get(baseURL, {
      headers: {
        "Cache-Control": "no-cache, no-store, must-revalidate",
      },
      withCredentials: true,
      params: searchRestQuery,
      signal,
      timeout: API_REQUEST_TIMEOUT_MS,
    });

    const result = paginatedUsersSchema.safeParse(response.data);

    if (!result.success) {
      console.error("getSites: invalid response", result.error);
      throw new Error("Invalid server response");
    }

    return result.data;
  } catch (error: unknown) {
    throw new ApiRequestError(error);
  }
};
