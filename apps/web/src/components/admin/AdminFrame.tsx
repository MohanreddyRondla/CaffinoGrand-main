"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { ApiError } from "@/lib/api";
import { staffAuth, type StaffProfile } from "@/lib/auth";
import { AdminShell } from "./AdminShell";

/** Where each page puts its title, meta line and store status (portals into the persistent shell). */
export type AdminSlots = {
  title: HTMLElement | null;
  mobileTitle: HTMLElement | null;
  meta: HTMLElement | null;
  status: HTMLElement | null;
};

type FrameValue = { staff: StaffProfile; slots: AdminSlots };

const AdminFrameContext = createContext<FrameValue | null>(null);

export function useAdminFrame(): FrameValue | null {
  return useContext(AdminFrameContext);
}

const LOGIN_PATH = "/admin/login";

function sameStaff(a: StaffProfile | null, b: StaffProfile) {
  return !!a && JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The admin frame, mounted once by app/admin/layout.tsx so the sidebar and top bar stay on screen
 * while staff move between sections (no remount, no "Loading…" flash).
 *
 * Session handling is unchanged from the per-page gate it replaces: the staff session is checked
 * with GET /auth/staff/me on first load and again on every navigation. 401 → staff login (with
 * `next=`); a network or server failure shows a retry instead of logging the user out. Each page
 * still checks its own permission (AdminPage `requires`), and the API checks every request.
 * The staff login page itself renders without the frame.
 */
export function AdminFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const onLogin = pathname === LOGIN_PATH || pathname.startsWith(`${LOGIN_PATH}/`);
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const staffRef = useRef<StaffProfile | null>(null);
  const [slots, setSlots] = useState<AdminSlots>({ title: null, mobileTitle: null, meta: null, status: null });

  useEffect(() => {
    if (onLogin) {
      // Signed out (or about to sign in as someone else): forget the previous staff member, so the
      // next sign-in never shows the previous person's menu while the session loads.
      staffRef.current = null;
      const reset = window.setTimeout(() => setStaff(null), 0);
      return () => window.clearTimeout(reset);
    }
    let cancelled = false;
    staffAuth
      .me()
      .then((me) => {
        if (cancelled) return;
        setFailure(null);
        // Keep the same object when nothing changed, so pages (and their live connections) don't re-render.
        if (!sameStaff(staffRef.current, me)) {
          staffRef.current = me;
          setStaff(me);
        }
      })
      .catch((e: ApiError) => {
        if (cancelled) return;
        if (e.status === 401) {
          staffRef.current = null;
          const expired = e.code === "SESSION_EXPIRED" ? "expired=1&" : "";
          router.replace(`${LOGIN_PATH}?${expired}next=${encodeURIComponent(pathname)}`);
        } else if (e.status === 403) {
          router.replace("/unauthorized");
        } else if (!staffRef.current) {
          setFailure(e);
        }
        // A failed re-check while already signed in keeps the current screen; the page's own API calls report errors.
      });
    return () => {
      cancelled = true;
    };
  }, [onLogin, pathname, router, attempt]);

  // Stable ref callbacks, one per slot.
  const update = (key: keyof AdminSlots, el: HTMLElement | null) => setSlots((s) => (s[key] === el ? s : { ...s, [key]: el }));
  const titleRef = useCallback((el: HTMLElement | null) => update("title", el), []);
  const mobileTitleRef = useCallback((el: HTMLElement | null) => update("mobileTitle", el), []);
  const metaRef = useCallback((el: HTMLElement | null) => update("meta", el), []);
  const statusRef = useCallback((el: HTMLElement | null) => update("status", el), []);

  if (onLogin) return <>{children}</>;

  if (!staff) {
    if (failure) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-warm-white p-4">
          <EmptyState
            headingLevel={2}
            title="We could not load your account"
            description={failure.message}
            action={<Button variant="outline" onClick={() => { setFailure(null); setAttempt((n) => n + 1); }}>Try again</Button>}
          />
        </div>
      );
    }
    return <AdminShellSkeleton />;
  }

  return (
    <AdminFrameContext.Provider value={{ staff, slots }}>
      <AdminShell
        staff={staff}
        title={<span ref={titleRef} />}
        mobileTitle={<span ref={mobileTitleRef} />}
        meta={<span ref={metaRef} />}
        status={<span ref={statusRef} className="contents" />}
      >
        {children}
      </AdminShell>
    </AdminFrameContext.Provider>
  );
}

/** First-load placeholder with the shell's shape (sidebar, bars), so nothing jumps when it loads. */
export function AdminShellSkeleton() {
  return (
    <div className="flex min-h-dvh bg-warm-white" aria-busy="true">
      <p className="sr-only" role="status">Loading the admin dashboard…</p>
      <div className="sticky top-0 hidden h-dvh w-(--admin-sidebar-width) shrink-0 bg-brand-green-deep lg:block" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="h-appbar bg-brand-green-deep lg:hidden" />
        <div className="hidden h-topbar items-center border-b border-line bg-white px-8 lg:flex">
          <Skeleton className="h-7 w-48" />
        </div>
        <div className="flex flex-col gap-4 px-4 py-4 lg:px-8 lg:py-6">
          <Skeleton className="h-24" />
          <Skeleton className="h-64" />
        </div>
      </div>
    </div>
  );
}
