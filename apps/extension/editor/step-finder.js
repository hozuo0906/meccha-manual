import { compileStepQuery, findStepExcerpt } from "./step-query.js";

const STATE_LABELS = {
  ready: "確認済み", review: "要確認", failed: "画像エラー",
  unavailable: "画像なし", queued: "準備中", capturing: "準備中", none: "説明のみ"
};

// Use text nodes throughout, including when a line of the draft resembles markup.
function addExcerpt(node, text, query) {
  const excerpt = query && findStepExcerpt(text, query);
  if (!excerpt) {
    node.textContent = text;
    return;
  }
  const mark = document.createElement("mark");
  mark.textContent = excerpt.match;
  node.append(excerpt.before, mark, excerpt.after);
}

function resultRow(step, kind, current, query, index, match) {
  const row = document.createElement("li");
  row.id = "finder-step-" + index;
  row.setAttribute("role", "option");
  row.setAttribute("aria-selected", "false");
  const number = document.createElement("span");
  number.className = "step-number";
  number.textContent = step.order;
  const copy = document.createElement("div");
  copy.className = "finder-copy";
  if (step.id === current) {
    row.setAttribute("aria-current", "step");
    const label = document.createElement("b");
    label.textContent = "編集中";
    copy.append(label);
  }
  const [headline, ...rest] = (step.instruction || "").trim().split(/\r?\n/);
  const title = document.createElement("span");
  addExcerpt(title, headline || "（説明なし）", query);
  copy.append(title);
  if (rest.length && query && !match(step.order, headline)) {
    const extra = document.createElement("small");
    addExcerpt(extra, rest.join(" "), query);
    copy.append(extra);
  }
  const status = document.createElement("span");
  status.className = "finder-state";
  status.dataset.kind = kind;
  status.textContent = STATE_LABELS[kind] || "要確認";
  row.append(number, copy, status);
  return row;
}

export function createStepFinder({ draft, current, kindOf, canOpen, choose }) {
  const open = document.querySelector("#findSteps");
  const dialog = document.querySelector("#stepFinder");
  const input = document.querySelector("#stepQuery");
  const clear = document.querySelector("#clearStepQuery");
  const pending = document.querySelector("#finderPending");
  const matches = document.querySelector("#stepMatches");
  const count = document.querySelector("#finderCount");
  const empty = document.querySelector("#finderEmpty");
  let results = [];
  let active = -1;
  let pendingOnly = false;
  let composing = false;
  let source;

  function highlight(index) {
    matches.children[active]?.setAttribute("aria-selected", "false");
    active = index;
    const option = matches.children[index];
    if (!option) {
      input.removeAttribute("aria-activedescendant");
      return;
    }
    option.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", option.id);
    // Leave both the page and the editor rail exactly where the author left them.
    const rect = option.getBoundingClientRect();
    const list = matches.getBoundingClientRect();
    if (rect.top < list.top || rect.height > list.height) matches.scrollTop += rect.top - list.top;
    else if (rect.bottom > list.bottom) matches.scrollTop += rect.bottom - list.bottom;
  }

  function render(prefer) {
    const query = input.value.trim();
    const match = compileStepQuery(query);
    clear.hidden = !input.value;
    pending.setAttribute("aria-pressed", String(pendingOnly));
    const fragment = document.createDocumentFragment();
    results = [];
    for (const step of draft.steps) {
      const kind = kindOf(step);
      if (pendingOnly && (kind === "none" || kind === "ready")) continue;
      if (!match(step.order, step.instruction)) continue;
      fragment.append(resultRow(step, kind, current(), query, results.length, match));
      results.push(step.id);
    }
    matches.replaceChildren(fragment);
    matches.hidden = !results.length;
    input.setAttribute("aria-expanded", String(!matches.hidden));
    empty.hidden = Boolean(results.length);
    if (!results.length) {
      const done = pendingOnly && !query;
      empty.querySelector("h3").textContent = done ? "確認が必要な手順はありません" : "該当する手順がありません";
      empty.querySelector("p").textContent = done ? "すべての手順から探せます。" :
        pendingOnly ? "「要確認のみ」を外すか、検索語を変えてください。" : "番号か、説明の一部で検索してください。";
    }
    count.textContent = results.length + " / " + draft.steps.length + "手順";
    active = -1;
    matches.scrollTop = 0;
    highlight(results.length ? Math.max(0, results.indexOf(prefer)) : -1);
  }

  function reset() {
    composing = false;
    pendingOnly = false;
    input.value = "";
    input.removeAttribute("aria-activedescendant");
    matches.replaceChildren();
    results = [];
    active = -1;
  }

  function show() {
    if (!canOpen() || !draft.steps.length || document.querySelector("dialog[open]")) return;
    source = document.activeElement;
    reset();
    dialog.showModal();
    input.focus({ preventScroll: true });
    render(current());
  }

  function close(stepId) {
    const trigger = source;
    source = null;
    dialog.close();
    reset();
    if (stepId && draft.steps.some(step => step.id === stepId) && canOpen()) {
      choose(stepId);
    } else {
      // A resize can hide the button that opened the dialog in the side rail.
      const target = trigger?.isConnected && trigger.getClientRects().length && trigger !== document.body
        ? trigger : open.getClientRects().length ? open : document.querySelector("#openNavigation");
      target?.focus({ preventScroll: true });
    }
  }

  open.addEventListener("click", show);
  document.addEventListener("keydown", event => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.altKey ||
        !event.shiftKey || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "f" ||
        event.target.closest("input,textarea,select,[contenteditable],dialog") ||
        document.querySelector("dialog[open], .header-actions details[open], .step-menu[open]") ||
        !draft.steps.length || !canOpen()) return;
    event.preventDefault();
    show();
  });
  document.querySelector("#closeStepFinder").addEventListener("click", () => close());
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    if (!composing) close();
  });
  clear.addEventListener("click", () => {
    input.value = "";
    input.focus();
    render(current());
  });
  pending.addEventListener("click", () => {
    pendingOnly = !pendingOnly;
    input.focus();
    render(current());
  });
  document.querySelector("#resetStepFinder").addEventListener("click", () => {
    reset();
    input.focus();
    render(current());
  });
  input.addEventListener("compositionstart", () => { composing = true; });
  input.addEventListener("compositionend", () => {
    composing = false;
    if (dialog.open) render();
  });
  input.addEventListener("input", event => {
    if (dialog.open && !composing && !event.isComposing) render();
  });
  input.addEventListener("keydown", event => {
    if (composing || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (results[active]) close(results[active]);
    } else if (results.length && ["ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      highlight(Math.max(0, Math.min(results.length - 1, active + (event.key === "ArrowDown" ? 1 : -1))));
    }
  });
  matches.addEventListener("click", event => {
    const row = event.target.closest('[role="option"]');
    if (composing || !row || !matches.contains(row)) return;
    const id = results[Array.prototype.indexOf.call(matches.children, row)];
    if (id) close(id);
  });
  return function refresh() {
    open.disabled = draft.steps.length === 0;
    if (dialog.open && !composing) render(results[active]);
  };
}
