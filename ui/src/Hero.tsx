import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { translate, type Key, type Lang } from './i18n';
import { fallbackLook, type Item } from './Tile';

/** Follows a value, but only once it has stopped changing for `ms`: scrolling fast never flickers the hero. */
export function useSettled<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

export const SOURCE_KEY: Record<string, Key> = { steam: 'srcSteam', shortcut: 'srcShortcut', heroic: 'srcHeroic', lutris: 'srcLutris', retroarch: 'srcRetroarch', service: 'srcService', flatpak: 'srcFlatpak' };

export function ago(lang: Lang, epoch: number): string {
  if (!epoch) return '';
  const days = Math.floor((Date.now() / 1000 - epoch) / 86400);
  if (days < 1) return translate(lang, 'playedToday');
  if (days === 1) return translate(lang, 'playedYesterday');
  if (days < 30) return translate(lang, 'playedDaysAgo', { n: days });
  return translate(lang, 'playedOn', { date: new Date(epoch * 1000).toLocaleDateString(lang, { month: 'short', day: 'numeric' }) });
}

export function playtime(lang: Lang, minutes = 0): string {
  if (!minutes) return '';
  if (minutes < 60) return translate(lang, 'playedMinutes', { n: minutes });
  const h = Math.round(minutes / 6) / 10;
  return translate(lang, h === 1 ? 'playedHour' : 'playedHours', { n: h >= 10 ? Math.round(h) : h });
}

export function sourceName(lang: Lang, it: Item) {
  return SOURCE_KEY[it.source] ? translate(lang, SOURCE_KEY[it.source]) : it.source;
}

/**
 * The full-bleed picture behind everything: the focused game's hero, crossfading when focus rests.
 * Without a hero it uses the game's cover, blown up soft (a tiny image scaled up, which is cheap), and
 * without any art, a wash of the tile's colour. When nobody has pressed anything for a while it drifts
 * slowly, and it stops the moment anyone does.
 */
/** The colour wash behind an item with no hero art: its own colour when it has a real one, else the letter tile's hue. */
export function washOf(item: Item) {
  const m = /^#?([0-9a-f]{6})$/i.exec(item.color || '');
  if (m) {
    const n = parseInt(m[1], 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => v / 255);
    const max = Math.max(...c), min = Math.min(...c);
    if (max - min > 0.2) return item.color;
  }
  return fallbackLook(item.title, item.color || '').badge;
}

export function Backdrop({ item, calm, dim = 0 }: { item: Item | null; calm: boolean; dim?: number }) {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden bg-ground">
      <AnimatePresence initial={false}>
        {item && (
          <motion.div
            key={item.id}
            className="absolute inset-0"
            initial={{ opacity: reduce ? 1 : 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0 : 0.24, ease: 'easeOut' }}
          >
            <motion.div
              className="absolute inset-x-0 top-0 h-[78%] origin-[60%_40%]"
              animate={calm && !reduce ? { scale: 1.07, x: '-1.5%' } : { scale: 1, x: '0%' }}
              transition={calm && !reduce ? { duration: 24, ease: 'linear' } : { duration: 0.3, ease: 'easeOut' }}
            >
              {item.hero ? (
                <img src={item.hero} alt="" decoding="async" className="h-full w-full object-cover" />
              ) : item.art && item.art_style !== 'icon' ? (
                <div className="absolute inset-0 overflow-hidden">
                  <img src={item.art} alt="" decoding="async" className="absolute left-1/2 top-1/2 h-[3rem] w-[3rem] -translate-x-1/2 -translate-y-1/2 scale-[40] object-cover opacity-80 saturate-150" style={{ imageRendering: 'auto' }} />
                </div>
              ) : (
                <div className="h-full w-full" style={{ background: `radial-gradient(70% 90% at 70% 20%, ${washOf(item)}, transparent 75%)` }} />
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Scrims: the left side stays dark enough for the title, the bottom melts into the ground. */}
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgb(7_8_11/0.92)_0%,rgb(7_8_11/0.62)_32%,rgb(7_8_11/0.1)_62%,transparent_80%)]" />
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgb(7_8_11/0.55)_0%,transparent_16%,transparent_38%,rgb(7_8_11/0.85)_62%,var(--ground)_78%)]" />
      {dim > 0 && <div className="absolute inset-0 bg-ground" style={{ opacity: dim }} />}
    </div>
  );
}

/** The focused item's logo (or name) and details, in a slot of fixed height so the rows never move. */
export function HeroInfo({ item, lang, children }: { item: Item | null; lang: Lang; children?: React.ReactNode }) {
  const reduce = useReducedMotion();
  const [logoOk, setLogoOk] = useState<Record<string, boolean>>({});
  const meta = item ? [sourceName(lang, item), item.kind === 'game' ? playtime(lang, item.playtime) : '', ago(lang, item.last_played), item.note && item.note.toLowerCase() !== item.source ? item.note : ''].filter(Boolean) : [];
  return (
    <div className="relative h-[15.5rem] shrink-0 px-[3.6rem]">
      <AnimatePresence initial={false} mode="popLayout">
        {item && (
          <motion.div
            key={item.id}
            className="absolute bottom-[1rem] left-[3.6rem] right-[40%]"
            initial={{ opacity: reduce ? 1 : 0, y: reduce ? 0 : 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            {item.logo && logoOk[item.id] !== false ? (
              <img src={item.logo} alt={item.title} onError={() => setLogoOk((o) => ({ ...o, [item.id]: false }))} className="mb-[0.9rem] max-h-[8.5rem] max-w-[26rem] object-contain object-left-bottom drop-shadow-[0_0.3rem_1.2rem_rgb(0_0_0/0.6)]" />
            ) : (
              <p className="on-art mb-[0.6rem] line-clamp-2 text-[3.4rem] font-extrabold leading-[1.02] tracking-[-0.02em]">{item.title}</p>
            )}
            <p className="on-art flex flex-wrap items-center gap-x-[0.7rem] text-[1.3rem] font-medium text-ink/90">
              {meta.map((m, i) => (
                <span key={m} className="flex items-center gap-[0.7rem]">
                  {i > 0 && <span aria-hidden="true" className="h-[0.3rem] w-[0.3rem] rounded-full bg-ink/50" />}
                  {m}
                </span>
              ))}
            </p>
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
