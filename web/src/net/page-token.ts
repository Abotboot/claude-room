export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export interface PageToken {
  /** The per-launch token, fetched once from the same-origin bootstrap; null if refused. */
  get(): Promise<string | null>;
  /** Forget it (the server said 403): the next call fetches it again. */
  reset(): void;
}

/** The token lives in memory only: never in storage or the URL. */
export function createPageToken(fetchFn: FetchFn): PageToken {
  let token: string | null = null;
  return {
    async get() {
      if (token) return token;
      const res = await fetchFn('/api/bootstrap', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { token?: unknown };
      token = typeof body.token === 'string' ? body.token : null;
      return token;
    },
    reset() {
      token = null;
    },
  };
}
