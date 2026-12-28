"use client";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef } from "react";
import { Splash } from "@/components/brand/splash";
import { Button } from "@/components/ui/button";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { GlobalSearch } from "@/features/search/search";
import { ApiError, useMe } from "@/lib/api";
import { PreferencesSync } from "@/lib/preferences";
import { signOutAndLeave } from "@/lib/sign-out";
import { AppHeader } from "./app-header";
import { AppSidebar } from "./app-sidebar";
import { CurrentPathProvider, useCurrentPath } from "./current-path";
import { QuickLog } from "./quick-log";
import { TabBar } from "./tab-bar";
import { WorkspaceProvider } from "./workspace-context";

/** Each page eases in when you arrive on it, so moving around feels connected instead of a hard cut. */
function PageEnter({ children }: { children: ReactNode }) {
  const top = useCurrentPath().split("/")[1] ?? "";
  // The path arrives one effect after the first paint (current-path.tsx). Counting that as a page change would
  // rebuild the page a moment after it opened and drop anything already clicked, so the first page keeps one key.
  const first = useRef<string | null>(null);
  if (first.current === null && top) first.current = top;
  const key = !top || top === first.current ? "first" : top;
  return (
    <div
      key={key}
      className="fade-in-0 slide-in-from-bottom-1 animate-in duration-300 ease-out motion-reduce:animate-none"
    >
      {children}
    </div>
  );
}

/** Always renders the page; parts that need the account show skeletons until it loads. */
export function AppShell({ children }: { children: ReactNode }) {
  const me = useMe();
  const expired = me.error instanceof ApiError && me.error.status === 401;
  const router = useRouter();
  // A brand-new account answers a few questions first (finished or skipped, it never comes back).
  const needsWelcome = me.data ? !me.data.preferences.onboarded : false;
  useEffect(() => {
    if (needsWelcome) router.replace("/welcome");
  }, [needsWelcome, router]);
  useEffect(() => {
    // The cookie exists but the session is gone (expired or revoked): clear it and sign in again.
    if (expired) signOutAndLeave();
  }, [expired]);
  if (expired) return null;
  if (me.isError)
    return (
      <div className="grid min-h-svh place-items-center p-6 text-center">
        <div className="grid gap-3">
          <p className="font-medium">We couldn't load your account.</p>
          <p className="text-muted-foreground text-sm">{me.error.message}</p>
          <Button variant="outline" onClick={() => me.refetch()}>
            Try again
          </Button>
        </div>
      </div>
    );
  return (
    <CurrentPathProvider>
      <Splash />
      <WorkspaceProvider workspaces={me.data?.workspaces ?? []}>
        <SidebarProvider>
          <AppSidebar user={me.data?.user} />
          <SidebarInset>
            <AppHeader />
            {/* A page that marks itself data-bleed (Notes, Diary) fills the area edge to edge; on a phone it keeps
                the room under it for the tab bar. */}
            <main className="flex-1 px-4 pt-5 pb-[calc(6rem+env(safe-area-inset-bottom))] has-[[data-bleed]]:px-0 has-[[data-bleed]]:pt-0 md:px-8 md:pt-8 md:pb-8 lg:pt-10 md:has-[[data-bleed]]:p-0">
              <PageEnter>{children}</PageEnter>
            </main>
            <TabBar />
            <QuickLog />
            <GlobalSearch />
            <PreferencesSync />
          </SidebarInset>
        </SidebarProvider>
      </WorkspaceProvider>
    </CurrentPathProvider>
  );
}
