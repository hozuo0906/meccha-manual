import { icon } from "./editor-icons.js";
import { guardReviewDismissal } from "./review-input.js";
import { createReaderZoom, paintReaderImage } from "./reader-zoom.js";
import { placePracticeTarget, readerDetailBounds, validPracticeRectangles } from "./reader-practice.js";

// Render only canvases near the reader. Never fall back to a raw image if
// annotations or masks cannot be applied. Nothing leaves the extension.
export function createManualPreview({ draft, screenshotFor, imageStatus, imageLabel, onEdit, openZoom = createReaderZoom() }) {
  const dialog = document.querySelector("#manualPreview");

  const get = (id) => dialog.querySelector("#" + id);
  const scroll = get("readerScroll");
  const contents = get("readerToc");
  const picker = get("readerPicker");
  const body = get("readerSteps");
  const explain = get("readerExplain");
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
  // In landscape reserve a second view only for wide controls whose labels
  // would otherwise shrink along with the whole screenshot.
  const compact = matchMedia("(max-width:600px) and (min-height:561px), (max-width:479px)");
  const landscape = matchMedia("(min-width:480px) and (max-height:560px)");
  const detail = document.createElement("figure");
  detail.className = "reader-closeup";
  const detailLabel = document.createElement("figcaption");
  detailLabel.textContent = "操作箇所";
  const detailImage = document.createElement("canvas");
  detailImage.setAttribute("role", "img");
  detail.append(detailLabel, detailImage);
  const detailAction = document.createElement("button");
  detailAction.className = "reader-detail-action";
  detailAction.type = "button";
  detailAction.addEventListener("click", () => { if (detailAction.isConnected) pressTarget(); });
  const viewSwitch = document.createElement("button");
  viewSwitch.type = "button";
  viewSwitch.className = "reader-view-switch";
  viewSwitch.addEventListener("click", () => {
    if (!dialog.open || !exercising || !viewSwitch.isConnected || !marker?.bounds?.views ||
        marker.canvas !== practiceCanvas || !practiceCanvas.parentElement.dataset.painted) return;
    marker.view = (marker.view + 1) % marker.bounds.views.length;
    if (!paintDetail(practiceCanvas, marker.bounds, marker.view)) {
      clearDetail();
      marker.hit.focus();
    }
  });

  const practice = get("readerPractice");
  const hint = get("practiceHint");
  const done = get("practiceDone");
  const progress = get("practiceProgress");
  const prompt = get("practicePrompt");
  const count = document.createElement("span");
  count.id = "practiceCount";
  prompt.after(count);
  let exercising = false;
  let priorMode = false;
  let targetIndex = 0;
  let marker = null;
  let targets = [];
  let targetsByStep = [];
  const pressed = new Set();
  // Releasing a canvas on navigation must neither erase a viewed image nor
  // credit a placeholder whose decode was cancelled.
  const shownChecks = new Set();
  let route = "all";
  let pausedAt = null;
  let followTarget = false;
  let practiceCanvas = null;
  let lastPress = null;

  // The next marker can replace the previous one under a moving finger.
  // Check both surfaces before the hit handler, without filtering keyboard clicks.
  body.addEventListener("click", event => {
    const switching = viewSwitch.contains(event.target);
    if (!event.detail || !marker || (!switching && !marker.hit.contains(event.target) && !detailAction.contains(event.target))) return;
    const { clientX: x, clientY: y, timeStamp: time, pointerType } = event;
    if (!switching && lastPress && pointerType === lastPress.pointerType && time - lastPress.time < 320 &&
      Math.hypot(x - lastPress.x, y - lastPress.y) < 10) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    lastPress = { x, y, time, pointerType };
  }, true);

  function expectsImage(step, status = imageStatus(step)) {
    // Older text-only steps have neither a reference nor an image state.
    return status !== "none" && (status !== "unavailable" || Boolean(step.screenshotId || step.imageState?.status));
  }
  function missingImage(index) {
    return expectsImage(draft.steps[index]) && !body.children[index]?.querySelector(".reader-visual canvas");
  }
  // Count only marked actions. The last unmarked step can still need a visual check.
  function needsFinalCheck(index) {
    return index === draft.steps.length - 1 && targetsByStep[index]?.length === 0 &&
      pressed.size === progress.max && !missingImage(index);
  }
  function showProgress() {
    progress.value = pressed.size;
    const partial = pressed.size > 0 && (done.hidden || !done.hasAttribute("data-complete"));
    get("practiceNotice").textContent = partial
      ? "「閲覧に戻る」で中断。編集でリセット。"
      : "実際の画面や選択肢は開きません。";
    for (const exit of [get("backToEdit"), get("editFromPreview")]) {
      if (partial) exit.setAttribute("aria-description", "編集に戻ると練習は最初からになります。");
      else exit.removeAttribute("aria-description");
    }
  }
  function markPracticed(index) {
    const marks = targetsByStep[index];
    const complete = exercising && marks?.length && marks.every(item => pressed.has(item));
    const link = contents.children[index].firstElementChild;
    link.toggleAttribute("data-practiced", !!complete);
    if (complete) link.setAttribute("aria-description", "すべての枠を押しました");
    else link.removeAttribute("aria-description");
    const option = picker.options[index];
    option.label = (complete ? "✓ " : "") + option.text;
  }

  function firstRemainingStep() {
    return targetsByStep.findIndex((items, index) =>
      items.some(item => !pressed.has(item)) && body.children[index]?.querySelector(".reader-visual canvas"));
  }
  function firstUnseenCheck() {
    return targetsByStep.findIndex((items, index) => !items.length && !shownChecks.has(index) &&
      body.children[index]?.querySelector(".reader-visual canvas"));
  }
  function returnsToResult() {
    return current === draft.steps.length - 1 || (route === "check" && targets.length === 0);
  }
  function startPractice() {
    route = "all";
    pressed.clear();
    shownChecks.clear();
    pressed.clear();
    targetsByStep.forEach((_, index) => markPracticed(index));
    showProgress();
    go(0);
  }

  function clearTarget() {
    hint.removeAttribute("data-views");
    if (!marker) return;
    if (document.activeElement === marker.hit) scroll.focus({ preventScroll: true });
    marker.remove();
    marker = null;
  }
  const targetOrder = () => targets.length > 1 ? "（" + (targetIndex + 1) + " / " + targets.length + "）" : "";
  function updatePracticePrompt(withDetail = false) {
    if (!marker) return;
    const active = document.activeElement;
    let message = marker.bounds?.views ? "枠を押す（選択不要）" : withDetail ? "拡大図か二重枠を押す" : "二重枠を押すと進みます";
    if (active?.matches(":focus-visible")) {
      if (active === scroll || active.matches("h3")) message = "Tab で枠へ";
      if (active === marker.hit || active === detailAction) message = "Enter で押す";
    }
    const text = message + targetOrder();
    if (prompt.textContent !== text) prompt.textContent = text;
  }
  dialog.addEventListener("focusin", () => updatePracticePrompt(detail.isConnected));
  function showNextAction(last, pending, first = false) {
    const result = exercising && last;
    const label = first ? "手順1へ" : pending ? (result ? "飛ばして結果へ" : "飛ばして次へ") : (result ? "結果を見る" : "次へ");
    next.lastChild.textContent = label;
    next.setAttribute("aria-label", label);
    next.toggleAttribute("data-first", first);
    next.toggleAttribute("data-skip", pending);
    if (pending) next.setAttribute("aria-description", "押していない枠は結果画面から練習できます。");
    else if (result) next.removeAttribute("aria-description");
    else next.setAttribute("aria-description", first ? "概要の下にある最初の手順を表示" : "次の手順を表示");
  }
  function showTarget() {
    clearTarget();
    if (!exercising || !done.hidden || !dialog.open) return;
    const section = body.children[current];
    const canvas = section?.querySelector(".reader-visual canvas");
    const target = targets[targetIndex];
    const result = returnsToResult();
    const missing = missingImage(current);
    const loading = !target && !!canvas && !canvas.parentElement.dataset.painted;
    if (canvas && !loading && !targets.length && !section.hidden) shownChecks.add(current);
    const waiting = result && loading;
    const checking = !loading && needsFinalCheck(current);
    showNextAction(result, !!canvas && targets.some(item => !pressed.has(item)));
    next.disabled = waiting;
    hint.toggleAttribute("data-final-check", checking);
    const tally = pressed.size + " / " + progress.max + " か所";
    count.textContent = checking ? "最終確認" : tally;
    progress.hidden = checking || waiting || (missing && result);
    if (loading) {
      prompt.textContent = current === draft.steps.length - 1 ? "最後の画像を準備しています…" : "画像を準備しています…";
      return;
    }
    if (missing && result) {
      count.textContent = "画像なし";
      prompt.textContent = "画像を表示できません。編集画面で確認してください。";
      next.lastChild.textContent = "未確認で結果へ";
      next.setAttribute("aria-label", next.lastChild.textContent);
      next.setAttribute("aria-description", "画像を確認できなかったことを練習結果に表示します。");
      next.setAttribute("data-skip", "");
      return;
    }
    if (result && !target && pressed.size < progress.max) {
      const remaining = "未練習" + (progress.max - pressed.size) + "か所。";
      prompt.textContent = remaining + (firstRemainingStep() >= 0
        ? "結果から残りの練習に戻れます。" : "結果で画像の状態を確認してください。");
      next.setAttribute("aria-description", prompt.textContent);
      next.setAttribute("data-skip", "");
      return;
    }
    const fallback = result ? "「結果を見る」を押してください。" : "「次へ」を押してください。";
    if (!target || !canvas || section.hidden) {
      prompt.textContent = checking
        ? "操作は" + tally + "。最後の内容を確認して「結果を見る」へ。"
        : "内容を確認して" + fallback;
      return;
    }
    if (!canvas.parentElement.dataset.painted) {
      prompt.textContent = "画像を準備しています…";
      return;
    }
    marker = placePracticeTarget(canvas, target, "手順" + (current + 1) + "の操作箇所" + targetOrder(), pressTarget);
    marker.bounds = readerDetailBounds(canvas.width, canvas.height, target, { practice: true });
    marker.view = 0;
    hint.toggleAttribute("data-views", !!marker.bounds?.views);
    marker.hit.setAttribute("aria-describedby", "reader-heading-" + current + (marker.bounds?.views ? " practiceHint" : ""));
    updatePracticePrompt();
  }
  // Reflow can insert a detail above the focused mark or move "enlarge"
  // below the fixed footer. Only adjust the inner reader, never the page or
  // an instruction that the reader is still scrolling through.
  let focusFrame = 0;
  function revealFocusedControl() {
    if (focusFrame) return;
    focusFrame = requestAnimationFrame(() => {
      focusFrame = 0;
      if (!dialog.open || !single || !done.hidden || document.querySelector("#readerZoom[open]")) return;
      const active = document.activeElement;
      // ResizeObserver may still have the marker coordinates from the last
      // viewport when the compact close-up has just been inserted above it.
      if (active === marker?.hit) marker.align();
      if (!body.children[current]?.contains(active) || !active.matches(".reader-target,.reader-detail-action,.reader-view-switch,.reader-enlarge")) return;
      const view = scroll.getBoundingClientRect();
      const rect = active.getBoundingClientRect();
      if (rect.top >= view.top && rect.bottom <= view.bottom) return;
      const gap = Math.min(8, Math.max(0, (view.height - rect.height) / 2));
      const alignStart = rect.top < view.top || rect.height > view.height;
      scroll.scrollTop += alignStart ? rect.top - view.top - gap : rect.bottom - view.bottom + gap;
    });
  }
  function fitRemainingTarget() {
    // On return, a second mark can sit just under the footer. Use only
    // spare padding above the progress line. Never skip text, displace a
    // compact detail, or follow a late paint after the reader has scrolled.
    if (!marker || !targetIndex || scroll.scrollTop !== 0 || detail.isConnected) return;
    const view = scroll.getBoundingClientRect();
    const needed = Math.ceil(marker.hit.getBoundingClientRect().bottom + 8 - view.bottom);
    if (needed > 0 && needed <= hint.getBoundingClientRect().top - view.top) scroll.scrollTop = needed;
  }
  function focusNextTarget(previous = null) {
    if (!previous) fitRemainingTarget();
    if (!followTarget || !marker) return;
    followTarget = false;
    // Don't skip a long instruction or steal focus after an asynchronous paint.
    if (document.activeElement !== scroll) return;
    if (previous) {
      // A second check in the same step should use the same input surface.
      const nextControl = previous === detailAction && detailAction.isConnected ? detailAction : marker.hit;
      nextControl.focus({ preventScroll: true });
      revealFocusedControl();
      return;
    }
    const viewport = scroll.getBoundingClientRect();
    const rect = marker.hit.getBoundingClientRect();
    if (rect.top >= viewport.top && rect.bottom <= viewport.bottom) marker.hit.focus({ preventScroll: true });
  }
  function pressTarget() {
    if (!marker || !exercising || !dialog.open) return;
    const previous = document.activeElement;
    followTarget = previous === marker.hit || previous === detailAction;
    pressed.add(targets[targetIndex]);
    markPracticed(current);
    showProgress();
    if (route === "remaining") {
      const pending = firstRemainingStep();
      if (pending < 0) {
        const last = draft.steps.length - 1;
        return needsFinalCheck(last) ? go(last) : finishPractice();
      }
      go(pending);
      return;
    }
    if (targetIndex + 1 < targets.length) {
      targetIndex++;
      showTarget();
      showDetail();
      focusNextTarget(previous);
    } else advance();
  }
  function advance() {
    if (beforeFirstStep()) return go(0);
    if (exercising && returnsToResult()) return finishPractice();
    if (current < draft.steps.length - 1) return go(current + 1);
    finishPractice();
  }
  function finishPractice() {
    if (!exercising) return;
    route = "all";
    lastPress = null;
    clearTarget();
    clearDetail();
    followTarget = false;
    body.hidden = hint.hidden = true;
    explain.removeAttribute("data-needed");
    watchPracticeCanvas(null);
    done.hidden = false;
    position.textContent = "練習結果";
    scroll.scrollTop = 0;
    const missing = draft.steps.findIndex((_, index) => missingImage(index));
    const allPressed = pressed.size === progress.max;
    const unseen = firstUnseenCheck();
    const complete = allPressed && missing < 0 && unseen < 0;
    done.querySelector("span").hidden = !complete;
    done.querySelector("h3").textContent = !allPressed ? "まだ押していない枠が " + (progress.max - pressed.size) + " か所あります"
      : missing >= 0 ? "確認できない画像があります" : unseen >= 0 ? "まだ表示していない画像があります" : "すべての枠を押しました";
    const resultText = missing >= 0 ? "手順" + (missing + 1) + "の画像を表示できません。編集画面で画像を確認してください。"
      : unseen >= 0 ? "手順" + (unseen + 1) + "の画像をまだ表示していません。" : "実際の画面や手順書に変更はありません。";
    get("practiceResult").textContent = "練習した操作箇所 " + pressed.size + " / " + progress.max + "。" + resultText;
    const nextFrame = firstRemainingStep();
    const pending = nextFrame >= 0 ? nextFrame : unseen;
    const summary = get("practicePending");
    summary.hidden = pending < 0;
    summary.querySelector("strong").textContent = pending < 0 ? "" : "次は手順" + (pending + 1) + "から";
    summary.querySelector("p").textContent = pending < 0 ? "" : contents.children[pending].firstElementChild.title;
    const resume = get("practiceResume");
    resume.hidden = pending < 0;
    resume.lastChild.textContent = nextFrame >= 0 ? "残りの枠を練習" : "画像を確認";
    get("practiceRead").hidden = !complete;
    done.toggleAttribute("data-complete", complete);
    showProgress();
    get("practiceReplay").classList.toggle("secondary", complete || !resume.hidden);
    done.querySelector("h3").focus({ preventScroll: true });
  }
  function setPractice(active) {
    exercising = active;
    if (!active) watchPracticeCanvas(null);
    lastPress = null;
    followTarget = false;
    explain.removeAttribute("data-needed");
    if (pressed.size) targetsByStep.forEach((_, index) => markPracticed(index));
    practice.setAttribute("aria-pressed", String(active));
    const label = active ? "閲覧に戻る" : pausedAt ? "練習を再開" : "操作を練習";
    practice.toggleAttribute("data-resume", !active && !!pausedAt);
    const paused = get("practicePaused");
    paused.hidden = active || !pausedAt;
    const remaining = progress.max - pressed.size;
    const pauseLabel = paused.hidden ? "" : pausedAt.view === "result"
      ? "練習結果で中断　" + (remaining > 0 ? "残り" + remaining + "か所" : "画像の確認が必要です")
      : "手順" + (pausedAt.step + 1) + "で中断　" + pressed.size + " / " + progress.max + " か所"
        + (needsFinalCheck(pausedAt.step) ? "　最終確認が残っています" : "");
    paused.textContent = pauseLabel && pauseLabel + "　編集に戻るとリセット";
    if (paused.hidden) practice.removeAttribute("aria-describedby");
    else practice.setAttribute("aria-describedby", paused.id);
    practice.setAttribute("aria-label", label);
    practice.querySelector("span").textContent = label;
    practice.querySelector(".ui-icon")?.replaceWith(icon(active ? "close" : "play"));
    mode.hidden = active;
    hint.hidden = !active;
    done.hidden = true;
    body.hidden = false;
    dialog.dataset.practice = String(active);
    clearTarget();
  }

  // Keep the whole screen for context. On a phone also show a readable
  // close-up from the painted, masked canvas. Only one extra canvas is live.
  function clearDetail() {
    if (detail.contains(document.activeElement)) scroll.focus({ preventScroll: true });
    marker?.showView();
    detail.remove();
    detailImage.width = detailImage.height = 1;
  }
  function paintDetail(canvas, bounds, index = 0) {
    const { y, w, h, views } = bounds;
    const view = views?.[index];
    const scale = Math.min(1, 1200 / w);
    detailImage.width = Math.round(w * scale);
    detailImage.height = Math.round(h * scale);
    detailImage.setAttribute("aria-label", "手順" + (current + 1) + "の囲み枠を拡大");
    try {
      const context = detailImage.getContext("2d");
      if (!context) return false;
      context.drawImage(canvas, view?.x ?? bounds.x, y, w, h, 0, 0, detailImage.width, detailImage.height);
    } catch {
      // A failed secondary view must not evict the painted full screenshot.
      detailImage.width = detailImage.height = 1;
      return false;
    }
    if (exercising) {
      const action = view ? view.name + "の拡大図で進む" : "この箇所を押す";
      detailAction.setAttribute("aria-label", action + "、手順" + (current + 1) + "の操作箇所" + targetOrder());
      detailAction.replaceChildren(detailImage, action);
      if (view) {
        marker.showView(view);
        const next = views[(index + 1) % views.length].name;
        viewSwitch.textContent = next + "\nを見る";
        viewSwitch.setAttribute("aria-label", next + "を見る");
        viewSwitch.setAttribute("aria-description", "現在は" + view.name + "を拡大中です。表示を切り替えても練習は進みません。");
      }
    }
    return true;
  }
  function showDetail() {
    clearDetail();
    if (!single || !dialog.open || !done.hidden) return;
    if (!compact.matches && !(exercising && landscape.matches && marker?.bounds?.views)) return;
    const section = body.children[current];
    const canvas = section?.querySelector(".reader-visual[data-painted] canvas");
    if (!canvas || section.hidden) return;
    const bounds = exercising ? marker?.bounds :
      readerDetailBounds(canvas.width, canvas.height, validPracticeRectangles(screenshotFor(draft.steps[current])?.annotations)[0]);
    if (!bounds || !paintDetail(canvas, bounds, marker?.view)) return;
    detail.toggleAttribute("data-views", !!bounds.views);
    if (exercising) {
      updatePracticePrompt(true);
      detailAction.setAttribute("aria-describedby", marker.hit.getAttribute("aria-describedby"));
      detail.replaceChildren(detailAction);
      if (bounds.views) detail.append(viewSwitch);
    } else {
      detailLabel.textContent = "操作箇所";
      detail.replaceChildren(detailLabel, detailImage);
    }
    if (exercising) canvas.parentElement.before(detail);
    else section.append(detail);
  }
  function refreshDetail() {
    const focused = detail.contains(document.activeElement) ? document.activeElement : null;
    updatePracticePrompt();
    showDetail();
    if (focused && marker) (focused.isConnected ? focused : marker.hit).focus({ preventScroll: true });
    if (single) revealFocusedControl();
  }
  compact.addEventListener("change", refreshDetail);
  landscape.addEventListener("change", refreshDetail);

  function release(canvas) {
    if (marker?.canvas === canvas) clearTarget();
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
    try {
      await paintReaderImage(canvas, screenshot, currentRender);
      if (!currentRender()) return;
      const keepHeading = Number(canvas.dataset.index) <= current && atChosenStep();
      canvas.parentElement.style.aspectRatio = canvas.width + " / " + canvas.height;
      canvas.style.visibility = "visible";
      canvas.parentElement.dataset.painted = "true";
      canvas.parentElement.nextElementSibling.disabled = false;
      if (keepHeading) alignStep(current);
      if (Number(canvas.dataset.index) === current) {
        showTarget(); showDetail(); focusNextTarget();
        if (exercising) updateExplain();
      }
    } catch {
      if (!currentRender()) return;
      observer.unobserve(canvas);
      release(canvas);
      const warning = document.createElement("p");
      warning.className = "reader-warning";
      warning.textContent = "画像を表示できません。この手順を編集して画像を確認してください。";
      const keepHeading = Number(canvas.dataset.index) <= current && atChosenStep();
      canvas.parentElement.nextElementSibling.remove();
      canvas.parentElement.replaceWith(warning);
      if (keepHeading) alignStep(current);
      if (Number(canvas.dataset.index) === current) showTarget();
    }
  }
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!target.isConnected || !dialog.open || target === practiceCanvas) continue;
      if (!isIntersecting) release(target);
      else if (!target.parentElement.dataset.painted) void paint(target);
    }
  }, { root: scroll, rootMargin: "300px 0px" });

  // A long instruction can put the next focusable target outside the preload
  // margin. Prepare just the current exercise even there. Inserting a close-up
  // must not evict its own source or let Tab bypass the target.
  function watchPracticeCanvas(canvas) {
    if (canvas === practiceCanvas) return;
    if (practiceCanvas?.isConnected) {
      if (body.hidden || practiceCanvas.closest("section").hidden) release(practiceCanvas);
      observer.observe(practiceCanvas);
    }
    practiceCanvas = canvas;
    if (!canvas) return;
    observer.unobserve(canvas);
    if (!handles.has(canvas)) void paint(canvas);
  }

  function instructionEnd(section) {
    return section?.querySelector(".reader-context") || section?.querySelector("h3");
  }

  // A long introduction can fill the entire viewport. Let the reader finish
  // it without making the first forward action skip the first instruction.
  function beforeFirstStep() {
    if (single || current !== 0 || !body.firstElementChild) return false;
    const view = scroll.getBoundingClientRect();
    const section = body.firstElementChild;
    // A condition or warning may follow the heading. Once aligned (16px
    // inset plus rounding), allow even a very long instruction to advance.
    const end = instructionEnd(section);
    return section.getBoundingClientRect().top > view.top + 18 &&
      end.getBoundingClientRect().bottom > view.bottom;
  }
  function updateReadingAction() {
    const first = beforeFirstStep();
    const last = current === draft.steps.length - 1;
    if (last && !first && document.activeElement === next) scroll.focus({ preventScroll: true });
    next.disabled = last && !first;
    showNextAction(last, false, first);
  }
  function mark(index) {
    current = index;
    position.textContent = "手順 " + (index + 1) + " / " + draft.steps.length;
    picker.selectedIndex = index;
    // Keep keyboard events inside the reader when a boundary disables the
    // active button. Holding Enter should not immediately reverse direction.
    if ((index === 0 && document.activeElement === prev) ||
        (exercising && index === draft.steps.length - 1 && document.activeElement === next)) {
      scroll.focus({ preventScroll: true });
    }
    prev.disabled = index === 0;
    if (exercising) next.disabled = false;
    else updateReadingAction();
    const link = contents.children[index]?.querySelector("button");
    const previous = contents.querySelector("[aria-current]");
    if (previous && previous !== link) {
      previous.tabIndex = -1;
      previous.removeAttribute("aria-current");
    }
    if (!link) return;
    link.tabIndex = 0;
    link.setAttribute("aria-current", "step");
    const item = link.getBoundingClientRect();
    const list = contents.getBoundingClientRect();
    if (item.top < list.top || item.bottom > list.bottom) contents.scrollTop += item.top - list.top - 10;
  }
  function go(index, { overview = false } = {}) {
    if (index < 0 || index >= draft.steps.length) return;
    body.dataset.direction = index < current ? "back" : "forward";
    if (!done.hidden) {
      done.hidden = true;
      hint.hidden = !exercising;
      body.hidden = false;
      scroll.focus({ preventScroll: true });
    }
    targets = exercising ? targetsByStep[index] : [];
    targetIndex = Math.max(0, targets.findIndex(item => !pressed.has(item)));
    mark(index);
    if (body.contains(document.activeElement) && !body.children[index].contains(document.activeElement)) {
      scroll.focus({ preventScroll: true });
    }
    if (single) {
      for (const section of body.children) section.hidden = Number(section.dataset.index) !== index;
    }
    if (exercising) watchPracticeCanvas(body.children[index].querySelector(".reader-visual canvas"));
    showTarget();
    showDetail();
    alignStep(index, overview);
    if (exercising) updateExplain();
    focusNextTarget();
  }
  // A cropped image above this section can become shorter when it loads.
  // Only follow that layout change while the user is still at the chosen step.
  function atChosenStep() {
    return !single && explicitPosition && (Math.abs(explicitPosition.top - scroll.scrollTop) < 1 ||
      (explicitPosition.atEnd && atEnd()));
  }
  function alignStep(index, overview = explicitPosition?.overview) {
    const offset = body.children[index].getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
    scroll.scrollTop = single || (index === 0 && overview) ? 0 : Math.max(0, offset - 16);
    // Several short steps can share the same clamped position at the bottom.
    // Keep the explicit choice until the reader actually moves away from it.
    explicitPosition = single ? null : { top: scroll.scrollTop, atEnd: atEnd(), overview };
    if (!single && index === 0) updateReadingAction();
  }
  function atEnd() {
    return scroll.scrollTop > 0 && scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 2;
  }
  function trackScroll() {
    frame = 0;
    if (!dialog.open || single || !body.childElementCount) return;
    if (atChosenStep()) return;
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
    if (current !== index) {
      const inContents = contents.contains(document.activeElement);
      mark(index);
      if (inContents) contents.querySelector('[aria-current="step"]')?.focus({ preventScroll: true });
    } else if (index === 0 && next.hasAttribute("data-first") !== beforeFirstStep()) {
      updateReadingAction();
    }
  }
  function showStep(step, index) {
    const [heading, ...more] = (step.instruction?.trim() || "（説明なし）").split(/\r?\n/);
    const link = document.createElement("button");
    link.type = "button";
    link.tabIndex = -1;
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
    label.id = "reader-heading-" + index;
    label.tabIndex = -1;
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
    if (expectsImage(step, status) && (status !== "ready" || !screenshot)) {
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
      const enlargeImage = pointer => openZoom(canvas, step, screenshot, enlarge, pointer, marker?.canvas === canvas ? targetIndex : 0);
      enlarge.addEventListener("click", () => enlargeImage());
      box.addEventListener("click", (event) => {
        const rect = box.getBoundingClientRect();
        const scale = Math.min(rect.width / canvas.width, rect.height / canvas.height);
        const x = .5 + (event.clientX - rect.left - rect.width / 2) / (canvas.width * scale);
        const y = .5 + (event.clientY - rect.top - rect.height / 2) / (canvas.height * scale);
        if (x >= 0 && x <= 1 && y >= 0 && y <= 1) enlargeImage({ x, y });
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
  function updateExplain() {
    const section = body.children[current];
    const heading = section?.querySelector("h3");
    const view = scroll.getBoundingClientRect();
    // A short landscape screen can hide a condition below the last line.
    // Use the same header slot for paging down, then for returning to the title.
    const context = !targets.length && instructionEnd(section);
    const more = !!context && context.getBoundingClientRect().bottom > view.bottom + 1;
    if (more !== explain.hasAttribute("data-continue")) {
      explain.toggleAttribute("data-continue", more);
      explain.textContent = more ? "続きへ" : "説明へ";
      explain.setAttribute("aria-label", more ? "続きへ。説明の続きを表示" : "この手順の説明へ戻る");
      if (more) explain.removeAttribute("aria-keyshortcuts");
      else explain.setAttribute("aria-keyshortcuts", "Home");
    }
    explain.toggleAttribute("data-needed", !!heading && exercising && done.hidden &&
      (more || heading.getBoundingClientRect().top < view.top - 4));
  }
  function readInstruction() {
    const heading = body.children[current]?.querySelector("h3");
    if (!heading || !exercising || !done.hidden) return;
    // Keep the pending target, crop and count. Re-entering the step would
    // rebuild the marker and could move focus back down to the image.
    followTarget = false;
    heading.focus({ preventScroll: true });
    scroll.scrollTop = 0;
    updateExplain();
  }
  explain.addEventListener("click", () => {
    if (!explain.hasAttribute("data-continue")) return readInstruction();
    const context = instructionEnd(body.children[current]);
    if (!context || !exercising || !done.hidden) return;
    const view = scroll.getBoundingClientRect();
    const rest = context.getBoundingClientRect().bottom - view.bottom;
    scroll.scrollTop += Math.min(Math.max(32, view.height - 40), Math.max(0, rest + 16));
    updateExplain();
  });
  scroll.addEventListener("scroll", () => {
    if (exercising && done.hidden) updateExplain();
    else if (!frame && !single) frame = requestAnimationFrame(trackScroll);
  }, { passive: true });
  // In full text the same scroll offset can point many steps away after
  // reflow. Re-anchor before the queued scroll event can change the picker.
  let readingWidth = innerWidth;
  window.addEventListener("resize", () => {
    const reflow = readingWidth !== innerWidth;
    readingWidth = innerWidth;
    if (!dialog.open || !body.children[current]) return;
    if (single) { if (exercising) updateExplain(); revealFocusedControl(); return; }
    if (reflow && (explicitPosition || current > 0)) {
      alignStep(current);
      if (body.contains(document.activeElement)) {
        document.activeElement.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }
    mark(current);
  });
  mode.addEventListener("click", () => { setMode(!single); go(current); });
  function returnToReading() {
    // A confirmation screen with no target can follow the final click.
    // Only a successful result ends the attempt. An image may still be missing.
    const canResume = done.hidden ? pressed.size > 0 || current > 0 : !done.hasAttribute("data-complete");
    pausedAt = canResume
      ? { step: current, view: done.hidden ? "step" : "result" } : null;
    setPractice(false);
    setMode(priorMode);
    go(current);
  }
  // Escape first leaves the rehearsal, just as in the shared reader. A
  // separate Escape in the reader closes the preview and resets the attempt.
  guardReviewDismissal(dialog, () => exercising, () => {
    returnToReading();
    practice.focus({ preventScroll: true });
  });
  practice.addEventListener("click", (event) => {
    if (exercising) {
      returnToReading();
      return;
    }
    priorMode = single;
    setPractice(true);
    setMode(true);
    if (!pausedAt) startPractice();
    else if (pausedAt.view === "result") {
      mark(pausedAt.step);
      finishPractice();
    } else go(pausedAt.step);
    // Start at the instructions. The next Tab reaches the first action
    // without skipping text or waiting for an image to finish painting.
    if (event.detail === 0 && document.activeElement === practice) scroll.focus({ preventScroll: true });
  });
  get("practiceReplay").addEventListener("click", startPractice);
  get("practiceRead").addEventListener("click", () => {
    if (!exercising || done.hidden || !done.hasAttribute("data-complete")) return;
    pausedAt = null;
    setPractice(false);
    setMode(false);
    go(0, { overview: true });
    scroll.focus({ preventScroll: true });
  });
  get("practiceResume").addEventListener("click", () => {
    const nextFrame = firstRemainingStep();
    const pending = nextFrame >= 0 ? nextFrame : firstUnseenCheck();
    if (pending < 0) return finishPractice();
    route = nextFrame >= 0 ? "remaining" : "check";
    go(pending);
  });
  picker.addEventListener("change", () => go(picker.selectedIndex));
  // The compact picker and the list are two views of the same control.
  // Only transfer focus if the focused view disappears during a resize.
  dialog.addEventListener("focusout", (event) => {
    if (!dialog.open || event.relatedTarget || event.target.getClientRects().length) return;
    if (contents.contains(event.target)) picker.focus({ preventScroll: true });
    else if (event.target === picker) contents.querySelector('[aria-current="step"]')?.focus();
  });
  prev.addEventListener("click", () => go(current - 1));
  next.addEventListener("click", advance);
  get("backToEdit").addEventListener("click", () => dialog.close());
  get("editFromPreview").addEventListener("click", () => {
    const id = draft.steps[current]?.id;
    dialog.close();
    if (id) onEdit(id);
  });
  let overviewKey = null;
  dialog.addEventListener("keyup", event => {
    if (event.key === overviewKey) overviewKey = null;
  });
  dialog.addEventListener("keydown", (event) => {
    if (!event.repeat) overviewKey = null;
    if (event.target === picker || event.altKey || event.metaKey || event.ctrlKey || event.isComposing) return;
    // The same control changes from “手順1へ” to “次へ” under the held key.
    if (event.repeat && event.key === overviewKey) return event.preventDefault();
    if (event.target === next && (event.key === "Enter" || event.key === " ") && next.hasAttribute("data-first")) {
      overviewKey = event.key;
    }
    if (exercising && event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
    if (exercising && done.hidden && event.key === "Home" && (event.target === scroll || body.contains(event.target))) {
      event.preventDefault();
      readInstruction();
      return;
    }
    const row = contents.contains(event.target) && event.target.closest("li");
    const from = row ? Array.from(contents.children).indexOf(row) : current;
    let destination;
    if (event.key === "ArrowLeft" || (row && event.key === "ArrowUp")) destination = from - 1;
    else if (event.key === "ArrowRight" && beforeFirstStep()) {
      overviewKey = event.key;
      destination = 0;
    } else if (event.key === "ArrowRight" || (row && event.key === "ArrowDown")) destination = from + 1;
    else if (row && event.key === "Home") destination = 0;
    else if (row && event.key === "End") destination = draft.steps.length - 1;
    else return;
    event.preventDefault();
    if (destination < 0 || destination >= draft.steps.length) return;
    go(destination);
    if (row) contents.querySelector('[aria-current="step"]')?.focus({ preventScroll: true });
  });
  function clear() {
    pausedAt = null;
    setPractice(false);
    targets = [];
    targetsByStep = [];
    pressed.clear();
    shownChecks.clear();
    clearDetail();
    observer.disconnect();
    cancelAnimationFrame(frame);
    frame = 0;
    cancelAnimationFrame(focusFrame);
    focusFrame = 0;
    explicitPosition = null;
    body.querySelectorAll("canvas").forEach(release);
    body.replaceChildren();
    contents.replaceChildren();
    get("practicePending").querySelector("p").textContent = "";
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
    // Count every intended frame, even if its image failed before this preview
    // opened. A missing image must not turn an unpressed frame into a success.
    targetsByStep = draft.steps.map(step => imageStatus(step) === "none" ? []
      : validPracticeRectangles(screenshotFor(step)?.annotations).map(rect => ({ ...rect })));
    const total = targetsByStep.reduce((count, items) => count + items.length, 0);
    practice.hidden = firstRemainingStep() < 0;
    progress.max = total || 1;
    showProgress();
    go(Math.max(0, draft.steps.findIndex((step) => step.id === selectedStepId)), { overview: true });
  };
}
