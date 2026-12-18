import { useEffect, useRef, useState } from "react";

// "Are you sure?" box that covers the game card (its parent `.game`) and nothing else.
// Not a native modal <dialog>: those cover the whole page. The caller makes the rest of
// the game `inert`, so focus and clicks cannot reach it while this is open.
export default function ConfirmReset({ onConfirm, onCancel }) {
  const cancelRef = useRef(null);
  // the element that opened this (the Reset button), focused again on close
  const [opener] = useState(() => document.activeElement);

  useEffect(() => {
    cancelRef.current.focus();
    // on the document, so Escape also works after a click outside the card took the focus
    const onKeyDown = (event) => event.key === "Escape" && onCancel();
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      opener?.focus?.();
    };
  }, [opener, onCancel]);

  return (
    <div
      className="confirm-overlay"
      // a click on the dimmed area (not on the box) cancels
      onClick={(event) => event.target === event.currentTarget && onCancel()}
    >
      <div
        className="confirm"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
      >
        <h2 id="confirm-title" className="confirm__title">
          Are you sure?
        </h2>
        <div className="confirm__buttons">
          {/* the safe choice has the initial focus */}
          <button
            ref={cancelRef}
            type="button"
            className="confirm__button"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="confirm__button confirm__button--danger"
            onClick={onConfirm}
          >
            Yes, reset
          </button>
        </div>
      </div>
    </div>
  );
}
