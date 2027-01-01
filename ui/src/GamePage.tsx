import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Btn } from './Bits';
import { ago, playtime, sourceName, washOf } from './Hero';
import { useT } from './i18n';
import type { Item } from './Tile';

/**
 * A game's own page, like a library details page: its hero full screen, the logo, a big Play button,
 * time played, when it was last played, where it's from, and what else you can do with it.
 * Opened with Details (O, or View / Create / − on a controller). Back closes it.
 */
export function GamePage({ item, fav, kid, onPlay, onFav, onHide, onClose }: { item: Item; fav: boolean; kid: boolean; onPlay: () => void; onFav: () => void; onHide: () => void; onClose: () => void }) {
  const t = useT();
  const reduce = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const [logoOk, setLogoOk] = useState(true);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>('[data-nav]')?.focus({ preventScroll: true });
    return () => prev?.focus?.({ preventScroll: true });
  }, []);
  const game = item.kind === 'game';
  const picture = item.hero || (item.art && item.art_style !== 'icon' ? item.art : '');
  const stats: [string, string][] = [
    ...(game ? ([[t('timePlayed'), playtime(t.lang, item.playtime) || t('neverPlayed')]] as [string, string][]) : []),
    ...(item.last_played ? ([[t('lastPlayed'), ago(t.lang, item.last_played).replace(/^(Played|Jugado) /, '')]] as [string, string][]) : []),
    [t('store'), sourceName(t.lang, item) + (item.note && item.note.toLowerCase() !== item.source ? ` · ${item.note}` : '')],
  ];
  return (
    <motion.div
      ref={box}
      data-trap
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      className="fixed inset-0 z-40 overflow-hidden bg-ground"
      initial={{ opacity: reduce ? 1 : 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
    >
      <motion.div className="absolute inset-x-0 top-0 h-[82%]" initial={{ scale: reduce ? 1 : 1.06 }} animate={{ scale: 1 }} transition={{ duration: 0.3, ease: 'easeOut' }}>
        {picture ? (
          <img src={picture} alt="" className={`h-full w-full object-cover ${item.hero ? '' : 'scale-110 opacity-70 blur-2xl'}`} />
        ) : (
          <div className="h-full w-full" style={{ background: `radial-gradient(70% 90% at 70% 20%, ${washOf(item)}, transparent 75%)` }} />
        )}
      </motion.div>
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(90deg,rgb(7_8_11/0.9)_0%,rgb(7_8_11/0.55)_38%,transparent_70%)]" />
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_bottom,transparent_30%,rgb(7_8_11/0.8)_62%,var(--ground)_80%)]" />

      <motion.div
        className="absolute bottom-[4.2rem] left-[3.6rem] right-[3.6rem]"
        initial={{ y: reduce ? 0 : 20, opacity: reduce ? 1 : 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.26, ease: 'easeOut', delay: reduce ? 0 : 0.06 }}
      >
        {item.logo && logoOk ? (
          <img src={item.logo} alt="" onError={() => setLogoOk(false)} className="mb-[1.6rem] max-h-[11rem] max-w-[32rem] object-contain object-left-bottom drop-shadow-[0_0.4rem_1.6rem_rgb(0_0_0/0.6)]" />
        ) : null}
        <h2 className={item.logo && logoOk ? 'sr-only' : 'on-art mb-[1.2rem] max-w-[40rem] text-[4rem] font-extrabold leading-[1.02] tracking-[-0.02em]'}>{item.title}</h2>

        <dl className="mb-[2rem] flex gap-[3rem]">
          {stats.map(([k, v]) => (
            <div key={k}>
              <dt className="text-[1.05rem] font-semibold uppercase tracking-[0.08em] text-muted">{k}</dt>
              <dd className="on-art mt-[0.2rem] text-[1.5rem] font-semibold">{v}</dd>
            </div>
          ))}
        </dl>

        <div className="flex items-center gap-[1rem]">
          <Btn tone="accent" lift={1.06} onClick={onPlay} className="flex items-center gap-[0.7rem] rounded-full px-[2.4rem] py-[1rem] text-[1.6rem] font-extrabold">
            <svg width="0.9em" height="0.9em" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 3.5v13l11-6.5z" fill="currentColor" /></svg>
            {game ? t('play') : t('openApp')}
          </Btn>
          <Btn onClick={onFav} className="flex items-center gap-[0.6rem] rounded-full px-[1.5rem] py-[1rem] text-[1.3rem] font-semibold">
            <span aria-hidden="true" className={fav ? 'text-warn' : ''}>{fav ? '★' : '☆'}</span>
            {fav ? t('removeFav') : t('addFav')}
          </Btn>
          {!kid && (
            <Btn onClick={onHide} className="rounded-full px-[1.5rem] py-[1rem] text-[1.3rem] font-semibold">
              {t('hide')}
            </Btn>
          )}
          <Btn tone="ghost" onClick={onClose} className="rounded-full px-[1.5rem] py-[1rem] text-[1.3rem] font-semibold text-muted">
            {t('hintBack')}
          </Btn>
        </div>
      </motion.div>
    </motion.div>
  );
}
