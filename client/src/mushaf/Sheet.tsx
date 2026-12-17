// A sheet that rises from the bottom over the page (the index, the settings, «ماذا أستطيع أن أقول؟», «المزيد»): a
// native modal <dialog>, so the browser keeps the focus inside it, closes it on Escape and on the phone's back
// gesture, and gives the focus back to the button that opened it. A tap on the page behind closes it too.
import React, { useEffect, useLayoutEffect, useRef } from 'react';
import './controls.css';

interface Props {
  title: string;
  onClose: () => void;
  /** beside the title (a field, a count) */
  head?: React.ReactNode;
  /** tall: most of the screen (a long list) */
  tall?: boolean;
  className?: string;
  children: React.ReactNode;
}

/** Closes a modal dialog on a press and release outside its box (closedby="any" where the browser has it; this is the
 *  same for the others). The pointer's place is tested, not the target: the dialog is the target of its own padding. */
export function useLightDismiss(ref: React.RefObject<HTMLDialogElement | null>, onClose: () => void) {
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    let pressedOutside = false;
    const outside = (e: PointerEvent | MouseEvent) => {
      const r = d.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const down = (e: PointerEvent) => void (pressedOutside = outside(e));
    const click = (e: MouseEvent) => {
      if (pressedOutside && outside(e)) onClose();
      pressedOutside = false;
    };
    d.addEventListener('pointerdown', down);
    d.addEventListener('click', click);
    return () => {
      d.removeEventListener('pointerdown', down);
      d.removeEventListener('click', click);
    };
  }, [ref, onClose]);
}

/** Opens the dialog as a modal when it mounts, and reports its closing (Escape, the back gesture) to the owner. */
export function useModal(ref: React.RefObject<HTMLDialogElement | null>, onClose: () => void) {
  const closed = useRef(onClose);
  closed.current = onClose;
  // (a layout effect: its cleanup runs while the dialog is still in the page, so close() can return the focus)
  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    // a browser older than <dialog> (before 2022) shows it in place: still a sheet, without the focus care
    if (typeof d.showModal === 'function') {
      if (!d.open) d.showModal();
    } else d.setAttribute('open', '');
    const onCancel = (e: Event) => {
      e.preventDefault(); // the owner unmounts it: one way out for Escape, the buttons and a tap outside
      closed.current();
    };
    d.addEventListener('cancel', onCancel);
    return () => {
      d.removeEventListener('cancel', onCancel);
      if (d.open && typeof d.close === 'function') d.close(); // gives the focus back to the opener
    };
  }, [ref]);
}

export const Sheet: React.FC<Props> = ({ title, onClose, head, tall, className, children }) => {
  const ref = useRef<HTMLDialogElement>(null);
  useModal(ref, onClose);
  useLightDismiss(ref, onClose);
  return (
    <dialog ref={ref} className={`msheet ${tall ? 'tall' : ''} ${className ?? ''}`} aria-label={title}>
      <div className="msheet-head">
        <h2>{title}</h2>
        {head}
        <button type="button" className="link" onClick={onClose}>
          إغلاق
        </button>
      </div>
      <div className="msheet-body">{children}</div>
    </dialog>
  );
};
