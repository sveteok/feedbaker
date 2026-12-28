"use client";

import { summarizeFeedback } from "@/lib/fetchers/feedback";
import { addSite, deleteSite, editSite } from "@/lib/fetchers/sites";
import { refreshSiteAccess } from "@/lib/react-query/siteAccess";
import { ApiRequestError } from "@/lib/utils/errors";
import { currentSessionScope } from "@/lib/react-query/session";
import { queryKeys } from "@/lib/react-query/queryKeys";
import { Site } from "@/types/sites";
import { FeedbackSummarizeData } from "@/validations/feedback";
import { SiteAddFormData } from "@/validations/sites";
import {
  useMutation,
  UseMutationResult,
  useQueryClient,
} from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";

export const SITE_MUTATION = {
  CREATE: "onCreate",
  UPDATE: "onUpdate",
  DELETE: "onDelete",
  SUMMARIZE_FEEDBAK: "onSummarizeFeedback",
} as const;

export type SiteMutationAction =
  (typeof SITE_MUTATION)[keyof typeof SITE_MUTATION];

export function useSiteMutation(
  action: "onCreate"
): UseMutationResult<Site | null, Error, SiteAddFormData, string | null>;
export function useSiteMutation(
  action: "onUpdate"
): UseMutationResult<Site | null, Error, Site, string | null>;
export function useSiteMutation(
  action: "onDelete"
): UseMutationResult<Site | null, Error, string, string | null>;
export function useSiteMutation(
  action: "onSummarizeFeedback"
): UseMutationResult<FeedbackSummarizeData, Error, string, string | null>;

export function useSiteMutation(action: SiteMutationAction) {
  const queryClient = useQueryClient();
  const router = useRouter();

  const captureScope = () => currentSessionScope(queryClient);
  const invalidateSite = (id: string, startedIn: string | null) => {
    const detail = queryKeys.sites.detail(id);
    void queryClient.cancelQueries({ queryKey: detail, exact: true });
    void queryClient.invalidateQueries({ queryKey: detail, exact: true });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.sites.lists.root(),
      predicate: ({ queryKey }) => queryKey.at(-1) === null ||
        (startedIn === captureScope() && queryKey.at(-1) === startedIn),
    });
  };

  const createMutation = useMutation({
    mutationFn: addSite,
    onMutate: captureScope,
    onSuccess: (site, _, startedIn) => {
      if (!site) return;
      invalidateSite(site.site_id, startedIn);
      if (startedIn !== captureScope()) return;
      toast.success("Site Added!");
      router.push("/sites");
    },
    onError: (error, _, startedIn) => {
      if (startedIn === captureScope()) toast.error(error.message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: editSite,
    onMutate: captureScope,
    onSuccess: (site, _, startedIn) => {
      if (!site) return;
      invalidateSite(site.site_id, startedIn);
      if (startedIn !== captureScope()) return;
      toast.success("Site updated!");
      router.refresh();
    },
    onError: (error, site, startedIn) => {
      if (startedIn !== captureScope()) return;
      toast.error(error.message);
      if (error instanceof ApiRequestError && error.status === 403) {
        refreshSiteAccess(queryClient, site.site_id);
        router.refresh();
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteSite,
    onMutate: captureScope,
    onSuccess: (_, id, startedIn) => {
      invalidateSite(id, startedIn);
      if (startedIn !== captureScope()) return;
      toast.success("Site deleted!");
      router.push("/sites");
    },
    onError: (error, id, startedIn) => {
      if (startedIn !== captureScope()) return;
      toast.error(error.message);
      if (error instanceof ApiRequestError && error.status === 403) {
        refreshSiteAccess(queryClient, id);
        router.refresh();
      }
    },
  });

  const summarizeFeedbackMutation = useMutation({
    mutationFn: summarizeFeedback,
    onMutate: captureScope,
    onSuccess: (summary, _, startedIn) => {
      if (!summary) return;
      invalidateSite(summary.site_id, startedIn);
      if (startedIn === captureScope()) toast.success("Summarize started!");
    },
    onError: (error, siteId, startedIn) => {
      if (startedIn !== captureScope()) return;
      toast.error(error.message);
      if (error instanceof ApiRequestError && error.status === 403) {
        refreshSiteAccess(queryClient, siteId);
      }
    },
  });

  switch (action) {
    case "onCreate":
      return createMutation;
    case "onUpdate":
      return updateMutation;
    case "onDelete":
      return deleteMutation;
    case "onSummarizeFeedback":
      return summarizeFeedbackMutation;
  }
}
