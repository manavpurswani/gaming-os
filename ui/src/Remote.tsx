/**
 * The phone remote, served at /remote on the local network.
 * Four modes: remote (d-pad), gamepad, keyboard and touchpad.
 *
 * It should feel like holding a controller: every press squashes a little and springs back,
 * buzzes where the phone can (the Vibration API; Android browsers have it, iPhone Safari doesn't),
 * and sticks snap back to centre on release. Reduced motion keeps the press highlight and drops
 * the squash and the springs.
 */
import { animate, motion, useMotionValue, useReducedMotion, type MotionValue } from 'framer-motion';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LangContext, pickLang, useT } from './i18n';
import { api } from './nav';

type Mode = 'remote' | 'pad' | 'keys' | 'touch';
type Send = (m: Record<string, unknown>) => void;

/** A short buzz: 8 to 20 ms reads as a click under the thumb, longer reads as a notification. */
const buzz = (ms: number | number[] = 10) => navigator.vibrate?.(ms);
const PRESS = { type: 'spring', stiffness: 700, damping: 30, mass: 0.6 } as const;

function useSocket(token: string | null, onUnauthed: () => void) {
  const ws = useRef<WebSocket | null>(null);
  const [status, setStatus] = useState<'connecting' | 'ready' | 'offline'>('connecting');
  const [inputReady, setInputReady] = useState(true);
  const [player, setPlayer] = useState<number | null>(null);
  useEffect(() => {
    if (!token) return;
    let stop = false;
    const connect = () => {
      setStatus('connecting');
      const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      ws.current = s;
      s.onopen = () => s.send(JSON.stringify({ t: 'hello', role: 'phone', token }));
      s.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.t === 'welcome') {
          if (!m.authed) return onUnauthed();
          setInputReady(m.input);
          setPlayer(m.player ?? null);
          setStatus('ready');
        }
        if (m.t === 'player') {
          setPlayer(m.n);
          buzz([20, 60, 20]);
        }
      };
      s.onclose = () => {
        setStatus('offline');
        if (!stop) setTimeout(connect, 1500);
      };
    };
    connect();
    return () => {
      stop = true;
      ws.current?.close();
    };
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  const send: Send = (m) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(m));
  };
  return { send, status, inputReady, player };
}

/* Icons: simple strokes at 24px, drawn to the same weight as the type. */
const I = {
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  back: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  home: 'M4 11l8-7 8 7M6 9.5V20h12V9.5',
  playpause: 'M5 5v14l8-7zM16 5v14M20 5v14',
  minus: 'M6 12h12',
  plus: 'M12 6v12M6 12h12',
  mute: 'M4 9v6h4l5 4V5L8 9zM17 9l4 6M21 9l-4 6',
  remote: 'M8 3h8a2 2 0 012 2v14a2 2 0 01-2 2H8a2 2 0 01-2-2V5a2 2 0 012-2zM12 7.5v.01M10 11h4M12 9v4',
  pad: 'M7 8h10a4 4 0 014 4v2a3 3 0 01-5.4 1.8L14 14h-4l-1.6 1.8A3 3 0 013 14v-2a4 4 0 014-4zM8 11v3M6.5 12.5h3M16 11.5v.01M17.5 13v.01',
  keys: 'M3 7h18v10H3zM7 10v.01M10 10v.01M13 10v.01M16 10v.01M8 14h8',
  touch: 'M4 5h16v11H4zM9 20h6M12 16v4',
  del: 'M9 6h11v12H9l-5-6zM13 10l4 4M17 10l-4 4',
};
function Icon({ d, size = 24, className = '' }: { d: string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d={d} />
    </svg>
  );
}

/**
 * A press-and-hold control: sends down on touch, up on release, squashes while held and
 * lights from inside. Keyboards and screen readers get a press and release from a click.
 */
function Press({ children, down, up = () => {}, className = '', label, haptic = 10, light = 'bg-white/14' }: { children: ReactNode; down: () => void; up?: () => void; className?: string; label: string; haptic?: number; light?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.button
      type="button"
      aria-label={label}
      whileTap="held"
      initial="rest"
      animate="rest"
      variants={{ rest: { scale: 1 }, held: { scale: reduce ? 1 : 0.92 } }}
      transition={PRESS}
      onPointerDown={(e) => {
        try {
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        } catch {
          /* synthetic or already-released pointer */
        }
        buzz(haptic);
        down();
      }}
      onPointerUp={up}
      onPointerCancel={up}
      onClick={(e) => {
        if (e.detail === 0) {
          down();
          setTimeout(up, 80);
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`touch-none ${/(^|\s)absolute(\s|$)/.test(className) ? '' : 'relative'} select-none overflow-hidden font-bold outline-none focus-visible:ring-2 focus-visible:ring-accent ${className}`}
    >
      <motion.span aria-hidden="true" className={`pointer-events-none absolute inset-0 rounded-[inherit] ${light}`} variants={{ rest: { opacity: 0 }, held: { opacity: 1 } }} transition={{ duration: 0.06 }} />
      <span className="relative flex h-full w-full items-center justify-center">{children}</span>
    </motion.button>
  );
}

function Pin({ onToken }: { onToken: (t: string) => void }) {
  const t = useT();
  const reduce = useReducedMotion();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const shake = useMotionValue(0);
  const submit = async (p: string) => {
    try {
      const r = await api<{ token: string }>('/api/pair', { pin: p });
      localStorage.setItem('couch-token', r.token);
      buzz([12, 40, 12]);
      onToken(r.token);
    } catch (e) {
      const er = e as Error & { status?: number };
      setErr(er.status === 403 ? t('rWrongPin') : er.message);
      setPin('');
      buzz([40, 50, 40]);
      if (!reduce) animate(shake, [0, -14, 12, -8, 5, 0], { duration: 0.32, ease: 'easeOut' });
    }
  };
  // Functional updates, so quick taps never drop a digit; the sixth digit sends the PIN.
  const press = (d: string) => {
    setErr('');
    setPin((p) => (p.length < 6 ? p + d : p));
  };
  useEffect(() => {
    if (pin.length === 6) submit(pin);
  }, [pin]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="relative flex h-full flex-col items-center justify-center overflow-hidden px-6" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[55%] bg-[radial-gradient(70%_60%_at_50%_0%,rgb(79_216_235/0.16),transparent_70%)]" />
      <h1 className="relative text-[2.2rem] font-extrabold tracking-[-0.03em]">Couch</h1>
      <p className="relative mt-2 max-w-[18rem] text-center text-[1.02rem] leading-snug text-muted">{t('rEnterPin')}</p>
      <motion.div className="relative my-9 flex gap-3" style={{ x: shake }} aria-live="polite">
        <span className="sr-only">{`${pin.length} / 6`}</span>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <span key={i} className="flex h-[3.4rem] w-[2.6rem] items-center justify-center rounded-[0.9rem] bg-surface ring-1 ring-white/6">
            <motion.span
              className="h-3.5 w-3.5 rounded-full bg-accent"
              initial={false}
              animate={pin[i] ? { scale: 1, opacity: 1 } : { scale: reduce ? 1 : 0.3, opacity: 0 }}
              transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 800, damping: 24 }}
            />
          </span>
        ))}
      </motion.div>
      <p className="relative mb-5 min-h-5 text-center text-sm font-medium text-warn" role="alert">{err}</p>
      <div className="relative grid w-full max-w-[20rem] grid-cols-3 gap-3.5">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((d, i) =>
          d ? (
            <Press
              key={i}
              label={d === 'del' ? t('rDelete') : d}
              down={() => (d === 'del' ? setPin((p) => p.slice(0, -1)) : press(d))}
              className={`num h-[4.5rem] rounded-full text-[1.7rem] font-semibold ${d === 'del' ? 'text-muted' : 'bg-surface ring-1 ring-white/6'}`}
            >
              {d === 'del' ? <Icon d={I.del} size={26} /> : d}
            </Press>
          ) : (
            <span key={i} />
          ),
        )}
      </div>
    </div>
  );
}

/** The ring: four arrows around an OK button, like a TV remote's click wheel. */
function RemoteMode({ send }: { send: Send }) {
  const t = useT();
  const key = (k: string) => () => send({ t: 'key', k });
  const wedge = 'absolute flex items-center justify-center text-ink/90 rounded-full';
  return (
    <div className="flex h-full flex-col items-center justify-center gap-9 px-6">
      <div className="relative h-[18.5rem] w-[18.5rem] rounded-full bg-[radial-gradient(circle_at_50%_35%,#20252f,var(--surface)_70%)] shadow-[inset_0_1px_0_rgb(255_255_255/0.06),0_1.4rem_3rem_rgb(0_0_0/0.55)] ring-1 ring-white/6">
        <Press label={t('rUp')} down={key('up')} className={`${wedge} left-1/2 top-1.5 h-[6rem] w-[8rem] -translate-x-1/2`} light="bg-[radial-gradient(closest-side,rgb(79_216_235/0.35),transparent)]"><Icon d={I.up} size={30} /></Press>
        <Press label={t('rDown')} down={key('down')} className={`${wedge} bottom-1.5 left-1/2 h-[6rem] w-[8rem] -translate-x-1/2`} light="bg-[radial-gradient(closest-side,rgb(79_216_235/0.35),transparent)]"><Icon d={I.down} size={30} /></Press>
        <Press label={t('rLeft')} down={key('left')} className={`${wedge} left-1.5 top-1/2 h-[8rem] w-[6rem] -translate-y-1/2`} light="bg-[radial-gradient(closest-side,rgb(79_216_235/0.35),transparent)]"><Icon d={I.left} size={30} /></Press>
        <Press label={t('rRight')} down={key('right')} className={`${wedge} right-1.5 top-1/2 h-[8rem] w-[6rem] -translate-y-1/2`} light="bg-[radial-gradient(closest-side,rgb(79_216_235/0.35),transparent)]"><Icon d={I.right} size={30} /></Press>
        <Press label={t('rOk')} down={key('enter')} haptic={16} className="absolute left-1/2 top-1/2 h-[7.2rem] w-[7.2rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-raised text-[1.35rem] tracking-wide shadow-[inset_0_1px_0_rgb(255_255_255/0.08),0_0.5rem_1.2rem_rgb(0_0_0/0.5)] ring-1 ring-white/8">
          OK
        </Press>
      </div>
      <div className="flex w-full max-w-[19rem] items-center justify-between">
        <Round label={t('rBack')} onDown={key('esc')} icon={I.back} />
        <Round label={t('rHome')} onDown={() => send({ t: 'btn', b: 'guide', down: true })} onUp={() => send({ t: 'btn', b: 'guide', down: false })} icon={I.home} />
        <Round label={t('rPlayPause')} onDown={key('playpause')} icon={I.playpause} />
      </div>
      <div className="flex h-[3.9rem] w-full max-w-[19rem] items-stretch overflow-hidden rounded-full bg-surface ring-1 ring-white/6" role="group" aria-label={`${t('rVolDown')} / ${t('rVolUp')}`}>
        <Press label={t('rVolDown')} down={key('volumedown')} className="flex-1"><Icon d={I.minus} /></Press>
        <span aria-hidden="true" className="my-3 w-px bg-white/10" />
        <Press label={t('rMute')} down={key('mute')} className="flex-1 text-muted"><Icon d={I.mute} size={22} /></Press>
        <span aria-hidden="true" className="my-3 w-px bg-white/10" />
        <Press label={t('rVolUp')} down={key('volumeup')} className="flex-1"><Icon d={I.plus} /></Press>
      </div>
    </div>
  );
}

function Round({ label, icon, onDown, onUp }: { label: string; icon: string; onDown: () => void; onUp?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <Press label={label} down={onDown} up={onUp} className="h-[4.1rem] w-[4.1rem] rounded-full bg-surface ring-1 ring-white/6">
        <Icon d={icon} />
      </Press>
      <span aria-hidden="true" className="text-[0.78rem] font-semibold text-muted">{label}</span>
    </div>
  );
}

/** A thumbstick: the cap follows the thumb inside its well and springs back to centre on release. */
function Stick({ x, y, send, label, size = 9 }: { x: string; y: string; send: Send; label: string; size?: number }) {
  const reduce = useReducedMotion();
  const base = useRef<HTMLDivElement>(null);
  const cx = useMotionValue(0);
  const cy = useMotionValue(0);
  const last = useRef(0);
  const atRim = useRef(false);
  const travel = size * 16 * 0.28;
  const move = (e: React.PointerEvent) => {
    const r = base.current!.getBoundingClientRect();
    const rad = r.width / 2;
    let dx = (e.clientX - r.left - rad) / rad;
    let dy = (e.clientY - r.top - rad) / rad;
    const len = Math.hypot(dx, dy);
    if (len > 1) (dx /= len), (dy /= len);
    // A tick when the stick reaches the edge of its travel, like the ring of a real stick.
    const rim = len >= 0.98;
    if (rim && !atRim.current) buzz(6);
    atRim.current = rim;
    cx.set(dx * travel);
    cy.set(dy * travel);
    const now = performance.now();
    if (now - last.current > 16) {
      last.current = now;
      send({ t: 'axis', a: x, v: dx });
      send({ t: 'axis', a: y, v: dy });
    }
  };
  const release = () => {
    atRim.current = false;
    const back = (v: MotionValue<number>) => (reduce ? v.set(0) : animate(v, 0, { type: 'spring', stiffness: 700, damping: 28 }));
    back(cx);
    back(cy);
    send({ t: 'axis', a: x, v: 0 });
    send({ t: 'axis', a: y, v: 0 });
  };
  return (
    <div
      ref={base}
      role="application"
      aria-label={label}
      onPointerDown={(e) => {
        try {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        buzz(8);
        move(e);
      }}
      onPointerMove={(e) => e.buttons && move(e)}
      onPointerUp={release}
      onPointerCancel={release}
      className="touch-none relative shrink-0 rounded-full bg-[radial-gradient(circle,#0b0d11_0%,#11141a_62%,#1a1e27_100%)] shadow-[inset_0_0.4rem_1rem_rgb(0_0_0/0.6)] ring-1 ring-white/6"
      style={{ width: `${size}rem`, height: `${size}rem` }}
    >
      <motion.span
        aria-hidden="true"
        className="absolute left-1/2 top-1/2 -ml-[23%] -mt-[23%] h-[46%] w-[46%] rounded-full bg-[radial-gradient(circle_at_40%_30%,#3a4150,#222731_70%)] shadow-[0_0.5rem_1rem_rgb(0_0_0/0.6),inset_0_1px_0_rgb(255_255_255/0.12)]"
        style={{ x: cx, y: cy }}
      >
        <span className="absolute inset-[22%] rounded-full ring-1 ring-white/8" />
      </motion.span>
    </div>
  );
}

function useLandscape() {
  const q = '(orientation: landscape)';
  const [land, setLand] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setLand(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return land;
}

/**
 * A full controller. Upright, it reads top to bottom like a controller's face: shoulders, then
 * left stick and face buttons, then d-pad and right stick (the offset layout most PC pads use).
 * Turned sideways, the two halves go to the two thumbs.
 */
function PadMode({ send }: { send: Send }) {
  const land = useLandscape();
  const btn = (b: string) => ({ down: () => send({ t: 'btn', b, down: true }), up: () => send({ t: 'btn', b, down: false }) });
  const dpad = (d: string) => ({ down: () => send({ t: 'dpad', d, down: true }), up: () => send({ t: 'dpad', d, down: false }) });
  const trig = (a: string) => ({ down: () => send({ t: 'axis', a, v: 1 }), up: () => send({ t: 'axis', a, v: 0 }) });
  const face = 'h-[4rem] w-[4rem] rounded-full bg-raised text-[1.35rem] shadow-[inset_0_1px_0_rgb(255_255_255/0.08),0_0.4rem_0.8rem_rgb(0_0_0/0.5)] ring-1 ring-white/6';
  const shoulder = 'h-[3rem] flex-1 bg-surface text-[0.95rem] ring-1 ring-white/6';
  const arm = 'h-[3.3rem] w-[3.3rem] bg-surface';
  const s = land ? 0.82 : 1; // sideways the phone is short, so everything shrinks a little
  const lt = (
    <div className="flex w-full gap-2">
      <Press label="Left trigger" {...trig('lt')} className={`${shoulder} rounded-[1.2rem_0.6rem_0.6rem_0.6rem]`}>LT</Press>
      <Press label="Left bumper" {...btn('lb')} className={`${shoulder} rounded-[0.6rem]`}>LB</Press>
    </div>
  );
  const rt = (
    <div className="flex w-full gap-2">
      <Press label="Right bumper" {...btn('rb')} className={`${shoulder} rounded-[0.6rem]`}>RB</Press>
      <Press label="Right trigger" {...trig('rt')} className={`${shoulder} rounded-[0.6rem_1.2rem_0.6rem_0.6rem]`}>RT</Press>
    </div>
  );
  const middle = (
    <div className={`flex items-center justify-center gap-4 ${land ? 'flex-col' : ''}`}>
      <Press label="View" {...btn('back')} className="h-[2.75rem] w-[2.75rem] rounded-full bg-surface ring-1 ring-white/6"><Icon d="M5 5h9v9H5zM10 10h9v9h-9" size={18} /></Press>
      <Press label="Guide" {...btn('guide')} haptic={16} className="h-[3.4rem] w-[3.4rem] rounded-full bg-raised text-accent ring-1 ring-accent/40"><span className="text-[1.1rem] font-extrabold">C</span></Press>
      <Press label="Menu" {...btn('start')} className="h-[2.75rem] w-[2.75rem] rounded-full bg-surface ring-1 ring-white/6"><Icon d="M5 7h14M5 12h14M5 17h14" size={18} /></Press>
    </div>
  );
  const faces = (
    <div className="grid grid-cols-3 grid-rows-3 gap-0.5" style={{ zoom: s }}>
      <span />
      <Press label="Y" {...btn('y')} haptic={14} className={`${face} text-[#f5c84c]`}>Y</Press>
      <span />
      <Press label="X" {...btn('x')} haptic={14} className={`${face} text-[#5aa9ff]`}>X</Press>
      <span />
      <Press label="B" {...btn('b')} haptic={14} className={`${face} text-[#ff7a7a]`}>B</Press>
      <span />
      <Press label="A" {...btn('a')} haptic={14} className={`${face} text-good`}>A</Press>
      <span />
    </div>
  );
  const cross = (
    // One cross, like a real d-pad, with each arm its own button.
    <div className="grid grid-cols-3 grid-rows-3" style={{ zoom: s }}>
      <span />
      <Press label="D-pad up" {...dpad('up')} className={`${arm} rounded-t-[0.7rem]`}><Icon d={I.up} size={20} /></Press>
      <span />
      <Press label="D-pad left" {...dpad('left')} className={`${arm} rounded-l-[0.7rem]`}><Icon d={I.left} size={20} /></Press>
      <span aria-hidden="true" className={`${arm} flex items-center justify-center`}><span className="h-3 w-3 rounded-full bg-black/40" /></span>
      <Press label="D-pad right" {...dpad('right')} className={`${arm} rounded-r-[0.7rem]`}><Icon d={I.right} size={20} /></Press>
      <span />
      <Press label="D-pad down" {...dpad('down')} className={`${arm} rounded-b-[0.7rem]`}><Icon d={I.down} size={20} /></Press>
      <span />
    </div>
  );
  const ls = <Stick x="lx" y="ly" send={send} label="Left stick" size={land ? 7.4 : 9} />;
  const rs = <Stick x="rx" y="ry" send={send} label="Right stick" size={land ? 7.4 : 9} />;
  if (land)
    return (
      <div className="grid h-full grid-cols-[1fr_auto_1fr] grid-rows-[auto_1fr] items-center gap-x-6 gap-y-2 px-5 pb-2">
        {lt}
        <div className="row-span-2 self-center">{middle}</div>
        {rt}
        <div className="flex items-center justify-between">{ls}{cross}</div>
        <div className="flex items-center justify-between">{faces}{rs}</div>
      </div>
    );
  return (
    <div className="flex h-full flex-col justify-evenly px-4 py-3">
      <div className="flex gap-6">{lt}{rt}</div>
      {middle}
      <div className="flex items-center justify-between">{ls}{faces}</div>
      <div className="flex items-center justify-between">{cross}{rs}</div>
    </div>
  );
}

function KeysMode({ send }: { send: Send }) {
  const t = useT();
  const [text, setText] = useState('');
  const key = (k: string, label: ReactNode, name: string) => (
    <Press key={k} label={name} down={() => send({ t: 'key', k })} className="h-[3.2rem] rounded-[0.9rem] bg-surface text-[0.95rem] ring-1 ring-white/6">
      {label}
    </Press>
  );
  return (
    <div className="flex h-full flex-col gap-3 px-4 py-3">
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={t('rTypeHere')} className="h-40 w-full resize-none rounded-[1.2rem] bg-surface p-4 text-[1.1rem] outline-none ring-1 ring-white/6 placeholder:text-muted focus:ring-2 focus:ring-accent" aria-label={t('rTextLabel')} />
      <motion.button
        type="button"
        disabled={!text}
        whileTap={{ scale: 0.97 }}
        transition={PRESS}
        onClick={() => {
          send({ t: 'text', s: text });
          setText('');
          buzz(14);
        }}
        className="h-[3.6rem] rounded-full bg-accent text-[1.1rem] font-bold text-accent-ink outline-none focus-visible:ring-2 focus-visible:ring-ink disabled:opacity-40"
      >
        {t('rSend')}
      </motion.button>
      <div className="grid grid-cols-4 gap-2">
        {key('enter', 'Enter', 'Enter')}
        {key('backspace', <Icon d={I.del} size={20} />, t('rDelete'))}
        {key('tab', 'Tab', 'Tab')}
        {key('esc', 'Esc', 'Esc')}
        {key('left', <Icon d={I.left} size={20} />, t('rLeft'))}
        {key('up', <Icon d={I.up} size={20} />, t('rUp'))}
        {key('down', <Icon d={I.down} size={20} />, t('rDown'))}
        {key('right', <Icon d={I.right} size={20} />, t('rRight'))}
      </div>
      <p className="text-[0.88rem] leading-snug text-muted">{t('rTypeNote')}</p>
    </div>
  );
}

/**
 * The touchpad batches finger movement into one message per frame and adds pointer acceleration:
 * slow drags are precise, quick flicks cross the screen. A soft light follows the finger.
 */
function TouchMode({ send }: { send: Send }) {
  const t = useT();
  const reduce = useReducedMotion();
  const pad = useRef<HTMLDivElement>(null);
  const gx = useMotionValue(0);
  const gy = useMotionValue(0);
  const glow = useMotionValue(0);
  const st = useRef<{ x: number; y: number; at: number; start: number; moved: number; fingers: number; ax: number; ay: number; sy: number; frame: number } | null>(null);
  const flush = () => {
    const s = st.current;
    if (!s) return;
    s.frame = 0;
    const mx = Math.trunc(s.ax), my = Math.trunc(s.ay);
    if (mx || my) send({ t: 'move', dx: mx, dy: my });
    s.ax -= mx;
    s.ay -= my;
    const sc = Math.trunc(s.sy);
    if (sc) send({ t: 'scroll', dy: sc });
    s.sy -= sc;
  };
  const place = (cx: number, cy: number) => {
    const r = pad.current!.getBoundingClientRect();
    gx.set(cx - r.left);
    gy.set(cy - r.top);
  };
  return (
    <div className="flex h-full flex-col gap-3 px-4 py-3">
      <div
        ref={pad}
        role="application"
        aria-label={t('rTouchLabel')}
        className="touch-none relative flex-1 overflow-hidden rounded-[1.6rem] bg-surface ring-1 ring-white/6 [background-image:radial-gradient(rgb(255_255_255/0.05)_1px,transparent_1px)] [background-size:22px_22px]"
        onTouchStart={(e) => {
          const p = e.touches[0];
          const now = performance.now();
          st.current = st.current && e.touches.length > 1
            ? { ...st.current, fingers: Math.max(st.current.fingers, e.touches.length) }
            : { x: p.clientX, y: p.clientY, at: now, start: now, moved: 0, fingers: e.touches.length, ax: 0, ay: 0, sy: 0, frame: 0 };
          place(p.clientX, p.clientY);
          if (reduce) glow.set(1);
          else animate(glow, 1, { duration: 0.12 });
        }}
        onTouchMove={(e) => {
          const s = st.current;
          if (!s) return;
          const p = e.touches[0];
          const now = performance.now();
          const dx = p.clientX - s.x;
          const dy = p.clientY - s.y;
          const dt = Math.max(1, now - s.at);
          if (e.touches.length >= 2) s.sy += -dy / 10;
          else {
            const speed = Math.hypot(dx, dy) / dt; // px per ms
            const gain = 1.6 + Math.min(3, speed * 1.8);
            s.ax += dx * gain;
            s.ay += dy * gain;
          }
          s.x = p.clientX;
          s.y = p.clientY;
          s.at = now;
          s.moved += Math.abs(dx) + Math.abs(dy);
          s.fingers = Math.max(s.fingers, e.touches.length);
          place(p.clientX, p.clientY);
          if (!s.frame) s.frame = requestAnimationFrame(flush);
        }}
        onTouchEnd={(e) => {
          const s = st.current;
          if (s && e.touches.length === 0) {
            flush();
            if (s.moved < 8 && performance.now() - s.start < 250) {
              send({ t: 'click', b: s.fingers >= 2 ? 'right' : 'left' });
              buzz(10);
            }
            st.current = null;
            if (reduce) glow.set(0);
            else animate(glow, 0, { duration: 0.25 });
          }
        }}
      >
        <motion.span aria-hidden="true" className="pointer-events-none absolute -ml-16 -mt-16 h-32 w-32 rounded-full bg-[radial-gradient(closest-side,rgb(79_216_235/0.35),transparent)]" style={{ x: gx, y: gy, opacity: glow }} />
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-4 text-center text-[0.85rem] font-medium text-muted/80">{t('rTouchpad')}</span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Press label={t('rLeftClick')} down={() => send({ t: 'click', b: 'left' })} className="h-[3.6rem] rounded-[1rem_0.5rem_0.5rem_1rem] bg-surface text-[0.98rem] font-semibold ring-1 ring-white/6">{t('rLeftClick')}</Press>
        <Press label={t('rRightClick')} down={() => send({ t: 'click', b: 'right' })} className="h-[3.6rem] rounded-[0.5rem_1rem_1rem_0.5rem] bg-surface text-[0.98rem] font-semibold ring-1 ring-white/6">{t('rRightClick')}</Press>
      </div>
    </div>
  );
}

export function Remote() {
  const lang = pickLang(undefined);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return (
    <LangContext.Provider value={lang}>
      <RemoteApp />
    </LangContext.Provider>
  );
}

function RemoteApp() {
  const t = useT();
  const reduce = useReducedMotion();
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem('couch-token');
    } catch {
      return null;
    }
  });
  const [mode, setMode] = useState<Mode>('remote');
  const { send, status, inputReady, player } = useSocket(token, () => {
    localStorage.removeItem('couch-token');
    setToken(null);
  });
  if (!token) return <Pin onToken={setToken} />;
  const tabs: [Mode, string, string][] = [['remote', t('rRemote'), I.remote], ['pad', t('rGamepad'), I.pad], ['keys', t('rKeyboard'), I.keys], ['touch', t('rTouchpad'), I.touch]];
  const ok = status === 'ready';
  return (
    <div className="flex h-full flex-col" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <header className="flex h-12 shrink-0 landscape:h-10 items-center gap-2.5 px-4" aria-live="polite">
        {/* With a player badge there's no room for the wordmark on a small phone; the badge matters more. */}
        <span className={player ? 'sr-only' : 'text-[1.15rem] font-extrabold tracking-[-0.02em]'}>Couch</span>
        {player && <span className="num shrink-0 whitespace-nowrap rounded-full bg-accent px-2.5 py-0.5 text-[0.78rem] font-bold text-accent-ink">{t('rPlayer', { n: player })}</span>}
        <span className="flex-1" />
        <span className={`flex min-w-0 items-center gap-2 whitespace-nowrap rounded-full bg-surface px-3 py-1 text-[0.82rem] font-semibold ${ok ? 'text-good' : 'text-warn'}`}>
          <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${ok ? 'bg-good' : 'bg-warn'}`} />
          <span className="truncate">{ok ? (inputReady ? t('rConnected') : t('rPreview')) : status === 'connecting' ? `${t('rConnecting')}…` : `${t('rReconnecting')}…`}</span>
        </span>
      </header>
      <main className="relative min-h-0 flex-1">
        <motion.div key={mode} className="h-full" initial={{ opacity: reduce ? 1 : 0, y: reduce ? 0 : 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }}>
          {mode === 'remote' && <RemoteMode send={send} />}
          {mode === 'pad' && <PadMode send={send} />}
          {mode === 'keys' && <KeysMode send={send} />}
          {mode === 'touch' && <TouchMode send={send} />}
        </motion.div>
      </main>
      <nav className="mx-3 mb-2 grid h-[4.2rem] shrink-0 landscape:mx-auto landscape:h-[3rem] landscape:w-[24rem] grid-cols-4 rounded-[1.4rem] bg-surface/90 p-1 ring-1 ring-white/6" aria-label={t('rMode')}>
        {tabs.map(([m, label, icon]) => (
          <button key={m} type="button" onClick={() => (buzz(8), setMode(m))} aria-current={mode === m ? 'page' : undefined} className={`relative flex flex-col items-center justify-center gap-0.5 rounded-[1.1rem] text-[0.74rem] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-accent ${mode === m ? 'text-ink' : 'text-muted'}`}>
            {mode === m && <motion.span layoutId="remote-tab" aria-hidden="true" className="absolute inset-0 rounded-[1.1rem] bg-raised" transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 36 }} />}
            <Icon d={icon} size={22} className={`relative ${mode === m ? 'text-accent' : ''}`} />
            <span className="relative landscape:sr-only">{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
