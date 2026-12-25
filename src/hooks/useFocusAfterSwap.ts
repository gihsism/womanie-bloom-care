import { useLayoutEffect, useRef, type RefObject } from 'react';

// Inline forms and timers that replace the button that opened them (baby
// logging: "Add a feed" -> the form -> back to the buttons). The focused
// button is unmounted with its view, so keyboard and screen-reader users
// landed on <body> at the top of the page (A11Y 2026-12-25).
//
// When `view` changes and focus was lost, move it to the element inside
// `root` marked for the view we came from:
//   data-focus-after="form timer"  (space-separated previous views)
//   data-focus-after="*"           (any previous view)
// A container target needs tabIndex={-1}. Focus that is still on a live
// element (she tapped into something else) is left alone.
export function useFocusAfterSwap(view: string, root: RefObject<HTMLElement>) {
  const prev = useRef(view);
  useLayoutEffect(() => {
    const from = prev.current;
    prev.current = view;
    if (from === view || typeof document === 'undefined') return;
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    const el = root.current;
    if (!el) return;
    const target =
      el.querySelector<HTMLElement>(`[data-focus-after~="${from.replace(/["\\]/g, "")}"]`) ??
      el.querySelector<HTMLElement>('[data-focus-after~="*"]');
    target?.focus({ preventScroll: false });
  }, [view, root]);
}
