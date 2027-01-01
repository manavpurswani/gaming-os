/**
 * Ten-foot navigation: arrow keys, TV remotes (which send arrow keys over CEC or IR)
 * and game controllers through the Gamepad API all move focus between elements
 * marked data-nav. Rows (data-row) remember where you were, like a TV home screen.
 *
 * Controller (standard mapping, by position): bottom face button opens, right goes
 * back, left favourites, top searches, Start opens Settings, View/Select opens the
 * options for the focused tile, bumpers switch sections, triggers jump a page.
 * Keyboard: Enter, Escape/Backspace, F favourites, / searches, O or the menu key
 * opens options, F1 or Home opens Settings, Page Up/Down switch sections.
 */
import { useEffect, useRef } from 'react';
import { play } from './sound';

export type Dir = 'up' | 'down' | 'left' | 'right';

/** The last focus move, so a tile can lean the way focus arrived (the focus engine in Tile.tsx). */
export const lastMove: { dir: Dir | null; at: number } = { dir: null, at: 0 };
export type PadKind = 'xbox' | 'playstation' | 'nintendo' | 'keyboard';

function visible(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && !el.closest('[inert]') && !(el as HTMLButtonElement).disabled;
}

/** Focus stays inside an open dialog (data-trap) when there is one. */
function scope(): ParentNode {
  const traps = document.querySelectorAll<HTMLElement>('[data-trap]');
  return traps.length ? traps[traps.length - 1] : document;
}

export function focusables(): HTMLElement[] {
  return [...scope().querySelectorAll<HTMLElement>('[data-nav]')].filter(visible);
}

const lastInRow = new Map<string, HTMLElement>();
if (typeof document !== 'undefined') {
  document.addEventListener('focusin', (e) => {
    const el = e.target as HTMLElement;
    const row = el.closest<HTMLElement>('[data-row]')?.dataset.row;
    if (row) lastInRow.set(row, el);
  });
}

let lastGlide = 0;
/**
 * Scrolls the focused element into place. A tile in a shelf (a horizontal row inside the
 * main scroller) brings its whole shelf, title included, to the top of the list, so the row
 * you are on always sits in the same spot and the row above is fully out of the way (the
 * tvOS and PS5 home screens behave like this). Each scroller is moved on its own with
 * scrollTo, because two smooth scrollIntoView calls at once cancel each other in Chromium.
 */
function glide(el: HTMLElement) {
  // Smooth for single moves; while a direction is held the row keeps pace instead of lagging behind.
  const now = performance.now();
  const smooth = now - lastGlide > 160 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  lastGlide = now;
  const behavior: ScrollBehavior = smooth ? 'smooth' : 'auto';
  const shelf = el.closest<HTMLElement>('[data-shelf]');
  const row = shelf?.querySelector<HTMLElement>('[data-row]');
  const main = shelf?.parentElement?.closest<HTMLElement>('.rows');
  if (!shelf || !row || !main) {
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior });
    return;
  }
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const pad = 3.6 * rem;
  const r = el.getBoundingClientRect();
  const rr = row.getBoundingClientRect();
  let left = row.scrollLeft;
  if (r.left < rr.left + pad) left += r.left - (rr.left + pad);
  else if (r.right > rr.right - pad) left += r.right - (rr.right - pad);
  if (Math.abs(left - row.scrollLeft) > 0.5) row.scrollTo({ left, behavior });
  const top = main.scrollTop + shelf.getBoundingClientRect().top - main.getBoundingClientRect().top - 0.6 * rem;
  if (Math.abs(top - main.scrollTop) > 0.5) main.scrollTo({ top, behavior });
}

export function focusEl(el: HTMLElement | null | undefined) {
  if (!el) return;
  el.focus({ preventScroll: true });
  glide(el);
}

export function moveFocus(dir: Dir) {
  const els = focusables();
  const cur = document.activeElement as HTMLElement | null;
  if (!cur || !els.includes(cur)) {
    focusEl(scope().querySelector<HTMLElement>('[data-nav-default]') ?? els[0]);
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
    // A real step in that direction, not the few pixels a lifted tile rises while its spring runs
    // (rects include transforms, and a tile next to you can still be lifted from a moment ago).
    const across = dir === 'left' || dir === 'right' ? Math.min(r.width, b.width) : Math.min(r.height, b.height);
    if (primary <= Math.max(2, across * 0.3)) continue;
    const secondary = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
    const score = primary + secondary * 2.2;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  if (!best) {
    play('edge');
    return;
  }
  // Moving into another row goes back to the tile you last had there.
  if (dir === 'up' || dir === 'down') {
    const row = best.closest<HTMLElement>('[data-row]')?.dataset.row;
    const curRow = cur.closest<HTMLElement>('[data-row]')?.dataset.row;
    const remembered = row && row !== curRow ? lastInRow.get(row) : undefined;
    if (remembered && remembered.isConnected && els.includes(remembered)) best = remembered;
  }
  lastMove.dir = dir;
  lastMove.at = performance.now();
  play('move');
  focusEl(best);
}

/** Jumps about a screen's width within the current row or grid (triggers, Page keys in grids). */
export function jump(dir: 1 | -1) {
  const cur = document.activeElement as HTMLElement | null;
  const row = cur?.closest<HTMLElement>('[data-row]');
  if (!cur || !row) return;
  const items = [...row.querySelectorAll<HTMLElement>('[data-nav]')].filter(visible);
  const i = items.indexOf(cur);
  const perScreen = Math.max(1, Math.floor(window.innerWidth / Math.max(1, cur.getBoundingClientRect().width * 1.15)));
  focusEl(items[Math.min(items.length - 1, Math.max(0, i + dir * perScreen))]);
}

export interface NavHandlers {
  back?: () => void;
  favorite?: () => void;
  search?: () => void;
  menu?: () => void;
  options?: () => void;
  section?: (dir: 1 | -1) => void;
  activity?: () => void;
  pad?: (kind: PadKind) => void;
  /** Called on a new controller press; return true to swallow it (the press only wakes the screen). */
  wake?: () => boolean;
}

const typing = () => {
  const el = document.activeElement as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
};

/** Guesses the controller family from the Gamepad API id (vendor ids: Sony 054c, Nintendo 057e). */
export function padKind(id: string): PadKind {
  const s = id.toLowerCase();
  if (s.includes('054c') || /playstation|dualsense|dualshock|wireless controller/.test(s)) return 'playstation';
  if (s.includes('057e') || /nintendo|pro controller|joy-con/.test(s)) return 'nintendo';
  return 'xbox';
}

export function useNav(h: NavHandlers) {
  const ref = useRef(h);
  ref.current = h;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      ref.current.activity?.();
      const map: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
      if (map[e.key]) {
        if (typing() && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
        e.preventDefault();
        moveFocus(map[e.key]);
        return;
      }
      if (e.key === 'Escape' || (e.key === 'Backspace' && !typing()) || e.key === 'BrowserBack' || e.key === 'GoBack') {
        e.preventDefault();
        play('back');
        ref.current.back?.();
        return;
      }
      if (e.key === 'F1' || e.key === 'Home' && !typing()) {
        e.preventDefault();
        ref.current.menu?.();
        return;
      }
      if (e.key === 'PageDown' || e.key === 'PageUp') {
        e.preventDefault();
        ref.current.section?.(e.key === 'PageDown' ? 1 : -1);
        return;
      }
      if (e.key === 'ContextMenu') {
        e.preventDefault();
        ref.current.options?.();
        return;
      }
      if (typing() || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'f' || e.key === 'F') ref.current.favorite?.();
      else if (e.key === '/') (e.preventDefault(), ref.current.search?.());
      else if (e.key === 'o' || e.key === 'O') ref.current.options?.();
    };
    const onPointer = () => ref.current.activity?.();
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointermove', onPointer, { passive: true });

    // Gamepads: poll, with key-repeat for held directions.
    let raf = 0;
    let lastKind = '';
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
          ['lt', b(6), () => jump(-1)],
          ['rt', b(7), () => jump(1)],
        ];
        const once: [string, boolean, () => void][] = [
          ['a', b(0), () => (document.activeElement as HTMLElement | null)?.click()],
          ['b', b(1), () => (play('back'), ref.current.back?.())],
          ['x', b(2), () => ref.current.favorite?.()],
          ['y', b(3), () => ref.current.search?.()],
          ['lb', b(4), () => ref.current.section?.(-1)],
          ['rb', b(5), () => ref.current.section?.(1)],
          ['view', b(8), () => ref.current.options?.()],
          ['start', b(9), () => ref.current.menu?.()],
        ];
        // The first press after the screen dimmed only wakes it, like a key does.
        const fresh = [...dirs, ...once].filter(([id, on]) => on && !held.has(id));
        if (fresh.length && ref.current.wake?.()) {
          for (const [id] of [...dirs, ...once].filter(([, on]) => on)) (active.add(id), held.set(id, now));
          continue;
        }
        for (const [id, on, fire] of dirs) if (on) (active.add(id), press(id, now, fire));
        for (const [id, on, fire] of once) {
          if (on) {
            active.add(id);
            if (!held.has(id)) {
              held.set(id, now);
              fire();
            }
          }
        }
        if (active.size) {
          ref.current.activity?.();
          if (p.id !== lastKind) {
            lastKind = p.id;
            ref.current.pad?.(padKind(p.id));
          }
        }
      }
      for (const id of [...held.keys()]) if (!active.has(id)) held.delete(id);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointermove', onPointer);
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
  if (!res.ok) throw Object.assign(new Error((data as { error?: string }).error ?? res.statusText), { status: res.status, data });
  return data as T;
}
