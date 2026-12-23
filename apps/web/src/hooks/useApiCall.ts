"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";

type State<T> = { data: T | null; error: ApiError | null; loading: boolean };

/**
 * Loading / error / data state for an API call.
 * - `useApiCall(fn)` runs on demand: `const { run, loading, error } = useApiCall(customerAuth.logout)`.
 * - `useApiQuery(fn)` runs on mount and when `fn` changes (wrap fn in useCallback).
 * Results of a call that finishes after the component unmounts are ignored.
 */
export function useApiCall<A extends unknown[], T>(fn: (...args: A) => Promise<T>) {
  const [state, setState] = useState<State<T>>({ data: null, error: null, loading: false });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(
    async (...args: A): Promise<T | undefined> => {
      setState((s) => ({ ...s, loading: true, error: null }));
      try {
        const data = await fn(...args);
        if (mounted.current) setState({ data, error: null, loading: false });
        return data;
      } catch (e) {
        const error = e instanceof ApiError ? e : new ApiError(0, "UNKNOWN", "Something went wrong. Please try again.");
        if (mounted.current) setState((s) => ({ ...s, error, loading: false }));
        return undefined;
      }
    },
    [fn],
  );

  return { ...state, run };
}

export function useApiQuery<T>(fn: () => Promise<T>) {
  const call = useApiCall(fn);
  const { run } = call;
  useEffect(() => {
    void run();
  }, [run]);
  // `loading` = nothing to show yet (skeleton). A reload keeps the current data on screen and only
  // sets `refreshing`, so lists do not flash empty after an edit.
  const hasData = call.data !== null;
  return {
    ...call,
    loading: !hasData && (call.loading || call.error === null),
    refreshing: hasData && call.loading,
    reload: run,
  };
}
