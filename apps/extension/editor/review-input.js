// Confirmation can replace the focused button with a different picture,
// another action or an editable caption before a physical gesture ends.
const confirmation = "[data-confirm-image], [data-confirm-next]";
const transfersFocus = `${confirmation}, [data-inspect-image], #dismissZoom, .edit-instruction, #editWording, .return-to-step`;

export function protectReviewInput(detail) {
  let lastPress = null;
  let heldKey = null;
  detail.addEventListener("click", event => {
    if (!event.detail) { lastPress = null; return; }
    const { clientX: x, clientY: y, timeStamp: time, pointerType } = event;
    // A touch double tap may arrive as two single clicks. Also respect the
    // browser's longer double-click interval for users who have changed it.
    if (lastPress && lastPress.pointerType === pointerType &&
        (event.detail > 1 || time - lastPress.time < 320) &&
        Math.hypot(x - lastPress.x, y - lastPress.y) < 10) {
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
