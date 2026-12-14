import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/** Visible, focusable descendants of a container, in DOM order. */
export function focusableWithin(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE)]
    .filter((element) => !element.closest("[inert]") && element.getClientRects().length > 0);
}

/**
 * Modal keyboard behaviour for an `aria-modal` dialog (Phase 9.1a, Codex P2):
 * - focus moves to `initialFocus` (or the dialog) on open and back to the opener on close;
 * - Tab / Shift+Tab cycle inside the dialog, focus that escapes is pulled back;
 * - Escape calls `onClose`;
 * - everything outside the dialog's own branch is `inert` while it is open. Only siblings along the path from
 *   the dialog to <body> are touched and each element's previous `inert` state is restored, so other dialogs
 *   and already inert regions are not affected.
 */
export function useModalFocus(dialog: RefObject<HTMLElement | null>, onClose: () => void, initialFocus?: RefObject<HTMLElement | null>) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const root = dialog.current;
    if (!root) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Make every sibling along the path dialog → <body> inert; the dialog branch itself stays interactive.
    const made: HTMLElement[] = [];
    for (let node: HTMLElement | null = root; node && node !== document.body; node = node.parentElement) {
      for (const sibling of node.parentElement?.children ?? []) {
        if (sibling === node || !(sibling instanceof HTMLElement) || sibling.inert || sibling.tagName === "SCRIPT") continue;
        sibling.inert = true;
        made.push(sibling);
      }
    }
    (initialFocus?.current ?? root).focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); closeRef.current(); return; }
      if (event.key !== "Tab") return;
      const items = focusableWithin(root);
      if (items.length === 0) { event.preventDefault(); root.focus(); return; }
      const first = items[0], last = items[items.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && root.contains(active);
      if (event.shiftKey && (!inside || active === first || active === root)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (!inside || active === last)) { event.preventDefault(); first.focus(); }
    };
    const onFocusIn = (event: FocusEvent) => {
      if (event.target instanceof Node && !root.contains(event.target)) (focusableWithin(root)[0] ?? root).focus();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocusIn);
      for (const element of made) element.inert = false;
      if (opener?.isConnected) opener.focus();
    };
  }, [dialog, initialFocus]);
}
