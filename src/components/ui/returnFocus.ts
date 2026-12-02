import * as React from "react";

// Radix gives focus back to the dialog's <Trigger> when it closes. Most of
// our sheets and dialogs are opened from code (open={...}) with no Trigger,
// so keyboard and screen-reader users landed on <body> at the top of the page
// after Escape (seen on Home's Log sheet, 2026-12-02). Remember what had focus
// as the content opens (onOpenAutoFocus runs before focus moves inside) and
// go back there on close, unless the caller handles it or the element is gone.
export function useReturnFocus(
  onOpenAutoFocus?: (e: Event) => void,
  onCloseAutoFocus?: (e: Event) => void,
) {
  const opener = React.useRef<HTMLElement | null>(null);
  const onOpen = React.useCallback(
    (e: Event) => {
      const el = typeof document !== "undefined" ? document.activeElement : null;
      opener.current = el instanceof HTMLElement && el !== document.body ? el : null;
      onOpenAutoFocus?.(e);
    },
    [onOpenAutoFocus],
  );
  const onClose = React.useCallback(
    (e: Event) => {
      onCloseAutoFocus?.(e);
      const el = opener.current;
      opener.current = null;
      if (e.defaultPrevented || !el || !el.isConnected) return;
      e.preventDefault();
      el.focus({ preventScroll: true });
    },
    [onCloseAutoFocus],
  );
  return { onOpenAutoFocus: onOpen, onCloseAutoFocus: onClose };
}
