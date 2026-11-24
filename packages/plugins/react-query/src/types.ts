// The parts of React Query the plugin reads. They are the same in `react-query` 3 and
// `@tanstack/react-query` 4 and 5; where the versions differ (v3 has no `fetchStatus`) the
// optional fields below are the ones that may be missing.

export interface ObserverLike {
  options?: { enabled?: unknown };
}

export interface QueryStateLike {
  status: string;
  fetchStatus?: string;
  isFetching?: boolean;
  dataUpdatedAt: number;
  errorUpdatedAt: number;
  isInvalidated: boolean;
  error: unknown;
}

export interface QueryLike {
  queryKey: unknown;
  queryHash: string;
  state: QueryStateLike;
  options?: { queryFn?: unknown };
  observers?: ObserverLike[];
  isStale?: () => boolean;
  isActive?: () => boolean;
}

export interface QueryCacheLike {
  getAll: () => QueryLike[];
  subscribe: (listener: (event: unknown) => void) => () => void;
  onFocus?: () => void;
  onOnline?: () => void;
}

export interface MutationLike {
  mutationId: number;
  options?: { mutationKey?: unknown };
  state: {
    status: string;
    variables?: unknown;
    error: unknown;
    submittedAt?: number;
  };
}

export interface MutationCacheLike {
  getAll: () => MutationLike[];
  subscribe: (listener: (event: unknown) => void) => () => void;
}

export interface QueryClientLike {
  getQueryCache: () => QueryCacheLike;
  getMutationCache: () => MutationCacheLike;
  getDefaultOptions?: () => { queries?: { queryFn?: unknown } };
  refetchQueries: (filters: object, options?: object) => Promise<unknown>;
  invalidateQueries: (filters: object, options?: object) => Promise<unknown>;
}
