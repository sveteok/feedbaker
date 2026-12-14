"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { Loading, RequestError } from "@/components/Loading";
import { useAuth } from "@/lib/providers/AuthContext";

export function AuthGate({
  children,
  redirectTo = "/login",
  admin = false,
  ownerId,
  userId,
}: {
  children: ReactNode;
  redirectTo?: string;
  admin?: boolean;
  ownerId?: string;
  userId?: string;
}) {
  const auth = useAuth();
  const router = useRouter();
  const { status, user, retry } = auth;
  let destination: string | undefined;

  if (status === "unauthenticated") {
    destination = auth.signedOut ? "/" : redirectTo;
  } else if (user && ((admin && !user.is_admin) || (userId && user.user_id !== userId))) {
    destination = redirectTo;
  } else if (user && ownerId && !user.is_admin && user.user_id !== ownerId) {
    destination = "/unauthorized";
  }

  useEffect(() => {
    if (destination) router.replace(destination);
  }, [destination, router]);

  if (status === "error") return <RequestError retry={retry} />;
  if (status !== "authenticated" || destination) return <Loading />;
  return children;
}
