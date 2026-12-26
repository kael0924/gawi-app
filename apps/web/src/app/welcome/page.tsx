"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { OnboardingFlow } from "@/features/onboarding/onboarding-flow";
import { ApiError, useMe } from "@/lib/api";

export default function WelcomePage() {
  const me = useMe();
  const router = useRouter();
  const done = me.data?.preferences.onboarded;
  const signedOut = me.error instanceof ApiError && me.error.status === 401;
  useEffect(() => {
    if (done) router.replace("/today");
    if (signedOut) router.replace("/sign-in");
  }, [done, signedOut, router]);
  if (!me.data || done)
    return <Skeleton className="h-[640px] w-full max-w-[1180px] rounded-2xl" aria-label="Loading" />;
  return <OnboardingFlow />;
}
