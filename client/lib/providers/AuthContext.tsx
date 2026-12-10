"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { fetchProfile, type SessionUser } from "@/lib/fetchers/users/auth.client";
import { queryKeys } from "@/lib/react-query/queryKeys";
import type { UserPayload } from "@/types/users";

type AuthState =
  | { status: "loading" | "error"; user: null }
  | { status: "unauthenticated"; user: null; signedOut: boolean }
  | { status: "authenticated"; user: UserPayload };

type AuthContextValue = AuthState & {
  setUser: (user: UserPayload | null) => Promise<void>;
  retry: () => void;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const profileKey = queryKeys.users.all;

type Session = {
  user: SessionUser | null;
  signedOut?: boolean;
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const profile = useQuery<Session>({
    queryKey: profileKey,
    queryFn: async ({ signal }) => ({ user: await fetchProfile(signal) }),
    staleTime: 5 * 60_000,
    gcTime: Infinity,
    networkMode: "always",
    retry: false,
    refetchOnWindowFocus: (query) => query.state.status === "error" ? "always" : true,
    refetchOnReconnect: (query) => query.state.status === "error" ? "always" : true,
  });

  const expiresAt = profile.data?.user?.exp;
  const [expiredToken, setExpiredToken] = useState<number>();
  useEffect(() => {
    if (!expiresAt) return;

    // Revalidate at JWT expiry, including after a suspended browser tab resumes.
    let expired = false;
    const revalidate = () => {
      if (!expired && Date.now() >= expiresAt * 1000) {
        expired = true;
        setExpiredToken(expiresAt);
        void queryClient.invalidateQueries(
          { queryKey: profileKey, exact: true },
          { cancelRefetch: false }
        );
      }
    };
    const timer = window.setTimeout(
      revalidate,
      Math.max(0, expiresAt * 1000 - Date.now())
    );
    document.addEventListener("visibilitychange", revalidate);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", revalidate);
    };
  }, [expiresAt, queryClient]);

  const setUser = async (user: UserPayload | null) => {
    // An in-flight response may describe the cookie before login or logout.
    await queryClient.cancelQueries({ queryKey: profileKey, exact: true });
    queryClient.removeQueries({ queryKey: queryKeys.users.lists.root() });
    queryClient.removeQueries({ queryKey: queryKeys.feedback.all });
    queryClient.removeQueries({ queryKey: queryKeys.sites.lists.root() });
    queryClient.setQueryData<Session>(profileKey, { user, signedOut: user === null });

    if (user) {
      // Read the new cookie's expiry from the profile response after Google login.
      void queryClient.invalidateQueries({ queryKey: profileKey, exact: true });
    }
  };

  let state: AuthState;
  if (profile.isError) {
    state = { status: profile.isFetching ? "loading" : "error", user: null };
  } else if (expiresAt !== undefined && expiresAt === expiredToken && profile.isFetching) {
    state = { status: "loading", user: null };
  } else if (profile.data?.user) {
    state = { status: "authenticated", user: profile.data.user };
  } else if (profile.data) {
    state = {
      status: "unauthenticated",
      user: null,
      signedOut: profile.data.signedOut === true,
    };
  } else {
    state = { status: "loading", user: null };
  }

  return (
    <AuthContext.Provider
      value={{
        ...state,
        setUser,
        retry: () => {
          void profile.refetch({ cancelRefetch: false });
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
};
