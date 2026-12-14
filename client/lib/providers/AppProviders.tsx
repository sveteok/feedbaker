"use client";

import { ReactQueryProvider } from "@/lib/react-query/ReactQueryProvider";
import { AuthProvider } from "@/lib/providers/AuthContext";
import { Toaster } from "react-hot-toast";

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <ReactQueryProvider>
      <AuthProvider>
        <Toaster position="top-center" />
        {children}
      </AuthProvider>
    </ReactQueryProvider>
  );
}
