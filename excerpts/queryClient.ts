import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000, // 30s fresh window avoids redundant refetches across tab switches
      gcTime: 5 * 60_000, // Keep cached data for 5 min
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

export const queryKeys = {
  matters: ['matters'] as const,
  matter: (id: string) => ['matters', id] as const,
  documents: (matterId?: number) =>
    matterId ? (['documents', matterId] as const) : (['documents'] as const),
  organizations: ['organizations'] as const,
};
