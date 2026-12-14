import { API_REQUEST_TIMEOUT_MS, FEEDBACK_PAGE_SIZE } from "@/config/constants";
import { absoluteURL } from "@/config/env";
import { getAxiosErrorMessage } from "@/lib/utils/errors";
import { Feedback, PaginatedFeedback } from "@/types/feedback";
import { getCsrfHeaders } from "@/lib/fetchers/csrf.client";
import {
  baseFeedbackSchema,
  FeedbackAddFormData,
  FeedbackSearchUiQueryProps,
  feedbackSummarize,
  FeedbackSummarizeData,
  FeedbackUpdateFormData,
  paginatedFeedbackSchema,
} from "@/validations/feedback";
import axios, { AxiosResponse } from "axios";
import { z } from "zod";

const baseURL = `${absoluteURL}/api/feedback`;

export const summarizeFeedback = async (
  site_id: string
): Promise<FeedbackSummarizeData> => {
  try {
    const csrfHeaders = await getCsrfHeaders();
    const response = await axios.post(
      `${baseURL}/summarize`,
      { site_id },
      {
        headers: {
          "Cache-Control": "no-cache, no-store, must-revalidate",
          ...csrfHeaders,
        },
        withCredentials: true,
        timeout: API_REQUEST_TIMEOUT_MS,
      }
    );

    const result = feedbackSummarize.safeParse(response.data);

    if (!result.success) {
      console.error("getSites: invalid response", result.error);
      throw new Error("Invalid server response");
    }

    return result.data;
  } catch (error: unknown) {
    console.error("getFeedback error:", error);
    throw new Error(getAxiosErrorMessage(error));
  }
};

export const getFeedback = async (
  searchUiQuery: FeedbackSearchUiQueryProps,
  withCredentials = false,
  signal?: AbortSignal
): Promise<PaginatedFeedback> => {
  try {
    const { page = 1, search = "", site_id } = searchUiQuery;

    const searchRestQuery = {
      limit: FEEDBACK_PAGE_SIZE,
      offset: Math.max((page - 1) * FEEDBACK_PAGE_SIZE, 0),
      searchText: search,
      site_id,
    };

    const response = await axios.get(`${baseURL}`, {
      headers: {
        "Cache-Control": "no-cache, no-store, must-revalidate",
      },
      // The fetch adapter omits cookies for public reads, even on the same origin.
      adapter: "fetch",
      signal,
      withCredentials,
      timeout: API_REQUEST_TIMEOUT_MS,
      params: searchRestQuery,
    });

    const result = paginatedFeedbackSchema.safeParse(response.data);

    if (!result.success) {
      console.error("getSites: invalid response", result.error);
      throw new Error("Invalid server response");
    }

    if (!withCredentials && result.data.feedback.some((item) => !item.public)) {
      throw new Error("Invalid public feedback response");
    }

    return result.data;
  } catch (error: unknown) {
    console.error("getFeedback error:", error);
    throw new Error(getAxiosErrorMessage(error));
  }
};

export const getFeedbackDetail = async (
  id: string,
  withCredentials = false,
  signal?: AbortSignal
): Promise<Feedback | null> => {
  try {
    const response = await axios.get<Feedback>(`${baseURL}/${id}`, {
      adapter: "fetch",
      withCredentials: withCredentials,
      signal,
      timeout: API_REQUEST_TIMEOUT_MS,
      headers: {
        "Cache-Control": "no-cache, no-store, must-revalidate",
      },
    });

    const result = baseFeedbackSchema.safeParse(response.data);

    if (!result.success) {
      throw new Error("Get Feedback: Invalid response data");
    }
    if (!withCredentials && !result.data.public) {
      throw new Error("Invalid public feedback response");
    }

    return result.data;
  } catch (error: unknown) {
    if (axios.isAxiosError(error) && error.response?.status === 404) {
      return null;
    }
    console.error("getFeedback error:", error);
    throw new Error(getAxiosErrorMessage(error));
  }
};

export const editFeedback = async (
  feedback: FeedbackUpdateFormData
): Promise<Feedback | null> => {
  try {
    const csrfHeaders = await getCsrfHeaders();
    const response: AxiosResponse = await axios.put(
      `${baseURL}/${feedback.feedback_id}`,

      {
        comment: feedback.comment,
        feedback_public: feedback.public,
      },
      {
        headers: csrfHeaders,
        withCredentials: true,
        timeout: API_REQUEST_TIMEOUT_MS,
      }
    );

    const result = baseFeedbackSchema.safeParse(response.data);

    if (!result.success) {
      throw new Error("Edit Feedback: Invalid response data");
    }

    return result.data;
  } catch (error: unknown) {
    console.error(error);
    throw new Error(getAxiosErrorMessage(error));
  }
};

export const deleteFeedback = async (id: string): Promise<Feedback | null> => {
  try {
    const csrfHeaders = await getCsrfHeaders();
    const response: AxiosResponse = await axios.delete(`${baseURL}/${id}`, {
      headers: csrfHeaders,
      withCredentials: true,
      timeout: API_REQUEST_TIMEOUT_MS,
    });

    const result = baseFeedbackSchema.safeParse(response.data);

    if (!result.success) {
      console.error(z.treeifyError(result.error));
      throw new Error("Delete Feedback: Invalid response data");
    }
    return result.data;
  } catch (error: unknown) {
    console.error(error);
    throw new Error(getAxiosErrorMessage(error));
  }
};

export const addFeedback = async (
  content: FeedbackAddFormData
): Promise<Feedback | null> => {
  try {
    const response = await axios.post<Feedback>(baseURL, content, {
      adapter: "fetch",
      withCredentials: false,
      timeout: API_REQUEST_TIMEOUT_MS,
    });

    const result = baseFeedbackSchema.safeParse(response.data);

    if (!result.success) {
      throw new Error("Add Feedback: Invalid response data");
    }

    return result.data;
  } catch (err) {
    throw new Error(getAxiosErrorMessage(err));
  }
};
