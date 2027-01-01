/**
 * Short navigation sounds, made on the spot with WebAudio (no sound files, nothing copied).
 * Quiet by default and off with one switch in Settings. A move sound only plays when the last
 * one was more than 45 ms ago, so holding the d-pad gives a soft patter, not a buzz.
 */
export type Sound = 'move' | 'select' | 'back' | 'launch' | 'edge';

let ctx: AudioContext | null = null;
let on = true;
let lastMove = 0;
const VOLUME = 0.12;

export function setSounds(enabled: boolean) {
  on = enabled;
}

function audio(): AudioContext | null {
  if (!on || typeof window === 'undefined' || !('AudioContext' in window)) return null;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(a: AudioContext, freq: number, at: number, dur: number, gain: number, type: OscillatorType = 'sine', glide?: number) {
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (glide) o.frequency.exponentialRampToValueAtTime(glide, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain * VOLUME, at + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(a.destination);
  o.start(at);
  o.stop(at + dur + 0.02);
}

export function play(s: Sound) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  if (s === 'move') {
    const now = performance.now();
    if (now - lastMove < 45) return;
    lastMove = now;
    tone(a, 1250, t, 0.028, 0.5, 'triangle');
  } else if (s === 'edge') {
    tone(a, 180, t, 0.05, 0.6, 'sine');
  } else if (s === 'select') {
    tone(a, 660, t, 0.07, 0.6, 'triangle');
    tone(a, 990, t + 0.05, 0.09, 0.5, 'triangle');
  } else if (s === 'back') {
    tone(a, 720, t, 0.09, 0.5, 'triangle', 480);
  } else if (s === 'launch') {
    tone(a, 220, t, 0.45, 0.7, 'sine', 440);
    tone(a, 330, t + 0.04, 0.4, 0.35, 'triangle', 660);
    tone(a, 880, t + 0.18, 0.3, 0.25, 'sine');
  }
}
