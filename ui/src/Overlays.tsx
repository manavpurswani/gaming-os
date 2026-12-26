import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Clock } from './Bits';
import { useT } from './i18n';
import type { Item } from './Tile';

const enter = { duration: 0.18, ease: 'easeOut' } as const;

/** A dialog that keeps controller focus inside it (data-trap) and puts focus on its first button. */
export function Dialog({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>('[data-nav]')?.focus();
    return () => prev?.focus?.({ preventScroll: true });
  }, []);
  return (
    <motion.div initial={{ opacity: reduce ? 1 : 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="fixed inset-0 z-40 flex items-center justify-center bg-black/70">
      <motion.div
        ref={box}
        data-trap
        role="dialog"
        aria-modal="true"
        aria-label={label}
        initial={{ scale: reduce ? 1 : 0.97 }}
        animate={{ scale: 1 }}
        transition={enter}
        className={`${wide ? 'w-[30rem]' : 'w-[24rem]'} rounded-[1.4rem] bg-surface p-[1.6rem]`}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

export function MenuButton({ label, hint, onClick, tone }: { label: string; hint?: string; onClick: () => void; tone?: 'accent' }) {
  return (
    <button type="button" data-nav onClick={onClick} className={`mb-[0.6rem] block w-full rounded-[1rem] px-[1.1rem] py-[0.8rem] text-left ${tone === 'accent' ? 'bg-accent text-accent-ink' : 'bg-raised'}`}>
      <span className="text-[1.2rem] font-semibold">{label}</span>
      {hint && <span className="mt-[0.15rem] block text-[0.95rem] text-muted">{hint}</span>}
    </button>
  );
}

/**
 * Shown right after something is opened: games take a while to start, and a TV
 * gives no other sign that anything is happening. It goes away when the game
 * takes the screen (this page loses focus), on Back, or after 20 seconds.
 */
export function Launching({ item, onDone }: { item: Item; onDone: () => void }) {
  const t = useT();
  const reduce = useReducedMotion();
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    close.current?.focus();
    return () => prev?.focus?.({ preventScroll: true });
  }, []);
  useEffect(() => {
    const id = setTimeout(onDone, 20_000);
    const gone = () => document.visibilityState === 'hidden' && onDone();
    window.addEventListener('blur', onDone);
    document.addEventListener('visibilitychange', gone);
    return () => {
      clearTimeout(id);
      window.removeEventListener('blur', onDone);
      document.removeEventListener('visibilitychange', gone);
    };
  }, [onDone]);
  return (
    <motion.div initial={{ opacity: reduce ? 1 : 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="fixed inset-0 z-40 flex items-center justify-center bg-ground/95" role="status" aria-live="assertive">
      <div data-trap className="flex items-center gap-[2.4rem]">
        <motion.div initial={{ scale: reduce ? 1 : 0.94 }} animate={{ scale: 1 }} transition={{ duration: 0.25, ease: 'easeOut' }} className="h-[18rem] w-[12rem] shrink-0 overflow-hidden rounded-[1.2rem] shadow-2xl" style={{ background: item.color || 'var(--raised)' }}>
          {item.art && item.art_style === 'icon' ? (
            <span className="flex h-full items-center justify-center"><img src={item.art} alt="" className="h-[6rem] w-[6rem] object-contain" /></span>
          ) : item.art ? (
            <img src={item.art} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full items-end p-[1rem] text-[1.5rem] font-bold">{item.title}</span>
          )}
        </motion.div>
        <div className="max-w-[30rem]">
          <p className="text-[2.6rem] font-extrabold leading-tight tracking-tight">{t('opening', { title: item.title })}</p>
          <div className="mt-[1.1rem] flex gap-[0.5rem]" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <motion.span
                key={i}
                className="block h-[0.6rem] w-[0.6rem] rounded-full bg-accent"
                initial={{ opacity: 1 }}
                animate={reduce ? { opacity: 1 } : { opacity: [1, 0.25] }}
                transition={reduce ? undefined : { duration: 0.3, ease: 'easeOut', repeat: Infinity, repeatType: 'reverse', repeatDelay: 0.3, delay: i * 0.2 }}
              />
            ))}
          </div>
          <p className="mt-[1rem] text-[1.2rem] text-muted">{t(item.kind === 'game' ? 'openingHelp' : 'openingApp')}</p>
          <button ref={close} type="button" data-nav onClick={onDone} className="mt-[1.4rem] rounded-full bg-raised px-[1.2rem] py-[0.55rem] text-[1.05rem] font-semibold">
            {t('closeThis')}
          </button>
        </div>
      </div>
    </motion.div>
  );
}

/**
 * After a while with no input, the screen dims to a clock that moves a little
 * every minute, so a static home screen doesn't burn into an OLED TV.
 * Any key, button or pointer movement wakes it; that first press does nothing else.
 */
export function Idle({ onWake }: { onWake: () => void }) {
  const t = useT();
  const [spot, setSpot] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setSpot((s) => (s + 1) % 6), 60_000);
    const wake = (e: Event) => {
      e.stopImmediatePropagation();
      e.preventDefault();
      onWake();
    };
    window.addEventListener('keydown', wake, { capture: true });
    window.addEventListener('pointerdown', wake, { capture: true });
    return () => {
      clearInterval(id);
      window.removeEventListener('keydown', wake, { capture: true });
      window.removeEventListener('pointerdown', wake, { capture: true });
    };
  }, [onWake]);
  const spots = [['20%', '25%'], ['55%', '60%'], ['30%', '65%'], ['60%', '20%'], ['15%', '55%'], ['45%', '35%']];
  const [left, top] = spots[spot];
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} className="fixed inset-0 z-50 bg-black" data-idle>
      <div className="absolute" style={{ left, top }}>
        <Clock className="block text-[5rem] font-semibold text-ink/55" />
        <p className="mt-[0.4rem] text-[1.2rem] text-muted/70">{t('idleWake')}</p>
      </div>
    </motion.div>
  );
}
