"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { isApiError } from "@/lib/errors/api-error";
import { ToastProvider } from "@/components/ui/Toast";
import { useKeyboardInset } from "@/lib/useKeyboardInset";

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        // Never retry what will not change by retrying (auth, permissions, validation, not found).
        retry: (count, error) => {
          if (isApiError(error) && error.status > 0 && error.status < 500 && error.status !== 429) return false;
          return count < 2;
        },
      },
      mutations: { retry: false },
    },
  });
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(makeClient);
  useKeyboardInset();
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}
