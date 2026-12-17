"use client";

import { useEffect, useState } from "react";

export function Loading() {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 4_000);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="flex-1 grid place-content-center p-6 text-center text-sm text-amber-800" role="status">
      <span className="mx-auto mb-2 size-6 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin" aria-hidden="true" />
      {slow ? "The server is waking up. This may take a moment." : "Loading..."}
    </div>
  );
}

export function RequestError({ retry }: { retry: () => void }) {
  return (
    <div className="flex-1 grid place-content-center gap-3 p-6 text-center text-sm text-amber-900">
      <p role="alert">Unable to connect to the server. Please try again.</p>
      <button
        type="button"
        className="mx-auto cursor-pointer rounded-xs bg-amber-800 px-4 py-2 text-white"
        onClick={retry}
      >
        Try again
      </button>
    </div>
  );
}
