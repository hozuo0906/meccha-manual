// The exercise only acts on the reader's composed canvas. It has no access
// to a live page, a tab, or the original screenshot data.
export function validPracticeRectangles(annotations) {
  if (!Array.isArray(annotations)) return [];
  return annotations.filter(item => item?.type === "rectangle" &&
    [item.x, item.y, item.width, item.height].every(Number.isFinite) &&
    item.x >= 0 && item.y >= 0 && item.width > 0 && item.height > 0 &&
    item.x + item.width <= 1 && item.y + item.height <= 1);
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
  }
  const resize = new ResizeObserver(align);
  resize.observe(canvas);
  align();
  return {
    canvas, hit,
    remove() {
      resize.disconnect();
      hit.remove();
    }
  };
}
