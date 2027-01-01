import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Btn, Clock } from './Bits';
import { useT } from './i18n';
import type { Item } from './Tile';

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
    <motion.div className="fixed inset-0 z-40 flex items-center justify-center bg-black/72" initial={{ opacity: reduce ? 1 : 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16, ease: 'easeOut' }}>
      <motion.div
        ref={box}
        data-trap
        role="dialog"
        aria-modal="true"
        aria-label={label}
        initial={{ y: reduce ? 0 : 14, scale: reduce ? 1 : 0.98 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 8 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className={`${wide ? 'w-[46rem]' : 'w-[26rem]'} max-h-[86vh] overflow-y-auto rounded-[1.6rem] bg-surface p-[1.8rem] shadow-[0_2rem_5rem_rgb(0_0_0/0.6)] ring-1 ring-white/8`}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

/**
 * A 4-digit PIN pad that works with a controller (a 3x4 grid of buttons) or number keys.
 * onSubmit gets the digits and returns an error to show, or null when done.
 */
export function PinPad({ title, onSubmit, onCancel }: { title: string; onSubmit: (pin: string) => Promise<string | null>; onCancel: () => void }) {
  const t = useT();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const busy = useRef(false);
  const add = async (d: string) => {
    if (busy.current) return;
    const next = (pin + d).slice(0, 4);
    setPin(next);
    if (next.length < 4) return;
    busy.current = true;
    const e = await onSubmit(next);
    busy.current = false;
    if (e) {
      setErr(e);
      setPin('');
    }
  };
  const addRef = useRef(add);
  addRef.current = add;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        addRef.current(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        setPin((p) => p.slice(0, -1));
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, []);
  const key = 'h-[3.8rem] rounded-[1rem] text-[1.7rem] font-semibold num';
  return (
    <Dialog label={title}>
      <h2 className="mb-[0.9rem] text-[1.5rem] font-bold">{title}</h2>
      <div className="mb-[0.5rem] flex justify-center gap-[0.8rem]" role="img" aria-label={t('pinDigits', { n: pin.length })}>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`h-[1.1rem] w-[1.1rem] rounded-full ${i < pin.length ? 'bg-ink' : 'border-2 border-muted'}`} />
        ))}
      </div>
      <p className="mb-[0.7rem] min-h-[1.5rem] text-center text-[1.05rem] text-warn" role="alert">{err}</p>
      <div className="grid grid-cols-3 gap-[0.5rem]">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <Btn key={d} className={key} onClick={() => add(d)}>{d}</Btn>
        ))}
        <Btn className="rounded-[1rem] text-[1.1rem] font-semibold" onClick={onCancel}>{t('cancel')}</Btn>
        <Btn className={key} onClick={() => add('0')}>0</Btn>
        <Btn className="rounded-[1rem] text-[1.3rem] font-semibold" onClick={() => setPin(pin.slice(0, -1))} aria-label={t('rDelete')}>⌫</Btn>
      </div>
    </Dialog>
  );
}

export function MenuButton({ label, hint, onClick, tone }: { label: string; hint?: string; onClick: () => void; tone?: 'accent' }) {
  return (
    <Btn tone={tone === 'accent' ? 'accent' : 'plain'} lift={1.03} onClick={onClick} className="mb-[0.7rem] block w-full rounded-[1.1rem] px-[1.2rem] py-[0.9rem] text-left">
      <span className="text-[1.3rem] font-semibold">{label}</span>
      {hint && <span className="mt-[0.15rem] block text-[1.05rem] opacity-75">{hint}</span>}
    </Btn>
  );
}

/**
 * Shown right after something is opened: the tile grows into the full-screen hero (a shared layout
 * animation), the logo settles, then "Opening…". Games take a while to start and a TV gives no other
 * sign that anything is happening. It goes away when the game takes the screen (this page loses
 * focus), on Back, or after 20 seconds.
 */
export function Launching({ item, onDone }: { item: Item; onDone: () => void }) {
  const t = useT();
  const reduce = useReducedMotion();
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    close.current?.focus({ preventScroll: true });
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
  const picture = item.hero || (item.art && item.art_style !== 'icon' ? item.art : '');
  return (
    <motion.div className="fixed inset-0 z-40" role="status" aria-live="assertive" data-launch initial={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.2, delay: 0.05 } }}>
      <motion.div
        layoutId={reduce ? undefined : `launch-${item.id}`}
        className="absolute inset-0 overflow-hidden bg-ground"
        style={{ borderRadius: 0, background: picture ? undefined : item.color || 'var(--raised)' }}
        transition={{ type: 'spring', stiffness: 260, damping: 32, mass: 0.9 }}
        data-launch-hero
      >
        {picture && <motion.img layout src={picture} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        <div className="absolute inset-0 bg-[linear-gradient(to_top,rgb(7_8_11/0.95)_0%,rgb(7_8_11/0.6)_38%,rgb(7_8_11/0.15)_70%)]" />
      </motion.div>
      <motion.div
        data-trap
        className="absolute bottom-[5rem] left-[3.6rem] right-[3.6rem]"
        initial={{ opacity: reduce ? 1 : 0, y: reduce ? 0 : 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.26, ease: 'easeOut', delay: reduce ? 0 : 0.22 }}
      >
        {item.logo ? <img src={item.logo} alt="" className="mb-[1.4rem] max-h-[10rem] max-w-[30rem] object-contain object-left-bottom drop-shadow-[0_0.4rem_1.6rem_rgb(0_0_0/0.6)]" /> : null}
        <p className="on-art text-[2.6rem] font-extrabold leading-tight tracking-tight">{t('opening', { title: item.title })}</p>
        <div className="mt-[1rem] h-[0.32rem] w-[16rem] overflow-hidden rounded-full bg-white/15" aria-hidden="true">
          <motion.span
            className="block h-full w-1/3 rounded-full bg-accent"
            initial={{ x: reduce ? '100%' : '-100%' }}
            animate={reduce ? { x: '100%' } : { x: ['-100%', '300%'] }}
            transition={reduce ? undefined : { duration: 1.1, ease: 'easeInOut', repeat: Infinity }}
          />
        </div>
        <p className="on-art mt-[1rem] text-[1.3rem] text-ink/85">{t(item.kind === 'game' ? 'openingHelp' : 'openingApp')}</p>
        <Btn ref={close} onClick={onDone} className="mt-[1.4rem] rounded-full px-[1.4rem] py-[0.6rem] text-[1.15rem] font-semibold">
          {t('closeThis')}
        </Btn>
      </motion.div>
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
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3, ease: 'easeOut' }} className="fixed inset-0 z-50 bg-black" data-idle>
      <div className="absolute" style={{ left, top }}>
        <Clock className="block text-[5rem] font-semibold text-ink/55" />
        <p className="mt-[0.4rem] text-[1.2rem] text-muted/70">{t('idleWake')}</p>
      </div>
    </motion.div>
  );
}
