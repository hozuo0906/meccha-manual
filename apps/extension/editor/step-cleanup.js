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

// The input is the same limited snapshot as undo. Keep masks, annotations
// and review state intact, but never inherit a cloud reference or handoff.
function copySelection(saved, displayMode, selected, title, textOnly) {
  const now = new Date().toISOString();
  const imageIds = new Map();
  const steps = saved.steps.filter((step) => selected.has(step.id)).map((step, index) => {
    const copy = { ...step, id: crypto.randomUUID(), order: index + 1 };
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

export function createDraftCopy({ draft, snapshot, imageStatus, screenshotFor, isBusy, save, showSource }) {
  const byId = (id) => document.getElementById(id);
  const trigger = byId("copyDraft");
  const dialog = byId("copyDialog");
  const list = byId("copyChoices");
  const form = byId("copyForm");
  const done = byId("copyDone");
  const name = byId("copyName");
  const submit = byId("saveCopy");
  const error = byId("copyError");
  const link = byId("openCopy");
  const missingNote = byId("copyMissing");
  const textOnly = byId("copyWithoutMissing");
  const missingSteps = (selected) => draft.steps.filter((step) =>
    selected.has(step.id) && imageStatus(step) !== "none" && !screenshotFor(step));
  let missingKey = "";
  let sourceId;
  let saving = false;
  const choices = () => new Set([...list.querySelectorAll("input:checked")].map((control) => control.value));
  function update() {
    const selected = choices();
    const count = selected.size;
    const missing = missingSteps(selected);
    const nextKey = JSON.stringify(missing.map((step) => step.id));
    if (missingKey !== nextKey) textOnly.checked = false;
    missingKey = nextKey;
    missingNote.hidden = !missing.length;
    if (missing.length) {
      const numbers = missing.slice(0, 4).map((step) => step.order).join("、");
      byId("copyMissingHint").textContent = "手順" + numbers + (missing.length > 4 ? "ほか" + (missing.length - 4) + "件" : "") + "の画像がありません。";
    }
    byId("copyCount").textContent = count + " / " + draft.steps.length + "手順";
    submit.disabled = saving || !count || (missing.length > 0 && !textOnly.checked) || !name.value.trim() || Array.from(name.value.trim()).length > 64;
  }
  function select(which) {
    for (const box of list.querySelectorAll("input")) box.checked = which === "all" || (which === "main" && box.dataset.main === "true");
    update();
  }
  trigger.addEventListener("click", () => {
    if (saving || dialog.open || !draft.steps.length) return;
    trigger.closest("details").open = false;
    form.hidden = false;
    done.hidden = error.hidden = true;
    textOnly.checked = false;
    link.removeAttribute("href");
    name.value = Array.from(byId("title").value.trim() || "無題の手順書").slice(0, 60).join("") + "のコピー";
    list.replaceChildren();
    draft.steps.forEach((step, index) => {
      const item = document.createElement("li");
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.value = step.id;
      box.checked = true;
      box.dataset.main = String(!["scroll", "navigation"].includes(step.kind) || index === draft.steps.length - 1);
      const caption = document.createElement("span");
      caption.textContent = step.order + ". " + (step.instruction?.trim().split(/\r?\n/)[0] || "説明なし");
      label.append(box, caption);
      const state = imageStatus(step);
      if (state !== "ready" || !screenshotFor(step)) {
        const status = document.createElement("small");
        status.textContent = state === "none" ? "説明のみ" : screenshotFor(step) ? "要確認" : "画像なし";
        label.append(status);
      }
      item.append(label);
      list.append(item);
    });
    update();
    dialog.setAttribute("aria-labelledby", "copyTitle");
    dialog.showModal();
    name.select();
  });
  byId("copyAll").addEventListener("click", () => select("all"));
  byId("copyNone").addEventListener("click", () => select("none"));
  byId("copyMain").addEventListener("click", () => select("main"));
  list.addEventListener("change", update);
  textOnly.addEventListener("change", update);
  byId("showMissingSource").addEventListener("click", () => {
    sourceId = missingSteps(choices())[0]?.id;
    if (sourceId) dialog.close();
  });
  name.addEventListener("input", update);
  byId("cancelCopy").addEventListener("click", () => dialog.close());
  byId("closeCopy").addEventListener("click", () => dialog.close());
  link.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", (event) => { if (saving) event.preventDefault(); });
  dialog.addEventListener("close", () => {
    list.replaceChildren();
    if (sourceId) {
      showSource(sourceId);
      sourceId = undefined;
      return;
    }
    document.querySelector(".description-details summary")?.focus({ preventScroll: true });
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!dialog.open || saving || form.hidden || submit.disabled) return;
    if (isBusy()) {
      error.textContent = "元の下書きの保存を確認してから、もう一度お試しください。";
      error.hidden = false;
      return;
    }
    const ids = choices();
    const missing = missingSteps(ids);
    if (missing.length && (!textOnly.checked || missingKey !== JSON.stringify(missing.map((step) => step.id)))) {
      update();
      return;
    }
    const controls = [...form.elements];
    saving = true;
    error.hidden = true;
    for (const control of controls) control.disabled = true;
    submit.textContent = "複製中…";
    try {
      const copy = copySelection(snapshot(), draft.displayMode, ids, name.value.trim(), new Set(missing.map((step) => step.id)));
      await save(copy);
      byId("copySummary").textContent = copy.title + "（" + copy.steps.length + "手順）";
      form.hidden = true;
      done.hidden = false;
      dialog.setAttribute("aria-labelledby", "copyDoneTitle");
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
      submit.textContent = "複製する";
      update();
      if (!error.hidden) submit.focus();
    }
  });
}
