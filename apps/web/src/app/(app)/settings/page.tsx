"use client";
// SPDX-License-Identifier: AGPL-3.0-only
import { TastePicker } from "@/components/taste-picker";
import { EQ_PRESETS } from "@openfy/audio-engine";
import { PLUGIN_PERMISSIONS, type PluginManifest, type PluginPermission } from "@openfy/plugins";
import { REPO_URL, themeSchema, timeAgo, type ThemeDef, type UserSettings } from "@openfy/shared";
import { Code2, Download, KeyRound, Keyboard, Puzzle, ShieldAlert, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Badge, Button, Cover, Dialog, Empty, Input, PageHeader, Select, Switch, Textarea, cn } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { contrast, exportTheme, selectedTheme } from "@/lib/appearance";
import { VIZ_MODES } from "@/components/visualizer";
import { usePlayer } from "@/lib/player";
import { usePlugins } from "@/lib/plugins";
import { useMe } from "@/lib/session";
import { useSources } from "@/lib/sources";
import { useDialogs } from "@/lib/stores";
import { toast } from "@/lib/toast";

function Card({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) {
  return (
    <section id={id} className="hairline scroll-mt-20 rounded-3xl bg-card p-5 sm:p-6">
      <h2 className="text-lg font-bold">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
      <div className="mt-5 space-y-4">{children}</div>
    </section>
  );
}
/** Where music comes from: YouTube Music (main source) and, optionally, Audius. */
function SourcesCard({ audius, save }: { audius: boolean | null; save: (patch: Partial<UserSettings>) => Promise<void> }) {
  const src = useSources();
  return (
    <Card id="sources" title="Music sources" description="Where OpenFy finds music for you: home, search, recommendations, radio and the world catalog. Saved to your account.">
      <Row title="YouTube Music" hint={src.youtube ? "The main source: the songs everyone listens to, played in YouTube's official player" : "Not available on this server (it has no YouTube key)"}>
        <span className="text-sm text-muted">{src.youtube ? "Always on" : "Unavailable"}</span>
      </Row>
      {src.mode === "only" ? (
        <Row title="Audius" hint="Independent artists. It's the world catalog on this server, which has no YouTube key"><span className="text-sm text-muted">On</span></Row>
      ) : src.canToggle ? (
        <Row title="Audius" hint="Millions of songs from independent artists, streamed through OpenFy's own player, so the equalizer, crossfade, gapless playback, visualizer and lyrics transcription work with them">
          <Switch label="Audius" checked={audius ?? src.audius} onChange={(v) => void save({ audius: v })} />
        </Row>
      ) : null}
    </Card>
  );
}

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2"><div className="min-w-0"><p className="text-sm font-medium">{title}</p>{hint && <p className="text-xs text-muted">{hint}</p>}</div><div className="max-w-full">{children}</div></div>;
}

function PluginsCard() {
  const { data } = useApi<{ items: PluginManifest[] }>("plugins");
  const { enabled, enable, disable, commands, setPalette } = usePlugins();
  const [consent, setConsent] = useState<PluginManifest | null>(null);
  const [granted, setGranted] = useState<PluginPermission[]>([]);
  return (
    <Card id="plugins" title="Plugins" description="Plugins run in an isolated sandbox with no network, cookies or access to your account. They only get the permissions you grant.">
      {!data?.items.length && <p className="text-sm text-muted">No plugins installed on this server.</p>}
      {data?.items.map((m) => (
        <div key={m.id} className="flex items-start justify-between gap-4 rounded-2xl bg-white/[0.03] p-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-semibold"><Puzzle className="size-4 text-accent" />{m.name} <span className="text-xs font-normal text-muted">v{m.version}</span></p>
            <p className="text-xs text-muted">{m.description}</p>
            <div className="mt-1.5 flex flex-wrap gap-1">{(enabled[m.id] ?? m.permissions).map((p) => <Badge key={p} tone={enabled[m.id] ? "accent" : "default"}>{p}</Badge>)}</div>
          </div>
          <Switch label={`Enable ${m.name}`} checked={!!enabled[m.id]} onChange={(on) => { if (on) { setConsent(m); setGranted(m.permissions); } else disable(m.id); }} />
        </div>
      ))}
      {!!commands.length && <Button size="sm" variant="outline" onClick={() => setPalette(true)}>Open plugin commands (P)</Button>}
      <p className="text-xs text-muted">Developers: see <code>docs/PLUGINS.md</code> to build your own.</p>
      <Dialog open={!!consent} onClose={() => setConsent(null)} title={`Enable ${consent?.name ?? ""}?`}>
        <p className="mb-3 text-sm text-muted">This plugin requests the permissions below. Untick any you don&apos;t want to grant — features that need them won&apos;t work.</p>
        <div className="space-y-2">
          {consent?.permissions.map((p) => (
            <label key={p} className="flex items-center gap-3 rounded-xl bg-white/[0.04] p-3 text-sm">
              <input type="checkbox" className="size-4 accent-[var(--ofy-accent)]" checked={granted.includes(p)} onChange={(e) => setGranted(e.target.checked ? [...granted, p] : granted.filter((x) => x !== p))} />
              <span><b>{p}</b><span className="block text-xs text-muted">{PLUGIN_PERMISSIONS[p]}</span></span>
            </label>
          ))}
        </div>
        <Button variant="primary" className="mt-4 w-full" onClick={() => { if (consent) void enable(consent, granted).then(() => toast.success(`${consent.name} enabled`)).catch(toast.error); setConsent(null); }}>Enable with selected permissions</Button>
      </Dialog>
    </Card>
  );
}

type Token = { id: string; name: string; prefix: string; scopes: string[]; createdAt: string; lastUsedAt: string | null; expiresAt: string | null };
function DeveloperCard() {
  const { data, mutate } = useApi<{ items: Token[] }>("tokens");
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>(["read"]);
  const [created, setCreated] = useState<string | null>(null);
  const all = ["read", "library:write", "playlists:write", "playback:write"];
  const create = async () => {
    try { const r = await api<{ token: string }>("tokens", { body: { name, scopes, expiresInDays: 90 } }); setCreated(r.token); setName(""); await mutate(); } catch (e) { toast.error(e); }
  };
  return (
    <Card id="developer" title="Developer & API" description="Personal access tokens for the OpenFy public API (/api/v1). Tokens can never access admin or account-security endpoints.">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <Input label="Token name" value={name} onChange={(e) => setName(e.target.value)} placeholder="My scrobbler" maxLength={60} required />
        <div className="flex flex-wrap gap-2">{all.map((s) => <label key={s} className="flex items-center gap-2 rounded-full bg-white/[0.05] px-3 py-1.5 text-xs"><input type="checkbox" className="accent-[var(--ofy-accent)]" checked={scopes.includes(s)} onChange={(e) => setScopes(e.target.checked ? [...scopes, s] : scopes.filter((x) => x !== s))} />{s}</label>)}</div>
        <Button type="submit" size="sm" variant="primary" icon={<KeyRound className="size-4" />} disabled={!name.trim() || !scopes.length}>Create token (90 days)</Button>
      </form>
      {created && (
        <div className="space-y-2 rounded-2xl bg-success/10 p-3 text-sm">
          <p className="font-semibold">Copy your token now — it won&apos;t be shown again.</p>
          <code className="block break-all rounded-lg bg-black/40 p-2 text-xs">{created}</code>
          <Button size="sm" onClick={() => { void navigator.clipboard.writeText(created); toast.success("Copied"); }}>Copy</Button>
          <p className="text-xs text-muted">Example: <code>curl -H &quot;Authorization: Bearer …&quot; {typeof location !== "undefined" ? location.origin : ""}/api/v1/library</code></p>
        </div>
      )}
      <div className="divide-y divide-line">
        {data?.items.map((t) => (
          <div key={t.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <div className="min-w-0"><p className="font-medium">{t.name} <code className="text-xs text-muted">{t.prefix}…</code></p><p className="text-xs text-muted">{t.scopes.join(", ")} · {t.lastUsedAt ? `used ${timeAgo(t.lastUsedAt)}` : "never used"}{t.expiresAt ? ` · expires ${new Date(t.expiresAt).toLocaleDateString()}` : ""}</p></div>
            <Button size="sm" variant="danger" onClick={async () => { try { await api(`tokens/${t.id}`, { method: "DELETE" }); await mutate(); } catch (e) { toast.error(e); } }}>Revoke</Button>
          </div>
        ))}
      </div>
      <p className="flex items-center gap-2 text-xs text-muted"><Code2 className="size-3.5" />API reference: <code>docs/API.md</code></p>
    </Card>
  );
}

const ACCENTS = ["#a78bfa", "#818cf8", "#60a5fa", "#22d3ee", "#2dd4bf", "#4ade80", "#facc15", "#fb923c", "#fb7185", "#f472b6"];

function ThemePreview({ t }: { t: ThemeDef }) {
  return (
    <div className="h-20 overflow-hidden rounded-xl ring-1 ring-black/10" style={{ background: t.tokens.bg }} aria-hidden>
      <div className="m-2 h-16 rounded-lg p-2.5" style={{ background: t.tokens.surface }}>
        <div className="h-2 w-14 rounded-full" style={{ background: t.tokens.fg }} />
        <div className="mt-1.5 h-2 w-9 rounded-full" style={{ background: t.tokens.muted }} />
        <div className="mt-2.5 flex gap-1"><span className="size-3.5 rounded-full" style={{ background: t.tokens.accent }} /><span className="size-3.5 rounded-full" style={{ background: t.tokens["accent-2"] }} /></div>
      </div>
    </div>
  );
}

function AppearanceSettings({ settings: st, themes, save }: { settings: UserSettings; themes: ThemeDef[]; save: (p: Partial<UserSettings>) => Promise<void> }) {
  const file = useRef<HTMLInputElement>(null);
  const current = selectedTheme(st, themes);
  const all = st.customTheme ? [...themes, { ...st.customTheme, id: "custom" }] : themes;
  const pick = (id: string) => {
    try { localStorage.setItem("openfy:theme", id); } catch { /* storage unavailable */ }
    void save({ theme: id });
  };
  const lowContrast = !!st.accent && !!current && contrast(st.accent, current.tokens.surface) < 2.6;
  const importTheme = async (f: File | undefined) => {
    if (!f) return;
    try {
      if (f.size > 20_000) throw new Error("That file is too large to be a theme.");
      const parsed = themeSchema.safeParse(JSON.parse(await f.text()));
      if (!parsed.success) throw new Error(`Not a valid OpenFy theme: ${parsed.error.issues[0]?.path.join(".") || "format"} — ${parsed.error.issues[0]?.message}`);
      await save({ customTheme: parsed.data, theme: "custom" });
      toast.success(`Imported "${parsed.data.name}"`);
    } catch (e) {
      toast.error(e instanceof SyntaxError ? "That file isn't valid JSON." : e);
    } finally {
      if (file.current) file.current.value = "";
    }
  };
  const exportCurrent = () => {
    const def = exportTheme(current, st.accent);
    const url = URL.createObjectURL(new Blob([JSON.stringify(def, null, 2)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `openfy-theme-${def.id}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="space-y-6">
      <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {all.map((t) => (
          <button key={t.id} role="radio" aria-checked={st.theme === t.id} onClick={() => pick(t.id)}
            className={cn("rounded-2xl p-2 text-left ring-2 transition", st.theme === t.id ? "ring-accent" : "ring-transparent hover:bg-white/[0.04] hover:ring-line")}>
            <ThemePreview t={t} />
            <p className="mt-2 px-1 text-sm font-semibold">{t.name}</p>
            <p className="px-1 text-[11px] text-muted">{t.scheme === "light" ? "Light" : "Dark"}{t.id === "custom" ? " · imported" : ""}</p>
          </button>
        ))}
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Accent color</p>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => void save({ accent: null })} aria-pressed={!st.accent} className={cn("h-8 rounded-full px-3 text-xs font-medium ring-1 ring-line transition", !st.accent ? "bg-fg text-bg" : "hover:bg-white/[0.06]")}>Theme default</button>
          {ACCENTS.map((c) => (
            <button key={c} onClick={() => void save({ accent: c })} aria-label={`Accent ${c}`} aria-pressed={st.accent === c}
              className={cn("size-8 rounded-full ring-offset-2 ring-offset-surface transition hover:scale-110", st.accent === c && "ring-2 ring-fg")} style={{ background: c }} />
          ))}
          <label className="relative inline-flex h-8 cursor-pointer items-center gap-2 rounded-full px-3 text-xs font-medium ring-1 ring-line hover:bg-white/[0.06]">
            <span className="size-4 rounded-full" style={{ background: st.accent ?? current?.tokens.accent ?? "#a78bfa" }} />Custom
            <input type="color" aria-label="Custom accent color" className="absolute inset-0 cursor-pointer opacity-0" value={st.accent ?? current?.tokens.accent ?? "#a78bfa"} onChange={(e) => void save({ accent: e.target.value })} />
          </label>
        </div>
        {lowContrast && <p className="text-xs text-amber-500">This accent is hard to read on the {current?.name} theme; try a {current?.scheme === "light" ? "darker" : "lighter"} one.</p>}
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Interface size</p>
        <div role="radiogroup" aria-label="Interface size" className="inline-flex rounded-full bg-white/[0.06] p-1">
          {(["compact", "default", "large"] as const).map((d) => (
            <button key={d} role="radio" aria-checked={st.density === d} onClick={() => void save({ density: d })}
              className={cn("h-8 rounded-full px-4 text-xs font-semibold capitalize transition", st.density === d ? "bg-fg text-bg" : "text-muted hover:text-fg")}>{d}</button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" icon={<Upload className="size-4" />} onClick={() => file.current?.click()}>Import theme</Button>
        <Button size="sm" variant="outline" icon={<Download className="size-4" />} onClick={exportCurrent}>Export current theme</Button>
        {st.customTheme && <Button size="sm" variant="ghost" onClick={() => void save({ customTheme: null, ...(st.theme === "custom" ? { theme: "midnight" } : {}) })}>Remove imported theme</Button>}
        <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void importTheme(e.target.files?.[0])} />
      </div>
      <p className="text-xs text-muted">Themes are small JSON files. Share yours, or add it to the <a className="underline-offset-2 hover:text-fg hover:underline" href={`${REPO_URL}/tree/main/themes`} target="_blank" rel="noopener noreferrer">themes folder</a> so it ships with OpenFy.</p>
    </div>
  );
}

export default function SettingsPage() {
  const { me, loading, mutate } = useMe();
  const router = useRouter();
  const player = usePlayer();
  const openDialog = useDialogs((d) => d.open);
  const { data: themes } = useApi<{ items: ThemeDef[] }>("themes");
  const { data: sessions, mutate: mutateSessions } = useApi<{ sessions: { id: string; userAgent: string; lastUsedAt: string }[] }>(me ? "me/sessions" : null);
  const [profile, setProfile] = useState({ displayName: "", bio: "", avatarHue: 262 });
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [del, setDel] = useState(false);
  const [delPw, setDelPw] = useState("");
  useEffect(() => { if (me) setProfile({ displayName: me.displayName, bio: me.bio, avatarHue: Number(new URL(me.avatarUrl, "http://x").searchParams.get("hue")) || 262 }); }, [me]);

  if (!loading && !me) return <div className="pt-6"><Empty title="Sign in to change settings" action={<Link href="/login?next=/settings" className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-sm font-semibold text-bg">Sign in</Link>} /></div>;
  if (!me) return null;
  const st = me.settings;

  const saveSettings = async (patch: Partial<UserSettings>) => {
    try { const r = await api<{ user: typeof me }>("me/settings", { method: "PATCH", body: patch }); await mutate({ user: r.user }, { revalidate: false }); } catch (e) { toast.error(e); }
  };
  const saveProfile = async (patch: Record<string, unknown>) => {
    try { const r = await api<{ user: typeof me }>("me", { method: "PATCH", body: patch }); await mutate({ user: r.user }, { revalidate: false }); toast.success("Saved"); } catch (e) { toast.error(e); }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 pt-2">
      <PageHeader eyebrow="Preferences" title="Settings" actions={<Button variant="ghost" size="sm" icon={<Keyboard className="size-4" />} onClick={() => openDialog({ shortcuts: true })}>Shortcuts</Button>} />
      <nav className="no-scrollbar flex gap-2 overflow-x-auto text-sm">{["profile", "sources", "playback", "appearance", "privacy", "plugins", "developer", "account"].map((s) => <a key={s} href={`#${s}`} className="shrink-0 rounded-full bg-white/[0.06] px-3 py-1.5 capitalize text-muted hover:text-fg">{s}</a>)}</nav>

      <Card id="profile" title="Profile">
        <div className="flex items-center gap-4">
          <Cover src={`/api/v1/art/user/${me.username}?hue=${profile.avatarHue}`} alt="" className="size-20" rounded="rounded-full" />
          <label className="flex-1 space-y-1.5"><span className="text-xs font-medium text-muted">Avatar colour</span><input type="range" min={0} max={359} value={profile.avatarHue} onChange={(e) => setProfile({ ...profile, avatarHue: Number(e.target.value) })} className="w-full accent-[var(--ofy-accent)]" aria-label="Avatar colour" /></label>
        </div>
        <Input label="Display name" value={profile.displayName} onChange={(e) => setProfile({ ...profile, displayName: e.target.value })} maxLength={48} />
        <Textarea label="Bio" value={profile.bio} onChange={(e) => setProfile({ ...profile, bio: e.target.value })} maxLength={280} />
        <div className="flex gap-2"><Button variant="primary" onClick={() => void saveProfile(profile)}>Save profile</Button><Link href={`/u/${me.username}`} className="inline-flex h-10 items-center px-4 text-sm text-muted hover:text-fg">View profile →</Link></div>
      </Card>

      <SourcesCard audius={st.audius} save={saveSettings} />
      <Card id="taste" title="Favourite genres" description="Your Daily Mix and picks start from popular songs in these genres while there's little listening history. Saved to your account.">
        <TastePicker compact />
      </Card>

      <Card id="playback" title="Playback" description="Saved to your account and applied on every device.">
        <Row title="Crossfade" hint={st.crossfadeSec ? `${st.crossfadeSec} seconds between songs` : "Off"}><input type="range" min={0} max={12} value={st.crossfadeSec} onChange={(e) => { const v = Number(e.target.value); player.setCrossfade(v); void saveSettings({ crossfadeSec: v }); }} className="w-40 accent-[var(--ofy-accent)]" aria-label="Crossfade" /></Row>
        <Row title="Default playback speed" hint={`${st.defaultSpeed.toFixed(2)}×`}><input type="range" min={0.5} max={2} step={0.05} value={st.defaultSpeed} onChange={(e) => { const v = Number(e.target.value); player.setRate(v); void saveSettings({ defaultSpeed: v }); }} className="w-40 accent-[var(--ofy-accent)]" aria-label="Default speed" /></Row>
        <Row title="Equalizer" hint="Use the sound panel in the player for per-band control">
          <div className="flex items-center gap-2">
            <select aria-label="Equalizer preset" className="h-9 rounded-lg bg-white/[0.06] px-2 text-sm ring-1 ring-line [&>option]:bg-surface" value={st.eqPreset in EQ_PRESETS ? st.eqPreset : "custom"} onChange={(e) => { const g = EQ_PRESETS[e.target.value]!.gains; player.setEq(e.target.value, g); void saveSettings({ eqPreset: e.target.value, eqGains: g }); }}>
              {Object.entries(EQ_PRESETS).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}<option value="custom" disabled>Custom</option>
            </select>
            <Button size="sm" variant="ghost" onClick={() => { void saveSettings({ eqPreset: player.eqPreset, eqGains: player.eqGains }); toast.success("Current EQ saved as default"); }}>Save current</Button>
          </div>
        </Row>
        <Row title="Gapless playback" hint="Load the next song in advance so it starts with no gap (OpenFy catalog and Audius)"><Switch label="Gapless playback" checked={st.gapless} onChange={(v) => { usePlayer.setState({ gapless: v }); void saveSettings({ gapless: v }); }} /></Row>
        <Row title="Normalize volume" hint="Gentle compression to even out loudness"><Switch label="Normalize volume" checked={st.normalize} onChange={(v) => { player.setNormalize(v); void saveSettings({ normalize: v }); }} /></Row>
        <Row title="Autoplay" hint="Keep playing similar music when your queue ends"><Switch label="Autoplay" checked={st.autoplayRadio} onChange={(v) => { usePlayer.setState({ autoplayRadio: v }); void saveSettings({ autoplayRadio: v }); }} /></Row>
      </Card>

      <Card id="appearance" title="Appearance" description="Saved to your account and applied on every device.">
        <AppearanceSettings settings={st} themes={themes?.items ?? []} save={saveSettings} />
        <Row title="Reduce motion" hint="Minimise animations across OpenFy"><Switch label="Reduce motion" checked={st.reduceMotion} onChange={(v) => void saveSettings({ reduceMotion: v })} /></Row>
        <Row title="Default visualizer">
          <Select aria-label="Visualizer" value={st.visualizer} onChange={(e) => void saveSettings({ visualizer: e.target.value as UserSettings["visualizer"] })}>{VIZ_MODES.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</Select>
        </Row>
      </Card>

      <Card id="privacy" title="Privacy & social">
        <Row title="Private session" hint="Don't record what you play (no history, stats or recommendations)"><Switch label="Private session" checked={st.privateSession} onChange={(v) => { usePlayer.setState({ privateSession: v }); void saveSettings({ privateSession: v }); }} /></Row>
        <Row title="Public profile" hint="Others can see your profile and public playlists"><Switch label="Public profile" checked={me.isPublic} onChange={(v) => void saveProfile({ isPublic: v })} /></Row>
        <Row title="Share listening activity" hint="Friends see what you play in their feed"><Switch label="Share listening activity" checked={me.showActivity} onChange={(v) => void saveProfile({ showActivity: v })} /></Row>
        <Row title="Notify me about new followers"><Switch label="Follower notifications" checked={st.notifyFollows} onChange={(v) => void saveSettings({ notifyFollows: v })} /></Row>
      </Card>

      <PluginsCard />
      <DeveloperCard />

      <Card id="account" title="Account & security">
        <Row title="Email" hint="Used to sign in"><span className="text-sm text-muted">{me.email}</span></Row>
        <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={async (e) => { e.preventDefault(); try { await api("me/password", { body: pw }); setPw({ currentPassword: "", newPassword: "" }); toast.success("Password changed. Other devices were signed out."); } catch (err) { toast.error(err); } }}>
          <Input label="Current password" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} required />
          <Input label="New password" type="password" autoComplete="new-password" minLength={10} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} required />
          <Button type="submit">Change</Button>
        </form>
        <div>
          <p className="mb-2 text-sm font-medium">Active sessions</p>
          <div className="space-y-1 text-xs text-muted">{sessions?.sessions.map((s) => <p key={s.id} className="truncate">{s.userAgent || "Unknown device"} · {timeAgo(s.lastUsedAt)}</p>)}</div>
          <Button size="sm" variant="outline" className="mt-2" onClick={async () => { await api("me/sessions", { method: "DELETE" }); await mutateSessions(); router.push("/login"); }}>Sign out everywhere</Button>
        </div>
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          <a href="/api/v1/me/export" className="inline-flex h-10 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-medium hover:bg-white/15"><Download className="size-4" />Download my data</a>
          <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setDel(true)}>Delete account</Button>
        </div>
      </Card>
      <Dialog open={del} onClose={() => setDel(false)} title="Delete your account?">
        <div className="space-y-4">
          <p className="flex gap-2 text-sm text-muted"><ShieldAlert className="size-5 shrink-0 text-danger" />This permanently deletes your profile, playlists, likes and history. It can&apos;t be undone.</p>
          <Input label="Confirm with your password" type="password" value={delPw} onChange={(e) => setDelPw(e.target.value)} />
          <Button variant="danger" className="w-full" disabled={!delPw} onClick={async () => { try { await api("me", { method: "DELETE", body: { password: delPw } }); await mutate({ user: null }); router.push("/"); toast.info("Account deleted"); } catch (e) { toast.error(e); } }}>Delete forever</Button>
        </div>
      </Dialog>
    </div>
  );
}
