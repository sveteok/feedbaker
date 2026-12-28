"use client";

import {
  useMutation,
  UseMutationResult,
  useQueryClient,
} from "@tanstack/react-query";
import toast from "react-hot-toast";
import { useRouter } from "next/navigation";

import {
  addFeedback,
  deleteFeedback,
  editFeedback,
} from "@/lib/fetchers/feedback";

import { ApiRequestError } from "@/lib/utils/errors";
import { refreshSiteAccess } from "@/lib/react-query/siteAccess";
import { currentSessionScope } from "@/lib/react-query/session";
import { refreshFeedbackCaches } from "./cache";
import { Feedback } from "@/types/feedback";

import {
  FeedbackAddFormData,
  FeedbackUpdateFormData,
} from "@/validations/feedback";

export const FEEDBACK_MUTATION = {
  CREATE: "onCreate",
  UPDATE: "onUpdate",
  DELETE: "onDelete",
} as const;

export type FeedbackMutationAction =
  (typeof FEEDBACK_MUTATION)[keyof typeof FEEDBACK_MUTATION];

export function useFeedbackMutation(
  action: "onCreate"
): UseMutationResult<Feedback | null, Error, FeedbackAddFormData, string | null>;

export function useFeedbackMutation(
  action: "onUpdate",
  siteId: string
): UseMutationResult<Feedback | null, Error, FeedbackUpdateFormData, string | null>;

export function useFeedbackMutation(
  action: "onDelete",
  siteId: string
): UseMutationResult<Feedback | null, Error, string, string | null>;

export function useFeedbackMutation(action: FeedbackMutationAction, siteId?: string) {
  const queryClient = useQueryClient();
  const router = useRouter();

  const captureScope = () => currentSessionScope(queryClient);
  const scopeForRefresh = (startedIn: string | null) =>
    startedIn === captureScope() ? startedIn : null;

  const onModerationError = (error: Error, _input: unknown, startedIn: string | null | undefined) => {
    if (startedIn !== captureScope()) return;
    toast.error(error.message);
    if (siteId && error instanceof ApiRequestError && error.status === 403) {
      refreshSiteAccess(queryClient, siteId);
    }
  };

  const createMutation = useMutation({
    mutationFn: addFeedback,
    onMutate: captureScope,
    onSuccess: (newFeedback, _, startedIn) => {
      if (!newFeedback) return;

      void refreshFeedbackCaches(queryClient, scopeForRefresh(startedIn));
      if (startedIn !== captureScope()) return;
      toast.success("Feedback Added!");
      router.push(`/sites/${newFeedback.site_id}/feedback`);
    },
    onError: (error, _, startedIn) => {
      if (startedIn === captureScope()) toast.error(error.message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: editFeedback,
    onMutate: captureScope,
    onSuccess: (updatedFeedback, _, startedIn) => {
      if (!updatedFeedback) return;

      void refreshFeedbackCaches(queryClient, scopeForRefresh(startedIn), {
        feedbackId: updatedFeedback.feedback_id,
        siteId: updatedFeedback.site_id,
      });
      if (startedIn === captureScope()) toast.success("Feedback updated!");
    },
    onError: onModerationError,
  });

  const deleteMutation = useMutation({
    mutationFn: deleteFeedback,
    onMutate: captureScope,
    onSuccess: (deletedFeedback, id, startedIn) => {
      void refreshFeedbackCaches(queryClient, scopeForRefresh(startedIn), {
        feedbackId: id,
        siteId: deletedFeedback?.site_id,
      });
      if (startedIn === captureScope()) toast.success("Feedback deleted!");
    },
    onError: onModerationError,
  });

  switch (action) {
    case "onCreate":
      return createMutation;
    case "onUpdate":
      return updateMutation;
    case "onDelete":
      return deleteMutation;
  }
}
