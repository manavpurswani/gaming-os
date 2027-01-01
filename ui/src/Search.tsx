import { useEffect, useRef, useState } from 'react';
import { Btn } from './Bits';
import { useT } from './i18n';
import { api } from './nav';
import { Tile, type Item } from './Tile';

const KEYS = 'abcdefghijklmnopqrstuvwxyz1234567890'.split('');

interface Offer { provider: string; kind: string; service: string | null; on_this_box: boolean }
interface WatchResult { title: string; year: string; type: string; poster: string; offers: Offer[] }
interface WatchReply { configured: boolean; results?: WatchResult[]; error?: string; fallback?: string; region?: string }

export function Search({ items, onOpen, query, setQuery, kid = false }: { items: Item[]; onOpen: (i: Item) => void; query: string; setQuery: (f: (q: string) => string) => void; kid?: boolean }) {
  const t = useT();
  const q = query;
  const [owned, setOwned] = useState<Item[]>([]);
  const [watch, setWatch] = useState<WatchReply | null>(null);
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
    let live = true;
    setBusy(true);
    const id = setTimeout(async () => {
      const [o, w] = await Promise.all([
        api<{ owned: Item[] }>(`/api/search?q=${encodeURIComponent(q)}`).catch(() => ({ owned: [] })),
        kid ? Promise.resolve(null) : api<WatchReply>(`/api/watch?q=${encodeURIComponent(q)}`).catch(() => null),
      ]);
      if (!live) return;
      // Only what this screen may show: hidden things and, on a kid profile, anything not chosen stay out.
      setOwned(o.owned.filter((i) => items.some((x) => x.id === i.id)));
      setWatch(w);
      setBusy(false);
    }, 350);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [q, items, kid]);
  const service = (sid: string | null) => items.find((i) => i.id === `service:${sid}`);
  const key = 'h-[2.9rem] rounded-[0.8rem] text-[1.25rem] font-semibold';
  return (
    <div className="grid h-full grid-cols-[22rem_1fr] gap-[3rem] px-[3.6rem] pt-[0.6rem]">
      <div>
        <input
          ref={input}
          data-nav
          data-nav-default
          value={q}
          onChange={(e) => setQuery(() => e.target.value)}
          placeholder={t('searchPlaceholder')}
          className="focus-ring h-[3.6rem] w-full rounded-[1rem] bg-white/10 px-[1.2rem] text-[1.55rem] font-semibold outline-none placeholder:font-normal placeholder:text-muted"
          aria-label={t('search')}
        />
        <div className="mt-[1rem] grid grid-cols-6 gap-[0.45rem]" role="group" aria-label={t('keyboard')}>
          {KEYS.map((k) => (
            <Btn key={k} lift={1.12} onClick={() => setQuery((x) => x + k)} className={`${key} uppercase`}>{k}</Btn>
          ))}
          <Btn lift={1.04} onClick={() => setQuery((x) => x + ' ')} className={`${key} col-span-3 !text-[1.05rem]`}>{t('space')}</Btn>
          <Btn lift={1.06} onClick={() => setQuery((x) => x.slice(0, -1))} className={`${key} col-span-2 !text-[1.05rem]`}>{t('del')}</Btn>
          <Btn lift={1.08} onClick={() => setQuery(() => '')} className={`${key} !text-[1.05rem]`}>{t('clear')}</Btn>
        </div>
        <p className="mt-[1rem] text-[1.05rem] leading-snug text-muted">{t('phoneTyping')}</p>
      </div>
      <div className="no-scrollbar min-w-0 overflow-y-auto pb-[1.5rem]" aria-live="polite">
        {!q && <p className="mt-[0.4rem] max-w-[34rem] text-[1.8rem] font-semibold leading-snug text-ink/70">{t('searchIntro')}</p>}
        {q && (
          <>
            <h2 className="mb-[0.3rem] text-[1.4rem] font-bold">{t('inLibrary')}</h2>
            {owned.length ? (
              <div data-row="search-owned" className="no-scrollbar -mx-[1rem] flex gap-[1.3rem] overflow-x-auto px-[1rem] pb-[1.4rem] pt-[1rem]">
                {owned.map((i) => <Tile key={i.id} item={i} onOpen={onOpen} />)}
              </div>
            ) : (
              <p className="text-[1.3rem] text-muted">{busy ? `${t('searching')}…` : t('notOwned', { q })}</p>
            )}
            {!kid && <h2 className="mb-[0.5rem] mt-[1.2rem] text-[1.4rem] font-bold">{t('whereToWatch')}</h2>}
            {watch && !watch.configured && <p className="max-w-[38rem] text-[1.25rem] leading-snug text-muted">{t('addTmdb', { q })}</p>}
            {watch?.error && <p className="text-[1.1rem] text-warn">{watch.error}</p>}
            {watch?.results?.length === 0 && <p className="text-[1.1rem] text-muted">{t('nothingFound', { q })}</p>}
            <div className="space-y-[0.7rem]">
              {watch?.results?.map((r) => {
                const here = [...new Map(r.offers.filter((o) => o.on_this_box).map((o) => [o.service, o])).values()];
                const elsewhere = [...new Set(r.offers.filter((o) => !o.on_this_box).map((o) => o.provider))];
                return (
                  <div key={r.title + r.year} className="flex gap-[1rem] rounded-[1.1rem] bg-white/6 p-[0.8rem]">
                    {r.poster ? <img src={r.poster} alt="" className="h-[6rem] w-[4rem] rounded-[0.5rem] object-cover" /> : <div className="h-[6rem] w-[4rem] rounded-[0.5rem] bg-raised" />}
                    <div className="min-w-0">
                      <p className="text-[1.2rem] font-semibold">
                        {r.title} <span className="num text-muted">{r.year}</span>
                      </p>
                      <div className="mt-[0.5rem] flex flex-wrap items-center gap-[0.5rem]">
                        {here.map((o) => {
                          const s = service(o.service);
                          return s ? (
                            <Btn key={o.provider} tone="accent" onClick={() => onOpen(s)} className="rounded-full px-[1.1rem] py-[0.4rem] text-[1.1rem] font-bold">
                              {t('watchOn', { service: s.title })}
                            </Btn>
                          ) : null;
                        })}
                        {elsewhere.length > 0 && <span className="text-[1rem] text-muted">{t('alsoOn', { list: elsewhere.slice(0, 5).join(', ') })}</span>}
                        {!r.offers.length && <span className="text-[1rem] text-muted">{t('notStreaming', { region: watch.region ?? '' })}</span>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {watch?.configured && (
              <div className="mt-[1.4rem] flex items-center gap-[1rem] text-[1.05rem] text-muted">
                <img src="/tmdb.svg" alt="TMDB" className="h-[1rem] w-auto opacity-80" />
                <span>{t('tmdbNotice')}</span>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
