/**
 * Ten-foot navigation: arrow keys, TV remotes (which send arrow keys over CEC or IR),
 * and game controllers through the Gamepad API all move focus between
 * elements marked data-nav. A selects, B goes back, X favourites, Y searches.
 */
import { useEffect, useRef } from 'react';

type Dir = 'up' | 'down' | 'left' | 'right';

function visible(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && !el.closest('[inert]');
}

export function focusables(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-nav]')].filter(visible);
}

export function moveFocus(dir: Dir) {
  const els = focusables();
  const cur = document.activeElement as HTMLElement | null;
  if (!cur || !els.includes(cur)) {
    (document.querySelector<HTMLElement>('[data-nav-default]') ?? els[0])?.focus();
    return;
  }
  const r = cur.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of els) {
    if (el === cur) continue;
    const b = el.getBoundingClientRect();
    const dx = b.left + b.width / 2 - cx;
    const dy = b.top + b.height / 2 - cy;
    const primary = dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy;
    if (primary <= 2) continue;
    const secondary = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
    const score = primary + secondary * 2.2;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  if (best) {
    best.focus({ preventScroll: true });
    // On a TV a jump loses your place; a short glide keeps it. Reduced motion jumps.
    const glide = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    best.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: glide ? 'smooth' : 'auto' });
  }
}

export interface NavHandlers {
  back?: () => void;
  favorite?: () => void;
  search?: () => void;
  menu?: () => void;
}

const typing = () => {
  const el = document.activeElement as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
};

export function useNav(h: NavHandlers) {
  const ref = useRef(h);
  ref.current = h;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
      if (map[e.key]) {
        if (typing() && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
        e.preventDefault();
        moveFocus(map[e.key]);
      } else if (e.key === 'Escape' || (e.key === 'Backspace' && !typing()) || e.key === 'BrowserBack' || e.key === 'GoBack') {
        e.preventDefault();
        ref.current.back?.();
      } else if (e.key === 'ContextMenu' || e.key === 'F1') {
        ref.current.menu?.();
      }
    };
    window.addEventListener('keydown', onKey);

    // Gamepads: poll, with key-repeat for held directions.
    let raf = 0;
    const held = new Map<string, number>();
    const press = (id: string, now: number, fire: () => void) => {
      const since = held.get(id);
      if (since === undefined) {
        held.set(id, now);
        fire();
      } else if (now - since > 380) {
        held.set(id, now - 380 + 110); // then repeat every 110 ms
        fire();
      }
    };
    const loop = (now: number) => {
      const pads = navigator.getGamepads?.() ?? [];
      const active = new Set<string>();
      for (const p of pads) {
        if (!p) continue;
        const b = (i: number) => !!p.buttons[i]?.pressed;
        const ax = p.axes[0] ?? 0;
        const ay = p.axes[1] ?? 0;
        const dirs: [string, boolean, () => void][] = [
          ['up', b(12) || ay < -0.6, () => moveFocus('up')],
          ['down', b(13) || ay > 0.6, () => moveFocus('down')],
          ['left', b(14) || ax < -0.6, () => moveFocus('left')],
          ['right', b(15) || ax > 0.6, () => moveFocus('right')],
        ];
        for (const [id, on, fire] of dirs) if (on) (active.add(id), press(id, now, fire));
        const once: [string, boolean, () => void][] = [
          ['a', b(0), () => (document.activeElement as HTMLElement | null)?.click()],
          ['b', b(1), () => ref.current.back?.()],
          ['x', b(2), () => ref.current.favorite?.()],
          ['y', b(3), () => ref.current.search?.()],
          ['start', b(9), () => ref.current.menu?.()],
        ];
        for (const [id, on, fire] of once) {
          if (on) {
            active.add(id);
            if (!held.has(id)) {
              held.set(id, now);
              fire();
            }
          }
        }
      }
      for (const id of [...held.keys()]) if (!active.has(id)) held.delete(id);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      window.removeEventListener('keydown', onKey);
      cancelAnimationFrame(raf);
    };
  }, []);
}

export async function api<T = unknown>(path: string, body?: unknown): Promise<T> {
  const token = (() => {
    try {
      return localStorage.getItem('couch-token') ?? '';
    } catch {
      return '';
    }
  })();
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Couch-Token': token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error((data as { error?: string }).error ?? res.statusText), { status: res.status });
  return data as T;
}
