import type { GameEvent } from './types';

let ctx: AudioContext | null = null;
let muted = false;

/** Browsers only allow audio after a gesture, so call this from input handlers. */
export function unlockAudio(): void {
  if (typeof window === 'undefined') return;
  if (!ctx) {
    const Ctor = window.AudioContext;
    if (!Ctor) return;
    ctx = new Ctor();
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

export function setMuted(value: boolean): void {
  muted = value;
}

function tone(freq: number, start: number, length: number, type: OscillatorType, volume: number, slideTo?: number) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + length);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + length + 0.02);
}

export function playEvent(event: GameEvent): void {
  switch (event) {
    case 'bonk': // a hollow, woody cello thunk
      tone(130, 0, 0.35, 'sawtooth', 0.18, 90);
      tone(65, 0, 0.3, 'sine', 0.25);
      break;
    case 'clink': // loonie on asphalt
      tone(2400, 0, 0.12, 'triangle', 0.12);
      tone(3100, 0.07, 0.15, 'triangle', 0.1);
      break;
    case 'spotted':
      tone(520, 0, 0.12, 'square', 0.08);
      tone(780, 0.1, 0.18, 'square', 0.08);
      break;
    case 'caught':
      tone(300, 0, 0.5, 'sawtooth', 0.15, 80);
      break;
    case 'won': // little cello-ish major arpeggio
      [196, 247, 294, 392].forEach((f, i) => tone(f, i * 0.12, 0.5, 'sawtooth', 0.1));
      break;
  }
}
