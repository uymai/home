import { FocusEvent, RefObject, useEffect, useRef } from 'react';

// Pressing a button often makes that button go away: "Drop the puck" becomes "Roll", and a
// result closes. The browser then forgets where a keyboard player was, and their next Tab could
// land anywhere on the page. This puts focus on `target` whenever that happens.
//
// Spread the returned handler onto the element that contains the buttons.
export function useFocusRescue(target: RefObject<HTMLElement | null>) {
  const lastFocused = useRef<HTMLElement | null>(null);

  // No dependency list on purpose: any render can remove the focused button.
  useEffect(() => {
    const wasRemoved = lastFocused.current && !lastFocused.current.isConnected;
    if (wasRemoved && document.activeElement === document.body) {
      target.current?.focus({ preventScroll: true });
    }
  });

  return {
    onFocus: (event: FocusEvent<HTMLElement>) => {
      lastFocused.current = event.target;
    },
  };
}
