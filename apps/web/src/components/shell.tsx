"use client";
// SPDX-License-Identifier: AGPL-3.0-only

import { APP_VERSION, REPO_URL, TAGLINE, timeAgo, type PlaylistDTO } from "@openfy/shared";
import {
  BarChart3, Bell, Cloud, Command, Globe2, ChevronDown, ChevronLeft, ChevronRight, FileUp, Flame, Folder, FolderOpen, Compass, Crown, HardDrive, Heart, Home, Library, Link2, ListMusic, LogIn, LogOut, Pin, Plus, Radio, Search, Settings,
  Shield, Sparkles, Users,
} from "lucide-react";
import { motion } from "framer-motion";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { api, useApi } from "@/lib/api";
import { usePlayer } from "@/lib/player";
import { useMe } from "@/lib/session";
import { toast } from "@/lib/toast";
import { Menu } from "./music";
import { useAssistantInfo } from "@/lib/assistant-info";
import { EmbedTile } from "./embed-dock";
import dynamic from "next/dynamic";
import { InstallAppButton } from "./pwa";

// Loaded when first opened: most visits never import a playlist.
const ImportDialog = dynamic(() => import("./playlist-tools").then((m) => m.ImportDialog), { ssr: false });
import { Cover, IconButton, cn } from "./ui";

const NAV = [
  { href: "/", label: "Home", icon: Home },
  { href: "/search", label: "Search", icon: Search },
  { href: "/discover", label: "Discover", icon: Flame },
  { href: "/world", label: "World catalog", icon: Globe2 },
  { href: "/soundcloud", label: "SoundCloud", icon: Cloud },
  { href: "/explore", label: "OpenFy catalog", icon: Compass },
  { href: "/radio", label: "Radio", icon: Radio },
  { href: "/ai", label: "AI DJ", icon: Sparkles },
  { href: "/community", label: "Rooms & community", icon: Users },
];
const YOURS = [
  { href: "/library", label: "Library", icon: Library },
  { href: "/playlists", label: "Playlists", icon: ListMusic },
  { href: "/stats", label: "Stats", icon: BarChart3 },
  { href: "/local", label: "Local files", icon: HardDrive },
  { href: "/sources", label: "Links", icon: Link2 },
];

/** A compact link to a library view (the sidebar keeps its height for playlists). */
function LibraryChip({ href, label, icon: Icon }: { href: string; label: string; icon: typeof Home }) {
  const path = usePathname();
  const active = path === href || path.startsWith(href + "/");
  return (
    <Link href={href} aria-current={active ? "page" : undefined} title={href === "/sources" ? "YouTube & SoundCloud links" : label}
      className={cn("inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition", active ? "bg-fg text-bg" : "bg-white/[0.06] text-fg/80 hover:bg-white/[0.12] hover:text-fg")}>
      <Icon className="size-3.5" />{label}
    </Link>
  );
}

/** The OpenFy mark: a violet disc with three signal arcs. `gid` must be unique per mounted mark. */
export function LogoMark({ className, gid = "ofy-mark", live }: { className?: string; gid?: string; live?: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className={cn("ofy-mark shrink-0", live && "is-live", className)} aria-hidden>
      <defs>
        <linearGradient id={gid} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#A973FC" />
          <stop offset="1" stopColor="#975CF6" />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="50" fill={`url(#${gid})`} />
      <g fill="none" stroke="#fff" strokeLinecap="round">
        <path className="ofy-arc" style={{ ["--i" as string]: 2 }} d="M19 36.5C36 29.5 64 27.5 84 44.5" strokeWidth="10.2" />
        <path className="ofy-arc" style={{ ["--i" as string]: 1 }} d="M22.5 53.5C40 46 61 46.5 77.5 59" strokeWidth="8.8" />
        <path className="ofy-arc" style={{ ["--i" as string]: 0 }} d="M26 68C40 62.5 56 63 69.5 73.5" strokeWidth="7.6" />
      </g>
    </svg>
  );
}

export function Logo({ className, gid = "ofy-logo" }: { className?: string; gid?: string }) {
  const playing = usePlayer((s) => s.status === "playing");
  return (
    <Link href="/" className={cn("flex items-center gap-2.5", className)} aria-label="OpenFy home">
      <LogoMark gid={gid} live={playing} className="size-8" />
      <span className="text-lg font-black tracking-tight">OpenFy</span>
    </Link>
  );
}

function NavItem({ href, label, icon: Icon, collapsed }: { href: string; label: string; icon: typeof Home; collapsed?: boolean }) {
  const path = usePathname();
  const active = href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
  return (
    <Link
      href={href}
      title={label}
      className={cn("group relative isolate flex h-9 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors", active ? "text-fg" : "text-muted hover:bg-white/[0.04] hover:text-fg")}
    >
      {active && <motion.span layoutId="nav-active" aria-hidden className="absolute inset-0 -z-10 rounded-xl bg-white/[0.08]" transition={{ type: "spring", bounce: 0.2, duration: 0.45 }}><span className={cn("absolute inset-y-2 left-0 w-[3px] rounded-full", href === "/soundcloud" ? "bg-[#ff5500]" : "bg-accent")} /></motion.span>}
      <Icon className={cn("size-[18px] shrink-0 transition-transform duration-300 group-hover:scale-110", active && (href === "/soundcloud" ? "text-[#ff7a33]" : "text-accent"))} />
      {!collapsed && <span className="truncate">{label}</span>}
    </Link>
  );
}

function PlaylistLink({ p, nested, pinned }: { p: PlaylistDTO; nested?: boolean; pinned?: boolean }) {
  const path = usePathname();
  return (
    <Link href={`/playlist/${p.id}`} aria-current={path === `/playlist/${p.id}` ? "page" : undefined}
      className={cn("flex items-center gap-3 rounded-xl p-2 text-sm hover:bg-white/[0.04] aria-[current=page]:bg-white/[0.06]", nested && "pl-5")}>
      <Cover src={p.coverUrl} alt="" className="size-9 shrink-0" rounded="rounded-lg" />
      <span className="min-w-0"><span className="block truncate font-medium">{p.title}</span><span className="flex items-center gap-1 truncate text-xs text-muted">{pinned && <Pin className="size-3 text-accent" aria-label="Pinned" />}{p.isSmart ? "Smart playlist" : `${p.trackCount} tracks`}</span></span>
    </Link>
  );
}

/** The user's playlists: loose ones first, then folders (collapsible, remembered on this device). */
function PlaylistTree({ items, pinned = [] }: { items: PlaylistDTO[]; pinned?: string[] }) {
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try { setClosed(JSON.parse(localStorage.getItem("openfy:closed-folders") ?? "{}")); } catch { /* storage unavailable */ }
  }, []);
  const toggle = (f: string) => setClosed((c) => {
    const next = { ...c, [f]: !c[f] };
    try { localStorage.setItem("openfy:closed-folders", JSON.stringify(next)); } catch { /* storage unavailable */ }
    return next;
  });
  const folders = new Map<string, PlaylistDTO[]>();
  for (const p of items) if (p.folder) folders.set(p.folder, [...(folders.get(p.folder) ?? []), p]);
  return (
    <>
      {pinned.map((id) => items.find((p) => p.id === id)).filter((p): p is PlaylistDTO => !!p).map((p) => <PlaylistLink key={`pin-${p.id}`} p={p} pinned />)}
      {items.filter((p) => !p.folder && !pinned.includes(p.id)).map((p) => <PlaylistLink key={p.id} p={p} />)}
      {[...folders.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([f, list]) => (
        <div key={f}>
          <button onClick={() => toggle(f)} aria-expanded={!closed[f]} className="flex w-full items-center gap-3 rounded-xl p-2 text-left text-sm hover:bg-white/[0.04]">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/[0.06]">{closed[f] ? <Folder className="size-4" /> : <FolderOpen className="size-4" />}</span>
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{f}</span><span className="block text-xs text-muted">{list.length} playlist{list.length === 1 ? "" : "s"}</span></span>
            <ChevronDown className={cn("size-4 text-muted transition-transform", closed[f] && "-rotate-90")} />
          </button>
          {!closed[f] && list.map((p) => <PlaylistLink key={p.id} p={p} nested />)}
        </div>
      ))}
    </>
  );
}

export function Sidebar() {
  const { me } = useMe();
  const [importing, setImporting] = useState(false);
  const { data } = useApi<{ items: PlaylistDTO[] }>(me ? "playlists" : null);
  const router = useRouter();
  const create = async () => {
    try {
      const { playlist } = await api<{ playlist: PlaylistDTO }>("playlists", { body: { title: `My Playlist #${(data?.items.length ?? 0) + 1}` } });
      router.push(`/playlist/${playlist.id}?edit=1`);
    } catch (e) { toast.error(e); }
  };
  return (
    <aside className="hidden w-64 shrink-0 flex-col gap-2 p-2 lg:flex">
      <div className="glass hairline rounded-2xl px-3 py-3.5">
        <Logo className="px-2 pb-3" gid="ofy-logo-sidebar" />
        <nav aria-label="Main" className="space-y-0.5">{NAV.map((n) => <NavItem key={n.href} {...n} />)}</nav>
      </div>
      <div className="glass hairline flex min-h-0 flex-1 flex-col rounded-2xl px-3 py-3">
        <div className="flex items-center justify-between px-2">
          <Link href="/library" className="group flex items-center gap-2.5 text-sm font-semibold text-muted transition hover:text-fg"><Library className="size-[18px] transition group-hover:scale-110" />Your Library</Link>
          {me && (
            <span className="flex">
              <IconButton label="Import playlist" size="sm" onClick={() => setImporting(true)}><FileUp className="size-4" /></IconButton>
              <IconButton label="Create playlist" size="sm" onClick={create}><Plus className="size-4" /></IconButton>
            </span>
          )}
        </div>
        <nav aria-label="Your music" className="mt-2 flex flex-wrap gap-1.5 px-1">
          {YOURS.filter((n) => n.href !== "/library").map(({ href, label, icon: Icon }) => (
            <LibraryChip key={href} href={href} label={label} icon={Icon} />
          ))}
        </nav>
        {importing && <ImportDialog open onClose={() => setImporting(false)} />}
        <div className="mt-1 min-h-0 flex-1 space-y-0.5 overflow-y-auto">
          {me ? (
            <>
              <Link href="/library?tab=liked" className="flex items-center gap-3 rounded-xl p-2 text-sm hover:bg-white/[0.04]">
                <span className="grid size-9 place-items-center rounded-lg bg-gradient-to-br from-accent to-accent-2"><Heart className="size-4 fill-accent-fg text-accent-fg" /></span>
                <span className="font-medium">Liked Songs</span>
              </Link>
              {data && <PlaylistTree items={data.items} pinned={me.settings.pinnedPlaylists ?? []} />}
            </>
          ) : (
            <div className="space-y-3 rounded-xl bg-white/[0.04] p-4 text-sm">
              <p className="font-semibold">Build your library</p>
              <p className="text-muted">Sign in to like songs, make playlists and get recommendations tuned to you.</p>
              <Link href="/login" className="inline-flex h-8 items-center rounded-full bg-fg px-4 text-xs font-semibold text-bg">Sign in</Link>
            </div>
          )}
        </div>
        <div className="mt-2 border-t border-line pt-2">
          <InstallAppButton />
          <NavItem href="/premium" label="Premium" icon={Crown} />
        </div>
      </div>
      <EmbedTile />
    </aside>
  );
}

function Notifications() {
  const { data, mutate } = useApi<{ unread: number; items: { id: string; type: string; data: Record<string, string>; read: boolean; createdAt: string }[] }>("notifications", { refreshInterval: 60_000 });
  const [open, setOpen] = useState(false);
  const text = (n: { type: string; data: Record<string, string> }) =>
    n.type === "follow" ? `${n.data.displayName} started following you`
      : n.type === "release" ? `New release: ${n.data.title} by ${n.data.artist}`
      : n.type === "battle" ? `Battle update: ${n.data.title}`
      : n.type === "upload" ? `Your upload "${n.data.name}" was ${n.data.decision === "publish" ? "published" : "rejected"}${n.data.note ? ` — ${n.data.note}` : ""}`
      : "Notification";
  return (
    <div className="relative">
      <IconButton label="Notifications" onClick={() => { setOpen(!open); if (!open && data?.unread) void api("notifications", { method: "POST" }).then(() => mutate()); }}>
        <Bell className="size-[18px]" />
        {!!data?.unread && <span className="absolute right-2 top-2 size-2 rounded-full bg-accent ring-2 ring-bg" />}
      </IconButton>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="hairline absolute right-0 z-50 mt-2 w-80 rounded-2xl bg-elevated p-2 shadow-2xl">
            <p className="px-3 py-2 text-sm font-semibold">Notifications</p>
            {!data?.items.length && <p className="px-3 pb-4 text-sm text-muted">You&apos;re all caught up.</p>}
            <div className="max-h-96 overflow-y-auto">
              {data?.items.map((n) => (
                <div key={n.id} className={cn("rounded-xl px-3 py-2.5 text-sm", !n.read && "bg-accent/10")}>
                  <p>{text(n)}</p>
                  <p className="text-xs text-muted">{timeAgo(n.createdAt)}</p>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function TopBar() {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const { me, mutate } = useMe();
  const [q, setQ] = useState(params.get("q") ?? "");
  useEffect(() => { if (path === "/search") setQ(params.get("q") ?? ""); }, [path, params]);
  // Once the page scrolls under it, the bar gets a solid backdrop so content doesn't show through.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const main = document.getElementById("main");
    if (!main) return;
    const on = () => setScrolled(main.scrollTop > 8);
    on();
    main.addEventListener("scroll", on, { passive: true });
    return () => main.removeEventListener("scroll", on);
  }, [path]);
  useEffect(() => {
    if (path !== "/search" || q === (params.get("q") ?? "")) return;
    // Keep the other parameters (the results tab) while the query changes.
    const t = setTimeout(() => {
      const next = new URLSearchParams(params.toString());
      if (q) next.set("q", q); else { next.delete("q"); next.delete("tab"); }
      router.replace(next.size ? `/search?${next}` : "/search");
    }, 250);
    return () => clearTimeout(t);
  }, [q, path, router, params]);
  const logout = async () => {
    await api("auth/logout", { method: "POST" }).catch(() => undefined);
    await mutate({ user: null }, { revalidate: true });
    router.push("/");
    toast.info("Signed out");
  };
  return (
    <header className={cn("sticky top-0 z-30 flex h-16 items-center gap-2 px-4 transition-[background-color,box-shadow,backdrop-filter] duration-300 sm:px-6", scrolled && "bg-surface/80 shadow-[0_1px_0_var(--ofy-line)] backdrop-blur-xl")}>
      <div className="hidden gap-1 md:flex">
        <IconButton label="Back" size="sm" className="bg-white/[0.07]" onClick={() => router.back()}><ChevronLeft className="size-4" /></IconButton>
        <IconButton label="Forward" size="sm" className="bg-white/[0.07]" onClick={() => router.forward()}><ChevronRight className="size-4" /></IconButton>
      </div>
      <Logo className="lg:hidden" />
      <form
        role="search"
        className="relative ml-auto hidden max-w-md flex-1 sm:block md:ml-2"
        onSubmit={(e) => { e.preventDefault(); router.push(`/search?q=${encodeURIComponent(q)}`); }}
      >
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <input
          id="global-search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => path !== "/search" && router.push(`/search${q ? `?q=${encodeURIComponent(q)}` : ""}`)}
          placeholder="Search songs, artists, albums, people…"
          aria-label="Search"
          className="h-10 w-full rounded-full bg-white/[0.07] pl-10 pr-12 text-sm outline-none ring-1 ring-line transition placeholder:text-muted focus:bg-white/10 focus:ring-accent"
        />
        <kbd className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded border border-line px-1.5 text-[10px] text-muted">/</kbd>
      </form>
      <IconButton label="Command palette (Ctrl+K)" size="sm" className="hidden bg-white/[0.07] md:inline-flex" onClick={() => window.dispatchEvent(new Event("openfy:command-palette"))}><Command className="size-4" /></IconButton>
      <div className="ml-auto flex items-center gap-1 sm:ml-2">
        {me ? (
          <>
            {me.permissions.includes("admin:access") || me.permissions.includes("uploads:create") ? (
              <Link href="/admin" className="hidden h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted hover:bg-white/5 hover:text-fg md:inline-flex"><Shield className="size-3.5" />{me.permissions.includes("admin:access") ? "Admin" : "Studio"}</Link>
            ) : null}
            <AssistantButton />
            <Notifications />
            <Menu
              label="Account"
              trigger={<Cover src={me.avatarUrl} alt={me.displayName} className="size-8" rounded="rounded-full" />}
              items={[
                { label: "Profile", icon: <Users />, onClick: () => router.push(`/u/${me.username}`) },
                { label: "Statistics", icon: <BarChart3 />, onClick: () => router.push("/stats") },
                { label: "Settings", icon: <Settings />, onClick: () => router.push("/settings") },
                { label: "Premium", icon: <Crown />, onClick: () => router.push("/premium") },
                { label: "Admin", icon: <Shield />, onClick: () => router.push("/admin"), hidden: !(me.permissions.includes("admin:access") || me.permissions.includes("uploads:create")) },
                { label: "Sign out", icon: <LogOut />, onClick: () => void logout() },
              ]}
            />
          </>
        ) : (
          <>
            <Link href="/register" className="hidden h-9 items-center rounded-full px-4 text-sm font-semibold text-muted hover:text-fg sm:inline-flex">Sign up</Link>
            <Link href="/login" className="inline-flex h-9 items-center gap-2 rounded-full bg-fg px-4 text-sm font-semibold text-bg"><LogIn className="size-4" />Sign in</Link>
          </>
        )}
      </div>
    </header>
  );
}

export function MobileNav() {
  const items = [NAV[0]!, NAV[1]!, NAV[2]!, { href: "/library", label: "Library", icon: Library }, { href: "/community", label: "Rooms", icon: Users }];
  const path = usePathname();
  return (
    <nav aria-label="Mobile" className="glass grid grid-cols-5 border-t border-line pb-[env(safe-area-inset-bottom)] lg:hidden">
      {items.map(({ href, label, icon: Icon }) => {
        const active = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <Link key={href} href={href} className={cn("relative flex h-14 flex-col items-center justify-center gap-1 text-[10px] font-medium", active ? "text-fg" : "text-muted")}>
            {active && <motion.span layoutId="mobile-nav-active" aria-hidden className="absolute top-1.5 h-8 w-12 rounded-full bg-accent/15" transition={{ type: "spring", bounce: 0.3, duration: 0.45 }} />}
            <Icon className={cn("relative size-5", active && "text-accent")} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function Footer() {
  return (
    <footer className="mt-16 border-t border-line pt-8 pb-4 text-xs text-muted">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p>OpenFy {APP_VERSION.split(".").slice(0, 2).join(".")} — {TAGLINE} Free software under the GNU AGPL-3.0.</p>
        <div className="flex gap-4">
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="hover:text-fg">Source code</a>
          <Link href="/premium" className="hover:text-fg">Premium</Link>
          <Link href="/settings#developer" className="hover:text-fg">API</Link>
          <a href="https://www.gnu.org/licenses/agpl-3.0.html" target="_blank" rel="noreferrer" className="hover:text-fg">License</a>
        </div>
      </div>
    </footer>
  );
}

export function MainScroll({ children }: { children: ReactNode }) {
  return <main id="main" className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden">{children}</main>;
}

/** Opens the music assistant: the side panel on large screens, its page elsewhere. Only when the server offers it. */
function AssistantButton() {
  const info = useAssistantInfo();
  const router = useRouter();
  const path = usePathname();
  const panel = usePlayer((s) => s.panel);
  const setPanel = usePlayer((s) => s.setPanel);
  if (!info.data?.enabled) return null;
  const open = () => {
    if (path !== "/assistant" && window.matchMedia("(min-width: 1280px)").matches) setPanel("assistant");
    else router.push("/assistant");
  };
  return <IconButton label="Assistant" size="sm" active={panel === "assistant" || path === "/assistant"} onClick={open}><Sparkles className="size-4" /></IconButton>;
}
