"use client";

import { deleteUser, handleCredentialResponse } from "@/lib/fetchers/users";
import { useAuth } from "@/lib/providers/AuthContext";
import { deleteAccount } from "./deleteAccount";
import { currentSessionScope } from "@/lib/react-query/session";
import { UserPayload } from "@/types/users";

import {
  useMutation,
  useQueryClient,
  UseMutationResult,
} from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";

export const USER_MUTATION = {
  DELETE: "onDelete",
  CREATE: "onCreate",
} as const;

export type UserMutationAction =
  (typeof USER_MUTATION)[keyof typeof USER_MUTATION];

export function useUserMutation(
  action: "onCreate"
): UseMutationResult<UserPayload | null, Error, string>;

export function useUserMutation(
  action: "onDelete"
): UseMutationResult<Awaited<ReturnType<typeof deleteAccount>>, Error, string, string | null>;

export function useUserMutation(action: UserMutationAction) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { changeSession } = useAuth();

  const createMutation = useMutation<UserPayload | null, Error, string>({
    gcTime: 0,
    mutationFn: (credential) => changeSession(() => handleCredentialResponse(credential), false),
    onSuccess: async (newUser) => {
      if (newUser === null) {
        toast.error("Unable to sign in. Please try again.");
        return;
      }
      toast.success(`Welcome ${newUser.name}!`);
      router.push("/profile");
      router.refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  const deleteMutation = useMutation<Awaited<ReturnType<typeof deleteAccount>>, Error, string, string | null>({
    gcTime: 0,
    onMutate: () => currentSessionScope(queryClient),
    mutationFn: (id) => deleteAccount(queryClient, id, () => deleteUser(id), changeSession),

    onSuccess: (deletion) => {
      if (!deletion) return;
      toast.success("User deleted!");
      if (deletion.self) {
        router.replace("/");
        router.refresh();
      }
    },
    onError: (error, _id, startedIn) => {
      if (startedIn === currentSessionScope(queryClient)) toast.error(error.message);
    },
  });

  switch (action) {
    case "onCreate":
      return createMutation;
    case "onDelete":
      return deleteMutation;
  }
}
