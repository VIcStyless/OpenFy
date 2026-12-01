"use client";
// SPDX-License-Identifier: AGPL-3.0-only
import { Check, Crown, Info } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, PageHeader, cn } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { useMe } from "@/lib/session";
import { toast } from "@/lib/toast";

type Plan = { id: string; name: string; priceMonthly: number; tagline: string; features: readonly string[] };

export default function PremiumPage() {
  const { me, mutate } = useMe();
  const router = useRouter();
  const { data, mutate: refresh } = useApi<{ plans: Plan[]; provider: string; currentPlan: string | null; subscription: { currentPeriodEnd: string } | null }>("subscription");
  const [busy, setBusy] = useState<string | null>(null);
  const choose = async (plan: string) => {
    if (!me) return router.push("/login?next=/premium");
    setBusy(plan);
    try { await api("subscription", { body: { plan } }); await Promise.all([mutate(), refresh()]); toast.success(plan === "FREE" ? "You're on the Free plan" : "Plan activated (demo — no payment taken)"); } catch (e) { toast.error(e); } finally { setBusy(null); }
  };
  return (
    <div className="space-y-8 pt-2">
      <PageHeader eyebrow="OpenFy Premium" title="Support open music">OpenFy is free software. Plans fund hosting and development — the core experience stays free.</PageHeader>
      {data && data.provider !== "demo" && (
        <div className="flex items-start gap-3 rounded-2xl bg-accent/10 p-4 text-sm"><Info className="mt-0.5 size-5 shrink-0 text-accent" /><p><b>Everything is free right now.</b> Paid plans aren&apos;t available yet on this server — every feature works on the Free plan. The plans below show what supporters will get once payments are set up.</p></div>
      )}
      {data?.provider === "demo" && (
        <div className="flex items-start gap-3 rounded-2xl bg-amber-400/10 p-4 text-sm"><Info className="mt-0.5 size-5 shrink-0 text-amber-300" /><p><b>Demo mode.</b> No payment provider is configured on this server, so choosing a plan activates it instantly and nothing is charged. Server operators can wire a provider later (see docs/ENVIRONMENT.md → PAYMENTS_PROVIDER).</p></div>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {(data?.plans ?? []).map((p) => {
          const current = data?.currentPlan === p.id || (!data?.currentPlan && p.id === "FREE" && !me);
          const featured = p.id === "PLUS";
          return (
            <div key={p.id} className={cn("hairline relative flex flex-col rounded-3xl p-6", featured ? "bg-gradient-to-b from-accent/25 to-card ring-1 ring-accent/50" : "bg-card")}>
              {featured && <Badge tone="accent" className="absolute right-4 top-4">Popular</Badge>}
              <p className="flex items-center gap-2 text-lg font-bold">{p.id !== "FREE" && <Crown className="size-4 text-accent" />}{p.name}</p>
              <p className="mt-1 text-sm text-muted">{p.tagline}</p>
              <p className="mt-5"><span className="text-4xl font-black">{p.priceMonthly ? `€${p.priceMonthly}` : "€0"}</span><span className="text-sm text-muted">/month</span></p>
              <ul className="my-6 flex-1 space-y-2.5 text-sm">{p.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-accent" />{f}</li>)}</ul>
              {data?.provider !== "demo" && p.id !== "FREE" && !current
                ? <Button variant="secondary" disabled>Coming soon</Button>
                : <Button variant={current ? "outline" : featured ? "primary" : "secondary"} disabled={current} loading={busy === p.id} onClick={() => void choose(p.id)}>{current ? "Current plan" : p.id === "FREE" ? "Switch to Free" : `Choose ${p.name}`}</Button>}
            </div>
          );
        })}
      </div>
      {data?.subscription && data.provider === "demo" && <p className="text-sm text-muted">Your demo subscription renews on {new Date(data.subscription.currentPeriodEnd).toLocaleDateString()}.</p>}
      <p className="text-xs text-muted">Honest note: plan perks are not gated in this release — every feature is available on Free. Plans currently act as a supporter badge.</p>
    </div>
  );
}
