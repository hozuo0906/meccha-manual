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
    list.replaceChildren();
    for (const step of screens) {
      const before = draft.steps[step.order - 2];
      const after = draft.steps[step.order];
      const item = document.createElement("li");
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.value = step.id;
      box.checked = true;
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
        dialog.close();
        show(step.id);
      });
      item.append(label, view);
      list.append(item);
    }
    update();
    dialog.showModal();
  });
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
