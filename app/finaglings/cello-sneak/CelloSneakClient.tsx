'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { playEvent, setMuted, unlockAudio } from './audio';
import {
  LEVEL,
  LOONIES,
  PLAYER_RADIUS,
  VISION_FOV,
  VISION_RANGE,
  WORLD_H,
  WORLD_W,
  createInitialState,
  formatTime,
  pointInRect,
  step,
} from './engine';
import type { GameState, Vec } from './types';

const SCALE = 2; // backing-store resolution multiplier
const BEST_KEY = 'cello-sneak-best';
const BEST_EVENT = 'cello-sneak-best-change';
const JOYSTICK_RADIUS = 50;

// ---- Best time (localStorage as an external store) -------------------------
function subscribeBest(cb: () => void) {
  window.addEventListener(BEST_EVENT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(BEST_EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}
function readBest(): string {
  try {
    return window.localStorage.getItem(BEST_KEY) ?? '';
  } catch {
    return '';
  }
}
function saveBest(seconds: number) {
  try {
    const current = parseFloat(readBest());
    if (!Number.isFinite(current) || seconds < current) {
      window.localStorage.setItem(BEST_KEY, String(seconds));
      window.dispatchEvent(new Event(BEST_EVENT));
    }
  } catch {
    /* storage unavailable — fine */
  }
}

// ---- Drawing ---------------------------------------------------------------
function rayLength(origin: Vec, angle: number, max: number): number {
  const cx = Math.cos(angle);
  const cy = Math.sin(angle);
  for (let d = 4; d < max; d += 4) {
    const p = { x: origin.x + cx * d, y: origin.y + cy * d };
    if (p.x < 0 || p.y < 0 || p.x > WORLD_W || p.y > WORLD_H) return d;
    if (LEVEL.obstacles.some((o) => pointInRect(p, o))) return d;
  }
  return max;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawCello(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  // body (two bouts), neck and scroll, laid along the facing direction
  ctx.fillStyle = '#9a3412';
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(-12, 0, 9, 7, 0, 0, Math.PI * 2);
  ctx.ellipse(-3, 0, 6, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#451a03';
  ctx.fillRect(2, -1.2, 16, 2.4);
  ctx.beginPath();
  ctx.arc(19, 0, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, s: GameState, joystick: { active: boolean; o: Vec; c: Vec }) {
  ctx.save();
  ctx.scale(SCALE, SCALE);

  // Asphalt and parking lines
  ctx.fillStyle = '#374151';
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  for (let x = 60; x < WORLD_W; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 290);
    ctx.lineTo(x, 390);
    ctx.stroke();
  }
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.moveTo(0, 270);
  ctx.lineTo(WORLD_W, 270);
  ctx.stroke();
  ctx.setLineDash([]);

  // Door glow
  const d = LEVEL.door;
  const glow = ctx.createRadialGradient(d.x + d.w / 2, d.y + d.h, 4, d.x + d.w / 2, d.y + d.h, 120);
  glow.addColorStop(0, 'rgba(254,240,138,0.45)');
  glow.addColorStop(1, 'rgba(254,240,138,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(d.x - 120, d.y, d.w + 240, 180);

  // Obstacles
  for (const o of LEVEL.obstacles) {
    if (o.kind === 'wall') {
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.fillStyle = '#f5f5f4';
      ctx.fillRect(o.x, o.y + o.h - 8, o.w, 4);
    } else if (o.kind === 'car') {
      ctx.fillStyle = o.color ?? '#888';
      roundRect(ctx, o.x, o.y, o.w, o.h, 8);
      ctx.fill();
      ctx.fillStyle = 'rgba(15,23,42,0.55)';
      roundRect(ctx, o.x + 6, o.y + 14, o.w - 12, 18, 4);
      ctx.fill();
      roundRect(ctx, o.x + 6, o.y + 50, o.w - 12, 14, 4);
      ctx.fill();
    } else if (o.kind === 'cart') {
      ctx.fillStyle = '#9ca3af';
      roundRect(ctx, o.x, o.y, o.w, o.h, 4);
      ctx.fill();
      ctx.strokeStyle = '#4b5563';
      ctx.lineWidth = 1.5;
      for (let x = o.x + 8; x < o.x + o.w; x += 12) {
        ctx.beginPath();
        ctx.moveTo(x, o.y + 3);
        ctx.lineTo(x, o.y + o.h - 3);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = '#d1d5db';
      ctx.beginPath();
      ctx.arc(o.x + o.w / 2, o.y + o.h / 2, o.w / 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Sign and door
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CANADIAN TIRE', WORLD_W / 2, 16);
  ctx.fillStyle = '#bae6fd';
  ctx.fillRect(d.x, d.y, d.w, d.h);
  ctx.strokeStyle = '#0c4a6e';
  ctx.lineWidth = 2;
  ctx.strokeRect(d.x, d.y, d.w, d.h);
  ctx.beginPath();
  ctx.moveTo(d.x + d.w / 2, d.y);
  ctx.lineTo(d.x + d.w / 2, d.y + d.h);
  ctx.stroke();
  ctx.fillStyle = '#0c4a6e';
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.fillText('OPEN', d.x + d.w / 2, d.y + d.h / 2 + 4);

  // Noise pings
  for (const p of s.pings) {
    const k = p.age / 0.7;
    ctx.strokeStyle = p.kind === 'bonk' ? `rgba(251,146,60,${1 - k})` : `rgba(255,255,255,${0.7 * (1 - k)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.pos.x, p.pos.y, p.radius * (0.25 + 0.75 * k), 0, Math.PI * 2);
    ctx.stroke();
  }

  // Guard vision cone (clipped by obstacles)
  const g = s.guard;
  const cone = ctx.createRadialGradient(g.pos.x, g.pos.y, 6, g.pos.x, g.pos.y, VISION_RANGE);
  const alarmed = s.seen || s.meter > 0.05;
  cone.addColorStop(0, alarmed ? 'rgba(248,113,113,0.5)' : 'rgba(253,224,71,0.45)');
  cone.addColorStop(1, alarmed ? 'rgba(248,113,113,0.05)' : 'rgba(253,224,71,0.04)');
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(g.pos.x, g.pos.y);
  const rays = 28;
  for (let i = 0; i <= rays; i++) {
    const a = g.angle - VISION_FOV / 2 + (VISION_FOV * i) / rays;
    const len = rayLength(g.pos, a, VISION_RANGE);
    ctx.lineTo(g.pos.x + Math.cos(a) * len, g.pos.y + Math.sin(a) * len);
  }
  ctx.closePath();
  ctx.fill();

  // Player (drawn before hedges so hedges cover them)
  const p = s.player;
  const facing = Math.atan2(p.facing.y, p.facing.x);
  const hiddenInHedge = LEVEL.hedges.some((h) => pointInRect(p.pos, h));
  ctx.globalAlpha = hiddenInHedge ? 0.55 : 1;
  drawCello(ctx, p.pos.x, p.pos.y, facing);
  ctx.fillStyle = p.sneaking ? '#a78bfa' : '#fbbf24';
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(p.pos.x, p.pos.y, PLAYER_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // toque
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(p.pos.x, p.pos.y - 2, PLAYER_RADIUS - 3, Math.PI, 0);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Hedges
  for (const h of LEVEL.hedges) {
    ctx.fillStyle = 'rgba(22,101,52,0.92)';
    roundRect(ctx, h.x, h.y, h.w, h.h, 10);
    ctx.fill();
    ctx.fillStyle = 'rgba(74,222,128,0.35)';
    for (let x = h.x + 8; x < h.x + h.w - 4; x += 14) {
      ctx.beginPath();
      ctx.arc(x, h.y + h.h / 2 + ((x / 14) % 2 ? 4 : -4), 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Guard body and alert marker
  ctx.fillStyle = '#1e3a8a';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(g.pos.x, g.pos.y, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(g.pos.x + Math.cos(g.angle) * 6, g.pos.y + Math.sin(g.angle) * 6, 3, 0, Math.PI * 2);
  ctx.fill();
  if (s.meter > 0.01 || g.mode === 'investigate') {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(g.pos.x - 15, g.pos.y - 24, 30, 6);
    ctx.fillStyle = s.meter > 0.6 ? '#ef4444' : '#f59e0b';
    ctx.fillRect(g.pos.x - 15, g.pos.y - 24, 30 * s.meter, 6);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(s.meter > 0.01 ? '!' : '?', g.pos.x, g.pos.y - 28);
  }

  // Virtual joystick
  if (joystick.active) {
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(joystick.o.x, joystick.o.y, JOYSTICK_RADIUS, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.arc(joystick.c.x, joystick.c.y, 16, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

// ---- Component -------------------------------------------------------------
type Hud = { status: GameState['status']; loonies: number; time: number; mode: 'patrol' | 'investigate'; seen: boolean };

export default function CelloSneakClient() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<GameState>(createInitialState());
  const keysRef = useRef(new Set<string>());
  const shiftRef = useRef(false);
  const sneakToggleRef = useRef(false);
  const tossRef = useRef(false);
  const joyRef = useRef({ active: false, id: -1, o: { x: 0, y: 0 }, c: { x: 0, y: 0 }, vec: { x: 0, y: 0 } });
  const mutedRef = useRef(false);

  const [hud, setHud] = useState<Hud>({ status: 'playing', loonies: LOONIES, time: 0, mode: 'patrol', seen: false });
  const [sneakToggle, setSneakToggle] = useState(false);
  const [muted, setMutedState] = useState(false);
  const best = useSyncExternalStore(subscribeBest, readBest, () => '');

  const restart = useCallback(() => {
    stateRef.current = createInitialState();
    tossRef.current = false;
  }, []);

  const toss = useCallback(() => {
    unlockAudio();
    tossRef.current = true;
  }, []);

  const toggleSneak = useCallback(() => {
    unlockAudio();
    sneakToggleRef.current = !sneakToggleRef.current;
    setSneakToggle(sneakToggleRef.current);
  }, []);

  const toggleMute = useCallback(() => {
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
    setMutedState(mutedRef.current);
  }, []);

  // Keyboard
  useEffect(() => {
    const GAME_KEYS = new Set(['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', ' ']);
    function onKeyDown(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'shift') shiftRef.current = true;
      if (k === 'r') {
        restart();
        return;
      }
      if (!GAME_KEYS.has(k)) return;
      e.preventDefault();
      unlockAudio();
      if (k === ' ') {
        if (!e.repeat) tossRef.current = true;
      } else keysRef.current.add(k);
    }
    function onKeyUp(e: KeyboardEvent) {
      const k = e.key.toLowerCase();
      if (k === 'shift') shiftRef.current = false;
      keysRef.current.delete(k);
    }
    function onBlur() {
      keysRef.current.clear();
      shiftRef.current = false;
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [restart]);

  // Game loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.width = WORLD_W * SCALE;
    canvas.height = WORLD_H * SCALE;

    let raf = 0;
    let last = performance.now();
    let hudClock = 0;
    let bestSaved = false;
    let lastStatus: GameState['status'] = 'playing';

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      const keys = keysRef.current;
      let dx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
      let dy = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
      if (joyRef.current.active) {
        dx += joyRef.current.vec.x;
        dy += joyRef.current.vec.y;
      }
      const prev = stateRef.current;
      const next = step(prev, { dx, dy, sneak: shiftRef.current || sneakToggleRef.current, toss: tossRef.current }, dt);
      tossRef.current = false;
      stateRef.current = next;

      for (const ev of next.events) playEvent(ev);
      if (next.status === 'playing') bestSaved = false;
      if (next.status === 'won' && !bestSaved) {
        bestSaved = true;
        saveBest(Math.round(next.time * 10) / 10);
      }

      draw(ctx, next, joyRef.current);

      hudClock -= dt;
      if (hudClock <= 0 || next.status !== lastStatus) {
        hudClock = 0.1;
        pushHud(next);
      }
      raf = requestAnimationFrame(frame);
    };

    const pushHud = (s: GameState) => {
      lastStatus = s.status;
      const time = Math.round(s.time * 10) / 10;
      setHud((h) =>
        h.status === s.status && h.loonies === s.loonies && h.time === time && h.mode === s.guard.mode && h.seen === s.seen
          ? h
          : { status: s.status, loonies: s.loonies, time, mode: s.guard.mode, seen: s.seen },
      );
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Pointer joystick (mouse drag or touch) on the left half of the canvas
  const toWorld = (e: React.PointerEvent<HTMLCanvasElement>): Vec => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * WORLD_W, y: ((e.clientY - r.top) / r.height) * WORLD_H };
  };
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    unlockAudio();
    const p = toWorld(e);
    if (joyRef.current.active) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    joyRef.current = { active: true, id: e.pointerId, o: p, c: p, vec: { x: 0, y: 0 } };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const j = joyRef.current;
    if (!j.active || j.id !== e.pointerId) return;
    const p = toWorld(e);
    let vx = p.x - j.o.x;
    let vy = p.y - j.o.y;
    const len = Math.hypot(vx, vy);
    if (len > JOYSTICK_RADIUS) {
      vx = (vx / len) * JOYSTICK_RADIUS;
      vy = (vy / len) * JOYSTICK_RADIUS;
    }
    j.c = { x: j.o.x + vx, y: j.o.y + vy };
    const mag = Math.min(1, len / JOYSTICK_RADIUS);
    const clamped = Math.hypot(vx, vy) || 1;
    j.vec = len < 8 ? { x: 0, y: 0 } : { x: (vx / clamped) * mag, y: (vy / clamped) * mag };
  };
  const onPointerEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (joyRef.current.id !== e.pointerId) return;
    joyRef.current = { active: false, id: -1, o: { x: 0, y: 0 }, c: { x: 0, y: 0 }, vec: { x: 0, y: 0 } };
  };

  const statusText =
    hud.status === 'won'
      ? `Made it in ${formatTime(hud.time)}. Aisle 4 has your cello strings.`
      : hud.status === 'caught'
        ? "Caught. \"Sir, you can't bring that in here.\""
        : hud.seen
          ? 'Spotted! Break line of sight!'
          : hud.mode === 'investigate'
            ? 'The guard heard something…'
            : 'Stay out of the yellow cone.';

  const btn =
    'rounded-lg px-4 py-2 text-sm font-semibold select-none touch-manipulation bg-slate-800 text-slate-100 hover:bg-slate-700 active:bg-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400';

  return (
    <div className="mt-6 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-mono tabular-nums">⏱ {formatTime(hud.time)}</span>
        <span>🪙 Loonies: {hud.loonies}</span>
        <span className="text-gray-600 dark:text-gray-400">Best: {best ? formatTime(parseFloat(best)) : '—'}</span>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-slate-700 bg-slate-950">
        <canvas
          ref={canvasRef}
          className="block w-full touch-none select-none [-webkit-touch-callout:none]"
          style={{ aspectRatio: `${WORLD_W} / ${WORLD_H}` }}
          aria-label="Game board: top-down view of the Canadian Tire parking lot"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
        />
        {hud.status !== 'playing' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/60 p-4 text-center text-white">
            <p className="text-2xl font-bold">{hud.status === 'won' ? 'You’re in!' : 'Busted'}</p>
            <p className="max-w-sm text-sm">{statusText}</p>
            <button type="button" className={btn} onClick={restart} autoFocus>
              Try again (R)
            </button>
          </div>
        )}
      </div>

      <p role="status" aria-live="polite" className="min-h-6 text-center text-sm">
        {statusText}
      </p>

      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={btn} aria-pressed={sneakToggle} onClick={toggleSneak}>
          {sneakToggle ? '🤫 Sneaking' : '🚶 Walking'} (Shift)
        </button>
        <button type="button" className={btn} onClick={toss} disabled={hud.loonies === 0}>
          Toss loonie (Space)
        </button>
        <button type="button" className={btn} onClick={restart}>
          Restart (R)
        </button>
        <button type="button" className={btn} aria-pressed={muted} onClick={toggleMute}>
          {muted ? '🔇 Muted' : '🔊 Sound'}
        </button>
      </div>

      <p className="text-center text-xs text-gray-500 dark:text-gray-400">
        Move with WASD / arrows, or drag on the board. Hold Shift (or tap Sneak) to move silently at half speed. Walking is
        noisy, and bumping into cars goes <em>bonk</em>. Hedges hide you. Toss a loonie to lure the guard away.
      </p>
    </div>
  );
}
