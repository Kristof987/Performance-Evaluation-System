import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
/**
 * Open dialogs, innermost last: only that one answers Escape and Tab. Keys are handled after the page's own
 * handlers, so a control that consumes Escape (an open dropdown) stops it before it closes the dialog.
 */
const stack: object[] = [];

/** Dialog keyboard behaviour: focus moves in on open, Tab stays inside, Escape closes, focus returns to the opener. */
export function useDialog(ref: RefObject<HTMLElement | null>, onEscape: (() => void) | undefined, active = true) {
  const escape = useRef(onEscape);
  useEffect(() => { escape.current = onEscape; });
  useEffect(() => {
    if (!active) return;
    const token = {};
    stack.push(token);
    const opener = document.activeElement as HTMLElement | null;
    const controls = () => [...ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []];
    if (!ref.current?.contains(document.activeElement)) controls()[0]?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (stack[stack.length - 1] !== token) return;
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation();
        escape.current?.();
      } else if (event.key === 'Tab') {
        const items = controls();
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1];
        const inside = ref.current?.contains(document.activeElement);
        if (!inside || (event.shiftKey && document.activeElement === first)) { event.preventDefault(); (inside ? last : first).focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      stack.splice(stack.indexOf(token), 1);
      if (opener?.isConnected) opener.focus();
    };
  }, [active, ref]);
}
