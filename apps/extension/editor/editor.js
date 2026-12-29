import { createManualPreview } from "./manual-preview.js";
import { createStepCleanup, createDraftCopy, isResultStep, wasManuallyReviewed } from "./step-cleanup.js";
import { createWritingReview } from "./writing-review.js";
import { createReaderZoom, paintReaderImage } from "./reader-zoom.js";
import { validPracticeRectangles } from "./reader-practice.js";
import { icon } from "./editor-icons.js";
import { createStepFinder } from "./step-finder.js";
import { protectReviewInput } from "./review-input.js";
import { createStepList, renderFrameLinks } from "./step-list.js";
import { addStep, deleteStep, moveStep, updateStepInstruction } from "./draft-model.js";
import { createImageEditor } from "./image-editor.js";
import { drawScreenshot } from "./image-renderer.js";
import { createSyntheticPerson, syntheticPersonForReplacementAnnotations } from "./personal-info-replacement.js";
import { normalizeUploadedImage, assertImageCapacity, assertImageDimensions, dataUrlBytes, MAX_IMAGE_BYTES, ACCEPTED_IMAGE_TYPES } from "./image-import.js";
import { buildContinueUrl, canonicalDraftJson, createHandoffAttemptId, createHandoffMetadata, findRecoverableHandoff, previousResultOnly, fingerprintDraft, HANDOFF_TTL_MINUTES, handoffReadyStorageKey, handoffStorageKey, pruneExpiredHandoffs, resumeCompletedOfficeStartup, saveHandoffMetadata, validOfficeFormat, withHandoffDraftLock, withHandoffReadyLock } from "./handoff.js";
import { getOnboardingOrigin } from "../onboarding-config.js";
import { draftStore } from "../storage/draft-store.js";
import { normalizeOfficeManual } from "../export/office-export.js";
import { captureOfficeDraft } from "./office-snapshot.js";

const requestedDraft = () => location.hash.slice(1);
const main = document.querySelector("main");
const controls = document.querySelector("#editorControls");
const opening = document.querySelector("#editorLoading");
const retryOpen = document.querySelector("#retryOpen");
const openStatus = document.querySelector("#openDraftStatus");
retryOpen.addEventListener("click", () => location.reload());
const slowOpen = setTimeout(() => {
  openStatus.textContent = "時間がかかっています。このまま待つこともできます。";
  retryOpen.hidden = false;
}, 5000);
// Navigation to another fragment can reuse this document while IndexedDB is
// still reading. Never attach a result to a different draft's URL.
let requestedId, loaded;
do {
  requestedId = requestedDraft();
  loaded = await draftStore.get(requestedId).then(draft => ({ draft, failed: false }), () => ({ draft: null, failed: true }));
} while (requestedId !== requestedDraft());
clearTimeout(slowOpen);
const id = requestedId;
const draft = loaded.draft;
if (!draft) {
  // A failed read must not create or save an empty replacement.
  controls.remove();
  main.className = "editor-unavailable";
  opening.removeAttribute("id");
  const heading = document.querySelector("#openDraftTitle");
  heading.textContent = loaded.failed ? "下書きを読み込めませんでした" : "下書きが見つかりません";
  openStatus.textContent = loaded.failed
    ? "端末の保存領域を読み込めませんでした。下書きは上書きしていません。時間をおいて、もう一度読み込んでください。"
    : "このリンクの下書きを確認できません。拡張機能の「この端末の下書き」から、開きたい手順書を選び直してください。";
  retryOpen.hidden = false;
  heading.focus();
  // Keep the panel action tied to this editor tab, even if the user moves it.
  if (!loaded.failed && globalThis.chrome?.sidePanel?.open && chrome.tabs?.getCurrent) {
    void chrome.tabs.getCurrent().then(tab => {
      if (!Number.isInteger(tab?.id) || tab.id < 0) return;
      const showDrafts = document.querySelector("#openDrafts");
      showDrafts.hidden = false;
      retryOpen.classList.add("secondary");
      showDrafts.addEventListener("click", async () => {
        try {
          await chrome.sidePanel.open({ tabId: tab.id });
          openStatus.textContent = "「この端末の下書き」から、開きたい手順書を選んでください。";
        } catch {
          openStatus.textContent = "一覧を開けませんでした。ブラウザーの拡張機能から「めっちゃマニュアル」を開き、「この端末の下書き」を確認してください。";
        }
      });
    }).catch(() => { /* The manual route through the extension remains available. */ });
  }
  window.addEventListener("hashchange", () => { if (requestedDraft() !== id) location.reload(); });
} else {
  // The form stays inert in a template until its data is available. Mount it
  // before measuring the restored selection, in the same task as filling it.
  main.classList.remove("editor-opening");
  main.replaceChildren(controls.content);
  controls.remove();

const title = document.querySelector("#title");
const description = document.querySelector("#description");
const steps = document.querySelector("#steps");
const detail = document.querySelector("#detail");
protectReviewInput(detail);
const status = document.querySelector("#status");
const addStepButton = document.querySelector("#addStep");
const outputGate = document.querySelector("#outputGate");
const cancelOutput = document.querySelector("#cancelOutput");
const startRegistration = document.querySelector("#startRegistration");
const startShare = document.querySelector("#startShare");
const defaultShareLabel = startShare.textContent;
const activateHandoff = document.querySelector("#activateHandoff");
const gateStatus = document.querySelector("#gateStatus");
const exportPdf = document.querySelector("#exportPdf");
const outputNote = outputGate.querySelector(".local-note");
const defaultOutputNote = outputNote.textContent;
const exportWord = document.querySelector("#exportWord");
const exportPowerPoint = document.querySelector("#exportPowerPoint");
const officeExportStatus = document.querySelector("#officeExportStatus");
const saveState = document.querySelector("#saveState");
const cloudSaveState = document.querySelector("#cloudSaveState");
let cloudStateVersion = 0;
const cloudReferenceKey = "meccha-manual:cloud-ref:" + id;
const officeIntentKey = "meccha-manual:office-intent:" + id;
const handoffProgress = document.querySelector("#handoffProgress");
const handoffProgressText = document.querySelector("#handoffProgressText");
const pendingRegistrationMessage = "保存先を準備できません。時間をおいてもう一度お試しください。手順書はこの端末に残っています。";
const oldPageMessage = "保存先の画面が古いため、手順書の送信を止めました。下書きはこの端末に残っています。保存先が更新されてから、もう一度お試しください。";
const HANDOFF_READY_TIMEOUT_MS = 8_000;
let outputInFlight = false;
let pendingHandoffTabId = null;
let activeHandoffAttempt = null;
let handoffRunGeneration = 0;
let previousResult = null;
// Selection and magnification are per-tab view state. A reader moving
// through an old tab must never write the entire draft back to IndexedDB.
const tabView = history.state;
const initialView = tabView?.draftId === id && draft.steps.some(step => step.id === tabView.selectedStepId)
  ? tabView : draft.editorState;
let selectedStepId = initialView?.selectedStepId || draft.steps[0]?.id;
let previewZoom = Math.max(1, Math.min(3, Number(initialView?.zoom) || 1));
function rememberView() {
  const last = history.state;
  if (last?.draftId === id && last.selectedStepId === selectedStepId && last.zoom === previewZoom) return;
  try { history.replaceState({ draftId: id, selectedStepId, zoom: previewZoom }, ""); }
  catch { /* The editor still works if history updates are rate limited. */ }
}
const pendingImages = new Map();
const displayFailures = new Set();
const editorViewStates = new Map();
const uploadFailures = new Map();
const shownReplacements = new Set();
// Keep the generated name/kana pair stable for this image while the editor is
// reopened. The pair is ephemeral UI state; original values are never read or
// persisted.
const replacementPeople = new Map();
const undoStack = [];
const redoStack = [];
let outputIntent = "save";
let outputOfficeFormat = null;
const resumeOutput = document.querySelector("#resumeOutput");
// Only a way back to the original confirmation dialog. No authentication,
// transfer or file generation is resumed by an edit or image review.
let returnIntent = null;
function rememberOutputIntent() {
  // The user is moving from the output menu into the editor. On a phone
  // an open file/settings menu can cover the entire image being reviewed.
  closeEditorMenus();
  returnIntent = { action: outputIntent, format: outputOfficeFormat };
  const name = outputIntent === "share" ? "共有内容" : outputIntent === "save" ? "クラウド保存"
    : outputIntent === "export_pdf" ? "PDF出力" : outputOfficeFormat === "docx" ? "Word出力" : "PowerPoint出力";
  resumeOutput.replaceChildren(name + "の確認に戻る", icon("next"));
  refreshOutputReturn();
}
function refreshOutputReturn() {
  resumeOutput.hidden = !returnIntent || !draft.steps.length || unresolvedSteps().length > 0 || pendingImages.size > 0;
  resumeOutput.disabled = draftConflict || outputInFlight || imageDialog.open;
}
resumeOutput.addEventListener("click", () => {
  if (!returnIntent || resumeOutput.hidden || resumeOutput.disabled) return;
  void openOutput(returnIntent.action, returnIntent.format);
});
let pendingOfficeResume = null;
let officeResumePromise = null;
let outputGateGeneration = 0;
let outputPreflight = false;
let officeExportInFlight = false;
let officeEditStarted = false;
let historyGroup = null;
let localWriteFailed = false;
let localRevision = draft.localRevision ?? null;
let draftConflict = false;
const conflictDialog = document.querySelector("#draftConflict");
const conflictMessage = "別のタブで下書きが更新されました。最新版を開いてください。";
function showConflict() {
  const link = document.querySelector("#openCurrentDraft");
  link.href = "editor.html#" + encodeURIComponent(id);
  document.querySelector("#conflictText").value = [
    title.value, description.value, ...draft.steps.map((step) => step.order + ". " + step.instruction)
  ].filter(Boolean).join("\n\n");
  if (!conflictDialog.open) conflictDialog.showModal();
  link.focus();
}
document.querySelector("#dismissConflict").addEventListener("click", () => conflictDialog.close());
function handleConflict(error) {
  if (error?.message !== "DRAFT_CONFLICT") return false;
  const first = !draftConflict;
  draftConflict = true;
  localWriteFailed = true;
  const retry = document.querySelector("#retrySave");
  retry.hidden = false;
  retry.textContent = "更新を確認";
  status.textContent = conflictMessage;
  setSaveState("このタブは古い版です", "error");
  if (first) showConflict();
  return true;
}
async function saveCurrent(value) {
  if (draftConflict) throw new Error("DRAFT_CONFLICT");
  markPreviousOfficeFile();
  const revision = crypto.randomUUID();
  await draftStore.put({ ...value, localRevision: revision }, { id, revision: localRevision });
  localRevision = revision;
}
async function verifyCurrentRevision() {
  await persistQueue;
  const expected = localRevision;
  const saved = await draftStore.get(id);
  if (localRevision !== expected || queuedWrites || localWriteFailed) {
    throw officeError("office-export-changed", "編集中の内容が変わりました。保存後にもう一度書き出してください。");
  }
  if (!saved || draftConflict || (saved.localRevision ?? null) !== expected) {
    throw new Error("DRAFT_CONFLICT");
  }
}
let panelTrigger = null;
const workSurface = document.querySelector("#workSurface");
const contextTools = document.querySelector("#contextTools");
const imageDialog = document.querySelector("#imageEditorDialog");
const previewButton = document.querySelector("#previewManual");
const stepNavigation = document.querySelector("#stepNavigation");
const reviewButton = document.querySelector("#jumpReview");
function listImageKind(step) {
  const state = imageStatus(step);
  if (state === "ready" && !screenshotFor(step)) return "unavailable";
  return state === "protected" ? "review" : state;
}
const stepList = createStepList({
  list: steps, draft, select: selectStep, reorder: reorderStep, kindOf: listImageKind,
  labelFor: imageLabel, reveal: revealStepRow, unframed: unframedClick
});
const refreshStepFinder = createStepFinder({
  draft, current: () => selectedStepId, kindOf: listImageKind,
  canOpen: () => !stepNavigation.inert && !imageDialog.open && contextTools.dataset.panelOpen !== "true",
  choose(stepId) {
    selectStep(stepId);
    const heading = detail.querySelector(".step-heading h3");
    if (heading) {
      heading.tabIndex = -1;
      focusInEditor(heading);
      // Closing a modal restores the previous focus before the new heading.
      // The rail may still be showing the row that opened the keyboard search.
      revealStepRow();
    }
  }
});
const cleanup = createStepCleanup({
  draft, screenshotFor, imageStatus,
  isBusy: () => Boolean(pendingImages.size || imageDialog.open || outputGate.open),
  closePanels,
  show(id) {
    selectStep(id);
    focusReviewTarget();
  },
  async remove(ids) {
    const index = draft.steps.findIndex((step) => step.id === selectedStepId);
    remember();
    if (ids.has(selectedStepId)) selectedStepId = draft.steps[index - 1]?.id;
    draft.steps = draft.steps.filter((step) => !ids.has(step.id));
    draft.steps.forEach((step, i) => { step.order = i + 1; });
    removeUnreferencedImages();
    render();
    document.querySelector("#undo").focus({ preventScroll: true });
    await persist(ids.size + "件の画面を外して、この端末に保存しました。");
  }
});
// Retain the live fields under a modal prompt. Use a non-destructive default
// for repeated Enter, Escape and the browser's back gesture.
const discardPrompt = document.querySelector("#discardPrompt");
discardPrompt.addEventListener("keydown", event => {
  if (event.key === "Escape" && event.repeat) event.preventDefault();
});
function confirmDiscard(owner, discard) {
  const prompt = discardPrompt;
  if (!owner.open || prompt.open) return;
  // Native focus restoration can put the visible caret at the start of
  // a scrolled field. Restore synchronously, before another edit is possible.
  const field = owner.querySelector(":is(input, textarea):focus");
  const start = field?.selectionStart, end = field?.selectionEnd;
  const direction = field?.selectionDirection, left = field?.scrollLeft, top = field?.scrollTop;
  function keep(event) {
    if (event.submitter?.value === "discard") return;
    event.preventDefault();
    prompt.close("keep");
    if (start != null && owner.open && document.activeElement === field) {
      field.setSelectionRange(start, end, direction);
      field.scrollLeft = left;
      field.scrollTop = top;
    }
  }
  prompt.returnValue = "keep";
  prompt.onsubmit = keep;
  prompt.oncancel = keep;
  prompt.onclose = () => {
    if (prompt.open) return;
    prompt.onclose = prompt.onsubmit = prompt.oncancel = null;
    if (owner.open && prompt.returnValue === "discard") discard();
  };
  prompt.showModal();
}
const draftCopy = createDraftCopy({
  draft, snapshot, imageStatus, screenshotFor, confirmDiscard,
  inspectImage: (item, control) => writing.inspectImage(item, control),
  describeWriting: steps => writing.describe(steps),
  showSource(stepId) {
    selectStep(stepId);
    detail.querySelector(".image-state-actions button")?.focus();
  },
  isBusy: () => Boolean(pendingImages.size || imageDialog.open || outputGate.open || outputPreflight || officeExportInFlight || localWriteFailed),
  async save(copy) {
    await persistQueue;
    if (localWriteFailed) throw new Error("SOURCE_SAVE_FAILED");
    try {
      await draftStore.add(copy, { id, revision: localRevision });
    } catch (error) {
      handleConflict(error);
      throw error;
    }
  }
});
const openZoom = createReaderZoom();
const writing = createWritingReview({
  draft, screenshotFor, imageStatus, openZoom, confirmDiscard,
  blocked: () => Boolean(imageDialog.open || pendingImages.size || officeExportInFlight || outputInFlight || draftConflict),
  apply(edits) {
    remember();
    for (const [stepId, instruction] of edits) updateStepInstruction(draft, stepId, instruction);
    render();
    void persist(edits.size + "手順の操作文を更新しました。まとめて取り消せます。");
  },
  onClose(source, applied) {
    if (document.querySelector("dialog[open]")) return;
    if (source === improveOutput && !resumeOutput.hidden && !resumeOutput.disabled) {
      resumeOutput.focus();
      return;
    }
    if (source === improveOutput) {
      const pending = unresolvedSteps()[0];
      if (applied && pending) {
        selectStep(pending.id);
        focusReviewTarget();
        return;
      }
      const proposal = [...document.querySelectorAll("#quickCopy, #quickCopyCompact")].find(button =>
        !button.disabled && button.getClientRects().length && !button.closest("[inert]"));
      if (!applied && proposal) { focusInEditor(proposal); return; }
    }
    const trigger = document.querySelector("#editWording");
    const target = source?.isConnected && !source.hidden ? source
      : trigger && !trigger.hidden ? trigger : detail.querySelector("textarea");
    const closedMenu = target?.closest(".step-menu:not([open])");
    focusInEditor(closedMenu ? closedMenu.querySelector("summary") : target);
  }
});
const improveOutput = document.getElementById("writingFromOutput");
improveOutput.addEventListener("click", () => {
  if (outputInFlight || outputPreflight || previousResult || activeHandoffAttempt) return;
  outputGate.close("writing");
});
const preview = createManualPreview({
  draft, screenshotFor, imageStatus, imageLabel, openZoom,
  onEdit(stepId) {
    selectStep(stepId);
    focusInEditor(detail.querySelector("textarea"));
  }
});
document.querySelectorAll("[data-icon]").forEach((node) => node.prepend(icon(node.dataset.icon)));
previewButton.addEventListener("click", () => {
  if (imageDialog.open || pendingImages.size) return;
  closePanels();
  preview({ title: title.value, description: description.value, selectedStepId });
});
function nextUnresolved() {
  const unresolved = unresolvedSteps();
  const current = draft.steps.find((step) => step.id === selectedStepId);
  return unresolved.find((step) => step.order > current?.order) || unresolved[0];
}
function goToReview() {
  const target = nextUnresolved();
  if (!target || imageDialog.open) return;
  selectStep(target.id);
  focusReviewTarget();
}
function focusReviewTarget() {
  closeEditorMenus();
  focusInEditor(detail.querySelector(".screenshot-canvas, .image-state-placeholder button"));
}
function closeEditorMenus() {
  const open = document.querySelectorAll(".step-menu[open], .header-actions details[open]");
  for (const menu of open) menu.open = false;
  return open.length;
}
function focusInEditor(target) {
  // The work surface scrolls on desktop and its parent scrolls on mobile.
  // Keep the active control above the bottom toolbar at either width.
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
reviewButton.addEventListener("click", goToReview);

// Retain only the kind/time pair used to suggest intermediate screens on undo.
// Do not copy raw events, targets, tokens, DOM values or source URLs.
function snapshot() {
  return structuredClone({ title: draft.title, description: draft.description,
    steps: draft.steps.map(({ id, order, instruction, screenshotId, imageState, privacyReview, kind, at }) => ({
      id, order, instruction,
      ...(["click", "navigation", "input", "scroll"].includes(kind) && Number.isSafeInteger(at) ? { kind, at } : {}),
      ...(screenshotId ? { screenshotId } : {}), ...(imageState ? { imageState } : {}), ...(privacyReview ? { privacyReview } : {})
    })),
    uploadFailures,
    screenshots: draft.screenshots.map(({ id, dataUrl, annotations, masks, privacyReview }) => ({ id, dataUrl, ...(annotations ? { annotations } : {}), masks: masks || [], ...(privacyReview ? { privacyReview } : {}) })), branding: draft.branding,
    selectedStepId, zoom: previewZoom });
}
// Undo is disabled during uploads. Before enabling it, settle exactly the
// queued version captured by concurrent edits. A failed attempt must still
// offer its original-image recovery action after undoing unrelated text.
function settleUploadHistory(stepId, version, priorState, failedState) {
  for (const saved of undoStack) {
    const step = saved.steps.find((entry) => entry.id === stepId);
    if (step?.imageState?.status !== "queued" || step.imageState.version !== version) continue;
    const state = failedState ?? priorState;
    if (state) step.imageState = structuredClone(state);
    else delete step.imageState;
    if (failedState) saved.uploadFailures.set(stepId, structuredClone(uploadFailures.get(stepId)));
  }
}
function remember(group = null) {
  if (officeExportInFlight) officeEditStarted = true;
  markPreviousOfficeFile();
  if (!group || historyGroup !== group) {
    undoStack.push(snapshot());
    if (undoStack.length > 40) undoStack.shift();
  }
  historyGroup = group;
  redoStack.length = 0;
  updateHistoryButtons();
}
function updateHistoryButtons() {
  document.querySelector("#undo").disabled = !undoStack.length || pendingImages.size > 0;
  document.querySelector("#redo").disabled = !redoStack.length || pendingImages.size > 0;
}
async function restoreHistory(source, destination) {
  if (!source.length || pendingImages.size || imageDialog.open || document.querySelector("dialog[open]")) return;
  destination.push(snapshot());
  const saved = source.pop();
  const restoring = source === undoStack;
  Object.assign(draft, { title: saved.title, description: saved.description, steps: saved.steps, screenshots: saved.screenshots, branding: saved.branding });
  selectedStepId = saved.selectedStepId; previewZoom = saved.zoom;
  title.value = draft.title; description.value = draft.description;
  syncTitleDisplay();
  historyGroup = null; displayFailures.clear(); uploadFailures.clear();
  for (const [stepId, failure] of saved.uploadFailures) uploadFailures.set(stepId, failure);
  applyBranding();
  render();
  if (stepNavigation.dataset.panelOpen === "true") {
    const action = document.querySelector(restoring ? "#undo" : "#redo");
    (action.disabled ? stepNavigation.querySelector(".history-actions button:enabled") : action)?.focus();
  } else {
    closePanels();
    focusInEditor(detail.querySelector("textarea, .editor-empty button"));
  }
  await persist(restoring ? "操作を取り消して、この端末に保存しました。" : "操作をやり直して、この端末に保存しました。");
}
function imageStatus(step) {
  if (pendingImages.has(step.id)) return "queued";
  if (displayFailures.has(step.id) || uploadFailures.has(step.id)) return "failed";
  if (step.imageState?.status === "none") return "none";
  if (step.screenshotId && !screenshotFor(step)) return "unavailable";
  if (step.privacyReview?.reviewRequired || screenshotFor(step)?.privacyReview?.reviewRequired) return "protected";
  return step.imageState?.status || (screenshotFor(step) ? "ready" : "unavailable");
}
function manualImageReview() {
  return { replacementCount: 0, protectedRegionCount: 0, reviewRequired: true, reasonCodes: ["manual_image_review"], replacements: [] };
}
function reviewAfterImageChange(review) {
  const next = review && typeof review === "object" ? structuredClone(review) : manualImageReview();
  const reasonCodes = Array.isArray(next.reasonCodes) ? [...next.reasonCodes] : [];
  if (!reasonCodes.includes("manual_image_review")) reasonCodes.push("manual_image_review");
  return { ...next, reviewRequired: true, reasonCodes };
}
function replacementRegions(step) {
  const metadata = screenshotFor(step)?.privacyReview || step?.privacyReview;
  return (Array.isArray(metadata?.replacements) ? metadata.replacements : []).slice(0, 64).filter((region) => region && typeof region.id === "string" && typeof region.text === "string" && Array.from(region.text).length <= 160 && [region.x, region.y, region.width, region.height].every((value) => typeof value === "number" && Number.isFinite(value)) && region.x >= 0 && region.y >= 0 && region.width > 0 && region.height > 0 && region.x + region.width <= 1 && region.y + region.height <= 1);
}
function imageLabel(step) {
  if(editorViewStates.get(step.id)==="error")return "画像編集を読み込めませんでした";
  if(editorViewStates.get(step.id)==="loading")return "画像編集を準備しています";
  const review = screenshotFor(step)?.privacyReview || step.privacyReview;
  const state = imageStatus(step);
  if (["queued", "capturing"].includes(state)) return "画像を準備しています";
  if (state === "none") return "説明のみの手順";
  if (step.screenshotId && !screenshotFor(step)) return "保存済みの画像が見つかりません";
  if (state === "protected") return review?.reasonCodes?.includes("manual_image_review") ? "画像を確認してください" : "画像の確認が必要です";
  if (state === "failed") return displayFailures.has(step.id) ? "保存済みの画像を読み込めませんでした" : "画像を準備できませんでした";
  if (state === "unavailable" || !screenshotFor(step)) return "この操作の画像を取得できませんでした";
  return review?.replacementCount ? `架空データに置換済み ${review.replacementCount}か所` : "画像の準備ができました";
}
function needsVisualCheck(step) {
  const screen = screenshotFor(step);
  return imageStatus(step) === "protected" && screen &&
    (screen.privacyReview || step.privacyReview)?.reasonCodes?.includes("manual_image_review");
}
function remainingLabel(unresolved) {
  const unique = new Set(unresolved.map(step => step.screenshotId));
  const unit = unique.size === unresolved.length && unresolved.every(needsVisualCheck) ? "枚" : "件";
  return "残り" + unresolved.length + unit;
}
function updateReviewPosition(unresolved) {
  const position = detail.querySelector(".review-remaining");
  if (!position) return;
  const action = returnIntent?.action;
  const task = action === "share" ? "共有前" : action === "save" ? "保存前" :
    action === "export_pdf" ? "PDF出力前" : action === "office" ? (returnIntent.format === "docx" ? "Word出力前" : "PowerPoint出力前") : "";
  const message = unresolved.length ? (task ? task + "・" : "") + remainingLabel(unresolved) +
    (position.hasAttribute("data-unframed") ? "・操作枠なし" : "") : "";
  if (position.textContent !== message) position.textContent = message;
}
function unresolvedSteps() { return draft.steps.filter((step) => !["ready", "none"].includes(imageStatus(step)) || (imageStatus(step) === "ready" && !screenshotFor(step))); }
function setImageState(step, state, reason = null) {
  step.imageState = { status: state, reason, attempts: step.imageState?.attempts || 0, version: (step.imageState?.version || 0) + 1 };
}
function updateImageSummary() {
  const unresolved = unresolvedSteps();
  const pending = draft.steps.filter((step) => ["queued", "capturing"].includes(imageStatus(step))).length;
  // Count the same picture once in the outline and the output summary.
  // If one reference failed, repairing it is still required.
  const outstanding = new Set(unresolved.map(step => screenshotFor(step) || step));
  const ready = new Set(draft.steps.filter(step => imageStatus(step) === "ready")
    .map(screenshotFor).filter(screen => screen && !outstanding.has(screen)));
  const reviewed = [...ready].every(wasManuallyReviewed);
  const total = ready.size + outstanding.size;
  const progress = document.querySelector("#reviewProgress");
  progress.max = Math.max(total, 1);
  progress.value = ready.size;
  progress.setAttribute("aria-label", reviewed ? "画像の確認状況" : "画像の準備状況");
  const complete = ready.size === total && total > 0;
  progress.closest(".review-progress").dataset.complete = String(complete);
  const done = document.querySelector("#reviewDone");
  done.hidden = !complete;
  done.textContent = complete ? (reviewed ? "目視で確認済み" : "準備完了") : "";
  progress.closest(".review-progress").hidden = !total;
  reviewButton.hidden = unresolved.length === 0 || (unresolved.length === 1 && unresolved[0].id === selectedStepId);
  reviewButton.disabled = imageDialog.open;
  previewButton.disabled = imageDialog.open || !draft.steps.length || pendingImages.size > 0;
  document.querySelector("#copyDraft").disabled = imageDialog.open || !draft.steps.length || pendingImages.size > 0;
  addStepButton.disabled = imageDialog.open || draft.steps.length >= 200;
  // The inline editor is not modal. Lock the step list from the start of
  // decoding through close, including keyboard shortcuts and saving.
  stepNavigation.inert = imageDialog.open || editorViewStates.has(selectedStepId);
  const count = document.querySelector("#reviewCount");
  const label = pending ? "準備中 " : reviewed ? "画像確認 " : "画像準備 ";
  const value = pending ? pending + "件" : ready.size + " / " + total;
  if (count.textContent !== label + value) {
    const number = document.createElement("span");
    number.textContent = value;
    count.replaceChildren(label, number);
  }
  updateReviewPosition(unresolved);
  refreshOutputReturn();
  document.querySelector("#stepCount").textContent = draft.steps.length;
  cleanup.refresh();
  draftCopy.refresh();
  writing.refresh();
  updateHistoryButtons();
  refreshStepFinder();
  if (outputGate.open) renderOutputSummary();
}
function button(text, action, className = "secondary") {
  const node = document.createElement("button"); node.type = "button"; node.textContent = text; node.className = className; node.addEventListener("click", action); return node;
}
function closePanels() {
  document.querySelectorAll("[data-panel-open]").forEach((panel) => delete panel.dataset.panelOpen);
  document.querySelector("#panelBackdrop").hidden = true;
  document.querySelectorAll(".mobile-actions [aria-expanded], .inline-tools").forEach((node) => node.setAttribute("aria-expanded", "false"));
  panelTrigger?.focus({ preventScroll: true }); panelTrigger = null;
}
function openPanel(name, trigger) {
  closePanels(); panelTrigger = trigger;
  const panel = name === "navigation" ? document.querySelector("#stepNavigation") : contextTools;
  if (panel.hidden) { panelTrigger = null; return; }
  panel.dataset.panelOpen = "true"; trigger?.setAttribute("aria-expanded", "true");
  document.querySelector("#panelBackdrop").hidden = false;
  (panel.querySelector('[aria-current="step"]') || panel.querySelector("[data-close-panel]"))?.focus({ preventScroll: true });
  if (name === "navigation") revealStepRow();
}

function releasePreview(canvas) {
  const zoom = document.querySelector("#readerZoom");
  if (zoom.open && zoom.hasAttribute("data-inspecting")) zoom.close();
  previewObserver.unobserve(canvas);
  canvas.__screenshot = null;
  canvas.width = 1;
  canvas.height = 1;
  canvas.style.visibility = "hidden";
  canvas.dataset.previewRendered = "false";
}
function paintMountedPreview(canvas) {
  // Consume the selected canvas once, whether its image or the correction
  // controls become visible first. Never start a second decode on toggle.
  if (!canvas?.isConnected || !canvas.__screenshot) return;
  previewObserver.unobserve(canvas);
  const screenshot = canvas.__screenshot;
  canvas.__screenshot = null;
  drawPreview(canvas, screenshot);
}
const previewObserver = new IntersectionObserver((entries) => {
  for (const entry of entries) if (entry.isIntersecting) paintMountedPreview(entry.target);
}, { rootMargin: "900px 0px" });
let activeImageEditor = null;

let persistQueue = Promise.resolve();
let queuedWrites = 0;

function syncTitleDisplay() {
  // Keep the native input as the sole editable control, including for IME and undo.
  document.querySelector(".title-summary").textContent = title.value;
  document.querySelector(".settings-title").textContent = title.value.trim() || "無題の手順書";
}
title.value = draft.title;
description.value = draft.description;
syncTitleDisplay();
title.addEventListener("input", syncTitleDisplay);

async function refreshCloudReference(reference) {
  if (!reference && chrome.storage?.local?.get) {
    const values = await chrome.storage.local.get(cloudReferenceKey);
    reference = values?.[cloudReferenceKey];
  }
  if (reference && typeof reference.manualId === "string" && typeof reference.workspaceId === "string"
    && typeof reference.revisionId === "string" && typeof reference.updatedAt === "string") {
    if (!draft.cloudRef?.updatedAt || Date.parse(reference.updatedAt) >= Date.parse(draft.cloudRef.updatedAt)) draft.cloudRef = structuredClone(reference);
  }
  const save = document.querySelector("#save");
  // While image editing blocks output, title explains why the action is
  // disabled. Keep the destination and its compact caption independent.
  const action = draft.cloudRef ? "update" : "create";
  save.dataset.saveAction = action;
  const label = action === "update" ? "クラウドへ更新" : "クラウドに保存";
  if (save.textContent !== label) save.replaceChildren(icon("cloud"), label);
  save.setAttribute("aria-label", label);
  if (!save.disabled) save.title = label;
  const version = ++cloudStateVersion;
  if (!cloudSaveState) return;
  if (!draft.cloudRef) {
    cloudSaveState.dataset.state = "local";
    cloudSaveState.textContent = "クラウド未保存";
    return;
  }
  const saved = draft.cloudRef.savedFingerprint === await fingerprintDraft(draft);
  if (version !== cloudStateVersion) return;
  cloudSaveState.dataset.state = saved ? "synced" : "changed";
  cloudSaveState.textContent = saved ? "クラウドに保存済み" : "クラウドに未反映";
}

async function saveOfficeIntent(intent) {
  if (!chrome.storage?.local?.set) throw new Error("OFFICE_INTENT_STORAGE_UNAVAILABLE");
  // The draft lock protects this intent. Retire a previous tab of the
  // same transfer under its ready lock when replacing the local request.
  const previous = (await chrome.storage.local.get(officeIntentKey))?.[officeIntentKey];
  if (previous?.handoffId === intent.handoffId && previous.launchId && previous.launchId !== intent.launchId) {
    await withHandoffReadyLock(intent.handoffId, async () => {
      const key = handoffReadyStorageKey(intent.handoffId, previous.launchId);
      const ready = (await chrome.storage.local.get(key))?.[key];
      const updates = { [officeIntentKey]: intent };
      if (ready?.handoffId === intent.handoffId && ready.launchId === previous.launchId) {
        updates[key] = { ...ready, activationPolicy: "cancelled", activationDeadlineAt: new Date().toISOString() };
      }
      await chrome.storage.local.set(updates);
    });
  } else {
    await chrome.storage.local.set({ [officeIntentKey]: intent });
  }
  pendingOfficeResume = intent;
}

async function readOfficeIntent() {
  if (!chrome.storage?.local?.get) return null;
  const value = (await chrome.storage.local.get(officeIntentKey))?.[officeIntentKey];
  if (!value || value.draftId !== id || !validOfficeFormat(value.officeFormat) || typeof value.handoffId !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(value.handoffId) || !/^[a-f0-9]{64}$/.test(value.draftFingerprint || "") || !Number.isFinite(Date.parse(value.expiresAt || ""))) return null;
  // A startup read can race with a new output request in another tab.
  // Never delete a key based on a read outside the shared draft lock.
  if (Date.parse(value.expiresAt) <= Date.now()) {
    void clearOfficeIntentForRun(value);
    return null;
  }
  pendingOfficeResume = value;
  return value;
}

async function clearOfficeIntent() {
  pendingOfficeResume = null;
  if (chrome.storage?.local?.remove) await chrome.storage.local.remove(officeIntentKey);
}

async function consumeOfficeReturnReceipt(metadata, intent) {
  if (!metadata?.officeReturnReceipt || !intent || typeof chrome.runtime?.sendMessage !== "function") return null;
  if (intent.launchId !== undefined && metadata.officeReturnReceipt.launchId !== intent.launchId) return null;
  const reply = await chrome.runtime.sendMessage({
    schema: "meccha-manual/cloud-claim-v2",
    type: "handoff.office-return-consume",
    handoffId: intent.handoffId,
    launchId: metadata.officeReturnReceipt.launchId,
    officeFormat: intent.officeFormat,
    draftFingerprint: intent.draftFingerprint
  });
  return reply?.ok && reply.value?.ok ? reply.value : null;
}

async function resumeOfficeAfterClaim(metadata) {
  if (officeResumePromise || !pendingOfficeResume || metadata?.outputAction !== "office" || metadata.officeFormat !== pendingOfficeResume.officeFormat || metadata.handoffId !== pendingOfficeResume.handoffId || metadata.status !== "completed" || metadata.draftFingerprint !== pendingOfficeResume.draftFingerprint) return;
  const resumeWithLock = () => withHandoffDraftLock(draft.id, async () => {
    // Re-read and consume the intent while holding the shared draft lock. Two
    // editor tabs can observe the same completed handoff; only one may start
    // the download.
    const intent = await readOfficeIntent();
    if (!intent || intent.handoffId !== metadata.handoffId || intent.officeFormat !== metadata.officeFormat || intent.draftFingerprint !== metadata.draftFingerprint) return;
    if (metadata.officeReturnReceipt && intent.launchId !== undefined && metadata.officeReturnReceipt.launchId !== intent.launchId) return;
    await verifyCurrentRevision();
    if (Date.parse(metadata.expiresAt || "") <= Date.now() || await fingerprintDraft(draft) !== intent.draftFingerprint) {
      setOfficeExportStatus("認証後に手順書が変更されたため、Office出力を中止しました。最新の内容で再試行してください。", "warning");
      await clearOfficeIntent();
      return;
    }
    const format = intent.officeFormat;
    await clearOfficeIntent();
    await exportOffice(format, intent.draftFingerprint);
  });
  const resume = metadata.officeReturnReceipt ? (async () => {
    const intent = await readOfficeIntent();
    if (!intent || intent.handoffId !== metadata.handoffId || intent.officeFormat !== metadata.officeFormat || intent.draftFingerprint !== metadata.draftFingerprint) return;
    // A stale editor must not spend the return receipt of the current tab.
    await verifyCurrentRevision();
    const consumed = await consumeOfficeReturnReceipt(metadata, intent);
    if (!consumed) return;
    return resumeWithLock();
  })() : resumeWithLock();
  officeResumePromise = Promise.resolve(resume).catch((error) => {
    if (handleConflict(error)) return;
    setOfficeExportStatus("認証後のOfficeファイル作成に失敗しました。もう一度Office出力を選んでください。", "error");
  }).finally(() => { officeResumePromise = null; });
  await officeResumePromise;
}

chrome.storage?.onChanged?.addListener((changes, area) => {
  if (area !== "local") return;
  const waiting = activeHandoffAttempt;
  if (waiting?.launchId && Number.isInteger(pendingHandoffTabId) && pendingHandoffTabId === waiting.tabId && outputGate.open) {
    const state = changes[handoffReadyStorageKey(waiting.handoffId, waiting.launchId)]?.newValue;
    if (sameHandoffTab(waiting, state) && state.incompatiblePage && state.activationPolicy === "cancelled") {
      dismissManualHandoff(waiting, oldPageMessage);
    }
  }
  if (changes[cloudReferenceKey]?.newValue) void refreshCloudReference(changes[cloudReferenceKey].newValue);
  const handoffChanges = Object.entries(changes).filter(([key]) => key.startsWith("meccha-manual:handoff:") && !key.startsWith("meccha-manual:handoff-ready:"));
  for (const [, change] of handoffChanges) if (change.newValue) void resumeOfficeAfterClaim(change.newValue);
});

function setSaveState(label, state = "saved") {
  if (!saveState) return;
  if (state === "saved" && queuedWrites > 1) return;
  saveState.textContent = label;
  saveState.dataset.state = state;
  if (state === "saving" && !officeExportInFlight && !officeResumePromise && !showingOfficeWarning()) status.textContent = "変更をこの端末に保存しています…";
  else if (state === "saved" && status.textContent === "変更をこの端末に保存しています…") status.textContent = "この端末への保存が完了しました。";
}

function enqueuePersist(operation) {
  queuedWrites += 1;
  setSaveState("端末に保存中…", "saving");
  const next = persistQueue.then(operation, operation).finally(() => { queuedWrites -= 1; });
  persistQueue = next.catch(() => undefined);
  return next;
}

function sameValue(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function mergeChangedValue(base, candidate, current) {
  if (sameValue(candidate, base)) return structuredClone(current);
  if (sameValue(current, base)) return structuredClone(candidate);
  if (Array.isArray(base) && Array.isArray(candidate) && Array.isArray(current)) {
    return mergeChangedEntities(base, candidate, current);
  }
  if (base && candidate && current && typeof base === "object" && typeof candidate === "object" && typeof current === "object"
    && !Array.isArray(base) && !Array.isArray(candidate) && !Array.isArray(current)) {
    const merged = structuredClone(current);
    const keys = new Set([...Object.keys(base), ...Object.keys(candidate)]);
    for (const key of keys) {
      if (!(key in candidate)) {
        if (sameValue(current[key], base[key])) delete merged[key];
        continue;
      }
      if (!(key in base)) {
        if (!(key in current)) merged[key] = structuredClone(candidate[key]);
        continue;
      }
      merged[key] = mergeChangedValue(base[key], candidate[key], current[key]);
    }
    return merged;
  }
  // When both sides changed the same scalar, the edit already visible to the
  // user wins. The candidate is still applied to fields that the user did not
  // touch while its write was pending.
  return structuredClone(current);
}

function mergeChangedEntities(base = [], candidate = [], current = []) {
  const hasIds = [...base, ...candidate, ...current].every((value) => value && typeof value === "object" && value.id);
  if (!hasIds) return sameValue(current, base) ? structuredClone(candidate) : structuredClone(current);
  const baseById = new Map(base.map((value) => [value.id, value]));
  const candidateById = new Map(candidate.map((value) => [value.id, value]));
  const currentById = new Map(current.map((value) => [value.id, value]));
  const merged = current.map((value) => {
    const next = candidateById.get(value.id);
    const original = baseById.get(value.id);
    return next && original ? mergeChangedValue(original, next, value) : structuredClone(value);
  });
  // A newly added candidate entity is valid only when the current draft still
  // contains its relationship. The caller removes unreferenced screenshots;
  // retain all other additions here so concurrent edits are never discarded.
  for (const value of candidate) if (!baseById.has(value.id) && !currentById.has(value.id)) merged.push(structuredClone(value));
  // Apply a candidate deletion only when the user has not changed that entity
  // since the candidate snapshot. This preserves a concurrent step edit.
  for (const value of base) if (!candidateById.has(value.id) && currentById.has(value.id) && sameValue(currentById.get(value.id), value)) {
    const index = merged.findIndex((entry) => entry.id === value.id);
    if (index >= 0) merged.splice(index, 1);
  }
  // Reordering is a meaningful current edit. Use the candidate's order only
  // when the current order still matches the base order exactly.
  if (sameValue(current.map((value) => value.id), base.map((value) => value.id))) {
    const byId = new Map(merged.map((value) => [value.id, value]));
    return candidate.map((value) => byId.get(value.id)).filter(Boolean);
  }
  return merged;
}

function mergePendingCandidate(base, candidate, current) {
  const merged = structuredClone(current);
  merged.title = title.value;
  merged.description = description.value;
  merged.steps = mergeChangedEntities(base.steps || [], candidate.steps || [], current.steps || []);
  merged.screenshots = mergeChangedEntities(base.screenshots || [], candidate.screenshots || [], current.screenshots || []);
  const candidateScreenshotIds = new Set((candidate.screenshots || []).map((value) => value.id));
  const baseScreenshotIds = new Set((base.screenshots || []).map((value) => value.id));
  const currentStepScreenshotIds = new Set(merged.steps.map((step) => step.screenshotId).filter(Boolean));
  // Uploading to a step that was deleted or retargeted while IDB was pending
  // must not leave a new unreferenced image behind.
  merged.screenshots = merged.screenshots.filter((image) => baseScreenshotIds.has(image.id)
    || !candidateScreenshotIds.has(image.id)
    || currentStepScreenshotIds.has(image.id));
  merged.updatedAt = new Date().toISOString();
  return merged;
}

function showingOfficeWarning() {
  return ["error", "warning"].includes(officeExportStatus.dataset.state) && status.textContent === officeExportStatus.textContent;
}

function persist(message = "この端末に保存しました。", { preflight = false } = {}) {
  // The save badge still follows every keystroke. A write queued while an
  // export was active must not replace the reason why that export stopped.
  const duringOffice = Boolean(officeExportInFlight || officeResumePromise);
  return enqueuePersist(async () => {
    draft.title = title.value;
    draft.description = description.value;
    draft.editorState = { selectedStepId, zoom: previewZoom };
    const viewOnly = preflight && !localWriteFailed;
    if (!viewOnly) draft.updatedAt = new Date().toISOString();
    setSaveState("端末に保存中…", "saving");
    try {
      await refreshCloudReference();
      if (viewOnly) await draftStore.put(draft, { id, revision: localRevision, viewOnly });
      else await saveCurrent(draft);
      if ((!preflight || outputGate.open) && !(duringOffice && (officeExportInFlight || showingOfficeWarning()))) status.textContent = message;
      localWriteFailed = false; document.querySelector("#retrySave").hidden = true; setSaveState(pendingImages.size ? "画像を保存中…" : "端末に保存済み", pendingImages.size ? "saving" : "saved");
      return true;
    } catch (error) {
      if (handleConflict(error)) return false;
      status.textContent = "下書きを保存できませんでした。記録内容は送信されていません。空き容量を確認するか、もう一度お試しください。";
      localWriteFailed = true; document.querySelector("#retrySave").hidden = false; setSaveState("端末に保存できません", "error");
      return false;
    }
  });
}

function persistCandidate(candidate, message = "この端末に保存しました。") {
  return enqueuePersist(async () => {
    const draftBeforePersist = structuredClone(draft);
    candidate = typeof candidate === "function" ? candidate() : candidate;
    candidate.title = title.value;
    candidate.description = description.value;
    candidate.editorState = { selectedStepId, zoom: previewZoom };
    candidate.updatedAt = new Date().toISOString();
    setSaveState("端末に保存中…", "saving");
    try {
      await saveCurrent(candidate);
      // A write may stay pending while the user edits another field. Merge
      // only the candidate's changed fields into the current draft so image
      // edits survive without replacing newer text, step, or ordering edits.
      const hasPendingEdits = JSON.stringify(draft) !== JSON.stringify(draftBeforePersist)
        || title.value !== candidate.title
        || description.value !== candidate.description;
      const merged = hasPendingEdits ? mergePendingCandidate(draftBeforePersist, candidate, draft) : candidate;
      // Commit one image history entry only after the write succeeds. The
      // draft still contains any newer edits, just before applying the image.
      remember();
      Object.assign(draft, merged);
      status.textContent = message;
      localWriteFailed = false; document.querySelector("#retrySave").hidden = true; setSaveState(pendingImages.size ? "画像を保存中…" : "端末に保存済み", pendingImages.size ? "saving" : "saved");
      return { ok: true, candidate: merged, hasPendingEdits };
    }
    catch (error) {
      if (handleConflict(error)) return { ok: false };
      status.textContent = "下書きを保存できませんでした。編集内容は保持されています。空き容量を確認するか、もう一度お試しください。";
      localWriteFailed = true;
      document.querySelector("#retrySave").hidden = false;
      setSaveState("端末に保存できません", "error");
      return { ok: false };
    }
  });
}

function removeUnreferencedImages() {
  const referenced = new Set(draft.steps.map((step) => step.screenshotId).filter(Boolean));
  draft.screenshots = draft.screenshots.filter((image) => referenced.has(image.id));
}
function screenshotFor(step) { return draft.screenshots.find((item) => item.id === step?.screenshotId); }

function imageUploadError(error, replacing = false) {
  if (error?.message === "IMAGE_TYPE_UNSUPPORTED") return "PNG、JPEG、WebPの画像を選んでください。";
  if (error?.message === "IMAGE_INPUT_TOO_LARGE") return "画像が10MBを超えています。10MB以下の画像を選んでください。";
  if (error?.message === "IMAGE_OUTPUT_TOO_LARGE") return "画像を変換した結果、10MBを超えました。解像度を下げるか、別の画像を選んでください。";
  if (error?.message === "IMAGE_PIXELS_TOO_LARGE") return "画像の解像度が高すぎます。縦横12,000px以下、合計4,000万画素以内の画像を選んでください。";
  if (error?.message === "IMAGE_TOTAL_TOO_LARGE") return "画像の合計サイズが大きすぎます。画像を減らすか、小さい画像を選んでください。";
  if (error?.message === "IMAGE_COUNT_LIMIT") return "画像は100件まで追加できます。";
  if (error?.message === "IMAGE_DECODE_TIMEOUT") return "画像の読み込みに時間がかかっています。別の画像を選ぶか、もう一度お試しください。";
  if (error?.message === "IMAGE_DIMENSIONS_INVALID") return "画像の大きさを確認できませんでした。別の画像を選んでください。";
  return replacing ? "画像を差し替えられませんでした。元の内容は変更されていません。もう一度お試しください。" : "画像を追加できませんでした。元の内容は変更されていません。もう一度お試しください。";
}

function hasPendingReplacement(step) {
  return pendingImages.has(step.id) || Boolean(step.screenshotId && draft.steps.some(
    (entry) => entry.screenshotId === step.screenshotId && pendingImages.has(entry.id)
  ));
}

function syncImageReview(canvas) {
  const area = canvas?.closest(".screenshot-area");
  if (!area) return;
  const step = draft.steps.find((entry) => entry.id === canvas.dataset.stepId);
  if (!step) return;
  const waiting = hasPendingReplacement(step);
  for (const inspect of area.querySelectorAll("[data-inspect-image], [data-inspect-natural], .frame-tools button")) {
    inspect.disabled = waiting || canvas.dataset.previewRendered !== "true" || canvas.width < 2 || canvas.height < 2;
  }
  const guidance = area.querySelector("[data-review-guidance]");
  if (!guidance) return;
  const message = !waiting ? guidance.dataset.reviewGuidance : pendingImages.has(step.id)
    ? "画像を差し替え中です。保存後に新しい画像を確認してください。"
    : "同じ画像を使う別の手順で差し替え中です。完了後にこの画像を確認してください。";
  if (guidance.textContent !== message) guidance.textContent = message;
  for (const control of area.querySelectorAll("[data-confirm-image], [data-confirm-next]")) {
    control.disabled = waiting || canvas.dataset.previewRendered !== "true";
  }
}

async function drawPreview(canvas, screenshot) {
  try {
    await paintReaderImage(canvas, screenshot, () => canvas.isConnected);
    if (!canvas.isConnected) return;
    const step = draft.steps.find((entry) => entry.id === canvas.dataset.stepId);
    if (step && shownReplacements.has(step.id)) {
      const context = canvas.getContext("2d");
      context.save(); context.strokeStyle = "#1768c4"; context.lineWidth = Math.max(2, canvas.width / 500); context.setLineDash([8, 5]);
      for (const region of replacementRegions(step)) context.strokeRect(region.x * canvas.width, region.y * canvas.height, region.width * canvas.width, region.height * canvas.height);
      context.restore();
    }
    canvas.style.visibility = "visible"; canvas.dataset.previewRendered = "true";
    canvas.setAttribute("aria-label", "記録した画面。クリックして画像を調整");
    syncImageReview(canvas);
  } catch {
    if (!canvas.isConnected) return;
    const step = draft.steps.find((entry) => entry.id === canvas.dataset.stepId);
    if (!step) return;
    const restore = canvas.closest(".screenshot-area")?.contains(document.activeElement);
    displayFailures.add(step.id);
    renderStepArticle(step); renderListOnly();
    if (restore && step.id === selectedStepId && !document.querySelector("dialog[open]")) focusReviewTarget();
  }
}

async function openImageEditor(step, initialTool = "select") {
  const screenshot = screenshotFor(step);
  if (!screenshot || pendingImages.has(step.id) || displayFailures.has(step.id)) return;
  imageDialog.querySelector(".advanced-tools").open = ["crop", "rectangle", "mask", "ellipse"].includes(initialTool);
  closePanels(); activeImageEditor?.dispose();
  const opener = document.activeElement;
  const editorBitmap = { id: screenshot.id, dataUrl: screenshot.dataUrl };
  const syntheticPerson = replacementPeople.get(screenshot.id) || syntheticPersonForReplacementAnnotations(screenshot.annotations, createSyntheticPerson());
  replacementPeople.set(screenshot.id, syntheticPerson);
  const editor = createImageEditor({ dialog: imageDialog, canvas: document.querySelector("#imageEditorCanvas"), screenshot,
    inline: true, initialTool, syntheticPerson,
    onStateChange(state) {
      const editing = state !== "closed";
      for (const id of ["save", "share", "mobileShare", "exportPdf", "exportWord", "exportPowerPoint"]) {
        const action = document.getElementById(id);
        if (!action) continue;
        action.disabled = editing || (officeExportInFlight && id.startsWith("export"));
        if (editing) action.title = "画像の変更を適用してから保存・共有・書き出しへ進めます";
        else if (id === "save") action.title = action.getAttribute("aria-label");
        else action.removeAttribute("title");
      }
      if (editing && officeExportInFlight) officeEditStarted = true;
      if (editing) editorViewStates.set(step.id, state);
      else editorViewStates.delete(step.id);
      renderListOnly();
    },
    onSave: async (next) => {
      const currentStep = draft.steps.find((entry) => entry.id === step.id);
      const currentScreenshot = screenshotFor(currentStep);
      if (!currentStep || !currentScreenshot || currentScreenshot.id !== editorBitmap.id || currentScreenshot.dataUrl !== editorBitmap.dataUrl) return false;
      const result = await persistCandidate(() => {
        const candidate = structuredClone(draft);
        const candidateScreenshot = candidate.screenshots.find((item) => item.id === editorBitmap.id);
        if (!candidateScreenshot || candidateScreenshot.dataUrl !== editorBitmap.dataUrl) throw new Error("IMAGE_EDITOR_STALE");
        const previousAnnotations = candidateScreenshot.annotations || [];
        const previousMasks = candidateScreenshot.masks || [];
        candidateScreenshot.annotations = next.annotations; candidateScreenshot.masks = next.masks;
        if (next.dataUrl) { if (dataUrlBytes(next.dataUrl) > MAX_IMAGE_BYTES) throw new RangeError("IMAGE_OUTPUT_TOO_LARGE"); assertImageCapacity(candidate, next.dataUrl, candidateScreenshot.id); candidateScreenshot.dataUrl = next.dataUrl; if (next.privacyReview) { candidateScreenshot.privacyReview = next.privacyReview; candidate.steps.filter((entry) => entry.screenshotId === candidateScreenshot.id && entry.privacyReview).forEach((entry) => { entry.privacyReview = next.privacyReview; }); } }
        const imageChanged = (next.dataUrl && next.dataUrl !== editorBitmap.dataUrl)
          || JSON.stringify(previousAnnotations) !== JSON.stringify(next.annotations)
          || JSON.stringify(previousMasks) !== JSON.stringify(next.masks);
        if (imageChanged) {
          candidateScreenshot.privacyReview = reviewAfterImageChange(candidateScreenshot.privacyReview);
          candidate.steps.filter((entry) => entry.screenshotId === candidateScreenshot.id).forEach((entry) => {
            entry.privacyReview = structuredClone(candidateScreenshot.privacyReview);
            // A replacement on a different copy owns that step's queued version.
            if (pendingImages.has(entry.id) || uploadFailures.has(entry.id)) return;
            entry.imageState = { ...(entry.imageState || {}), status: "protected", reason: null, attempts: entry.imageState?.attempts || 0, version: (entry.imageState?.version || 0) + 1 };
          });
        }
        return candidate;
      }, "画像を更新して、この端末に保存しました。");
      if (!result.ok) return false;
      const renderedStep = draft.steps.find((entry) => entry.id === step.id);
      if (renderedStep) { renderStepArticle(renderedStep); updateContextTools(renderedStep); }
      updateHistoryButtons();
      return detail.querySelector(".image-edit-button");
    },
    onClose(reason) {
      workSurface.hidden = false;
      contextTools.hidden = false;
      updateImageSummary();
      if (reason !== "cancel") return;
      // Closing a drawer returns focus to its trigger. A breakpoint change
      // can hide either that trigger or the original desktop tool.
      if (selectedStepId !== step.id) return;
      const canReturn = opener && opener !== document.body && !opener.disabled && opener.getClientRects().length;
      focusInEditor(canReturn ? opener : detail.querySelector(".image-edit-button"));
    }
  });
  editor.screenshotId = editorBitmap.id; editor.stepId = step.id; activeImageEditor = editor;
  workSurface.hidden = true; contextTools.hidden = true;
  await editor.open();
}

function renderScreenshot(step) {
  const screenshot = screenshotFor(step);
  const state = imageStatus(step);
  const area = document.createElement("div"); area.className = "screenshot-area";
  const visibleImage = screenshot && !displayFailures.has(step.id) && state !== "none";
  const hasFrame = visibleImage && validPracticeRectangles(screenshot.annotations).length > 0;
  if (visibleImage) {
    const preview = document.createElement("div"); preview.className = "screenshot-preview";
    preview.dataset.zoomed = String(previewZoom > 1); preview.style.setProperty("--preview-zoom", `${previewZoom * 100}%`);
    const canvas = document.createElement("canvas"); canvas.className = "screenshot-canvas"; canvas.tabIndex = 0; canvas.setAttribute("role", "button"); canvas.setAttribute("aria-label", "記録した画面を読み込み中"); canvas.dataset.stepId = step.id;
    if (pendingImages.has(step.id)) canvas.setAttribute("aria-disabled", "true");
    canvas.addEventListener("click", () => openImageEditor(step));
    canvas.addEventListener("keydown", (event) => { if (["Enter", " "].includes(event.key)) { event.preventDefault(); openImageEditor(step); } });
    preview.append(canvas); area.append(preview);
    canvas.__screenshot = screenshot; previewObserver.observe(canvas);
  } else {
    const placeholder = document.createElement("div"); placeholder.className = "image-state-placeholder"; placeholder.dataset.state = state;
    const heading = document.createElement("strong"); heading.textContent = imageLabel(step);
    const explanation = document.createElement("p");
    explanation.textContent = ["queued", "capturing"].includes(state) ? "説明の編集や、ほかの手順への移動を続けられます。"
      : state === "none" ? "この手順は、操作の説明だけで伝えます。"
      : step.imageState?.reason === "screen_changed"
        ? "記録中に画面が変わりました。同じ操作を繰り返さず、正しい画像を追加するか、説明だけの手順にしてください。"
        : "画像を追加するか、説明だけの手順に変更できます。";
    placeholder.append(heading, explanation);
    const recovery = document.createElement("div"); recovery.className = "image-state-actions";
    if (!["queued", "capturing"].includes(state)) {
      recovery.append(button("画像を追加", () => detail.querySelector("input[type=file]")?.click()));
      if (state !== "none") recovery.append(button("説明だけの手順にする", () => makeTextOnly(step)));
      if (displayFailures.has(step.id)) {
        heading.id = "review-image-failure";
        const retry = button("もう一度読み込む", () => {
          displayFailures.delete(step.id);
          renderStepArticle(step);
          renderListOnly();
          focusReviewTarget();
        });
        retry.setAttribute("aria-describedby", heading.id);
        recovery.prepend(retry);
      }
    }
    placeholder.append(recovery); area.append(placeholder);
  }
  const actionRow = document.createElement("div"); actionRow.className = "image-action-row";
  // At fit size the decision follows the picture in both visual and Tab
  // order. While panning keep zoom controls directly beside the picture.
  const placeReview = panel => {
    if (previewZoom === 1) actionRow.before(panel);
    else actionRow.after(panel);
  };
  const badge = document.createElement("span"); badge.className = "image-status"; badge.dataset.state = state === "protected" ? "review" : state; badge.textContent = imageLabel(step); actionRow.append(badge);
  if (visibleImage) {
    const edit = button("画像を編集", () => openImageEditor(step), "image-edit-button quiet"); edit.setAttribute("aria-label", edit.textContent); edit.prepend(icon("edit")); edit.dataset.editorTrigger = screenshot.id; edit.disabled = pendingImages.has(step.id); actionRow.append(edit);
    const inspectLabel = hasFrame ? "操作箇所を拡大" : "拡大して確認";
    const inspectCurrent = trigger => {
      const current = draft.steps.find(item => item.id === selectedStepId);
      const canvas = area.querySelector(".screenshot-canvas");
      if (!current || current.id !== step.id || !canvas?.isConnected || canvas.dataset.previewRendered !== "true" ||
          hasPendingReplacement(current) || screenshotFor(current)?.id !== screenshot.id || document.querySelector("dialog[open]")) return;
      // Only enlarge the already-composited pixels of this mounted step.
      openZoom(canvas, current, screenshot, trigger);
    };
    const inspect = button("", () => inspectCurrent(inspect), "inspect-image quiet");
    inspect.dataset.inspectImage = "";
    inspect.disabled = true;
    inspect.title = inspectLabel;
    inspect.setAttribute("aria-label", inspectLabel);
    inspect.setAttribute("aria-haspopup", "dialog");
    const caption = document.createElement("span");
    caption.textContent = inspectLabel;
    inspect.append(icon("magnify"), caption);
    actionRow.append(inspect);
    const zoom = document.createElement("div"); zoom.className = "zoom-controls";
    const label = document.createElement("span"); label.textContent = `${Math.round(previewZoom * 100)}%`;
    label.title = "全体表示を100%とした倍率";
    const updateZoom = (next) => {
      const wasFit = previewZoom === 1;
      previewZoom = Math.max(1, Math.min(3, next));
      const review = area.querySelector(".review-remaining")?.closest(".image-state-actions");
      if (review && wasFit !== (previewZoom === 1)) placeReview(review);
      const preview = area.querySelector(".screenshot-preview");
      preview.dataset.zoomed = String(previewZoom > 1);
      preview.style.setProperty("--preview-zoom", `${previewZoom * 100}%`);
      label.textContent = `${Math.round(previewZoom * 100)}%`;
      // Moving between side-by-side review and a zoomed picture can place
      // these controls above or below the visible part of the work surface.
      const focused = zoom.querySelector(":focus");
      if (focused) {
        const bounds = workSurface.closest(".layout").getBoundingClientRect();
        const control = focused.getBoundingClientRect();
        if (control.top < bounds.top + 3 || control.bottom > bounds.bottom - 3) {
          focused.scrollIntoView({ block: "end", inline: "nearest" });
        }
      }
      rememberView();
    };
    const minus = button("−", () => updateZoom(previewZoom - .25)); minus.setAttribute("aria-label", "表示を縮小");
    const plus = button("＋", () => updateZoom(previewZoom + .25)); plus.setAttribute("aria-label", "表示を拡大");
    const reset = button("全体表示", () => updateZoom(1), "quiet");
    minus.replaceChildren(icon("minus")); plus.replaceChildren(icon("plus"));
    const natural = button("原寸", () => inspectCurrent(natural), "quiet");
    natural.dataset.inspectNatural = "";
    natural.title = "画像を原寸で左上から確認";
    natural.setAttribute("aria-label", natural.title);
    natural.setAttribute("aria-haspopup", "dialog");
    natural.disabled = true;
    zoom.append(minus, label, plus, reset); actionRow.append(zoom, natural);
  }
  area.append(actionRow);
  if (["protected", "failed"].includes(state) && visibleImage) {
    const recovery = document.createElement("div"); recovery.className = "image-state-actions";
    const privacy = screenshot.privacyReview || step.privacyReview;
    // Unsupported protected surfaces need a replacement or an explicit text-only
    // choice. A generic acknowledgement cannot turn those pixels into success.
    const manualReview = privacy?.reasonCodes?.includes("manual_image_review");
    if (manualReview || uploadFailures.has(step.id)) {
      const keepOriginal = uploadFailures.has(step.id);
      const canAdvance = !keepOriginal && unresolvedSteps().some((other) => other.id !== step.id && other.screenshotId !== step.screenshotId);
      const confirm = button(keepOriginal ? "元の画像を使う" : "確認済みにする",
        () => confirmImage(step), canAdvance ? "confirm-current secondary" : "confirm-image");
      if (!canAdvance) confirm.prepend(icon("check"));
      confirm.dataset.confirmImage = "";
      confirm.disabled = true;
      const guidance = document.createElement("span");
      guidance.textContent = keepOriginal ? "差し替え前の画像を表示中です。" : "原寸で個人情報や機密を確認";
      guidance.dataset.reviewGuidance = guidance.textContent;
      guidance.setAttribute("role", "status");
      const actions = document.createElement("div");
      actions.className = "review-actions";
      actions.append(confirm);
      if (canAdvance) {
        const advance = button("", () => confirmImage(step, true), "confirm-image");
        const label = document.createElement("span");
        label.append("確認して", document.createElement("wbr"), "次へ");
        advance.append(label, icon("next"));
        advance.dataset.confirmNext = "";
        advance.disabled = true;
        actions.prepend(advance);
      }
      const context = document.createElement("span");
      if (!keepOriginal) {
        const position = document.createElement("strong");
        position.className = "review-remaining";
        context.append(position);
        context.id = "review-context";
        let description = context.id;
        if (state === "protected" && step.kind === "click" && !hasFrame) {
          position.dataset.unframed = "";
          const caution = document.createElement("strong");
          caution.className = "review-frame-check";
          caution.textContent = "再操作せず、押す前と照合";
          context.append(caution);
          area.append(createFrameHelp(step));
          description += " review-frame-hint";
        }
        area.querySelector("canvas").setAttribute("aria-describedby", description);
        for (const control of actions.children) control.setAttribute("aria-describedby", description);
      }
      context.append(guidance);
      recovery.append(context, actions);
    } else {
      recovery.append(button("安全な画像へ差し替える", () => detail.querySelector("input[type=file]")?.click()), button("説明だけの手順にする", () => makeTextOnly(step)));
    }
    if (manualReview && !uploadFailures.has(step.id)) placeReview(recovery);
    else area.append(recovery);
  }
  if (state === "ready") {
    if (unframedClick(step)) area.append(frameAdvice(step));
    offerNextReview(actionRow, step);
  }
  const uploadPanel = createUploadPanel(step, screenshot);
  // The input remains in the selected article for accessible file selection;
  // the replacement controls are progressively disclosed below the caption.
  const uploadDetails = document.createElement("details"); uploadDetails.className = "advanced-actions image-file-actions";
  const summary = document.createElement("summary"); summary.textContent = screenshot ? "画像を差し替える" : "画像を追加する";
  uploadDetails.append(summary, uploadPanel); uploadDetails.open = uploadFailures.has(step.id); area.append(uploadDetails);
  return area;
}

// Only the observable state is known. Selection copies and undo discard
// raw capture targets. Never guess a location or claim that the page changed.
function unframedClick(step) {
  if (step.kind !== "click" || imageStatus(step) !== "ready") return false;
  const screen = screenshotFor(step);
  return Boolean(screen && !validPracticeRectangles(screen.annotations).length);
}

function frameAdvice(step) {
  const advice = document.createElement("details");
  advice.className = "frame-advice";
  const summary = document.createElement("summary");
  summary.textContent = "操作枠なし（練習では閲覧のみ）";
  advice.append(summary, createFrameHelp(step, true));
  advice.addEventListener("toggle", () => {
    // A short scroll container can clip the entire canvas when the output
    // dialog returns to this disclosure. Keep actions gated on painted pixels.
    if (advice.open) paintMountedPreview(advice.closest(".screenshot-area")?.querySelector(".screenshot-canvas"));
  });
  return advice;
}

function createFrameHelp(step, ready = false) {
  const help = document.createElement("div");
  help.className = ready ? "frame-tools" : "frame-tools review-frame-help";
  const hint = document.createElement("p");
  hint.id = "review-frame-hint";
  hint.textContent = "処理中の画像には枠を付けません。操作を繰り返さず、押す前の画像に差し替えます。枠は説明と合う画像だけに追加します。";
  if (!ready) hint.textContent += "枠なしでも個人情報や機密の確認が必要です。";
  if (draft.steps.some(entry => entry.id !== step.id && entry.screenshotId === step.screenshotId)) {
    hint.textContent += "追加した枠は、同じ画像を使う手順すべてに反映されます。";
  }
  const replace = button("画像の差し替えへ", () => {
    const panel = help.closest("article")?.querySelector(".image-file-actions");
    if (!panel || hasPendingReplacement(step)) return;
    panel.open = true;
    focusInEditor(panel.querySelector("button"));
  });
  const mark = button("枠を追加", () => {
    if (help.isConnected && !hasPendingReplacement(step)) openImageEditor(step, "rectangle");
  });
  mark.setAttribute("aria-haspopup", "dialog");
  for (const action of [replace, mark]) action.setAttribute("aria-describedby", hint.id);
  replace.disabled = mark.disabled = true;
  help.append(hint, replace, mark);
  return help;
}

function offerNextReview(actionRow, step) {
  if (!unresolvedSteps().some(other => other.id !== step.id)) return;
  const shortcut = button("次の要確認へ", goToReview, "next-review text-button");
  shortcut.append(icon("next"));
  actionRow.append(shortcut);
}

function createUploadPanel(renderedStep, screenshot) {
  const panel = document.createElement("div"); panel.className = screenshot ? "image-upload-panel image-replace" : "image-upload-panel";
  const hint = document.createElement("span"); hint.textContent = screenshot ? "この画像の注釈と追加の保護設定は引き継がれません。適用後は取り消せます。PNG・JPEG・WebP、10MB以下。" : "PNG・JPEG・WebP、10MB以下。追加後に画像の内容を確認してください。";
  const uploadButton = button(screenshot ? "画像を選び直す" : "画像を選ぶ", () => fileInput.click());
  const fileInput = document.createElement("input"); fileInput.type = "file"; fileInput.accept = [...ACCEPTED_IMAGE_TYPES].join(","); fileInput.tabIndex = -1; fileInput.setAttribute("aria-hidden", "true");
  const message = document.createElement("p"); message.className = "image-upload-message"; message.hidden = true; message.setAttribute("role", "status");
  fileInput.addEventListener("change", () => {
    // A completed replacement on another step may have cloned the draft.
    const step = draft.steps.find((entry) => entry.id === renderedStep.id);
    const file = fileInput.files?.[0];
    if (!file || !step || step.screenshotId !== renderedStep.screenshotId || pendingImages.has(step.id)) return;
    const priorState = structuredClone(step.imageState);
    const version = (step.imageState?.version || 0) + 1;
    step.imageState = { status: "queued", reason: null, attempts: (step.imageState?.attempts || 0) + 1, version };
    uploadButton.disabled = true; message.hidden = false; message.dataset.state = "pending"; message.textContent = "画像を確認して端末に保存しています…";
    let resolvePending;
    const pending = new Promise((resolve) => { resolvePending = resolve; });
    // Register before the first asynchronous file read, not just before IDB.
    pendingImages.set(step.id, { promise: pending, version });
    if (step.id === selectedStepId) {
      updateContextTools(step);
      const edit = detail.querySelector(".image-edit-button");
      if (edit) edit.disabled = true;
      detail.querySelector(".screenshot-canvas")?.setAttribute("aria-disabled", "true");
    }
    syncImageReview(detail.querySelector(".screenshot-canvas"));
    renderListOnly(); updateImageSummary();
    const stillCurrent = () => draft.steps.find((entry) => entry.id === step.id)?.imageState?.version === version;
    (async () => {
      let timer; let succeeded = false; let shouldRestoreFocus = false;
      try {
        const normalized = await Promise.race([normalizeUploadedImage(file), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("IMAGE_DECODE_TIMEOUT")), 30_000); })]);
        clearTimeout(timer);
        if (!stillCurrent()) return;
        const result = await persistCandidate(() => {
          const candidate = structuredClone(draft); const targetStep = candidate.steps.find((item) => item.id === step.id);
          if (!targetStep || targetStep.imageState?.version !== version) throw new Error("IMAGE_UPLOAD_STALE");
          const target = candidate.screenshots.find((item) => item.id === targetStep.screenshotId);
          const shared = target && candidate.steps.some((entry) => entry.id !== step.id && entry.screenshotId === target.id);
          assertImageCapacity(candidate, normalized.dataUrl, target && !shared ? target.id : null);
          const next = { id: target && !shared ? target.id : crypto.randomUUID(), dataUrl: normalized.dataUrl, annotations: [], masks: [], privacyReview: manualImageReview() };
          if (target && !shared) candidate.screenshots[candidate.screenshots.indexOf(target)] = next; else candidate.screenshots.push(next);
          targetStep.screenshotId = next.id; targetStep.imageState = { status: "protected", reason: null, attempts: targetStep.imageState.attempts, version }; targetStep.privacyReview = next.privacyReview;
          return candidate;
        }, "画像を端末に保存しました。公開できない情報が残っていないか確認してください。");
        if (!result.ok) throw new Error("IMAGE_PERSIST_FAILED");
        succeeded = true;
        shouldRestoreFocus = (activeImageEditor?.stepId === step.id && imageDialog.open) || [document.body, fileInput, uploadButton].includes(document.activeElement);
        uploadFailures.delete(step.id); displayFailures.delete(step.id);
        if (activeImageEditor?.stepId === step.id) { activeImageEditor.dispose(); activeImageEditor = null; workSurface.hidden = false; contextTools.hidden = false; }
      } catch (error) {
        if (!stillCurrent()) return;
        shouldRestoreFocus = [document.body, fileInput, uploadButton].includes(document.activeElement);
        const current = draft.steps.find((entry) => entry.id === step.id);
        if (current) {
          current.imageState = { status: "failed", reason: null, attempts: current.imageState?.attempts || 1, version };
          const previousFailure = uploadFailures.get(step.id);
          uploadFailures.set(step.id, { priorState: previousFailure ? previousFailure.priorState : priorState, message: imageUploadError(error, Boolean(screenshot)) });
        }
        message.textContent = imageUploadError(error, Boolean(screenshot)); message.hidden = false; message.dataset.state = "error";
        status.textContent = "画像欄の案内を確認してください。元の画像は保持しています。";
        await persist("画像を準備できませんでした。画像欄から再試行できます。");
      } finally {
        clearTimeout(timer);
        const current = draft.steps.find((entry) => entry.id === step.id);
        if (pendingImages.get(step.id)?.version === version) {
          const failed = current?.imageState?.version === version && current.imageState.status === "failed";
          settleUploadHistory(step.id, version, priorState, failed ? current.imageState : null);
          pendingImages.delete(step.id);
        }
        resolvePending(); fileInput.value = ""; uploadButton.disabled = false;
        if (current && selectedStepId === step.id) { renderStepArticle(current); if (shouldRestoreFocus) detail.querySelector(succeeded ? ".image-edit-button" : ".image-upload-panel button")?.focus({ preventScroll: true }); }
        else if (screenshot && draft.steps.some((entry) => entry.id === selectedStepId && entry.screenshotId === screenshot.id)) {
          syncImageReview(detail.querySelector(".screenshot-canvas"));
        }
        renderListOnly(); updateImageSummary();
        if (!localWriteFailed) {
          const processing = pendingImages.size > 0;
          setSaveState(processing ? "画像を保存中…" : "端末に保存済み", processing ? "saving" : "saved");
          if (succeeded && !processing) status.textContent = "画像を端末に保存しました。公開できない情報が残っていないか確認してください。";
        }
      }
    })();
  });
  const failure = uploadFailures.get(renderedStep.id);
  if (failure) { message.hidden = false; message.dataset.state = "error"; message.textContent = failure.message; }
  panel.append(hint, uploadButton, fileInput, message); return panel;
}

async function confirmImage(step, advance = false) {
  const currentStep = draft.steps.find((entry) => entry.id === step.id);
  const shown = detail.querySelector(".screenshot-canvas");
  if (!currentStep || hasPendingReplacement(currentStep) || currentStep.id !== selectedStepId ||
      shown?.dataset.previewRendered !== "true" || shown.dataset.stepId !== currentStep.id ||
      currentStep.screenshotId !== step.screenshotId || currentStep.imageState?.version !== step.imageState?.version) return;
  if (panelTrigger || document.querySelector("dialog[open]")) return;
  if (closeEditorMenus()) {
    focusReviewTarget();
    status.textContent = "メニューを閉じました。画像を見てから、もう一度確認してください。";
    return;
  }
  remember(); const screenshot = screenshotFor(currentStep);
  const failure = uploadFailures.get(currentStep.id);
  if (failure) {
    currentStep.imageState = failure.priorState || { status: screenshot ? "ready" : "unavailable", reason: null, attempts: 0, version: 1 };
    uploadFailures.delete(currentStep.id);
    renderStepArticle(currentStep);
    renderListOnly();
    focusReviewTarget();
    await persist();
    return;
  }
  uploadFailures.delete(currentStep.id); displayFailures.delete(currentStep.id);
  if (screenshot?.privacyReview) screenshot.privacyReview.reviewRequired = false;
  const linkedSteps = screenshot ? draft.steps.filter((entry) => entry.screenshotId === screenshot.id) : [currentStep];
  for (const linkedStep of linkedSteps) {
    // Reviewing the shared source cannot resolve another step's failed replacement.
    if (linkedStep.id !== currentStep.id && (uploadFailures.has(linkedStep.id) || linkedStep.imageState?.status === "failed")) continue;
    if (linkedStep.privacyReview) linkedStep.privacyReview.reviewRequired = false;
    setImageState(linkedStep, "ready");
  }
  const action = detail.querySelector(advance ? "[data-confirm-next]" : "[data-confirm-image]");
  const version = currentStep.imageState.version;
  for (const control of detail.querySelectorAll("[data-confirm-image], [data-confirm-next]")) control.disabled = true;
  // A fast Tab after Enter belongs to the transition, not the old image's
  // edit button. A second Tab or an explicit edit is still free to leave it.
  const transition = document.createElement("span");
  if (advance && action) {
    transition.tabIndex = 0;
    transition.className = "review-saving";
    transition.textContent = "保存して次の画像へ移動中…";
    action.after(transition);
  }
  const saved = await persist("手順" + currentStep.order + "の画像を確認済みにしました。");
  const renderedStep = draft.steps.find((entry) => entry.id === currentStep.id);
  const restoreFocus = action?.isConnected && selectedStepId === currentStep.id &&
    (document.activeElement === document.body || document.activeElement === transition);
  transition.remove();
  // A delayed save cannot change the user's selection or interrupt a newer edit.
  if (advance && saved && action?.isConnected && renderedStep?.imageState?.version === version &&
      selectedStepId === currentStep.id && !imageDialog.open && !panelTrigger &&
      (restoreFocus || document.activeElement === action) && nextUnresolved()) {
    goToReview();
    return;
  }
  // The user may have tabbed into the image tools while the save was in
  // flight. The pixels didn't change. Keep their focus, zoom and open panels.
  if (action?.isConnected && renderedStep?.imageState?.version === version &&
      selectedStepId === currentStep.id && imageStatus(renderedStep) === "ready") {
    const area = action.closest(".screenshot-area");
    const badge = area.querySelector(".image-status");
    badge.dataset.state = "ready";
    badge.textContent = imageLabel(renderedStep);
    shown.removeAttribute("aria-describedby");
    action.closest(".image-state-actions").remove();
    const help = area.querySelector(".review-frame-help");
    if (help?.contains(document.activeElement)) focusInEditor(area.querySelector(".image-edit-button"));
    if (unframedClick(renderedStep)) {
      const note = frameAdvice(renderedStep);
      if (help) help.replaceWith(note);
      else area.querySelector(".image-file-actions")?.before(note);
      syncImageReview(shown);
    } else help?.remove();
    offerNextReview(area.querySelector(".image-action-row"), renderedStep);
    updateContextTools(renderedStep);
    if (area.contains(document.activeElement)) focusInEditor(document.activeElement);
  } else if (renderedStep) renderStepArticle(renderedStep);
  renderListOnly();
  if (restoreFocus) {
    if (saved && !resumeOutput.hidden && !resumeOutput.disabled) resumeOutput.focus();
    else focusInEditor(detail.querySelector(".next-review") ?? detail.querySelector(".next-step:not(:disabled), textarea"));
  }
}
async function makeTextOnly(step) {
  step = draft.steps.find((current) => current.id === step.id);
  if (!step || pendingImages.has(step.id)) return;
  remember(); delete step.screenshotId; delete step.privacyReview; setImageState(step, "none"); removeUnreferencedImages();
  displayFailures.delete(step.id); uploadFailures.delete(step.id); renderStepArticle(step); renderListOnly();
  const saved = await persist("説明だけの手順として、この端末に保存しました。");
  if (saved && selectedStepId === step.id && !resumeOutput.hidden && document.activeElement === document.body) resumeOutput.focus();
}
function updateContextTools(step) {
  const screenshot = screenshotFor(step); const canEdit = Boolean(screenshot) && !pendingImages.has(step.id) && !displayFailures.has(step.id) && imageStatus(step) !== "none";
  contextTools.querySelectorAll("[data-open-tool]").forEach((button) => { button.disabled = !canEdit; });
  const review = screenshot?.privacyReview || step.privacyReview;
  const manualReview = review?.reasonCodes?.includes("manual_image_review");
  const confirmed = imageStatus(step) === "ready" && wasManuallyReviewed(screenshot);
  const regions = replacementRegions(step);
  const showReplacements = !manualReview && (regions.length > 0 || review?.replacementCount > 0);
  const summary = document.querySelector("#privacySummary");
  if (!screenshot) summary.textContent = "画像を追加すると編集できます。";
  else if (confirmed) summary.textContent = "確認済みの画像を表示しています";
  else if (manualReview && review.reviewRequired) summary.textContent = "記録した画像は自動で加工されません。必要な箇所を隠してから確認してください。";
  else if (showReplacements) summary.textContent = (review.replacementCount || regions.length) + "か所を架空値に置換";
  else summary.textContent = "画像と説明の内容を確認してください。";
  const privacyDetail = document.querySelector("#privacyDetail");
  privacyDetail.hidden = !screenshot || !shownReplacements.has(step.id);
  const toggle = document.querySelector("#reviewPrivacy");
  toggle.setAttribute("aria-expanded", String(!privacyDetail.hidden));
  if (confirmed) privacyDetail.textContent = "内容を変更した場合は、保存・共有前にもう一度確認してください。";
  else if (manualReview && review.reviewRequired) privacyDetail.textContent = "表示中の画像に個人情報が写っていないか確認し、必要なら画像編集で黒塗りや置換を適用してください。";
  else if (review?.reviewRequired) privacyDetail.textContent = "安全な置換を確認できない領域があります。安全な画像へ差し替えるか、説明だけの手順に変更してください。";
  else if (showReplacements) privacyDetail.textContent = "置換した箇所のほかに個人情報や機密が残っていないか、画像全体を確認してください。";
  else privacyDetail.textContent = "この画像には目視確認の記録がありません。保存・共有前に画像全体を確認し、必要な箇所を黒塗り・置換してください。";
  if (regions.length) {
    const list = document.createElement("ol"); list.className = "replacement-list";
    const labels = { name: "氏名", person: "氏名", company: "所属", organization: "所属", address: "住所", email: "メール", phone: "電話", identifier: "番号", date: "日付", secret: "秘密情報" };
    for (const region of regions) { const item = document.createElement("li"); item.textContent = `${labels[region.kind] || "置換"}：${region.text}`; list.append(item); }
    privacyDetail.append(list);
  } else if (review?.replacementCount) { const note = document.createElement("p"); note.textContent = "この画像には置換位置の情報がありません。画像全体で確認してください。"; privacyDetail.append(note); }
  toggle.textContent = showReplacements
    ? (privacyDetail.hidden ? "置換箇所を確認" : "置換箇所の表示を閉じる")
    : (privacyDetail.hidden ? "確認案内を表示" : "確認案内を閉じる");
  toggle.disabled = !screenshot;
  const actions = document.querySelector("#contextImageActions"); actions.replaceChildren(button(screenshot ? "画像を差し替える" : "画像を追加する", () => { closePanels(); const details = detail.querySelector(".image-file-actions"); details.open = true; details.querySelector("button")?.focus(); }), button("説明だけの手順にする", () => makeTextOnly(step)));
  for (const action of actions.querySelectorAll("button")) action.disabled = pendingImages.has(step.id);
}
function renderStepArticle(step) {
  if (step.id !== selectedStepId) return;
  const article = detail.querySelector(`[data-step-id="${CSS.escape(step.id)}"]`);
  if (!article) return render();
  const oldCanvas = article.querySelector(".screenshot-canvas");
  if (oldCanvas) releasePreview(oldCanvas);
  article.querySelector(".image-file-actions")?.remove();
  article.querySelector(".screenshot-area")?.replaceWith(renderScreenshot(step));
  const uploadDetails=article.querySelector(".image-file-actions");if(uploadDetails)article.append(uploadDetails);
  updateContextTools(step); updateImageSummary(); applyBranding();
}
function revealStepRow(preferred) {
  const selected = preferred ?? steps.querySelector('[aria-current="step"]');
  if (!selected || !steps.clientHeight) return;
  const row = selected.getBoundingClientRect(); const viewport = steps.getBoundingClientRect();
  // Scroll only the rail: scrollIntoView can move the image work surface or page.
  if (row.top < viewport.top + 8) steps.scrollTop += row.top - viewport.top - 8;
  else if (row.bottom > viewport.bottom - 8) steps.scrollTop += row.bottom - viewport.bottom + 8;
}
// In short windows keep both proposal actions together above the image.
const suggestions = document.querySelector("#recordingSuggestions");
const shortDesktop = matchMedia("(min-width: 769px) and (max-height: 560px)");
function placeSuggestions() {
  const active = document.activeElement;
  const group = shortDesktop.matches ? workSurface : stepNavigation.querySelector(".review-progress");
  if (suggestions.parentElement !== group) {
    if (shortDesktop.matches) workSurface.prepend(suggestions);
    else group.append(suggestions);
  }
  if (active?.id === "quickCopy" || active?.id === "quickCopyCompact") {
    const trigger = [document.querySelector("#quickCopy"), document.querySelector("#quickCopyCompact")]
      .find(button => button.getClientRects().length);
    focusInEditor(trigger);
  } else if (suggestions.contains(active)) {
    focusInEditor(active.getClientRects().length ? active : document.querySelector("#openNavigation"));
  }
}
placeSuggestions();
shortDesktop.addEventListener("change", placeSuggestions);
matchMedia("(max-width: 768px)").addEventListener("change", placeSuggestions);
// Portrait and landscape can use different scroll containers.
window.addEventListener("resize", () => {
  const entry = document.activeElement;
  entry?.closest(".instruction-label")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  // Reflow can wrap the last line below the old textarea scroll position.
  // Keep the caret visible without rewriting the value or moving a selection.
  if (entry?.id === "stepInstruction" && entry.selectionStart === entry.value.length) {
    entry.scrollTop = entry.scrollHeight;
  }
});
// Arrow keys can move focus to a row before Enter commits the selection.
new ResizeObserver(() => revealStepRow(steps.querySelector("button:focus"))).observe(steps);

function renderListOnly(changedId) {
  stepList.render(selectedStepId, changedId);
  updateImageSummary();
  if (!changedId) revealStepRow(steps.querySelector("button:focus"));
}
function selectStep(stepId) {
  if (imageDialog.open) { status.textContent = "画像の変更を適用するか、閉じてから手順を移動してください。"; return; }
  if (!draft.steps.some((step) => step.id === stepId)) return;
  selectedStepId = stepId;
  historyGroup = null;
  closePanels();
  render();
  workSurface.scrollTop = 0;
  workSurface.closest(".layout").scrollTop = 0;
}
async function reorderStep(stepId, direction, focusList = false) {
  if (imageDialog.open || stepNavigation.inert) return;
  const moved = stepList.moveWithFeedback(stepId, direction, () => {
    remember();
    moveStep(draft, stepId, direction);
    selectedStepId = stepId;
    render();
    if (focusList) steps.querySelector('[aria-current="step"]')?.focus({ preventScroll: true });
    else detail.querySelector(".step-menu summary")?.focus({ preventScroll: true });
  });
  if (moved) await persist("手順の順序を変更して、この端末に保存しました。");
}
// Keep single-step editing available even beside a wide copy proposal.
// Move the existing multi-step command, including its disabled state, into
// the step menu only when the heading cannot fit all 44px targets.
const headingSize = new ResizeObserver(([entry]) => {
  const row = entry.target;
  if (!row.isConnected) return;
  const command = row.querySelector("#editWording");
  const compact = entry.contentRect.width < 360;
  if (compact === (command.parentElement !== row)) return;
  const active = document.activeElement === command;
  const menu = row.querySelector(".step-menu");
  if (compact) menu.querySelector(".step-controls").prepend(command);
  else row.insertBefore(command, menu);
  writing.refresh();
  if (active) {
    menu.open = false;
    focusInEditor(compact ? menu.querySelector("summary") : command);
  }
});
function render() {
  headingSize.disconnect();
  detail.querySelectorAll(".screenshot-canvas").forEach(releasePreview);
  detail.replaceChildren();
  const step = draft.steps.find((entry) => entry.id === selectedStepId) || draft.steps[0]; selectedStepId = step?.id;
  // Include add, copy, remove, undo and redo as well as direct selection.
  rememberView();
  renderListOnly();
  document.querySelector("#openTools").disabled = !step;
  if (!step) {
    const empty = document.createElement("section");
    empty.className = "editor-empty";
    const heading = document.createElement("h2");
    heading.textContent = "最初の手順を追加しましょう";
    const message = document.createElement("p");
    message.textContent = draft.screenshots.length ? "記録した画像を最初の手順に使えます。" : "操作の説明を入力し、必要に応じて画像を追加できます。";
    const add = button("手順を追加", () => addStepButton.click(), "");
    add.prepend(icon("plus"));
    empty.append(heading, message, add);
    detail.append(empty);
    contextTools.hidden = true;
    return;
  }
  contextTools.hidden = imageDialog.open;
  const article = document.createElement("article"); article.className = "step-article"; article.id = `step-${step.id}`; article.dataset.stepId = step.id;
  const headingRow = document.createElement("div"); headingRow.className = "step-heading";
  const heading = document.createElement("h3");
  const count = document.createElement("span");
  count.textContent = `${step.order} / ${draft.steps.length}`;
  heading.append("手順 ", count);
  function adjacent(direction, label, glyph) {
    const control = button("", () => {
      const index = draft.steps.findIndex((current) => current.id === step.id);
      const destination = draft.steps[index + direction];
      if (!destination) return;
      selectStep(destination.id);
      const focus = detail.querySelector("." + glyph + "-step:not(:disabled)") || detail.querySelector(".step-heading button:not(:disabled)");
      focus?.focus({ preventScroll: true });
    }, "quiet " + glyph + "-step");
    control.title = label;
    control.setAttribute("aria-label", label);
    control.disabled = !draft.steps[step.order - 1 + direction];
    control.append(icon(glyph));
    return control;
  }
  const previous = adjacent(-1, "前の手順", "prev");
  const next = adjacent(1, "次の手順", "next");
  const menu = document.createElement("details"); menu.className = "step-menu"; const summary = document.createElement("summary"); summary.append(icon("more")); summary.setAttribute("aria-label", "手順の操作");
  const controls = document.createElement("div"); controls.className = "step-controls";
  for (const [text, direction, disabled] of [["前へ移動", "up", step.order === 1], ["後へ移動", "down", step.order === draft.steps.length]]) { const move = button(text, () => reorderStep(step.id, direction)); move.disabled = disabled; controls.append(move); }
  const duplicate = button("複製", async () => {
    const position = draft.steps.findIndex((entry) => entry.id === step.id);
    if (position < 0 || draft.steps.length >= 200 || pendingImages.has(step.id)) return;
    remember();
    const copied = structuredClone(draft.steps[position]);
    copied.id = crypto.randomUUID();
    draft.steps.splice(position + 1, 0, copied);
    draft.steps.forEach((entry, index) => { entry.order = index + 1; });
    selectedStepId = copied.id;
    render();
    detail.querySelector("textarea")?.focus();
    await persist("手順を複製しました。");
  });
  duplicate.disabled = draft.steps.length >= 200;
  const remove = button("削除", async () => {
    const index = draft.steps.findIndex((entry) => entry.id === step.id);
    if (index < 0 || pendingImages.has(step.id)) return;
    remember();
    deleteStep(draft, step.id);
    removeUnreferencedImages();
    selectedStepId = draft.steps[index]?.id || draft.steps[index - 1]?.id;
    render();
    detail.querySelector("textarea, .editor-empty button")?.focus();
    await persist("手順を削除しました。取り消すことができます。");
  }, "danger");
  controls.append(duplicate, remove);
  const tools = button("画像ツール", (event) => openPanel("tools", event.currentTarget), "inline-tools secondary");
  tools.prepend(icon("edit"));
  tools.setAttribute("aria-controls", "contextTools");
  tools.setAttribute("aria-expanded", "false");
  const position = document.createElement("div");
  position.className = "step-position";
  position.append(previous, heading, next);
  menu.append(summary, controls);
  headingRow.append(position, menu, tools);
  article.append(headingRow, renderScreenshot(step));
  const improve = button("", () => {
    menu.open = false;
    writing.open(improve);
  }, "text-button");
  improve.id = "editWording";
  improve.setAttribute("aria-haspopup", "dialog");
  improve.setAttribute("aria-controls", "writingDialog");
  const long = document.createElement("span"), short = document.createElement("span");
  long.className = "long-label"; long.textContent = "操作文を整える";
  short.className = "short-label"; short.textContent = "操作文";
  const candidates = document.createElement("span");
  candidates.className = "writing-candidates";
  improve.append(long, short, candidates);
  headingRow.insertBefore(improve, menu);
  const field = document.createElement("div");
  field.className = "instruction-label";
  const label = document.createElement("label");
  label.textContent = "操作の説明";
  const instruction = document.createElement("textarea");
  instruction.id = "stepInstruction";
  label.id = "instructionLabel";
  label.htmlFor = instruction.id;
  instruction.setAttribute("aria-labelledby", label.id);
  function editInstruction() {
    menu.open = false;
    // Keep the same textarea and caret. The picture may fill
    // the whole work surface in a short window.
    instruction.focus({ preventScroll: true });
    field.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  const editText = button("説明", editInstruction, "text-button edit-instruction");
  const verb = document.createElement("span");
  verb.className = "edit-verb";
  verb.textContent = "を編集";
  // Keep user text separate from command labels, even if the
  // instruction itself says "削除" or another command name.
  const excerpt = document.createElement("label");
  excerpt.className = "instruction-summary";
  excerpt.htmlFor = instruction.id;
  excerpt.setAttribute("aria-hidden", "true");
  excerpt.textContent = step.instruction;
  excerpt.addEventListener("click", event => {
    event.preventDefault();
    editInstruction();
  });
  editText.append(verb);
  editText.prepend(icon("type"));
  editText.setAttribute("aria-label", "説明を編集");
  editText.title = "手順" + step.order + "の説明を編集";
  editText.setAttribute("aria-description", "手順" + step.order + "の入力欄へ移動します。");
  editText.setAttribute("aria-controls", instruction.id);
  improve.before(excerpt, editText);
  function returnToStep() {
    focusInEditor(editText);
  }
  const back = button("手順" + step.order + "の先頭へ", returnToStep, "text-button return-to-step");
  back.prepend(icon("back"));
  back.title = "入力を残して手順の先頭に戻る（Esc）";
  instruction.addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
    event.preventDefault();
    returnToStep();
  });
  instruction.placeholder = "例）カレンダーで予約を選びます。";
  instruction.rows = 2;
  instruction.value = step.instruction; instruction.setAttribute("aria-description", "500文字以内");
  function composingInstruction() {
    instruction.dataset.composing = "true";
    if (officeExportInFlight) officeEditStarted = true;
  }
  instruction.addEventListener("compositionstart", composingInstruction);
  // Keep the example outside the saved instruction and out of exports.
  const resultHint = document.createElement("p");
  resultHint.id = "result-instruction-hint";
  resultHint.textContent = "最後は何を見れば完了かを書きましょう。例「更新通知と『確定』の表示を確認します。」";
  const refreshResultHint = () => {
    const last = draft.steps.at(-1);
    resultHint.hidden = last?.id !== step.id || !isResultStep(last, draft.steps);
    if (resultHint.hidden) instruction.removeAttribute("aria-describedby");
    else instruction.setAttribute("aria-describedby", resultHint.id);
  };
  refreshResultHint();
  const updateInstruction = (event) => {
    if (event.isComposing) { composingInstruction(); return; }
    delete instruction.dataset.composing;
    remember(`instruction:${step.id}`);
    instruction.value = Array.from(instruction.value).slice(0, 500).join("");
    updateStepInstruction(draft, step.id, instruction.value);
    excerpt.textContent = instruction.value;
    refreshResultHint();
    persist();
    renderListOnly(step.id);
  };
  instruction.addEventListener("input", updateInstruction); instruction.addEventListener("compositionend", updateInstruction);
  instruction.addEventListener("blur", () => { historyGroup = null; });
  field.append(label, back, resultHint, instruction);
  article.append(field);
  const uploadDetails = article.querySelector(".image-file-actions");
  if (uploadDetails) article.append(uploadDetails);
  detail.append(article);
  updateReviewPosition(unresolvedSteps());
  headingSize.observe(headingRow);
  updateContextTools(step);
  applyBranding();
  writing.refresh();
}
function notifyEditorReady() { if (typeof chrome !== "undefined") chrome.runtime?.sendMessage?.({ type: "editor:ready", draftId: id, ready: true }, () => void globalThis.chrome?.runtime?.lastError); }
addStepButton.addEventListener("click", async () => {
  if (imageDialog.open || draft.steps.length >= 200) return;
  remember(); const previous = selectedStepId; const step = addStep(draft);
  const index = draft.steps.findIndex((entry) => entry.id === previous);
  draft.steps.pop(); draft.steps.splice(index + 1, 0, step); draft.steps.forEach((entry, position) => { entry.order = position + 1; });
  if (!step.screenshotId) setImageState(step, "none");
  selectedStepId = step.id; closePanels(); render(); detail.querySelector("textarea")?.focus(); await persist("手順を追加して、この端末に保存しました。");
});
for (const field of [title, description]) {
  field.addEventListener("input", () => { remember(field.id); draft[field.id] = field.value; persist(); });
  field.addEventListener("blur", () => { historyGroup = null; });
}
document.querySelector("#undo").addEventListener("click", () => restoreHistory(undoStack, redoStack));
document.querySelector("#redo").addEventListener("click", () => restoreHistory(redoStack, undoStack));
document.addEventListener("keydown", (event) => {
  if (event.isComposing || document.querySelector("dialog[open]")) return;
  if (event.key === "Escape" && !imageDialog.open) {
    const menu = document.querySelector(".step-menu[open], .header-actions details[open]");
    if (menu) {
      event.preventDefault();
      menu.open = false;
      menu.querySelector("summary")?.focus();
      return;
    }
  }
  if (panelTrigger && event.key === "Tab") {
    const open = document.querySelector("[data-panel-open]");
    const buttons = [...open.querySelectorAll('button:not(:disabled, [tabindex="-1"]), summary')].filter((node) => node.getClientRects().length);
    const start = buttons[0], end = buttons.at(-1);
    if (event.shiftKey && document.activeElement === start) { event.preventDefault(); end?.focus(); }
    if (!event.shiftKey && document.activeElement === end) { event.preventDefault(); start?.focus(); }
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !imageDialog.open) { event.preventDefault(); restoreHistory(event.shiftKey ? redoStack : undoStack, event.shiftKey ? undoStack : redoStack); }
  if (event.key === "Escape" && panelTrigger) { event.preventDefault(); closePanels(); }
});
document.addEventListener("click", (event) => {
  if (!event.isTrusted) return;
  for (const menu of document.querySelectorAll(".step-menu[open], .header-actions details[open]")) {
    if (!menu.contains(event.target) && !event.target.closest("dialog") && !outputGate.open) menu.open = false;
  }
});
for (const query of ["(max-width: 768px)", "(max-width: 1150px)"]) {
  matchMedia(query).addEventListener("change", () => { if (panelTrigger) closePanels(); });
}
document.querySelector("#openNavigation").addEventListener("click", (event) => openPanel("navigation", event.currentTarget));
document.querySelector("#openTools").addEventListener("click", (event) => openPanel("tools", event.currentTarget));
document.querySelectorAll("[data-close-panel]").forEach((node) => node.addEventListener("click", closePanels));
document.querySelector("#panelBackdrop").addEventListener("click", closePanels);
contextTools.querySelectorAll("[data-open-tool]").forEach((control) => {
  control.addEventListener("click", () => {
    const step = draft.steps.find((entry) => entry.id === selectedStepId);
    if (step) void openImageEditor(step, control.dataset.openTool);
  });
});
document.querySelector("#reviewPrivacy").addEventListener("click", () => { const step = draft.steps.find((entry) => entry.id === selectedStepId); if (!step) return; if (shownReplacements.has(step.id)) shownReplacements.delete(step.id); else shownReplacements.add(step.id); renderStepArticle(step); });
document.querySelector("#retrySave").addEventListener("click", () => {
  if (draftConflict) { showConflict(); return; }
  // A failed image candidate lives in the open editor. Saving only the
  // previous draft here would report success while losing that edit.
  if (imageDialog.open) {
    imageDialog.querySelector("[data-editor-save]")?.click();
    return;
  }
  void persist();
});
window.addEventListener("hashchange", () => {
  if (requestedDraft() === id) return;
  if (localWriteFailed || queuedWrites || pendingImages.size || document.querySelector("dialog[open]") ||
      activeHandoffAttempt || outputPreflight || outputInFlight || officeExportInFlight || document.querySelector("[data-composing]")) {
    // Keep a pending edit attached to its original URL. Replacing the current
    // entry does not trigger another hashchange or start a save.
    history.replaceState({ draftId: id, selectedStepId, zoom: previewZoom }, "", "#" + id);
    status.textContent = "編集中の下書きを開いたままにしました。作業を終えてから、別の下書きを開いてください。";
    return;
  }
  location.reload();
});
window.addEventListener("beforeunload", (event) => {
  if (draftCopy.hasUnsavedText() || writing.hasUnsavedText() || localWriteFailed || pendingImages.size || queuedWrites > 0) {
    event.preventDefault();
    event.returnValue = "";
  }
});

function renderOutputSummary() {
  outputGate.toggleAttribute("data-result-only", Boolean(previousResult));
  const issues = document.querySelector("#outputIssues");
  const expanded = issues.querySelector("details")?.open;
  const listTop = issues.querySelector(".review-list")?.scrollTop;
  const focused = issues.querySelector(":focus")?.dataset.reviewKey;
  issues.replaceChildren();
  const frames = document.querySelector("#outputFrames");
  if (previousResult) {
    renderFrameLinks(frames, []);
    improveOutput.hidden = true;
    updateRegistrationAvailability();
    return;
  }
  document.querySelector("#outputSummaryTitle").textContent = title.value || "無題の手順書";
  const unresolved = unresolvedSteps();
  // A copied step can point at the same pixels. Offer one way back per
  // image and keep optional checks separate from blocking repairs.
  const firstUse = new Map();
  for (const step of draft.steps) {
    const screen = screenshotFor(step);
    if (screen && imageStatus(step) !== "none" && !firstUse.has(screen)) firstUse.set(screen, step);
  }
  const images = [...firstUse.keys()];
  const optional = unresolved.length ? [] : images.filter(screen => !wasManuallyReviewed(screen)).map(screen => firstUse.get(screen));
  const masked = images.filter(screen => screen.masks?.length).length;
  const summary = [draft.steps.length + "手順", "画像" + images.length + "枚"];
  if (unresolved.length) summary.push("要確認" + unresolved.length + "件");
  else if (images.length) summary[1] += optional.length ? "を準備済み" : "を確認済み";
  if (masked) summary.push("黒塗りあり " + masked + "枚");
  document.querySelector("#outputSummary").textContent = draft.steps.length ? summary.join("・") : "手順がまだありません";

  const openReview = step => {
    if (outputInFlight || activeHandoffAttempt || !outputGate.open || !draft.steps.includes(step)) return;
    rememberOutputIntent();
    outputGate.close("review");
    selectStep(step.id);
    focusReviewTarget();
    status.textContent = optional.length
      ? "手順" + step.order + "の画像に目視確認の記録がありません。画像全体を確認し、必要な箇所を隠してください。"
      : "手順" + step.order + "の画像を確認してください。すべての画像を確認した後で、元の確認画面に戻れます。";
  };
  const unframed = unresolved.length || activeHandoffAttempt ? [] : draft.steps.filter(unframedClick);
  renderFrameLinks(frames, unframed, step => {
    if (!outputGate.open || outputInFlight || activeHandoffAttempt || !draft.steps.includes(step) ||
        hasPendingReplacement(step) || !unframedClick(step)) return;
    rememberOutputIntent();
    outputGate.close("review");
    selectStep(step.id);
    const advice = detail.querySelector(".frame-advice");
    if (!advice) return focusReviewTarget();
    advice.open = true;
    // Reveal the guidance and its actions where they fit. In a shorter
    // workspace the keyboard target still takes precedence.
    advice.scrollIntoView({ block: "nearest", inline: "nearest" });
    focusInEditor(advice.querySelector("summary"));
    status.textContent = "手順" + step.order + "の画像と押す前の表示を照合してください。";
  });
  const visualOnly = unresolved.length > 0 && unresolved.every(needsVisualCheck);
  const grouped = unresolved.length > 1 && visualOnly;
  if (visualOnly) {
    const first = unresolved[0];
    const start = button(grouped ? remainingLabel(unresolved) + "を順に確認" : "手順" + first.order + "の画像を確認",
      () => openReview(first), "begin-review");
    start.dataset.reviewKey = "start";
    start.append(icon("next"));
    issues.append(start);
  }
  const rows = document.createElement("div");
  rows.className = "review-list";
  const note = "目視確認の記録なし " + optional.length + "枚";
  for (const step of optional.length ? optional : unresolved) {
    if (visualOnly && !grouped && step === unresolved[0]) continue;
    const row = button("手順" + step.order, () => openReview(step), "secondary");
    row.dataset.reviewKey = String(step.order);
    const label = document.createElement("span");
    label.textContent = step.instruction?.trim().split(/\r?\n/u, 1)[0] || "説明なし";
    if (optional.length === 1) label.textContent = note;
    else if (!visualOnly && !optional.length) {
      const problem = document.createElement("small");
      problem.textContent = imageLabel(step);
      label.append(problem);
    }
    row.append(label, icon("next"));
    rows.append(row);
  }
  if (grouped || optional.length > 1) {
    const details = document.createElement("details");
    details.open = Boolean(expanded);
    const select = document.createElement("summary");
    select.textContent = optional.length ? note : "手順を選んで確認する（" + unresolved.length + "件）";
    select.dataset.reviewKey = "list";
    details.append(select, rows);
    issues.append(details);
  } else if (rows.childElementCount) issues.append(rows);
  // The last image can finish decoding while the user navigates a long
  // list. Keep the scroll position and reveal the focused row if it moved.
  if (listTop && rows.isConnected) rows.scrollTop = listTop;
  if (focused && outputGate.open) {
    const target = [...issues.querySelectorAll("[data-review-key]")].find(el => el.dataset.reviewKey === focused);
    const next = target || issues.querySelector("button") || document.getElementById("cancelOutput");
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  if (!draft.steps.length && !activeHandoffAttempt) {
    issues.append(button("最初の手順を追加する", () => {
      if (outputInFlight || activeHandoffAttempt || draft.steps.length) return;
      rememberOutputIntent();
      outputGate.close("review");
      addStepButton.click();
    }, "secondary"));
  }
  writing.refresh();
  if (activeHandoffAttempt) improveOutput.hidden = true;
  improveOutput.disabled = outputInFlight || outputPreflight || draftConflict;
  updateRegistrationAvailability();
}
function textFieldsValid() {
  title.setCustomValidity(!title.value.trim() ? "手順書のタイトルを入力してください。" : Array.from(title.value.trim()).length > 64 ? "タイトルは64文字以内で入力してください。" : "");
  description.setCustomValidity(Array.from(description.value).length > 10000 ? "説明は10,000文字以内で入力してください。" : "");
  return title.validity.valid && description.validity.valid;
}
function updateRegistrationAvailability() {
  const origin = getOnboardingOrigin();
  const blocked = !origin || draftConflict || outputPreflight || outputInFlight ||
    (!previousResult && (unresolvedSteps().length > 0 || pendingImages.size > 0 || !textFieldsValid()));
  startRegistration.disabled = blocked;
  if (startShare) startShare.disabled = blocked || (!draft.steps.length && !previousResult);
  if (!origin) gateStatus.textContent = pendingRegistrationMessage;
  return origin;
}
async function verifyOutputImages(generation) {
  // Check every referenced image, including non-selected steps. No output may
  // silently omit an image just because its preview has not been opened yet.
  for (const step of draft.steps) {
    if (generation !== outputGateGeneration || !outputGate.open) return;
    if (imageStatus(step) !== "ready") continue;
    const screenshot = screenshotFor(step); if (!screenshot) continue;
    let timeout;
    try {
      const image = new Image(); image.src = screenshot.dataUrl;
      await Promise.race([image.decode(), new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error("IMAGE_DECODE_TIMEOUT")), 8_000); })]);
      if (generation !== outputGateGeneration || !outputGate.open) return;
      assertImageDimensions(image.width, image.height);
      const canvas = document.createElement("canvas"); drawScreenshot(canvas.getContext("2d"), image, screenshot); canvas.width = 1; canvas.height = 1;
      displayFailures.delete(step.id);
    } catch { if (generation === outputGateGeneration && screenshotFor(step)?.dataUrl === screenshot.dataUrl) displayFailures.add(step.id); }
    finally { clearTimeout(timeout); }
  }
}
function officeFileName(value, extension) {
  const safe = String(value || "手順書").trim().replace(/[\\/:*?"<>|\u0000-\u001f]/gu, "_").replace(/[. ]+$/u, "").slice(0, 80) || "手順書";
  return `${safe}.${extension}`;
}
function officeError(code, message, step = null) {
  const error = new Error(code); error.code = code; error.step = step; error.userMessage = message; return error;
}
const officeDetails = document.querySelector(".header-office-actions");
const officeSummary = officeDetails.querySelector("summary");
const officeMenu = officeDetails.querySelector(".header-office-menu");
const officeFeedback = document.querySelector("#officeFeedback");
const officeMeter = document.querySelector("#officeMeter");
const officeProgress = document.querySelector("#officeProgress");
const officeCount = document.querySelector("#officeCount");
const officeFilename = document.querySelector("#officeFilename");
const officeResultNote = document.querySelector("#officeResultNote");
const officeChanges = document.querySelector("#officeChanges");
const officeSplit = document.querySelector("#officeSplit");
const officeActions = officeMenu.querySelector(".office-action-buttons");

function markPreviousOfficeFile() {
  if (officeExportStatus.dataset.state !== "success") return;
  if (status.textContent === officeExportStatus.textContent) status.textContent = "";
  officeExportStatus.dataset.state = "previous";
  officeExportStatus.textContent = "前回の出力";
  officeChanges.hidden = false;
  officeResultNote.hidden = true;
}

const officeIdleLabel = officeSummary.getAttribute("aria-label");

function setOfficeExportStatus(message, state = "", filename = "") {
  const saving = state === "saving";
  const wasSaving = officeExportStatus.dataset.state === "saving";
  const resetScroll = !wasSaving || !saving;
  officeFeedback.hidden = !message;
  if (message) officeMenu.tabIndex = 0;
  else officeMenu.removeAttribute("tabindex");
  officeMeter.hidden = !saving;
  officeFilename.hidden = !filename;
  officeResultNote.hidden = !filename;
  officeChanges.hidden = true;
  officeSplit.hidden = true;
  officeFilename.textContent = filename;
  officeExportStatus.textContent = message;
  officeExportStatus.dataset.state = state;
  officeSummary.setAttribute("aria-label", saving ? "書き出す（作成中）" : officeIdleLabel);
  if (message && resetScroll) officeMenu.scrollTop = 0;
  // One live region stays available even when the menu is closed. Do not
  // interrupt a save failure or announce every change to the step counter.
  if (message && !localWriteFailed && !draftConflict) status.textContent = message;
}
function showOfficeProgress(completed, total) {
  officeProgress.max = total;
  officeProgress.value = completed;
  officeProgress.setAttribute("aria-valuetext", `${total}手順のうち${completed}手順を処理済み`);
  officeCount.textContent = `${completed} / ${total}`;
}
async function editedOfficeImage(step, screenshot, index, imageBudget, tools) {
  if (!screenshot?.dataUrl || imageStatus(step) !== "ready") throw officeError("office-image-failed", `手順${index + 1}の画像を確認できないため、Officeファイルを作成できません。画像を確認してから再試行してください。`, step);
  let timer;
  const canvas = document.createElement("canvas");
  try {
    const image = new Image(); image.src = screenshot.dataUrl;
    await Promise.race([image.decode(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("IMAGE_DECODE_TIMEOUT")), 8_000); })]);
    assertImageDimensions(image.naturalWidth || image.width, image.naturalHeight || image.height);
    drawScreenshot(canvas.getContext("2d"), image, screenshot);
    const blob = await new Promise((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("IMAGE_ENCODE_FAILED")), "image/png"));
    imageBudget.used = tools.assertOfficeImageBudget(blob.size, imageBudget.used);
    const bytes = new Uint8Array(await blob.arrayBuffer()); if (!bytes.length) throw new Error("IMAGE_ENCODE_EMPTY");
    return { kind: "edited", bytes, mimeType: "image/png", width: canvas.width, height: canvas.height };
  } catch (error) {
    if (error?.code === "office-image-failed" || error?.code === "office-image-budget") throw error;
    throw officeError("office-image-failed", `手順${index + 1}の画像を読み込めませんでした。画像を確認してから再試行してください。`, step);
  } finally {
    clearTimeout(timer);
    canvas.width = 0;
  }
}
function downloadOffice(bytes, titleValue, format) {
  const mimeType = format === "docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  const blob = new Blob([bytes], { type: mimeType }); const url = URL.createObjectURL(blob); const link = document.createElement("a");
  link.href = url; link.download = officeFileName(titleValue, format === "docx" ? "docx" : "pptx"); link.rel = "noopener"; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 0);
  return link.download;
}
function officeExportMessage(error) {
  const message = String(error?.message || "");
  const step = message.match(/^Step (\d+) requires body text$/u);
  if (step) return `手順${step[1]}の説明を入力してから再試行してください。`;
  if (message === "Office export requires one to 200 steps") return "手順を1件以上、200件以内にしてから再試行してください。";
  return error?.userMessage || "Officeファイルを書き出せませんでした。内容を確認して再試行してください。";
}
function validateOfficeDraftForOutput() {
  try {
    normalizeOfficeManual({ title: title.value, description: description.value, steps: draft.steps.map((step) => ({ instruction: step.instruction })) });
    return true;
  } catch (error) {
    const message = officeExportMessage(error);
    const stepNumber = Number(String(error?.message || "").match(/^Step (\d+) requires body text$/u)?.[1]);
    const invalidStep = Number.isInteger(stepNumber) && stepNumber > 0 ? draft.steps[stepNumber - 1] : null;
    if (invalidStep) {
      selectedStepId = invalidStep.id;
      render();
      detail.querySelector("textarea")?.focus();
    }
    setOfficeExportStatus(message, "error");
    status.textContent = message;
    return false;
  }
}
function officeDraftContent(draft, titleValue, descriptionValue) {
  const canonical = JSON.parse(canonicalDraftJson({ ...draft, title: titleValue, description: descriptionValue }));
  delete canonical.updatedAt;
  return JSON.stringify(canonical);
}
async function exportOffice(format, authorizedFingerprint) {
  if (officeExportInFlight) return;
  if (detail.querySelector("textarea[data-composing]")) {
    setOfficeExportStatus("説明を入力中のため作成を中止しました。変換を確定してから再試行してください。", "warning");
    return;
  }
  if (imageDialog.open || editorViewStates.size) {
    setOfficeExportStatus("画像の編集中のため書き出しを中止しました。編集を閉じてから再試行してください。", "warning");
    return;
  }
  if (!textFieldsValid()) { setOfficeExportStatus(title.validationMessage || description.validationMessage, "error"); title.reportValidity(); description.reportValidity(); return; }
  if (pendingImages.size || unresolvedSteps().length) { setOfficeExportStatus("準備中または要確認の画像があります。各手順の画像を確認するか、説明だけの手順にしてから再試行してください。", "warning"); return; }
  const label = format === "docx" ? "Word" : "PowerPoint";
  const actions = [exportPdf, exportWord, exportPowerPoint];
  const changed = () => officeError("office-export-changed", "編集中の内容が変わったため、作成を中止しました。最新の内容で再試行してください。");
  officeExportInFlight = true;
  officeEditStarted = false;
  if (actions.includes(document.activeElement)) officeSummary.focus({ preventScroll: true });
  actions.forEach(item => { item.disabled = true; });
  // Keep the first retry target and keyboard order the same.
  const selected = format === "docx" ? exportWord : exportPowerPoint;
  if (officeActions.firstElementChild !== selected) officeActions.prepend(selected);
  showOfficeProgress(0, draft.steps.length);
  setOfficeExportStatus(`${label}ファイルを作成しています…`, "saving");
  try {
    const snapshot = captureOfficeDraft(draft);
    const exportContent = officeDraftContent(draft, title.value, description.value);
    function checkDraft() {
      if (officeEditStarted || editorViewStates.size || title.value !== snapshot.title || description.value !== snapshot.description || imageDialog.open ||
          pendingImages.size || !snapshot.matches(draft)) throw changed();
    }
    // The one-time intent has just been consumed. A change during that
    // storage operation must not establish a new baseline for this export.
    if (await fingerprintDraft(draft) !== authorizedFingerprint) throw changed();
    checkDraft();
    const tools = await import("../export/office-export.js");
    checkDraft();
    const imageBudget = { used: 0 };
    const steps = [];
    for (const [index, step] of snapshot.steps.entries()) {
      const current = draft.steps[index];
      let image = null;
      if (step.screenshotId) {
        try {
          image = await editedOfficeImage(current, step.image, index, imageBudget, tools);
        } catch (error) {
          // Do not offer to split a new edition because an old image failed.
          checkDraft();
          throw error;
        }
        checkDraft();
        if (imageStatus(draft.steps[index]) !== "ready") throw changed();
      }
      steps.push({ number: index + 1, instruction: String(step.instruction || ""), image });
      showOfficeProgress(index + 1, snapshot.steps.length);
    }
    setOfficeExportStatus(`${label}の内容を確認しています…`, "saving");
    if (await fingerprintDraft(draft) !== authorizedFingerprint) throw changed();
    checkDraft();
    if (unresolvedSteps().length) throw changed();
    const manual = { title: snapshot.title, description: snapshot.description, steps };
    const bytes = format === "docx" ? tools.buildDocx(manual) : tools.buildPptx(manual);
    if (!(bytes instanceof Uint8Array) || !bytes.length) throw officeError("office-export-failed", "Officeファイルを作成できませんでした。内容を確認して再試行してください。");
    await verifyCurrentRevision();
    checkDraft();
    if (unresolvedSteps().length || officeDraftContent(draft, title.value, description.value) !== exportContent) throw changed();
    const filename = downloadOffice(bytes, snapshot.title, format);
    setOfficeExportStatus(`${label}のダウンロードを開始しました。`, "success", filename);
  } catch (error) {
    if (handleConflict(error)) setOfficeExportStatus(conflictMessage, "warning");
    else {
      setOfficeExportStatus(officeExportMessage(error), error?.code === "office-export-changed" ? "warning" : "error");
      const overBudget = ["office-image-budget", "office-archive-budget", "office-zip32-overflow"].includes(error?.code);
      officeSplit.hidden = !overBudget || draft.steps.length < 2;
    }
  } finally {
    officeExportInFlight = false;
    actions.forEach(item => { item.disabled = imageDialog.open || editorViewStates.size > 0; });
    updateImageSummary();
  }
}
function validateNewOutput(action) {
  if (!textFieldsValid()) {
    status.textContent = title.validationMessage || description.validationMessage;
    if (title.validationMessage) title.reportValidity();
    else { document.querySelector(".description-details").open = true; description.reportValidity(); }
    return false;
  }
  if (action === "office" && !validateOfficeDraftForOutput()) return false;
  if (action === "export_pdf" && (!draft.steps.length || draft.steps.length > 200)) {
    setOfficeExportStatus("手順は1件以上、200件以内でPDFに書き出せます。", "error");
    return false;
  }
  return true;
}

async function openOutput(action, officeFormat = undefined) {
  if (draftConflict) { showConflict(); return; }
  if (officeExportInFlight) { status.textContent = "ファイルを作成中です。完了後にもう一度お試しください。"; return; }
  if (action === "office" && !validOfficeFormat(officeFormat)) return;
  if (action !== "office") officeFormat = undefined;
  if (imageDialog.open || editorViewStates.size) { status.textContent = "画像の変更を適用するか、閉じてから保存・共有へ進んでください。"; return; }
  if (action === "office" || action === "export_pdf") setOfficeExportStatus("");

  // A lookup reads a receipt for the earlier edition. The current draft may
  // be halfway through a title change or have no steps at all.
  const generation = ++outputGateGeneration;
  let prior;
  try {
    prior = await previousResultOnly(draft, action, officeFormat);
  } catch {
    if (generation === outputGateGeneration && !draftConflict) {
      status.textContent = "前回の保存状況を確認できません。下書きはこの端末に残っています。もう一度お試しください。";
    }
    return;
  }
  if (generation !== outputGateGeneration || draftConflict || document.querySelector("dialog[open]")) return;
  if (!prior && !validateNewOutput(action)) return;
  outputIntent = action; outputOfficeFormat = officeFormat || null; closePanels();
  outputNote.textContent = action === "export_pdf"
    ? "保存後、この手順書の印刷プレビューが開きます。「PDF / 印刷」を押して送信先に「PDFに保存」を選んでください。共有リンクは作成されません。"
    : action === "office" ? `保存後に${officeFormat === "docx" ? "Word" : "PowerPoint"}ファイルをダウンロードします。共有リンクは作成されません。`
    : action === "share" ? "保存後に共有する版・閲覧範囲・期限・パスコードを確認します。ここではまだリンクを発行しません。"
    : defaultOutputNote;
  document.querySelector("#outputGateTitle").textContent = action === "export_pdf" ? "PDFに書き出す内容を確認"
    : action === "share" ? "共有する内容を確認" : action === "office" ? `${officeFormat === "docx" ? "Word" : "PowerPoint"}を書き出す準備` : "クラウドに保存する内容を確認";
  previousResult = prior;
  returnIntent = null;
  refreshOutputReturn();
  startShare.textContent = defaultShareLabel;
  startRegistration.hidden = action === "share"; startShare.hidden = action !== "share";
  if (action === "office") startRegistration.textContent = `ログインして${officeFormat === "docx" ? "Word" : "PowerPoint"}を書き出す`;
  else if (action === "export_pdf") startRegistration.textContent = "ログインしてPDFの準備へ";
  else startRegistration.textContent = "ログインしてクラウドに保存";
  outputPreflight = true;
  if (prior) {
    document.querySelector("#outputGateTitle").textContent = "前回の保存結果を確認";
    outputNote.textContent = "途中で終了した保存があります。前回の結果だけを確認します。今の手順書は送信されず、共有や書き出しも行いません。";
    (action === "share" ? startShare : startRegistration).textContent = "前回の保存結果を確認する";
    gateStatus.textContent = "前回の保存結果を確認する準備をしています。";
  } else {
    gateStatus.textContent = unresolvedSteps().length ? "画像を選んで編集に戻れます。端末の保存状態を確認しています。" : "画像と端末の保存状態を確認しています…";
  }
  renderOutputSummary();
  if (!outputGate.open) { outputGate.returnValue = ""; outputGate.showModal(); }
  if (pendingImages.size) {
    gateStatus.textContent = prior
      ? "画像を端末に保存しています。完了後、前回の結果を確認できます。"
      : "追加した画像を端末に保存しています。完了後、内容を確認できます。";
    await Promise.all([...pendingImages.values()].map((entry) => entry.promise));
    if (generation !== outputGateGeneration || !outputGate.open) return;
  }

  const saved = await persist(undefined, { preflight: true });
  if (generation !== outputGateGeneration || !outputGate.open) return;
  if (!saved) {
    outputPreflight = false;
    gateStatus.textContent = draftConflict ? conflictMessage : "端末に保存できないため、クラウドへ進めません。編集内容を確認して再試行してください。";
    startRegistration.disabled = true;
    startShare.disabled = true;
    return;
  }
  if (!prior) {
    await verifyOutputImages(generation);
    if (generation !== outputGateGeneration || !outputGate.open) return;
  }
  outputPreflight = false;
  gateStatus.textContent = prior ? "前回と同じアカウントで確認後、編集画面に戻ってください。"
    : unresolvedSteps().length ? "確認が必要な手順があります。画像をすべて確認すると、この画面に戻れます。"
    : !draft.steps.length && action === "share" ? "共有するには、最初の手順を追加してください。"
    : "端末の最新の内容を保存します。";
  renderListOnly(); renderOutputSummary();
}
document.querySelector("#save").addEventListener("click", () => openOutput("save"));
document.querySelector("#share").addEventListener("click", () => openOutput("share"));
document.querySelector("#mobileShare").addEventListener("click", () => openOutput("share"));
// A cloudRef identifies a saved revision, not a live authenticated session.
// Always use the existing auth/workspace handoff; an already authenticated
// browser session returns through it without asking the user to log in again.
exportPdf?.addEventListener("click", () => openOutput("export_pdf"));
exportWord?.addEventListener("click", () => openOutput("office", "docx"));
exportPowerPoint?.addEventListener("click", () => openOutput("office", "pptx"));

function applyBranding() {
  const color = /^#[\da-f]{6}$/i.test(draft.branding?.themeColor || "") ? draft.branding.themeColor : "#087f7a";
  document.querySelector("#brandColor").value = color;
  // Keep navigation/text contrast fixed; the team color decorates the image frame.
  detail.style.setProperty("--brand-color", color);
  detail.querySelector(".screenshot-preview")?.style.setProperty("border-top", `4px solid ${color}`);
  const mark = document.querySelector(".brand-mark");
  mark.src = draft.branding?.logoDataUrl || "../assets/meccha-manual-logo-mark.png";
  document.querySelector("#removeBrandLogo").hidden = !draft.branding?.logoDataUrl;
}
document.querySelector("#brandColor").addEventListener("input", async (event) => { remember("brandColor"); draft.branding = { ...draft.branding, themeColor: event.target.value }; applyBranding(); await persist(); });
document.querySelector("#brandLogo").addEventListener("change", async (event) => {
  const file = event.target.files?.[0]; if (!file || pendingImages.has("branding")) return;
  const input=event.target;input.disabled=true;let resolvePending;const promise=new Promise(resolve=>{resolvePending=resolve;});pendingImages.set("branding",{promise});updateHistoryButtons();document.querySelector("#brandStatus").textContent="ロゴを画像に変換して、端末に保存しています…";let timer;
  try { const image = await Promise.race([normalizeUploadedImage(file),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error("IMAGE_DECODE_TIMEOUT")),30_000);})]); remember(); draft.branding = { ...draft.branding, logoDataUrl: image.dataUrl }; applyBranding(); const saved=await persist();document.querySelector("#brandStatus").textContent=saved?"ロゴを端末に保存しました。":"ロゴを端末に保存できませんでした。再試行してください。"; }
  catch { document.querySelector("#brandStatus").textContent = "ロゴを読み込めませんでした。10MB以下のPNG・JPEG・WebPを選んでください。前のロゴを保持しています。"; }
  finally { clearTimeout(timer);pendingImages.delete("branding");resolvePending();input.disabled=false;input.value = "";updateHistoryButtons();renderOutputSummary(); }
});
document.querySelector("#removeBrandLogo").addEventListener("click", async () => { remember(); if (draft.branding) delete draft.branding.logoDataUrl; applyBranding(); await persist(); });

function waitFor(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function isActiveHandoffRun(run) {
  return Boolean(run && !run.cancelled && run.runId === handoffRunGeneration && activeHandoffAttempt === run);
}

function cancelHandoffRun(run) {
  if (!run || run.cancelled || run.tabState === "activating") return;
  run.cancelled = true;
  if (activeHandoffAttempt === run) activeHandoffAttempt = null;
  if (run.outputAction === "office" && run.handoffId) void clearOfficeIntentForRun(run);
  updateHandoffActivationPolicy(run, "cancelled").catch(() => undefined);
  cleanupProvisionalHandoffTab(run).catch(() => undefined);
}

async function clearOfficeIntentForRun(run) {
  try {
    return await withHandoffDraftLock(draft.id, async () => {
      const current = (await chrome.storage.local.get(officeIntentKey))?.[officeIntentKey];
      // A retry can legitimately use the same handoff. Only the launch
      // that issued the current request is allowed to cancel it.
      if (current?.handoffId === run.handoffId && current.launchId === run.launchId &&
          (!run.expiresAt || current.expiresAt === run.expiresAt)) {
        await clearOfficeIntent();
        return true;
      }
      return false;
    });
  } catch {
    // A competing run keeps its newer intent when the shared lock is unavailable.
  }
}

async function cleanupProvisionalHandoffTab(run) {
  if (!run || run.tabState !== "provisional" || !Number.isInteger(run.tabId) || run.tabCleanupStarted) return;
  run.tabCleanupStarted = true;
  try {
    const current = typeof chrome.tabs.get === "function" ? await chrome.tabs.get(run.tabId) : null;
    const currentUrl = current?.url;
    const pendingUrl = current?.pendingUrl;
    const isKnownProvisional = pendingUrl === "about:blank" && (currentUrl === "" || currentUrl === "about:blank");
    const isStableBlank = currentUrl === "about:blank" && (pendingUrl === undefined || pendingUrl === null);
    if (!current || (!isKnownProvisional && !isStableBlank)) return;
    await chrome.tabs.remove(run.tabId);
    run.tabState = "closed";
  } catch {
    // The tab may have been closed by the user while cancellation was settling.
  }
}

async function openHandoffTab(origin, metadata, recovery, outputAction, officeFormat, run) {
  if (!isActiveHandoffRun(run)) throw new Error("HANDOFF_CANCELLED");
  const launchId = run.launchId;
  const tab = await chrome.tabs.create({ url: "about:blank", active: false });
  if (!Number.isInteger(tab?.id)) throw new Error("HANDOFF_TAB_UNAVAILABLE");
  run.tabId = tab.id;
  run.tabState = "provisional";
  if (!isActiveHandoffRun(run)) {
    await cleanupProvisionalHandoffTab(run);
    throw new Error("HANDOFF_CANCELLED");
  }
  const key = handoffStorageKey(metadata.handoffId);
  const latest = (await chrome.storage.local.get(key))?.[key];
  if (!isActiveHandoffRun(run)) {
    await cleanupProvisionalHandoffTab(run);
    throw new Error("HANDOFF_CANCELLED");
  }
  const base = latest?.handoffId === metadata.handoffId ? latest : metadata;
  if (run.resultOnly) {
    const fields = ["handoffId", "draftId", "extensionId", "operationId", "claimIntentId", "draftFingerprint", "outputAction", "officeFormat"];
    if (!latest || !["finalize-pending", "completion-pending"].includes(latest.status) ||
        !fields.every(key => latest[key] === metadata[key])) throw new Error("PREVIOUS_RESULT_CHANGED");
    if (latest.outputAction === "office") {
      const intent = await readOfficeIntent();
      if (!isActiveHandoffRun(run)) throw new Error("HANDOFF_CANCELLED");
      if (intent?.handoffId === latest.handoffId) await clearOfficeIntent();
    }
  }
  run.handoffId = base.handoffId;
  if (!latest) await saveHandoffMetadata(base);
  const readyKey = handoffReadyStorageKey(base.handoffId, launchId);
  await withHandoffReadyLock(base.handoffId, async () => {
    if (!isActiveHandoffRun(run)) {
      await cleanupProvisionalHandoffTab(run);
      throw new Error("HANDOFF_CANCELLED");
    }
    await chrome.storage.local.set({ [readyKey]: {
      handoffId: base.handoffId,
      requestedAction: outputAction,
      ...(outputAction === "office" ? { requestedOfficeFormat: officeFormat } : {}),
      launchId,
      tabId: tab.id,
      expiresAt: base.expiresAt,
      ...(run.resultOnly ? { resultOnly: true, checkUntil: new Date(Date.now() + HANDOFF_TTL_MINUTES * 60_000).toISOString() } : {}),
      activationPolicy: "auto",
      activationDeadlineAt: new Date(Date.now() + HANDOFF_READY_TIMEOUT_MS).toISOString(),
      pageReadyAt: null,
      activatedAt: null
    } });
    if (!isActiveHandoffRun(run)) {
      await cleanupProvisionalHandoffTab(run);
      throw new Error("HANDOFF_CANCELLED");
    }
    run.tabState = "navigating";
    try {
      await chrome.tabs.update(tab.id, {
        url: buildContinueUrl(origin, base.handoffId, base.extensionId, recovery, outputAction, launchId, officeFormat, run.resultOnly),
        active: false
      });
      run.tabState = "prepared";
    } catch (error) {
      run.tabState = "provisional";
      throw error;
    }
  });
  if (!isActiveHandoffRun(run)) throw new Error("HANDOFF_CANCELLED");
  return { tabId: tab.id, launchId, metadata: base };
}

function sameHandoffTab(attempt, record) {
  return Boolean(record && record.handoffId === attempt.handoffId &&
    record.launchId === attempt.launchId && record.tabId === attempt.tabId);
}

function dismissManualHandoff(attempt, message) {
  if (!isActiveHandoffRun(attempt) || pendingHandoffTabId !== attempt.tabId) return;
  activeHandoffAttempt = null;
  pendingHandoffTabId = null;
  const restoreFocus = document.activeElement === activateHandoff;
  activateHandoff.hidden = true;
  gateStatus.textContent = message;
  if (restoreFocus) (outputIntent === "share" ? startShare : startRegistration)?.focus();
}

async function updateHandoffActivationPolicy(attempt, policy) {
  if (!attempt || !attempt.handoffId || !attempt.launchId || !Number.isInteger(attempt.tabId) || !["cancelled", "manual"].includes(policy)) return;
  await withHandoffReadyLock(attempt.handoffId, async () => {
    if (policy === "manual" && attempt.cancelled) return;
    const key = handoffReadyStorageKey(attempt.handoffId, attempt.launchId);
    const latest = (await chrome.storage.local.get(key))?.[key];
    if (!sameHandoffTab(attempt, latest)) {
      if (policy === "manual") throw new Error("HANDOFF_CANCELLED");
      return;
    }
    if (policy === "manual") {
      if (latest.incompatiblePage) throw new Error("HANDOFF_OLD_PAGE");
      if (latest.activationPolicy === "cancelled") throw new Error("HANDOFF_CANCELLED");
    }
    await chrome.storage.local.set({ [key]: { ...latest, activationPolicy: policy, activationDeadlineAt: new Date().toISOString() } });
  });
}

async function waitForPageReady(handoffId, launchId, tabId, run) {
  const key = handoffReadyStorageKey(handoffId, launchId);
  const deadline = Date.now() + HANDOFF_READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (!isActiveHandoffRun(run)) return null;
    const stored = (await chrome.storage.local.get(key))?.[key];
    if (sameHandoffTab(run, stored)) {
      if (stored.incompatiblePage) throw new Error("HANDOFF_OLD_PAGE");
      if (stored.activationPolicy === "cancelled") throw new Error("HANDOFF_CANCELLED");
      if (Number.isFinite(Date.parse(stored.pageReadyAt || ""))) return stored;
    }
    await waitFor(100);
  }
  return null;
}

async function activateHandoffTab(run, policy) {
  if (!isActiveHandoffRun(run)) return { activated: false, reason: "cancelled" };
  try {
    return await withHandoffReadyLock(run.handoffId, async () => {
      if (!isActiveHandoffRun(run)) return { activated: false, reason: "cancelled" };
      const key = handoffReadyStorageKey(run.handoffId, run.launchId);
      const latest = (await chrome.storage.local.get(key))?.[key];
      const deadline = Date.parse(latest?.activationDeadlineAt || "");
      const sameTab = sameHandoffTab(run, latest);
      if (sameTab && latest.incompatiblePage) throw new Error("HANDOFF_OLD_PAGE");
      const validReady = sameTab && latest.activationPolicy === policy;
      const withinAutoWindow = policy !== "auto" || (Number.isFinite(Date.parse(latest?.pageReadyAt || "")) && Number.isFinite(deadline) && deadline >= Date.now());
      if (!isActiveHandoffRun(run)) return { activated: false, reason: "cancelled" };
      if (!validReady) return { activated: false, reason: "invalid" };
      if (!withinAutoWindow) {
        const expired = policy === "auto" && Number.isFinite(deadline) && deadline < Date.now();
        return { activated: false, reason: expired ? "expired" : "invalid" };
      }
      run.tabState = "activating";
      cancelOutput.disabled = true;
      startRegistration.disabled = true;
      if (startShare) startShare.disabled = true;
      if (activateHandoff) activateHandoff.disabled = true;
      gateStatus.textContent = "保存先を表示しています。";
      try {
        await chrome.tabs.update(run.tabId, { active: true });
      } catch (error) {
        run.tabState = "prepared";
        throw error;
      }
      if (!isActiveHandoffRun(run)) {
        run.tabState = "prepared";
        return { activated: false, reason: "cancelled" };
      }
      const after = (await chrome.storage.local.get(key))?.[key];
      if (!sameHandoffTab(run, after) || after.incompatiblePage || after.activationPolicy !== policy) {
        run.tabState = "prepared";
        return { activated: false, reason: "invalid" };
      }
      await chrome.storage.local.set({ [key]: { ...after, activatedAt: new Date().toISOString() } });
      run.tabState = "prepared";
      return { activated: true };
    });
  } catch (error) {
    if (run.tabState === "activating") run.tabState = "prepared";
    throw error;
  } finally {
    if (activeHandoffAttempt === run && run.tabState !== "activating") {
      cancelOutput.disabled = false;
      startRegistration.disabled = false;
      if (startShare) startShare.disabled = false;
      if (activateHandoff) activateHandoff.disabled = false;
    }
  }
}

async function activateReadyHandoff(run, ready) {
  if (!isActiveHandoffRun(run) || !sameHandoffTab(run, ready)) return { activated: false, reason: "invalid" };
  return activateHandoffTab(run, "auto");
}

async function startOutput(outputAction, officeFormat = undefined) {
  if (outputAction === "office" && !validOfficeFormat(officeFormat)) return;
  if (outputAction !== "office") officeFormat = undefined;
  const origin = updateRegistrationAvailability();
  const prior = previousResult;
  const start = outputAction === "share" ? startShare : startRegistration;
  if (!origin || !outputGate.open || !start || start.disabled || localWriteFailed || activeHandoffAttempt?.tabState === "activating") return;
  outputInFlight = true;
  improveOutput.hidden = true;
  const previousAttempt = activeHandoffAttempt;
  cancelHandoffRun(previousAttempt);
  const run = { runId: ++handoffRunGeneration, outputAction, officeFormat, resultOnly: Boolean(prior), cancelled: false, handoffId: null, launchId: null, tabId: null, tabState: "none", tabCleanupStarted: false };
  activeHandoffAttempt = run;
  pendingHandoffTabId = null;
  if (activateHandoff) activateHandoff.hidden = true;
  if (activateHandoff) activateHandoff.disabled = false;
  startRegistration.disabled = true;
  if (startShare) startShare.disabled = true;
  if (handoffProgress) handoffProgress.hidden = false;
  if (handoffProgressText) handoffProgressText.textContent = outputAction === "share" ? "共有の準備をしています。" : outputAction === "export_pdf" ? "PDFの認証と保存先を準備しています。" : outputAction === "office" ? "Office出力の認証と保存先を準備しています。" : "ワークスペースへの保存を準備しています。";
  gateStatus.textContent = "保存先の準備画面を開いています。ログインが必要な場合は、表示された画面で続けてください。";
  if (run.resultOnly) {
    handoffProgressText.textContent = "前回の保存結果を確認する画面を開いています。";
    gateStatus.textContent = "ログインが必要な場合は、前回と同じアカウントを使ってください。";
  }
  try {
    await withHandoffDraftLock(draft.id, async () => {
      // A previous result has its own identity and sends no draft content.
      // Recheck that identity against storage in openHandoffTab. Never fall
      // through to a new write when another tab has finished the old one.
      if (!prior) {
        if (!await persist(undefined, { preflight: true })) throw new Error("LOCAL_SAVE_FAILED");
        if (pendingImages.size || unresolvedSteps().length) throw new Error("IMAGE_REVIEW_REQUIRED");
      }
      await pruneExpiredHandoffs();
      const extensionId = chrome.runtime?.id;
      const draftFingerprint = prior?.draftFingerprint ?? await fingerprintDraft(draft);
      if (!prior && await previousResultOnly(draft, outputAction, officeFormat, undefined, draftFingerprint)) throw new Error("PREVIOUS_RESULT_CHANGED");
      const recovery = prior || await findRecoverableHandoff(draft.id, draftFingerprint, undefined, outputAction, officeFormat);
      const metadata = recovery || createHandoffMetadata(draft.id, outputAction, Date.now(), extensionId, draft.updatedAt, draftFingerprint, officeFormat);
      if (metadata.draftFingerprint !== draftFingerprint && !prior) throw new Error("DRAFT_CHANGED");
      run.handoffId = metadata.handoffId;
      run.launchId = createHandoffAttemptId();
      if (!prior && outputAction === "office") {
        await saveOfficeIntent({ draftId: draft.id, handoffId: metadata.handoffId, launchId: run.launchId, officeFormat, draftFingerprint, expiresAt: metadata.expiresAt });
      }
      if (!isActiveHandoffRun(run)) throw new Error("HANDOFF_CANCELLED");
      const opened = await openHandoffTab(origin, metadata, recovery, prior ? prior.outputAction : outputAction, prior ? prior.officeFormat : officeFormat, run);
      if (!isActiveHandoffRun(run)) throw new Error("HANDOFF_CANCELLED");
      const ready = await waitForPageReady(opened.metadata.handoffId, opened.launchId, opened.tabId, run);
      if (!isActiveHandoffRun(run)) throw new Error("HANDOFF_CANCELLED");
      if (ready) {
        const activation = await activateReadyHandoff(run, ready);
        if (activation.activated) {
          activeHandoffAttempt = null;
          pendingHandoffTabId = null;
          if (activateHandoff) activateHandoff.hidden = true;
          if (handoffProgress) handoffProgress.hidden = true;
          gateStatus.textContent = "保存先の準備画面を表示しました。ログインが必要な場合は、表示された画面で続けてください。";
          outputGate.close("activated");
          return;
        }
        if (activation.reason !== "expired") throw new Error("HANDOFF_CANCELLED");
      }
      if (!isActiveHandoffRun(run)) throw new Error("HANDOFF_CANCELLED");
      await updateHandoffActivationPolicy(run, "manual");
      if (!isActiveHandoffRun(run)) throw new Error("HANDOFF_CANCELLED");
      pendingHandoffTabId = opened.tabId;
      if (activateHandoff) activateHandoff.hidden = false;
      if (handoffProgress) handoffProgress.hidden = true;
      gateStatus.textContent = "保存先の準備画面を確認できませんでした。ログインや接続が必要な場合があります。『準備画面を表示』を押すと画面を表示できます。手順書はこの端末に残っています。";
      return;
    });
  } catch (error) {
    await cleanupProvisionalHandoffTab(run);
    if (isActiveHandoffRun(run)) {
      if (handoffProgress) handoffProgress.hidden = true;
      gateStatus.textContent = draftConflict ? conflictMessage : error?.message === "HANDOFF_OLD_PAGE"
        ? oldPageMessage
        : error?.message === "PREVIOUS_RESULT_CHANGED" ? "前回の保存状況が変わりました。画面を閉じて、もう一度操作を選んでください。" : ["HANDOFF_STORAGE_UNAVAILABLE", "HANDOFF_LOCK_UNAVAILABLE"].includes(error?.message)
        ? "保存の準備ができませんでした。編集画面からもう一度お試しください。手順書はこの端末に残っています。"
        : "保存先を開けませんでした。元の手順書はこの端末に残っています。";
      activeHandoffAttempt = null;
    }
  } finally {
    if (getOnboardingOrigin() && !draftConflict) {
      startRegistration.disabled = false;
      if (startShare) startShare.disabled = false;
    }
    outputInFlight = false;
    writing.refresh();
    if (outputGate.open && !activeHandoffAttempt) renderOutputSummary();
  }
}
activateHandoff?.addEventListener("click", async () => {
  const attempt = activeHandoffAttempt;
  const tabId = attempt?.tabId ?? pendingHandoffTabId;
  if (!Number.isInteger(tabId) || !attempt || attempt.cancelled || !isActiveHandoffRun(attempt)) return;
  activateHandoff.disabled = true;
  try {
    // The timeout already selected manual mode. Rewriting it here could undo
    // a rejection received while the user was waiting to open the tab.
    const activation = await activateHandoffTab(attempt, "manual");
    if (!activation.activated) throw new Error("HANDOFF_CANCELLED");
    activeHandoffAttempt = null;
    pendingHandoffTabId = null;
    activateHandoff.hidden = true;
    outputGate.close("activated");
  } catch (error) {
    const retryLabel = outputIntent === "share" ? startShare.textContent : startRegistration.textContent;
    dismissManualHandoff(attempt, error?.message === "HANDOFF_OLD_PAGE" ? oldPageMessage :
      `保存先を表示できませんでした。「${retryLabel}」を押して準備し直してください。元の手順書はこの端末に残っています。`);
  } finally {
    if ((activeHandoffAttempt === attempt || activeHandoffAttempt === null) && attempt.tabState !== "activating") activateHandoff.disabled = false;
  }
});
startRegistration.addEventListener("click", () => startOutput(outputIntent, outputIntent === "office" ? outputOfficeFormat : undefined));
startShare?.addEventListener("click", () => startOutput("share"));
cancelOutput?.addEventListener("click", () => {
  if (activeHandoffAttempt?.tabState === "activating") return;
  cancelHandoffRun(activeHandoffAttempt);
});
outputGate.addEventListener("cancel", (event) => {
  const attempt = activeHandoffAttempt;
  if (attempt?.tabState === "activating") {
    event.preventDefault();
    return;
  }
  cancelHandoffRun(attempt);
});
outputGate.addEventListener("close", () => {
  if (outputGate.open) return;
  outputGateGeneration += 1; outputPreflight = false;
  // Preflight renders the outline with the gate open. Restore its controls
  // even when closing into the writing dialog without selecting another step.
  cleanup.refresh();
  draftCopy.refresh();
  if (outputGate.returnValue === "review") return;
  if (outputGate.returnValue === "writing") {
    rememberOutputIntent();
    writing.open(improveOutput, true);
    return;
  }
  if (outputGate.returnValue === "activated") {
    if (!localWriteFailed && !draftConflict && (outputIntent !== "office" || !officeExportStatus.textContent)) {
      status.textContent = "保存先の画面を開きました。必要な手続きはそちらで続けてください。";
    }
  } else {
    status.textContent = "ログイン・保存の準備を閉じました。下書きはこの端末に残っています。";
  }
  const returnTo = outputIntent === "share" ? (document.querySelector("#share").getClientRects().length ? "#share" : "#mobileShare")
    : outputIntent === "export_pdf" ? "#exportPdf"
    : outputIntent === "office" ? (outputOfficeFormat === "docx" ? "#exportWord" : "#exportPowerPoint") : "#save";
  const control = document.querySelector(returnTo);
  (control?.getClientRects().length ? control : control?.closest("details")?.querySelector("summary"))?.focus({ preventScroll: true });
  const attempt = activeHandoffAttempt;
  cancelHandoffRun(attempt);
});
const interruptedImages = draft.steps.filter((step) => ["queued", "capturing"].includes(step.imageState?.status));
for (const step of interruptedImages) setImageState(step, "unavailable", "capture_interrupted");
render();
notifyEditorReady();
void refreshCloudReference().catch(() => { if (cloudSaveState) cloudSaveState.textContent = "クラウド保存状態を確認できません"; });
void (async () => {
  const intent = await readOfficeIntent().catch(() => null);
  if (!intent || !chrome.storage?.local?.get) return;
  const metadata = (await chrome.storage.local.get(handoffStorageKey(intent.handoffId)).catch(() => ({})))?.[handoffStorageKey(intent.handoffId)];
  // A persisted completed record is only a recovery hint. It does not prove
  // that the current browser session is still authenticated after reload or
  // logout, so require a fresh Office output handoff instead of downloading.
  await resumeCompletedOfficeStartup(metadata, {
    resume: resumeOfficeAfterClaim,
    clear: async () => {
      if (!await clearOfficeIntentForRun(intent)) return;
      setOfficeExportStatus("認証済みセッションを確認するため、Office出力をもう一度選択してください。", "warning");
    }
  });
})();
if (interruptedImages.length) persist("前回の画像準備が完了しませんでした。画像を追加するか、説明だけの手順に変更できます。");
document.getElementById("editor-heading")?.focus({ preventScroll: true });

}
