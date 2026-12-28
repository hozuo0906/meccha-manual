// Confirmation can replace the focused button with a different picture,
// another action or an editable caption before a physical gesture ends.
const confirmation = "[data-confirm-image], [data-confirm-next]";
const transfersFocus = `${confirmation}, [data-inspect-image], #dismissZoom, .edit-instruction, #editWording, .return-to-step`;

// The browser can deliver a non-cancelable dialog cancel after repeated
// Escape presses. Handle the key in the open dialog before native dismissal.
// Other close requests still use the dialog's cancel event.
export function guardReviewDismissal(dialog, pending, request) {
  function intercept(event) {
    if (!dialog.open || event.defaultPrevented || !pending()) return;
    event.preventDefault();
    request();
  }
  dialog.addEventListener("cancel", intercept);
  dialog.addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.repeat) event.preventDefault();
    else intercept(event);
  });
}

export function protectReviewInput(detail) {
  let lastPress = null;
  let heldKey = null;
  const sameGesture = event => lastPress && lastPress.pointerType === event.pointerType &&
    (event.detail > 1 || event.timeStamp - lastPress.time < 320) &&
    Math.hypot(event.clientX - lastPress.x, event.clientY - lastPress.y) < 10;
  // A second press can move focus to a control in the next step before
  // click fires. Keep the new picture focused when suppressing that gesture.
  detail.addEventListener("pointerdown", event => {
    if (event.isPrimary && event.button === 0 && sameGesture(event)) event.preventDefault();
  }, true);
  detail.addEventListener("click", event => {
    if (!event.detail) { lastPress = null; return; }
    const { clientX: x, clientY: y, timeStamp: time, pointerType } = event;
    // A touch double tap may arrive as two single clicks. Also respect the
    // browser's longer double-click interval for users who have changed it.
    if (sameGesture(event)) {
      event.preventDefault();
      event.stopPropagation();
      lastPress.time = time;
      return;
    }
    lastPress = event.target.closest(confirmation) ? { x, y, time, pointerType } : null;
  }, true);

  document.addEventListener("keydown", event => {
    if (!event.repeat) {
      heldKey = !event.isComposing && (event.key === "Enter" || event.key === " ") &&
        event.target.matches?.(transfersFocus) ? event.key : null;
      return;
    }
    if (!event.isComposing && heldKey === event.key) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
  document.addEventListener("keyup", event => {
    if (heldKey === event.key) heldKey = null;
  }, true);
  window.addEventListener("blur", () => { heldKey = null; lastPress = null; });
}
