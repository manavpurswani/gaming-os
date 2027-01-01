import { motion, useReducedMotion, type HTMLMotionProps } from 'framer-motion';
import { forwardRef, useEffect, useState } from 'react';
import { useT, type Key } from './i18n';
import type { PadKind } from './nav';

export type Action = 'open' | 'back' | 'fav' | 'search' | 'options' | 'settings' | 'sections';

/** What each action's button is called on each controller family, by position. */
const LABELS: Record<PadKind, Record<Action, string>> = {
  xbox: { open: 'A', back: 'B', fav: 'X', search: 'Y', options: '⧉', settings: '≡', sections: 'LB RB' },
  playstation: { open: '✕', back: '○', fav: '□', search: '△', options: 'Create', settings: 'Options', sections: 'L1 R1' },
  nintendo: { open: 'B', back: 'A', fav: 'Y', search: 'X', options: '−', settings: '+', sections: 'L R' },
  keyboard: { open: 'Enter', back: 'Esc', fav: 'F', search: '/', options: 'O', settings: 'F1', sections: 'PgUp PgDn' },
};

export function Glyph({ kind, action }: { kind: PadKind; action: Action }) {
  const label = LABELS[kind][action];
  const round = label.length === 1;
  return (
    <span aria-hidden="true" className={`${round && /[A-Za-z]/.test(label) ? 'font-sans' : 'num'} inline-flex h-[1.6em] min-w-[1.6em] items-center justify-center rounded-full border-2 border-ink/70 px-[0.35em] text-[0.8em] font-bold leading-none text-ink ${round ? '' : 'rounded-[0.5em]'}`}>
      {label}
    </span>
  );
}

const HINT_KEY: Record<Action, Key> = { open: 'hintOpen', back: 'hintBack', fav: 'hintFavourite', search: 'hintSearch', options: 'hintOptions', settings: 'hintSettings', sections: 'hintSections' };

/** The button hints. A solid bar in the page's flow, so the rows above it end where it starts and nothing shows through. */
export function Hints({ kind, actions, floating }: { kind: PadKind; actions: Action[]; floating?: boolean }) {
  const t = useT();
  return (
    <footer className={`pointer-events-none z-10 flex h-[3.6rem] shrink-0 items-center gap-[1.8rem] bg-ground px-[3.6rem] text-[1.05rem] font-medium text-muted ${floating ? 'fixed inset-x-0 bottom-0' : 'relative'}`}>
      {actions.map((a) => (
        <span key={a} className="flex items-center gap-[0.5rem]">
          <Glyph kind={kind} action={a} />
          <span>{t(HINT_KEY[a])}</span>
        </span>
      ))}
    </footer>
  );
}

export function Avatar({ name, color, size = 2 }: { name: string; color: string; size?: number }) {
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center justify-center rounded-full font-bold text-black/80" style={{ background: color, width: `${size}rem`, height: `${size}rem`, fontSize: `${size * 0.42}rem` }}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function Clock({ className = '' }: { className?: string }) {
  const t = useT();
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(id);
  }, []);
  return <span className={`num ${className}`}>{now.toLocaleTimeString(t.lang === 'es' ? 'es' : undefined, { hour: '2-digit', minute: '2-digit' })}</span>;
}

/**
 * A button for everything that isn't a tile: on focus it turns light (CSS, instant) and lifts on a
 * stiff spring. Pass className for its shape; tone picks the resting colours.
 */
export const Btn = forwardRef<HTMLButtonElement, HTMLMotionProps<'button'> & { tone?: 'accent' | 'plain' | 'ghost' | 'none'; lift?: number }>(function Btn({ tone = 'plain', lift = 1.05, className = '', children, ...rest }, ref) {
  const reduce = useReducedMotion();
  const base = tone === 'accent' ? 'bg-accent text-accent-ink focus:bg-ink focus:text-ground' : tone === 'ghost' ? 'bg-transparent text-ink' : tone === 'none' ? '' : 'bg-white/10 text-ink';
  return (
    <motion.button
      ref={ref}
      type="button"
      data-nav
      whileFocus={reduce ? undefined : { scale: lift }}
      whileTap={reduce ? undefined : { scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 520, damping: 34, mass: 0.7 }}
      className={`chip focus-ring ${base} ${className}`}
      {...rest}
    >
      {children}
    </motion.button>
  );
});
