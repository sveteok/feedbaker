import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";

import { API_REQUEST_TIMEOUT_MS } from "@/config/constants";
import { profileSchema } from "@/validations/users";

const COOKIE_NAME = process.env.COOKIE_NAME || process.env.NEXT_PUBLIC_COOKIE_NAME || "auth_token";

export const getUser = cache(async () => {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;

  const apiOrigin = process.env.API_URL || process.env.NEXT_PUBLIC_API_URL ||
    process.env.NEXT_PUBLIC_ORIGIN || "http://localhost:8080";
  const profile = await fetch(new URL("/api/profile", apiOrigin), {
    headers: { Cookie: `${COOKIE_NAME}=${encodeURIComponent(token)}` },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(API_REQUEST_TIMEOUT_MS),
  });
  if (profile.status === 401) return null;
  if (!profile.ok) throw new Error("Unable to verify current permissions");
  return profileSchema.parse(await profile.json());
});
