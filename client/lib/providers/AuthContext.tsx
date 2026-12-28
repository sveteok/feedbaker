"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { fetchProfile } from "@/lib/fetchers/users/auth.client";
import { profileKey, removeSessionQueries, type Session } from "@/lib/react-query/session";
import type { UserPayload } from "@/types/users";

type AuthState =
  | { status: "loading" | "error"; user: null; scope: null }
  | { status: "unauthenticated"; user: null; scope: null; signedOut: boolean }
  | { status: "authenticated"; user: UserPayload; scope: string };

type AuthContextValue = AuthState & {
  changeSession: <T>(request: () => Promise<T>, signedOut: boolean) => Promise<T | null>;
  retry: () => void;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const changing = useRef(false);
  const sessionRevision = useRef(0);
  const channel = useRef<BroadcastChannel>(null);
  const profile = useQuery<Session>({
    queryKey: profileKey,
    queryFn: async ({ signal }) => {
      const user = await fetchProfile(signal);
      const previousState = queryClient.getQueryState<Session>(profileKey);
      const previous = previousState?.status === "success" ? previousState.data : undefined;
      if (!user) return { user, scope: null };

      const sameSession =
        previous?.user?.user_id === user.user_id &&
        previous.user.is_admin === user.is_admin &&
        previous.user.exp === user.exp;
      return {
        user,
        scope: sameSession && previous.scope ? previous.scope : `session:${crypto.randomUUID()}`,
      };
    },
    staleTime: 5 * 60_000,
    gcTime: Infinity,
    networkMode: "always",
    retry: false,
    refetchOnWindowFocus: (query) => query.state.data?.user || query.state.status === "error" ? "always" : true,
    refetchOnReconnect: "always",
  });

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const notices = new BroadcastChannel("feedbaker-session");
    channel.current = notices;
    notices.onmessage = () => {
      sessionRevision.current += 1;
      void queryClient.resetQueries({ queryKey: profileKey, exact: true });
    };
    return () => {
      notices.close();
      channel.current = null;
    };
  }, [queryClient]);

  const expiresAt = profile.data?.user?.exp;
  const [expiredScope, setExpiredScope] = useState<string>();
  const scope = profile.data?.scope;
  useEffect(() => {
    if (!expiresAt || !scope) return;

    let expired = false;
    const revalidate = () => {
      if (!expired && Date.now() >= expiresAt * 1000) {
        expired = true;
        setExpiredScope(scope);
        void queryClient.invalidateQueries(
          { queryKey: profileKey, exact: true },
          { cancelRefetch: false }
        );
      }
    };
    const timer = window.setTimeout(revalidate, Math.max(0, expiresAt * 1000 - Date.now()));
    document.addEventListener("visibilitychange", revalidate);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", revalidate);
    };
  }, [expiresAt, queryClient, scope]);

  let state: AuthState;
  if (profile.isError) {
    state = { status: profile.isFetching ? "loading" : "error", user: null, scope: null };
  } else if (scope && scope === expiredScope) {
    state = { status: profile.isFetching ? "loading" : "error", user: null, scope: null };
  } else if (profile.data?.user && profile.isFetching) {
    state = { status: "loading", user: null, scope: null };
  } else if (profile.data?.user && scope) {
    state = { status: "authenticated", user: profile.data.user, scope };
  } else if (profile.data) {
    state = {
      status: "unauthenticated",
      user: null,
      scope: null,
      signedOut: profile.data.signedOut === true,
    };
  } else {
    state = { status: "loading", user: null, scope: null };
  }

  const activeScope = profile.isError || scope === expiredScope ? null : scope ?? null;
  const previousScope = useRef<string | null>(null);
  useEffect(() => {
    if (previousScope.current && previousScope.current !== activeScope) {
      removeSessionQueries(queryClient, previousScope.current);
    }
    previousScope.current = activeScope;
  }, [activeScope, queryClient]);

  const changeSession = async <T,>(request: () => Promise<T>, signedOut: boolean) => {
    if (changing.current) return null;
    changing.current = true;
    const revision = sessionRevision.current;
    try {
      const result = await request();
      if (!result) return result;

      // The cookie has changed. Drop the old scope before verifying the new cookie.
      await queryClient.cancelQueries({ queryKey: profileKey, exact: true });
      if (revision !== sessionRevision.current) {
        void queryClient.resetQueries({ queryKey: profileKey, exact: true });
        channel.current?.postMessage("changed");
        return null;
      }
      if (signedOut) {
        queryClient.setQueryData<Session>(profileKey, { user: null, scope: null, signedOut: true });
      } else {
        void queryClient.resetQueries({ queryKey: profileKey, exact: true });
      }
      channel.current?.postMessage("changed");
      return result;
    } finally {
      changing.current = false;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        ...state,
        changeSession,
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
