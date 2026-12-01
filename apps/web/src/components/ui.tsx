"use client";
// SPDX-License-Identifier: AGPL-3.0-only
// OpenFy UI primitives.

import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";
import Link from "next/link";
import { Children, forwardRef, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { getCover } from "@/lib/local-db";

export const cn = clsx;

type Variant = "primary" | "secondary" | "ghost" | "danger" | "outline";
const variants: Record<Variant, string> = {
  primary: "bg-accent text-accent-fg hover:brightness-110 shadow-[0_8px_30px_-8px_rgb(var(--ofy-glow)/0.6)]",
  secondary: "bg-white/10 text-fg hover:bg-white/15",
  ghost: "text-muted hover:text-fg hover:bg-white/5",
  danger: "bg-danger/15 text-danger hover:bg-danger/25",
  outline: "hairline text-fg hover:bg-white/5",
};

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg"; loading?: boolean; icon?: ReactNode }>(
  function Button({ variant = "secondary", size = "md", loading, icon, className, children, disabled, ...rest }, ref) {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          "inline-flex select-none items-center justify-center gap-2 rounded-full font-medium transition active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50",
          size === "sm" ? "h-8 px-3 text-xs" : size === "lg" ? "h-12 px-6 text-sm" : "h-10 px-4 text-sm",
          variants[variant],
          className,
        )}
        {...rest}
      >
        {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
        {children}
      </button>
    );
  },
);

export function IconButton({ label, active, className, children, size = "md", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean; size?: "sm" | "md" | "lg" }) {
  return (
    <button
      aria-label={label}
      title={label}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-full transition active:scale-90 disabled:opacity-40",
        size === "sm" ? "size-8" : size === "lg" ? "size-12" : "size-10",
        active ? "text-accent" : "text-muted hover:text-fg",
        "hover:bg-white/5",
        className,
      )}
      {...rest}
    >
      {children}
      {active && <span className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-accent" />}
    </button>
  );
}

/** Cover image. Supports `local-cover:<id>` for artwork embedded in local files. */
export function Cover({ src, alt, className, rounded = "rounded-lg", priority }: { src: string; alt: string; className?: string; rounded?: string; priority?: boolean }) {
  const [resolved, setResolved] = useState<string | null>(src.startsWith("local-cover:") ? null : src);
  useEffect(() => {
    if (!src.startsWith("local-cover:")) { setResolved(src); return; }
    let url: string | null = null;
    let alive = true;
    void getCover(src.slice("local-cover:".length)).then((b) => {
      if (!alive) return;
      url = b ? URL.createObjectURL(b) : null;
      setResolved(url ?? `/api/v1/art/album/${src}`);
    });
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [src]);
  return (
    <div className={cn(!/\b(absolute|fixed)\b/.test(className ?? "") && "relative", "overflow-hidden bg-card", rounded, className)}>
      {resolved && (
        // Covers are tiny SVGs or user-uploaded images served from our own origin.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={resolved}
          alt={alt}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          className="size-full object-cover"
          // YouTube's hqdefault thumbnails are 4:3 with letterbox bars: crop them so the
          // artwork reads as a square song cover.
          style={/^https:\/\/i\.ytimg\.com\/vi\/[^/]+\/hqdefault\.jpg$/.test(resolved) ? { transform: "scale(1.34)" } : undefined}
          // Third-party artwork (e.g. an Audius content node that is down): fall back to generated art.
          onError={() => { if (!resolved.startsWith("/api/v1/art/")) setResolved(`/api/v1/art/album/${encodeURIComponent((alt || src).slice(0, 60))}`); }}
        />
      )}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("shimmer rounded-lg bg-white/[0.06]", className)} />;
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-5 animate-spin text-muted", className)} />;
}

export function Empty({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-line px-6 py-14 text-center">
      {icon && <div className="grid size-12 place-items-center rounded-full bg-white/5 text-muted">{icon}</div>}
      <h3 className="text-base font-semibold">{title}</h3>
      {children && <p className="max-w-md text-sm text-muted">{children}</p>}
      {action}
    </div>
  );
}

export function Badge({ children, tone = "default", className }: { children: ReactNode; tone?: "default" | "accent" | "success" | "danger" | "warn"; className?: string }) {
  const tones = { default: "bg-white/8 text-muted", accent: "bg-accent/15 text-accent", success: "bg-success/15 text-success", danger: "bg-danger/15 text-danger", warn: "bg-amber-400/15 text-amber-300" };
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", tones[tone], className)}>{children}</span>;
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn("relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-40", checked ? "bg-accent" : "bg-white/15")}
    >
      <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-all", checked ? "left-[22px]" : "left-0.5")} />
    </button>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label?: string; hint?: string; error?: string }>(function Input({ label, hint, error, className, id, ...rest }, ref) {
  const fid = id ?? rest.name;
  return (
    <label className="block space-y-1.5" htmlFor={fid}>
      {label && <span className="text-xs font-medium text-muted">{label}</span>}
      <input
        ref={ref}
        id={fid}
        className={cn("h-11 w-full rounded-xl bg-white/[0.06] px-3.5 text-sm text-fg outline-none ring-1 ring-line transition placeholder:text-muted/70 focus:bg-white/[0.08] focus:ring-accent", error && "ring-danger", className)}
        {...rest}
      />
      {error ? <span className="text-xs text-danger">{error}</span> : hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </label>
  );
});

export function Textarea({ label, className, ...rest }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string }) {
  return (
    <label className="block space-y-1.5">
      {label && <span className="text-xs font-medium text-muted">{label}</span>}
      <textarea className={cn("min-h-24 w-full rounded-xl bg-white/[0.06] p-3.5 text-sm text-fg outline-none ring-1 ring-line placeholder:text-muted/70 focus:ring-accent", className)} {...rest} />
    </label>
  );
}

export function Select({ label, className, children, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string }) {
  return (
    <label className="block space-y-1.5">
      {label && <span className="text-xs font-medium text-muted">{label}</span>}
      <select className={cn("h-11 w-full rounded-xl bg-white/[0.06] px-3 text-sm text-fg outline-none ring-1 ring-line focus:ring-accent [&>option]:bg-surface", className)} {...rest}>
        {children}
      </select>
    </label>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div role="tablist" className={cn("no-scrollbar flex gap-1.5 overflow-x-auto", className)}>
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn("relative h-9 shrink-0 rounded-full px-4 text-sm font-medium transition", value === t.id ? "text-accent-fg" : "bg-white/[0.06] text-fg/80 hover:bg-white/10")}
        >
          {value === t.id && <motion.span layoutId={`tab-${tabs.map((x) => x.id).join("")}`} className="absolute inset-0 rounded-full bg-fg" transition={{ type: "spring", bounce: 0.2, duration: 0.4 }} />}
          <span className="relative">{t.label}{t.count != null && <span className="ml-1.5 opacity-60">{t.count}</span>}</span>
        </button>
      ))}
    </div>
  );
}

export function Dialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.activeElement as HTMLElement | null;
    setTimeout(() => ref.current?.querySelector<HTMLElement>("input,button,select,textarea")?.focus(), 50);
    return () => { window.removeEventListener("keydown", onKey); prev?.focus?.(); };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[80] grid place-items-end bg-black/60 backdrop-blur-sm sm:place-items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ y: 30, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 20, opacity: 0 }}
            transition={{ type: "spring", bounce: 0.15, duration: 0.35 }}
            className={cn("hairline max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl bg-surface p-5 shadow-2xl sm:rounded-3xl sm:p-6", wide ? "sm:max-w-2xl" : "sm:max-w-md")}
          >
            <div className="mb-4 flex items-center justify-between gap-4">
              <h2 className="text-lg font-semibold">{title}</h2>
              <IconButton label="Close" size="sm" onClick={onClose}><X className="size-4" /></IconButton>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Section({ title, subtitle, href, children, action, className }: { title: string; subtitle?: string; href?: string; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -40px 0px" }}
      transition={{ type: "spring", bounce: 0.15, duration: 0.6 }}
      className={cn("space-y-4", className)}
    >
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          {subtitle && <p className="text-xs font-medium uppercase tracking-wider text-muted">{subtitle}</p>}
          <h2 className="truncate text-xl font-bold tracking-tight sm:text-2xl">{href ? <Link href={href} className="hover:underline">{title}</Link> : title}</h2>
        </div>
        {action ?? (href && <Link href={href} className="shrink-0 text-xs font-semibold text-muted hover:text-fg">Show all</Link>)}
      </div>
      {children}
    </motion.section>
  );
}

/** Horizontally scrolling row with arrow buttons on desktop. */
export function Shelf({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (dir: number) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <div className="group/shelf relative">
      <div ref={ref} className={cn("no-scrollbar -mx-4 flex snap-x gap-4 overflow-x-auto scroll-smooth scroll-px-4 px-4 pb-2 sm:-mx-6 sm:scroll-px-6 sm:px-6", className)}>
        {Children.map(children, (child, i) => child != null && child !== false && (
          <div className="shrink-0 animate-rise" style={{ animationDelay: `${Math.min(i, 10) * 45}ms` }}>{child}</div>
        ))}
      </div>
      <button aria-label="Scroll left" onClick={() => scroll(-1)} className="glass hairline absolute -left-3 top-[35%] hidden size-9 place-items-center rounded-full opacity-0 transition group-hover/shelf:opacity-100 md:grid"><ChevronLeft className="size-4" /></button>
      <button aria-label="Scroll right" onClick={() => scroll(1)} className="glass hairline absolute -right-3 top-[35%] hidden size-9 place-items-center rounded-full opacity-0 transition group-hover/shelf:opacity-100 md:grid"><ChevronRight className="size-4" /></button>
    </div>
  );
}

export function PageHeader({ eyebrow, title, children, actions }: { eyebrow?: string; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-col gap-4 pb-2 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1">
        {eyebrow && <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">{eyebrow}</p>}
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">{title}</h1>
        {children && <div className="text-sm text-muted">{children}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <Empty title="Couldn't load this" action={retry && <Button size="sm" onClick={retry}>Try again</Button>}>
      {error instanceof Error ? error.message : "Something went wrong."}
    </Empty>
  );
}
