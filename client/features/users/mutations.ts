"use client";

import { deleteUser, handleCredentialResponse } from "@/lib/fetchers/users";
import { useAuth } from "@/lib/providers/AuthContext";
import { UserPayload } from "@/types/users";

import {
  useMutation,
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
): UseMutationResult<UserPayload | null, Error, string>;

export function useUserMutation(action: UserMutationAction) {
  const router = useRouter();
  const { setUser } = useAuth();

  const createMutation = useMutation<UserPayload | null, Error, string>({
    mutationFn: handleCredentialResponse,
    onSuccess: async (newUser) => {
      if (newUser === null) {
        toast.error("Unable to sign in. Please try again.");
        return;
      }
      await setUser(newUser);
      toast.success(`Welcome ${newUser.name}!`);
      router.push("/profile");
      router.refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  const deleteMutation = useMutation<UserPayload | null, Error, string>({
    mutationFn: deleteUser,

    onSuccess: async () => {
      // The API clears the current session cookie after a successful deletion.
      await setUser(null);
      toast.success("User deleted!");
      router.replace("/");
      router.refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  switch (action) {
    case "onCreate":
      return createMutation;
    case "onDelete":
      return deleteMutation;
  }
}
