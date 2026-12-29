import { icon } from "./editor-icons.js";

// A screenful may contain 200 instructions. Retain each button and look up
// the live record by id; undo and redo can replace the record itself.
export function createStepList({ list, draft, select, reorder, kindOf, labelFor, reveal, unframed = () => false }) {
  const rows = new Map();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const movements = new Set();
  let tabStop;
  function stopMotion() {
    for (const motion of movements) motion.cancel();
    movements.clear();
  }
  reduced.addEventListener("change", stopMotion);
  list.addEventListener("pointerdown", stopMotion);
  list.addEventListener("wheel", stopMotion, { passive: true });
  function setTabStop(button) {
    if (tabStop === button) return;
    if (tabStop) tabStop.tabIndex = -1;
    tabStop = button;
    if (button) button.tabIndex = 0;
  }

  list.addEventListener("click", event => {
    const button = event.target.closest("button[data-step-id]");
    if (button) select(button.dataset.stepId);
  });
  list.addEventListener("focusin", event => {
    if (!event.target.matches("button[data-step-id]")) return;
    setTabStop(event.target);
    reveal(event.target);
  });
  list.addEventListener("focusout", event => {
    // Arrow keys preview focus. Returning with Tab should start on the
    // instruction that is actually open, even if Enter was never pressed.
    if (!list.contains(event.relatedTarget)) setTabStop(list.querySelector('[aria-current="step"]'));
  });
  list.addEventListener("keydown", event => {
    if (event.isComposing || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const row = event.target.closest("button[data-step-id]");
    if (!row) return;
    const index = draft.steps.findIndex(step => step.id === row.dataset.stepId);
    if (index < 0) return;
    const delta = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
    if (event.altKey) {
      if (!delta) return;
      event.preventDefault();
      if (draft.steps[index + delta]) reorder(row.dataset.stepId, delta < 0 ? "up" : "down", true);
      return;
    }
    if (!delta && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    stopMotion();
    const next = event.key === "Home" ? 0 : event.key === "End" ? draft.steps.length - 1 : index + delta;
    const target = rows.get(draft.steps[next]?.id)?.button;
    target?.focus({ preventScroll: true });
  });

  function createRow(id) {
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary";
    button.dataset.stepId = id;
    button.tabIndex = -1;
    button.setAttribute("aria-controls", "workSurface");
    const number = document.createElement("span");
    number.className = "step-number";
    const name = document.createElement("span");
    name.className = "step-name";
    const status = document.createElement("span");
    status.className = "step-image-status sr-only";
    const indicator = document.createElement("span");
    indicator.className = "step-indicator";
    indicator.setAttribute("aria-hidden", "true");
    const note = document.createElement("span");
    note.className = "step-unframed";
    note.hidden = true;
    note.textContent = "操作枠なし";
    button.append(number, name, status, indicator, note);
    li.append(button);
    const row = { li, button, number, name, status, indicator, note };
    rows.set(id, row);
    return row;
  }

  function updateRow({ button, number, name, status, indicator, note }, step, selected) {
    const active = step.id === selected ? "step" : "false";
    if (button.getAttribute("aria-current") !== active) button.setAttribute("aria-current", active);
    if (number.textContent !== String(step.order)) number.textContent = step.order;
    if (button.title !== (step.instruction || "説明なし")) {
      button.title = step.instruction || "説明なし";
      name.textContent = step.instruction?.trim().split(/\r?\n/, 1)[0] || "（説明なし）";
    }
    const label = labelFor(step);
    if (status.textContent !== label) status.textContent = label;
    const kind = kindOf(step);
    const advise = kind === "ready" && unframed(step);
    if (note.hidden === advise) note.hidden = !advise;
    if (status.dataset.state === kind) return;
    const completed = status.dataset.state === "review" && kind === "ready";
    status.dataset.state = indicator.dataset.state = kind;
    indicator.replaceChildren();
    if (kind === "ready" || kind === "review") {
      const glyph = icon(kind === "ready" ? "check" : "eye");
      if (completed) glyph.classList.add("just-reviewed");
      indicator.append(glyph);
    } else {
      indicator.textContent = ({ queued: "…", capturing: "…", none: "T" })[kind] || "!";
    }
  }

  function render(selected, changedId) {
    const changedStep = changedId && draft.steps.find(step => step.id === changedId);
    if (changedStep && rows.has(changedId)) {
      updateRow(rows.get(changedId), changedStep, selected);
      return;
    }
    const priorFocus = list.querySelector("button:focus");
    const scrollTop = list.scrollTop;
    const ids = new Set(draft.steps.map(step => step.id));
    for (const [id, row] of rows) {
      if (ids.has(id)) continue;
      row.li.remove();
      rows.delete(id);
    }
    draft.steps.forEach((step, index) => {
      const row = rows.get(step.id) || createRow(step.id);
      updateRow(row, step, selected);
      const slot = list.children[index];
      if (slot !== row.li) list.insertBefore(row.li, slot ?? null);
    });
    list.scrollTop = scrollTop;
    if (priorFocus?.isConnected && document.activeElement === document.body) priorFocus.focus({ preventScroll: true });
    setTabStop(list.querySelector("button:focus") || rows.get(selected)?.button);
  }

  // Only the two exchanged rows move. Never clone screenshots or keep
  // removed content visible. Measure after the rail has restored its scroll.
  function moveWithFeedback(stepId, direction, commit) {
    const index = draft.steps.findIndex(item => item.id === stepId);
    const other = draft.steps[index + (direction === "up" ? -1 : 1)];
    if (index < 0 || !other) return false;
    stopMotion();
    if (reduced.matches || !list.clientHeight) { commit(); return true; }
    const items = [rows.get(stepId)?.li, rows.get(other.id)?.li].filter(Boolean);
    const start = items.map(item => item.getBoundingClientRect().top);
    commit();
    const viewport = list.getBoundingClientRect();
    items.forEach((item, index) => {
      const end = item.getBoundingClientRect();
      const delta = start[index] - end.top;
      if (!delta || Math.abs(delta) > end.height * 2 || end.bottom < viewport.top || end.top > viewport.bottom) return;
      const motion = item.animate([
        { transform: "translateY(" + delta + "px)" }, { transform: "translateY(0)" }
      ], { duration: 160, easing: "cubic-bezier(.2,.7,.2,1)" });
      movements.add(motion);
      motion.onfinish = motion.oncancel = () => movements.delete(motion);
    });
    return true;
  }
  return { render, moveWithFeedback };
}

// These are optional practice targets, separate from required image reviews.
// A shared picture can appear on multiple steps with different instructions.
export function renderFrameLinks(panel, steps, open) {
  const list = panel.querySelector(".frame-links");
  const selected = list.querySelector(":focus")?.dataset.stepId;
  const top = list.scrollTop;
  panel.hidden = !steps.length;
  list.replaceChildren();
  if (!steps.length) return;
  panel.querySelector("strong").textContent = "操作枠なし " + steps.length + "件";
  let target;
  for (const step of steps) {
    const link = document.createElement("button");
    link.type = "button";
    link.className = "secondary";
    link.dataset.stepId = step.id;
    link.textContent = "手順" + step.order + "を確認";
    link.addEventListener("click", () => open(step));
    if (step.id === selected) target = link;
    list.append(link);
  }
  list.scrollTop = top;
  if (selected) {
    const button = target ?? list.firstElementChild;
    button.focus({ preventScroll: true });
    button.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}
