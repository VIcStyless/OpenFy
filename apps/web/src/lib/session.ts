"use client";
import type { MeDTO } from "@openfy/shared";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { useApi } from "./api";
import { toast } from "./toast";

export function useMe() {
  const { data, isLoading, mutate } = useApi<{ user: MeDTO | null }>("me", { revalidateOnFocus: true });
  return { me: data?.user ?? null, loading: isLoading, mutate };
}

/** Returns a guard that redirects anonymous users to sign in before running an action. */
export function useRequireAuth() {
  const { me, loading, mutate } = useMe();
  const router = useRouter();
  return useCallback(
    <A extends unknown[]>(fn: (...args: A) => unknown, reason = "Sign in to do that") =>
      (...args: A) => {
        const prompt = () =>
          toast.info(reason, { action: { label: "Sign in", onClick: () => router.push(`/login?next=${encodeURIComponent(location.pathname)}`) } });
        if (me) return fn(...args);
        // Session still loading (e.g. right after navigation): wait for it instead of assuming anonymous.
        if (loading) {
          void mutate().then((d) => (d?.user ? fn(...args) : prompt()));
          return;
        }
        prompt();
      },
    [me, loading, mutate, router],
  );
}
