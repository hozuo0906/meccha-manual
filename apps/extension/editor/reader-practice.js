// The exercise only acts on the reader's composed canvas. It has no access
// to a live page, a tab, or the original screenshot data.
export function validPracticeRectangles(annotations) {
  if (!Array.isArray(annotations)) return [];
  return annotations.filter(item => item?.type === "rectangle" &&
    [item.x, item.y, item.width, item.height].every(Number.isFinite) &&
    item.x >= 0 && item.y >= 0 && item.width > 0 && item.height > 0 &&
    item.x + item.width <= 1 && item.y + item.height <= 1);
}

// Prefer enough context to include a field label above the control. The
// rectangle is relative to the final cropped, annotated pixels in both readers.
export function readerDetailBounds(width, height, target, { practice = false } = {}) {
  if (!target || !width || !height) return null;
  // A wide target can have a label anywhere. Keep the whole mark on the
  // main picture and let the learner choose which part to magnify. The
  // alternate views use only the rectangle, never text or a source page.
  const markedWidth = target.width * width, markedHeight = target.height * height;
  if (practice && target.width >= .35 && markedWidth >= 250 && markedWidth >= 5.5 * markedHeight && markedHeight >= 16) {
    const left = Math.floor(target.x * width);
    const top = Math.floor(target.y * height);
    const margin = Math.ceil(markedHeight * .2);
    const x = Math.max(0, left - margin);
    const y = Math.max(0, top - Math.ceil(markedHeight * .75));
    const w = Math.min(width - x, Math.max(190, Math.ceil(markedHeight * 4.8)));
    const h = Math.min(height - y, Math.ceil((target.y + target.height) * height + markedHeight * .12) - y);
    const center = Math.round(target.x * width + (markedWidth - w) / 2);
    const right = Math.min(width - w, Math.ceil((target.x + target.width) * width) + margin - w);
    const views = [{ x, name: "左側" }, { x: center, name: "中央" }, { x: right, name: "右側" }];
    // Locate the painted slice relative to the outlined field. The shared
    // viewer can downscale the main image independently of the detail.
    for (const view of views) {
      view.start = Math.max(0, (view.x - target.x * width) / markedWidth);
      view.end = Math.min(1, (view.x + w - target.x * width) / markedWidth);
    }
    return { x, y, w, h, views };
  }
  const w = Math.max(190, Math.ceil(target.width * width + 44));
  const h = Math.min(height, Math.max(94, Math.ceil(target.height * height + 74)));
  if (w > width * .74 || h > w * .85) return null;
  const x = Math.max(0, Math.min(width - w, Math.round((target.x + target.width / 2) * width - w / 2)));
  const y = Math.max(0, Math.min(height - h, Math.round(target.y * height - 51)));
  return { x, y, w, h };
}

export function placePracticeTarget(canvas, rect, label, advance) {
  const box = canvas.parentElement;
  const hit = document.createElement("button");
  hit.type = "button";
  hit.className = "reader-target";
  hit.setAttribute("aria-label", label);
  const outline = document.createElement("span");
  outline.setAttribute("aria-hidden", "true");
  hit.append(outline);
  hit.addEventListener("click", event => {
    event.stopPropagation();
    // Touch clicks can have detail=2 even on a new step at a nearby point.
    // The old button is disconnected synchronously when the marker changes.
    if (!hit.isConnected || !box.dataset.painted) return;
    advance();
  });
  box.append(hit);

  // The canvas uses object-fit:contain. Center the ring on the image pixels,
  // then extend only the transparent hit area to at least a finger width.
  function align() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    hit.hidden = !width || !height;
    if (hit.hidden) return;
    const scale = Math.min(width / canvas.width, height / canvas.height);
    const axis = (edge, length, available, pixels, start, size) => {
      const extent = pixels * scale;
      const marked = size * extent;
      const offset = (available - extent) / 2 + start * extent;
      const target = Math.min(available, Math.max(44, marked + 8));
      const origin = Math.max(0, Math.min(available - target, offset + (marked - target) / 2));
      hit.style[edge] = origin + "px";
      hit.style[length] = target + "px";
      outline.style[edge] = (offset - origin) + "px";
      outline.style[length] = marked + "px";
    };
    axis("left", "width", width, canvas.width, rect.x, rect.width);
    axis("top", "height", height, canvas.height, rect.y, rect.height);
    // Keep the locator outside the target, even at the top of the image.
    outline.toggleAttribute("data-below", (height - canvas.height * scale) / 2 + rect.y * canvas.height * scale < 8);
  }
  const resize = new ResizeObserver(align);
  resize.observe(canvas);
  align();
  return {
    canvas, hit, align,
    showView(view) {
      if (!view) {
        outline.replaceChildren();
        return;
      }
      const mark = outline.firstElementChild || document.createElement("i");
      mark.className = "reader-slice";
      mark.style.left = view.start * 100 + "%";
      mark.style.right = (1 - view.end) * 100 + "%";
      if (!mark.parentElement) outline.append(mark);
    },
    remove() {
      resize.disconnect();
      hit.remove();
    }
  };
}
