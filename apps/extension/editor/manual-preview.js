import { drawScreenshot } from "./image-renderer.js";
import { assertImageDimensions } from "./image-import.js";
import { icon } from "./editor-icons.js";
import { createReaderZoom } from "./reader-zoom.js";

// Render only canvases near the reader. Never fall back to a raw image if
// annotations or masks cannot be applied. Nothing leaves the extension.
export function createManualPreview({ draft, screenshotFor, imageStatus, imageLabel, onEdit }) {
  const dialog = document.querySelector("#manualPreview");
  const openZoom = createReaderZoom();
  const get = (id) => dialog.querySelector("#" + id);
  const scroll = get("readerScroll");
  const contents = get("readerToc");
  const picker = get("readerPicker");
  const body = get("readerSteps");
  const prev = get("readerPrev");
  const next = get("readerNext");
  const mode = get("readerMode");
  const handles = new WeakMap();
  let current = 0;
  let frame = 0;
  let explicitPosition = null;
  let single = false;
  let generation = 0;
  const position = get("readerPosition");
  const compact = matchMedia("(max-width:600px)");
  const detail = document.createElement("figure");
  detail.className = "reader-closeup";
  const detailLabel = document.createElement("figcaption");
  detailLabel.textContent = "操作箇所";
  const detailImage = document.createElement("canvas");
  detailImage.setAttribute("role", "img");
  detail.append(detailLabel, detailImage);

  // Keep the whole screen for context. On a phone also show a readable
  // close-up from the painted, masked canvas. Only one extra canvas is live.
  function clearDetail() {
    detail.remove();
    detailImage.width = detailImage.height = 1;
  }
  function showDetail() {
    clearDetail();
    if (!single || !compact.matches || !dialog.open) return;
    const section = body.children[current];
    const canvas = section?.querySelector(".reader-visual[data-painted] canvas");
    if (!canvas || section.hidden) return;
    const target = screenshotFor(draft.steps[current])?.annotations?.find((item) => item.type === "rectangle");
    if (!target || ![target.x, target.y, target.width, target.height].every(Number.isFinite) ||
        target.width <= 0 || target.height <= 0 || target.x < 0 || target.y < 0 ||
        target.x + target.width > 1 || target.y + target.height > 1) return;
    const { width, height } = canvas;
    const w = Math.max(190, Math.ceil(target.width * width + 44));
    const h = Math.min(height, Math.max(94, Math.ceil(target.height * height + 74)));
    if (w > width * .74 || h > w * .85) return;
    const x = Math.max(0, Math.min(width - w, Math.round((target.x + target.width / 2) * width - w / 2)));
    const y = Math.max(0, Math.min(height - h, Math.round(target.y * height - 51)));
    const scale = Math.min(1, 1200 / w);
    detailImage.width = Math.round(w * scale);
    detailImage.height = Math.round(h * scale);
    detailImage.setAttribute("aria-label", "手順" + (current + 1) + "の囲み枠を拡大");
    detailImage.getContext("2d").drawImage(canvas, x, y, w, h, 0, 0, detailImage.width, detailImage.height);
    section.append(detail);
  }
  compact.addEventListener("change", showDetail);

  function release(canvas) {
    handles.delete(canvas);
    canvas.width = canvas.height = 1;
    canvas.style.visibility = "hidden";
    const box = canvas.parentElement;
    if (box) {
      if (box.parentElement === detail.parentElement) clearDetail();
      delete box.dataset.painted;
      if (box.nextElementSibling === document.activeElement) scroll.focus({ preventScroll: true });
      if (box.nextElementSibling) box.nextElementSibling.disabled = true;
    }
  }

  async function paint(canvas) {
    const sequence = ++generation;
    handles.set(canvas, sequence);
    const currentRender = () => handles.get(canvas) === sequence && dialog.open && canvas.isConnected;
    const step = draft.steps[Number(canvas.dataset.index)];
    const screenshot = screenshotFor(step);
    let timer;
    try {
      const image = new Image();
      image.src = screenshot.dataUrl;
      await Promise.race([image.decode(), new Promise((_, reject) => { timer = setTimeout(reject, 10000); })]);
      if (!currentRender()) return;
      assertImageDimensions(image.width, image.height);
      drawScreenshot(canvas.getContext("2d"), image, screenshot);
      canvas.parentElement.style.aspectRatio = canvas.width + " / " + canvas.height;
      canvas.style.visibility = "visible";
      canvas.parentElement.dataset.painted = "true";
      canvas.parentElement.nextElementSibling.disabled = false;
      if (Number(canvas.dataset.index) === current) showDetail();
    } catch {
      if (!currentRender()) return;
      observer.unobserve(canvas);
      release(canvas);
      const warning = document.createElement("p");
      warning.className = "reader-warning";
      warning.textContent = "画像を表示できません。この手順を編集して画像を確認してください。";
      canvas.parentElement.nextElementSibling.remove();
      canvas.parentElement.replaceWith(warning);
    } finally {
      clearTimeout(timer);
    }
  }
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!target.isConnected || !dialog.open) continue;
      if (isIntersecting) void paint(target);
      else release(target);
    }
  }, { root: scroll, rootMargin: "300px 0px" });

  function mark(index) {
    current = index;
    position.textContent = "手順 " + (index + 1) + " / " + draft.steps.length;
    picker.selectedIndex = index;
    // Keep keyboard events inside the reader when a boundary disables the
    // active button. Holding Enter should not immediately reverse direction.
    if ((index === 0 && document.activeElement === prev) ||
        (index === draft.steps.length - 1 && document.activeElement === next)) {
      scroll.focus({ preventScroll: true });
    }
    prev.disabled = index === 0;
    next.disabled = index === draft.steps.length - 1;
    const link = contents.children[index]?.querySelector("button");
    contents.querySelector("[aria-current]")?.removeAttribute("aria-current");
    if (!link) return;
    link.setAttribute("aria-current", "step");
    const item = link.getBoundingClientRect();
    const list = contents.getBoundingClientRect();
    if (item.top < list.top || item.bottom > list.bottom) contents.scrollTop += item.top - list.top - 10;
  }
  function go(index) {
    if (index < 0 || index >= draft.steps.length) return;
    mark(index);
    if (body.contains(document.activeElement) && !body.children[index].contains(document.activeElement)) {
      scroll.focus({ preventScroll: true });
    }
    if (single) {
      for (const section of body.children) section.hidden = Number(section.dataset.index) !== index;
    }
    showDetail();
    const offset = body.children[index].getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
    scroll.scrollTop = single || index === 0 ? 0 : Math.max(0, offset - 16);
    // Several short steps can share the same clamped position at the bottom.
    // Keep the explicit choice until the reader actually moves away from it.
    explicitPosition = single ? null : { top: scroll.scrollTop, atEnd: atEnd() };
  }
  function atEnd() {
    return scroll.scrollTop > 0 && scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 2;
  }
  function trackScroll() {
    frame = 0;
    if (!dialog.open || single || !body.childElementCount) return;
    if (explicitPosition && (Math.abs(explicitPosition.top - scroll.scrollTop) < 1 ||
      (explicitPosition.atEnd && atEnd()))) return;
    explicitPosition = null;
    const rect = scroll.getBoundingClientRect();
    let index = 0;
    if (atEnd()) {
      index = body.childElementCount - 1;
    } else {
      for (const section of body.children) {
        if (section.getBoundingClientRect().top > rect.top + Math.min(130, rect.height * .28)) break;
        index = Number(section.dataset.index);
      }
    }
    if (current !== index) mark(index);
  }
  function showStep(step, index) {
    const [heading, ...more] = (step.instruction?.trim() || "（説明なし）").split(/\r?\n/);
    const link = document.createElement("button");
    link.type = "button";
    const name = document.createElement("span");
    name.textContent = (index + 1) + ". " + heading;
    picker.add(new Option(name.textContent, String(index)));
    link.title = heading;
    link.append(name);
    link.addEventListener("click", () => go(index));
    const item = document.createElement("li");
    item.append(link);
    contents.append(item);

    const section = document.createElement("section");
    section.dataset.index = index;
    const label = document.createElement("h3");
    const number = document.createElement("span");
    number.textContent = index + 1;
    label.append(number, heading);
    section.append(label);
    if (more.join("").trim()) {
      const context = document.createElement("p");
      context.className = "reader-context";
      context.textContent = more.join("\n").trim();
      section.append(context);
    }
    const status = imageStatus(step);
    const screenshot = screenshotFor(step);
    if (status !== "none" && (status !== "ready" || !screenshot)) {
      const note = document.createElement("p");
      note.className = "reader-warning";
      note.textContent = imageLabel(step);
      section.append(note);
    }
    if (screenshot && (status === "ready" || status === "protected")) {
      const box = document.createElement("div");
      box.className = "reader-visual";
      const canvas = document.createElement("canvas");
      canvas.dataset.index = index;
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", "手順" + (index + 1) + "の画像");
      canvas.style.visibility = "hidden";
      box.append(canvas);
      const enlarge = document.createElement("button");
      enlarge.type = "button";
      enlarge.disabled = true;
      enlarge.className = "text-button reader-enlarge";
      enlarge.setAttribute("aria-label", "手順" + step.order + "の画像を拡大");
      enlarge.append(icon("magnify"), "画像を拡大");
      enlarge.addEventListener("click", () => openZoom(canvas, step, screenshot, enlarge));
      box.addEventListener("click", (event) => {
        const rect = box.getBoundingClientRect();
        const scale = Math.min(rect.width / canvas.width, rect.height / canvas.height);
        const x = .5 + (event.clientX - rect.left - rect.width / 2) / (canvas.width * scale);
        const y = .5 + (event.clientY - rect.top - rect.height / 2) / (canvas.height * scale);
        if (x >= 0 && x <= 1 && y >= 0 && y <= 1) openZoom(canvas, step, screenshot, enlarge, { x, y });
      });
      section.append(box, enlarge);
      observer.observe(canvas);
    }
    body.append(section);
  }
  function setMode(value) {
    single = value;
    mode.lastChild.textContent = single ? "全文を表示" : "1手順ずつ";
    mode.setAttribute("aria-pressed", String(single));
    dialog.dataset.single = String(single);
    if (!single) for (const section of body.children) section.hidden = false;
  }
  scroll.addEventListener("scroll", () => {
    if (!frame && !single) frame = requestAnimationFrame(trackScroll);
  }, { passive: true });
  mode.addEventListener("click", () => { setMode(!single); go(current); });
  picker.addEventListener("change", () => go(picker.selectedIndex));
  prev.addEventListener("click", () => go(current - 1));
  next.addEventListener("click", () => go(current + 1));
  get("backToEdit").addEventListener("click", () => dialog.close());
  get("editFromPreview").addEventListener("click", () => {
    const id = draft.steps[current]?.id;
    dialog.close();
    if (id) onEdit(id);
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.target === picker || event.altKey || event.metaKey || event.ctrlKey || event.isComposing) return;
    const row = contents.contains(event.target) && event.target.closest("li");
    const from = row ? Array.from(contents.children).indexOf(row) : current;
    let destination;
    if (event.key === "ArrowLeft" || (row && event.key === "ArrowUp")) destination = from - 1;
    else if (event.key === "ArrowRight" || (row && event.key === "ArrowDown")) destination = from + 1;
    else if (row && event.key === "Home") destination = 0;
    else if (row && event.key === "End") destination = draft.steps.length - 1;
    else return;
    event.preventDefault();
    if (destination < 0 || destination >= draft.steps.length) return;
    go(destination);
    if (row) contents.querySelector('[aria-current="step"]')?.focus({ preventScroll: true });
  });
  function clear() {
    clearDetail();
    observer.disconnect();
    cancelAnimationFrame(frame);
    frame = 0;
    explicitPosition = null;
    body.querySelectorAll("canvas").forEach(release);
    body.replaceChildren();
    contents.replaceChildren();
    picker.replaceChildren();
    get("previewLogo").removeAttribute("src");
  }
  dialog.addEventListener("close", () => { if (!dialog.open) clear(); });

  return function openPreview({ title, description, selectedStepId }) {
    if (!draft.steps.length || dialog.open) return;
    clear();
    get("previewTitle").textContent = title.trim() || "無題の手順書";
    get("previewDescription").textContent = description.trim();
    get("previewMeta").textContent = draft.steps.length + " 手順";
    const logo = get("previewLogo");
    logo.hidden = !draft.branding?.logoDataUrl;
    if (!logo.hidden) logo.src = draft.branding.logoDataUrl;
    const color = draft.branding?.themeColor;
    dialog.style.setProperty("--reader-accent", /^#[a-f\d]{6}$/i.test(color) ? color : "#087f7a");
    setMode(false);
    dialog.showModal();
    draft.steps.forEach(showStep);
    go(Math.max(0, draft.steps.findIndex((step) => step.id === selectedStepId)));
  };
}
