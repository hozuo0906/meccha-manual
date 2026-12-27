import { drawScreenshot } from "./image-renderer.js";
import { assertImageDimensions } from "./image-import.js";

// The reader and wording dialog must both apply masks and replacements
// before enlarging an image. Never fall back to displaying the raw asset.
const painted = new WeakSet();
export async function paintReaderImage(canvas, screenshot, current) {
  painted.delete(canvas);
  const image = new Image();
  let timer;
  try {
    image.src = screenshot.dataUrl;
    await Promise.race([image.decode(), new Promise((_, reject) => { timer = setTimeout(reject, 10000); })]);
    if (!current()) return;
    assertImageDimensions(image.width, image.height);
    drawScreenshot(canvas.getContext("2d"), image, screenshot);
    painted.add(canvas);
  } finally {
    clearTimeout(timer);
  }
}

export function createReaderZoom() {
  const dialog = document.querySelector("#readerZoom");
  const get = (id) => dialog.querySelector("#" + id);
  const view = get("zoomViewport");
  const canvas = get("zoomCanvas");
  const lower = get("zoomSmaller");
  const higher = get("zoomBigger");
  let factor = 1;
  let drag;
  let prior;
  const fit = () => Math.min(view.clientWidth / canvas.width, view.clientHeight / canvas.height, 4);
  function zoom(next, focus) {
    const old = canvas.getBoundingClientRect();
    const rect = view.getBoundingClientRect();
    const x = focus?.x ?? (rect.left + view.clientWidth / 2 - old.left) / old.width;
    const y = focus?.y ?? (rect.top + view.clientHeight / 2 - old.top) / old.height;
    const min = Math.min(1, fit());
    factor = Math.max(min, Math.min(4, next));
    const width = Math.max(1, Math.floor(canvas.width * factor));
    const height = Math.max(1, Math.floor(canvas.height * factor));
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    view.scrollLeft = width * x - view.clientWidth / 2;
    view.scrollTop = height * y - view.clientHeight / 2;
    get("actualZoom").textContent = Math.round(factor * 100) + "%";
    lower.disabled = factor <= min;
    higher.disabled = factor >= 4;
  }
  lower.onclick = () => zoom(factor / 1.5);
  higher.onclick = () => zoom(factor * 1.5);
  get("zoomFit").onclick = () => zoom(fit(), { x: .5, y: .5 });
  get("zoomNatural").onclick = () => zoom(1);
  get("dismissZoom").onclick = () => dialog.close();
  dialog.addEventListener("keydown", (event) => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.isComposing) return;
    const position = { ArrowLeft: [-90, 0], ArrowRight: [90, 0], ArrowDown: [0, 90], ArrowUp: [0, -90] }[event.key];
    if (!position) return;
    event.preventDefault();
    view.scrollBy(...position);
  });
  view.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || event.pointerType !== "mouse" || event.target !== canvas) return;
    drag = { x: event.clientX + view.scrollLeft, y: event.clientY + view.scrollTop, id: event.pointerId };
    view.setPointerCapture(event.pointerId);
  });
  view.addEventListener("pointermove", (event) => {
    if (drag?.id !== event.pointerId) return;
    view.scrollLeft = drag.x - event.clientX;
    view.scrollTop = drag.y - event.clientY;
  });
  view.addEventListener("lostpointercapture", () => { drag = null; });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    drag = null;
    canvas.width = canvas.height = 1;
    canvas.removeAttribute("style");
    get("zoomHeading").textContent = "";
    const trigger = prior?.trigger;
    const focusAtOpen = prior?.focusAtOpen;
    prior = null;
    const scroll = trigger?.closest("#readerScroll, #writingList");
    // Native close restores focus before dispatching the close event.
    // Respect a field the user has already reached, including during IME.
    const active = document.activeElement;
    if (active && active !== document.body && active !== trigger && active !== focusAtOpen) return;
    if (!scroll?.isConnected) return;
    if (trigger.disabled) {
      scroll.focus({ preventScroll: true });
      return;
    }
    trigger.focus({ preventScroll: true });
    // Clicking the picture can open zoom with its button below the fixed footer.
    // Reveal only the clipped part and the focus ring, keeping the reader in place.
    const viewport = scroll.getBoundingClientRect();
    const button = trigger.getBoundingClientRect();
    const clearance = 6;
    if (button.bottom > viewport.bottom - clearance) scroll.scrollTop += button.bottom - viewport.bottom + clearance;
    else if (button.top < viewport.top + clearance) scroll.scrollTop += button.top - viewport.top - clearance;
  });
  return (source, step, screenshot, trigger, pointer) => {
    if (dialog.open || source.width < 2 || source.height < 2 || !painted.has(source)) return;
    prior = { trigger, focusAtOpen: document.activeElement };
    canvas.width = source.width;
    canvas.height = source.height;
    canvas.getContext("2d").drawImage(source, 0, 0);
    const label = "手順 " + step.order;
    canvas.setAttribute("aria-label", label + "の画像");
    get("zoomHeading").textContent = label + "　" + (step.instruction || "").split(/\r?\n/)[0];
    dialog.showModal();
    const target = screenshot.annotations?.find((item) => item.type === "rectangle");
    if (pointer) {
      zoom(Math.max(1, fit() * 1.5), pointer);
    } else if (target) {
      const around = Math.min(2, (view.clientWidth - 36) / (target.width * canvas.width),
        (view.clientHeight - 80) / (target.height * canvas.height));
      zoom(Math.max(fit(), around), { x: target.x + target.width / 2, y: target.y + target.height / 2 });
    } else {
      zoom(fit(), { x: .5, y: .5 });
    }
  };
}
