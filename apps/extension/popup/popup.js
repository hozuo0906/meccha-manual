import { draftStore } from "../storage/draft-store.js";

const mode = document.querySelector("#mode");
const modeBadge = document.querySelector("#modeBadge");
const start = document.querySelector("#start");
const heading = document.querySelector(".intro h1");
const openRecording = document.querySelector("#openRecording");
const recordReceipt = document.querySelector("#recordReceipt");
const receiptTitle = document.querySelector("#receiptTitle");
const receiptSteps = document.querySelector("#receiptSteps");
const jumpDrafts = document.querySelector("#jumpDrafts");
const finish = document.querySelector("#finish");
const pause = document.querySelector("#pause");
const resume = document.querySelector("#resume");
const cancel = document.querySelector("#cancel");
const discardDialog = document.querySelector("#discardDialog");
const status = document.querySelector("#status");
const restore = document.querySelector("#restore");
const draftSection = document.querySelector("#draftSection");
const recentDraft = document.querySelector("#recentDraft");
const draftValue = document.querySelector("#draftValue");
const recentDetails = document.querySelector("#recentDetails");
const openDraft = document.querySelector("#openDraft");
const draftOpenError = document.querySelector("#draftOpenError");
const recordingState = document.querySelector("#recordingState");
const SITE_GUIDANCE = "記録したいサイトを開き、「めっちゃマニュアル」のアイコンを押してください。\n「新しいタブ」や拡張機能の管理画面では記録できません。";
let currentCaptureState = {};
let operationInFlight = false;
let captureStateAvailable = false;
// Keep the acknowledged id only for this view. Reopening the popup gives a
// choice of local drafts, never a guessed link to the most recently edited one.
let finishedDraftId = null;
const draftLabels = new WeakMap();
let markedOption = null;
let listAvailable = false;

function syncRecordingReceipt() {
  const option = !openRecording.hidden && listAvailable
    ? [...(recentDraft.options || [])].find(item => item.value === finishedDraftId) : null;
  const saved = draftLabels.get(option);
  recordReceipt.hidden = !saved;
  receiptTitle.textContent = saved?.title || "";
  receiptSteps.textContent = saved ? saved.count + "手順" : "";
  if (markedOption === option) return;
  markedOption?.removeAttribute?.("label");
  if (option) option.label = "今回の記録 · " + option.textContent;
  markedOption = option;
  const selected = recentDraft.selectedOptions?.[0];
  draftValue.textContent = selected?.label || selected?.textContent || "";
}

function syncDraftRecoveryPlacement(recovery = false) {
  const promote = recovery && !draftSection.hidden;
  draftSection.setAttribute?.("data-recovery", String(promote));
  if (promote && draftSection.previousElementSibling !== openRecording) openRecording.insertAdjacentElement?.("afterend", draftSection);
  else if (!promote && draftSection.previousElementSibling === openRecording) document.querySelector("main")?.append?.(draftSection);
}

function syncControlAvailability() {
  for (const button of [start, pause, finish, resume, cancel, restore]) button.disabled = operationInFlight || !captureStateAvailable;
  mode.disabled = start.disabled || start.hidden;
  recentDraft.disabled = operationInFlight;
  openDraft.disabled = operationInFlight || !recentDraft.value;
  openRecording.hidden = start.hidden || !finishedDraftId;
  syncRecordingReceipt();
  openRecording.disabled = jumpDrafts.disabled = operationInFlight;
  heading.textContent = openRecording.hidden || recordingState.getAttribute?.("data-phase") === "start_failed" ? "操作を記録" : "記録完了";
  if (!operationInFlight) start.textContent = openRecording.hidden ? "記録を開始" : "新しい記録を開始";
}

function showUnavailable() {
  captureStateAvailable = false;
  syncControlAvailability();
  recordingState.textContent = "確認できません";
  recordingState.setAttribute?.("data-phase", "unavailable");
  status.setAttribute?.("data-tone", "error");
  status.textContent = "記録の状態を確認できませんでした。もう一度この画面を開いて確認してください。";
}

async function refreshCaptureState() {
  try {
    const state = await send({ type: "capture:status" });
    if (!state || typeof state !== "object" || Array.isArray(state)) throw new Error("INVALID_CAPTURE_STATUS");
    renderCaptureState(state);
  } catch {
    showUnavailable();
  }
}

async function withBusy(button, label, action) {
  if (operationInFlight) return;
  clearDraftError();
  operationInFlight = true;
  const originalLabel = button.textContent;
  const hadFocus = document.activeElement === button;
  button.textContent = label;
  button.setAttribute?.("aria-busy", "true");
  syncControlAvailability();
  if (button !== openDraft) {
    status.setAttribute?.("data-tone", "info");
    status.textContent = label;
  }
  try { await action(); }
  finally {
    operationInFlight = false;
    button.textContent = button === cancel && currentCaptureState.phase === "cancel_failed" ? "もう一度キャンセル" : originalLabel;
    button.removeAttribute?.("aria-busy");
    syncControlAvailability();
    const focusUnclaimed = !document.activeElement || document.activeElement === document.body || document.activeElement === button;
    if (hadFocus && focusUnclaimed) {
      if (button === openDraft) {
        if (openDraft.disabled) draftOpenError.focus();
        else {
          openDraft.focus();
          keepDraftChoiceVisible();
        }
      } else if (status.textContent.includes("編集画面を開けません")) status.focus?.();
      else if (!button.hidden && !button.disabled && button.getClientRects?.().length) {
        button.focus({ preventScroll: true });
        if (button === start) start.scrollIntoView({ block: "nearest" });
      }
      else [pause, resume, restore, finish, openRecording, jumpDrafts, start].find((target) => !target.hidden && !target.disabled && target.getClientRects?.().length)?.focus();
    }
  }
}

async function send(message) {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.error || "操作を完了できませんでした");
  return response.value;
}

function renderCaptureState(state = {}) {
  currentCaptureState = state;
  captureStateAvailable = true;
  syncDraftRecoveryPlacement();
  const active = ["recording", "paused", "finish_failed", "reinjection_failed", "cancel_failed"].includes(state.phase);
  const waitingForRestore = Boolean(state.restorePending || state.phase === "starting" || state.phase === "restore_pending");
  const phase = waitingForRestore ? "restore_pending" : state.phase || "idle";
  if (active || state.phase === "starting" || (state.sessionId && state.sessionId !== finishedDraftId)) finishedDraftId = null;
  recordingState.textContent = ({ recording: "操作を記録中", paused: "一時停止中", finish_failed: "終了できません", reinjection_failed: "再開が必要", cancel_failed: "取消を再試行", restore_pending: "復元が必要" })[phase] || (finishedDraftId ? "下書き保存済み" : "準備完了");
  recordingState.setAttribute?.("data-phase", phase);
  start.setAttribute?.("aria-describedby", "privacy privacyNote");
  status.setAttribute?.("data-tone", phase.endsWith("_failed") ? "error" : waitingForRestore || state.captureLimitReached ? "warning" : "info");
  if (state.mode) mode.value = state.mode;
  modeBadge.textContent = state.mode === "pc" ? "PC" : state.mode ? mode.selectedOptions?.[0]?.textContent || "" : "";
  start.hidden = active || waitingForRestore;
  mode.disabled = active || waitingForRestore;
  finish.hidden = !active || state.phase === "cancel_failed" || (waitingForRestore && state.phase !== "recording");
  pause.hidden = state.phase !== "recording" || waitingForRestore;
  cancel.hidden = !active && !waitingForRestore;
  cancel.textContent = state.phase === "cancel_failed" ? "もう一度キャンセル" : "破棄";
  cancel.setAttribute?.("aria-haspopup", state.phase === "cancel_failed" ? "false" : "dialog");
  resume.hidden = !["paused", "reinjection_failed"].includes(state.phase) || Boolean(state.captureLimitReached) || waitingForRestore;
  restore.hidden = !waitingForRestore;
  syncControlAvailability();

  if (waitingForRestore) {
    status.textContent = state.finishFailed
      ? "記録の終了結果を確認できません。画面サイズを元に戻して、もう一度終了してください。"
      : "画面サイズの復元結果を確認できません。対象タブを確認して、もう一度復元してください。";
  } else if (state.phase === "reinjection_failed") {
    status.textContent = "ページ移動後に記録を再開できませんでした。対象タブで再開するか、ここまでの操作で記録を終了して、手順書を編集してください。";
  } else if (state.phase === "finish_failed") {
    status.textContent = "終了処理の結果を確認できません。対象タブを開いて、もう一度終了してください。";
  } else if (state.phase === "cancel_failed") {
    status.textContent = "キャンセルが完了していません。記録データと復元情報は残っています。もう一度キャンセルしてください。";
  } else if (state.captureLimitReached) {
    status.textContent = "記録の上限に達しました。「終了して編集」で下書きを開いてください。";
  } else if (state.phase === "paused") {
    status.textContent = "記録を始めたタブで「再開」を押してください。";
  } else if (state.recording || state.phase === "recording") {
    status.textContent = "記録を始めたタブで操作し、終わったら「終了して編集」を押してください。画像は未加工です。";
  } else if (finishedDraftId) {
    status.setAttribute?.("data-tone", "success");
    status.textContent = "下書きを端末に保存しました。";
  } else {
    status.textContent = "";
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

async function showFinishFailureOutcome() {
  let current = {};
  let statusAvailable = true;
  try {
    current = await send({ type: "capture:status" });
    if (!current || typeof current !== "object" || Array.isArray(current)) throw new Error("INVALID_CAPTURE_STATUS");
  } catch {
    statusAvailable = false;
    current = {};
  }
  const draftsState = await refreshDrafts();
  renderCaptureState(current);
  if (!statusAvailable) showUnavailable();
  status.setAttribute?.("data-tone", "error");
  status.textContent = finishFailureMessage(current, statusAvailable, draftsState);
}

// Holding Enter must not activate the newly focused shortcut or reopen a tab.
for (const control of [finish, openRecording, openDraft]) {
  control.addEventListener("keydown", event => {
    if (event.key === "Enter" && event.repeat && !event.isComposing) event.preventDefault();
  });
}

// Keep the end of the name and its action together when the label wraps
// or a retry message is inserted. Never scroll away from another control.
function keepDraftChoiceVisible() {
  if (!draftOpenError.hidden && document.activeElement === draftOpenError) draftOpenError.scrollIntoView({ block: "nearest" });
  if (openDraft.disabled || (document.activeElement !== recentDraft && document.activeElement !== openDraft)) return;
  if (recentDraft.getBoundingClientRect().top < 8 || openDraft.getBoundingClientRect().bottom > window.innerHeight - 8) {
    openDraft.scrollIntoView({ block: "end" });
  }
}
globalThis.addEventListener?.("resize", keepDraftChoiceVisible);

function clearDraftError() {
  draftOpenError.hidden = true;
  openDraft.removeAttribute?.("aria-describedby");
}

function showSelectedDraft() {
  clearDraftError();
  openDraft.disabled = operationInFlight || !recentDraft.value;
  const selected = recentDraft.selectedOptions?.[0];
  draftValue.textContent = selected?.label || selected?.textContent || "";
  const details = draftLabels.get(selected)?.dated ? "" : selected?.title;
  recentDetails.hidden = !details;
  recentDetails.textContent = details || "";
}
recentDraft.addEventListener("change", () => {
  showSelectedDraft();
  keepDraftChoiceVisible();
});
recentDraft.addEventListener("focus", () => {
  if (recentDraft.matches(":focus-visible")) keepDraftChoiceVisible();
});
document.querySelector("#backToRecord").addEventListener("click", () => {
  if (start.hidden) return;
  mode.scrollIntoView({ block: "center" });
  mode.focus({ preventScroll: true });
});

jumpDrafts.addEventListener("click", () => {
  draftSection.scrollIntoView({ block: "start" });
  recentDraft.focus({ preventScroll: true });
  keepDraftChoiceVisible();
});

async function refreshDrafts(selectedId) {
  try {
    const drafts = (await draftStore.list()).sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
    recentDraft.replaceChildren();
    document.querySelector("#draftCount").textContent = String(drafts.length);
    document.querySelector("#jumpCount").textContent = String(drafts.length);
    const byLabel = new Map();
    for (const draft of drafts) {
      const option = document.createElement("option");
      option.value = draft.id;
      const count = draft.steps?.length || 0;
      const updated = Date.parse(draft.updatedAt);
      const title = typeof draft.title === "string" ? draft.title.trim() : "";
      option.textContent = count + "手順 · " + (title || "無題の下書き");
      draftLabels.set(option, { count, title: title || "無題の下書き" });
      option.title = Number.isFinite(updated) ? new Date(updated).toLocaleString("ja-JP", {
        year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
      }) + " 更新" : "";
      if (!byLabel.has(option.textContent)) byLabel.set(option.textContent, []);
      byLabel.get(option.textContent).push(option);
      recentDraft.append(option);
    }
    // Native pickers may clip long titles. Put the distinguishing data first
    // and include it in the keyboard and screen-reader value, not just a tooltip.
    for (const group of byLabel.values()) {
      if (group.length < 2) continue;
      // Match the panel's numbering within each displayed minute.
      const byMinute = new Map();
      for (const item of group) {
        if (!byMinute.has(item.title)) byMinute.set(item.title, []);
        byMinute.get(item.title).push(item);
      }
      for (const tied of byMinute.values()) {
        tied.forEach((item, index) => {
          const order = tied.length > 1 ? "同名 " + (index + 1) + "/" + tied.length + " · " : "";
          item.textContent = order + (item.title || "更新日時不明") + " · " + item.textContent;
          draftLabels.get(item).dated = true;
        });
      }
    }
    // A refresh after a failed open must never select another draft for retry.
    if (selectedId) {
      recentDraft.value = selectedId;
      if (!recentDraft.value && drafts.length) {
        const prompt = document.createElement("option");
        prompt.textContent = "下書きを選んでください";
        prompt.value = "";
        prompt.disabled = prompt.selected = true;
        recentDraft.prepend(prompt);
      }
      if (finishedDraftId && !drafts.some(item => item.id === finishedDraftId)) {
        finishedDraftId = null;
        if (captureStateAvailable) renderCaptureState(currentCaptureState);
      }
    }
    listAvailable = true;
    syncRecordingReceipt();
    showSelectedDraft();
    jumpDrafts.hidden = draftSection.hidden = drafts.length === 0;
    return { available: true, count: drafts.length };
  } catch {
    listAvailable = false;
    syncRecordingReceipt();
    if (!selectedId) jumpDrafts.hidden = draftSection.hidden = true;
    return { available: false, count: 0 };
  }
}

start.addEventListener("click", () => withBusy(start, "記録を開始しています…", async () => {
  recordingState.textContent = "開始中";
  recordingState.setAttribute?.("data-phase", "starting");
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!Number.isSafeInteger(tab?.id) || tab.id < 0) throw new Error("NO_ACTIVE_TAB");
    const result = await send({ type: "capture:start", tabId: tab.id, mode: mode.value });
    renderCaptureState({ recording: true, phase: "recording", sessionId: result?.sessionId, mode: mode.value });
  } catch (error) {
    await refreshCaptureState();
    if (!captureStateAvailable) return;
    if (currentCaptureState.restorePending) {
      status.textContent = "画面を元に戻せませんでした。復元情報は残っています。もう一度復元してください。";
      return;
    }
    if (start.hidden) return;
    recordingState.textContent = "開始できません";
    recordingState.setAttribute?.("data-phase", "start_failed");
    status.setAttribute?.("data-tone", "error");
    start.setAttribute?.("aria-describedby", "status privacy privacyNote");
    if (error?.message === "CAPTURE_STORAGE_UNAVAILABLE") status.textContent = "保存先を確認できず、開始できません。\n空き容量を確かめ、もう一度開始してください。";
    else if (error?.message === "RESPONSIVE_VIEWPORT_UNAVAILABLE") status.textContent = "画面を指定のサイズに調整できません。別の向きか「PC」を選んでください。";
    else if (error?.message === "NO_ACTIVE_TAB") status.textContent = "記録するタブが見つかりません。\n" + SITE_GUIDANCE;
    else if (error?.message === "CAPTURE_TARGET_CHANGED") status.textContent = "記録する画面が切り替わりました。\n元の画面で、もう一度開始してください。";
    else status.textContent = SITE_GUIDANCE;
  }
}));

finish.addEventListener("click", () => withBusy(finish, "保存中…", async () => {
  let result;
  try {
    result = await send({ type: "capture:finish", sessionId: currentCaptureState.sessionId ?? undefined });
  } catch {
    await showFinishFailureOutcome();
    return;
  }

  const { draftId, restorePending } = result || {};
  if (typeof draftId !== "string" || !draftId.trim()) {
    await showFinishFailureOutcome();
    return;
  }
  let editorOpenError = null;
  try {
    await chrome.tabs.create({ url: chrome.runtime.getURL(`editor/editor.html#${encodeURIComponent(draftId)}`) });
  } catch (error) {
    editorOpenError = error;
  }
  const draftsState = await refreshDrafts();
  const listed = [...(recentDraft.options || [])].some((option) => option.value === draftId);
  finishedDraftId = listed || !draftsState.available ? draftId : null;
  if (listed) {
    recentDraft.value = draftId;
    showSelectedDraft();
  }
  renderCaptureState({ restorePending: Boolean(restorePending), sessionId: restorePending ? draftId : null });
  if (restorePending) {
    return;
  } else if (editorOpenError) {
    recordingState.textContent = "編集待ち";
    recordingState.setAttribute?.("data-phase", "editor_failed");
    status.setAttribute?.("data-tone", "error");
    status.textContent = savedDraftOpenMessage(draftsState);
    syncDraftRecoveryPlacement(!finishedDraftId);
  } else {
    status.setAttribute?.("data-tone", "success");
    status.textContent = "下書きを端末に保存し、編集画面を開きました。";
    window.close();
  }
}));

pause.addEventListener("click", () => withBusy(pause, "停止中…", async () => {
  // A rejected pause can already have persisted a paused session. Reconcile it
  // before choosing between retry and resume, including capture limits.
  await send({ type: "capture:pause" }).catch(() => undefined);
  await refreshCaptureState();
  if (captureStateAvailable && currentCaptureState.phase === "recording") {
    status.setAttribute?.("data-tone", "error");
    status.textContent = "一時停止できませんでした。記録は続いています。もう一度お試しください。";
  }
}));

resume.addEventListener("click", () => withBusy(resume, "再開中…", async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await send({ type: "capture:resume", tabId: tab?.id });
    renderCaptureState({ recording: true, phase: "recording", sessionId: currentCaptureState.sessionId, mode: currentCaptureState.mode });
  } catch {
    await refreshCaptureState();
    if (captureStateAvailable && !resume.hidden) {
      status.setAttribute?.("data-tone", "error");
      status.textContent = "記録を再開できませんでした。記録を始めたタブに戻って、もう一度お試しください。";
    }
  }
}));

function discardRecording(sessionId) {
  return withBusy(cancel, "破棄中…", async () => {
    try {
      const result = await send({ type: "capture:cancel", sessionId });
      renderCaptureState({ restorePending: result.restorePending });
      if (!result.restorePending) status.textContent = "記録を破棄しました。保存済みの下書きは残っています。";
    } catch {
      await refreshCaptureState();
      if (captureStateAvailable && currentCaptureState.phase !== "cancel_failed") {
        status.setAttribute?.("data-tone", "error");
        status.textContent = "破棄の結果を確認できません。現在の記録を確認してください。";
      }
    }
  });
}

cancel.addEventListener("click", () => {
  if (operationInFlight || !captureStateAvailable || discardDialog.open) return;
  const sessionId = currentCaptureState.sessionId ?? null;
  if (currentCaptureState.phase === "cancel_failed") return discardRecording(sessionId);
  discardDialog.returnValue = "keep";
  discardDialog.addEventListener("close", () => {
    if (discardDialog.returnValue === "discard" && captureStateAvailable) void discardRecording(sessionId);
  }, { once: true });
  discardDialog.showModal();
});

restore.addEventListener("click", () => withBusy(restore, "画面を復元しています…", async () => {
  try {
    await send({ type: "capture:restore" });
    await refreshCaptureState();
  } catch {
    status.setAttribute?.("data-tone", "error");
    status.textContent = "画面を復元できませんでした。復元情報は残っています。もう一度復元してください。";
  }
}));

async function openDraftEditor(draftId, fromList = false) {
  if (!draftId) return;
  try {
    await chrome.tabs.create({ url: chrome.runtime.getURL(`editor/editor.html#${encodeURIComponent(draftId)}`) });
    if (captureStateAvailable) renderCaptureState(currentCaptureState);
    status.setAttribute?.("data-tone", "success");
    status.textContent = "下書きの編集画面を開きました。";
  } catch {
    if (fromList) {
      await refreshDrafts(draftId);
      if (recentDraft.value === draftId) {
        openDraft.before(draftOpenError);
        openDraft.setAttribute("aria-describedby", "draftOpenError");
        draftOpenError.textContent = "編集画面を開けませんでした。この下書きをもう一度開いてください。";
      } else {
        draftSection.before(draftOpenError);
        draftOpenError.textContent = "選んだ下書きが一覧にありません。" + (draftSection.hidden ? "" : "別の下書きを選んでください。");
      }
      draftOpenError.hidden = false;
      return;
    }
    status.setAttribute?.("data-tone", "error");
    status.textContent = "編集画面を開けませんでした。下書きはこの端末に残っています。もう一度開いてください。";
  }
}

openDraft.addEventListener("click", () => withBusy(openDraft, "下書きを開いています…", () => openDraftEditor(recentDraft.value, true)));
openRecording.addEventListener("click", () => {
  if (!finishedDraftId || openRecording.hidden) return;
  return withBusy(openRecording, "下書きを開いています…", () => openDraftEditor(finishedDraftId));
});

Promise.all([
  refreshCaptureState(),
  refreshDrafts()
]).then(([, drafts]) => {
  if (drafts.available || !captureStateAvailable || operationInFlight || status.textContent) return;
  status.setAttribute?.("data-tone", "warning");
  status.textContent = "下書き一覧を読み込めませんでした。記録の開始時に保存先を確認します。一覧を確認するにはもう一度開いてください。";
});
