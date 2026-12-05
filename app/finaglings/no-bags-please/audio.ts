let ctx: AudioContext | null = null;
let muted = false;

export type Sound = 'stamp' | 'writeUp' | 'peek' | 'closing' | 'fired' | 'won';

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
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + length + 0.02);
}

export function play(sound: Sound): void {
  switch (sound) {
    case 'stamp': // rubber stamp thunk
      tone(160, 0, 0.12, 'square', 0.12, 60);
      tone(80, 0, 0.18, 'sine', 0.25, 40);
      break;
    case 'writeUp': // manager's disappointed buzz
      tone(180, 0.08, 0.35, 'sawtooth', 0.1, 120);
      break;
    case 'peek': // zipper
      tone(900, 0, 0.18, 'sawtooth', 0.04, 2400);
      break;
    case 'closing': // store PA ding-dong
      tone(784, 0, 0.5, 'sine', 0.15);
      tone(622, 0.35, 0.7, 'sine', 0.15);
      break;
    case 'fired':
      tone(392, 0, 0.3, 'triangle', 0.12);
      tone(370, 0.3, 0.3, 'triangle', 0.12);
      tone(349, 0.6, 0.8, 'triangle', 0.12, 220);
      break;
    case 'won':
      [262, 330, 392, 523].forEach((f, i) => tone(f, i * 0.12, 0.45, 'triangle', 0.12));
      break;
  }
}
