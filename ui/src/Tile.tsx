import { useState } from 'react';
import { useT } from './i18n';

export interface Item {
  id: string;
  kind: 'game' | 'watch' | 'music' | 'app';
  source: string;
  title: string;
  art: string;
  color: string;
  last_played: number;
  note: string;
  art_style?: '' | 'icon';
}

const SIZES = {
  portrait: { md: 'w-[8.5rem] h-[12.75rem]', lg: 'w-[11rem] h-[16.5rem]' },
  landscape: { md: 'w-[13rem] h-[7.3rem]', lg: 'w-[16rem] h-[9rem]' },
};

const rgb = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const lum = ([r, g, b]: number[]) => {
  const f = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const hslToRgb = (h: number, s: number, l: number) => {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))))));
};
const hex = (c: number[]) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/** White or near-black, whichever reads better on this colour. Used for every bit of text Couch draws on a tile. */
export function inkOn(color: string) {
  const c = rgb(color);
  if (!c) return '#fff';
  const l = lum(c);
  return 1.05 / (l + 0.05) >= (l + 0.05) / (lum([17, 17, 17]) + 0.05) ? '#fff' : '#111';
}

/** A tile with no art gets a tint and a letter badge. The tint is its own colour when it has one, else a hue picked from its name so neighbours differ. */
export function fallbackLook(title: string, color: string) {
  const c = rgb(color);
  let hue = [...title].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
  if (c) {
    const [r, g, b] = c.map((v) => v / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const sat = max === min ? 0 : (max - min) / (1 - Math.abs(max + min - 1));
    if (sat > 0.25) {
      const d = max - min;
      hue = Math.round(60 * (max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) + 360) % 360;
    }
  }
  const ground = hex(hslToRgb(hue, 0.32, 0.22));
  const badge = hex(hslToRgb(hue, 0.5, 0.45));
  return { ground, badge, badgeInk: inkOn(badge), titleInk: inkOn(ground), letter: ([...title.trim()][0] || '?').toUpperCase() };
}

/** One thing you can open. Art when there is some; otherwise a designed stand-in. */
export function Tile({ item, size = 'md', onOpen, fav }: { item: Item; size?: 'md' | 'lg'; onOpen: (i: Item) => void; fav?: boolean }) {
  const t = useT();
  const [broken, setBroken] = useState(false);
  const portrait = item.kind === 'game';
  const hasArt = !!item.art && !broken;
  const icon = hasArt && item.art_style === 'icon';
  const look = !hasArt && item.source !== 'service' ? fallbackLook(item.title, item.color) : null;
  return (
    <button
      type="button"
      data-nav
      data-item={item.id}
      onClick={() => onOpen(item)}
      className={`tile group relative shrink-0 overflow-hidden rounded-[0.9rem] text-left ${SIZES[portrait ? 'portrait' : 'landscape'][size]}`}
      style={{ background: look ? look.ground : hasArt && !icon ? 'var(--raised)' : item.color || 'var(--raised)' }}
      aria-label={`${item.title}${item.note ? `, ${item.note}` : ''}${fav ? `, ${t('rowFavourites').toLowerCase()}` : ''}`}
    >
      {icon ? (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-[0.5rem] bg-[linear-gradient(150deg,rgb(255_255_255/0.1),transparent_60%)] p-[0.6rem]">
          <img src={item.art} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className={`${portrait ? 'h-[4rem] w-[4rem]' : 'h-[3.2rem] w-[3.2rem]'} object-contain`} />
          <span className="max-w-full truncate text-[1.05rem] font-semibold" style={{ color: inkOn(item.color) }}>{item.title}</span>
        </span>
      ) : hasArt ? (
        <img src={item.art} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className="h-full w-full object-cover" />
      ) : item.source === 'service' ? (
        <span className={`absolute inset-0 flex items-end bg-[linear-gradient(150deg,rgb(255_255_255/0.16),transparent_55%,rgb(0_0_0/0.3))] p-[0.8rem] font-bold leading-tight ${portrait ? 'text-[1.15rem]' : 'text-[1.35rem]'}`} style={{ color: inkOn(item.color) }}>
          {item.title}
        </span>
      ) : (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-[0.6rem] bg-[linear-gradient(150deg,rgb(255_255_255/0.1),transparent_60%)] p-[0.6rem]" style={{ backgroundColor: look!.ground }}>
          <span aria-hidden="true" className={`flex items-center justify-center rounded-[22%] font-sans font-extrabold ${portrait ? 'h-[4rem] w-[4rem] text-[2rem]' : 'h-[3.2rem] w-[3.2rem] text-[1.6rem]'}`} style={{ background: look!.badge, color: look!.badgeInk }}>
            {look!.letter}
          </span>
          <span className="max-w-full text-center text-[1.05rem] font-semibold leading-tight" style={{ color: look!.titleInk }}>{item.title}</span>
        </span>
      )}
      {fav && (
        <span className="absolute right-[0.45rem] top-[0.45rem] flex h-[1.5rem] w-[1.5rem] items-center justify-center rounded-full bg-black/65 text-[0.85rem] text-warn" aria-hidden="true">
          ★
        </span>
      )}
    </button>
  );
}
