import { draftStore } from "../storage/draft-store.js";
import { captureLiveStore } from "../storage/capture-live-store.js";
import { selectionInstruction } from "../capture/privacy.js";

const mode = document.querySelector("#mode");
const modeBadge = document.querySelector("#modeBadge");
const recordingState = document.querySelector("#introTitle");
const start = document.querySelector("#start");
const openRecording = document.querySelector("#openRecording");
const recordReceipt = document.querySelector("#recordReceipt");
const receiptTitle = document.querySelector("#receiptTitle");
const receiptSteps = document.querySelector("#receiptSteps");
const heading = document.querySelector(".intro h1");
const finish = document.querySelector("#finish");
const pause = document.querySelector("#pause");
const resume = document.querySelector("#resume");
const targetNotice = document.querySelector("#targetNotice");
const targetMessage = document.querySelector("#targetMessage");
const returnToTab = document.querySelector("#returnToTab");
const cancel = document.querySelector("#cancel");
const discardDialog = document.querySelector("#discardDialog");
const restore = document.querySelector("#restore");
const status = document.querySelector("#status");
const startSection = document.querySelector("#startSection");
const liveSection = document.querySelector("#liveSection");
const liveSteps = document.querySelector("#liveSteps");
const liveCount = document.querySelector("#liveCount");
const liveTitle = document.querySelector("#liveTitle");
const liveProgressLabel = document.querySelector(".live-progress-label");
const liveDescription = document.querySelector("#liveDescription");
const coverOption = document.querySelector("#coverOption");
const saveCover = document.querySelector("#saveCover");
const emptyDraftHint = document.querySelector("#emptyDraftHint");
const liveCurrentStep = document.querySelector("#liveCurrentStep");
const liveCurrentStatus = document.querySelector("#liveCurrentStatus");
const liveImageSummary = document.querySelector("#liveImageSummary");
const liveImagePriority = document.querySelector("#liveImagePriority");
const failedDisplayImages = new Set();
const stepRenderKeys = new WeakMap();
const liveLatest = document.querySelector("#liveLatest");
const latestLabel = document.querySelector("#latestLabel");
const liveProgress = document.querySelector("#liveProgress");
const draftSection = document.querySelector("#draftSection");
const drafts = document.querySelector("#drafts");
const draftCount = document.querySelector("#draftCount");
const jumpDrafts = document.querySelector("#jumpDrafts");
const backToRecord = document.querySelector("#backToRecord");
const draftFinder = document.querySelector("#draftFinder");
const draftSearch = document.querySelector("#draftSearch");
const clearSearch = document.querySelector("#clearSearch");
const draftResult = document.querySelector("#draftResult");
const draftOpenError = document.querySelector("#draftOpenError");
const noDrafts = document.querySelector("#noDrafts");
const emptyState = document.querySelector("#emptyState");
const controls = document.querySelector(".controls");
const SEMANTIC_LABELS = new Set(["ボタン", "リンク", "メニュー", "入力欄", "選択欄", "ファイル選択", "保護された入力欄", "操作対象"]);
const DRAFT_POLL_INTERVAL_MS = 3_000;
const EDITOR_READY_TIMEOUT_MS = 8_000;
const RETURN_FAILED = "記録タブに戻れませんでした。もう一度お試しください。";
const SITE_GUIDANCE = "記録したいサイトを開き、「めっちゃマニュアル」のアイコンを押してください。\n「新しいタブ」や拡張機能の管理画面では記録できません。";
const START_FAILURES = {
  unavailable: SITE_GUIDANCE,
  storage: "保存先を確認できず、開始できません。\n空き容量を確かめ、もう一度開始してください。",
  missingTab: "記録するタブが見つかりません。\n" + SITE_GUIDANCE,
  changed: "記録する画面が切り替わりました。\n元の画面で、もう一度開始してください。",
  resize: "画面を指定のサイズに調整できません。別の向きか「PC」を選んでください。"
};

function syncControlsSpace() {
  if (!controls) return;
  document.documentElement.style.setProperty("--controls-height", `${Math.ceil(controls.getBoundingClientRect().height)}px`);
}

syncControlsSpace();
if (typeof ResizeObserver === "function" && controls) {
  new ResizeObserver(syncStatusAccess).observe(status);
  new ResizeObserver(() => {
    syncControlsSpace();
    keepLiveTailVisibleAfterResize();
  }).observe(controls);
}
window.addEventListener("resize", syncControlsSpace, { passive: true });

const MODE_LABELS = {
  pc: "PC",
  smartphonePortrait: "スマホ（縦）",
  smartphoneLandscape: "スマホ（横）",
  tabletPortrait: "タブレット（縦）",
  tabletLandscape: "タブレット（横）"
};

async function send(message) {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.error || "操作を完了できませんでした");
  return response.value;
}

async function readCaptureStatus() {
  if (panelWindowId === undefined && chrome.windows?.getCurrent) {
    try {
      const { id } = await chrome.windows.getCurrent();
      if (Number.isSafeInteger(id) && id >= 0) panelWindowId = id;
    } catch {
      // Recording and restore controls must remain available without a window hint.
    }
  }
  return send({ type: "capture:status", windowId: panelWindowId });
}

function outsideRecordingTab(state) {
  return ["recording", "paused", "reinjection_failed"].includes(state.phase)
    && !state.restorePending && !state.captureLimitReached && state.targetActive === false;
}

function instructionFor(event) {
  if (event?.kind === "scroll") return `画面を${({ up: "上", down: "下", left: "左", right: "右" })[event.direction] || "指定方向"}へスクロールする`;
  if (event?.kind === "navigation") return "次のページへ移動する";
  const semanticLabel = SEMANTIC_LABELS.has(event?.label) ? event.label : "操作対象";
  if (event?.kind === "input") return semanticLabel === "選択欄" ? selectionInstruction(event.selectionPurpose) : `${semanticLabel}に入力する`;
  if (event?.kind === "click" && event.label && (event.labelSource === "caption" || !SEMANTIC_LABELS.has(event.label))) return `【${event.label}】をクリック`;
  return `${semanticLabel}を操作する`;
}

function setText(element, text) {
  // Polling unchanged text must not trigger another live-region announcement.
  if (element.textContent !== text) element.textContent = text;
}

// Long notices can scroll in the recording view. Only add a Tab stop
// when a keyboard user needs it, and keep their position across polls.
function syncStatusAccess() {
  const needed = status.clientHeight > 0 && status.scrollHeight > status.clientHeight;
  const index = needed ? 0 : -1;
  if (status.tabIndex !== index) status.tabIndex = index;
}

function showStatus(text, tone = "info", saved = false) {
  status.setAttribute?.("data-tone", tone);
  status.setAttribute?.("data-saved", String(saved));
  if (saved) setText(recordingState, "下書き保存済み");
  if (status.textContent !== text) {
    setText(status, text);
    status.scrollTop = 0;
    syncStatusAccess();
  }
}

function imageStateFor(event, imageEntries, imageRefs) {
  const readUnavailable = liveImagesUnavailable;
  const image = imageEntries.find((entry) => entry?.eventId === event?.eventId);
  const ref = imageRefs.find((entry) => entry?.eventId === event?.eventId);
  const state = ref && (ref.version || 1) > (image?.version || 1) ? ref : image || ref;
  const currentBytes = image?.dataUrl && (image.version || 1) >= (state?.version || 1);
  if (readUnavailable && ["ready", "protected"].includes(state?.status) && !currentBytes) return { status: "read_failed", reason: "read_failed" };
  if (["ready", "protected"].includes(state?.status) && currentBytes && failedDisplayImages.has(image.id)) return { ...state, status: "display_failed", reason: "display_failed" };
  if (["ready", "protected"].includes(state?.status) && !currentBytes) return { status: "failed", reason: "storage_failed" };
  return state || { status: "queued" };
}

function imageStatusFor(event, imageEntries, imageRefs) {
  const state = imageStateFor(event, imageEntries, imageRefs);
  const image = imageEntries.find((entry) => entry?.eventId === event?.eventId);
  if (state.status === "protected" && image?.privacyReview?.reasonCodes?.includes("manual_image_review")) return "画像の確認が必要です";
  return ({
    ready: "保存済み", queued: "画像を準備しています", capturing: "画像を確認しています",
    unavailable: "この操作の画像を取得できませんでした", failed: "この操作の画像を取得できませんでした",
    protected: "保護した領域の確認が必要です", none: "説明のみの手順",
    display_failed: "保存済みの画像を読み込めませんでした",
    read_failed: "画像を読み込めませんでした"
  })[state.status] || "画像を準備しています";
}

function imageReviewText(image, state) {
  if (state?.status === "protected" && image?.privacyReview?.reasonCodes?.includes("manual_image_review")) return "画像を表示しています。内容を確認し、必要なら画像編集で黒塗りや置換を適用してください。";
  return imageReasonText(state?.reason);
}

function imageReasonText(reason) {
  return ({
    screen_changed: "画面が変わり、過去の画面を保存できませんでした。同じ操作を繰り返さず、記録を終えて画像を追加してください。",
    navigation_changed: "ページが移動したため、移動前の画面を取得できませんでした。",
    tab_not_visible: "記録対象のタブが表示されていませんでした。",
    tab_unavailable: "記録対象のタブを確認できませんでした。",
    mask_failed: "画像の保護を確認できませんでした。",
    mask_invalidated: "処理中に画面が変わり、画像の保護を確認できませんでした。",
    paint_timeout: "画面の描画を確認できるまでに時間がかかりました。",
    paint_unavailable: "画面の描画を確認できませんでした。",
    privacy_budget_exceeded: "安全に確認できる範囲を超えたため、画像を保存していません。",
    storage_failed: "画像を端末に保存できませんでした。",
    read_failed: "保存状況を確認できません。自動で画像の再読み込みを試みます。",
    capture_not_requested: "終了・一時停止時に操作文だけを回収しました。",
    capture_interrupted: "画像の処理が中断されました。",
    unsupported_editable: "この編集領域だけを保護しました。ほかの画面は記録されています。",
    unsupported_canvas: "描画領域を自動で確認できないため保護しました。画像編集で確認してください。",
    unsupported_iframe: "埋め込み領域を自動で確認できないため保護しました。画像編集で確認してください。",
    unsupported_closed_shadow: "安全に読み取れない領域を保護しました。",
    unknown_field_semantics: "入力欄の種類を確認できないため保護しました。",
    protection_too_broad: "保護した範囲が広く、操作を確認できません。",
    protected_region: "保護された部分があります。編集画面で内容を確認してください。"
  })[reason] || "終了後に元の画面を撮り直すか、編集画面で画像を追加してください。";
}

function imageSummaryFor(events, imageEntries, imageRefs) {
  const counts = { ready: 0, pending: 0, missing: 0, protected: 0, none: 0, displayFailed: 0, readFailed: 0 };
  for (const event of events) {
    const state = imageStateFor(event, imageEntries, imageRefs).status;
    if (state === "ready" || state === "protected" || state === "none") counts[state] += 1;
    else if (state === "display_failed") counts.displayFailed += 1;
    else if (state === "read_failed") counts.readFailed += 1;
    else if (["unavailable", "failed"].includes(state)) counts.missing += 1;
    else counts.pending += 1;
  }
  const saved = `画像あり ${counts.ready + counts.protected}/${events.length}`;
  const pending = counts.pending && `準備中 ${counts.pending}`;
  const missing = counts.missing && `取得できず ${counts.missing}`;
  const review = counts.protected && `要確認 ${counts.protected}`;
  const none = counts.none && `説明のみ ${counts.none}`;
  const displayFailed = counts.displayFailed && `表示できず ${counts.displayFailed}`;
  const readFailed = counts.readFailed && `読み込めず ${counts.readFailed}`;
  return {
    full: [saved, pending, missing, review, none, displayFailed, readFailed].filter(Boolean).join("・"),
    priority: [missing, readFailed, displayFailed, review, pending, none, saved].filter(Boolean)
  };
}

function updateLiveLatestVisibility() {
  const total = liveSteps.children.length;
  if (followLiveTail || !total) {
    if (readingSince === null && liveLatest.hidden) return;
    readingSince = null;
    liveLatest.hidden = true;
    liveProgress.setAttribute("aria-live", "polite");
    return;
  }
  // Incoming operations must not interrupt a person re-reading an earlier
  // step. Only the explicit jump reports how many steps have arrived.
  if (readingSince === null) liveProgress.setAttribute("aria-live", "off");
  readingSince = Math.min(readingSince ?? total, total);
  const count = total - readingSince;
  const label = count > 0 ? "新着 " + count + "件" : "最新へ";
  if (!liveLatest.hidden && latestLabel.textContent === label) return;
  setText(latestLabel, label);
  liveLatest.setAttribute("aria-label", latestLabel.textContent + "　最新の手順を見る");
  liveLatest.hidden = false;
}

function usesLiveScroller() {
  return !liveSection.hidden && liveSection.clientHeight > 0 && window.getComputedStyle?.(liveSection)?.overflowY === "auto";
}

function scrollLiveLatest({ behavior = "smooth" } = {}) {
  const latest = liveSteps.lastElementChild;
  if (!latest) return;
  followLiveTail = true;
  updateLiveLatestVisibility();
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scrollBehavior = reducedMotion ? "auto" : behavior;
  // Instant scrolling completes in this call. Ignoring the next scroll event
  // would also discard a reader's first move away from the newest step.
  programmaticFollowPending = scrollBehavior === "smooth";
  const footerTop = controls?.getBoundingClientRect().top ?? window.innerHeight;
  const targetScrollY = Math.max(0, window.scrollY + latest.getBoundingClientRect().bottom - footerTop + 8);
  if (usesLiveScroller()) {
    liveSection.scrollTo({ top: liveSection.scrollHeight, behavior: scrollBehavior });
  } else if (Math.abs(targetScrollY - window.scrollY) > 1) {
    window.scrollTo({ top: targetScrollY, behavior: scrollBehavior });
  }
  if (isLiveTailVisible()) programmaticFollowPending = false;
}

function isLiveTailVisible() {
  const latest = liveSteps.lastElementChild;
  if (!latest) return true;
  const rect = latest.getBoundingClientRect();
  const footerTop = controls?.getBoundingClientRect().top ?? window.innerHeight;
  const viewportBottom = Math.min(window.innerHeight, footerTop, usesLiveScroller() ? liveSection.getBoundingClientRect().bottom : Infinity);
  return rect.bottom <= viewportBottom + 1 && rect.top < viewportBottom;
}

function captureLiveScrollAnchor() {
  if (usesLiveScroller() && liveSection.scrollTop < 1) return null;
  const viewport = usesLiveScroller() ? liveSection.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  const anchor = [...liveSteps.children].find((item) => {
    const rect = item.getBoundingClientRect();
    return rect.bottom > viewport.top && rect.top < viewport.bottom;
  });
  return anchor ? { eventId: anchor.dataset.eventId, top: anchor.getBoundingClientRect().top } : null;
}

function restoreLiveScrollAnchor(anchor) {
  if (!anchor?.eventId) return;
  const next = liveSteps.querySelector(`[data-event-id="${CSS.escape(anchor.eventId)}"]`);
  if (!next) return;
  const delta = next.getBoundingClientRect().top - anchor.top;
  if (Math.abs(delta) > 1) {
    if (usesLiveScroller()) liveSection.scrollBy({ top: delta, behavior: "auto" });
    else window.scrollBy({ top: delta, behavior: "auto" });
  }
}

function keepLiveTailVisibleAfterResize() {
  if (!followLiveTail || liveSection.hidden) return;
  requestAnimationFrame(() => {
    if (followLiveTail && !liveSection.hidden && !programmaticFollowPending && !isLiveTailVisible()) scrollLiveLatest({ behavior: "auto" });
  });
}

if (typeof ResizeObserver === "function" && liveSteps) {
  const resize = new ResizeObserver(keepLiveTailVisibleAfterResize);
  resize.observe(liveSteps);
  resize.observe(liveSection);
}

function refreshDisplayedImages() {
  renderLiveSteps(currentCaptureState.events, liveImages, currentCaptureState.stepImageRefs);
}

function appendStepPreview(item, image, state, stepNumber) {
  const preview = document.createElement("div");
  preview.className = "step-preview";
  const frame = document.createElement("span");
  frame.className = "step-frame";
  const screenshot = document.createElement("img");
  screenshot.alt = `手順 ${stepNumber} の画面`;
  screenshot.addEventListener("error", () => {
    // A late decode failure from an old image must never redraw an old session.
    if (!screenshot.isConnected) return;
    failedDisplayImages.add(image.id);
    refreshDisplayedImages();
  }, { once: true });
  screenshot.src = image.dataUrl;
  frame.append(screenshot);
  // Only annotate the target verified by the recorder for this exact screenshot.
  const rect = image.annotations?.find?.((entry) => entry?.type === "rectangle");
  if (rect && [rect.x, rect.y, rect.width, rect.height].every((n) => Number.isFinite(n) && n >= 0)
    && rect.width > 0 && rect.height > 0 && rect.x + rect.width <= 1 && rect.y + rect.height <= 1) {
    const marker = document.createElement("span");
    marker.className = "click-target";
    marker.setAttribute("aria-hidden", "true");
    marker.style.left = `${rect.x * 100}%`;
    marker.style.top = `${rect.y * 100}%`;
    marker.style.width = `${rect.width * 100}%`;
    marker.style.height = `${rect.height * 100}%`;
    frame.append(marker);
  }
  preview.append(frame);
  item.append(preview);
  if (state.status === "protected") {
    if (image.privacyReview?.reasonCodes?.includes("manual_image_review")) {
      preview.title = imageReviewText(image, state);
    } else {
      const review = document.createElement("p");
      review.className = "image-state";
      review.textContent = imageReviewText(image, state);
      item.append(review);
    }
  }
}

function createStepCard(stepNumber, instruction, state, image, label) {
  const item = document.createElement("li");
  item.className = "step-card";
  const text = document.createElement("div");
  text.className = "step-text";
  const number = document.createElement("span");
  number.className = "step-number";
  number.textContent = String(stepNumber);
  const description = document.createElement("p");
  description.textContent = instruction;
  const imageStatus = document.createElement("span");
  // The summary already counts unreviewed images. Reserve visible per-step
  // alerts for exceptions, while keeping the review state on each list item.
  imageStatus.className = state.status === "protected" && image?.privacyReview?.reasonCodes?.includes("manual_image_review")
    ? "step-image-status visually-hidden" : "step-image-status";
  imageStatus.textContent = label === "保存済み" ? "画像を端末に保存済み" : label;
  imageStatus.dataset.state = state.status;
  text.append(number, description, imageStatus);
  item.append(text);
  if (["ready", "protected"].includes(state.status) && image?.dataUrl) {
    appendStepPreview(item, image, state, stepNumber);
  } else if (state.status === "display_failed") {
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "もう一度読み込む";
    retry.setAttribute("aria-label", `手順 ${stepNumber} の画像をもう一度読み込む`);
    retry.addEventListener("click", () => {
      failedDisplayImages.delete(image.id);
      refreshDisplayedImages();
      liveSection.focus({ preventScroll: true });
    });
    item.append(retry);
  } else if (!["queued", "capturing", "none", "read_failed"].includes(state.status)) {
    const note = document.createElement("span");
    note.className = "image-state";
    note.textContent = imageReasonText(state.reason);
    item.append(note);
  }
  return item;
}

function renderLiveSteps(events = [], imageEntries = [], imageRefs = []) {
  const scrollAnchor = followLiveTail ? null : captureLiveScrollAnchor();
  const previousCount = liveSteps.children.length;
  setText(liveCount, String(events.length));
  const summary = events.length ? imageSummaryFor(events, imageEntries, imageRefs) : { full: "", priority: [] };
  if (liveImageSummary.textContent !== summary.full) {
    liveImageSummary.textContent = liveImagePriority.title = summary.full;
    liveImagePriority.replaceChildren(...summary.priority.map(label => {
      const item = document.createElement("span");
      item.textContent = label;
      return item;
    }));
  }
  liveImageSummary.hidden = events.length === 0;
  const images = new Map(imageEntries.map((entry) => [entry.eventId, entry]));
  // Keep unchanged screenshots and keyboard focus in place as the queue advances.
  for (const [index, event] of events.entries()) {
    const image = images.get(event.eventId);
    const state = imageStateFor(event, imageEntries, imageRefs);
    const label = imageStatusFor(event, imageEntries, imageRefs);
    const instruction = instructionFor(event);
    const key = JSON.stringify([event.eventId, instruction, state.status, state.reason, state.version, label, image?.id]);
    const previous = liveSteps.children[index];
    let item = previous;
    if (stepRenderKeys.get(previous) !== key) {
      item = createStepCard(index + 1, instruction, state, image, label);
      item.dataset.eventId = event.eventId || "";
      stepRenderKeys.set(item, key);
      if (previous) previous.replaceWith(item);
      else liveSteps.append(item);
      if (followLiveTail && index >= previousCount && index === events.length - 1) item.classList.add("is-arriving");
    }
    if (index === events.length - 1) {
      item.classList.add("is-current");
      item.setAttribute("aria-current", "step");
    } else if (item.hasAttribute("aria-current")) {
      item.classList.remove("is-current", "is-arriving");
      item.removeAttribute("aria-current");
    }
  }
  while (liveSteps.children.length > events.length) liveSteps.lastElementChild.remove();
  const current = events.at(-1);
  setText(liveCurrentStep, current ? `手順 ${events.length}：${instructionFor(current)}` : "");
  if (current) {
    const state = imageStateFor(current, imageEntries, imageRefs);
    const label = imageStatusFor(current, imageEntries, imageRefs);
    setText(liveCurrentStatus, state.status === "ready" ? "画像を保存済み"
      : state.status === "protected" ? "保存済み・要確認" : label);
    liveCurrentStatus.dataset.state = state.status;
  }
  updateLiveLatestVisibility();
  requestAnimationFrame(() => {
    if (followLiveTail) scrollLiveLatest({ behavior: "auto" });
    else restoreLiveScrollAnchor(scrollAnchor);
  });
}

function editorUrl(draftId) {
  return chrome.runtime.getURL(`editor/editor.html#${encodeURIComponent(draftId)}`);
}

function isEditorReadySender(sender, draftId) {
  try {
    const senderUrl = new URL(sender?.url || "");
    const expectedUrl = new URL(editorUrl(draftId));
    return senderUrl.origin === expectedUrl.origin && senderUrl.pathname === expectedUrl.pathname;
  } catch {
    return false;
  }
}

function waitForEditorReady(draftId) {
  if (!chrome.runtime?.onMessage?.addListener) return { promise: Promise.resolve(false), cancel() {} };
  let finishWait;
  const promise = new Promise((resolve) => {
    let settled = false;
    finishWait = (ready) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      chrome.runtime.onMessage.removeListener(listener);
      resolve(ready);
    };
    const listener = (message, sender) => {
      if (message?.type !== "editor:ready" || message.draftId !== draftId || message.ready !== true) return;
      if (!isEditorReadySender(sender, draftId)) return;
      finishWait(true);
    };
    const timeout = setTimeout(() => finishWait(false), EDITOR_READY_TIMEOUT_MS);
    chrome.runtime.onMessage.addListener(listener);
  });
  return {
    promise,
    cancel() { finishWait(false); }
  };
}

async function openDraftEditor(draftId, { waitForReady = false } = {}) {
  if (typeof draftId !== "string" || !draftId) throw new Error("下書きIDがありません");
  const readyWaiter = waitForReady ? waitForEditorReady(draftId) : null;
  try {
    const tab = await chrome.tabs.create({ url: editorUrl(draftId) });
    if (!waitForReady) return tab;
    if (!(await readyWaiter.promise)) throw new Error("EDITOR_NOT_READY");
    return tab;
  } catch (error) {
    readyWaiter?.cancel();
    throw error;
  }
}

async function closeSidePanel() {
  const currentWindow = await chrome.windows.getCurrent();
  const response = await send({ type: "capture:close-panel", windowId: currentWindow?.id });
  return response?.closed === true;
}

function captureIsIdle(state) {
  return state && (state.phase === null || state.phase === "idle")
    && !state.sessionId && !state.recording && !state.restorePending;
}

async function reopenDraft(draftId) {
  const mayClose = captureStateAvailable && captureIsIdle(currentCaptureState);
  await openDraftEditor(draftId, { waitForReady: mayClose });
  // A different window may have started recording while the editor was loading.
  if (!mayClose || !captureStateAvailable || !captureIsIdle(currentCaptureState)) return;
  const latest = await readCaptureStatus().catch(() => null);
  if (!captureIsIdle(latest)) return;
  if (!await closeSidePanel().catch(() => false)) {
    showStatus("編集画面を開きました。記録パネルは手動で閉じてください。", "success");
  }
}

// A blocked IndexedDB read must not stall the initial panel or a retry.
// Only the caller updates the UI, so late results cannot replace new data.
async function readPanelStore(read) {
  let timer;
  try {
    return await Promise.race([
      read(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("LOCAL_READ_TIMEOUT")), 4000); })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function readDraftSummaries() {
  // Keep only list metadata in memory, never the backing pixels of an edited image.
  return (await readPanelStore(() => draftStore.list())).map((draft) => ({
    id: draft.id, updatedAt: String(draft.updatedAt || ""), title: typeof draft.title === "string" ? draft.title.trim() : "", stepCount: draft.steps?.length || 0
  })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

const draftTime = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
});

// The search is local to this panel. During IME composition, polling must
// continue to use the committed query, not the unfinished text in the field.
let draftQuery = "";
function filterDrafts() {
  const terms = draftQuery.trim().split(/\s+/u).filter(Boolean);
  let matches = 0;
  for (const [i, card] of [...drafts.children].entries()) {
    const item = localDrafts[i];
    const name = (item.title || "無題の下書き").normalize("NFKC").toLowerCase();
    card.hidden = !terms.every(term => /^\d+手順$/.test(term)
      ? term === item.stepCount + "手順" : name.includes(term));
    if (!card.hidden) matches++;
  }
  const total = localDrafts.length;
  const filtered = terms.length > 0;
  setText(draftCount, filtered ? matches + " / " + total : String(total));
  setText(draftResult, filtered ? "検索結果 " + matches + "件" : "下書き " + total + "件");
  noDrafts.hidden = !filtered || matches > 0;
  clearSearch.hidden = !draftQuery;
}

function searchDrafts(value) {
  clearDraftError();
  draftQuery = value.normalize("NFKC").toLowerCase();
  filterDrafts();
  // This list can span many screens. Filtering from the bottom should show
  // the first match while leaving the keyboard and caret in the search field.
  if (Math.abs(draftSection.getBoundingClientRect().top) > 1) draftSection.scrollIntoView({ block: "start" });
}

jumpDrafts.addEventListener("click", () => {
  draftSection.scrollIntoView({ block: "start" });
  const target = draftFinder.hidden ? drafts.querySelector("button") : draftSearch;
  target?.focus({ preventScroll: true });
});
backToRecord.addEventListener("click", () => {
  // A receipt or an editor error can push the form below the first screen.
  const below = start.getBoundingClientRect().bottom + window.scrollY + 8 > window.innerHeight;
  if (draftSection.dataset.recovery === "true" || below) mode.scrollIntoView({ block: "center" });
  else window.scrollTo({ top: 0 });
  mode.focus({ preventScroll: true });
});
draftSearch.addEventListener("input", event => {
  if (!event.isComposing) searchDrafts(draftSearch.value);
});
draftSearch.addEventListener("compositionend", () => searchDrafts(draftSearch.value));
draftSearch.addEventListener("keydown", event => {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === "Escape" && draftSearch.value) {
    event.preventDefault();
    clearSearch.click();
  } else if (event.key === "ArrowDown" || event.key === "Enter") {
    event.preventDefault();
    drafts.querySelector("article:not([hidden]) button")?.focus();
  }
});
clearSearch.addEventListener("click", () => {
  draftSearch.value = "";
  draftSearch.focus({ preventScroll: true });
  searchDrafts("");
});

// A list choice is independent of the just-finished recording. Keep its
// feedback and retry on the same keyed card even when polling reorders it.
let failedDraftButton = null;
function clearDraftError() {
  failedDraftButton?.removeAttribute("aria-describedby");
  failedDraftButton = null;
  draftOpenError.hidden = true;
}

function showDraftError(button, message) {
  clearDraftError();
  if (button.getClientRects().length) {
    failedDraftButton = button;
    button.parentElement.append(draftOpenError);
    button.setAttribute("aria-describedby", "draftOpenError");
    draftOpenError.textContent = message;
  } else {
    draftSection.before(draftOpenError);
    draftOpenError.textContent = button.isConnected ? "選んだ下書きが検索結果にありません。検索し直してください。"
      : "選んだ下書きが一覧にありません。" + (draftSection.hidden ? "" : "別の下書きを選んでください。");
  }
  draftOpenError.hidden = false;
}

// Holding Enter must not activate the newly focused shortcut or reopen a tab.
for (const control of [finish, openRecording, drafts]) {
  control.addEventListener("keydown", event => {
    if (event.key === "Enter" && event.repeat && !event.isComposing) event.preventDefault();
  });
}

// Only track the active retry. Keep the button and the explanation together
// below the search bar, which can wrap or become sticky after a resize.
function keepDraftRetryVisible() {
  if (draftOpenError.hidden) return;
  if (document.activeElement === draftOpenError) draftOpenError.scrollIntoView({ block: "nearest" });
  if (!failedDraftButton || document.activeElement !== failedDraftButton) return;
  const toolbar = draftSection.querySelector(".draft-toolbar");
  const inset = getComputedStyle(toolbar).position === "sticky" ? toolbar.offsetHeight : 0;
  const top = failedDraftButton.getBoundingClientRect().top;
  const bottom = draftOpenError.getBoundingClientRect().bottom;
  if (top < inset + 8 || bottom > window.innerHeight - 8) {
    window.scrollBy({ top: Math.min(top - inset - 8, (top + bottom - inset - window.innerHeight) / 2) });
  }
}
window.addEventListener("resize", keepDraftRetryVisible);

function createDraftCard(id) {
  const card = document.createElement("article");
  card.className = "draft-card";
  card.dataset.draftId = id;
  const icon = document.createElement("span");
  icon.className = "draft-icon";
  icon.setAttribute("aria-hidden", "true");
  const content = document.createElement("div");
  const flag = document.createElement("span");
  flag.className = "draft-current";
  flag.textContent = "今回の記録";
  flag.hidden = true;
  content.append(flag, document.createElement("h3"), document.createElement("p"));
  const open = document.createElement("button");
  open.type = "button";
  open.dataset.draftId = id;
  open.textContent = "開く";
  open.addEventListener("click", () => withError(() => reopenDraft(id),
    "開けませんでした。下書きはこの端末に残っています。もう一度「開く」を押してください。", open, "開く…"));
  card.append(icon, content, open);
  return card;
}

let markedDraft = null;

function markDraft(card, current) {
  const [, content, open] = card.children;
  const [flag, title, detail] = content.children;
  flag.hidden = !current;
  card.dataset.current = String(current);
  open.setAttribute("aria-label", (current ? "今回の記録、" : "") + `「${title.textContent}」を開く（${detail.textContent}）`);
}

function syncRecordingReceipt() {
  const saved = !openRecording.hidden && !draftListUnavailable && localDrafts.find(item => item.id === finishedRecording?.id);
  recordReceipt.hidden = !saved;
  setText(receiptTitle, saved ? saved.title || "無題の下書き" : "");
  setText(receiptSteps, saved ? saved.stepCount + "手順" : "");
  const card = saved && [...drafts.children].find(item => item.dataset.draftId === saved.id);
  if (markedDraft === card) return;
  if (markedDraft) markDraft(markedDraft, false);
  if (card) markDraft(card, true);
  markedDraft = card;
}

function renderDrafts(items = []) {
  const previous = new Map([...drafts.children].map(card => [card.dataset.draftId, card]));
  // While a button is busy it may still be active in Chromium. Let withError
  // finish the retry, never move Enter to the next draft if this one disappears.
  const active = document.activeElement;
  const focused = active?.dataset?.draftId && !active.disabled ? active : null;
  const toolbarBottom = Math.max(0, draftFinder.getBoundingClientRect().bottom);
  const anchor = focused || (window.scrollY > 0 ? [...previous.values()].find(card => {
    const bounds = card.getBoundingClientRect();
    return !card.hidden && bounds.bottom > toolbarBottom && bounds.top < window.innerHeight;
  }) : null);
  const top = anchor?.getBoundingClientRect().top;
  draftSection.hidden = jumpDrafts.hidden = !items.length;
  setText(document.querySelector("#jumpCount"), String(items.length));
  // Keep the first one to three recent drafts one click away.
  draftFinder.hidden = items.length < 4 && !draftQuery && document.activeElement !== draftSearch;
  // The same title, length and displayed minute can occur when drafts are copied.
  // Number only indistinguishable rows. The stored id still decides which opens.
  const identical = new Map();
  for (const [index, draft] of items.entries()) {
    const card = previous.get(draft.id) || createDraftCard(draft.id);
    previous.delete(draft.id);
    const [, content] = card.children;
    const [, title, detail] = content.children;
    const updatedAt = Date.parse(draft.updatedAt);
    setText(title, draft.title || "無題の下書き");
    setText(detail, draft.stepCount + "手順" + (Number.isFinite(updatedAt) ? " · " + draftTime.format(updatedAt) : ""));
    const key = JSON.stringify([title.textContent, detail.textContent]);
    if (!identical.has(key)) identical.set(key, []);
    identical.get(key).push(card);
    if (!drafts.children[index]) drafts.append(card);
    else if (drafts.children[index] !== card) drafts.insertBefore(card, drafts.children[index]);
  }
  for (const group of identical.values()) {
    group.forEach((card, index) => {
      const detail = card.children[1].children[2];
      if (group.length > 1) setText(detail, detail.textContent + " · 同名 " + (index + 1) + "/" + group.length);
      markDraft(card, card === markedDraft);
    });
  }
  for (const removed of previous.values()) removed.remove();
  filterDrafts();
  if (failedDraftButton && !failedDraftButton.getClientRects().length) {
    const retryFocused = focused === failedDraftButton;
    showDraftError(failedDraftButton);
    if (retryFocused) return draftOpenError.focus();
  }
  // Another editor can reorder or rename a draft between polls. Keep the
  // focused button or the row being read at its existing screen position.
  if (anchor?.getClientRects().length) {
    focused?.focus({ preventScroll: true });
    window.scrollBy({ top: anchor.getBoundingClientRect().top - top });
  } else if (focused) {
    (draftSection.hidden ? mode : draftFinder.hidden ? drafts.querySelector("button") : draftSearch)?.focus();
  }
}

function syncDraftRecoveryPlacement(recovery = false) {
  const promote = recovery && !draftSection.hidden;
  draftSection.setAttribute?.("data-recovery", String(promote));
  if (promote && draftSection.previousElementSibling !== openRecording) openRecording.insertAdjacentElement?.("afterend", draftSection);
  else if (!promote && draftSection.previousElementSibling === openRecording) emptyState.insertAdjacentElement?.("beforebegin", draftSection);
}

function showCaptureGuidance(state, waitingForRestore, active) {
  // Polling must not collapse the pending status or blur a user reading it.
  if (operationInFlight && !statusOverride && !draftListUnavailable && !liveImagesUnavailable) return;
  if (statusOverride) return showStatus(statusOverride, "error");
  if (waitingForRestore && finishedRecording) return showStatus("記録は保存済みです。画面をもう一度復元してから続けてください。", "warning");
  if (waitingForRestore) return showStatus(state.finishFailed
    ? "記録の終了結果を確認できません。画面を元に戻してから、もう一度終了してください。"
    : "画面を元に戻せません。対象タブを確認して、もう一度復元してください。", "warning");
  if (outsideRecordingTab(state) && state.targetUnavailable) {
    return showStatus("「終了して編集」でここまでの手順を保存できます。");
  }
  if (state.phase === "reinjection_failed") return showStatus("ページ移動後に記録を再開できません。元のタブで再開するか、ここまでの手順を編集してください。", "warning");
  if (state.phase === "cancel_failed") return showStatus("キャンセルが完了していません。もう一度キャンセルしてください。", "error");
  if (state.phase === "finish_failed") return showStatus("記録の終了結果を確認できません。元のタブを開き、もう一度終了してください。", "error");
  if (liveImagesUnavailable) return showStatus("記録中の画像を読み込めませんでした。記録内容は変更していません。自動で再確認します。", "warning");
  if (state.captureLimitReached === "images") return showStatus("画像の保存上限100件に達しました。「終了して編集」で下書きを開いてください。", "warning");
  if (state.captureLimitReached === "steps") return showStatus("手順の上限200件に達しました。「終了して編集」で下書きを開いてください。", "warning");
  if (draftListUnavailable) return showStatus(active
    ? "保存済みの手順書一覧を更新できませんでした。記録中の手順を確認してください。"
    : "保存済みの手順書一覧を読み込めませんでした。端末の下書きは変更していません。自動で再確認します。", "warning");
  if (state.phase === "paused") return showStatus(outsideRecordingTab(state)
    ? "戻ってから「再開」を押してください。" : "記録を始めたタブで「再開」を押してください。");
  if (!active && finishedRecording) return showStatus(finishedRecording.message, finishedRecording.tone, true);
  // A partial recording needs attention even after the next status poll.
  if (!active && (status.getAttribute?.("data-tone") === "success" || status.getAttribute?.("data-saved") === "true")) return;
  showStatus(active ? "画像は未加工です。個人情報の写り込みを確認してください。" : "");
}

function renderStatus(state = {}, imageEntries = []) {
  if (start.getAttribute?.("aria-busy") === "true" && state.phase === "starting") return;
  const outside = outsideRecordingTab(state);
  if (statusOverride === RETURN_FAILED && (!outside || state.targetUnavailable || state.sessionId !== liveSessionId)) statusOverride = "";
  currentCaptureState = state;
  captureStateAvailable = true;
  const waitingForRestore = Boolean(state.restorePending || state.phase === "starting" || state.phase === "restore_pending");
  const statePhase = waitingForRestore ? "restore_pending" : state.phase || "idle";
  if (statePhase !== "idle" && (!waitingForRestore || state.sessionId !== finishedRecording?.id)) {
    if (finishedRecording) statusOverride = "";
    finishedRecording = null;
  }
  const startFailed = Object.values(START_FAILURES).includes(statusOverride);
  if (startFailed && statePhase !== "idle") statusOverride = "";
  const phase = statePhase === "idle" && statusOverride
    ? startFailed ? "start_failed"
      : statusOverride.includes("編集画面") ? "editor_failed" : "action_failed"
    : statePhase;
  const starting = phase === "idle" && start.getAttribute?.("aria-busy") === "true";
  const saved = phase === "idle" && Boolean(finishedRecording);
  setText(recordingState, starting ? "開始中" : saved ? "下書き保存済み" : ({
    start_failed: "開始できません", editor_failed: "編集待ち", action_failed: "要確認",
    recording: outside ? (state.targetUnavailable ? "記録先が不明です" : "別タブを記録中") : "操作を記録中",
    paused: "一時停止中", finish_failed: "終了を再試行",
    reinjection_failed: "再開が必要です", cancel_failed: "取消を再試行", restore_pending: "復元が必要です"
  })[phase] || "準備完了");
  recordingState.setAttribute?.("data-phase", starting ? "starting" : phase);
  start.setAttribute?.("aria-describedby", phase === "start_failed" ? "status privacy privacyNote" : "privacy privacyNote");
  setText(liveTitle, state.phase === "recording" && !state.targetUnavailable ? "記録中の手順" : "ここまでの手順");
  setText(liveProgressLabel, state.phase === "recording" ? "現在の手順" : "最後に記録した手順");
  if (!operationInFlight) {
    setText(cancel, state.phase === "cancel_failed" ? "もう一度キャンセル" : "破棄");
    cancel.setAttribute?.("aria-haspopup", state.phase === "cancel_failed" ? "false" : "dialog");
  }
  if ((state.sessionId ?? null) !== liveSessionId) {
    clearDraftError();
    if (discardDialog.open) discardDialog.close("keep");
    coverSessionId = null;
    liveSessionId = state.sessionId ?? null;
    followLiveTail = true;
    programmaticFollowPending = false;
    failedDisplayImages.clear();
    liveSteps.replaceChildren();
    lastLiveKey = "";
    // A previous filter must never hide a newly recorded draft on recovery.
    if (state.sessionId && draftQuery) {
      draftQuery = draftSearch.value = "";
      filterDrafts();
    }
  }
  const active = ["recording", "paused", "finish_failed", "reinjection_failed", "cancel_failed"].includes(state.phase);
  if (state.mode) {
    mode.value = state.mode;
    const size = state.startViewport;
    const dimensions = size && Number.isSafeInteger(size.width) && Number.isSafeInteger(size.height)
      ? ` ${size.width} × ${size.height}` : "";
    setText(modeBadge, (MODE_LABELS[state.mode] || state.mode) + dimensions);
    modeBadge.title = dimensions ? `記録開始時のページサイズ${dimensions} px` : "";
  }
  startSection.hidden = active || waitingForRestore;
  liveSection.hidden = !active;
  liveProgress.hidden = !active;
  // A live recorder must remain stoppable even if restoration is also pending.
  finish.hidden = !active || state.phase === "cancel_failed" || (waitingForRestore && state.phase !== "recording");
  pause.hidden = state.phase !== "recording" || waitingForRestore;
  resume.hidden = !["paused", "reinjection_failed"].includes(state.phase) || Boolean(state.captureLimitReached) || waitingForRestore;
  cancel.hidden = !active && !waitingForRestore;
  restore.hidden = !waitingForRestore;
  syncControlAvailability();
  syncDraftRecoveryPlacement(phase === "editor_failed" && openRecording.hidden);
  emptyState.hidden = active || waitingForRestore || Boolean(state.hasDrafts) || draftListUnavailable || Boolean(finishedRecording);
  const liveKey = JSON.stringify({
    readUnavailable: liveImagesUnavailable,
    events: state.events || [],
    imageRefs: state.stepImageRefs || [],
    images: imageEntries.map(({ eventId, id, status, version, dataUrl }) => [eventId, id, status, version, Boolean(dataUrl)])
  });
  if (liveKey !== lastLiveKey) {
    lastLiveKey = liveKey;
    renderLiveSteps(state.events || [], imageEntries, state.stepImageRefs || []);
  }
  if (!state.events?.length) {
    setText(liveDescription, state.captureLimitReached ? "ここまでの記録を手順書にできます。"
      : state.phase === "recording" ? "記録タブでのクリックや入力が手順になります。"
      : state.phase === "paused" ? "再開すると、この続きから記録します。"
        : state.phase === "cancel_failed" ? "キャンセルを再試行してください。"
          : state.phase === "finish_failed" ? "終了をもう一度お試しください。"
            : "再開または終了を選んでください。");
    if (!eligibleCoverSession()) setText(liveCurrentStatus, state.phase === "recording" && !outside ? "操作を待っています" : "手順はまだありません");
    liveCurrentStatus.dataset.state = "queued";
  }
  showCaptureGuidance(state, waitingForRestore, active);
  if (retryStartAfterStatus && !operationInFlight) {
    retryStartAfterStatus = false;
    if (phase === "start_failed" && !start.disabled && document.activeElement === status && document.hasFocus()) {
      start.focus({ preventScroll: true });
      start.scrollIntoView({ block: "nearest" });
    }
  }
}

function finishFailureMessage(state, statusAvailable, draftsState) {
  const unknownMessage = !draftsState?.available
    ? "記録終了の結果を確認できませんでした。下書き一覧を表示できませんでした。もう一度この画面を開いて確認してください。"
    : draftsState.count === 0
      ? "記録終了の結果を確認できませんでした。下書きが見つかりませんでした。対象タブの状態を確認してから、もう一度お試しください。"
      : "記録終了の結果を確認できませんでした。今回の記録が保存されたか確認できません。下書き一覧を確認してください。";
  if (!statusAvailable) return unknownMessage;
  if (state?.restorePending || state?.phase === "starting" || state?.phase === "restore_pending") {
    return "画面を元に戻せませんでした。復元情報は残っています。先に復元してください。";
  }
  if (state?.phase === "finish_failed") {
    return "記録を終了できませんでした。結果を確認できません。対象タブを開いて、もう一度終了してください。";
  }
  if (["recording", "paused", "reinjection_failed"].includes(state?.phase)) {
    return "記録を終了できませんでした。結果を確認できません。対象タブの状態を確認して、もう一度終了してください。";
  }
  return unknownMessage;
}

function savedDraftOpenMessage(draftsState) {
  if (!draftsState.available) return "記録は保存しましたが、編集画面と下書き一覧を表示できませんでした。下のボタンでも開けない場合は、もう一度この画面を開いて確認してください。";
  if (openRecording.hidden) return "記録は保存しましたが、編集画面を開けませんでした。この下書きが一覧にありません。もう一度この画面を開いて確認してください。";
  return "記録は保存しましたが、編集画面を開けませんでした。もう一度開いてください。";
}

let refreshInFlight = null;
async function refresh(forceDraftPoll = false) {
  if (refreshInFlight) {
    const inFlight = refreshInFlight;
    try {
      await inFlight;
    } catch (error) {
      if (!forceDraftPoll) throw error;
    }
    if (refreshInFlight === inFlight) refreshInFlight = null;
    return forceDraftPoll ? refresh(true) : undefined;
  }
  const operation = (async () => {
    let state;
    try {
      state = await readCaptureStatus();
      if (!state || typeof state !== "object" || Array.isArray(state)) throw new Error("INVALID_CAPTURE_STATUS");
    } catch {
      captureStateAvailable = false;
      syncControlAvailability();
      setText(recordingState, "状態を確認できません");
      recordingState.setAttribute?.("data-phase", "unavailable");
      showStatus("記録の状態を確認できませんでした。記録内容は変更していません。自動で再確認します。", "error");
      const error = new Error("CAPTURE_STATUS_UNAVAILABLE");
      error.captureStatusUnavailable = true;
      throw error;
    }
    const nextStatusKey = JSON.stringify({
      sessionId: state.sessionId,
      phase: state.phase,
      captureLimitReached: state.captureLimitReached || null,
      events: (state.events || []).map(({ eventId, at }) => [eventId, at]),
      stepImageRefs: state.stepImageRefs || []
    });
    const statusChanged = nextStatusKey !== lastStatusKey;
    // list() reads the complete local drafts, including their images. Don't
    // repeatedly copy these bytes when the timeline replaces the draft list.
    const showingDrafts = (!state.phase || state.phase === "idle") && !state.restorePending;
    const shouldPollDrafts = forceDraftPoll || draftListUnavailable || (showingDrafts &&
      (state.phase !== currentCaptureState.phase || Date.now() - lastDraftPollAt >= DRAFT_POLL_INTERVAL_MS));
    // Local list failures must not turn an acknowledged recording action into
    // a false failure. Preserve cached data and retry only the unavailable read.
    let nextDrafts = localDrafts;
    if (shouldPollDrafts) {
      try {
        nextDrafts = await readDraftSummaries();
        draftListUnavailable = false;
      } catch {
        draftListUnavailable = true;
      }
    }
    if (statusChanged || liveImagesUnavailable) {
      try {
        liveImages = state.sessionId ? await readPanelStore(() => captureLiveStore.list(state.sessionId)) : [];
        liveImagesUnavailable = false;
        lastStatusKey = nextStatusKey;
      } catch {
        liveImagesUnavailable = true;
        if (state.sessionId !== liveSessionId) liveImages = [];
      }
    }
    if (shouldPollDrafts && !draftListUnavailable) {
      lastDraftPollAt = Date.now();
      const nextDraftKey = JSON.stringify(nextDrafts);
      if (nextDraftKey !== lastDraftKey) {
        localDrafts = nextDrafts;
        lastDraftKey = nextDraftKey;
        renderDrafts(localDrafts);
      }
    }
    renderStatus({ ...state, hasDrafts: localDrafts.length > 0 }, liveImages);
  })();
  refreshInFlight = operation;
  try {
    return await operation;
  } finally {
    if (refreshInFlight === operation) refreshInFlight = null;
  }
}

async function refreshDraftsOnly() {
  try {
    const nextDrafts = await readDraftSummaries();
    lastDraftPollAt = Date.now();
    localDrafts = nextDrafts;
    lastDraftKey = JSON.stringify(nextDrafts);
    renderDrafts(localDrafts);
    draftListUnavailable = false;
    return { available: true, count: nextDrafts.length };
  } catch {
    draftListUnavailable = true;
    return { available: false, count: 0 };
  }
}

async function showFinishFailureOutcome() {
  let current = {};
  let statusAvailable = true;
  try {
    current = await readCaptureStatus();
    if (!current || typeof current !== "object" || Array.isArray(current)) throw new Error("INVALID_CAPTURE_STATUS");
  } catch {
    statusAvailable = false;
  }
  const draftsState = await refreshDraftsOnly();
  statusOverride = finishFailureMessage(current, statusAvailable, draftsState);
  if (statusAvailable) renderStatus({ ...current, hasDrafts: localDrafts.length > 0 }, liveImages);
  else {
    captureStateAvailable = false;
    finish.hidden = true;
    syncControlAvailability();
  }
  showStatus(statusOverride, "error");
}

function eligibleCoverSession() {
  const state = currentCaptureState;
  return captureStateAvailable && state.phase === "recording" && !state.restorePending
    && !outsideRecordingTab(state)
    && !state.paused && !state.finishFailed && !state.reinjectionFailed && !state.captureLimitReached
    && Array.isArray(state.events) && state.events.length === 0 && typeof state.sessionId === "string"
    && state.sessionId ? (state.coverSessionId ?? state.sessionId) : null;
}

function syncCoverChoice() {
  const eligible = eligibleCoverSession();
  // The panel can retain its active element while focus is in the recorded page.
  const hadFocus = document.activeElement === saveCover && document.hasFocus();
  if (coverSessionId !== eligible) coverSessionId = null;
  coverOption.hidden = !eligible;
  saveCover.checked = Boolean(coverSessionId);
  saveCover.disabled = !eligible || operationInFlight;
  if (eligible) setText(liveCurrentStatus, saveCover.checked ? "今終えると1枚撮影" : "今終えると画像なし");
  emptyDraftHint.hidden = !captureStateAvailable || finish.hidden || currentCaptureState.events?.length !== 0;
  setText(emptyDraftHint, saveCover.checked
    ? "終了時に表示中の画面を未加工で保存します。個人情報の写り込みにご注意ください。"
    : currentCaptureState.phase === "finish_failed"
      ? "再試行時は画面を撮影しません。手順は後から追加できます。"
      : "このまま終了すると、画像のない下書きが開きます。手順は後から追加できます。");
  if (hadFocus && !eligible && !operationInFlight) {
    const next = [returnToTab, pause, resume, restore, finish, start].find((button) => !button.hidden && !button.disabled && button.getClientRects?.().length);
    (next || status).focus?.();
  }
}

saveCover.addEventListener("change", () => {
  coverSessionId = !saveCover.disabled && saveCover.checked ? eligibleCoverSession() : null;
  syncCoverChoice();
});

function syncControlAvailability() {
  const active = ["recording", "paused", "finish_failed", "reinjection_failed", "cancel_failed"].includes(currentCaptureState.phase);
  const unavailable = Boolean(currentCaptureState.restorePending || ["starting", "restore_pending"].includes(currentCaptureState.phase));
  for (const button of [start, pause, finish, resume, cancel, restore]) button.disabled = operationInFlight || !captureStateAvailable;
  start.disabled = operationInFlight || active || unavailable || !captureStateAvailable;
  mode.disabled = start.disabled;
  // Only the finish reply identifies this recording. Sorting, filtering or
  // reopening the panel must never turn an unrelated latest draft into it.
  openRecording.hidden = !finishedRecording || active || unavailable ||
    (!draftListUnavailable && !localDrafts.some(item => item.id === finishedRecording.id));
  openRecording.disabled = operationInFlight;
  syncRecordingReceipt();
  setText(heading, openRecording.hidden || recordingState.getAttribute?.("data-phase") === "start_failed" ? "操作を記録" : "記録完了");
  if (!operationInFlight) setText(start, openRecording.hidden ? "記録を開始" : "新しい記録を開始");
  const outside = outsideRecordingTab(currentCaptureState);
  const missing = currentCaptureState.targetUnavailable;
  targetNotice.hidden = !captureStateAvailable || !outside;
  returnToTab.hidden = targetNotice.hidden || Boolean(missing) || panelWindowId === undefined;
  returnToTab.disabled = operationInFlight || returnToTab.hidden || !liveSessionId;
  if (outside) {
    resume.disabled = true;
    setText(targetMessage, missing ? "記録タブが見つかりません。"
      : currentCaptureState.phase === "recording" ? "このタブの操作は記録されません。" : "このタブでは再開できません。");
    if (!operationInFlight) setText(returnToTab, currentCaptureState.targetInOtherWindow ? "別ウィンドウの記録タブに戻る" : "記録タブに戻る");
  }
  syncCoverChoice();
}

async function withError(action, fallback, button, pendingLabel) {
  if (operationInFlight) return;
  clearDraftError();
  const fromList = Boolean(button?.dataset?.draftId);
  operationInFlight = true;
  const actionSessionId = liveSessionId;
  const switchingWindow = button === returnToTab && currentCaptureState.targetInOtherWindow;
  const originalLabel = button?.textContent;
  const hadFocus = document.activeElement === button;
  if (button) {
    button.disabled = true;
    button.textContent = pendingLabel;
    button.setAttribute?.("aria-busy", "true");
  }
  syncControlAvailability();
  if (!fromList) {
    statusOverride = "";
    showStatus(pendingLabel);
  }
  try { await action(); }
  catch (error) {
    if (!error?.captureStatusUnavailable) {
      // These replies precede all session changes. Keep them through a
      // failed status poll, without waiting on a blocked list for a retry.
      if (button === start && ["CAPTURE_STORAGE_UNAVAILABLE", "CAPTURE_TARGET_CHANGED"].includes(error?.message)) {
        if (!startSection.hidden) statusOverride = error.message === "CAPTURE_STORAGE_UNAVAILABLE" ? START_FAILURES.storage : START_FAILURES.changed;
        return;
      }
      // The worker may have saved the new phase before its reply was lost.
      // Show recovered controls and guidance, never an error for a completed action.
      const refreshed = await refresh(true).then(() => true, () => false);
      const phase = currentCaptureState.phase;
      if (fromList) {
        if (liveSection.hidden) showDraftError(button, refreshed && !draftListUnavailable ? fallback
          : "編集画面を開けませんでした。この下書きをもう一度開いてください。");
        return;
      }
      const recovered = button === start && startSection.hidden
        || button === pause && phase === "paused"
        || button === resume && (phase === "recording" || outsideRecordingTab(currentCaptureState))
        || button === returnToTab && (returnToTab.hidden || liveSessionId !== actionSessionId)
        || button === openRecording && !finishedRecording
        || button === cancel && phase === "cancel_failed";
      if (captureStateAvailable && !recovered) {
        if (button === start && error?.message === "RESPONSIVE_VIEWPORT_UNAVAILABLE") statusOverride = START_FAILURES.resize;
        else if (button === start && error?.message === "NO_ACTIVE_TAB") statusOverride = START_FAILURES.missingTab;
        else statusOverride = fallback;
      }
    }
  } finally {
    operationInFlight = false;
    if (button) {
      button.disabled = false;
      button.textContent = originalLabel;
      button.removeAttribute?.("aria-busy");
    }
    syncControlAvailability();
    if (!fromList && captureStateAvailable && (status.textContent === pendingLabel || statusOverride)) renderStatus(currentCaptureState, liveImages);
    const focusUnclaimed = !document.activeElement || document.activeElement === document.body || document.activeElement === button;
    if (hadFocus && focusUnclaimed && button === start && !captureStateAvailable && statusOverride) {
      // The start button is still disabled. Hold the keyboard position only
      // while the user stays on this status and until the next known phase.
      retryStartAfterStatus = true;
      status.focus?.();
    } else if (hadFocus && focusUnclaimed && fromList) {
      if (!liveSection.hidden) liveSection.focus();
      else if (button.getClientRects().length) {
        button.focus({ preventScroll: true });
        keepDraftRetryVisible();
      } else if (!draftOpenError.hidden) draftOpenError.focus();
    } else if (hadFocus && focusUnclaimed && button === openRecording && statusOverride) {
      status.focus?.();
    } else if (hadFocus && focusUnclaimed && (!switchingWindow || statusOverride)) {
      const target = !button.hidden && !button.disabled && button.getClientRects?.().length
        ? button : [returnToTab, pause, resume, restore, openRecording, start, finish].find((candidate) => !candidate.hidden && !candidate.disabled && candidate.getClientRects?.().length);
      target?.focus({ preventScroll: target !== openRecording });
      if (target === start) start.scrollIntoView({ block: "nearest" });
    }
  }
}

openRecording.addEventListener("click", () => {
  if (!finishedRecording || openRecording.hidden) return;
  const { id } = finishedRecording;
  return withError(() => reopenDraft(id),
    "編集画面を開けませんでした。下書きは端末に保存済みです。もう一度開いてください。",
    openRecording, "下書きを開いています…");
});

start.addEventListener("click", () => withError(async () => {
  setText(recordingState, "開始中");
  recordingState.setAttribute?.("data-phase", "starting");
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!Number.isSafeInteger(tab?.id) || tab.id < 0) throw new Error("NO_ACTIVE_TAB");
  await send({ type: "capture:start", tabId: tab.id, mode: mode.value });
  statusOverride = "";
  await refresh(true);
}, START_FAILURES.unavailable, start, "記録を開始しています…"));

finish.addEventListener("click", async () => {
  if (finishInFlight || operationInFlight) return;
  finishInFlight = true;
  operationInFlight = true;
  const originalLabel = finish.textContent;
  const hadFocus = document.activeElement === finish;
  const sessionId = liveSessionId;
  statusOverride = "";
  finish.textContent = "保存中…";
  finish.setAttribute?.("aria-busy", "true");
  syncControlAvailability();
  showStatus("記録を端末に保存しています。編集画面が開くまでお待ちください。");
  try {
    const result = await send({
      type: "capture:finish",
      sessionId: sessionId ?? undefined,
      ...(coverSessionId && coverSessionId === eligibleCoverSession() ? { coverSessionId } : {})
    });
    if (typeof result?.draftId !== "string" || !result.draftId.trim()) {
      await showFinishFailureOutcome();
      return;
    }
    let editorOpenError = null;
    let sidePanelClosed = false;
    try {
      await openDraftEditor(result.draftId, { waitForReady: true });
    } catch (error) {
      editorOpenError = error;
    }
    if (!editorOpenError && !result.restorePending) sidePanelClosed = await closeSidePanel().catch(() => false);
    let refreshError = null;
    try {
      await refresh(true);
    } catch (error) {
      refreshError = error;
    }
    const draftsState = refreshError
      ? await refreshDraftsOnly()
      : { available: !draftListUnavailable, count: localDrafts.length };
    // Another window may have started a recording while the editor loaded.
    if (!refreshError && liveSessionId && liveSessionId !== sessionId && liveSessionId !== result.draftId) return;
    let message = result.missingImageCount
      ? `${result.imageCount || 0}件の画像を保存しました。${result.missingImageCount}件は画像を記録できませんでした。`
      : result.imageCount ? "画像付きの手順を保存しました。" : "下書きを端末に保存しました。";
    if (result.reviewImageCount) message += `編集画面で${result.reviewImageCount}件の画像を確認してください。`;
    else if (!editorOpenError && !sidePanelClosed) message += "編集画面を開きました。";
    if (refreshError) message += "下書き一覧の更新は次回表示時に確認してください。";
    finishedRecording = { id: result.draftId, message, tone: result.missingImageCount || refreshError ? "warning" : "success" };
    renderStatus({
      phase: result.restorePending ? "restore_pending" : null,
      restorePending: Boolean(result.restorePending),
      hasDrafts: localDrafts.length > 0,
      events: [],
      stepImageRefs: [],
      sessionId: result.restorePending ? result.draftId : null
    }, []);
    statusOverride = "";
    if (result.restorePending) {
      restore.hidden = false;
      showStatus("記録は保存済みです。画面をもう一度復元してから続けてください。", "warning");
    } else if (editorOpenError) {
      statusOverride = savedDraftOpenMessage(draftsState);
      recordingState.textContent = "編集待ち";
      recordingState.setAttribute?.("data-phase", "editor_failed");
      showStatus(statusOverride, "error");
      syncDraftRecoveryPlacement(openRecording.hidden);
    } else {
      showStatus(message, finishedRecording.tone, true);
    }
  } catch {
    await showFinishFailureOutcome();
  } finally {
    finishInFlight = false;
    operationInFlight = false;
    coverSessionId = null;
    finish.textContent = originalLabel;
    finish.removeAttribute?.("aria-busy");
    syncControlAvailability();
    const focusUnclaimed = !document.activeElement || document.activeElement === document.body || document.activeElement === finish;
    if (hadFocus && focusUnclaimed) {
      if (liveSessionId && liveSessionId !== sessionId && !liveSection.hidden) liveSection.focus({ preventScroll: true });
      else if (!finish.hidden && !finish.disabled) finish.focus({ preventScroll: true });
      else if (statusOverride.includes("編集画面を開けません")) status.focus?.();
      else [restore, openRecording, jumpDrafts, start, resume, pause].find((target) => !target.hidden && !target.disabled && target.getClientRects?.().length)?.focus();
    }
  }
});

pause.addEventListener("click", () => withError(async () => {
  await send({ type: "capture:pause" });
  statusOverride = "";
  await refresh(true);
}, "一時停止の結果を確認できません。記録を始めたタブに戻って状態を確認してください。", pause, "停止中…"));

resume.addEventListener("click", () => withError(async () => {
  const sessionId = liveSessionId;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await send({ type: "capture:resume", tabId: tab?.id, sessionId });
  statusOverride = "";
  await refresh(true);
}, "記録を再開できませんでした。記録を始めたタブに戻って、もう一度お試しください。", resume, "再開中…"));

async function refreshRecordingTarget() {
  if (refreshInFlight) await refreshInFlight.catch(() => undefined);
  await refresh();
}

chrome.tabs?.onActivated?.addListener(({ windowId }) => {
  if (windowId !== panelWindowId || !liveSessionId || operationInFlight) return;
  coverSessionId = null;
  syncCoverChoice();
  void refreshRecordingTarget().catch(() => undefined);
});

returnToTab.addEventListener("click", () => {
  if (returnToTab.hidden || returnToTab.disabled || !outsideRecordingTab(currentCaptureState)) return;
  const request = {
    type: "capture:return-to-tab", sessionId: liveSessionId, windowId: panelWindowId,
    ...(currentCaptureState.targetInOtherWindow === true ? { allowWindowSwitch: true } : {})
  };
  return withError(async () => {
    await send(request);
    await refreshRecordingTarget();
  }, RETURN_FAILED, returnToTab, "戻っています…");
});

function discardRecording(sessionId) {
  return withError(async () => {
    await send({ type: "capture:cancel", sessionId });
    await refresh(true);
    showStatus("記録を破棄しました。保存済みの下書きは残っています。", "success");
  }, "破棄の結果を確認できません。現在の記録を確認してください。", cancel, "破棄中…");
}

cancel.addEventListener("click", () => {
  if (operationInFlight || !captureStateAvailable || discardDialog.open) return;
  const sessionId = liveSessionId;
  if (currentCaptureState.phase === "cancel_failed") return discardRecording(sessionId);
  discardDialog.returnValue = "keep";
  discardDialog.addEventListener("close", () => {
    if (discardDialog.returnValue === "discard" && captureStateAvailable && sessionId === liveSessionId) {
      void discardRecording(sessionId);
    }
  }, { once: true });
  discardDialog.showModal();
});

restore.addEventListener("click", () => withError(async () => {
  await send({ type: "capture:restore" });
  statusOverride = "";
  await refresh(true);
}, "画面を復元できませんでした。復元情報は残っています。", restore, "画面を復元しています…"));

let finishInFlight = false;
let finishedRecording = null;
let operationInFlight = false;
let currentCaptureState = {};
let captureStateAvailable = false;
let retryStartAfterStatus = false;
let draftListUnavailable = false;
let liveImagesUnavailable = false;
let refreshTimer;
let lastStatusKey = "";
let lastDraftKey = null;
let lastDraftPollAt = 0;
let lastLiveKey = "";
let statusOverride = "";
let liveImages = [];
let localDrafts = [];
let liveSessionId = null;
let panelWindowId;
let coverSessionId = null;
let followLiveTail = true;
let readingSince = null;
let programmaticFollowPending = false;

function updateLiveTailPosition() {
  if (programmaticFollowPending) {
    if (isLiveTailVisible()) programmaticFollowPending = false;
    else return;
  }
  if (!liveSection.hidden) followLiveTail = isLiveTailVisible();
  updateLiveLatestVisibility();
}

liveLatest.addEventListener("click", () => {
  scrollLiveLatest();
  liveSection.focus({ preventScroll: true });
});
window.addEventListener("scroll", updateLiveTailPosition, { passive: true });
liveSection.addEventListener("scroll", updateLiveTailPosition, { passive: true });
for (const surface of [window, liveSection]) {
  surface.addEventListener("scrollend", () => {
    if (!programmaticFollowPending) return;
    programmaticFollowPending = false;
    updateLiveTailPosition();
  }, { passive: true });
}
for (const eventName of ["wheel", "touchstart", "pointerdown", "keydown"]) {
  window.addEventListener(eventName, () => {
    programmaticFollowPending = false;
    updateLiveTailPosition();
  }, { passive: eventName !== "keydown" });
}

async function startPolling() {
  await refresh().catch(() => undefined);
  const poll = async () => {
    await refresh().catch(() => undefined);
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(poll, liveSection.hidden ? 1800 : 700);
  };
  refreshTimer = setTimeout(poll, 700);
}

void startPolling();
