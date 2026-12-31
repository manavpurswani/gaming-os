import { useEffect, useRef, useState } from 'react';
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
  const key = 'h-[2.6rem] rounded-[0.7rem] bg-surface text-[1.1rem] font-semibold';
  return (
    <div className="grid h-full grid-cols-[19rem_1fr] gap-[2.5rem] px-[3.5rem] pt-[0.5rem]">
      <div>
        <input
          ref={input}
          data-nav
          data-nav-default
          value={q}
          onChange={(e) => setQuery(() => e.target.value)}
          placeholder={t('searchPlaceholder')}
          className="h-[3.2rem] w-full rounded-[0.9rem] bg-raised px-[1rem] text-[1.35rem] outline-none placeholder:text-muted"
          aria-label={t('search')}
        />
        <div className="mt-[0.8rem] grid grid-cols-6 gap-[0.4rem]" role="group" aria-label={t('keyboard')}>
          {KEYS.map((k) => (
            <button key={k} type="button" data-nav onClick={() => setQuery((x) => x + k)} className={`${key} uppercase`}>{k}</button>
          ))}
          <button type="button" data-nav onClick={() => setQuery((x) => x + ' ')} className={`${key} col-span-3 text-[1rem]`}>{t('space')}</button>
          <button type="button" data-nav onClick={() => setQuery((x) => x.slice(0, -1))} className={`${key} col-span-2 text-[1rem]`}>{t('del')}</button>
          <button type="button" data-nav onClick={() => setQuery(() => '')} className={`${key} text-[1rem]`}>{t('clear')}</button>
        </div>
        <p className="mt-[0.8rem] text-[0.95rem] text-muted">{t('phoneTyping')}</p>
      </div>
      <div className="no-scrollbar min-w-0 overflow-y-auto pb-[1.5rem]" aria-live="polite">
        {!q && <p className="mt-[0.4rem] max-w-[34rem] text-[1.5rem] leading-snug text-muted">{t('searchIntro')}</p>}
        {q && (
          <>
            <h2 className="mb-[0.5rem] text-[1.3rem] font-bold">{t('inLibrary')}</h2>
            {owned.length ? (
              <div data-row="search-owned" className="no-scrollbar -mx-[0.5rem] flex gap-[1rem] overflow-x-auto px-[0.5rem] py-[0.8rem]">
                {owned.map((i) => <Tile key={i.id} item={i} onOpen={onOpen} />)}
              </div>
            ) : (
              <p className="text-[1.1rem] text-muted">{busy ? `${t('searching')}…` : t('notOwned', { q })}</p>
            )}
            {!kid && <h2 className="mb-[0.5rem] mt-[1.6rem] text-[1.3rem] font-bold">{t('whereToWatch')}</h2>}
            {watch && !watch.configured && <p className="max-w-[36rem] text-[1.1rem] text-muted">{t('addTmdb', { q })}</p>}
            {watch?.error && <p className="text-[1.1rem] text-warn">{watch.error}</p>}
            {watch?.results?.length === 0 && <p className="text-[1.1rem] text-muted">{t('nothingFound', { q })}</p>}
            <div className="space-y-[0.7rem]">
              {watch?.results?.map((r) => {
                const here = [...new Map(r.offers.filter((o) => o.on_this_box).map((o) => [o.service, o])).values()];
                const elsewhere = [...new Set(r.offers.filter((o) => !o.on_this_box).map((o) => o.provider))];
                return (
                  <div key={r.title + r.year} className="flex gap-[1rem] rounded-[1rem] bg-surface p-[0.7rem]">
                    {r.poster ? <img src={r.poster} alt="" className="h-[6rem] w-[4rem] rounded-[0.5rem] object-cover" /> : <div className="h-[6rem] w-[4rem] rounded-[0.5rem] bg-raised" />}
                    <div className="min-w-0">
                      <p className="text-[1.2rem] font-semibold">
                        {r.title} <span className="num text-muted">{r.year}</span>
                      </p>
                      <div className="mt-[0.5rem] flex flex-wrap items-center gap-[0.5rem]">
                        {here.map((o) => {
                          const s = service(o.service);
                          return s ? (
                            <button key={o.provider} type="button" data-nav onClick={() => onOpen(s)} className="rounded-full bg-accent px-[1rem] py-[0.35rem] text-[1rem] font-bold text-accent-ink">
                              {t('watchOn', { service: s.title })}
                            </button>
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
              <div className="mt-[1.4rem] flex items-center gap-[1rem] text-[0.85rem] text-muted">
                <img src="/tmdb.svg" alt="TMDB" className="h-[0.9rem] w-auto opacity-80" />
                <span>{t('tmdbNotice')}</span>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
