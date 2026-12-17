"use client";

import { startTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import { RequestError } from "@/components/Loading";

export default function MainError({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  useEffect(() => {
    console.error("Route render failed:", error);
  }, [error]);

  return (
    <RequestError retry={() => {
      startTransition(() => {
        router.refresh();
        reset();
      });
    }} />
  );
}
