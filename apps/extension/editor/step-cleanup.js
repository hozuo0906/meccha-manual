import { createSupplementField, guardReviewDismissal, revealSupplementSelection } from "./review-input.js";

// Ready means that the editor can use the image. Older or imported images
// can be ready without a record of the author's explicit visual review.
export function wasManuallyReviewed(screen) {
  const review = screen?.privacyReview;
  return review?.reviewRequired === false && Array.isArray(review.reasonCodes) &&
    review.reasonCodes.includes("manual_image_review");
}

// A suggestion is never applied on capture. Only untouched intermediate
// screens following clicks with their own marked images are eligible.
export function intermediateScreens(steps, screenshotFor, imageStatus) {
  return steps.filter((step, index) => {
    const before = steps[index - 1];
    const after = steps[index + 1];
    if (!before || !after || before.kind !== "click" || step.kind !== "navigation" ||
        step.instruction !== "次のページへ移動する" || !Number.isSafeInteger(step.at) ||
        !Number.isSafeInteger(before.at) || step.at < before.at || step.at - before.at > 4000 ||
        !Number.isSafeInteger(after.at) || step.at > after.at) return false;
    if (!["protected", "ready"].includes(imageStatus(before)) || imageStatus(step) !== "protected" ||
        step.imageState?.version !== 1 || !step.screenshotId || step.screenshotId === before.screenshotId) return false;
    const screen = screenshotFor(step);
    if (!screen || screen.masks?.length || screen.annotations?.length || screen.privacyReview?.protectedRegionCount ||
        screen.privacyReview?.replacementCount) return false;
    return screenshotFor(before)?.annotations?.some((annotation) => annotation.type === "rectangle");
  });
}

export function createStepCleanup({ draft, screenshotFor, imageStatus, isBusy, closePanels, show, remove }) {
  const trigger = document.querySelector("#organizeSteps");
  const dialog = document.querySelector("#cleanupDialog");
  const list = dialog.querySelector("#cleanupChoices");
  const result = dialog.querySelector("#cleanupResult");
  const apply = dialog.querySelector("#applyCleanup");
  let keep = new Set();
  const candidates = () => intermediateScreens(draft.steps, screenshotFor, imageStatus);
  const selected = () => new Set([...list.querySelectorAll("input:checked")].map((box) => box.value));
  const update = () => {
    const count = selected().size;
    result.textContent = draft.steps.length + "手順 → " + (draft.steps.length - count) + "手順";
    apply.disabled = !count || isBusy();
    apply.textContent = count ? count + "件を外す" : "選んだ手順を外す";
  };

  trigger.addEventListener("click", () => {
    if (isBusy() || dialog.open) return;
    const screens = candidates();
    if (!screens.length) return;
    closePanels();
    dialog.returnValue = "";
    list.replaceChildren();
    for (const step of screens) {
      const before = draft.steps[step.order - 2];
      const after = draft.steps[step.order];
      const item = document.createElement("li");
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.value = step.id;
      box.checked = !keep.has(step.id);
      const text = document.createElement("span");
      const number = document.createElement("strong");
      number.textContent = "手順 " + step.order;
      const caption = (item) => item.instruction?.trim().split(/\r?\n/)[0] || "説明なし";
      text.append(number, caption(before) + " → " + caption(after));
      label.append(box, text);
      const view = document.createElement("button");
      view.type = "button";
      view.className = "text-button";
      view.textContent = "見る";
      view.setAttribute("aria-label", "手順" + step.order + "を編集画面で見る");
      view.addEventListener("click", () => {
        keep = new Set([...list.querySelectorAll("input:not(:checked)")].map((item) => item.value));
        dialog.close("inspect");
        show(step.id);
      });
      item.append(label, view);
      list.append(item);
    }
    update();
    dialog.showModal();
  });
  dialog.addEventListener("close", () => { if (dialog.returnValue !== "inspect") keep.clear(); });
  list.addEventListener("change", update);
  apply.addEventListener("click", async () => {
    if (!dialog.open || isBusy()) return;
    const checked = selected();
    const ids = new Set(candidates().filter((step) => checked.has(step.id)).map((step) => step.id));
    if (!ids.size || ids.size !== checked.size) {
      dialog.close();
      return;
    }
    dialog.close();
    await remove(ids);
  });
  return {
    refresh() {
      const count = candidates().length;
      trigger.hidden = !count;
      trigger.disabled = isBusy();
      trigger.querySelector("span").textContent = count + "件";
    }
  };
}

// Use only known recording templates. A custom instruction, a reviewed
// screen and the final result always stay in the proposed selection.
function scrollDirection(step) {
  return step?.kind === "scroll" && /^画面を(上|下|左|右)へスクロールする$/u.exec(step.instruction)?.[1];
}
function clickedName(step) {
  return step?.kind === "click" && /^【([^【】\n\r]{1,64})】をクリック$/u.exec(step.instruction)?.[1];
}
export function proposedSteps(steps, screenshotFor, imageStatus) {
  const omitted = new Set(intermediateScreens(steps, screenshotFor, imageStatus).map((step) => step.id));
  steps.forEach((step, index) => {
    const next = steps[index + 1];
    if (!next || !scrollDirection(step) || !["input", "click"].includes(next.kind) ||
        !Number.isSafeInteger(step.at) || !Number.isSafeInteger(next.at) || step.at > next.at ||
        imageStatus(step) !== "protected" || step.imageState?.version !== 1 ||
        !["protected", "ready"].includes(imageStatus(next)) || !screenshotFor(next) ||
        step.screenshotId === next.screenshotId) return;
    // Do not discard a direction if the next step cannot safely take the hint.
    if (!proposeInstruction(next) || next.instruction.includes("\n")) return;
    const screen = screenshotFor(step);
    if (!screen || screen.masks?.length || screen.annotations?.length || screen.privacyReview?.protectedRegionCount ||
        screen.privacyReview?.replacementCount) return;
    omitted.add(step.id);
  });
  return omitted;
}

function describeOmissions(steps, omitted) {
  const scrolls = steps.filter(step => step.kind === "scroll" && omitted.has(step.id)).length;
  const screens = omitted.size - scrolls;
  return [screens && "途中の画面" + screens + "件", scrolls && "スクロール" + scrolls + "件"].filter(Boolean).join("と");
}

const semanticClicks = new Map([
  ["リンクを操作する", "対象のリンクを開きます。"],
  ["ボタンを操作する", "対象のボタンを押します。"],
  ["メニューを操作する", "対象のメニューを開きます。"],
  ["入力欄を操作する", "入力欄を選びます。"],
  ["選択欄を操作する", "選択欄を開きます。"],
  ["ファイル選択を操作する", "ファイルの選択画面を開きます。"],
  ["保護された入力欄を操作する", "保護された入力欄を選びます。"],
  ["操作対象を操作する", "対象の箇所をクリックします。"]
]);
const generatedScrollHint = /^見つからない場合は[上下左右]にスクロール(?:してください。|する)$/u;

// Share the four unnamed actions with writing review. A new proposal only
// offers a field for the untouched recorder phrase. A later wording review
// can also recognize the exact generated sentence and its scroll note.
const targets = new Map([
  ["対象のリンクを開きます。", ["リンク", "を開きます。", "を開く"]],
  ["対象のボタンを押します。", ["ボタン", "を押します。", "を押す"]],
  ["対象のメニューを開きます。", ["メニュー", "を開きます。", "を開く"]],
  ["対象の箇所をクリックします。", ["操作箇所", "をクリックします。", "をクリック"]]
]);
export function clickTarget(step, { includeCopy = false } = {}) {
  if (step.kind !== "click" || !Number.isSafeInteger(step.at) || typeof step.instruction !== "string") return;
  const [line, note, extra] = step.instruction.split("\n");
  const generated = semanticClicks.get(line);
  if (!includeCopy && (!generated || note !== undefined)) return;
  if (extra !== undefined || (note !== undefined && !generatedScrollHint.test(note))) return;
  const target = targets.get(generated || line);
  if (!target) return;
  const [name, politeSuffix, simpleSuffix] = target;
  return {
    label: name + "の名前",
    text: (value, polite) => quoteLabel(value) + (polite || !generated ? politeSuffix : simpleSuffix) + (note ? "\n" + note : "")
  };
}

// Match only recorder templates, with at most one note generated by a prior copy.
// An option name must come from the author, never the image or recorded value.
function selectionTemplate(step) {
  if (step?.kind !== "input" || typeof step.instruction !== "string") return;
  const [line, note, extra] = step.instruction.split("\n");
  if (extra !== undefined || (note !== undefined && !generatedScrollHint.test(note))) return;
  const field = line === "選択欄から項目を選ぶ" || line === "選択欄で該当する項目を選びます。"
    ? "選択欄"
    : /^(「(?:状態|ステータス|カテゴリ|カテゴリー|種類|並び順|表示件数)」)で項目を選びます。$/u.exec(line)?.[1];
  if (field) return { field, line, note };
}

export function selectionField(step) {
  return selectionTemplate(step)?.field;
}

export function quoteLabel(value) {
  return /^(?:「.+」|『.+』)$/u.test(value) ? value : "「" + value + "」";
}
export function proposeInstruction(step, { optionName = "", targetName = "", polite = true, previous, scroll } = {}) {
  if (typeof step?.instruction !== "string") return;
  const selection = selectionTemplate(step);
  const caption = clickedName(step);
  let text;
  if (selection) {
    const { field, line, note } = selection;
    const option = typeof optionName === "string" ? optionName.trim() : "";
    if (option) text = field + "で" + quoteLabel(option) + "を選" + (polite ? "びます。" : "ぶ");
    else if (polite && field === "選択欄") text = "選択欄で該当する項目を選びます。";
    else text = line;
    if (note) return text + "\n" + note;
  } else {
    if (caption) text = "「" + caption + "」をクリックします。";
    else if (step.kind === "click") text = semanticClicks.get(step.instruction);
    else if (step.kind === "input" && step.instruction === "入力欄に入力する") text = "入力欄に必要な情報を入力します。";
    else if (step.kind === "navigation" && step.instruction === "次のページへ移動する") {
      const previousClick = clickedName(previous);
      text = previousClick
        ? "「" + previousClick + "」をクリックした後の画面を確認します。"
        : "切り替わった画面を確認します。";
    } else if (scrollDirection(step)) text = "画面を" + scrollDirection(step) + "にスクロールします。";
    if (!text) return;
    const name = typeof targetName === "string" ? targetName.trim() : "";
    const target = name && clickTarget(step);
    if (target) text = target.text(name, polite);
    else if (!polite) text = step.instruction;
  }
  if (["click", "input"].includes(step.kind) && ["上", "下", "左", "右"].includes(scroll)) {
    text += "\n見つからない場合は" + scroll + "にスクロール" + (polite ? "してください。" : "する");
  }
  return text;
}

export function isResultStep(step, steps) {
  return step === steps.at(-1) && step.kind === "navigation" && Number.isSafeInteger(step.at)
    && step.instruction === "次のページへ移動する";
}

function proposedInstructions(steps, selected, omitted, polite, supplementFor) {
  const proposals = new Map();
  steps.forEach((step, index) => {
    if (!selected.has(step.id)) return;
    const previous = steps[index - 1];
    const includePrevious = previous && selected.has(previous.id);
    const supplement = supplementFor(step.id);
    const text = proposeInstruction(step, {
      polite,
      optionName: step.kind === "input" ? supplement : undefined,
      targetName: step.kind === "click" ? supplement : undefined,
      previous: includePrevious ? previous : undefined,
      scroll: previous && !includePrevious && omitted.has(previous.id) ? scrollDirection(previous) : undefined
    });
    if (text) proposals.set(step.id, supplement && isResultStep(step, steps) ? text + "\n" + supplement : text);
  });
  return proposals;
}

// The input is the same limited snapshot as undo. Keep masks, annotations
// and review state intact, but never inherit a cloud reference or handoff.
function copySelection(saved, displayMode, selected, title, textOnly, instructions) {
  const now = new Date().toISOString();
  const imageIds = new Map();
  const steps = saved.steps.filter((step) => selected.has(step.id)).map((step, index) => {
    const copy = { ...step, id: crypto.randomUUID(), order: index + 1 };
    if (instructions.has(step.id)) copy.instruction = instructions.get(step.id);
    if (textOnly.has(step.id) || step.imageState?.status === "none") {
      delete copy.screenshotId;
      delete copy.privacyReview;
      copy.imageState = { status: "none", reason: null, attempts: 0, version: 1 };
    } else if (step.screenshotId) {
      if (!imageIds.has(step.screenshotId)) imageIds.set(step.screenshotId, crypto.randomUUID());
      copy.screenshotId = imageIds.get(step.screenshotId);
    }
    return copy;
  });
  const screenshots = saved.screenshots.filter((image) => imageIds.has(image.id))
    .map((image) => ({ ...image, id: imageIds.get(image.id) }));
  if (!steps.length || steps.length !== selected.size || screenshots.length !== imageIds.size) {
    throw new Error("DRAFT_SELECTION_CHANGED");
  }
  return {
    id: crypto.randomUUID(), title, description: saved.description, displayMode,
    createdAt: now, updatedAt: now, steps, screenshots,
    ...(saved.branding ? { branding: saved.branding } : {}),
    editorState: { selectedStepId: steps[0].id, zoom: 1 }
  };
}

export function createDraftCopy({ draft, snapshot, imageStatus, screenshotFor, inspectImage, describeWriting, confirmDiscard, isBusy, save, showSource }) {
  const byId = (id) => document.getElementById(id);
  const trigger = byId("copyDraft");
  const split = byId("officeSplit");
  let fromExport = false;
  const rest = byId("copyRest");
  const copied = new Set();
  const quick = byId("quickCopy");
  const compact = byId("quickCopyCompact");
  const wording = byId("applyWording");
  const jump = byId("copyJump");
  const showOmitted = byId("showOmitted");
  const dialog = byId("copyDialog");
  const fields = byId("copyFields");
  const list = byId("copyChoices");
  const continuation = byId("copyMore");
  const form = byId("copyForm");
  const done = byId("copyDone");
  const name = byId("copyName");
  const submit = byId("saveCopy");
  const error = byId("copyError");
  const link = byId("openCopy");
  const missingNote = byId("copyMissing");
  const resolveImages = byId("resolveCopyImages");
  const textOnly = byId("copyWithoutMissing");
  const missingSteps = (selected) => draft.steps.filter((step) =>
    selected.has(step.id) && imageStatus(step) !== "none" && !screenshotFor(step));
  let missingKey = "";
  let sourceId;
  let saving = false;
  let suggested = false;
  let expanded = false;
  let omitted = new Set();
  const rows = new Map();
  const composing = new Set();
  // Re-rendering a different control must not turn the active IME
  // candidate into an instruction or an option in a new draft.
  const instructionsFor = (ids) => suggested
    ? proposedInstructions(draft.steps, ids, omitted, wording.checked, (id) => rows.get(id)?.committed)
    : new Map();
  const prompts = selected => [...rows].filter(([id, row]) => row.option && selected.has(id)).map(([, row]) => row);
  function countEntries(entries) {
    // Count only committed text in retained rows. Typing another character
    // in a filled field must not announce a change to the live region.
    const counter = byId("copyFilled");
    counter.hidden = !entries.length;
    if (!entries.length) return;
    const filled = entries.filter(row => row.committed).length;
    const message = "任意欄 " + filled + " / " + entries.length + " 記入";
    if (counter.textContent !== message) counter.textContent = message;
  }
  const choices = () => new Set([...list.querySelectorAll("input[type=checkbox]:checked")].map((control) => control.value));
  const scrollAreas = [fields, list];
  function updateContinuation() {
    // The bottom padding is not an additional step.
    continuation.hidden = !scrollAreas.some((area) => area.scrollHeight - area.clientHeight - area.scrollTop > 16);
  }
  function revealField() {
    const active = document.activeElement;
    if (dialog.open && fields.contains(active) && active.matches('input[type="text"], textarea, #copyName')) {
      active.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }
  // Only a viewport change can transfer scrolling to the whole form.
  // Hiding the continuation hint may also resize the list. Do not pull
  // someone who has just scrolled to the end back to the focused input.
  window.addEventListener("resize", () => {
    if (!dialog.open) return;
    updateContinuation();
    revealField();
    const active = fields.querySelector("textarea:focus");
    if (active && !composing.has(active)) revealSupplementSelection(active);
  });
  fields.addEventListener("focusin", revealField);
  const resize = new ResizeObserver(updateContinuation);
  for (const area of scrollAreas) {
    area.addEventListener("scroll", updateContinuation);
    resize.observe(area);
  }
  function renderCaption(caption, number, text) {
    const [line, ...more] = (text || "説明なし").split(/\r?\n/);
    caption.textContent = number + ". " + line;
    if (more.length) {
      const note = document.createElement("em");
      note.textContent = more.join("\n");
      caption.append(note);
    }
  }
  function update() {
    const selected = choices();
    const count = selected.size;
    if (suggested) {
      const proposals = instructionsFor(selected);
      let hidden = 0;
      let order = 0;
      for (const step of draft.steps) {
        const row = rows.get(step.id);
        if (!row) continue;
        const { caption, option } = row;
        const removed = !selected.has(step.id);
        const item = caption.closest("li");
        item.hidden = !expanded && omitted.has(step.id) && removed;
        if (item.hidden) hidden++;
        const number = removed ? "元の手順" + step.order : ++order;
        if (option) {
          const prompt = option.closest(".copy-prompt");
          prompt.hidden = removed;
          if (!removed) {
            option.setAttribute("aria-label", "手順" + number + " " + row.subject + "（任意）");
            if (option.tagName === "TEXTAREA") {
              prompt.querySelector("span").firstChild.textContent = option.getAttribute("aria-label");
            }
            prompt.querySelector("button")?.setAttribute("aria-label", "手順" + number + "の画像を見る");
          }
        }
        renderCaption(caption, number, proposals.get(step.id) || step.instruction);
      }
      showOmitted.textContent = expanded ? "一覧をたたむ" : "省いた" + hidden + "件を表示";
      showOmitted.setAttribute("aria-expanded", String(expanded));
      showOmitted.hidden = !expanded && !hidden;
    }
    const entries = prompts(selected);
    jump.hidden = !entries.length;
    if (entries.length) jump.textContent = "入力欄へ（全" + entries.length + "件）";
    countEntries(entries);
    const missing = missingSteps(selected);
    const nextKey = JSON.stringify(missing.map((step) => step.id));
    if (missingKey !== nextKey) textOnly.checked = false;
    missingKey = nextKey;
    missingNote.hidden = !missing.length;
    const needsDecision = missing.length > 0 && !textOnly.checked;
    resolveImages.hidden = !needsDecision;
    submit.hidden = needsDecision;
    if (missing.length) {
      resolveImages.textContent = "画像なし" + missing.length + "件を確認";
      const numbers = missing.slice(0, 4).map((step) => step.order).join("、");
      byId("copyMissingHint").textContent = "元の手順" + numbers + (missing.length > 4 ? "ほか" + (missing.length - 4) + "件" : "") + "の画像がありません。";
    }
    byId("copyCount").textContent = suggested
      ? draft.steps.length + "件中" + count + "件を残す"
      : count + " / " + draft.steps.length + "手順";
    if (fromExport) {
      const middle = Math.ceil(draft.steps.length / 2);
      const first = count === middle && draft.steps.slice(0, middle).every(step => selected.has(step.id));
      const last = count === draft.steps.length - middle && draft.steps.slice(middle).every(step => selected.has(step.id));
      byId("copyFirst").setAttribute("aria-pressed", String(first));
      byId("copyLast").setAttribute("aria-pressed", String(last));
      if (count === draft.steps.length) byId("copyCount").textContent = "手順を減らしてください";
      if (name.value === name.defaultValue && !composing.has(name)) {
        const original = Array.from(byId("title").value.trim() || "無題の手順書").slice(0, 60).join("");
        const remaining = copied.size && count === draft.steps.length - copied.size && [...selected].every(id => !copied.has(id));
        const next = first ? "前半・" + original : last ? "後半・" + original : remaining ? "残り・" + original : original + "のコピー";
        if (name.value !== next) { name.value = name.defaultValue = next; name.scrollLeft = 0; }
      }
    }
    if (dialog.open) updateContinuation();
    submit.disabled = saving || !count || (fromExport && count === draft.steps.length) || needsDecision || !name.value.trim() || Array.from(name.value.trim()).length > 64;
  }
  function select(which) {
    const middle = Math.ceil(draft.steps.length / 2);
    list.querySelectorAll("input[type=checkbox]").forEach((box, index) => {
      box.checked = which === "all" || (which === "remaining" && !copied.has(box.value)) || (which === "main" && box.dataset.main === "true") ||
        (which === "first" && index < middle) || (which === "last" && index >= middle);
    });
    update();
    if (fromExport) {
      const row = list.querySelector("input:checked")?.closest("li") || list.firstElementChild;
      if (!row) return;
      const top = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
      list.scrollTop += top - list.clientTop;
    }
  }
  function open(summary, useSplit = false) {
    if (saving || dialog.open || !draft.steps.length) return;
    fromExport = useSplit;
    copied.clear();
    sourceId = undefined;
    suggested = summary;
    expanded = false;
    omitted = summary ? proposedSteps(draft.steps, screenshotFor, imageStatus) : new Set();
    rows.clear();
    composing.clear();
    dialog.dataset.summary = String(summary);
    dialog.dataset.split = String(fromExport);
    byId("copyAll").hidden = byId("copyMain").hidden = fromExport;
    byId("copyFirst").hidden = byId("copyLast").hidden = !fromExport;
    byId("copyTitle").textContent = summary ? "手順をまとめる" : "手順を選んで複製";
    if (fromExport) {
      byId("copyHint").textContent = "一部の手順を選んでください。元の原稿は残り、共有設定は引き継ぎません。";
    } else if (summary) {
      byId("copyHint").textContent = describeOmissions(draft.steps, omitted) + "を省く案です。確認済みの画像と最後の画面は残し、元の記録とは別に非公開の下書きを作ります。";
    } else {
      byId("copyHint").textContent = "元の手順書を残し、選んだ手順とその画像をこの端末に保存します。共有設定は引き継ぎません。";
    }
    byId("copyProposal").hidden = !summary;
    wording.checked = summary;
    submit.textContent = summary ? "下書きを作る" : "複製する";
    trigger.closest("details").open = false;
    form.hidden = false;
    done.hidden = error.hidden = true;
    textOnly.checked = false;
    link.removeAttribute("href");
    name.value = Array.from(byId("title").value.trim() || "無題の手順書").slice(0, 60).join("") + "のコピー";
    if (summary) {
      const last = clickedName(draft.steps.findLast((step) => clickedName(step)));
      if (last && byId("title").value === "新しい手順書" && last.length <= 46) name.value = "「" + last + "」までの操作手順";
    }
    name.defaultValue = name.value;
    list.replaceChildren();
    draft.steps.forEach((step, index) => {
      const item = document.createElement("li");
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.value = step.id;
      box.checked = !fromExport && !omitted.has(step.id);
      box.dataset.main = String(!["scroll", "navigation"].includes(step.kind) || index === draft.steps.length - 1);
      const caption = document.createElement("span");
      caption.textContent = step.order + ". " + (step.instruction?.trim().split(/\r?\n/)[0] || "説明なし");
      label.append(box, caption);
      const state = imageStatus(step);
      if (summary || state !== "ready" || !screenshotFor(step)) {
        const status = document.createElement("small");
        const screen = screenshotFor(step);
        status.textContent = state === "none" ? "説明のみ" : !screen ? "画像なし" : state !== "ready" ? "要確認"
          : wasManuallyReviewed(screen) ? "確認済み" : "準備済み";
        label.append(status);
      }
      item.append(label);
      let option;
      const completion = isResultStep(step, draft.steps);
      const target = summary && clickTarget(step);
      const fieldName = selectionField(step);
      const subject = completion ? "最後に確認すること" : target?.label || (fieldName && fieldName + "で選ぶ項目名");
      if (summary && subject) {
        const field = byId("copyOptionTemplate").content.firstElementChild.cloneNode(true);
        const hint = field.querySelector("small");
        hint.id = "copyOptionHint-" + index;
        option = createSupplementField({ multiline: completion });
        field.querySelector("label").append(option);
        if (completion || target) field.querySelector("span").firstChild.textContent = subject + "（任意）";
        if (completion) {
          option.placeholder = "完了を判断できる表示";
        } else if (target) {
          option.placeholder = "画面にある名前";
        } else {
          option.placeholder = "選んだ項目の名前";
        }
        if (screenshotFor(step) && ["ready", "protected"].includes(state)) {
          const view = document.createElement("button");
          view.type = "button";
          view.className = "text-button";
          view.textContent = "画像を見る";
          view.setAttribute("aria-haspopup", "dialog");
          view.addEventListener("click", () => {
            if (!box.checked || saving || !dialog.open) return;
            const order = [...choices()].indexOf(step.id) + 1;
            void inspectImage({ step, order, label: subject }, view);
          });
          // Escape returns to the image button. The next Tab must reach
          // this step's field even for the last instruction in the list.
          field.prepend(view);
        }
        option.setAttribute("aria-describedby", hint.id);
        const previewOption = () => {
          const row = rows.get(step.id);
          if (row?.option !== option || composing.has(option)) return;
          row.committed = option.value.trim();
          if (!box.checked) return;
          // Leave the other controls and the live selection count untouched while typing.
          const selected = choices();
          countEntries(prompts(selected));
          const order = [...selected].indexOf(step.id) + 1;
          renderCaption(caption, order, instructionsFor(selected).get(step.id) || step.instruction);
          updateContinuation();
          // A longer preview can wrap onto another line just above the active field.
          if (document.activeElement === option) option.scrollIntoView({ block: "nearest" });
        };
        option.addEventListener("compositionstart", () => composing.add(option));
        option.addEventListener("input", event => {
          if (event.isComposing) return;
          previewOption();
        });
        option.addEventListener("compositionend", () => {
          composing.delete(option);
          previewOption();
        });
        item.append(field);
      }
      rows.set(step.id, { caption, option, subject, committed: "" });
      list.append(item);
    });
    update();
    dialog.setAttribute("aria-labelledby", "copyTitle");
    dialog.setAttribute("aria-describedby", "copyHint");
    dialog.showModal();
    for (const area of scrollAreas) area.scrollTop = 0;
    updateContinuation();
    if (fromExport) {
      byId("copyTitle").tabIndex = -1;
      byId("copyTitle").focus({ preventScroll: true });
    } else name.select();
  }
  trigger.addEventListener("click", () => open(false));
  split.addEventListener("click", () => {
    if (!isBusy() && !trigger.disabled && !split.hidden) open(false, true);
  });
  quick.addEventListener("click", () => open(true));
  compact.addEventListener("click", () => open(true));
  wording.addEventListener("change", update);
  jump.addEventListener("click", () => {
    const inputs = prompts(choices());
    const target = (inputs.find(row => !row.committed) || inputs[0])?.option;
    if (!target || saving) return;
    target.focus({ preventScroll: true });
    // Include the image control and the prompt even if the list itself also scrolls.
    target.closest(".copy-prompt").scrollIntoView({ block: "center" });
    target.scrollIntoView({ block: "nearest" });
  });
  showOmitted.addEventListener("click", () => {
    expanded = !expanded;
    update();
  });
  byId("copyAll").addEventListener("click", () => select("all"));
  byId("copyNone").addEventListener("click", () => select("none"));
  byId("copyMain").addEventListener("click", () => select("main"));
  byId("copyFirst").addEventListener("click", () => select("first"));
  byId("copyLast").addEventListener("click", () => select("last"));
  rest.addEventListener("click", () => {
    if (!fromExport || !dialog.open || done.hidden || rest.hidden || saving) return;
    // Start a new selection in the same dialog. Saving the next part requires a separate submit.
    done.hidden = rest.hidden = true;
    link.removeAttribute("href");
    form.hidden = false;
    name.value = name.defaultValue = "";
    textOnly.checked = false;
    fields.scrollTop = 0;
    dialog.scrollTop = 0;
    dialog.setAttribute("aria-labelledby", "copyTitle");
    dialog.setAttribute("aria-describedby", "copyHint");
    select("remaining");
    byId("copyTitle").focus({ preventScroll: true });
  });
  list.addEventListener("change", (event) => { if (event.target.type === "checkbox") update(); });
  list.addEventListener("keydown", (event) => {
    if (event.target.type === "text" && event.key === "Enter" && !event.isComposing) event.preventDefault();
  });
  resolveImages.addEventListener("click", () => {
    if (saving || resolveImages.hidden || missingNote.hidden) return;
    // Do not preselect the text-only option or discard any supplements.
    byId("copyMissingHint").focus({ preventScroll: true });
    missingNote.scrollIntoView({ block: "center", inline: "nearest" });
  });
  textOnly.addEventListener("change", update);
  const hasUnsavedText = () => dialog.open && !form.hidden &&
    (name.value !== name.defaultValue || [...rows.values()].some(({ option }) => option?.value.trim()));
  function leave(stepId) {
    if (saving || !dialog.open) return;
    const finish = () => {
      if (saving) return;
      sourceId = stepId;
      dialog.close();
    };
    if (hasUnsavedText()) confirmDiscard(dialog, finish);
    else finish();
  }
  byId("showMissingSource").addEventListener("click", () => {
    const id = missingSteps(choices())[0]?.id;
    if (id) leave(id);
  });
  name.addEventListener("compositionstart", () => composing.add(name));
  name.addEventListener("compositionend", () => { composing.delete(name); update(); });
  name.addEventListener("input", event => { if (!event.isComposing && !composing.has(name)) update(); });
  byId("cancelCopy").addEventListener("click", () => leave());
  byId("closeCopy").addEventListener("click", () => dialog.close());
  link.addEventListener("click", () => dialog.close());
  guardReviewDismissal(dialog, () => saving || hasUnsavedText(), () => leave());
  dialog.addEventListener("close", () => {
    // A queued close event can arrive after the dialog has already reopened.
    // Leave the new selection and its focus intact, and clean up each list once.
    if (dialog.open || !rows.size) return;
    list.replaceChildren();
    rows.clear();
    composing.clear();
    if (sourceId) {
      showSource(sourceId);
      sourceId = undefined;
      return;
    }
    // A resize may have moved the shortcut into or out of the steps drawer.
    const restore = fromExport ? split : suggested && [quick, compact].find((button) => !button.disabled && button.getClientRects().length);
    (restore && !restore.disabled && restore.getClientRects().length ? restore : document.querySelector(".description-details summary"))?.focus();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (composing.size || !dialog.open || saving || form.hidden || submit.disabled) return;
    if (isBusy()) {
      error.textContent = "元の下書きの保存を確認してから、もう一度お試しください。";
      error.hidden = false;
      return;
    }
    const ids = choices();
    if (fromExport && (!ids.size || ids.size >= draft.steps.length)) { update(); return; }
    const missing = missingSteps(ids);
    if (missing.length && (!textOnly.checked || missingKey !== JSON.stringify(missing.map((step) => step.id)))) {
      update();
      return;
    }
    const controls = [...form.elements];
    saving = true;
    error.hidden = true;
    for (const control of controls) control.disabled = true;
    submit.textContent = suggested ? "下書きを作成中…" : "複製中…";
    try {
      const copy = copySelection(snapshot(), draft.displayMode, ids, name.value.trim(), new Set(missing.map((step) => step.id)), instructionsFor(ids));
      await save(copy);
      rest.hidden = true;
      if (fromExport) {
        for (const id of ids) copied.add(id);
        const left = draft.steps.length - copied.size;
        rest.hidden = left <= 0;
        rest.textContent = "残り" + left + "手順を選ぶ";
      }
      byId("copyDoneTitle").textContent = suggested ? "この端末に下書きを作りました" : "この端末に複製しました";
      const size = document.createElement("strong");
      size.textContent = copy.steps.length + "手順";
      byId("copySummary").replaceChildren(copy.title, size);
      const next = byId("copyNext");
      next.replaceChildren();
      const subject = describeWriting(copy.steps);
      const pending = new Set(copy.steps.filter(step => step.privacyReview?.reviewRequired || step.imageState?.status === "protected").map(step => step.screenshotId).filter(Boolean));
      for (const shot of copy.screenshots) if (shot.privacyReview?.reviewRequired) pending.add(shot.id);
      const suggestions = [
        pending.size && "画像" + pending.size + "枚を「原寸」で確認し、必要な箇所を隠す",
        subject && "「操作文を整える」で" + subject + "を補う（任意）。狭い画面では「操作文」か手順右上の「…」から開けます",
        fromExport ? "複製を開き、内容を確認してから書き出す" : "プレビューで手順を読み返す"
      ];
      for (const text of suggestions.filter(Boolean)) {
        const line = document.createElement("li");
        line.textContent = text;
        next.append(line);
      }
      link.textContent = suggested ? "下書きを開く" : "複製を開く";
      form.hidden = true;
      done.hidden = false;
      dialog.setAttribute("aria-labelledby", "copyDoneTitle");
      dialog.setAttribute("aria-describedby", "copySummary copyNext");
      link.href = "editor.html#" + copy.id;
      link.focus();
    } catch (failure) {
      error.textContent = failure?.message === "DRAFT_CONFLICT"
        ? "別のタブで下書きが更新されました。最新版を開いて複製してください。"
        : failure?.message === "DRAFT_SELECTION_CHANGED"
        ? "手順か画像が見つかりません。元の手順書を確認し、もう一度選んでください。"
        : "複製できませんでした。元の手順書は残っています。端末の空き容量を確認して再試行してください。";
      error.hidden = false;
    } finally {
      saving = false;
      for (const control of controls) control.disabled = false;
      submit.textContent = suggested ? "下書きを作る" : "複製する";
      update();
      if (!error.hidden) submit.focus();
    }
  });
  return {
    hasUnsavedText,
    refresh() {
      split.disabled = isBusy() || trigger.disabled;
      const skip = proposedSteps(draft.steps, screenshotFor, imageStatus);
      const count = skip.size;
      // Linked steps share one image review. Exclude missing and ready images.
      const checks = new Set(), remaining = new Set();
      if (count) {
        for (const step of draft.steps) {
          if (!step.screenshotId || imageStatus(step) !== "protected" || !screenshotFor(step)) continue;
          checks.add(step.screenshotId);
          if (!skip.has(step.id)) remaining.add(step.screenshotId);
        }
      }
      const proposal = count && describeOmissions(draft.steps, skip) + "を省く案を確認。元の記録は残ります。";
      for (const button of [quick, compact]) {
        button.hidden = !count;
        button.disabled = isBusy();
        const verb = button === compact ? "手順に絞る" : "手順にまとめる";
        button.querySelector("span").textContent = (remaining.size < checks.size ? "先に" : "") + (draft.steps.length - count) + verb;
        if (proposal) {
          button.title = proposal;
          button.setAttribute("aria-description", proposal + (remaining.size < checks.size
            ? "先にまとめると、確認する画像は" + remaining.size + "枚です。" : ""));
        } else {
          button.removeAttribute("title");
          button.removeAttribute("aria-description");
        }
        button.querySelector("small").textContent = "元の" + draft.steps.length + "手順は残ります";
        if (remaining.size < checks.size) {
          const impact = document.createElement("strong");
          impact.textContent = "要確認 " + checks.size + "枚 → " + remaining.size + "枚";
          button.querySelector("small").prepend(impact);
        }
      }
    }
  };
}
