// Tap-or-drag on a card, shared by the solitaire boards. A press that moves
// less than DRAG_THRESHOLD pixels is a tap; anything further is a drag that
// follows the pointer until release. Works the same for mouse and touch
// (cards set `touch-action: none`, so iPhone doesn't scroll instead).

export const DRAG_THRESHOLD = 6;

export interface Gesture {
  /** Called with the offset from the press point while dragging. */
  onDrag: (dx: number, dy: number) => void;
  /** A press that never moved far enough to be a drag. */
  onTap: () => void;
  /** Released after dragging, with the final offset and the pointer position. */
  onDrop: (dx: number, dy: number, clientX: number, clientY: number) => void;
  /** Always called last, so the board can clear its drag state. */
  onEnd: () => void;
}

export function startGesture(e: React.PointerEvent, g: Gesture) {
  e.preventDefault();
  const startX = e.clientX;
  const startY = e.clientY;
  let moved = false;
  let last = { dx: 0, dy: 0 };

  const onMove = (ev: PointerEvent) => {
    const dx = ev.clientX - startX;
    const dy = ev.clientY - startY;
    if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    moved = true;
    last = { dx, dy };
    g.onDrag(dx, dy);
  };
  const finish = (ev: PointerEvent, cancelled: boolean) => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    g.onEnd();
    if (cancelled) return;
    if (!moved) g.onTap();
    else g.onDrop(last.dx, last.dy, ev.clientX, ev.clientY);
  };
  const onUp = (ev: PointerEvent) => finish(ev, false);
  const onCancel = (ev: PointerEvent) => finish(ev, true);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
}

/** Column under an x position on a board of equal-width columns. */
export function columnAt(x: number, cardW: number, gap: number, columns: number): number {
  return Math.min(columns - 1, Math.max(0, Math.floor((x + gap / 2) / (cardW + gap))));
}
