import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Avatar, Btn, Clock, Glyph, Hints, type Action } from './Bits';
import { GamePage } from './GamePage';
import { Backdrop, HeroInfo, SOURCE_KEY, useSettled } from './Hero';
import { LangContext, pickLang, translate, type Key } from './i18n';
import { api, focusEl, useNav, type PadKind } from './nav';
import { Dialog, Idle, Launching, MenuButton, PinPad } from './Overlays';
import { Search } from './Search';
import { Settings } from './Settings';
import { play, setSounds } from './sound';
import { Tile, type Item, type Shape } from './Tile';

export type { Item };
export interface Profile {
  id: string;
  name: string;
  color: string;
  favorites: string[];
  kid?: boolean;
  allowed?: string[];
}
export interface State {
  version: string;
  demo: boolean;
  settings: {
    region: string; services: string[]; browser: string; cec: boolean; tmdb_key_set: boolean; profiles: Profile[]; port: number;
    language: string; text_size: number; button_labels: string; idle_minutes: number; hidden: string[]; parent_pin_set: boolean; sounds?: boolean;
  };
  input: boolean;
  cec: string | null;
  remote_url: string;
  phones: number;
  vacuumtube?: boolean;
  pin?: string;
}
interface Library {
  items: Item[];
  recent: Item[];
  favorites: string[];
}

type View = 'home' | 'games' | 'watch' | 'search' | 'settings';
const VIEWS: View[] = ['home', 'games', 'watch', 'search', 'settings'];

function Row({ id, title, items, onOpen, shape = 'capsule', favs, share, count }: { id: string; title: string; items: Item[]; onOpen: (i: Item) => void; shape?: Shape; favs: string[]; share: string | null; count?: string }) {
  if (!items.length) return null;
  return (
    <section data-shelf className="mb-[1.2rem]" aria-label={title}>
      <h2 className="mb-[0.1rem] flex items-baseline gap-[0.8rem] px-[3.6rem] text-[1.35rem] font-bold text-ink/95">
        {title}
        {count && <span className="text-[1.05rem] font-medium text-muted">{count}</span>}
      </h2>
      <div data-row={id} className="no-scrollbar flex gap-[1.3rem] overflow-x-auto px-[3.6rem] pb-[1.6rem] pt-[1rem]">
        {items.map((i) => <Tile key={i.id} item={i} shape={shape} onOpen={onOpen} fav={favs.includes(i.id)} share={share === i.id} />)}
      </div>
    </section>
  );
}

/** Who's playing: big avatars that lift like tiles, over a soft wash of colour. */
function ProfilePicker({ profiles, onPick, t }: { profiles: Profile[]; onPick: (id: string) => void; t: (k: Key) => string }) {
  const reduce = useReducedMotion();
  return (
    <main className="relative flex h-full flex-col items-center justify-center overflow-hidden">
      <div aria-hidden="true" className="absolute inset-0" style={{ background: `radial-gradient(60% 60% at 50% 35%, ${profiles[0]?.color ?? '#2a3140'}33, transparent 70%)` }} />
      <h1 className="relative mb-[3rem] text-[3rem] font-extrabold tracking-[-0.02em]">{t('whoIsPlaying')}</h1>
      <div className="relative flex flex-wrap justify-center gap-[2.6rem]">
        {profiles.map((p, i) => (
          <motion.button
            key={p.id}
            type="button"
            data-nav
            {...(i === 0 ? { 'data-nav-default': true } : {})}
            onClick={() => (play('select'), onPick(p.id))}
            whileFocus={reduce ? undefined : { scale: 1.1, y: -6 }}
            transition={{ type: 'spring', stiffness: 520, damping: 34, mass: 0.7 }}
            className="group flex w-[11rem] flex-col items-center gap-[1rem] rounded-[1.6rem] p-[1rem] outline-none"
          >
            <span className="rounded-full ring-[0.22rem] ring-transparent ring-offset-[0.25rem] ring-offset-ground transition-none group-focus:ring-ink">
              <Avatar name={p.name} color={p.color} size={8} />
            </span>
            <span className="max-w-full truncate text-[1.5rem] font-semibold text-muted group-focus:text-ink">{p.name}</span>
            {p.kid && <span className="-mt-[0.7rem] rounded-full bg-white/10 px-[0.7rem] py-[0.1rem] text-[1rem] font-semibold text-muted">{t('kidBadge')}</span>}
          </motion.button>
        ))}
      </div>
    </main>
  );
}

/** Root text size follows the screen (720p, 1080p and 4K look the same) times the chosen text size. */
function useScreenScale(scale: number) {
  useEffect(() => {
    document.documentElement.classList.add('tv');
    document.documentElement.style.setProperty('--ui-scale', String(scale || 1));
  }, [scale]);
}

export function TV() {
  const [state, setState] = useState<State | null>(null);
  const [lib, setLib] = useState<Library | null>(null);
  const [offline, setOffline] = useState(false);
  const [view, setView] = useState<View>('home');
  // A kid profile stays on across restarts (localStorage); others last until Couch closes.
  const [profile, setProfile] = useState<string | null>(() => localStorage.getItem('couch-kid') ?? sessionStorage.getItem('couch-profile'));
  const [askParent, setAskParent] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [power, setPower] = useState(false);
  const [options, setOptions] = useState<Item | null>(null);
  const [launching, setLaunching] = useState<Item | null>(null);
  const [idle, setIdle] = useState(false);
  const idleRef = useRef(false);
  idleRef.current = idle;
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState<'recent' | 'az'>('recent');
  const [calm, setCalm] = useState(false);
  const [query, setQuery] = useState('');
  const [seenPad, setSeenPad] = useState<PadKind>('keyboard');
  const toastTimer = useRef(0);
  const lastInput = useRef(Date.now());
  const doneLaunching = useCallback(() => setLaunching(null), []);
  const wake = useCallback(() => {
    lastInput.current = Date.now();
    setIdle(false);
  }, []);

  const lang = pickLang(state?.settings.language);
  const t = useCallback((k: Key, v?: Record<string, string | number>) => translate(lang, k, v), [lang]);
  useScreenScale(state?.settings.text_size ?? 1);
  useEffect(() => setSounds(state?.settings.sounds !== false), [state?.settings.sounds]);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const say = useCallback((text: string) => {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  const load = useCallback(async () => {
    try {
      const s = await api<State>('/api/state');
      setState(s);
      setLib(await api<Library>(`/api/library?profile=${profile ?? ''}`));
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, [profile]);

  useEffect(() => {
    load();
  }, [load]);

  // Live events: phones connecting, library changes, text typed on a phone while Couch is in front.
  useEffect(() => {
    let ws: WebSocket | null = null;
    let stop = false;
    const connect = () => {
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      const report = () => ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ t: 'front', front: document.visibilityState === 'visible' && document.hasFocus() }));
      ws.onopen = () => {
        ws?.send(JSON.stringify({ t: 'hello', role: 'tv' }));
        report();
        if (offline) load();
      };
      window.addEventListener('focus', report);
      window.addEventListener('blur', report);
      document.addEventListener('visibilitychange', report);
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.t === 'phones') {
          setState((s) => (s ? { ...s, phones: m.n } : s));
          if (m.joined) say(translate(lang, 'phoneConnected'));
        }
        if (m.t === 'library' || m.t === 'settings') load();
        if (m.t === 'type') typeIntoPage(String(m.s ?? ''));
      };
      ws.onclose = () => {
        window.removeEventListener('focus', report);
        window.removeEventListener('blur', report);
        document.removeEventListener('visibilitychange', report);
        if (!stop) setTimeout(connect, 2000);
      };
    };
    connect();
    return () => {
      stop = true;
      ws?.close();
    };
  }, [load, lang, say]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Text from the phone: into the focused field, or into Search. Accents and ñ work this way. */
  const typeIntoPage = (s: string) => {
    const el = document.activeElement as HTMLInputElement | null;
    if (el && el.tagName === 'INPUT' && el.type !== 'checkbox') {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(el, el.value + s);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      setView('search');
      setQuery((q) => q + s);
    }
  };

  const profiles = state?.settings.profiles ?? [];
  const me = profiles.find((p) => p.id === profile) ?? profiles[0];
  const favs = lib?.favorites ?? [];
  const hidden = state?.settings.hidden ?? [];
  const kid = !!me?.kid;
  const allowed = me?.allowed;
  const items = useMemo(() => (lib?.items ?? []).filter((i) => !hidden.includes(i.id) && (!kid || (allowed ?? []).includes(i.id))), [lib, hidden, kid, allowed]);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      const id = (e.target as HTMLElement | null)?.closest?.('[data-item]')?.getAttribute('data-item');
      setFocusedId(id ?? null);
    };
    document.addEventListener('focusin', onFocus);
    return () => document.removeEventListener('focusin', onFocus);
  }, []);
  const focused = useMemo(() => items.find((i) => i.id === focusedId) ?? null, [items, focusedId]);
  // Tiles get one stable open handler, so a focus move re-renders only the tiles whose focus changed.
  const openRef = useRef<(i: Item) => void>(() => {});
  const openTile = useCallback((i: Item) => openRef.current(i), []);

  const open = async (i: Item) => {
    try {
      const r = await api<{ ok: boolean; message?: string }>('/api/launch', { id: i.id, profile: me?.id });
      if (r.ok) {
        play('launch');
        setOptions(null);
        setLaunching(i);
      }
      else say(r.message ?? t('couldNotOpen', { title: i.title }));
    } catch (e) {
      const code = (e as { data?: { code?: string } }).data?.code;
      say(code === 'kid_blocked' ? t('kidBlocked') : (e as Error).message || t('couldNotOpen', { title: i.title }));
    }
    api<Library>(`/api/library?profile=${me?.id ?? ''}`).then(setLib).catch(() => {});
  };

  const focusedItem = () => {
    const id = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-item]')?.dataset.item;
    return items.find((i) => i.id === id) ?? null;
  };

  const toggleFavorite = async (it: Item | null = focusedItem()) => {
    if (!it || !me) return;
    const was = favs.includes(it.id);
    await api('/api/profiles', { action: 'favorite', id: me.id, item: it.id });
    say(was ? t('removedFav') : t('addedFav'));
    load();
  };

  const hide = async (it: Item) => {
    await api('/api/settings', { hidden: [...hidden, it.id] });
    say(t('hidden', { title: it.title }));
    load();
  };

  const go = (v: View) => {
    setView(v);
    (document.activeElement as HTMLElement | null)?.blur();
  };

  // Leaving a kid profile (to another profile or to Settings) needs the parent PIN.
  const switchProfile = () => {
    if (kid) return setAskParent(true);
    sessionStorage.removeItem('couch-profile');
    setProfile(null);
  };
  const views = kid ? VIEWS.filter((v) => v !== 'settings') : VIEWS;
  const reduceMotion = useReducedMotion();
  const dialogOpen = power || !!options || !!launching || askParent;
  useNav({
    back: () => {
      if (askParent) return setAskParent(false);
      if (launching) return setLaunching(null);
      if (options) return setOptions(null);
      if (power) return setPower(false);
      if (view !== 'home') go('home');
    },
    search: () => !dialogOpen && go('search'),
    menu: () => !dialogOpen && (kid ? setAskParent(true) : go('settings')),
    favorite: () => !dialogOpen && toggleFavorite(),
    options: () => {
      if (dialogOpen) return;
      const it = focusedItem();
      if (it) (play('select'), setOptions(it));
    },
    section: (d) => {
      if (dialogOpen) return;
      go(views[(views.indexOf(view) + d + views.length) % views.length]);
    },
    activity: () => {
      lastInput.current = Date.now();
      setCalm(false);
    },
    pad: (k) => setSeenPad(k),
    wake: () => {
      if (!idleRef.current) return false;
      wake();
      return true;
    },
  });

  // Calm: nobody has pressed anything for 8 seconds, so the hero may drift (and stops at the next press).
  useEffect(() => {
    const id = setInterval(() => setCalm(Date.now() - lastInput.current > 8_000), 1_000);
    return () => clearInterval(id);
  }, []);

  // Dim when idle (OLED care). Never while something is opening.
  const idleMinutes = state?.settings.idle_minutes ?? 10;
  useEffect(() => {
    if (!idleMinutes) return;
    const id = setInterval(() => {
      if (!launching && Date.now() - lastInput.current > idleMinutes * 60_000) setIdle(true);
    }, 5_000);
    return () => clearInterval(id);
  }, [idleMinutes, launching]);

  // Put focus somewhere sensible whenever the screen changes.
  useEffect(() => {
    const id = setTimeout(() => {
      if (document.querySelector('[data-trap]')) return;
      const a = document.activeElement;
      if (!a || a === document.body || !a.closest('main')) focusEl(document.querySelector<HTMLElement>('main [data-nav-default]') ?? document.querySelector<HTMLElement>('main [data-nav]'));
    }, 60);
    return () => clearTimeout(id);
  }, [view, lib, profile]);

  const games = useMemo(() => items.filter((i) => i.kind === 'game').sort((a, b) => a.title.localeCompare(b.title, lang)), [items, lang]);
  const grid = useMemo(() => {
    const g = games.filter((x) => filter === 'all' || x.source === filter);
    return sort === 'recent' ? [...g].sort((a, b) => b.last_played - a.last_played || a.title.localeCompare(b.title, lang)) : g;
  }, [games, filter, sort, lang]);
  const settledFocus = useSettled(focused, 160);
  const watch = items.filter((i) => i.kind === 'watch');
  const music = items.filter((i) => i.kind === 'music');
  const apps = items.filter((i) => i.kind === 'app');
  const favorites = favs.map((f) => items.find((i) => i.id === f)).filter((i): i is Item => !!i);
  const recent = (lib?.recent ?? []).filter((i) => items.some((x) => x.id === i.id));
  const sources = [...new Set(games.map((g) => g.source))];

  const kind: PadKind = state?.settings.button_labels && state.settings.button_labels !== 'auto' ? (state.settings.button_labels as PadKind) : seenPad;

  if (offline && !state) {
    return (
      <LangContext.Provider value={lang}>
        <div className="flex h-full items-center justify-center px-[3.5rem] text-center">
          <p className="max-w-[36rem] text-[1.6rem] text-muted" role="alert">{t('serverDown')}</p>
        </div>
      </LangContext.Provider>
    );
  }

  if (state && profiles.length > 1 && !profile) {
    return (
      <LangContext.Provider value={lang}>
        <ProfilePicker
          t={t}
          profiles={profiles}
          onPick={(id) => {
            sessionStorage.setItem('couch-profile', id);
            if (profiles.find((p) => p.id === id)?.kid) localStorage.setItem('couch-kid', id);
            else localStorage.removeItem('couch-kid');
            setProfile(id);
            setView('home');
          }}
        />
        <Hints kind={kind} actions={['open']} floating />
      </LangContext.Provider>
    );
  }

  const tabs = ([['home', 'home'], ['games', 'games'], ['watch', 'watch'], ['search', 'search'], ['settings', 'settings']] as [View, Key][]).filter(([v]) => views.includes(v));
  const hints: Action[] = view === 'settings' || view === 'search' ? ['open', 'back', 'sections'] : ['open', 'back', 'fav', 'options', 'search', ...(kid ? [] : (['settings'] as Action[]))];
  const noGames = lib && !games.length;

  const heroView = view === 'home' || view === 'games' || view === 'watch';
  openRef.current = open;
  const share = launching ? launching.id : focusedId;
  const countLabel = (n: number) => t(n === 1 ? 'gameCount' : 'gamesCount', { n });

  return (
    <LangContext.Provider value={lang}>
      <div className="relative flex h-full flex-col overflow-hidden" aria-hidden={idle || undefined}>
        <Backdrop item={heroView ? settledFocus : null} calm={calm && !dialogOpen} dim={view === 'games' ? 0.35 : 0} />
        {!heroView && <div aria-hidden="true" className="pointer-events-none fixed inset-0 bg-[radial-gradient(80%_60%_at_20%_0%,rgb(79_216_235/0.08),transparent_70%)]" />}
        {/* The header grows with Text size only up to Large, so it never runs off the screen. Sizes inside are in em. */}
        <header className="relative z-10 flex h-[4.6em] shrink-0 items-center gap-[1.4em] whitespace-nowrap px-[3.6em] pt-[0.8em]" style={{ fontSize: 'calc(1rem * min(1, 1.2 / var(--ui-scale, 1)))' }}>
          <span className="on-art text-[1.55em] font-extrabold tracking-[-0.03em]">Couch</span>
          <nav className="flex gap-[0.2em]" aria-label={t('hintSections')}>
            {tabs.map(([v, label]) => (
              <button key={v} type="button" data-nav onClick={() => go(v)} aria-current={view === v ? 'page' : undefined} className={`chip relative rounded-full px-[1em] py-[0.42em] text-[1.1em] font-semibold ${view === v ? 'text-ground' : 'on-art text-ink/80'}`}>
                {view === v && <motion.span layoutId="tab-pill" className="absolute inset-0 -z-10 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 520, damping: 38 }} />}
                {t(label)}
              </button>
            ))}
          </nav>
          <span className="flex-1" />
          {state?.demo && <span className="rounded-full bg-warn/15 px-[0.8em] py-[0.25em] text-[0.9em] font-semibold text-warn">{t('simulated')}</span>}
          {(state?.phones ?? 0) > 0 && (
            <span className="on-art flex items-center gap-[0.4em] text-[1.05em] text-ink/85" aria-label={t(state!.phones === 1 ? 'phonesNow' : 'phonesNowPlural', { n: state!.phones })}>
              <svg width="1em" height="1em" viewBox="0 0 20 20" aria-hidden="true"><rect x="5" y="1.5" width="10" height="17" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><circle cx="10" cy="15.2" r="1" fill="currentColor" /></svg>
              <span className="num">{state?.phones}</span>
            </span>
          )}
          <Clock className="on-art text-[1.4em] font-semibold" />
          {me && (
            <button type="button" data-nav onClick={switchProfile} aria-label={t('switchProfile', { name: me.name })} className="focus-ring rounded-full">
              <Avatar name={me.name} color={me.color} />
            </button>
          )}
          <button type="button" data-nav onClick={() => setPower(true)} aria-label={t('power')} className="chip flex h-[2.3em] w-[2.3em] shrink-0 items-center justify-center rounded-full bg-white/10">
            <svg width="1.1em" height="1.1em" viewBox="0 0 22 22" aria-hidden="true"><path d="M11 3v8M6.2 5.8a7 7 0 1 0 9.6 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </button>
        </header>

        {(view === 'home' || view === 'watch') && (
          <HeroInfo item={focused} lang={lang}>
            {focused && (
              <p className="on-art mt-[0.9rem] flex items-center gap-[1.4rem] text-[1.1rem] font-semibold text-ink/85">
                <span className="flex items-center gap-[0.5rem]"><HintGlyph kind={kind} action="open" />{focused.kind === 'game' ? t('play') : t('openApp')}</span>
                <span className="flex items-center gap-[0.5rem]"><HintGlyph kind={kind} action="options" />{t('details')}</span>
              </p>
            )}
          </HeroInfo>
        )}
        <main className="rows no-scrollbar relative min-h-0 flex-1 overflow-y-auto pb-[1.5rem]">
          <h1 className="sr-only">{t(tabs.find(([v]) => v === view)?.[1] ?? 'home')}</h1>
          {!lib && (
            <div className="px-[3.6rem]" aria-busy="true" aria-label={t('loading')}>
              <div className="mb-[1rem] h-[1.4rem] w-[9rem] rounded-full bg-white/8" />
              <div className="flex gap-[1.3rem]">{[0, 1, 2, 3, 4].map((i) => <motion.div key={i} className="h-[12.375rem] w-[22rem] shrink-0 rounded-[0.9rem] bg-white/6" initial={{ opacity: 0.5 }} animate={{ opacity: [0.5, 0.9] }} transition={{ duration: 0.3, repeat: Infinity, repeatType: 'reverse', repeatDelay: 0.5, delay: i * 0.08 }} />)}</div>
            </div>
          )}
          {lib && view === 'home' && (
            <>
              <Row id="continue" title={t('rowContinue')} items={recent.slice(0, 8)} onOpen={openTile} shape="wide" favs={favs} share={share} />
              <Row id="favourites" title={t('rowFavourites')} items={favorites} onOpen={openTile} favs={favs} share={share} />
              {noGames ? null : <Row id="games" title={t('rowGames')} items={games} onOpen={openTile} favs={favs} share={share} count={countLabel(games.length)} />}
              <Row id="watch" title={t('rowWatch')} items={watch} onOpen={openTile} favs={favs} shape="card" share={share} />
              <Row id="music" title={t('rowMusic')} items={music} onOpen={openTile} favs={favs} shape="card" share={share} />
              <Row id="apps" title={t('rowApps')} items={apps} onOpen={openTile} favs={favs} shape="card" share={share} />
              {!items.length && <EmptyState text={t(kid ? 'kidEmpty' : 'emptyLibrary')} />}
            </>
          )}
          {lib && view === 'games' && (
            <div className="px-[3.6rem] pt-[0.4rem]">
              <div className="mb-[0.6rem] flex flex-wrap items-center gap-[0.6rem]">
                <p className="mr-[1rem] text-[2.2rem] font-extrabold tracking-[-0.02em]">{t('games')} <span className="text-[1.3rem] font-semibold text-muted">{countLabel(grid.length)}</span></p>
                {['all', ...sources].map((src) => (
                  <Btn key={src} aria-pressed={filter === src} onClick={() => setFilter(src)} className={`rounded-full px-[1.1rem] py-[0.42rem] text-[1.1rem] font-semibold ${filter === src ? '!bg-accent !text-accent-ink' : ''}`}>
                    {src === 'all' ? t('all') : SOURCE_KEY[src] ? t(SOURCE_KEY[src]) : src}
                  </Btn>
                ))}
                <span className="mx-[0.4rem] h-[1.6rem] w-px bg-white/15" aria-hidden="true" />
                {(['recent', 'az'] as const).map((o) => (
                  <Btn key={o} aria-pressed={sort === o} onClick={() => setSort(o)} tone="ghost" className={`rounded-full px-[1rem] py-[0.42rem] text-[1.1rem] font-semibold ${sort === o ? 'text-ink underline decoration-accent decoration-[0.15rem] underline-offset-[0.4rem]' : 'text-muted'}`}>
                    {t(o === 'recent' ? 'sortRecent' : 'sortAZ')}
                  </Btn>
                ))}
              </div>
              <motion.div layout={!reduceMotion} data-row="grid" className="grid grid-cols-[repeat(auto-fill,minmax(8.6rem,1fr))] gap-x-[1.3rem] gap-y-[1.6rem] py-[1rem]">
                {grid.map((g) => <Tile key={g.id} item={g} shape="fill" onOpen={openTile} fav={favs.includes(g.id)} share={share === g.id} />)}
              </motion.div>
              {!games.length && <EmptyState text={t(kid ? 'kidEmpty' : 'emptyLibrary')} />}
            </div>
          )}
          {lib && view === 'watch' && (
            <>
              <Row id="watch-big" title={t('rowWatch')} items={watch} onOpen={openTile} shape="card" favs={favs} share={share} />
              <Row id="music-big" title={t('rowMusic')} items={music} onOpen={openTile} shape="card" favs={favs} share={share} />
              <Row id="apps-big" title={t('rowApps')} items={apps} onOpen={openTile} shape="card" favs={favs} share={share} />
              <p className="max-w-[52rem] px-[3.6rem] text-[1.1rem] leading-snug text-muted">{t('streamingNote')}</p>
            </>
          )}
          {view === 'search' && <Search items={items} onOpen={openTile} query={query} setQuery={setQuery} kid={kid} />}
          {view === 'settings' && state && !kid && <Settings state={state} reload={load} say={say} />}
        </main>

        <Hints kind={kind} actions={hints} />

        <AnimatePresence>
          {toast && (
            <motion.div initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }} role="status" className="fixed bottom-[4.8rem] left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-[1.6rem] py-[0.7rem] text-[1.2rem] font-semibold text-ground shadow-[0_1rem_2.5rem_rgb(0_0_0/0.5)]">
              {toast}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {options && (
            <GamePage
              key={options.id}
              item={options}
              fav={favs.includes(options.id)}
              kid={kid}
              onPlay={() => open(options)}
              onFav={() => toggleFavorite(options)}
              onHide={() => { const it = options; setOptions(null); hide(it); }}
              onClose={() => setOptions(null)}
            />
          )}
        </AnimatePresence>

        {askParent && (
          <PinPad
            title={t('parentPinEnter')}
            onCancel={() => setAskParent(false)}
            onSubmit={async (pin) => {
              try {
                await api('/api/parent', { action: 'check', pin });
              } catch (e) {
                return (e as { data?: { code?: string } }).data?.code === 'locked' ? t('parentPinLocked') : t('parentPinWrong');
              }
              setAskParent(false);
              localStorage.removeItem('couch-kid');
              sessionStorage.removeItem('couch-profile');
              setProfile(null);
              setView('home');
              return null;
            }}
          />
        )}

        <AnimatePresence>
          {power && (
            <Dialog label={t('power')}>
              <h2 className="mb-[1rem] text-[1.8rem] font-bold">{t('power')}</h2>
              {([['sleep', 'sleep', 'sleepHint'], ['restart', 'restart', ''], ['shutdown', 'shutdown', '']] as const).map(([a, label, hint]) => (
                <MenuButton
                  key={a}
                  label={t(label)}
                  hint={hint ? t(hint) : undefined}
                  onClick={async () => {
                    setPower(false);
                    const r = await api<{ ok: boolean; message?: string }>('/api/power', { action: a }).catch(() => ({ ok: false, message: undefined }));
                    say(r.message ?? (r.ok ? `${t(label)}…` : t('didntWork')));
                  }}
                />
              ))}
              <MenuButton label={t('cancel')} onClick={() => setPower(false)} />
            </Dialog>
          )}
        </AnimatePresence>

        <AnimatePresence>{launching && <Launching item={launching} onDone={doneLaunching} />}</AnimatePresence>
      </div>
      {/* No exit fade: waking is a button press, and it should feel instant. */}
      {idle && <Idle onWake={wake} />}
    </LangContext.Provider>
  );
}

function HintGlyph({ kind, action }: { kind: PadKind; action: Action }) {
  return <Glyph kind={kind} action={action} />;
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="mx-[3.6rem] mt-[1rem] flex max-w-[46rem] items-start gap-[1.4rem] rounded-[1.4rem] bg-white/6 p-[1.6rem]">
      <svg width="3rem" height="3rem" viewBox="0 0 48 48" aria-hidden="true" className="shrink-0 text-muted"><rect x="6" y="12" width="36" height="24" rx="12" fill="none" stroke="currentColor" strokeWidth="3" /><path d="M16 20v8M12 24h8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /><circle cx="31" cy="21.5" r="2.2" fill="currentColor" /><circle cx="35" cy="26.5" r="2.2" fill="currentColor" /></svg>
      <p className="text-[1.35rem] leading-snug text-ink/85">{text}</p>
    </div>
  );
}
