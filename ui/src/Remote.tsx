/**
 * The phone remote, served at /remote on the local network.
 * Four modes: remote (d-pad), gamepad, keyboard and touchpad.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LangContext, pickLang, useT } from './i18n';
import { api } from './nav';

type Mode = 'remote' | 'pad' | 'keys' | 'touch';
type Send = (m: Record<string, unknown>) => void;

const buzz = () => navigator.vibrate?.(12);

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
          navigator.vibrate?.([20, 60, 20]);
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

function Pin({ onToken }: { onToken: (t: string) => void }) {
  const t = useT();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const submit = async (p: string) => {
    try {
      const r = await api<{ token: string }>('/api/pair', { pin: p });
      localStorage.setItem('couch-token', r.token);
      onToken(r.token);
    } catch (e) {
      const err = e as Error & { status?: number };
      setErr(err.status === 403 ? t('rWrongPin') : err.message);
      setPin('');
    }
  };
  const press = (d: string) => {
    buzz();
    const next = (pin + d).slice(0, 6);
    setPin(next);
    setErr('');
    if (next.length === 6) submit(next);
  };
  return (
    <div className="mx-auto flex h-full max-w-sm flex-col items-center justify-center px-6">
      <h1 className="text-3xl font-extrabold">Couch</h1>
      <p className="mt-2 text-center text-muted">{t('rEnterPin')}</p>
      <div className="num my-8 flex gap-3 text-4xl font-bold" aria-live="polite">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <span key={i} className="flex h-14 w-11 items-center justify-center rounded-2xl bg-surface">{pin[i] ? '•' : ''}</span>
        ))}
      </div>
      <p className="mb-4 min-h-5 text-center text-sm text-warn" role="alert">{err}</p>
      <div className="grid w-full grid-cols-3 gap-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((d, i) =>
          d ? (
            <button key={i} type="button" aria-label={d === '⌫' ? t('rDelete') : d} onClick={() => (d === '⌫' ? setPin(pin.slice(0, -1)) : press(d))} className="num h-16 rounded-2xl bg-surface text-2xl font-semibold active:scale-[0.97]">
              {d}
            </button>
          ) : (
            <span key={i} />
          ),
        )}
      </div>
    </div>
  );
}

/* Press-and-hold button that sends down/up. */
function Hold({ children, down, up, className = '', label }: { children: ReactNode; down: () => void; up: () => void; className?: string; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(e) => {
        try {
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        } catch {
          /* synthetic or already-released pointer */
        }
        buzz();
        down();
      }}
      onPointerUp={up}
      onPointerCancel={up}
      onClick={(e) => {
        // Keyboards and screen readers send a click with no pointer: press and let go.
        if (e.detail === 0) {
          down();
          setTimeout(up, 80);
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={`touch-none select-none rounded-full bg-surface font-bold active:bg-raised ${className}`}
    >
      {children}
    </button>
  );
}

function RemoteMode({ send }: { send: Send }) {
  const t = useT();
  const key = (k: string) => () => send({ t: 'key', k });
  const d = 'flex items-center justify-center text-2xl';
  return (
    <div className="flex h-full flex-col items-center justify-center gap-10">
      <div className="relative h-72 w-72 rounded-full bg-surface">
        <Hold label={t('rUp')} down={key('up')} up={() => {}} className={`absolute left-1/2 top-2 h-20 w-24 -translate-x-1/2 bg-transparent ${d}`}>▲</Hold>
        <Hold label={t('rDown')} down={key('down')} up={() => {}} className={`absolute bottom-2 left-1/2 h-20 w-24 -translate-x-1/2 bg-transparent ${d}`}>▼</Hold>
        <Hold label={t('rLeft')} down={key('left')} up={() => {}} className={`absolute left-2 top-1/2 h-24 w-20 -translate-y-1/2 bg-transparent ${d}`}>◀</Hold>
        <Hold label={t('rRight')} down={key('right')} up={() => {}} className={`absolute right-2 top-1/2 h-24 w-20 -translate-y-1/2 bg-transparent ${d}`}>▶</Hold>
        <Hold label={t('rOk')} down={key('enter')} up={() => {}} className="absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 bg-raised text-xl">OK</Hold>
      </div>
      <div className="grid grid-cols-3 gap-4">
        <Hold label={t('rBack')} down={key('esc')} up={() => {}} className="h-14 w-24 text-base">{t('rBack')}</Hold>
        <Hold label={t('rHome')} down={() => send({ t: 'btn', b: 'guide', down: true })} up={() => send({ t: 'btn', b: 'guide', down: false })} className="h-14 w-24 text-base">{t('rHome')}</Hold>
        <Hold label={t('rPlayPause')} down={key('playpause')} up={() => {}} className="h-14 w-24 text-base">⏯</Hold>
        <Hold label={t('rVolDown')} down={key('volumedown')} up={() => {}} className="h-14 w-24 text-base">Vol −</Hold>
        <Hold label={t('rMute')} down={key('mute')} up={() => {}} className="h-14 w-24 text-base">{t('rMute')}</Hold>
        <Hold label={t('rVolUp')} down={key('volumeup')} up={() => {}} className="h-14 w-24 text-base">Vol +</Hold>
      </div>
    </div>
  );
}

function Stick({ x, y, send, label }: { x: string; y: string; send: Send; label: string }) {
  const base = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const last = useRef(0);
  const move = (e: React.PointerEvent) => {
    const r = base.current!.getBoundingClientRect();
    const rad = r.width / 2;
    let dx = (e.clientX - r.left - rad) / rad;
    let dy = (e.clientY - r.top - rad) / rad;
    const len = Math.hypot(dx, dy);
    if (len > 1) (dx /= len), (dy /= len);
    setPos({ x: dx, y: dy });
    const now = performance.now();
    if (now - last.current > 30) {
      last.current = now;
      send({ t: 'axis', a: x, v: dx });
      send({ t: 'axis', a: y, v: dy });
    }
  };
  const release = () => {
    setPos({ x: 0, y: 0 });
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
        move(e);
      }}
      onPointerMove={(e) => e.buttons && move(e)}
      onPointerUp={release}
      onPointerCancel={release}
      className="touch-none relative h-36 w-36 rounded-full bg-surface"
    >
      <span className="absolute left-1/2 top-1/2 h-16 w-16 rounded-full bg-raised" style={{ transform: `translate(calc(-50% + ${pos.x * 40}px), calc(-50% + ${pos.y * 40}px))` }} />
    </div>
  );
}

function PadMode({ send }: { send: Send }) {
  const btn = (b: string) => ({ down: () => send({ t: 'btn', b, down: true }), up: () => send({ t: 'btn', b, down: false }) });
  const dpad = (d: string) => ({ down: () => send({ t: 'dpad', d, down: true }), up: () => send({ t: 'dpad', d, down: false }) });
  const trig = (a: string) => ({ down: () => send({ t: 'axis', a, v: 1 }), up: () => send({ t: 'axis', a, v: 0 }) });
  const face = 'h-16 w-16 text-xl';
  return (
    <div className="flex h-full flex-col justify-between px-4 py-4">
      <div className="flex justify-between gap-2">
        <div className="flex gap-2">
          <Hold label="Left trigger" {...trig('lt')} className="h-12 w-16 rounded-xl text-sm">LT</Hold>
          <Hold label="Left bumper" {...btn('lb')} className="h-12 w-16 rounded-xl text-sm">LB</Hold>
        </div>
        <div className="flex gap-2">
          <Hold label="View" {...btn('back')} className="h-12 w-12 text-sm">⧉</Hold>
          <Hold label="Guide" {...btn('guide')} className="h-12 w-12 text-sm">◉</Hold>
          <Hold label="Menu" {...btn('start')} className="h-12 w-12 text-sm">≡</Hold>
        </div>
        <div className="flex gap-2">
          <Hold label="Right bumper" {...btn('rb')} className="h-12 w-16 rounded-xl text-sm">RB</Hold>
          <Hold label="Right trigger" {...trig('rt')} className="h-12 w-16 rounded-xl text-sm">RT</Hold>
        </div>
      </div>
      <div className="flex items-center justify-between">
        <Stick x="lx" y="ly" send={send} label="Left stick" />
        <div className="grid grid-cols-3 grid-rows-3 gap-1">
          <span />
          <Hold label="Y" {...btn('y')} className={`${face} text-warn`}>Y</Hold>
          <span />
          <Hold label="X" {...btn('x')} className={`${face} text-sky-400`}>X</Hold>
          <span />
          <Hold label="B" {...btn('b')} className={`${face} text-red-400`}>B</Hold>
          <span />
          <Hold label="A" {...btn('a')} className={`${face} text-good`}>A</Hold>
          <span />
        </div>
      </div>
      <div className="flex items-center justify-between">
        <div className="grid grid-cols-3 grid-rows-3 gap-1">
          <span />
          <Hold label="D-pad up" {...dpad('up')} className="h-12 w-12 rounded-lg">▲</Hold>
          <span />
          <Hold label="D-pad left" {...dpad('left')} className="h-12 w-12 rounded-lg">◀</Hold>
          <span />
          <Hold label="D-pad right" {...dpad('right')} className="h-12 w-12 rounded-lg">▶</Hold>
          <span />
          <Hold label="D-pad down" {...dpad('down')} className="h-12 w-12 rounded-lg">▼</Hold>
          <span />
        </div>
        <Stick x="rx" y="ry" send={send} label="Right stick" />
      </div>
    </div>
  );
}

function KeysMode({ send }: { send: Send }) {
  const t = useT();
  const [text, setText] = useState('');
  const key = (k: string, label: string) => (
    <button key={k} type="button" onClick={() => (buzz(), send({ t: 'key', k }))} className="h-12 rounded-xl bg-surface text-sm font-semibold active:bg-raised">
      {label}
    </button>
  );
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={t('rTypeHere')} className="h-40 w-full rounded-2xl bg-surface p-4 text-lg outline-none" aria-label={t('rTextLabel')} />
      <button
        type="button"
        disabled={!text}
        onClick={() => {
          send({ t: 'text', s: text });
          setText('');
          buzz();
        }}
        className="h-14 rounded-2xl bg-accent text-lg font-bold text-accent-ink disabled:opacity-40"
      >
        {t('rSend')}
      </button>
      <div className="grid grid-cols-4 gap-2">
        {key('enter', 'Enter')}
        {key('backspace', '⌫')}
        {key('tab', 'Tab')}
        {key('esc', 'Esc')}
        {key('left', '◀')}
        {key('up', '▲')}
        {key('down', '▼')}
        {key('right', '▶')}
      </div>
      <p className="text-sm text-muted">{t('rTypeNote')}</p>
    </div>
  );
}

function TouchMode({ send }: { send: Send }) {
  const t = useT();
  const last = useRef<{ x: number; y: number; t: number; moved: number; fingers: number } | null>(null);
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div
        role="application"
        aria-label={t('rTouchLabel')}
        className="touch-none flex-1 rounded-3xl bg-surface"
        onTouchStart={(e) => {
          const t = e.touches[0];
          last.current = { x: t.clientX, y: t.clientY, t: performance.now(), moved: 0, fingers: e.touches.length };
        }}
        onTouchMove={(e) => {
          const l = last.current;
          if (!l) return;
          const t = e.touches[0];
          const dx = t.clientX - l.x;
          const dy = t.clientY - l.y;
          if (e.touches.length >= 2) send({ t: 'scroll', dy: Math.round(-dy / 12) });
          else send({ t: 'move', dx: Math.round(dx * 2), dy: Math.round(dy * 2) });
          last.current = { ...l, x: t.clientX, y: t.clientY, moved: l.moved + Math.abs(dx) + Math.abs(dy), fingers: Math.max(l.fingers, e.touches.length) };
        }}
        onTouchEnd={(e) => {
          const l = last.current;
          if (l && e.touches.length === 0 && l.moved < 8 && performance.now() - l.t < 250) {
            send({ t: 'click', b: l.fingers >= 2 ? 'right' : 'left' });
            buzz();
          }
          if (e.touches.length === 0) last.current = null;
        }}
      />
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => send({ t: 'click', b: 'left' })} className="h-14 rounded-2xl bg-surface font-semibold">{t('rLeftClick')}</button>
        <button type="button" onClick={() => send({ t: 'click', b: 'right' })} className="h-14 rounded-2xl bg-surface font-semibold">{t('rRightClick')}</button>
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
  const tabs: [Mode, string][] = [['remote', t('rRemote')], ['pad', t('rGamepad')], ['keys', t('rKeyboard')], ['touch', t('rTouchpad')]];
  return (
    <div className="flex h-full flex-col" style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 px-4 text-sm text-muted" aria-live="polite">
        <span className="font-bold text-ink">Couch</span>
        {player && <span className="num rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-accent-ink">{t('rPlayer', { n: player })}</span>}
        <span className="flex-1" />
        <span className={status === 'ready' ? 'text-good' : 'text-warn'}>{status === 'ready' ? (inputReady ? t('rConnected') : t('rPreview')) : status === 'connecting' ? `${t('rConnecting')}…` : `${t('rReconnecting')}…`}</span>
      </div>
      <main className="min-h-0 flex-1">
        {mode === 'remote' && <RemoteMode send={send} />}
        {mode === 'pad' && <PadMode send={send} />}
        {mode === 'keys' && <KeysMode send={send} />}
        {mode === 'touch' && <TouchMode send={send} />}
      </main>
      <nav className="grid h-16 shrink-0 grid-cols-4 border-t border-line" aria-label={t('rMode')}>
        {tabs.map(([m, label]) => (
          <button key={m} type="button" onClick={() => setMode(m)} aria-current={mode === m ? 'page' : undefined} className={`text-sm font-semibold ${mode === m ? 'text-accent' : 'text-muted'}`}>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
