function normalizeFilters(filters: Record<string, unknown>): string {
  return JSON.stringify(filters, Object.keys(filters).sort());
}

export const queryKeys = {
  sites: {
    all: ["sites"] as const,
    lists: {
      root: () => [...queryKeys.sites.all, "list"] as const,
      filtered: (
        filters: {
          page?: number;
          search?: string;
          site_id?: string;
          owner_id?: string;
        },
        scope: string | null = null
      ) => [...queryKeys.sites.lists.root(), normalizeFilters(filters), scope] as const,
    },
    detailRoot: () => [...queryKeys.sites.all, "byId"] as const,
    detail: (id: string) => [...queryKeys.sites.detailRoot(), id] as const,
  },

  feedback: {
    all: ["feedback"] as const,
    lists: {
      root: () => [...queryKeys.feedback.all, "list"] as const,
      filtered: (
        filters: {
          page?: number;
          search?: string;
          site_id?: string;
          owner_id?: string;
        },
        scope: string | null = null
      ) => [...queryKeys.feedback.lists.root(), normalizeFilters(filters), scope] as const,
    },
    detailRoot: (id: string) => [...queryKeys.feedback.all, "byId", id] as const,
    detail: (id: string, scope: string | null = null) =>
      [...queryKeys.feedback.detailRoot(id), scope] as const,
  },

  users: {
    all: ["user"] as const,
    lists: {
      root: () => [...queryKeys.users.all, "list"] as const,
      filtered: (filters: { page?: number; search?: string }, scope: string) =>
        [...queryKeys.users.lists.root(), normalizeFilters(filters), scope] as const,
    },
    detail: (id: string) => [...queryKeys.users.all, "byId", id] as const,
  },
};
