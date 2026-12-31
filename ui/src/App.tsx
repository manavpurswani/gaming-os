import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Avatar, Clock, Hints, type Action } from './Bits';
import { LangContext, pickLang, translate, type Key, type Lang } from './i18n';
import { api, focusEl, useNav, type PadKind } from './nav';
import { Dialog, Idle, Launching, MenuButton, PinPad } from './Overlays';
import { Search } from './Search';
import { Settings } from './Settings';
import { Tile, type Item } from './Tile';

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
    language: string; text_size: number; button_labels: string; idle_minutes: number; hidden: string[]; parent_pin_set: boolean;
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

function Row({ id, title, items, onOpen, size, favs }: { id: string; title: string; items: Item[]; onOpen: (i: Item) => void; size?: 'md' | 'lg'; favs: string[] }) {
  if (!items.length) return null;
  return (
    <section className="mb-[1.6rem]" aria-label={title}>
      <h2 className="mb-[0.2rem] px-[3.5rem] text-[1.3rem] font-bold text-ink/90">{title}</h2>
      <div data-row={id} className="no-scrollbar flex gap-[1.1rem] overflow-x-auto px-[3.5rem] py-[0.8rem]">
        {items.map((i) => <Tile key={i.id} item={i} size={size} onOpen={onOpen} fav={favs.includes(i.id)} />)}
      </div>
    </section>
  );
}

const SOURCE_KEY: Record<string, Key> = { steam: 'srcSteam', shortcut: 'srcShortcut', heroic: 'srcHeroic', lutris: 'srcLutris', retroarch: 'srcRetroarch', service: 'srcService', flatpak: 'srcFlatpak' };

function ago(lang: Lang, epoch: number): string {
  if (!epoch) return '';
  const days = Math.floor((Date.now() / 1000 - epoch) / 86400);
  if (days < 1) return translate(lang, 'playedToday');
  if (days === 1) return translate(lang, 'playedYesterday');
  if (days < 30) return translate(lang, 'playedDaysAgo', { n: days });
  return translate(lang, 'playedOn', { date: new Date(epoch * 1000).toLocaleDateString(lang, { month: 'short', day: 'numeric' }) });
}

/** Like a console: whatever has focus lights the room behind everything, its art blurred and dim. */
function Ambient({ item }: { item: Item | null }) {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
      <AnimatePresence>
        {item && (
          <motion.div key={item.id} initial={{ opacity: reduce ? 1 : 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: 'easeOut' }} className="absolute inset-0">
            {item.art && item.art_style !== 'icon' ? (
              <img src={item.art} alt="" className="h-full w-full scale-125 object-cover opacity-50 blur-[70px] saturate-150" />
            ) : (
              <div className="h-full w-full opacity-45" style={{ background: `radial-gradient(60% 70% at 30% 20%, ${item.color || '#2a3140'}, transparent 70%)` }} />
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <div className="absolute inset-0 bg-gradient-to-b from-ground/40 via-ground/75 to-ground" />
    </div>
  );
}

/** The focused item's name and details, in a slot of fixed height so rows never jump. */
function Marquee({ item, lang }: { item: Item | null; lang: Lang }) {
  const reduce = useReducedMotion();
  const src = item ? (SOURCE_KEY[item.source] ? translate(lang, SOURCE_KEY[item.source]) : item.source) : '';
  return (
    <div className="h-[5.6rem] shrink-0 px-[3.5rem]">
      {item && (
        <motion.div key={item.id} initial={{ y: reduce ? 0 : 6 }} animate={{ y: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }}>
          <p className="truncate text-[2.6rem] font-extrabold leading-tight tracking-tight">{item.title}</p>
          <p className="mt-[0.1rem] text-[1.15rem] text-muted">{[src, ago(lang, item.last_played), item.note.toLowerCase() === item.source ? '' : item.note].filter(Boolean).join('  ·  ')}</p>
        </motion.div>
      )}
    </div>
  );
}

function ProfilePicker({ profiles, onPick, t }: { profiles: Profile[]; onPick: (id: string) => void; t: (k: Key) => string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center">
      <h1 className="mb-[2.4rem] text-[2.4rem] font-bold">{t('whoIsPlaying')}</h1>
      <div className="flex flex-wrap justify-center gap-[2rem]">
        {profiles.map((p, i) => (
          <button key={p.id} type="button" data-nav {...(i === 0 ? { 'data-nav-default': true } : {})} onClick={() => onPick(p.id)} className="tile flex w-[10rem] flex-col items-center gap-[0.9rem] rounded-[1.4rem] p-[1.2rem]">
            <Avatar name={p.name} color={p.color} size={7} />
            <span className="max-w-full truncate text-[1.4rem] font-semibold">{p.name}</span>
            {p.kid && <span className="-mt-[0.6rem] text-[1rem] text-muted">{t('kidBadge')}</span>}
          </button>
        ))}
      </div>
    </div>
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

  const open = async (i: Item) => {
    try {
      const r = await api<{ ok: boolean; message?: string }>('/api/launch', { id: i.id, profile: me?.id });
      if (r.ok) setLaunching(i);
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
      if (it) setOptions(it);
    },
    section: (d) => {
      if (dialogOpen) return;
      go(views[(views.indexOf(view) + d + views.length) % views.length]);
    },
    activity: () => {
      lastInput.current = Date.now();
    },
    pad: (k) => setSeenPad(k),
    wake: () => {
      if (!idleRef.current) return false;
      wake();
      return true;
    },
  });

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

  return (
    <LangContext.Provider value={lang}>
      <div className="relative flex h-full flex-col overflow-hidden" aria-hidden={idle || undefined}>
        <Ambient item={view === 'settings' || view === 'search' ? null : focused} />
        {/* The header grows with Text size only up to Large, so it never runs off the screen. Sizes inside are in em. */}
        <header className="relative flex h-[5em] shrink-0 items-center gap-[1.6em] whitespace-nowrap px-[3.5em] pt-[0.6em]" style={{ fontSize: 'calc(1rem * min(1, 1.2 / var(--ui-scale, 1)))' }}>
          <span className="text-[1.5em] font-extrabold tracking-tight">Couch</span>
          <nav className="flex gap-[0.3em]" aria-label={t('hintSections')}>
            {tabs.map(([v, label]) => (
              <button key={v} type="button" data-nav onClick={() => go(v)} aria-current={view === v ? 'page' : undefined} className={`rounded-full px-[1em] py-[0.4em] text-[1.1em] font-semibold ${view === v ? 'bg-ink text-ground' : 'text-ink/80'}`}>
                {t(label)}
              </button>
            ))}
          </nav>
          <span className="flex-1" />
          {state?.demo && <span className="rounded-full bg-warn/15 px-[0.8em] py-[0.25em] text-[0.9em] font-semibold text-warn">{t('simulated')}</span>}
          {(state?.phones ?? 0) > 0 && (
            <span className="flex items-center gap-[0.4em] text-[1.05em] text-muted" aria-label={t(state!.phones === 1 ? 'phonesNow' : 'phonesNowPlural', { n: state!.phones })}>
              <svg width="1em" height="1em" viewBox="0 0 20 20" aria-hidden="true"><rect x="5" y="1.5" width="10" height="17" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><circle cx="10" cy="15.2" r="1" fill="currentColor" /></svg>
              <span className="num">{state?.phones}</span>
            </span>
          )}
          <Clock className="text-[1.4em] font-semibold" />
          {me && (
            <button
              type="button"
              data-nav
              onClick={switchProfile}
              aria-label={t('switchProfile', { name: me.name })}
              className="rounded-full"
            >
              <Avatar name={me.name} color={me.color} />
            </button>
          )}
          <button type="button" data-nav onClick={() => setPower(true)} aria-label={t('power')} className="flex h-[2.3em] w-[2.3em] shrink-0 items-center justify-center rounded-full bg-surface">
            <svg width="1.1em" height="1.1em" viewBox="0 0 22 22" aria-hidden="true"><path d="M11 3v8M6.2 5.8a7 7 0 1 0 9.6 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </button>
        </header>

        {(view === 'home' || view === 'games' || view === 'watch') && <div className="relative"><Marquee item={focused} lang={lang} /></div>}
        <main className="no-scrollbar relative min-h-0 flex-1 overflow-y-auto pb-[1.5rem]">
          <h1 className="sr-only">{t(tabs.find(([v]) => v === view)?.[1] ?? 'home')}</h1>
          {!lib && (
            <div className="px-[3.5rem]" aria-busy="true">
              <div className="mb-[0.6rem] h-[1.3rem] w-[8rem] rounded bg-surface" />
              <div className="flex gap-[1.1rem]">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-[16.5rem] w-[11rem] rounded-[0.9rem] bg-surface" />)}</div>
            </div>
          )}
          {lib && view === 'home' && (
            <>
              <Row id="continue" title={t('rowContinue')} items={recent.slice(0, 8)} onOpen={open} size="lg" favs={favs} />
              <Row id="favourites" title={t('rowFavourites')} items={favorites} onOpen={open} favs={favs} />
              {noGames ? null : <Row id="games" title={t('rowGames')} items={games} onOpen={open} favs={favs} />}
              <Row id="watch" title={t('rowWatch')} items={watch} onOpen={open} favs={favs} size={noGames ? 'lg' : 'md'} />
              <Row id="music" title={t('rowMusic')} items={music} onOpen={open} favs={favs} />
              <Row id="apps" title={t('rowApps')} items={apps} onOpen={open} favs={favs} />
              {!items.length && <p className="max-w-[44rem] px-[3.5rem] text-[1.4rem] leading-snug text-muted">{t(kid ? 'kidEmpty' : 'emptyLibrary')}</p>}
            </>
          )}
          {lib && view === 'games' && (
            <div className="px-[3.5rem]">
              <div className="mb-[1rem] flex flex-wrap gap-[0.5rem]">
                {['all', ...sources].map((s) => (
                  <button key={s} type="button" data-nav aria-pressed={filter === s} onClick={() => setFilter(s)} className={`rounded-full px-[1rem] py-[0.35rem] text-[1.05rem] font-semibold ${filter === s ? 'bg-accent text-accent-ink' : 'bg-surface text-muted'}`}>
                    {s === 'all' ? t('all') : SOURCE_KEY[s] ? t(SOURCE_KEY[s]) : s}
                  </button>
                ))}
              </div>
              <div data-row="grid" className="grid grid-cols-[repeat(auto-fill,8.5rem)] gap-[1.2rem] py-[0.4rem]">
                {games.filter((g) => filter === 'all' || g.source === filter).map((g) => <Tile key={g.id} item={g} onOpen={open} fav={favs.includes(g.id)} />)}
              </div>
              {!games.length && <p className="text-[1.3rem] text-muted">{t(kid ? 'kidEmpty' : 'emptyLibrary')}</p>}
            </div>
          )}
          {lib && view === 'watch' && (
            <>
              <Row id="watch-big" title={t('rowWatch')} items={watch} onOpen={open} size="lg" favs={favs} />
              <Row id="music-big" title={t('rowMusic')} items={music} onOpen={open} size="lg" favs={favs} />
              <Row id="apps-big" title={t('rowApps')} items={apps} onOpen={open} favs={favs} />
              <p className="max-w-[48rem] px-[3.5rem] text-[1rem] text-muted">{t('streamingNote')}</p>
            </>
          )}
          {view === 'search' && <Search items={items} onOpen={open} query={query} setQuery={setQuery} kid={kid} />}
          {view === 'settings' && state && !kid && <Settings state={state} reload={load} say={say} />}
        </main>

        <Hints kind={kind} actions={hints} />

        <AnimatePresence>
          {toast && (
            <motion.div initial={{ y: 16 }} animate={{ y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }} role="status" className="fixed bottom-[4.6rem] left-1/2 z-30 -translate-x-1/2 rounded-full bg-ink px-[1.4rem] py-[0.6rem] text-[1.15rem] font-semibold text-ground">
              {toast}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {options && (
            <Dialog label={t('options')}>
              <p className="mb-[0.2rem] text-[0.95rem] text-muted">{t('options')}</p>
              <h2 className="mb-[1rem] truncate text-[1.6rem] font-bold">{options.title}</h2>
              <MenuButton tone="accent" label={t('open')} onClick={() => { const it = options; setOptions(null); open(it); }} />
              <MenuButton label={favs.includes(options.id) ? t('removeFav') : t('addFav')} onClick={() => { const it = options; setOptions(null); toggleFavorite(it); }} />
              {!kid && <MenuButton label={t('hide')} onClick={() => { const it = options; setOptions(null); hide(it); }} />}
              <MenuButton label={t('cancel')} onClick={() => setOptions(null)} />
            </Dialog>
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
