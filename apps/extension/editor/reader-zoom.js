import { drawScreenshot } from "./image-renderer.js";
import { assertImageDimensions } from "./image-import.js";
import { validPracticeRectangles } from "./reader-practice.js";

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
  const outline = document.createElement("span");
  outline.className = "inspect-outline";
  outline.setAttribute("aria-hidden", "true");
  outline.hidden = true;
  view.append(outline);
  const lower = get("zoomSmaller");
  const higher = get("zoomBigger");
  const targetGroup = get("inspectTargets");
  const targetButton = document.createElement("button");
  targetButton.type = "button";
  targetButton.id = "zoomTarget";
  targetButton.className = "secondary";
  targetButton.title = "選んだ操作箇所を中央に戻す";
  targetButton.hidden = true;
  get("dismissZoom").before(targetButton);
  let factor = 1;
  let drag;
  let panned = false;
  let prior;
  const fit = () => Math.min(view.clientWidth / canvas.width, view.clientHeight / canvas.height, 4);
  function center() {
    return {
      x: (view.scrollLeft + view.clientWidth / 2) / Math.max(view.clientWidth, canvas.offsetWidth),
      y: (view.scrollTop + view.clientHeight / 2) / Math.max(view.clientHeight, canvas.offsetHeight)
    };
  }
  function zoom(next, focus = center(), mode = "manual") {
    const min = Math.min(1, fit());
    factor = Math.max(min, Math.min(4, next));
    const width = Math.max(1, Math.floor(canvas.width * factor));
    const height = Math.max(1, Math.floor(canvas.height * factor));
    outline.hidden = true;
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    // The help line participates in flex layout. Resolve it before
    // centering the picture and measuring the first outline.
    const fits = width <= view.clientWidth && height <= view.clientHeight;
    const canEnlarge = factor < 1 || (factor < 4 && fits);
    canvas.toggleAttribute("data-enlarge", canEnlarge);
    get("zoomHelp").textContent = canEnlarge
      ? (fits ? "見たい部分を押すと拡大" : "見たい部分を押すと拡大、ドラッグで移動")
      : "スクロールや矢印キーで移動";
    view.scrollLeft = width * focus.x - view.clientWidth / 2;
    view.scrollTop = height * focus.y - view.clientHeight / 2;
    // Several marked actions can fit on screen at once. Keep the active one
    // identifiable without changing the canvas or covering the marked text.
    if (mode === "target" && (dialog.hasAttribute("data-inspecting") || !targetGroup.hidden)) {
      const rect = prior.target;
      outline.style.left = (canvas.offsetLeft + rect.x * width) + "px";
      outline.style.top = (canvas.offsetTop + rect.y * height) + "px";
      outline.style.width = (width * rect.width) + "px";
      outline.style.height = (height * rect.height) + "px";
      outline.hidden = false;
    }
    prior.mode = mode;
    prior.center = center();
    prior.width = view.clientWidth;
    prior.height = view.clientHeight;
    get("actualZoom").textContent = Math.round(factor * 100) + "%";
    lower.disabled = factor <= min;
    higher.disabled = factor >= 4;
    if (document.activeElement?.disabled) view.focus({ preventScroll: true });
  }
  function focusTarget() {
    const target = prior.target;
    if (!target) return;
    const around = Math.min(2, (view.clientWidth - 36) / (target.width * canvas.width),
      (view.clientHeight - 48) / (target.height * canvas.height));
    zoom(Math.max(fit(), around), { x: target.x + target.width / 2, y: target.y + target.height / 2 }, "target");
  }
  const fitAll = () => zoom(fit(), { x: .5, y: .5 }, "fit");
  // Distinguish a pan from a resize or a programmatic scroll. After rotating,
  // refit an overview, follow the selected frame, or keep the reader's place.
  view.addEventListener("scroll", () => {
    if (!dialog.open || prior.width !== view.clientWidth || prior.height !== view.clientHeight) return;
    const point = center();
    if (point.x !== prior.center?.x || point.y !== prior.center?.y) {
      prior.mode = "manual";
      prior.center = point;
    }
  }, { passive: true });
  window.addEventListener("resize", () => {
    if (!dialog.open || !prior) return;
    if (prior.mode === "fit") fitAll();
    else if (prior.mode === "target") focusTarget();
    else zoom(factor, prior.center);
  });
  function moveTarget(delta) {
    if (!prior || targetGroup.hidden) return;
    const marks = prior.marks;
    prior.index = (prior.index + delta + marks.length) % marks.length;
    prior.target = marks[prior.index];
    targetButton.textContent = "操作箇所 " + (prior.index + 1) + " / " + marks.length;
    focusTarget();
  }
  get("inspectPrevious").onclick = () => moveTarget(-1);
  get("inspectNext").onclick = () => moveTarget(1);
  targetButton.onclick = focusTarget;
  lower.onclick = () => zoom(factor / 1.5);
  higher.onclick = () => zoom(factor * 1.5);
  get("zoomFit").onclick = fitAll;
  get("zoomNatural").onclick = () => zoom(1);
  get("dismissZoom").onclick = () => dialog.close();
  dialog.addEventListener("keydown", (event) => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.isComposing) return;
    const position = { ArrowLeft: [-90, 0], ArrowRight: [90, 0], ArrowDown: [0, 90], ArrowUp: [0, -90] }[event.key];
    if (!position) return;
    event.preventDefault();
    view.scrollBy(...position);
  });
  // Measure the painted image itself, excluding any margins around it.
  // A tap on this copy can only magnify pixels, never approve an image.
  canvas.addEventListener("click", event => {
    if (!dialog.open || !prior || panned || !canvas.hasAttribute("data-enlarge") || event.detail !== 1) return;
    const rect = canvas.getBoundingClientRect();
    zoom(Math.max(1, factor * 2), {
      x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height
    });
  });
  view.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary) return;
    panned = false;
    if (event.button !== 0 || event.pointerType !== "mouse" || event.target !== canvas) return;
    if (view.scrollWidth <= view.clientWidth && view.scrollHeight <= view.clientHeight) return;
    // A wide field may fit its outline while the rest of the picture still
    // scrolls. Keep clicks on the canvas and distinguish them from a drag.
    drag = { x: event.clientX, y: event.clientY, left: view.scrollLeft, top: view.scrollTop, id: event.pointerId };
    canvas.setPointerCapture(event.pointerId);
  });
  view.addEventListener("pointermove", (event) => {
    if (drag?.id !== event.pointerId) return;
    const dx = drag.x - event.clientX, dy = drag.y - event.clientY;
    if (!panned && Math.hypot(dx, dy) < 4) return;
    panned = true;
    view.scrollLeft = drag.left + dx;
    view.scrollTop = drag.top + dy;
  });
  view.addEventListener("lostpointercapture", () => { drag = null; });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    drag = null;
    canvas.width = canvas.height = 1;
    canvas.removeAttribute("style");
    get("zoomHeading").textContent = "";
    outline.hidden = true;
    outline.removeAttribute("style");
    delete dialog.dataset.inspecting;
    targetGroup.hidden = true;
    targetButton.hidden = true;
    targetButton.textContent = "";
    const trigger = prior?.trigger;
    const focusAtOpen = prior?.focusAtOpen;
    prior = null;
    const scroll = trigger?.matches("[data-inspect-image], [data-inspect-natural]")
      ? trigger.closest(matchMedia("(max-width:768px)").matches ? ".layout" : "#workSurface")
      : trigger?.closest("#readerScroll, #writingList, #copyChoices");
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
  return (source, step, screenshot, trigger, pointer, activeIndex = 0) => {
    if (dialog.open || source.width < 2 || source.height < 2 || !painted.has(source)) return;
    const marks = validPracticeRectangles(screenshot.annotations);
    const inspecting = Boolean(trigger?.matches("[data-inspect-image], [data-inspect-natural], #writingList button, #copyChoices button"));
    dialog.toggleAttribute("data-inspecting", inspecting);
    // Zoom has its own cursor. Looking ahead never presses a practice target.
    targetGroup.hidden = marks.length < 2;
    if (targetGroup.hidden) get("dismissZoom").before(targetButton);
    else get("inspectNext").before(targetButton);
    targetButton.setAttribute("aria-live", "polite");
    prior = { trigger, focusAtOpen: document.activeElement, target: marks[activeIndex], marks, index: activeIndex };
    targetButton.hidden = !prior.target;
    targetButton.textContent = "操作箇所" + (marks.length > 1 ? " " + (activeIndex + 1) + " / " + marks.length : "");
    canvas.width = source.width;
    canvas.height = source.height;
    canvas.getContext("2d").drawImage(source, 0, 0);
    const label = "手順 " + step.order;
    canvas.setAttribute("aria-label", label + "の画像");
    get("zoomHeading").textContent = label + "　" + (step.instruction || "").split(/\r?\n/)[0];
    dialog.showModal();
    // For a privacy review start at the top left of the composited image.
    // Mark navigation remains available, but must not hide the rest of the screen.
    if (trigger?.matches("[data-inspect-natural]")) {
      zoom(1, { x: 0, y: 0 });
    } else if (pointer) {
      zoom(Math.max(1, fit() * 1.5), pointer);
    } else if (prior.target) focusTarget();
    else fitAll();
  };
}
