"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Logo } from "@/components/shell";
import { Button, Input } from "@/components/ui";
import { mutate } from "swr";
import { api } from "@/lib/api";

function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("auth/login", { body: { identifier, password } });
      await mutate("/api/v1/me"); // drop the cached anonymous session
      router.replace(safeNext);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-5">
      <Logo className="lg:hidden" />
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">Welcome back</h1>
        <p className="text-sm text-muted">Sign in to your OpenFy account.</p>
      </div>
      <Input label="Email or username" name="identifier" autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
      <Input label="Password" name="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>Sign in</Button>
      <p className="text-center text-sm text-muted">New to OpenFy? <Link href={`/register${next ? `?next=${encodeURIComponent(safeNext)}` : ""}`} className="font-semibold text-fg hover:underline">Create an account</Link></p>
      <p className="text-center text-xs text-muted"><Link href="/" className="hover:text-fg">Continue browsing without an account →</Link></p>
    </form>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
