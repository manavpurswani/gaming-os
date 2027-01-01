import { animate, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import { memo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useT } from './i18n';
import { lastMove } from './nav';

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
  hero?: string;
  logo?: string;
  playtime?: number;
}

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

export type Shape = 'capsule' | 'fill' | 'wide' | 'card';
const SIZES: Record<Shape, string> = {
  capsule: 'w-[9.2rem] h-[13.8rem]', // Steam's 600x900 capsule, 2:3
  fill: 'w-full aspect-[2/3]', // the same capsule, sized by the library grid's column
  wide: 'w-[22rem] h-[12.375rem]', // 16:9, cut from the hero
  card: 'w-[15rem] h-[8.44rem]', // 16:9 for streaming and apps
};

// The focus engine's feel. Stiff and well damped: it settles in about 150ms and never wobbles.
const LIFT = { stiffness: 520, damping: 34, mass: 0.7 };
const LEAN = { stiffness: 260, damping: 20, mass: 0.6 };

/**
 * One thing you can open, with the focus engine: on focus the tile lifts toward you (scale and a
 * deeper shadow), leans the way focus arrived and springs back flat, and a highlight sweeps across it
 * once. With a mouse it tilts under the pointer. Springs retarget on every move, so holding the d-pad
 * never queues anything. Reduced motion: it only grows and shows its edge.
 */
function TileView({ item, shape = 'capsule', onOpen, fav, share }: { item: Item; shape?: Shape; onOpen: (i: Item) => void; fav?: boolean; share?: boolean }) {
  const t = useT();
  const reduce = useReducedMotion();
  const [broken, setBroken] = useState(false);
  const [heroBroken, setHeroBroken] = useState(false);
  const [focused, setFocused] = useState(false);
  // The tile that grows into the launch screen: the last one focused, kept while the launch screen has focus.
  const [lead, setLead] = useState(false);
  const scale = useSpring(1, LIFT);
  const y = useSpring(0, LIFT);
  const rotateX = useSpring(0, LEAN);
  const rotateY = useSpring(0, LEAN);
  const glow = useSpring(0, LIFT);
  const sheen = useMotionValue(-130);
  const sheenX = useTransform(sheen, (v) => `${v}%`);
  const ref = useRef<HTMLButtonElement>(null);

  const onFocus = () => {
    setFocused(true);
    setLead(true);
    if (reduce) {
      scale.jump(1.06);
      glow.jump(1);
      return;
    }
    scale.set(1.08);
    y.set(-6);
    glow.set(1);
    // Lean the way focus came from, then settle flat: it feels like the tile was pushed.
    const recent = performance.now() - lastMove.at < 120 ? lastMove.dir : null;
    if (recent) {
      const k = 5;
      animate(recent === 'left' || recent === 'right' ? rotateY : rotateX, [0, recent === 'right' || recent === 'up' ? k : -k, 0], { duration: 0.32, ease: 'easeOut' });
    }
    animate(sheen, [-130, 130], { duration: 0.3, ease: 'easeOut' });
  };
  const onBlur = (e: React.FocusEvent) => {
    setFocused(false);
    if (!(e.relatedTarget as HTMLElement | null)?.closest?.('[data-launch]')) setLead(false);
    if (reduce) {
      scale.jump(1);
      glow.jump(0);
      return;
    }
    scale.set(1);
    y.set(0);
    glow.set(0);
    rotateX.set(0);
    rotateY.set(0);
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    if (reduce || e.pointerType !== 'mouse') return;
    const r = ref.current!.getBoundingClientRect();
    rotateY.set(((e.clientX - r.left) / r.width - 0.5) * 8);
    rotateX.set(-((e.clientY - r.top) / r.height - 0.5) * 8);
  };
  const onPointerLeave = () => {
    rotateX.set(0);
    rotateY.set(0);
  };

  const hasArt = !!item.art && !broken;
  const icon = hasArt && item.art_style === 'icon';
  const useHero = shape === 'wide' && !!item.hero && !heroBroken;
  const look = !hasArt && !useHero && item.source !== 'service' ? fallbackLook(item.title, item.color) : null;
  const label = `${item.title}${item.note ? `, ${item.note}` : ''}${fav ? `, ${t('rowFavourites').toLowerCase()}` : ''}`;

  return (
    <motion.button
      ref={ref}
      type="button"
      data-nav
      data-item={item.id}
      data-focused={focused || undefined}
      onClick={() => onOpen(item)}
      onFocus={onFocus}
      onBlur={onBlur}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      aria-label={label}
      className={`group relative shrink-0 text-left outline-none ${SIZES[shape]}`}
      style={{ scale, y, rotateX, rotateY, transformPerspective: 900, zIndex: focused ? 3 : 1 }}
    >
      {/* The shadow deepens as the tile lifts (opacity of a fixed shadow, so it stays cheap). */}
      <motion.span aria-hidden="true" className="absolute inset-[4%] rounded-[1rem] shadow-[0_1.4rem_2.6rem_rgb(0_0_0/0.75)]" style={{ opacity: glow }} />
      <motion.span
        layoutId={share && lead && !reduce ? `launch-${item.id}` : undefined}
        className="absolute inset-0 overflow-hidden rounded-[0.9rem]"
        style={{ background: look ? look.ground : hasArt && !icon ? 'var(--raised)' : item.color || 'var(--raised)' }}
      >
        {useHero ? (
          <>
            <img src={item.hero} alt="" loading="lazy" decoding="async" onError={() => setHeroBroken(true)} className="absolute inset-0 h-full w-full object-cover" />
            <span className="absolute inset-0 bg-[linear-gradient(to_top,rgb(0_0_0/0.7),transparent_60%)]" />
            {item.logo ? (
              <img src={item.logo} alt="" loading="lazy" decoding="async" className="absolute bottom-[0.9rem] left-[1rem] max-h-[45%] max-w-[55%] object-contain object-left-bottom" />
            ) : (
              <span className="on-art absolute bottom-[0.9rem] left-[1rem] right-[1rem] text-[1.5rem] font-extrabold leading-tight">{item.title}</span>
            )}
          </>
        ) : icon ? (
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-[0.55rem] bg-[linear-gradient(150deg,rgb(255_255_255/0.1),transparent_60%)] p-[0.6rem]">
            <img src={item.art} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className={`${shape === 'capsule' || shape === 'fill' ? 'h-[4rem] w-[4rem]' : 'h-[3.2rem] w-[3.2rem]'} object-contain`} />
            <span className="max-w-full truncate text-[1.1rem] font-semibold" style={{ color: inkOn(item.color) }}>{item.title}</span>
          </span>
        ) : hasArt ? (
          <img src={item.art} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className="absolute inset-0 h-full w-full object-cover" />
        ) : item.source === 'service' ? (
          <span className="absolute inset-0 flex items-end bg-[linear-gradient(150deg,rgb(255_255_255/0.18),transparent_55%,rgb(0_0_0/0.35))] p-[1rem] text-[1.5rem] font-extrabold leading-tight tracking-tight" style={{ color: inkOn(item.color) }}>
            {item.title}
          </span>
        ) : (
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-[0.6rem] bg-[linear-gradient(150deg,rgb(255_255_255/0.1),transparent_60%)] p-[0.6rem]">
            <span aria-hidden="true" className={`flex items-center justify-center rounded-[22%] font-sans font-extrabold ${shape === 'capsule' || shape === 'fill' ? 'h-[4rem] w-[4rem] text-[2rem]' : 'h-[3.2rem] w-[3.2rem] text-[1.6rem]'}`} style={{ background: look!.badge, color: look!.badgeInk }}>
              {look!.letter}
            </span>
            <span className="max-w-full text-center text-[1.1rem] font-semibold leading-tight" style={{ color: look!.titleInk }}>{item.title}</span>
          </span>
        )}
        {/* The highlight that sweeps across once on focus. */}
        {!reduce && (
          <motion.span aria-hidden="true" className="pointer-events-none absolute inset-y-0 -left-1/2 w-[200%] bg-[linear-gradient(105deg,transparent_42%,rgb(255_255_255/0.22)_50%,transparent_58%)]" style={{ x: sheenX, opacity: glow }} />
        )}
      </motion.span>
      {/* The bright edge: how focus reads from across the room, with or without motion. */}
      <motion.span aria-hidden="true" className="pointer-events-none absolute -inset-[0.2rem] rounded-[1.05rem] border-[0.2rem] border-ink" style={{ opacity: glow }} />
      {fav && (
        <span className="absolute right-[0.5rem] top-[0.5rem] flex h-[1.6rem] w-[1.6rem] items-center justify-center rounded-full bg-black/70 text-[0.9rem] text-warn" aria-hidden="true">
          ★
        </span>
      )}
    </motion.button>
  );
}

/** Memoised: moving focus re-renders only the two tiles whose focus or launch state changed. */
export const Tile = memo(TileView);
