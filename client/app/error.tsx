"use client";

import { useEffect } from "react";
import { RequestError } from "@/components/Loading";

export default function MainError({ error }: { error: Error }) {
  useEffect(() => {
    console.error("Route render failed:", error);
  }, [error]);

  return <RequestError retry={() => window.location.reload()} />;
}
