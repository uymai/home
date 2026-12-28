import { MouseEvent, useRef } from 'react';

// How long to ignore taps after the buttons change, so the second half of a double tap, or a tap
// meant for a screen that has just closed itself, can't press whatever appears underneath.
const SETTLE_MS = 300;
// The same for the ice, while the camera is on the move and squares are sliding under the finger.
const CAMERA_START_MS = 300;
const CAMERA_MOVING_MS = 100;

// Throws away taps that landed somewhere the player can't have meant. Nothing here affects the
// keyboard: the browser reports a key press on a button as a click with a `detail` of 0.
export function useStrayTaps() {
  // Timestamps, from performance.now(). Refs because nothing on screen depends on them.
  const ignoreUntil = useRef(0);
  const cameraMovingUntil = useRef(0);
  // Letting go of a drag can still count as a click on whatever is underneath.
  const wasDragged = useRef(false);

  return {
    // Call these when something happens that makes the next tap suspect.
    buttonsChanged: () => {
      ignoreUntil.current = performance.now() + SETTLE_MS;
    },
    iceDragged: () => {
      wasDragged.current = true;
    },
    cameraStarted: () => {
      cameraMovingUntil.current = performance.now() + CAMERA_START_MS;
    },
    cameraMoving: () => {
      cameraMovingUntil.current = Math.max(cameraMovingUntil.current, performance.now() + CAMERA_MOVING_MS);
    },
    // Spread onto the element around the whole game. "Capture" means these run before any button
    // sees the tap.
    everywhere: {
      onPointerDownCapture: () => {
        wasDragged.current = false;
      },
      onClickCapture: (event: MouseEvent) => {
        if (event.detail > 0 && (wasDragged.current || performance.now() < ignoreUntil.current)) {
          event.preventDefault();
          event.stopPropagation();
        }
      },
    },
    // Spread onto the element around the ice.
    onIce: {
      onClickCapture: (event: MouseEvent) => {
        if (event.detail > 0 && performance.now() < cameraMovingUntil.current) {
          event.stopPropagation();
        }
      },
    },
  };
}
