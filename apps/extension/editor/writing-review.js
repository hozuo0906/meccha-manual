import { proposeInstruction, proposedSteps, quoteLabel, selectionField } from "./step-cleanup.js";
import { paintReaderImage } from "./reader-zoom.js";
import { guardReviewDismissal } from "./review-input.js";

// Limit edits to exact recorder phrases. A field value is always written by
// the author. Never infer names or success from pixels, URLs or DOM text.
const targets = new Map([
  ["対象のリンクを開きます。", ["リンク", "を開きます。", "を開く"]],
  ["対象のボタンを押します。", ["ボタン", "を押します。", "を押す"]],
  ["対象のメニューを開きます。", ["メニュー", "を開きます。", "を開く"]],
  ["対象の箇所をクリックします。", ["操作箇所", "をクリックします。", "をクリック"]]
]);
const note = /^見つからない場合は[上下左右]にスクロール(?:してください。|する)$/u;

function suggestion(step, index, steps) {
  const before = step.instruction;
  if (typeof before !== "string" || !Number.isSafeInteger(step.at)) return;
  const previous = steps[index - 1];
  const polite = proposeInstruction(step, { previous }) || before;
  const field = selectionField(step);
  const base = (checked) => checked ? polite : before;
  const change = { id: step.id, step, before, polite };
  if (field) return {
    ...change, kind: "option", label: field + "で選ぶ項目名", placeholder: "選択肢の名前",
    text: (value, checked) => value ? proposeInstruction(step, { optionName: value, polite: checked || before.includes("選びます。") }) : base(checked)
  };
  const parts = polite.split("\n");
  const target = targets.get(parts[0]);
  if (step.kind === "click" && target && (parts.length === 1 || (parts.length === 2 && note.test(parts[1])))) {
    const [name, politeSuffix, simpleSuffix] = target;
    return { ...change, kind: "target", label: name + "の名前", placeholder: "画面に表示される名前",
      text: (value, checked) => value
        ? quoteLabel(value) + (checked || before === polite ? politeSuffix : simpleSuffix) + (parts[1] ? "\n" + parts[1] : "")
        : base(checked) };
  }
  if (index === steps.length - 1 && step.kind === "navigation" &&
      /^(?:切り替わった|「[^「」\r\n]{1,64}」をクリックした後の)画面を確認します。$/u.test(polite)) {
    return { ...change, kind: "result", label: "最後に確認すること", placeholder: "完了時の表示や、変わった箇所",
      text: (value, checked) => base(checked) + (value ? "\n" + value : "") };
  }
  if (before !== polite) return { ...change, text: (_, checked) => base(checked) };
}

function suggestions(steps) {
  return steps.map(suggestion).filter(Boolean);
}

function promptNames(items) {
  const options = items.filter(item => item.kind === "option").length;
  return [options && "選ぶ項目名" + options + "件",
    items.some(item => item.kind === "target") && "操作箇所の名前",
    items.some(item => item.kind === "result") && "最後の確認点"].filter(Boolean).join("と");
}

export function createWritingReview({ draft, screenshotFor, imageStatus, openZoom, confirmDiscard, apply, blocked, onClose }) {
  const get = (id) => document.getElementById(id);
  const dialog = get("writingDialog"), list = get("writingList");
  const fields = get("writingFields"), changes = get("writingChanges");
  const polish = get("writingPolite"), applyButton = get("writingApply");
  const cancel = get("writingCancel"), error = get("writingError");
  const optionButton = get("writingFromOutput");
  let rows = [], trigger, cancelImage;
  const composing = new Set();
  const edits = new Map();

  function showCandidates(items) {
    const control = get("editWording");
    if (!control) return;
    control.hidden = !items.length;
    control.disabled = blocked();
    const count = items.length + "件";
    const badge = control.querySelector(".writing-candidates");
    if (badge.textContent !== count) badge.textContent = count;
    const scope = items.length === 1 ? "手順" + items[0].step.order + "の記録文" : "記録した" + items.length + "手順の文案";
    const description = items.length ? scope + "を見直します。「反映する」まで説明は変わりません。" : "";
    if (control.title !== description) {
      control.title = description;
      if (description) control.setAttribute("aria-description", description);
      else control.removeAttribute("aria-description");
    }
    const menu = control.closest(".step-heading").querySelector(".step-menu summary");
    const inMenu = items.length && control.closest(".step-controls");
    const hint = inMenu ? "操作文を整える（" + count + "）、並べ替え・複製・削除" : "手順の操作（並べ替え・複製・削除など）";
    if (menu.title !== hint) {
      menu.title = hint;
      if (inMenu) menu.setAttribute("aria-description", hint);
      else menu.removeAttribute("aria-description");
    }
  }

  function refresh() {
    const items = suggestions(draft.steps);
    showCandidates(items);
    const subject = promptNames(items);
    optionButton.hidden = !subject;
    if (subject) optionButton.textContent = subject + "を補う（任意）";
  }

  function update() {
    edits.clear();
    for (const row of rows) {
      const value = row.value || "";
      const text = row.item.text(value, polish.checked);
      const changed = text !== row.item.before;
      if (changed) edits.set(row.item.id, text);
      if (row.preview.textContent !== text) row.preview.textContent = text;
      if (row.example.dataset.changed !== String(changed)) {
        row.example.dataset.changed = String(changed);
        row.status.textContent = changed ? "変更案" : "現在";
        if (row.before) row.before.hidden = !changed;
      }
    }
    // The count is a live region. Typing into the same proposal should be quiet.
    const count = get("writingCount"), message = edits.size ? edits.size + "手順を変更" : "変更なし";
    if (count.textContent !== message) count.textContent = message;
    applyButton.disabled = !edits.size || composing.size > 0 || blocked();
  }

  async function inspectImage(item, button) {
    const screen = screenshotFor(item.step);
    const owner = button.closest("dialog");
    const order = item.order ?? item.step.order;
    cancelImage?.();
    const active = () => cancelImage === stop && owner?.open && button.isConnected && !button.disabled;
    const timer = setTimeout(() => {
      if (!active()) return;
      button.setAttribute("aria-busy", "true");
      button.textContent = "読込中…";
    }, 300);
    function stop() {
      if (cancelImage !== stop) return;
      cancelImage = undefined;
      clearTimeout(timer);
      button.removeEventListener("blur", stop);
      button.removeAttribute("aria-busy");
      button.textContent = "画像を見る";
    }
    cancelImage = stop;
    button.addEventListener("blur", stop);
    const canvas = document.createElement("canvas");
    button.parentElement.querySelector('[role="alert"]')?.remove();
    try {
      if (!screen || !["protected", "ready"].includes(imageStatus(item.step))) throw new Error();
      await paintReaderImage(canvas, screen, active);
      if (!active()) return;
      if (canvas.width < 2 || canvas.height < 2) throw new Error();
      openZoom(canvas, { order, instruction: item.label }, screen, button);
    } catch {
      if (active()) {
        const alert = document.createElement("p");
        alert.setAttribute("role", "alert");
        const source = owner === dialog ? "手順" : "元の手順";
        alert.textContent = "画像を開けません。" + source + item.step.order + "の画像を編集画面で確認してください。";
        button.after(alert);
        alert.scrollIntoView({ block: "nearest" });
      }
    } finally {
      stop();
      canvas.width = canvas.height = 1;
    }
  }

  // Only scroll the review list, never the document or the editing surface.
  // Keep the input visible even if the proposal is taller than the dialog.
  function revealProposal(input, example) {
    if (!dialog.open || document.activeElement !== input) return;
    const bounds = list.getBoundingClientRect();
    const clipped = example.getBoundingClientRect().bottom - bounds.bottom + 6;
    const space = input.getBoundingClientRect().top - bounds.top - 6;
    if (clipped > 0 && space > 0) list.scrollTop += Math.min(clipped, space);
  }

  function rowFor(item) {
    const node = document.createElement("li");
    const number = document.createElement("span");
    number.className = "writing-step";
    number.textContent = "手順 " + item.step.order;
    const label = document.createElement("label");
    label.append(number, item.label || "定型文");
    node.append(label);
    const example = document.createElement("div");
    example.className = "writing-example";
    example.id = "writingExample-" + item.step.order;
    const status = document.createElement("span");
    const preview = document.createElement("p");
    example.append(status, preview);
    const row = { item, example, status, preview };
    if (item.kind) {
      const input = document.createElement("input");
      input.type = "text";
      input.id = "wording-" + item.step.order;
      input.dataset.kind = item.kind;
      input.maxLength = item.kind === "result" ? 160 : 64;
      input.autocomplete = "off";
      input.placeholder = item.placeholder;
      label.htmlFor = input.id;
      input.setAttribute("aria-describedby", "writingHint " + example.id);
      input.addEventListener("compositionstart", () => { composing.add(input); update(); });
      function read(event) {
        if (event.isComposing) { composing.add(input); update(); return; }
        composing.delete(input);
        row.value = input.value.trim();
        update();
        requestAnimationFrame(() => revealProposal(input, example));
      }
      input.addEventListener("input", read);
      input.addEventListener("compositionend", read);
      if (screenshotFor(item.step) && ["ready", "protected"].includes(imageStatus(item.step))) {
        const view = document.createElement("button");
        view.type = "button";
        view.className = "text-button";
        view.textContent = "画像を見る";
        view.setAttribute("aria-label", "手順" + item.step.order + "の画像を見る");
        view.addEventListener("click", () => inspectImage(item, view));
        node.append(view);
      }
      node.append(input);
    } else {
      const before = document.createElement("small");
      before.textContent = "現在　" + item.before;
      row.before = before;
      node.append(before);
    }
    preview.className = "writing-preview";
    node.append(example);
    (item.kind ? fields : changes).append(node);
    return row;
  }

  function reset() {
    cancelImage?.();
    composing.clear();
    edits.clear();
    rows = [];
    fields.replaceChildren();
    changes.replaceChildren();
    get("writingOther").open = false;
    error.hidden = true;
  }
  function open(source, fromOutput = false) {
    if (dialog.open || blocked()) return;
    const items = suggestions(draft.steps);
    if (!items.length) return;
    reset();
    trigger = source;
    rows = items.map(rowFor);
    const changed = items.filter((entry) => entry.polite !== entry.before).length;
    const omitted = proposedSteps(draft.steps, screenshotFor, imageStatus).size;
    fields.hidden = !fields.childElementCount;
    polish.parentElement.hidden = !changed;
    get("writingStyle").textContent = "定型文を「です・ます」調にする（" + changed + "件）";
    // Filling one blank must not silently rewrite the rest of the recording
    // and turn untouched intermediate screens into authored instructions.
    polish.checked = changed > 0 && fields.hidden && !omitted && !fromOutput;
    const other = get("writingOther");
    other.hidden = !changes.childElementCount;
    other.open = fields.hidden;
    other.querySelector("summary").textContent = (fields.hidden ? "定型文 " : "ほかの定型文 ") + changes.childElementCount + "件";
    const hint = omitted
      ? "手順を減らす場合は、先に「" + (draft.steps.length - omitted) + "手順にまとめる」を選んでください。"
      : "自分で書いた説明や画像の確認状態は変わりません。";
    get("writingHint").textContent = hint + (fields.hidden ? "" : "個人情報は入力しないでください。");
    update();
    dialog.returnValue = "";
    dialog.showModal();
    list.scrollTop = 0;
    const option = fields.querySelector('[data-kind="option"]');
    (fromOutput && option ? option : fields.querySelector("input") || polish).focus();
  }
  polish.addEventListener("change", update);
  const hasUnsavedText = () => dialog.open && (composing.size > 0 || rows.some(row => row.value));
  function cancelReview() {
    const leave = () => dialog.close("cancel");
    if (hasUnsavedText()) confirmDiscard(dialog, leave);
    else leave();
  }
  cancel.addEventListener("click", cancelReview);
  guardReviewDismissal(dialog, hasUnsavedText, cancelReview);
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    const prior = trigger;
    trigger = null;
    reset();
    onClose(prior, dialog.returnValue === "apply");
  });
  applyButton.addEventListener("click", () => {
    if (!dialog.open || composing.size || !edits.size || blocked()) return;
    if (rows.some(({ item }) => !draft.steps.some((step) => step.id === item.id && step.instruction === item.before)) ||
        [...edits.values()].some((text) => !text || Array.from(text).length > 500)) {
      error.textContent = "操作文を反映できませんでした。元の手順を確認して、もう一度お試しください。";
      error.hidden = false;
      error.scrollIntoView({ block: "nearest" });
      return;
    }
    const values = new Map(edits);
    dialog.close("apply");
    apply(values);
  });
  return { refresh, open, inspectImage, hasUnsavedText, describe: steps => promptNames(suggestions(steps)) };
}
