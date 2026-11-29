import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, useNav } from './nav';
import { Settings } from './Settings';

export interface Item {
  id: string;
  kind: 'game' | 'watch' | 'music' | 'app';
  source: string;
  title: string;
  art: string;
  color: string;
  last_played: number;
  note: string;
}
export interface Profile {
  id: string;
  name: string;
  color: string;
  favorites: string[];
}
export interface State {
  version: string;
  demo: boolean;
  settings: { region: string; services: string[]; browser: string; cec: boolean; tmdb_key_set: boolean; profiles: Profile[]; port: number };
  input: boolean;
  cec: string | null;
  remote_url: string;
  phones: number;
  pin?: string;
}
interface Library {
  items: Item[];
  recent: Item[];
  favorites: string[];
}

type View = 'home' | 'games' | 'watch' | 'search' | 'settings';

/* ---------- Tiles ---------- */

function Tile({ item, size = 'md', onOpen, fav }: { item: Item; size?: 'md' | 'lg'; onOpen: (i: Item) => void; fav?: boolean }) {
  const [broken, setBroken] = useState(false);
  const portrait = item.kind === 'game';
  const w = portrait ? (size === 'lg' ? 'w-[196px]' : 'w-[150px]') : size === 'lg' ? 'w-[300px]' : 'w-[230px]';
  const h = portrait ? (size === 'lg' ? 'h-[294px]' : 'h-[225px]') : size === 'lg' ? 'h-[169px]' : 'h-[130px]';
  return (
    <button
      type="button"
      data-nav
      data-item={item.id}
      onClick={() => onOpen(item)}
      className={`tile group relative shrink-0 overflow-hidden rounded-2xl bg-raised text-left ${w} ${h}`}
      style={{ background: item.art && !broken ? undefined : item.color || 'var(--raised)' }}
      aria-label={`${item.title}${item.note ? `, ${item.note}` : ''}`}
    >
      {item.art && !broken ? (
        <img src={item.art} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover" />
      ) : (
        <span className={`absolute inset-0 flex items-end bg-[linear-gradient(140deg,rgb(255_255_255/0.2),transparent_55%,rgb(0_0_0/0.25))] p-4 font-bold leading-tight ${portrait ? 'text-xl' : 'text-2xl'}`}>{item.title}</span>
      )}
      {fav && (
        <span className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-warn" aria-hidden="true">
          ★
        </span>
      )}
      <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-3 pb-2 pt-8 text-sm font-semibold opacity-0 transition-opacity duration-100 group-focus:opacity-100">
        {item.title}
      </span>
    </button>
  );
}

function Row({ title, items, onOpen, size, favs }: { title: string; items: Item[]; onOpen: (i: Item) => void; size?: 'md' | 'lg'; favs: string[] }) {
  if (!items.length) return null;
  return (
    <section className="mb-10">
      <h2 className="mb-3 px-14 text-xl font-bold text-ink/90">{title}</h2>
      <div className="no-scrollbar flex gap-5 overflow-x-auto px-14 py-3">
        {items.map((i) => <Tile key={i.id} item={i} size={size} onOpen={onOpen} fav={favs.includes(i.id)} />)}
      </div>
    </section>
  );
}

/* ---------- The focused item fills the room ---------- */

const SOURCE: Record<string, string> = { steam: 'Steam', shortcut: 'Non-Steam', heroic: 'Epic & GOG', lutris: 'Lutris', service: 'Streaming', flatpak: 'App', demo: 'Demo' };

function ago(epoch: number): string {
  if (!epoch) return '';
  const days = Math.floor((Date.now() / 1000 - epoch) / 86400);
  if (days < 1) return 'Played today';
  if (days === 1) return 'Played yesterday';
  if (days < 30) return `Played ${days} days ago`;
  return `Played ${new Date(epoch * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

/** Like a console: whatever has focus lights the room behind everything, its art blurred and dim. */
function Ambient({ item }: { item: Item | null }) {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
      <AnimatePresence>
        {item && (
          <motion.div key={item.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: 'easeOut' }} className="absolute inset-0">
            {item.art ? (
              <img src={item.art} alt="" className="h-full w-full scale-125 object-cover opacity-55 blur-[70px] saturate-150" />
            ) : (
              <div className="h-full w-full opacity-40" style={{ background: `radial-gradient(60% 70% at 30% 20%, ${item.color || '#2a3140'}, transparent 70%)` }} />
            )}
          </motion.div>
        )}
      </AnimatePresence>
      {/* Keeps text readable over any art */}
      <div className="absolute inset-0 bg-gradient-to-b from-ground/40 via-ground/70 to-ground" />
    </div>
  );
}

/** The focused item's name and details, in a slot of fixed height so rows never jump. */
function Marquee({ item }: { item: Item | null }) {
  return (
    <div className="h-20 shrink-0 px-14" aria-live="polite">
      {item && (
        <motion.div key={item.id} initial={{ y: 6 }} animate={{ y: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }}>
          <p className="truncate text-4xl font-extrabold tracking-tight">{item.title}</p>
          <p className="mt-1 text-lg text-muted">{[SOURCE[item.source] ?? item.source, ago(item.last_played), item.note.toLowerCase() === item.source ? '' : item.note].filter(Boolean).join('  ·  ')}</p>
        </motion.div>
      )}
    </div>
  );
}

/* ---------- Clock with a stable width ---------- */

function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  return <span className="num text-2xl font-semibold">{now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>;
}

/* ---------- Search ---------- */

const KEYS = 'abcdefghijklmnopqrstuvwxyz1234567890'.split('');

interface Offer { provider: string; kind: string; service: string | null; on_this_box: boolean }
interface WatchResult { title: string; year: string; type: string; poster: string; offers: Offer[] }

function Search({ items, onOpen }: { items: Item[]; onOpen: (i: Item) => void }) {
  const [q, setQ] = useState('');
  const [owned, setOwned] = useState<(Item & { score: number })[]>([]);
  const [watch, setWatch] = useState<{ configured: boolean; results?: WatchResult[]; error?: string; fallback?: string; region?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    if (!q.trim()) {
      setOwned([]);
      setWatch(null);
      return;
    }
    const t = setTimeout(async () => {
      setBusy(true);
      const [o, w] = await Promise.all([api<{ owned: (Item & { score: number })[] }>(`/api/search?q=${encodeURIComponent(q)}`), api<typeof watch>(`/api/watch?q=${encodeURIComponent(q)}`).catch(() => null)]);
      setOwned(o.owned);
      setWatch(w);
      setBusy(false);
    }, 350);
    return () => clearTimeout(t);
  }, [q]);
  const service = (sid: string | null) => items.find((i) => i.id === `service:${sid}`);
  return (
    <div className="grid h-full grid-cols-[420px_1fr] gap-10 px-14">
      <div>
        <input
          ref={input}
          data-nav
          data-nav-default
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="A game, a film, a show…"
          className="h-16 w-full rounded-2xl bg-raised px-5 text-2xl outline-none placeholder:text-muted"
          aria-label="Search"
        />
        <div className="mt-4 grid grid-cols-6 gap-2" aria-label="On-screen keyboard">
          {KEYS.map((k) => (
            <button key={k} type="button" data-nav onClick={() => setQ((x) => x + k)} className="h-12 rounded-xl bg-surface text-xl font-semibold uppercase">
              {k}
            </button>
          ))}
          <button type="button" data-nav onClick={() => setQ((x) => x + ' ')} className="col-span-3 h-12 rounded-xl bg-surface font-semibold">Space</button>
          <button type="button" data-nav onClick={() => setQ((x) => x.slice(0, -1))} className="col-span-2 h-12 rounded-xl bg-surface font-semibold">Delete</button>
          <button type="button" data-nav onClick={() => setQ('')} className="h-12 rounded-xl bg-surface font-semibold">Clear</button>
        </div>
        <p className="mt-4 text-sm text-muted">Tip: type on your phone's keyboard from the remote page.</p>
      </div>
      <div className="no-scrollbar min-w-0 overflow-y-auto pb-20">
        {!q && <p className="mt-4 text-2xl text-muted">Search your games and apps, and find where to watch any film or show.</p>}
        {q && (
          <>
            <h2 className="mb-3 text-xl font-bold">In your library</h2>
            {owned.length ? (
              <div className="no-scrollbar -mx-2 flex gap-4 overflow-x-auto px-2 py-3">{owned.map((i) => <Tile key={i.id} item={i} onOpen={onOpen} />)}</div>
            ) : (
              <p className="text-muted">{busy ? 'Searching…' : `You don't own anything called “${q}”.`}</p>
            )}
            <h2 className="mb-3 mt-8 text-xl font-bold">Where to watch</h2>
            {watch && !watch.configured && (
              <p className="max-w-xl text-muted">Add a free TMDB key in Settings to see which of your streaming services has “{q}”. Until then, search it on JustWatch from your phone.</p>
            )}
            {watch?.error && <p className="text-warn">{watch.error}</p>}
            {watch?.results?.length === 0 && <p className="text-muted">Nothing found for “{q}”.</p>}
            <div className="space-y-3">
              {watch?.results?.map((r) => {
                const here = r.offers.filter((o) => o.on_this_box);
                const elsewhere = [...new Set(r.offers.filter((o) => !o.on_this_box).map((o) => o.provider))];
                return (
                  <div key={r.title + r.year} className="flex gap-4 rounded-2xl bg-surface p-3">
                    {r.poster ? <img src={r.poster} alt="" className="h-[105px] w-[70px] rounded-lg object-cover" /> : <div className="h-[105px] w-[70px] rounded-lg bg-raised" />}
                    <div className="min-w-0">
                      <p className="text-lg font-semibold">
                        {r.title} <span className="text-muted">{r.year}</span>
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {[...new Map(here.map((o) => [o.service, o])).values()].map((o) => {
                          const s = service(o.service);
                          return s ? (
                            <button key={o.provider} type="button" data-nav onClick={() => onOpen(s)} className="rounded-full bg-accent px-4 py-1.5 text-sm font-bold text-accent-ink">
                              Watch on {s.title}
                            </button>
                          ) : null;
                        })}
                        {elsewhere.length > 0 && <span className="text-sm text-muted">Also on {elsewhere.slice(0, 5).join(', ')}</span>}
                        {!r.offers.length && <span className="text-sm text-muted">Not streaming in {watch.region}</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {watch?.configured && <p className="mt-6 text-xs text-muted">Streaming data from JustWatch via TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>}
          </>
        )}
      </div>
    </div>
  );
}

/* ---------- Profile picker ---------- */

function Avatar({ p, size = 40 }: { p: Profile; size?: number }) {
  return (
    <span className="flex items-center justify-center rounded-full font-bold text-black/80" style={{ background: p.color, width: size, height: size, fontSize: size * 0.42 }}>
      {p.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function ProfilePicker({ profiles, onPick }: { profiles: Profile[]; onPick: (id: string) => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center">
      <h1 className="mb-12 text-4xl font-bold">Who's playing?</h1>
      <div className="flex gap-10">
        {profiles.map((p, i) => (
          <button key={p.id} type="button" data-nav {...(i === 0 ? { 'data-nav-default': true } : {})} onClick={() => onPick(p.id)} className="tile flex flex-col items-center gap-4 rounded-3xl p-6">
            <Avatar p={p} size={140} />
            <span className="text-2xl font-semibold">{p.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- The TV app ---------- */

export function TV() {
  const [state, setState] = useState<State | null>(null);
  const [lib, setLib] = useState<Library | null>(null);
  const [view, setView] = useState<View>('home');
  const [profile, setProfile] = useState<string | null>(() => sessionStorage.getItem('couch-profile'));
  const [toast, setToast] = useState<string | null>(null);
  const [power, setPower] = useState(false);
  const [filter, setFilter] = useState('all');
  const toastTimer = useRef(0);

  const say = (t: string) => {
    setToast(t);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3500);
  };

  const load = useCallback(async () => {
    const s = await api<State>('/api/state');
    setState(s);
    setLib(await api<Library>(`/api/library?profile=${profile ?? ''}`));
  }, [profile]);

  useEffect(() => {
    load().catch(() => say("Couldn't reach the Couch server."));
  }, [load]);

  // Live events: phones connecting, library changes.
  useEffect(() => {
    let ws: WebSocket | null = null;
    let stop = false;
    const connect = () => {
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      ws.onopen = () => ws?.send(JSON.stringify({ t: 'hello', role: 'tv' }));
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.t === 'phones') {
          setState((s) => (s ? { ...s, phones: m.n } : s));
          if (m.n > 0) say('Phone connected');
        }
        if (m.t === 'library') load();
      };
      ws.onclose = () => !stop && setTimeout(connect, 2000);
    };
    connect();
    return () => {
      stop = true;
      ws?.close();
    };
  }, [load]);

  const profiles = state?.settings.profiles ?? [];
  const me = profiles.find((p) => p.id === profile) ?? profiles[0];
  const favs = lib?.favorites ?? [];
  const items = lib?.items ?? [];
  const [focusedId, setFocusedId] = useState<string | null>(null);
  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      const id = (e.target as HTMLElement | null)?.closest?.('[data-item]')?.getAttribute('data-item');
      if (id) setFocusedId(id);
    };
    document.addEventListener('focusin', onFocus);
    return () => document.removeEventListener('focusin', onFocus);
  }, []);
  const focused = useMemo(() => items.find((i) => i.id === focusedId) ?? null, [items, focusedId]);

  const open = async (i: Item) => {
    const r = await api<{ ok: boolean; demo?: boolean; message?: string }>('/api/launch', { id: i.id, profile: me?.id });
    if (r.ok) say(`Opening ${i.title}…`);
    else if (r.demo) say(`Demo mode: on a real box this opens ${i.title}.`);
    else say(r.message ?? `Couldn't open ${i.title}.`);
    setLib(await api<Library>(`/api/library?profile=${me?.id ?? ''}`));
  };

  const toggleFavorite = async () => {
    const id = (document.activeElement as HTMLElement | null)?.dataset.item;
    if (!id || !me) return;
    await api('/api/profiles', { action: 'favorite', id: me.id, item: id });
    say(favs.includes(id) ? 'Removed from favourites' : 'Added to favourites');
    load();
  };

  useNav({
    back: () => (power ? setPower(false) : view !== 'home' ? setView('home') : null),
    search: () => setView('search'),
    menu: () => setView('settings'),
    favorite: toggleFavorite,
  });

  // Put focus somewhere sensible whenever the screen changes.
  useEffect(() => {
    const t = setTimeout(() => {
      const target = document.querySelector<HTMLElement>('main [data-nav-default]') ?? document.querySelector<HTMLElement>('main [data-nav]');
      if (!document.activeElement || document.activeElement === document.body || !document.activeElement.closest('main')) target?.focus();
    }, 60);
    return () => clearTimeout(t);
  }, [view, lib, profile]);

  const games = useMemo(() => items.filter((i) => i.kind === 'game').sort((a, b) => a.title.localeCompare(b.title)), [items]);
  const watch = items.filter((i) => i.kind === 'watch');
  const music = items.filter((i) => i.kind === 'music');
  const apps = items.filter((i) => i.kind === 'app');
  const favorites = favs.map((f) => items.find((i) => i.id === f)).filter((i): i is Item => !!i);
  const sources = [...new Set(games.map((g) => g.source))];

  if (state && profiles.length > 1 && !profile) {
    return (
      <ProfilePicker
        profiles={profiles}
        onPick={(id) => {
          sessionStorage.setItem('couch-profile', id);
          setProfile(id);
        }}
      />
    );
  }

  const tabs: [View, string][] = [['home', 'Home'], ['games', 'Games'], ['watch', 'Watch & listen'], ['search', 'Search'], ['settings', 'Settings']];

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      <Ambient item={view === 'settings' || view === 'search' ? null : focused} />
      <header className="relative flex h-24 shrink-0 items-center gap-8 px-14">
        <span className="text-2xl font-extrabold tracking-tight">Couch</span>
        <nav className="flex gap-2" aria-label="Sections">
          {tabs.map(([v, label]) => (
            <button key={v} type="button" data-nav onClick={() => setView(v)} aria-current={view === v} className={`rounded-full px-5 py-2 text-lg font-semibold ${view === v ? 'bg-ink text-ground' : 'text-muted'}`}>
              {label}
            </button>
          ))}
        </nav>
        <span className="flex-1" />
        {state?.demo && <span className="rounded-full bg-warn/15 px-3 py-1 text-sm font-semibold text-warn">Demo library</span>}
        {(state?.phones ?? 0) > 0 && (
          <span className="flex items-center gap-2 text-muted" title="Phone connected">
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><rect x="5" y="1.5" width="10" height="17" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><circle cx="10" cy="15.2" r="1" fill="currentColor" /></svg>
            <span className="num">{state?.phones}</span>
          </span>
        )}
        <Clock />
        {me && (
          <button
            type="button"
            data-nav
            onClick={() => {
              sessionStorage.removeItem('couch-profile');
              setProfile(null);
            }}
            aria-label={`Profile: ${me.name}. Switch profile`}
            className="rounded-full"
          >
            <Avatar p={me} />
          </button>
        )}
        <button type="button" data-nav onClick={() => setPower(true)} aria-label="Power" className="flex h-11 w-11 items-center justify-center rounded-full bg-surface">
          <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M11 3v8M6.2 5.8a7 7 0 1 0 9.6 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        </button>
      </header>

      {(view === 'home' || view === 'games' || view === 'watch') && <div className="relative"><Marquee item={focused} /></div>}
      <main className="no-scrollbar relative min-h-0 flex-1 overflow-y-auto pb-24">
        {!lib && (
          <div className="px-14">
            <div className="mb-3 h-6 w-40 animate-pulse rounded bg-surface" />
            <div className="flex gap-5">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-[294px] w-[196px] animate-pulse rounded-2xl bg-surface" />)}</div>
          </div>
        )}
        {lib && view === 'home' && (
          <>
            <Row title="Continue" items={lib.recent.slice(0, 8)} onOpen={open} size="lg" favs={favs} />
            <Row title="Favourites" items={favorites} onOpen={open} favs={favs} />
            <Row title="Watch" items={watch} onOpen={open} favs={favs} />
            <Row title="Games" items={games} onOpen={open} favs={favs} />
            <Row title="Music" items={music} onOpen={open} favs={favs} />
            <Row title="Apps" items={apps} onOpen={open} favs={favs} />
            {!items.length && <p className="px-14 text-2xl text-muted">No games found yet. Install some in Steam, Heroic or Lutris, then choose Rescan in Settings.</p>}
          </>
        )}
        {lib && view === 'games' && (
          <div className="px-14">
            <div className="mb-6 flex gap-2">
              {['all', ...sources].map((s) => (
                <button key={s} type="button" data-nav onClick={() => setFilter(s)} className={`rounded-full px-4 py-1.5 font-semibold capitalize ${filter === s ? 'bg-accent text-accent-ink' : 'bg-surface text-muted'}`}>
                  {s === 'shortcut' ? 'Non-Steam' : s === 'heroic' ? 'Epic & GOG' : s}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,150px)] gap-6">
              {games.filter((g) => filter === 'all' || g.source === filter).map((g) => <Tile key={g.id} item={g} onOpen={open} fav={favs.includes(g.id)} />)}
            </div>
          </div>
        )}
        {lib && view === 'watch' && (
          <>
            <Row title="Watch" items={watch} onOpen={open} size="lg" favs={favs} />
            <Row title="Music" items={music} onOpen={open} size="lg" favs={favs} />
            <Row title="Apps" items={apps} onOpen={open} favs={favs} />
            <p className="px-14 text-sm text-muted">Streaming apps open full screen in the browser. Picture quality is whatever each service allows on Linux browsers, often lower than on a TV app.</p>
          </>
        )}
        {view === 'search' && <Search items={items} onOpen={open} />}
        {view === 'settings' && state && <Settings state={state} reload={load} say={say} />}
      </main>

      <footer className="pointer-events-none fixed inset-x-0 bottom-0 flex h-14 items-center gap-6 border-t border-line/60 bg-ground/92 px-14 text-sm text-muted backdrop-blur">
        <span><b className="text-ink">A</b> Open</span>
        <span><b className="text-ink">B</b> Back</span>
        <span><b className="text-ink">X</b> Favourite</span>
        <span><b className="text-ink">Y</b> Search</span>
        <span><b className="text-ink">Start</b> Settings</span>
      </footer>

      <AnimatePresence>
        {toast && (
          <motion.div initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }} role="status" className="fixed bottom-20 left-1/2 -translate-x-1/2 rounded-full bg-ink px-6 py-3 text-lg font-semibold text-ground">
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {power && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="fixed inset-0 z-50 flex items-center justify-center bg-black/70">
            <motion.div initial={{ scale: 0.96 }} animate={{ scale: 1 }} transition={{ duration: 0.18, ease: 'easeOut' }} role="dialog" aria-label="Power" className="w-[420px] rounded-3xl bg-surface p-8">
              <h2 className="mb-6 text-3xl font-bold">Power</h2>
              {[
                ['sleep', 'Sleep', 'The TV turns off too, if it supports HDMI-CEC.'],
                ['restart', 'Restart', ''],
                ['shutdown', 'Shut down', ''],
              ].map(([a, label, hint], i) => (
                <button
                  key={a}
                  type="button"
                  data-nav
                  autoFocus={i === 0}
                  onClick={async () => {
                    setPower(false);
                    const r = await api<{ ok: boolean; message?: string }>('/api/power', { action: a });
                    say(r.message ?? (r.ok ? `${label}…` : 'That didn’t work.'));
                  }}
                  className="mb-3 block w-full rounded-2xl bg-raised px-5 py-4 text-left"
                >
                  <span className="text-xl font-semibold">{label}</span>
                  {hint && <span className="block text-sm text-muted">{hint}</span>}
                </button>
              ))}
              <button type="button" data-nav onClick={() => setPower(false)} className="mt-2 w-full rounded-2xl px-5 py-3 text-muted">Cancel</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
