"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { ApiError } from "@/lib/api";

type Props<T> = {
  load: () => Promise<T>;
  loginPath: string;
  children: (data: T) => ReactNode;
};

/**
 * Loads the signed-in user and renders children, or sends the visitor to login (401, with
 * `next=` so they come back here) or to the unauthorized page (403). A network failure or server
 * error is not treated as "logged out": it shows an error with a retry button instead.
 * This is only a convenience for the UI: the API enforces every rule.
 */
export function SessionGate<T>({ load, loginPath, children }: Props<T>) {
  const router = useRouter();
  const pathname = usePathname();
  const [data, setData] = useState<T | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((d) => {
        if (cancelled) return;
        setFailure(null);
        setData(d);
      })
      .catch((e: ApiError) => {
        if (cancelled) return;
        if (e.status === 403) {
          router.replace("/unauthorized");
        } else if (e.status === 401) {
          const expired = e.code === "SESSION_EXPIRED" ? "expired=1&" : "";
          router.replace(`${loginPath}?${expired}next=${encodeURIComponent(pathname)}`);
        } else {
          setFailure(e);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [load, loginPath, pathname, router, attempt]);

  const retry = useCallback(() => {
    setFailure(null);
    setAttempt((n) => n + 1);
  }, []);

  if (failure && !data) {
    return (
      <EmptyState
        title="We could not load your account"
        description={failure.message}
        action={<Button variant="outline" onClick={retry}>Try again</Button>}
      />
    );
  }
  if (!data) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6 md:py-10" aria-busy="true">
        <p className="sr-only" role="status">Loading…</p>
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-32 rounded-xl" />
        <Skeleton className="h-48 rounded-xl" />
      </div>
    );
  }
  return <>{children(data)}</>;
}
