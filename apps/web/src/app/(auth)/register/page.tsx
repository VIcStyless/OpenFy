"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Logo } from "@/components/shell";
import { Button, Input } from "@/components/ui";
import { mutate } from "swr";
import { api } from "@/lib/api";

function RegisterForm() {
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [f, setF] = useState({ email: "", username: "", displayName: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("auth/register", { body: f });
      await mutate("/api/v1/me"); // drop the cached anonymous session
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Logo className="lg:hidden" />
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">Create your account</h1>
        <p className="text-sm text-muted">Free forever. No credit card, no tracking ads.</p>
      </div>
      <Input label="Email" type="email" name="email" autoComplete="email" value={f.email} onChange={set("email")} required />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Username" name="username" autoComplete="username" pattern="[A-Za-z0-9_]{3,24}" title="3–24 letters, numbers or underscores" value={f.username} onChange={set("username")} required />
        <Input label="Display name" name="displayName" autoComplete="nickname" value={f.displayName} onChange={set("displayName")} required maxLength={48} />
      </div>
      <Input label="Password" type="password" name="password" autoComplete="new-password" minLength={10} hint="At least 10 characters." value={f.password} onChange={set("password")} required />
      {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>Create account</Button>
      <p className="text-center text-sm text-muted">Already have an account? <Link href="/login" className="font-semibold text-fg hover:underline">Sign in</Link></p>
    </form>
  );
}

export default function RegisterPage() {
  return <Suspense><RegisterForm /></Suspense>;
}
