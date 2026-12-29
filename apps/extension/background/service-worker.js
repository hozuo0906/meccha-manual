import { normalizeCaptureEvent, selectionInstruction } from "../capture/privacy.js";
import { VIEWPORTS } from "../responsive/viewports.js";
import { applyResponsiveViewport, originalWindowSnapshot, restoreOriginalWindow } from "../responsive/window-lifecycle.js";
import { draftStore } from "../storage/draft-store.js";
import { captureLiveStore as importedCaptureLiveStore } from "../storage/capture-live-store.js";
import { mergeCaptureEvents } from "./event-merge.js";
import { nextRecoveryJournal } from "./recovery-journal.js";
import { recoverWindowSession } from "./session-recovery.js";
import { CLOUD_CLAIM_MAX_ASSETS, handleExternalCloudClaimMessage } from "./cloud-claim.js";
import { STAGING_ONBOARDING_ORIGIN } from "../onboarding-config.js";
import { buildContinueUrl, handoffReadyStorageKey, handoffStorageKey, validOfficeFormat, validOutputAction, withHandoffDraftLock, withHandoffReadyLock } from "../editor/handoff.js";

const SESSION_KEY = "activeCaptureSession";
const RECOVERY_KEY = "captureRecoveryJournal";
const SCREENSHOT_TIMING_KEY = "captureScreenshotAt";
let sessionOperation = Promise.resolve();
let reinjectionFailureSessionId = null;
let navigationFallback = null;
let lastStepScreenshotAt = 0;
const captureEventGenerations = new Map();
const captureEventIds = new Map();
const captureTargetWindows = new Map();
const MIN_STEP_SCREENSHOT_INTERVAL_MS = 500;
const captureLiveStore = importedCaptureLiveStore;
const MAX_CAPTURE_STEPS = 200;
const PREPARED_CLICK_TTL_MS = 8_000;
let preparedClick = null;
let preparedExpiry;
let recorderDocument = null;
let pendingStartTarget = null;

function dropPreparedClick() {
  clearTimeout(preparedExpiry);
  preparedClick = null;
}

function clearNavigationFallback(sessionId) {
  if (!sessionId || navigationFallback?.sessionId === sessionId) navigationFallback = null;
}

function navigationFallbackEvents(sessionId, event) {
  const existing = navigationFallback?.sessionId === sessionId ? navigationFallback.events : [];
  return mergeCaptureEvents({ events: existing }, [event]).events;
}

function clearReinjectionFailureMarker(sessionId) {
  if (sessionId && sessionId === reinjectionFailureSessionId) reinjectionFailureSessionId = null;
}

function rememberCaptureTargetWindow(session) {
  if (Number.isInteger(session?.tabId) && Number.isInteger(session?.windowId)) captureTargetWindows.set(session.tabId, session.windowId);
}

function serializeSessionOperation(task) {
  const run = sessionOperation.then(task, task);
  sessionOperation = run.catch(() => undefined);
  return run;
}

async function readRecoveryJournal() {
  return (await chrome.storage.local.get(RECOVERY_KEY))[RECOVERY_KEY] ?? null;
}

async function persistRecoveryJournal(sessionId, events = [], phase, captureLimitReached) {
  const current = await readRecoveryJournal();
  const next = nextRecoveryJournal(current, { sessionId, events, phase });
  const limit = captureLimitReached || (current?.sessionId === sessionId ? current.captureLimitReached : undefined);
  if (limit) next.captureLimitReached = limit;
  await chrome.storage.local.set({ [RECOVERY_KEY]: next });
  if (phase && phase !== "reinjection_failed") clearReinjectionFailureMarker(sessionId);
  return next;
}

async function clearRecoveryJournal(sessionId) {
  const current = await readRecoveryJournal();
  if (!current || !sessionId || current.sessionId === sessionId) await chrome.storage.local.remove(RECOVERY_KEY);
}

async function clearLiveCapture(sessionId) {
  if (!sessionId) return true;
  try {
    await captureLiveStore.clear(sessionId);
    return true;
  } catch {
    return false;
  }
}

async function retainCancelFailure(session) {
  const failedSession = {
    ...session,
    phase: "cancel_failed",
    finishFailed: false,
    failureCategory: "cancel_cleanup_failed",
    restorePending: Boolean(session.restorePending)
  };
  const journalSaved = await persistRecoveryJournal(session.id, failedSession.events || [], "cancel_failed").then(() => true, () => false);
  const sessionSaved = await setSession(failedSession).then(() => true, () => false);
  if (!journalSaved && !sessionSaved) throw new Error("キャンセルした記録の一時画像を削除できませんでした。対象タブを閉じずに、もう一度キャンセルしてください。");
  return failedSession;
}

async function finalizeCancelledSession(session) {
  try {
    await clearRecoveryJournal(session.id);
    await setSession(null);
    return true;
  } catch {
    await retainCancelFailure(session);
    return false;
  }
}

async function getSession() {
  let session = (await chrome.storage.session.get(SESSION_KEY))[SESSION_KEY] ?? null;
  // A MV3 worker can be unloaded mid-recording. Keep only the active top
  // document identity in session storage, never in the journal or draft.
  if (session?.recorderDocumentId) {
    const { recorderDocumentId, ...capture } = session;
    if (!recorderDocument && session.phase === "recording" && typeof recorderDocumentId === "string") {
      recorderDocument = { tabId: session.tabId, documentId: recorderDocumentId };
    }
    session = capture;
  }
  const recovery = await readRecoveryJournal();
  if (!session && recovery?.phase === "cancel_failed" && typeof recovery.sessionId === "string" && recovery.sessionId) {
    return {
      id: recovery.sessionId,
      tabId: null,
      windowId: null,
      mode: "pc",
      phase: "cancel_failed",
      finishFailed: false,
      restorePending: false,
      events: recovery.events || [],
      stepImageRefs: []
    };
  }
  if (!session) {
    clearNavigationFallback();
    return null;
  }
  rememberCaptureTargetWindow(session);
  if (session.id === reinjectionFailureSessionId) session = { ...session, phase: "reinjection_failed", reinjectionFailed: true };
  if (recovery?.sessionId === session.id) {
    session = mergeCaptureEvents(session, recovery.events || []);
  }
  if (navigationFallback?.sessionId === session.id) session = mergeCaptureEvents(session, navigationFallback.events || []);
  else clearNavigationFallback();
  if (recovery?.sessionId === session.id && recovery.phase && session.id !== reinjectionFailureSessionId) {
    return {
      ...session,
      phase: recovery.phase,
      finishFailed: recovery.phase === "finish_failed" ? true : recovery.phase === "cancel_failed" ? false : session.finishFailed,
      ...(recovery.captureLimitReached ? { captureLimitReached: recovery.captureLimitReached } : {})
    };
  }
  return session;
}

async function setSession(session) {
  if (session?.phase !== "recording") {
    dropPreparedClick();
    recorderDocument = null;
  }
  if (session) {
    const stored = recorderDocument?.tabId === session.tabId && recorderDocument
      ? { ...session, recorderDocumentId: recorderDocument.documentId } : session;
    await chrome.storage.session.set({ [SESSION_KEY]: stored });
    clearNavigationFallback(session.id);
    if (session.phase !== "reinjection_failed") clearReinjectionFailureMarker(session.id);
  } else {
    await chrome.storage.session.remove(SESSION_KEY);
    captureTargetWindows.clear();
    captureEventGenerations.clear();
    captureEventIds.clear();
    clearNavigationFallback();
    clearReinjectionFailureMarker(reinjectionFailureSessionId);
  }
}

async function measureViewport(tabId) {
  // windows.update may resolve before the docked side panel and the page
  // receive the new bounds. Wait for a short quiet interval in the page so
  // that the next correction uses the same layout as windows.get.
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => new Promise((resolve) => {
      let quiet;
      const finish = () => {
        clearTimeout(quiet);
        clearTimeout(deadline);
        removeEventListener("resize", resized);
        resolve({ innerWidth, innerHeight });
      };
      const resized = () => { clearTimeout(quiet); quiet = setTimeout(finish, 100); };
      const deadline = setTimeout(finish, 600);
      addEventListener("resize", resized);
      resized();
    })
  });
  return result;
}

async function injectRecorder(tabId) {
  const target = { tabId, allFrames: true };
  await chrome.scripting.executeScript({ target, world: "MAIN", files: ["content/history-bridge.js"] });
  const frames = await chrome.scripting.executeScript({ target, files: ["content/recorder.js"] });
  const documentId = frames?.find((frame) => frame.frameId === 0)?.documentId;
  recorderDocument = documentId ? { tabId, documentId } : null;
}

// Chromium also dispatches tabs.onUpdated for pushState, replaceState and
// fragment changes. The isolated recorder already reports those, including
// back/forward. A hard reload has a different documentId, even at the same URL.
async function inspectRecorderDocument(tabId) {
  if (recorderDocument?.tabId !== tabId) return {};
  try {
    const [top] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => typeof globalThis.__mecchaManualRecorder === "function"
    });
    if (top?.frameId !== 0 || !top.documentId) return {};
    return { documentId: top.documentId, installed: top.documentId === recorderDocument.documentId && top.result === true };
  } catch {
    return {};
  }
}

async function stopRecorder(tabId, command = "drain") {
  dropPreparedClick();
  recorderDocument = null;
  const execute = () => chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: (recorderCommand) => {
      if (recorderCommand === "retain") {
        const recorder = globalThis.__mecchaManualRecorder;
        if (typeof recorder !== "function") return { retainAck: true, recorderPresent: false, events: [] };
        const events = recorder("retain");
        return { retainAck: true, recorderPresent: true, events };
      }
      if (recorderCommand !== "release") return globalThis.__mecchaManualRecorder?.(recorderCommand);
      const recorder = globalThis.__mecchaManualRecorder;
      if (typeof recorder !== "function") return { releaseAck: true };
      const result = recorder("release");
      return { releaseAck: globalThis.__mecchaManualRecorder === undefined, result };
    },
    args: [command]
  });
  if (command === "release") {
    const results = await execute();
    if (!Array.isArray(results) || results.length === 0 || results.some((entry) => entry?.result?.releaseAck !== true)) {
      throw new Error("RECORDER_RELEASE_UNCONFIRMED");
    }
    return [];
  }
  if (command === "retain") {
    const results = await execute();
    if (!Array.isArray(results) || results.length === 0 || results.some((entry) => entry?.result?.retainAck !== true || !Array.isArray(entry.result.events))) {
      throw new Error("RECORDER_RETAIN_UNCONFIRMED");
    }
    return results.flatMap(({ result }) => result.events);
  }
  const results = await execute().catch(() => []);
  return results.flatMap(({ result }) => Array.isArray(result) ? result : result ? [result] : []);
}

async function appendCaptureEvent(session, event) {
  if (!event) return session;
  const next = mergeCaptureEvents(session, [event]);
  if (next === session) return session;
  if (next.events.length > MAX_CAPTURE_STEPS) return markCaptureLimit(session, "steps");
  try {
    await setSession(next);
  } catch (error) {
    const recoveryEvents = navigationFallbackEvents(session.id, normalizeCaptureEvent(event));
    await persistRecoveryJournal(session.id, recoveryEvents);
    clearNavigationFallback(session.id);
    throw error;
  }
  return next;
}

async function attemptRestore(session) {
  if (session?.mode === "pc") return true;
  try {
    const result = await recoverWindowSession(session, { persist: setSession, restore: (original) => restoreOriginalWindow(original, chrome.windows) });
    return result.restored;
  } catch {
    try {
      await restoreOriginalWindow(session.originalWindow, chrome.windows);
      return true;
    } catch {
      return false;
    }
  }
}

async function windowStillExists(windowId) {
  try {
    await chrome.windows.get(windowId);
    return true;
  } catch {
    return false;
  }
}

async function recoverInterruptedStartingSession() {
  const session = await getSession();
  if (session?.phase !== "starting") return;
  await stopRecorder(session.tabId);
  if (!(await windowStillExists(session.windowId))) {
    await setSession(null);
    await clearRecoveryJournal(session.id);
    return;
  }
  const restored = await attemptRestore(session);
  if (restored) {
    await setSession(null);
    await clearRecoveryJournal(session.id);
  }
}

// Only the two local probes can time out. Racing the entire start could
// inject a recorder after the user had already seen a failure.
async function checkRecordingStorage(id) {
  const controller = new AbortController();
  let timer;
  try {
    await Promise.race([
      Promise.all([draftStore.probe(id, controller.signal), captureLiveStore.probe(id, controller.signal)]),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("STORAGE_TIMEOUT")), 4000); })
    ]);
  } catch {
    throw new Error("CAPTURE_STORAGE_UNAVAILABLE");
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

async function startCapture(tabId, mode) {
  if (await getSession()) throw new Error("既に操作を記録しています");
  const viewport = VIEWPORTS[mode];
  if (!viewport) throw new TypeError("表示モードが不正です");
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab?.active) throw new Error("TARGET_TAB_UNAVAILABLE");
  const id = crypto.randomUUID();
  let window;
  // A round trip to another tab must also invalidate this particular start.
  // New starts are serialized with all other session actions.
  pendingStartTarget = { tabId, windowId: tab.windowId, changed: false };
  try {
    await checkRecordingStorage(id);
    window = await chrome.windows.get(tab.windowId).catch(() => null);
    if (!window) throw new Error("TARGET_TAB_UNAVAILABLE");
    await visibleCaptureTab(pendingStartTarget);
    if (pendingStartTarget.changed) throw new Error("TARGET_TAB_NOT_VISIBLE");
  } finally {
    pendingStartTarget = null;
  }
  const session = {
    id,
    tabId,
    windowId: tab.windowId,
    mode,
    phase: "starting",
    restorePending: false,
    originalWindow: originalWindowSnapshot(window),
    events: [],
    stepImageRefs: [],
    startedAt: Date.now()
  };
  captureEventIds.delete(tabId);
  captureEventGenerations.delete(tabId);
  rememberCaptureTargetWindow(session);
  await clearRecoveryJournal();
  await setSession(session);
  try {
    if (mode !== "pc") {
      const { actual } = await applyResponsiveViewport({ windowId: tab.windowId, tabId, viewport, windowsApi: chrome.windows, measure: measureViewport });
      session.startViewport = { width: actual.innerWidth, height: actual.innerHeight };
    }
    await injectRecorder(tabId);
    await setSession({ ...session, phase: "recording" });
    return { sessionId: session.id, modeLabel: viewport.label };
  } catch (error) {
    await stopRecorder(tabId);
    const restored = await attemptRestore(session);
    if (restored) await setSession(null);
    if (restored && error?.message === "RESPONSIVE_VIEWPORT_UNAVAILABLE") throw error;
    throw new Error(restored ? "記録を開始できませんでした。下書きは変更されていません。" : "画面サイズを元に戻せませんでした。記録データと復元情報は残っています。もう一度復元してください。");
  }
}

async function visibleCaptureTab(session) {
  let tab;
  try { tab = await chrome.tabs.get(session.tabId); }
  catch { throw new Error("TARGET_TAB_UNAVAILABLE"); }
  if (!tab.active || tab.windowId !== session.windowId) throw new Error("TARGET_TAB_NOT_VISIBLE");
  return tab;
}

function captureDocumentIdentity() {
  return {
    href: String(globalThis.location?.href || document.URL || ""),
    timeOrigin: Number.isFinite(globalThis.performance?.timeOrigin) ? globalThis.performance.timeOrigin : null,
    readyState: document.readyState,
    visibilityState: document.visibilityState
  };
}

async function assertCaptureTarget(session, expectedIdentity = null) {
  await visibleCaptureTab(session);
  let current;
  try {
    const [result] = await chrome.scripting.executeScript({ target: { tabId: session.tabId }, func: captureDocumentIdentity });
    current = result?.result;
  } catch {
    throw new Error("TARGET_TAB_UNAVAILABLE");
  }
  if (!current || current.visibilityState === "hidden") throw new Error("TARGET_TAB_NOT_VISIBLE");
  if (expectedIdentity && (current.href !== expectedIdentity.href || current.timeOrigin !== expectedIdentity.timeOrigin)) {
    throw new Error("CAPTURE_NAVIGATION_CHANGED");
  }
  return current;
}

async function currentCaptureTarget(session, event, phase) {
  const selection = event?.kind === "input" && event.label === "選択欄";
  const scroll = event?.kind === "scroll";
  if (!selection && !scroll && (event?.kind !== "click" || event.clickTarget?.topFrame !== true)) return null;
  try {
    const [result] = await chrome.scripting.executeScript({ target: { tabId: session.tabId },
      func: (eventId, pass, scroll) => globalThis.__mecchaManualRecorder?.(scroll ? "scroll-frame" : "click-target", eventId, pass),
      args: [event.eventId, selection || scroll ? phase : null, scroll] });
    const current = result?.result;
    if (scroll) {
      if (result?.frameId !== 0 || !result.documentId || !current?.viewport) return null;
      const { viewportWidth, viewportHeight, devicePixelRatio, scrollX, scrollY } = current.viewport;
      const viewport = { viewportWidth, viewportHeight, devicePixelRatio, scrollX, scrollY };
      if (!Object.values(viewport).every(Number.isFinite) || viewportWidth <= 0 || viewportHeight <= 0 ||
          devicePixelRatio <= 0 || devicePixelRatio > 8) return null;
      return { viewport, documentId: result.documentId, token: current.token };
    }
    if (selection) {
      const rect = normalizeCaptureEvent({ kind: "click", clickTarget: current?.rect || current }).clickTarget;
      return rect ? { rect, documentId: result.frameId === 0 ? result.documentId : null, token: current.token } : null;
    }
    const keys = ["x", "y", "width", "height", "viewportWidth", "viewportHeight", "devicePixelRatio", "scrollX", "scrollY", "topFrame"];
    return current && keys.every((key) => current[key] === event.clickTarget[key]) ? { rect: current } : null;
  } catch { return null; }
}

async function takeScreenshot(session, assertCurrent = () => undefined, event) {
  rememberCaptureTargetWindow(session);
  // An explicitly requested cover may be the first screenshot, before any event has
  // established a generation. Register one here so an activation away and
  // back during the capture cannot make an old image look current.
  const captureGeneration = captureEventGenerations.get(session.tabId)
    || nextCaptureEventGeneration(session.tabId, undefined, "screen_changed");
  const assertCaptureCurrent = () => {
    assertCurrent();
    assertCaptureGeneration(session.tabId, captureGeneration);
  };
  let clickTarget = null;
  const initialIdentity = await assertCaptureTarget(session);
  assertCaptureCurrent();
  let paintResult;
  try {
    [paintResult] = await chrome.scripting.executeScript({
      target: { tabId: session.tabId },
      func: () => new Promise((resolve) => {
        if (document.visibilityState === "hidden") { resolve({ ready: false, reason: "TARGET_TAB_NOT_VISIBLE" }); return; }
        let settled = false;
        const finish = (reason = null) => { if (settled) return; settled = true; clearTimeout(timeout); resolve({ ready: !reason, reason }); };
        const timeout = setTimeout(() => finish("SCREENSHOT_PAINT_TIMEOUT"), 1000);
        if (typeof requestAnimationFrame !== "function") { finish("SCREENSHOT_PAINT_UNAVAILABLE"); return; }
        try { requestAnimationFrame(() => { try { requestAnimationFrame(() => finish()); } catch { finish("SCREENSHOT_PAINT_UNAVAILABLE"); } }); }
        catch { finish("SCREENSHOT_PAINT_UNAVAILABLE"); }
      })
    });
  } catch {
    // A committed navigation can remove the old frame while waiting for
    // paint. Distinguish that case from a real failure in the same page.
    assertCaptureCurrent();
    await assertCaptureTarget(session, initialIdentity);
    assertCaptureCurrent();
    throw new Error("SCREENSHOT_PAINT_UNAVAILABLE");
  }
  if (paintResult?.result?.ready !== true) {
    assertCaptureCurrent();
    await assertCaptureTarget(session, initialIdentity);
    assertCaptureCurrent();
    const reason = paintResult?.result?.reason;
    throw new Error(["TARGET_TAB_NOT_VISIBLE", "SCREENSHOT_PAINT_TIMEOUT", "SCREENSHOT_PAINT_UNAVAILABLE"].includes(reason) ? reason : "SCREENSHOT_PAINT_UNAVAILABLE");
  }
  assertCaptureCurrent();
  await assertCaptureTarget(session, initialIdentity);
  assertCaptureCurrent();
  clickTarget = await currentCaptureTarget(session, event, "before");
  assertCaptureCurrent();
  try { await chrome.storage.session.set({ [SCREENSHOT_TIMING_KEY]: { pending: true } }); }
  catch { throw new Error("SCREENSHOT_STORAGE_FAILED"); }
  let dataUrl;
  try {
    assertCaptureCurrent();
    await assertCaptureTarget(session, initialIdentity);
    assertCaptureCurrent();
    lastStepScreenshotAt = Date.now();
    dataUrl = await chrome.tabs.captureVisibleTab(session.windowId, { format: "jpeg", quality: 75 });
  } finally {
    try { await chrome.storage.session.set({ [SCREENSHOT_TIMING_KEY]: { completedAt: Date.now() } }); }
    catch { throw new Error("SCREENSHOT_STORAGE_FAILED"); }
  }
  assertCaptureCurrent();
  await assertCaptureTarget(session, initialIdentity);
  assertCaptureCurrent();
  const after = clickTarget && await currentCaptureTarget(session, event, "after");
  assertCaptureCurrent();
  const beforeBounds = clickTarget?.rect || clickTarget?.viewport;
  const afterBounds = after?.rect || after?.viewport;
  if (beforeBounds && afterBounds && Object.keys(beforeBounds).every((key) => afterBounds[key] === beforeBounds[key])) {
    // Only the original pixels can be used for the next click. The two
    // steps have separate annotations and independent image reviews.
    if (clickTarget.documentId && clickTarget.documentId === after.documentId &&
        typeof after.token === "string" && /^[0-9a-f-]{36}$/.test(after.token)) {
      const { viewportWidth, viewportHeight, devicePixelRatio, scrollX, scrollY } = afterBounds;
      rememberPreparedClick(session, after.documentId, after.token,
        { viewportWidth, viewportHeight, devicePixelRatio, scrollX, scrollY }, dataUrl);
    }
    if (clickTarget.rect) return markClick(dataUrl, clickTarget.rect);
  }
  return dataUrl;
}

function markClick(dataUrl, target) {
  const annotation = {
    id: crypto.randomUUID(), type: "rectangle", x: target.x / target.viewportWidth,
    y: target.y / target.viewportHeight, width: target.width / target.viewportWidth,
    height: target.height / target.viewportHeight, color: "#dc2626", strokeWidth: 3
  };
  return { dataUrl, annotations: [annotation] };
}

async function remainingScreenshotDelay() {
  const timing = (await chrome.storage.session.get(SCREENSHOT_TIMING_KEY))[SCREENSHOT_TIMING_KEY];
  const now = Date.now();
  // All callers share the serialized capture queue. A reservation left here
  // belongs to a stopped worker or a failed final write. Charge one full
  // interval from recovery, then allow a fresh request, including after a restart.
  if (timing?.pending || timing?.completedAt > now) {
    lastStepScreenshotAt = now;
    await chrome.storage.session.set({ [SCREENSHOT_TIMING_KEY]: { completedAt: now } });
  } else if (Number.isFinite(timing?.completedAt)) {
    lastStepScreenshotAt = Math.max(lastStepScreenshotAt, timing.completedAt);
  }
  if (!lastStepScreenshotAt) return 0;
  return Math.min(MIN_STEP_SCREENSHOT_INTERVAL_MS, Math.max(0, MIN_STEP_SCREENSHOT_INTERVAL_MS - (now - lastStepScreenshotAt)));
}

// One ephemeral, uncommitted frame, scoped to the current recording, top
// document and viewport. Never persist it or send image bytes to a page.
function rememberPreparedClick(session, documentId, token, viewport, dataUrl) {
  dropPreparedClick();
  preparedClick = { sessionId: session.id, tabId: session.tabId, windowId: session.windowId,
    documentId, token, viewport, dataUrl, expires: Date.now() + PREPARED_CLICK_TTL_MS };
  preparedExpiry = setTimeout(dropPreparedClick, PREPARED_CLICK_TTL_MS);
}

async function prepareClick(message, sender) {
  if (sender.frameId !== 0 || !sender.documentId || !sender.tab?.active ||
      typeof message.token !== "string" || !/^[0-9a-f-]{36}$/.test(message.token)) return { ready: false };
  const session = await getSession();
  if (session?.phase !== "recording" || session.tabId !== sender.tab.id ||
      session.windowId !== sender.tab.windowId || session.events.length >= MAX_CAPTURE_STEPS ||
      session.stepImageRefs?.filter((r) => r.status === "protected" || r.status === "ready").length >= CLOUD_CLAIM_MAX_ASSETS) return { ready: false };
  // Never make a real user action wait in line for a speculative image.
  const retryAfter = await remainingScreenshotDelay();
  if (retryAfter > 0) return { ready: false, retryAfter };
  const generation = captureEventGenerations.get(session.tabId) || nextCaptureEventGeneration(session.tabId);
  const assertCurrent = () => assertCaptureGeneration(session.tabId, generation);
  const viewport = async () => {
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId: session.tabId, documentIds: [sender.documentId] },
      func: () => {
        if (globalThis.top !== globalThis || document.visibilityState !== "visible" ||
            typeof globalThis.__mecchaManualRecorder !== "function") return null;
        return { viewportWidth: innerWidth, viewportHeight: innerHeight, devicePixelRatio, scrollX, scrollY };
      }
    });
    return frame?.documentId === sender.documentId && frame.frameId === 0 ? frame.result : null;
  };
  try {
    const before = await viewport();
    if (!before) return { ready: false };
    assertCurrent();
    const dataUrl = await takeScreenshot(session, assertCurrent);
    const after = await viewport();
    assertCurrent();
    if (!after || Object.keys(before).some((k) => before[k] !== after[k])) return { ready: false };
    rememberPreparedClick(session, sender.documentId, message.token, after, dataUrl);
    return { ready: true };
  } catch { return { ready: false }; }
}

function consumePreparedClick(message, sender) {
  const frame = preparedClick;
  if (!frame || frame.tabId !== sender.tab?.id) return null;
  dropPreparedClick();
  if (frame.token !== message.frameToken || frame.expires <= Date.now() || sender.frameId !== 0 ||
      frame.documentId !== sender.documentId || frame.windowId !== sender.tab.windowId || !sender.tab.active ||
      message.event?.kind !== "click") return null;
  const target = normalizeCaptureEvent(message.event).clickTarget;
  if (!target || Object.keys(frame.viewport).some((key) => target[key] !== frame.viewport[key])) return null;
  return { sessionId: frame.sessionId, image: markClick(frame.dataUrl, target) };
}

function instructionFor(event) {
  const semanticLabels = new Set(["ボタン", "リンク", "メニュー", "入力欄", "選択欄", "ファイル選択", "保護された入力欄", "操作対象"]);
  const semanticLabel = semanticLabels.has(event.label) ? event.label : "操作対象";
  if (event.kind === "scroll") {
    const label = { up: "上", down: "下", left: "左", right: "右" }[event.direction] || "指定方向";
    return `画面を${label}へスクロールする`;
  }
  if (event.kind === "navigation") return "次のページへ移動する";
  if (event.kind === "input") return semanticLabel === "選択欄" ? selectionInstruction(event.selectionPurpose) : `${semanticLabel}に入力する`;
  if (event.kind === "click" && event.label && (event.labelSource === "caption" || !semanticLabels.has(event.label))) return `【${event.label}】をクリック`;
  return `${semanticLabel}を操作する`;
}

function draftEventFields(event) {
  // The fixed purpose is needed by the local recording and recovery UI only.
  // Once the instruction is composed it must not enter draft or cloud metadata.
  const { selectionPurpose, ...fields } = event;
  return fields;
}

async function prepareRetryViewport(session) {
  if (session.phase !== "finish_failed" || session.restorePending || session.mode === "pc") return;
  const viewport = VIEWPORTS[session.mode];
  if (!viewport) return;
  await applyResponsiveViewport({ windowId: session.windowId, tabId: session.tabId, viewport, windowsApi: chrome.windows, measure: measureViewport });
}

async function finishCapture(coverSessionId, expectedSessionId) {
  let session = await getSession();
  if (!session || !["recording", "paused", "finish_failed", "reinjection_failed"].includes(session.phase)) throw new Error("終了できる記録がありません");
  // A different panel may have replaced or resumed the recording since the user opted in.
  // Check under the session lock, before stopping the recorder or reading its images.
  const coverRequested = coverSessionId !== undefined;
  if ((expectedSessionId !== undefined && expectedSessionId !== session.id) ||
      (coverRequested && (typeof coverSessionId !== "string" || !coverSessionId || coverSessionId !== (session.coverSessionId ?? session.id)))) {
    throw new Error("記録が切り替わりました。現在の記録を確認してから、もう一度お試しください。");
  }
  let draftId;
  let imageCount = 0;
  let missingImageCount = 0;
  let readyImageCountKnown = false;
  let reviewImageCount = 0;
  let drainedPendingEvents;
  try {
    await prepareRetryViewport(session);
    const readyImages = await readyImageCount(session);
    if (readyImages === null) throw new Error("CAPTURE_LIVE_READ_FAILED");
    readyImageCountKnown = true;
    if (readyImages >= CLOUD_CLAIM_MAX_ASSETS && session.captureLimitReached !== "images") session = await markCaptureLimit(session, "images");
    const pendingEvents = await stopRecorder(session.tabId, "retain");
    drainedPendingEvents = pendingEvents;
    const acceptedPendingEvents = pendingEventsForSession(session, pendingEvents);
    for (const event of acceptedPendingEvents) session = await recordEventWithoutImage(session, event);
    if (acceptedPendingEvents.length) await persistRecoveryJournal(session.id, acceptedPendingEvents).catch(() => undefined);
    await setSession(session);
    let liveImages;
    try {
      liveImages = await captureLiveStore.list(session.id);
    } catch {
      throw new Error("CAPTURE_LIVE_READ_FAILED");
    }
    const existingDraft = await draftStore.get(session.id);
    if (existingDraft?.id === session.id) {
      draftId = existingDraft.id;
      imageCount = existingDraft.screenshots.length;
      missingImageCount = (existingDraft.steps || []).filter((step) => !step.screenshotId && !["none", "protected"].includes(step.imageState?.status)).length;
      reviewImageCount = (existingDraft.steps || []).filter((step) => step.imageState?.status === "protected").length;
    } else {
      const stateByEventId = new Map(liveImages.map((image) => [image.eventId, image]));
      const refsByEventId = new Map((session.stepImageRefs || []).map((ref) => [ref.eventId, ref]));
      const imageByEventId = new Map(liveImages.filter((image) => {
        const ref = refsByEventId.get(image.eventId);
        return ["ready", "protected"].includes(image.status) && image.dataUrl && (!ref || (ref.version || 1) <= (image.version || 1));
      }).map((image) => [image.eventId, image]));
      const screenshots = session.events
        .map((event) => imageByEventId.get(event.eventId))
        .filter(Boolean)
        .map((image) => { const review = imageReviewState(image); return { id: image.id, dataUrl: image.dataUrl, masks: [], ...(image.annotations ? { annotations: image.annotations } : {}), privacyReview: review.privacyReview }; });
      if (coverRequested && session.phase === "recording" && !session.paused && !session.finishFailed &&
          !session.reinjectionFailed && !session.restorePending && !session.captureLimitReached && !session.events.length) {
        await waitForScreenshotSlot(session);
        const result = await takeScreenshot(session);
        const dataUrl = typeof result === "string" ? result : result.dataUrl;
        screenshots.push({ id: crypto.randomUUID(), dataUrl, masks: [], privacyReview: manualImageReview() });
      }
      const draft = {
        id: session.id,
        title: "新しい手順書",
        description: "",
        displayMode: session.mode,
        createdAt: new Date(session.startedAt).toISOString(),
        updatedAt: new Date().toISOString(),
        steps: session.events.map((event, index) => ({
          id: crypto.randomUUID(),
          order: index + 1,
          instruction: instructionFor(event),
          ...(imageByEventId.has(event.eventId) ? { screenshotId: imageByEventId.get(event.eventId).id } : {}),
          ...(imageByEventId.has(event.eventId) ? { privacyReview: imageReviewState(imageByEventId.get(event.eventId)).privacyReview } : {}),
          ...draftEventFields(event),
          imageState: imageByEventId.has(event.eventId)
            ? { ...finalStepImageState(stateByEventId.get(event.eventId), refsByEventId.get(event.eventId)), status: imageReviewState(imageByEventId.get(event.eventId)).status, reason: null }
            : finalStepImageState(stateByEventId.get(event.eventId), refsByEventId.get(event.eventId))
        })),
        screenshots
      };
      imageCount = screenshots.length;
      reviewImageCount = draft.steps.filter((step) => step.imageState.status === "protected").length;
      missingImageCount = draft.steps.filter((step) => ["failed", "unavailable"].includes(step.imageState.status)).length;
      await draftStore.put(draft);
      draftId = draft.id;
    }
    await captureLiveStore.clear(session.id);
    await stopRecorder(session.tabId, "release");
  } catch {
    const retryBase = readyImageCountKnown && drainedPendingEvents !== undefined ? mergePendingEventsWithoutImages(session, drainedPendingEvents) : session;
    const retrySession = { ...retryBase, phase: "finish_failed", finishFailed: true, failureCategory: "draft_finish_failed" };
    const journalSaved = await persistRecoveryJournal(session.id, retrySession.events, "finish_failed").then(() => true, () => false);
    const restored = await attemptRestore(retrySession);
    const sessionSaved = await setSession({ ...retrySession, restorePending: !restored }).then(() => true, () => false);
    if ((journalSaved || sessionSaved) && readyImageCountKnown && drainedPendingEvents !== undefined) await stopRecorder(session.tabId, "release");
    if (!journalSaved && !sessionSaved) throw new Error("端末の保存領域へ記録を保存できませんでした。記録の復旧を保証できません。対象タブを閉じずに空き容量を確認してください。");
    throw new Error(restored
      ? "記録の終了結果を確認できません。対象タブを開いて、もう一度「記録を終了して編集」をお試しください。"
      : "画面サイズの復元結果を確認できません。先に復元してから、もう一度お試しください。");
  }
  const restored = await attemptRestore(session);
  if (restored) await setSession(null);
  await clearRecoveryJournal(session.id);
  return { draftId, restorePending: !restored, imageCount, missingImageCount, reviewImageCount };
}

async function cancelCapture(expectedSessionId) {
  const session = await getSession();
  if (!session) return { cancelled: true, restorePending: false };
  // A confirmation can outlive its recording, e.g. in a second window.
  // Compare while holding the session queue, before any destructive action.
  if (expectedSessionId !== undefined && expectedSessionId !== session.id) {
    throw new Error("記録が切り替わりました。現在の記録は破棄していません。");
  }
  const cancelSession = { ...session, finishFailed: false, failureCategory: "cancel" };
  await retainCancelFailure({ ...cancelSession, restorePending: session.mode !== "pc" || Boolean(session.restorePending) });
  if (Number.isInteger(session.tabId)) await stopRecorder(session.tabId);
  const shouldRestore = session.mode !== "pc"
    && await windowStillExists(session.windowId);
  const restored = shouldRestore ? await attemptRestore(cancelSession) : true;
  const cleared = await clearLiveCapture(session.id);
  if (!restored || !cleared) {
    await retainCancelFailure({ ...cancelSession, restorePending: !restored });
    throw new Error(!restored
      ? "対象ウィンドウを復元できないため、キャンセルを完了できませんでした。もう一度キャンセルしてください。"
      : "キャンセルした記録の一時画像を削除できませんでした。もう一度キャンセルしてください。");
  }
  if (!await finalizeCancelledSession({ ...cancelSession, restorePending: false })) throw new Error("キャンセルした記録の削除完了を確認できませんでした。もう一度キャンセルしてください。");
  return { cancelled: true, restorePending: false };
}

async function retryRestore() {
  const session = await getSession();
  if (!session?.restorePending && session?.phase !== "starting") return { restored: true };
  const retainAfterCancel = session.phase === "cancel_failed";
  const retainAfterRestore = !retainAfterCancel && Boolean(session.finishFailed);
  const restored = await attemptRestore(session);
  if (restored) {
    if (retainAfterRestore) await setSession({ ...session, phase: "finish_failed", restorePending: false });
    else if (retainAfterCancel) await setSession({ ...session, phase: "cancel_failed", restorePending: false });
    else {
      await setSession(null);
      await clearRecoveryJournal(session.id);
    }
  }
  return { restored };
}

async function pauseCapture() {
  const session = await getSession();
  if (!session || session.phase !== "recording") throw new Error("一時停止できる記録がありません");
  const readyImages = await readyImageCount(session);
  if (readyImages === null) throw new Error("CAPTURE_LIVE_READ_FAILED");
  const pausedIntent = {
    ...session,
    phase: "paused",
    paused: true,
    ...(readyImages >= CLOUD_CLAIM_MAX_ASSETS ? { captureLimitReached: "images" } : {})
  };
  const journalSaved = await persistRecoveryJournal(pausedIntent.id, pausedIntent.events, "paused", pausedIntent.captureLimitReached).then(() => true, () => false);
  const sessionSaved = await setSession(pausedIntent).then(() => true, () => false);
  if (!journalSaved && !sessionSaved) throw new Error("PAUSE_STATE_UNAVAILABLE");
  const pendingEvents = await stopRecorder(session.tabId, "retain");
  let pausedSession = pausedIntent;
  pausedSession = mergePendingEventsWithoutImages(pausedSession, pendingEvents);
  const finalJournalSaved = await persistRecoveryJournal(pausedSession.id, pausedSession.events, "paused", pausedSession.captureLimitReached).then(() => true, () => false);
  const finalSessionSaved = await setSession({ ...pausedSession, paused: true }).then(() => true, () => false);
  if (!finalJournalSaved && !finalSessionSaved) {
    navigationFallback = { sessionId: pausedSession.id, events: pausedSession.events };
    throw new Error("PAUSE_STATE_UNAVAILABLE");
  }
  await stopRecorder(session.tabId, "release");
  return { paused: true };
}

const IMAGE_STATES = new Set(["queued", "capturing", "ready", "unavailable", "failed", "protected", "none"]);
const IMAGE_REASONS = new Set([
  "screen_changed", "navigation_changed", "tab_not_visible", "tab_unavailable", "mask_failed", "mask_invalidated",
  "paint_timeout", "paint_unavailable", "capture_failed", "privacy_budget_exceeded", "storage_failed",
  "capture_interrupted", "capture_not_requested", "protected_region", "protection_too_broad",
  "unsupported_canvas", "unsupported_iframe", "unsupported_closed_shadow", "unsupported_editable", "unknown_field_semantics"
]);

function imageStateFor(value, fallbackStatus = "unavailable") {
  const status = IMAGE_STATES.has(value?.status) ? value.status : fallbackStatus;
  return {
    status,
    reason: IMAGE_REASONS.has(value?.reason) ? value.reason : ["ready", "protected", "none", "queued", "capturing"].includes(status) ? null : "capture_interrupted",
    attempts: Number.isSafeInteger(value?.attempts) && value.attempts >= 0 ? value.attempts : 0,
    version: Number.isSafeInteger(value?.version) && value.version > 0 ? value.version : 1
  };
}

function manualImageReview() {
  return { replacementCount: 0, protectedRegionCount: 0, reviewRequired: true, reasonCodes: ["manual_image_review"], replacements: [] };
}

function imageReviewState(image) {
  const privacyReview = image?.privacyReview && typeof image.privacyReview === "object" ? image.privacyReview : manualImageReview();
  return { privacyReview, status: privacyReview.reviewRequired === false ? "ready" : "protected" };
}

function finalStepImageState(stored, ref) {
  const source = ref && (ref.version || 1) > (stored?.version || 1) ? ref : stored || ref;
  const state = imageStateFor(source);
  if (["queued", "capturing"].includes(state.status)) return { ...state, status: "unavailable", reason: "capture_interrupted" };
  const sourceVersion = source?.version || 1;
  const storedBytesMatch = Boolean(stored?.dataUrl) && (stored?.version || 1) >= sourceVersion;
  if (["ready", "protected"].includes(state.status) && !storedBytesMatch) return { ...state, status: "failed", reason: "storage_failed" };
  return state;
}

function imageRefsWithStatus(session, eventId, status, details = {}) {
  const previous = (session.stepImageRefs || []).find((ref) => ref.eventId === eventId);
  const refs = (session.stepImageRefs || []).filter((ref) => ref.eventId !== eventId);
  refs.push({ eventId, ...imageStateFor({ ...previous, ...details, status }) });
  return { ...session, stepImageRefs: refs };
}

function nextCaptureEventGeneration(tabId, eventId, reason = "screen_changed") {
  const ids = captureEventIds.get(tabId) || new Set();
  if (eventId && ids.has(eventId)) return captureEventGenerations.get(tabId);
  if (eventId) {
    ids.add(eventId);
    if (ids.size > MAX_CAPTURE_STEPS) ids.delete(ids.values().next().value);
    captureEventIds.set(tabId, ids);
  }
  const previous = captureEventGenerations.get(tabId);
  const generation = (previous?.generation || 0) + 1;
  const next = { generation, reason, lastAction: reason === "navigation_changed" ? previous?.lastAction : generation };
  captureEventGenerations.set(tabId, next);
  return next;
}

function assertCaptureGeneration(tabId, generation) {
  if (captureEventGenerations.get(tabId) !== generation) {
    throw new Error(captureEventGenerations.get(tabId)?.reason === "navigation_changed" ? "CAPTURE_NAVIGATION_CHANGED" : "CAPTURE_SCREEN_CHANGED");
  }
}

function captureFailureState(error) {
  const reasons = {
    CAPTURE_SCREEN_CHANGED: ["unavailable", "screen_changed"],
    CAPTURE_NAVIGATION_CHANGED: ["unavailable", "navigation_changed"],
    TARGET_TAB_NOT_VISIBLE: ["unavailable", "tab_not_visible"],
    TARGET_TAB_UNAVAILABLE: ["unavailable", "tab_unavailable"],
    SCREENSHOT_MASK_FAILED: ["failed", "mask_failed"],
    SCREENSHOT_MASK_INVALIDATED: ["failed", "mask_invalidated"],
    SCREENSHOT_PAINT_TIMEOUT: ["failed", "paint_timeout"],
    SCREENSHOT_PAINT_UNAVAILABLE: ["failed", "paint_unavailable"],
    SCREENSHOT_BUDGET_EXCEEDED: ["protected", "privacy_budget_exceeded"],
    SCREENSHOT_STORAGE_FAILED: ["failed", "storage_failed"]
  };
  const [status, reason] = reasons[error?.code || error?.message] || ["failed", "capture_failed"];
  return { status, reason };
}

// A queued image is only taken while the original visible scene is still known.
// This short-lived lease stores no DOM text and never rewrites application data.
function screenshotSceneLease(command, token) {
  const key = "__mecchaManualScreenshotScene";
  if (command === "begin") {
    globalThis[key]?.dispose();
    let changed = false;
    const invalidate = () => { changed = true; };
    // Ignore content-only churn inside a subtree proved display:none at lease
    // creation and still hidden now. Attribute/stylesheet changes still break
    // the lease: they can reveal content or affect the visible layout.
    const hiddenRoots = [];
    if (typeof document.querySelectorAll === "function" && typeof getComputedStyle === "function") {
      let visited = 0;
      for (const element of document.querySelectorAll("*")) {
        if (++visited > 4096) break;
        if (["HTML", "HEAD", "STYLE", "LINK", "SCRIPT"].includes(element.tagName)) continue;
        if (hiddenRoots.some((root) => root.contains(element))) continue;
        if (getComputedStyle(element).display === "none") hiddenRoots.push(element);
      }
    }
    const stylingNode = (node) => {
      const element = node?.nodeType === 3 ? node.parentElement : node;
      return Boolean(element?.closest?.("style,link,head") || element?.matches?.("style,link") || element?.querySelector?.("style,link"));
    };
    const contentStayedHidden = (record) => record.type !== "attributes" && !stylingNode(record.target)
      && ![...record.addedNodes || [], ...record.removedNodes || []].some(stylingNode)
      && hiddenRoots.some((root) => root.isConnected && root.contains(record.target)
        && getComputedStyle(root).display === "none");
    const inspectMutations = (records) => { if (records.some((record) => !contentStayedHidden(record))) changed = true; };
    const observer = new MutationObserver(inspectMutations);
    observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    for (const name of ["scroll", "resize", "input", "click", "pagehide"]) globalThis.addEventListener(name, invalidate, true);
    const state = { token, document, width: innerWidth, height: innerHeight, dispose: () => {
      observer.disconnect();
      for (const name of ["scroll", "resize", "input", "click", "pagehide"]) globalThis.removeEventListener(name, invalidate, true);
      clearTimeout(state.timeout);
      if (globalThis[key] === state) delete globalThis[key];
    }, valid: () => { inspectMutations(observer.takeRecords()); return !changed && state.document === document && state.width === innerWidth && state.height === innerHeight; } };
    state.timeout = setTimeout(state.dispose, 1500);
    globalThis[key] = state;
    return true;
  }
  const state = globalThis[key];
  const valid = Boolean(state?.token === token && state.valid());
  state?.dispose();
  return valid;
}

async function waitForScreenshotSlot(session, assertCurrent = () => undefined) {
  assertCurrent();
  const remaining = await remainingScreenshotDelay();
  if (!remaining) return;
  const token = crypto.randomUUID();
  let leaseStarted = false;
  try {
    const [lease] = await chrome.scripting.executeScript({ target: { tabId: session.tabId }, func: screenshotSceneLease, args: ["begin", token] });
    leaseStarted = lease?.result === true;
    if (!leaseStarted) throw new Error("CAPTURE_SCREEN_CHANGED");
    await new Promise((resolve) => setTimeout(resolve, remaining));
    assertCurrent();
    const [verified] = await chrome.scripting.executeScript({ target: { tabId: session.tabId }, func: screenshotSceneLease, args: ["verify", token] });
    leaseStarted = false;
    if (verified?.result !== true) throw new Error("CAPTURE_SCREEN_CHANGED");
  } finally {
    if (leaseStarted) await chrome.scripting.executeScript({ target: { tabId: session.tabId }, func: screenshotSceneLease, args: ["dispose", token] }).catch(() => undefined);
  }
  assertCurrent();
}

async function persistStepImageState(session, eventId, state, image = {}) {
  let next = imageRefsWithStatus(session, eventId, state.status, state);
  const ref = next.stepImageRefs.find((entry) => entry.eventId === eventId);
  try {
    await captureLiveStore.put({ ...image, ...ref, sessionId: session.id });
  } catch {
    next = imageRefsWithStatus(next, eventId, "failed", { reason: "storage_failed" });
    const failure = next.stepImageRefs.find((entry) => entry.eventId === eventId);
    await captureLiveStore.put({ ...failure, sessionId: session.id }).catch(() => undefined);
  }
  await setSession(next);
  return next;
}

async function markCaptureLimit(session, limit) {
  const limited = { ...session, phase: "paused", paused: true, captureLimitReached: limit };
  const journalSaved = await persistRecoveryJournal(limited.id, limited.events || [], "paused", limit).then(() => true, () => false);
  const sessionSaved = await setSession(limited).then(() => true, () => false);
  if (!journalSaved && !sessionSaved) throw new Error("CAPTURE_LIMIT_STATE_UNAVAILABLE");
  if (Number.isInteger(session.tabId)) await stopRecorder(session.tabId);
  return limited;
}

async function readyImageCount(session) {
  try {
    return await captureLiveStore.count(session.id);
  } catch {
    return null;
  }
}

function pendingEventsForSession(session, events) {
  if (session.captureLimitReached === "images" || session.events.length >= MAX_CAPTURE_STEPS) return [];
  return events;
}

function mergePendingEventsWithoutImages(session, events) {
  const accepted = pendingEventsForSession(session, events);
  if (!accepted.length) return session;
  let next = session;
  let reachedStepLimit = false;
  for (const event of accepted) {
    const merged = mergeCaptureEvents(next, [event]);
    if (merged === next) continue;
    if (merged.events.length > MAX_CAPTURE_STEPS) {
      reachedStepLimit = true;
      continue;
    }
    const normalized = merged.events.find((candidate) => candidate.eventId === event.eventId)
      || merged.events.find((candidate) => candidate.at === event.at);
    next = normalized
      ? imageRefsWithStatus(merged, normalized.eventId || `event:${normalized.at}`, "unavailable", { reason: "capture_not_requested" })
      : merged;
  }
  if (reachedStepLimit) next = { ...next, phase: "paused", paused: true, captureLimitReached: "steps" };
  return next;
}

async function recordStepImage(session, eventId, eventGeneration = captureEventGenerations.get(session.tabId)) {
  const previous = session.stepImageRefs?.find((ref) => ref.eventId === eventId);
  const version = (previous?.version || 0) + 1;
  let attempts = previous?.attempts || 0;
  let pendingSession = imageRefsWithStatus(session, eventId, "queued", { reason: null, attempts, version });
  await setSession(pendingSession).catch(() => undefined);
  const assertCurrent = () => assertCaptureGeneration(session.tabId, eventGeneration);
  let state;
  let image = {};
  try {
    await waitForScreenshotSlot(session, assertCurrent);
    assertCurrent();
    attempts += 1;
    pendingSession = imageRefsWithStatus(pendingSession, eventId, "capturing", { attempts });
    await setSession(pendingSession).catch(() => undefined);
    const result = await takeScreenshot(session, assertCurrent, session.events.find((event) => event.eventId === eventId));
    assertCurrent();
    const dataUrl = typeof result === "string" ? result : result.dataUrl;
    state = { status: "protected", reason: null };
    image = { id: crypto.randomUUID(), dataUrl, ...(result.annotations ? { annotations: result.annotations } : {}), privacyReview: manualImageReview() };
  } catch (error) {
    // Some Chromium builds reject an in-flight script as the old frame
    // unloads, before the script can return its own reason. Prefer a known
    // screen change to an unclassified transport error. Never retry it.
    state = captureFailureState(error);
    if (state.reason === "capture_failed") {
      try { assertCurrent(); } catch (changed) { state = captureFailureState(changed); }
    }
  }
  return persistStepImageState(pendingSession, eventId, { ...state, attempts, version }, image);
}

async function recordEventWithImage(session, event, eventGeneration = captureEventGenerations.get(session.tabId), prepared = null) {
  const merged = mergeCaptureEvents(session, [event]);
  if (merged === session) return session;
  const readyImages = await readyImageCount(session);
  if (readyImages === null) throw new Error("CAPTURE_LIVE_READ_FAILED");
  if (readyImages >= CLOUD_CLAIM_MAX_ASSETS) {
    return markCaptureLimit(session, "images");
  }
  const next = await appendCaptureEvent(session, event);
  if (next.captureLimitReached) return next;
  if (next === session) return next;
  const normalized = next.events.find((candidate) => candidate.eventId === event.eventId)
    || next.events.find((candidate) => candidate.at === event.at);
  if (!normalized) return next;
  if (prepared?.sessionId === session.id && normalized.kind === "click" && normalized.eventId) {
    return persistStepImageState(next, normalized.eventId,
      { status: "protected", reason: null, attempts: 1, version: 1 },
      { id: crypto.randomUUID(), ...prepared.image, privacyReview: manualImageReview() });
  }
  return recordStepImage(next, normalized.eventId || `event:${normalized.at}`, eventGeneration);
}

async function recordEventWithoutImage(session, event) {
  const next = await appendCaptureEvent(session, event);
  if (next === session) return next;
  const normalized = next.events.find((candidate) => candidate.eventId === event.eventId)
    || next.events.find((candidate) => candidate.at === event.at);
  if (!normalized) return next;
  return persistStepImageState(next, normalized.eventId || `event:${normalized.at}`, { status: "unavailable", reason: "capture_not_requested", attempts: 0, version: 1 });
}

async function resumeCapture(tabId, expectedSessionId) {
  const session = await getSession();
  if (session?.captureLimitReached) throw new Error("CAPTURE_LIMIT_REACHED");
  if (!session || !["paused", "reinjection_failed"].includes(session.phase)) throw new Error("再開できる記録がありません");
  if (expectedSessionId !== undefined && expectedSessionId !== session.id) throw new Error("記録が切り替わりました。");
  if (tabId !== session.tabId) throw new Error("記録対象のタブを開いてから再開してください");
  await visibleCaptureTab(session);
  let retainedEvents;
  let resumeBase = session;
  try {
    retainedEvents = await stopRecorder(tabId, "retain");
    resumeBase = mergePendingEventsWithoutImages(session, retainedEvents);
    const resumedSession = { ...resumeBase, coverSessionId: crypto.randomUUID(), phase: "recording", paused: false, reinjectionFailed: false, failureCategory: undefined };
    await persistRecoveryJournal(session.id, resumedSession.events || [], "recording");
    await setSession(resumedSession);
    await stopRecorder(tabId, "release");
    await injectRecorder(tabId);
    if (recorderDocument) await setSession(resumedSession);
    await clearRecoveryJournal(session.id).catch(() => undefined);
    reinjectionFailureSessionId = null;
    return { resumed: true };
  } catch {
    const recoveredPending = retainedEvents === undefined
      ? undefined
      : await stopRecorder(tabId, "retain").catch(() => undefined);
    const recoveredSession = recoveredPending === undefined
      ? resumeBase
      : mergePendingEventsWithoutImages(resumeBase, recoveredPending);
    const failedSession = { ...recoveredSession, phase: "reinjection_failed", reinjectionFailed: true, failureCategory: "recorder_reinjection_failed" };
    reinjectionFailureSessionId = session.id;
    const journalSaved = await persistRecoveryJournal(session.id, failedSession.events || [], "reinjection_failed").then(() => true, () => false);
    const sessionSaved = await setSession(failedSession).then(() => true, () => false);
    if ((journalSaved || sessionSaved) && recoveredPending !== undefined) await stopRecorder(tabId, "release");
    else if (!journalSaved && !sessionSaved) navigationFallback = { sessionId: session.id, events: failedSession.events || [] };
    throw new Error("このページでは記録を再開できません。対応ページへ戻るか、ここまでの操作で記録を終了して、手順書を編集してください。");
  }
}

// Return position flags only. The panel never needs a URL, tab title or tab id.
async function captureTargetLocation(session, windowId) {
  if (!Number.isInteger(windowId) || windowId < 0 || !session ||
      !["recording", "paused", "reinjection_failed"].includes(session.phase) ||
      session.restorePending || session.captureLimitReached) return {};
  const missing = { targetActive: false, targetUnavailable: true };
  if (!Number.isInteger(session.tabId) || !Number.isInteger(session.windowId)) return missing;
  let target;
  try { target = await chrome.tabs.get(session.tabId); } catch { return missing; }
  if (target?.id !== session.tabId || target.windowId !== session.windowId) return missing;
  return windowId === target.windowId
    ? { targetActive: target.active === true }
    : { targetActive: false, targetInOtherWindow: true };
}

async function returnToCaptureTab({ sessionId, windowId, allowWindowSwitch }) {
  const session = await getSession();
  if (!session || !sessionId || session.id !== sessionId) throw new Error("記録が切り替わりました。");
  const position = await captureTargetLocation(session, windowId);
  if (position.targetActive === undefined || position.targetUnavailable ||
      (position.targetInOtherWindow && allowWindowSwitch !== true)) {
    throw new Error("記録タブを確認できません。");
  }
  if (!position.targetActive) {
    const tab = await chrome.tabs.update(session.tabId, { active: true });
    if (!tab?.active || tab.windowId !== session.windowId) throw new Error("記録タブの移動を確認してください。");
    if (position.targetInOtherWindow) await chrome.windows.update(session.windowId, { focused: true });
  }
  return { returned: true };
}

async function captureStatus(windowId) {
  const session = await getSession();
  return {
    ...await captureTargetLocation(session, windowId),
    recording: session?.phase === "recording",
    phase: session?.phase ?? null,
    mode: session?.mode,
    startViewport: session?.startViewport,
    sessionId: session?.id,
    coverSessionId: session?.coverSessionId ?? session?.id,
    events: session?.events || [],
    stepImageRefs: session?.stepImageRefs || [],
    captureLimitReached: session?.captureLimitReached,
    restorePending: Boolean(session?.restorePending || session?.phase === "starting"),
    finishFailed: Boolean(session?.finishFailed),
    reinjectionFailed: Boolean(session?.reinjectionFailed)
  };
}

async function closeCaptureSidePanel(windowId) {
  if (!Number.isInteger(windowId) || !chrome.sidePanel?.close) return { closed: false };
  try {
    if (await getSession()) return { closed: false };
    await chrome.sidePanel.close({ windowId });
    return { closed: true };
  } catch {
    return { closed: false };
  }
}

if (chrome.action?.onClicked?.addListener && chrome.sidePanel?.open) {
  chrome.action.onClicked.addListener((tab) => {
    if (!tab?.windowId) return;
    chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => undefined);
  });
}

serializeSessionOperation(recoverInterruptedStartingSession).catch(() => undefined);

const HANDOFF_PAGE_READY_SCHEMA = "meccha-manual/cloud-claim-v2";
const HANDOFF_PAGE_READY_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const HANDOFF_PAGE_READY_FINGERPRINT = /^[a-f0-9]{64}$/;
const HANDOFF_EXTENSION_ID_PATTERN = /^[a-p]{32}$/;
const HANDOFF_OPERATION_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const HANDOFF_READY_KEY_PREFIX = "meccha-manual:handoff-ready:";
const OFFICE_RETURN_RECEIPT_TTL_MS = 30_000;
const handoffExternalOperations = new Map();

function samePdfIntent(metadata, ready) {
  if (ready?.resultOnly === true && (!metadata || ready.requestedAction !== metadata.outputAction ||
      ready.requestedOfficeFormat !== metadata.officeFormat || !(Date.parse(ready.checkUntil) > Date.now()) ||
      !["finalize-pending", "completion-pending"].includes(metadata.status) || !recoveryMetadataForHandoff(metadata))) return false;
  if (metadata?.outputAction !== "export_pdf" && ready?.requestedAction !== "export_pdf") return true;
  return metadata?.outputAction === "export_pdf" && ready?.requestedAction === "export_pdf" &&
    metadata.officeFormat === undefined && ready.requestedOfficeFormat === undefined;
}

function validHandoffIntent(action, officeFormat) {
  return validOutputAction(action) && (action === "office" ? validOfficeFormat(officeFormat) : officeFormat === undefined);
}

function sameHandoffIntent(left, right) {
  return left?.outputAction === right?.action && (right?.action === "office" ? left.officeFormat === right.officeFormat : left?.officeFormat === undefined && right?.officeFormat === undefined);
}

function validOfficeReturnReceipt(receipt, metadata, expectedLaunchId = null, now = Date.now()) {
  if (!receipt || typeof receipt !== "object" || receipt.handoffId !== metadata?.handoffId ||
    (!expectedLaunchId ? !HANDOFF_PAGE_READY_PATTERN.test(receipt.launchId || "") : receipt.launchId !== expectedLaunchId) ||
    receipt.officeFormat !== metadata?.officeFormat || receipt.draftFingerprint !== metadata?.draftFingerprint) return false;
  const issuedAt = Date.parse(receipt.issuedAt || "");
  const expiresAt = Date.parse(receipt.expiresAt || "");
  const metadataExpiresAt = Date.parse(metadata?.expiresAt || "");
  return Number.isFinite(issuedAt) && Number.isFinite(expiresAt) && Number.isFinite(metadataExpiresAt) &&
    issuedAt <= now && expiresAt > now && expiresAt <= metadataExpiresAt && expiresAt - issuedAt <= OFFICE_RETURN_RECEIPT_TTL_MS;
}

async function handleOfficeReturn(message, sender) {
  const validMessage = message?.schema === HANDOFF_PAGE_READY_SCHEMA && message.type === "handoff.office-return" &&
    HANDOFF_PAGE_READY_PATTERN.test(message.handoffId || "") && HANDOFF_PAGE_READY_PATTERN.test(message.launchId || "") && validOfficeFormat(message.officeFormat) &&
    Object.keys(message).every((key) => ["schema", "type", "handoffId", "launchId", "officeFormat"].includes(key));
  if (!validMessage || !validHandoffPageReadySender(sender)) return { ok: false, error: "OFFICE_RETURN_REJECTED" };
  const key = handoffReadyStorageKey(message.handoffId, message.launchId);
  const metadataKey = handoffStorageKey(message.handoffId);
  const initial = await chrome.storage.local.get([key, metadataKey]);
  const initialMetadata = initial?.[metadataKey];
  if (!initialMetadata?.draftId) return { ok: false, error: "OFFICE_RETURN_REJECTED" };
  let editorUrl = chrome.runtime.getURL(`editor/editor.html#${initialMetadata.draftId}`);
  const result = await withHandoffDraftLock(initialMetadata.draftId, async () => {
    const values = await chrome.storage.local.get([key, metadataKey]);
    const ready = values?.[key];
    const metadata = values?.[metadataKey];
    if (!ready || ready.resultOnly || !metadata || ready.handoffId !== message.handoffId || ready.launchId !== message.launchId || ready.tabId !== sender.tab.id || ready.activationPolicy === "cancelled" ||
      metadata.status !== "completed" || !validHandoffIntent(metadata.outputAction, metadata.officeFormat) || metadata.outputAction !== "office" || metadata.officeFormat !== message.officeFormat || metadata.expiresAt !== ready.expiresAt || !Number.isFinite(Date.parse(metadata.expiresAt || "")) || Date.parse(metadata.expiresAt) <= Date.now()) return { ok: false, error: "OFFICE_RETURN_REJECTED" };
    editorUrl = chrome.runtime.getURL(`editor/editor.html#${metadata.draftId}`);
    const intentKey = `meccha-manual:office-intent:${metadata.draftId}`;
    const intent = (await chrome.storage.local.get(intentKey))?.[intentKey];
    const pendingIntent = intent?.draftId === metadata.draftId && intent.handoffId === metadata.handoffId && intent.officeFormat === metadata.officeFormat && intent.draftFingerprint === metadata.draftFingerprint && intent.expiresAt === metadata.expiresAt;
    if (pendingIntent && intent.launchId !== undefined && intent.launchId !== message.launchId) {
      return { ok: false, error: "OFFICE_RETURN_REJECTED" };
    }
    if (pendingIntent && !validOfficeReturnReceipt(metadata.officeReturnReceipt, metadata, message.launchId)) {
      const now = Date.now();
      const expiresAt = new Date(Math.min(Date.parse(metadata.expiresAt), now + OFFICE_RETURN_RECEIPT_TTL_MS)).toISOString();
      await chrome.storage.local.set({ [metadataKey]: { ...metadata, officeReturnReceipt: { handoffId: metadata.handoffId, launchId: message.launchId, officeFormat: metadata.officeFormat, draftFingerprint: metadata.draftFingerprint, issuedAt: new Date(now).toISOString(), expiresAt } } });
    }
    return { ok: true, status: "editor-opened" };
  });
  if (!result.ok) return result;
  const tabs = typeof chrome.tabs?.query === "function" ? await chrome.tabs.query({}) : [];
  const existing = tabs.find((tab) => tab?.url === editorUrl);
  if (Number.isInteger(existing?.id)) await chrome.tabs.update(existing.id, { active: true });
  else await chrome.tabs.create({ url: editorUrl, active: true });
  return result;
}

async function handleOfficeReturnConsume(message, sender) {
  const validMessage = message?.schema === HANDOFF_PAGE_READY_SCHEMA && message.type === "handoff.office-return-consume" &&
    HANDOFF_PAGE_READY_PATTERN.test(message.handoffId || "") && HANDOFF_PAGE_READY_PATTERN.test(message.launchId || "") && validOfficeFormat(message.officeFormat) && HANDOFF_PAGE_READY_FINGERPRINT.test(message.draftFingerprint || "") &&
    Object.keys(message).every((key) => ["schema", "type", "handoffId", "launchId", "officeFormat", "draftFingerprint"].includes(key));
  if (!validMessage) return { ok: false, error: "OFFICE_RETURN_CONSUME_REJECTED" };
  const metadataKey = handoffStorageKey(message.handoffId);
  const first = (await chrome.storage.local.get(metadataKey))?.[metadataKey];
  const editorUrl = first?.draftId ? chrome.runtime.getURL(`editor/editor.html#${first.draftId}`) : "";
  if (!editorUrl || sender?.frameId !== 0 || !Number.isInteger(sender?.tab?.id) || (sender.url !== editorUrl && sender.tab?.url !== editorUrl)) return { ok: false, error: "OFFICE_RETURN_CONSUME_REJECTED" };
  return withHandoffDraftLock(first.draftId, async () => {
    const metadata = (await chrome.storage.local.get(metadataKey))?.[metadataKey];
    if (!metadata || metadata.status !== "completed" || metadata.outputAction !== "office" || metadata.officeFormat !== message.officeFormat || metadata.handoffId !== message.handoffId || metadata.draftFingerprint !== message.draftFingerprint || !validOfficeReturnReceipt(metadata.officeReturnReceipt, metadata, message.launchId)) return { ok: false, error: "OFFICE_RETURN_CONSUME_REJECTED" };
    const receipt = metadata.officeReturnReceipt;
    const next = { ...metadata };
    delete next.officeReturnReceipt;
    await chrome.storage.local.set({ [metadataKey]: next });
    return { ok: true, status: "receipt-consumed", handoffId: receipt.handoffId, launchId: receipt.launchId, officeFormat: receipt.officeFormat, draftFingerprint: receipt.draftFingerprint, expiresAt: receipt.expiresAt };
  });
}

function recoveryMetadataForHandoff(metadata) {
  if (!metadata || typeof metadata !== "object") return null;
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(metadata.operationId || "") ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(metadata.claimIntentId || "") ||
    !HANDOFF_PAGE_READY_FINGERPRINT.test(metadata.draftFingerprint || "")) return null;
  return metadata;
}

function validHandoffAccessReturnSender(sender) {
  try {
    const url = new URL(sender?.url || "");
    return url.origin === STAGING_ONBOARDING_ORIGIN && url.pathname === "/onboarding/continue" && !url.username && !url.password && sender?.frameId === 0 && Number.isInteger(sender?.tab?.id);
  } catch {
    return false;
  }
}

async function handleInitialHandoffAccessReturn(sender, locked = false) {
  if (!validHandoffAccessReturnSender(sender)) return { ok: false, error: "HANDOFF_ACCESS_RETURN_REJECTED" };
  const values = await chrome.storage.local.get(null);
  const candidates = Object.entries(values || {}).filter(([key, ready]) => {
    if (!key.startsWith(HANDOFF_READY_KEY_PREFIX) || !ready || typeof ready !== "object") return false;
    if (ready.tabId !== sender.tab.id || !["auto", "manual"].includes(ready.activationPolicy) || ready.pageReadyAt ||
      !HANDOFF_PAGE_READY_PATTERN.test(ready.handoffId || "") || !HANDOFF_PAGE_READY_PATTERN.test(ready.launchId || "")) return false;
    return Number(ready.restoreAttempts || 0) < 3;
  });
  if (candidates.length !== 1) return { ok: false, error: "HANDOFF_ACCESS_RETURN_REJECTED" };
  const [readyKey, ready] = candidates[0];
  if (!locked) return withHandoffReadyLock(ready.handoffId, () => handleInitialHandoffAccessReturn(sender, true));
  const metadataKey = handoffStorageKey(ready.handoffId);
  const metadata = values?.[metadataKey];
  const readyExpiresAt = Date.parse(ready.expiresAt || "");
  const metadataExpiresAt = Date.parse(metadata?.expiresAt || "");
  const pendingRecovery = metadata?.status === "finalize-pending" || metadata?.status === "completion-pending";
  const validIdentity = !metadata?.operationId || /^[A-Za-z0-9_-]{16,128}$/.test(metadata.operationId);
  const validMetadata = metadata?.handoffId === ready.handoffId && HANDOFF_EXTENSION_ID_PATTERN.test(metadata.extensionId || "") &&
    validHandoffIntent(metadata.outputAction, metadata.officeFormat) && HANDOFF_PAGE_READY_FINGERPRINT.test(metadata.draftFingerprint || "") &&
    Number.isFinite(readyExpiresAt) && Number.isFinite(metadataExpiresAt) && ready.expiresAt === metadata.expiresAt &&
    validIdentity && metadata.status !== "completed" &&
    (pendingRecovery ? recoveryMetadataForHandoff(metadata) !== null : metadataExpiresAt > Date.now());
  if (!validMetadata || !samePdfIntent(metadata, ready)) return { ok: false, error: "HANDOFF_ACCESS_RETURN_REJECTED" };
  if ((ready.requestedAction ?? metadata.outputAction) === "office" && (ready.requestedOfficeFormat ?? metadata.officeFormat) !== metadata.officeFormat) return { ok: false, error: "HANDOFF_ACCESS_RETURN_REJECTED" };
  let pendingUrl;
  try {
    pendingUrl = buildContinueUrl(STAGING_ONBOARDING_ORIGIN, ready.handoffId, metadata.extensionId, recoveryMetadataForHandoff(metadata), ready.requestedAction ?? metadata.outputAction, ready.launchId, ready.requestedOfficeFormat ?? metadata.officeFormat, ready.resultOnly === true);
  } catch {
    return { ok: false, error: "HANDOFF_ACCESS_RETURN_REJECTED" };
  }
  await chrome.storage.local.set({ [readyKey]: { ...ready, restoreAttempts: Number(ready.restoreAttempts || 0) + 1 } });
  try {
    await chrome.tabs.update(sender.tab.id, { url: pendingUrl });
  } catch {
    return { ok: false, error: "HANDOFF_ACCESS_RETURN_RETRYABLE" };
  }
  return { ok: true, status: pendingRecovery ? "recovery" : "restored" };
}

async function handleHandoffAccessReturn(message, sender) {
  const initialMessage = message && typeof message === "object" && !Array.isArray(message) &&
    message.schema === HANDOFF_PAGE_READY_SCHEMA && message.type === "handoff.access-return" &&
    Object.keys(message).length === 2;
  if (initialMessage) return handleInitialHandoffAccessReturn(sender);
  const validMessage = message && typeof message === "object" && !Array.isArray(message) &&
    message.schema === HANDOFF_PAGE_READY_SCHEMA && message.type === "handoff.access-return" &&
    HANDOFF_PAGE_READY_PATTERN.test(message.handoffId || "") && HANDOFF_PAGE_READY_PATTERN.test(message.launchId || "") &&
    HANDOFF_EXTENSION_ID_PATTERN.test(message.extensionId || "") && HANDOFF_OPERATION_ID_PATTERN.test(message.operationId || "") &&
    validHandoffIntent(message.action, message.officeFormat) && HANDOFF_PAGE_READY_FINGERPRINT.test(message.draftFingerprint || "") &&
    typeof message.expiresAt === "string" && Object.keys(message).every((key) => ["schema", "type", "handoffId", "launchId", "extensionId", "operationId", "action", "officeFormat", "draftFingerprint", "expiresAt"].includes(key));
  if (!validMessage || !validHandoffAccessReturnSender(sender)) return { ok: false, error: "HANDOFF_ACCESS_RETURN_REJECTED" };
  const handoffId = message.handoffId;
  const readyKey = handoffReadyStorageKey(handoffId, message.launchId);
  const metadataKey = handoffStorageKey(handoffId);
  return withHandoffReadyLock(handoffId, async () => {
    const values = await chrome.storage.local.get([readyKey, metadataKey]);
    const ready = values?.[readyKey];
    const metadata = values?.[metadataKey];
    const readyExpiresAt = Date.parse(ready?.expiresAt || "");
    const metadataExpiresAt = Date.parse(metadata?.expiresAt || "");
    const pendingRecovery = metadata?.status === "finalize-pending" || metadata?.status === "completion-pending";
    const validExpiry = Number.isFinite(readyExpiresAt) && Number.isFinite(metadataExpiresAt) && ready.expiresAt === metadata.expiresAt && metadata.expiresAt === message.expiresAt;
    const validIdentity = !metadata?.operationId || metadata.operationId === message.operationId;
    if (!ready || ready.tabId !== sender.tab.id || ready.handoffId !== handoffId || ready.launchId !== message.launchId || ready.activationPolicy === "cancelled" || Number(ready.restoreAttempts || 0) >= 3 ||
      !metadata || metadata.handoffId !== handoffId || metadata.extensionId !== message.extensionId || !sameHandoffIntent(metadata, message) || metadata.draftFingerprint !== message.draftFingerprint || !validExpiry || !validIdentity || !samePdfIntent(metadata, ready) || metadata.status === "completed" ||
      (!pendingRecovery && metadataExpiresAt <= Date.now())) return { ok: false, error: "HANDOFF_ACCESS_RETURN_REJECTED" };
    if ((ready.requestedAction ?? metadata.outputAction) === "office" && (ready.requestedOfficeFormat ?? metadata.officeFormat) !== metadata.officeFormat) return { ok: false, error: "HANDOFF_ACCESS_RETURN_REJECTED" };
    let pendingUrl;
    try {
      pendingUrl = buildContinueUrl(STAGING_ONBOARDING_ORIGIN, handoffId, metadata.extensionId, recoveryMetadataForHandoff(metadata), ready.requestedAction ?? metadata.outputAction, message.launchId, ready.requestedOfficeFormat ?? metadata.officeFormat, ready.resultOnly === true);
    } catch {
      return { ok: false, error: "HANDOFF_ACCESS_RETURN_REJECTED" };
    }
    await chrome.storage.local.set({ [readyKey]: { ...ready, restoreAttempts: Number(ready.restoreAttempts || 0) + 1 } });
    try {
      await chrome.tabs.update(sender.tab.id, { url: pendingUrl });
    } catch {
      return { ok: false, error: "HANDOFF_ACCESS_RETURN_RETRYABLE" };
    }
    return { ok: true, status: pendingRecovery ? "recovery" : "restored" };
  });
}

function queueHandoffExternalOperation(message, sender, callback) {
  const handoffId = message?.handoffId;
  if (!HANDOFF_PAGE_READY_PATTERN.test(handoffId || "")) return callback();
  const senderTabId = Number.isInteger(sender?.tab?.id) ? sender.tab.id : "";
  const operationKey = message?.type === "handoff.page-ready"
    ? `${handoffId}:${message.launchId || ""}:${senderTabId}:${message.action || ""}`
    : `${handoffId}:${message.action || ""}`;
  const previous = handoffExternalOperations.get(operationKey) || Promise.resolve();
  const operation = previous.catch(() => undefined).then(callback);
  handoffExternalOperations.set(operationKey, operation);
  return operation.finally(() => {
    if (handoffExternalOperations.get(operationKey) === operation) handoffExternalOperations.delete(operationKey);
  });
}

function validHandoffPageReadySender(sender) {
  try {
    const url = new URL(sender?.url || "");
    return url.origin === STAGING_ONBOARDING_ORIGIN && url.pathname === "/onboarding/continue" && !url.username && !url.password && sender?.frameId === 0 && Number.isInteger(sender?.tab?.id);
  } catch {
    return false;
  }
}

// A previous Web release can show a save button before it supports the
// workspace confirmation. The v2-only message boundary protects all data.
// This notification is just for the two user-facing screens.
async function reportIncompatibleHandoff(message, sender) {
  if (!validHandoffPageReadySender(sender) || message?.schema !== HANDOFF_PAGE_READY_SCHEMA ||
      !HANDOFF_PAGE_READY_PATTERN.test(message.handoffId || "") || !HANDOFF_PAGE_READY_PATTERN.test(message.launchId || "") ||
      !Object.keys(message).every((key) => ["schema", "type", "handoffId", "launchId"].includes(key))) return { blocked: false };
  const readyKey = handoffReadyStorageKey(message.handoffId, message.launchId);
  return withHandoffReadyLock(message.handoffId, async () => {
    const ready = (await chrome.storage.local.get(readyKey))?.[readyKey];
    if (!ready || ready.handoffId !== message.handoffId || ready.launchId !== message.launchId ||
        ready.tabId !== sender.tab.id || ready.activationPolicy === "cancelled" || ready.pageReadyAt) return { blocked: false };
    await chrome.storage.local.set({ [readyKey]: { ...ready, incompatiblePage: true, activationPolicy: "cancelled" } });
    return { blocked: true };
  });
}

async function handleHandoffPageReady(message, sender) {
  const validMessage = message && typeof message === "object" && !Array.isArray(message) &&
    message.schema === HANDOFF_PAGE_READY_SCHEMA && message.type === "handoff.page-ready" &&
    HANDOFF_PAGE_READY_PATTERN.test(message.handoffId || "") && HANDOFF_PAGE_READY_PATTERN.test(message.launchId || "") &&
    validHandoffIntent(message.action, message.officeFormat) && Object.keys(message).every((key) => ["schema", "type", "handoffId", "launchId", "action", "officeFormat"].includes(key));
  if (!validMessage || !validHandoffPageReadySender(sender)) return { ok: false, error: "HANDOFF_PAGE_READY_REJECTED" };
  const key = handoffStorageKey(message.handoffId);
  const readyKey = handoffReadyStorageKey(message.handoffId, message.launchId);
  return withHandoffReadyLock(message.handoffId, async () => {
    const stored = (await chrome.storage.local.get(key))?.[key];
    const ready = (await chrome.storage.local.get(readyKey))?.[readyKey];
    const expiresAt = Date.parse(stored?.expiresAt || "");
    if (!stored || stored.handoffId !== message.handoffId || !sameHandoffIntent(stored, message) || !HANDOFF_PAGE_READY_FINGERPRINT.test(stored.draftFingerprint || "") || !Number.isFinite(expiresAt) || (expiresAt < Date.now() && ready?.resultOnly !== true)) return { ok: false, error: "HANDOFF_PAGE_READY_REJECTED" };
    if (!ready || !samePdfIntent(stored, ready) || ready.handoffId !== message.handoffId || ready.launchId !== message.launchId || ready.tabId !== sender.tab.id) return { ok: false, error: "HANDOFF_PAGE_READY_REJECTED" };
    if (Number.isFinite(Date.parse(ready?.pageReadyAt || "")) && Number.isFinite(Date.parse(ready?.activatedAt || ""))) return { ok: true, status: "ready", extensionId: stored.extensionId, draftFingerprint: stored.draftFingerprint, expiresAt: stored.expiresAt, ...(stored.outputAction === "office" ? { officeFormat: stored.officeFormat } : {}) };
    if (ready?.activationPolicy === "cancelled") return { ok: false, error: "HANDOFF_PAGE_READY_REJECTED" };
    const activationDeadlineAt = Date.parse(ready?.activationDeadlineAt || "");
    if (ready?.activationPolicy === "manual" || (Number.isFinite(activationDeadlineAt) && activationDeadlineAt < Date.now())) return { ok: true, status: "manual", extensionId: stored.extensionId, draftFingerprint: stored.draftFingerprint, expiresAt: stored.expiresAt, ...(stored.outputAction === "office" ? { officeFormat: stored.officeFormat } : {}) };
    if (Number.isFinite(Date.parse(ready?.pageReadyAt || ""))) return { ok: true, status: "ready", extensionId: stored.extensionId, draftFingerprint: stored.draftFingerprint, expiresAt: stored.expiresAt, ...(stored.outputAction === "office" ? { officeFormat: stored.officeFormat } : {}) };
    const latest = (await chrome.storage.local.get(key))?.[key];
    const latestReady = (await chrome.storage.local.get(readyKey))?.[readyKey];
    if (!latest || latest.handoffId !== message.handoffId || !sameHandoffIntent(latest, message)) return { ok: false, error: "HANDOFF_PAGE_READY_REJECTED" };
    if (!latestReady || latestReady.handoffId !== message.handoffId || latestReady.launchId !== message.launchId || latestReady.tabId !== sender.tab.id) return { ok: false, error: "HANDOFF_PAGE_READY_REJECTED" };
    const readyAt = new Date().toISOString();
    await chrome.storage.local.set({ [readyKey]: { ...latestReady, pageReadyAt: readyAt, activatedAt: null } });
    return { ok: true, status: "ready", extensionId: latest.extensionId, draftFingerprint: latest.draftFingerprint, expiresAt: latest.expiresAt, ...(latest.outputAction === "office" ? { officeFormat: latest.officeFormat } : {}) };
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    const fromExtensionPage = !sender.tab || sender.url?.startsWith(`chrome-extension://${chrome.runtime.id}/`);
    if (message?.type === "handoff.incompatible") return reportIncompatibleHandoff(message, sender);
    if (message?.schema === HANDOFF_PAGE_READY_SCHEMA && message?.type === "handoff.access-return") return handleHandoffAccessReturn(message, sender);
    if (message?.type === "handoff.office-return-consume" && fromExtensionPage) return handleOfficeReturnConsume(message, sender);
    if (message?.type === "capture:start" && fromExtensionPage) return serializeSessionOperation(() => startCapture(message.tabId, message.mode));
    if (message?.type === "capture:finish" && fromExtensionPage) return serializeSessionOperation(() => finishCapture(message.coverSessionId, message.sessionId));
    if (message?.type === "capture:pause" && fromExtensionPage) return serializeSessionOperation(() => pauseCapture());
    if (message?.type === "capture:cancel" && fromExtensionPage) return serializeSessionOperation(() => cancelCapture(message.sessionId));
    if (message?.type === "capture:restore" && fromExtensionPage) return serializeSessionOperation(() => retryRestore());
    if (message?.type === "capture:resume" && fromExtensionPage) return serializeSessionOperation(() => resumeCapture(message.tabId, message.sessionId));
    if (message?.type === "capture:return-to-tab" && fromExtensionPage) return serializeSessionOperation(() => returnToCaptureTab(message));
    if (message?.type === "capture:close-panel" && fromExtensionPage) return serializeSessionOperation(() => closeCaptureSidePanel(message.windowId));
    if (message?.type === "editor:ready" && fromExtensionPage) return { ready: message.ready === true };
    if (message?.type === "capture:status") return captureStatus(fromExtensionPage ? message.windowId : undefined);
    if (message?.type === "capture:prepare-click") return serializeSessionOperation(() => prepareClick(message, sender));
    if (message?.type === "capture:event") {
      const prepared = consumePreparedClick(message, sender);
      const eventGeneration = Number.isInteger(sender.tab?.id) ? nextCaptureEventGeneration(sender.tab.id, message.event?.eventId) : undefined;
      return serializeSessionOperation(async () => {
        const session = await getSession();
        if (session?.phase !== "recording" || sender.tab?.id !== session.tabId) return { accepted: false };
        const recorded = await recordEventWithImage(session, message.event, eventGeneration, prepared);
        return recorded.captureLimitReached
          ? { accepted: false, error: "CAPTURE_LIMIT_REACHED" }
          : { accepted: true };
      });
    }
    throw new TypeError("不正なメッセージです");
  })().then((value) => sendResponse({ ok: true, value }), (error) => {
    if (message?.type === "capture:start" && error?.message === "CAPTURE_STORAGE_UNAVAILABLE") {
      return sendResponse({ ok: false, error: "CAPTURE_STORAGE_UNAVAILABLE" });
    }
    if (message?.type === "capture:start" && ["TARGET_TAB_NOT_VISIBLE", "TARGET_TAB_UNAVAILABLE"].includes(error?.message)) {
      return sendResponse({ ok: false, error: "CAPTURE_TARGET_CHANGED" });
    }
    if (message?.type === "capture:start" && error?.message === "RESPONSIVE_VIEWPORT_UNAVAILABLE") {
      return sendResponse({ ok: false, error: "RESPONSIVE_VIEWPORT_UNAVAILABLE" });
    }
    sendResponse({ ok: false, error: "操作を完了できませんでした。記録データはこの端末に残っています。もう一度お試しください。" });
  });
  return true;
});

chrome.runtime.onMessageExternal?.addListener((message, sender, sendResponse) => {
  const handler = message?.type === "handoff.page-ready" ? handleHandoffPageReady : message?.type === "handoff.access-return" ? handleHandoffAccessReturn : message?.type === "handoff.office-return" ? handleOfficeReturn : handleExternalCloudClaimMessage;
  queueHandoffExternalOperation(message, sender, () => handler(message, sender)).then(sendResponse, () => sendResponse({ ok: false, error: "HANDOFF_FAILED" }));
  return true;
});

chrome.tabs.onActivated?.addListener((activeInfo) => {
  if (pendingStartTarget && pendingStartTarget.windowId === activeInfo.windowId && pendingStartTarget.tabId !== activeInfo.tabId) {
    pendingStartTarget.changed = true;
  }
  if (preparedClick?.windowId === activeInfo.windowId && preparedClick.tabId !== activeInfo.tabId) dropPreparedClick();
  // A same-window tab switch changes the scene. Activations in another window
  // do not affect captureVisibleTab for the persisted target window.
  const invalidateTarget = (tabId, windowId) => {
    if (activeInfo?.windowId === windowId && tabId !== activeInfo?.tabId && captureEventGenerations.has(tabId)) {
      nextCaptureEventGeneration(tabId, undefined, "screen_changed");
    }
  };
  if (captureTargetWindows.size) {
    for (const [tabId, windowId] of captureTargetWindows) invalidateTarget(tabId, windowId);
  } else if (captureEventGenerations.size) {
    void getSession().then((session) => {
      if (session) invalidateTarget(session.tabId, session.windowId);
    }).catch(() => undefined);
  }
});

chrome.tabs.onDetached?.addListener(tabId => {
  if (pendingStartTarget?.tabId === tabId) pendingStartTarget.changed = true;
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (pendingStartTarget?.tabId === tabId && (changeInfo.status === "loading" || changeInfo.url)) pendingStartTarget.changed = true;
  if (captureTargetWindows.size && !captureTargetWindows.has(tabId)) return;
  if (changeInfo.status !== "complete" && !captureTargetWindows.has(tabId) && !captureEventGenerations.has(tabId)) return;
  if (preparedClick?.tabId === tabId && (changeInfo.status === "loading" || changeInfo.url)) dropPreparedClick();
  if (changeInfo.status === "loading" || changeInfo.url ||
      (changeInfo.status === "complete" && recorderDocument?.tabId !== tabId)) {
    nextCaptureEventGeneration(tabId, undefined, "navigation_changed");
  }
  if (changeInfo.status !== "complete") return;
  const eventGeneration = captureEventGenerations.get(tabId);
  serializeSessionOperation(async () => {
    const session = await getSession();
    if (session?.phase !== "recording" || session.tabId !== tabId) {
      if (captureEventGenerations.get(tabId) === eventGeneration) captureEventGenerations.delete(tabId);
      return;
    }
    if (session.events.length >= MAX_CAPTURE_STEPS) {
      await markCaptureLimit(session, "steps");
      return;
    }
    const readyImages = await readyImageCount(session);
    if (readyImages === null) {
      reinjectionFailureSessionId = session.id;
      const failedSession = {
        ...session,
        phase: "reinjection_failed",
        reinjectionFailed: true,
        failureCategory: "capture_live_read_failed"
      };
      await persistRecoveryJournal(session.id, failedSession.events || [], "reinjection_failed").catch(() => undefined);
      await setSession(failedSession).catch(() => undefined);
      return;
    }
    if (readyImages >= CLOUD_CLAIM_MAX_ASSETS) {
      await markCaptureLimit(session, "images");
      return;
    }
    const { installed, documentId } = await inspectRecorderDocument(tabId);
    const navigationEvent = installed ? null : { kind: "navigation", at: Date.now(), eventId: `navigation:${crypto.randomUUID()}` };
    const withNavigation = installed ? session : mergeCaptureEvents(session, [navigationEvent]);
    if (!installed) {
      try {
        await setSession(withNavigation);
      } catch {
        const events = navigationFallbackEvents(session.id, navigationEvent);
        try {
          await persistRecoveryJournal(session.id, events);
          clearNavigationFallback(session.id);
        } catch {
          navigationFallback = { sessionId: session.id, events };
        }
      }
    }
    try {
      await injectRecorder(tabId);
    } catch {
      reinjectionFailureSessionId = session.id;
      const failedSession = {
        ...withNavigation,
        phase: "reinjection_failed",
        reinjectionFailed: true,
        failureCategory: "recorder_reinjection_failed"
      };
      try {
        await setSession(failedSession);
      } catch {
        await persistRecoveryJournal(session.id, [], "reinjection_failed").catch(() => undefined);
      }
      return;
    }
    try {
      if (!navigationEvent) return;
      // During initial hydration Chromium can report a second loading/complete
      // pair for the very same document. Only adopt that generation when both
      // probes agree and there was no intervening action or tab switch.
      const current = captureEventGenerations.get(tabId);
      const samePageLoad = documentId && recorderDocument?.documentId === documentId &&
        current?.reason === "navigation_changed" && current.lastAction === eventGeneration?.lastAction;
      await recordStepImage(withNavigation, navigationEvent.eventId, samePageLoad ? current : eventGeneration);
    } catch {
      await persistRecoveryJournal(session.id, navigationFallbackEvents(session.id, navigationEvent), "recording").catch(() => undefined);
    }
  }).catch(() => undefined);
});

chrome.tabs.onRemoved.addListener((tabId, removeInfo) => {
  if (preparedClick?.tabId === tabId) dropPreparedClick();
  captureEventGenerations.delete(tabId);
  captureEventIds.delete(tabId);
  if (captureTargetWindows.size && !captureTargetWindows.has(tabId)) return;
  captureTargetWindows.delete(tabId);
  serializeSessionOperation(async () => {
    const session = await getSession();
    if (session?.tabId !== tabId) return;
    if (removeInfo?.isWindowClosing) {
      clearNavigationFallback(session.id);
      const cancelSession = { ...session, finishFailed: false, failureCategory: "cancel" };
      await retainCancelFailure({ ...cancelSession, restorePending: false });
      if (!await clearLiveCapture(session.id)) {
        return;
      }
      await finalizeCancelledSession({ ...cancelSession, restorePending: false });
      return;
    }
    let windowExists = true;
    try {
      await chrome.windows.get(session.windowId);
      const remainingTabs = await chrome.tabs.query({ windowId: session.windowId });
      if (remainingTabs.length === 0) windowExists = false;
    } catch {
      windowExists = false;
    }
    if (!windowExists) {
      const cancelSession = { ...session, finishFailed: false, failureCategory: "cancel" };
      await retainCancelFailure({ ...cancelSession, restorePending: false });
      if (!await clearLiveCapture(session.id)) {
        return;
      }
      await finalizeCancelledSession({ ...cancelSession, restorePending: false });
      return;
    }
    const cancelSession = { ...session, finishFailed: false, failureCategory: "cancel" };
    await retainCancelFailure({ ...cancelSession, restorePending: session.mode !== "pc" || Boolean(session.restorePending) });
    if (!await clearLiveCapture(session.id)) {
      const restored = session.mode === "pc" ? true : await attemptRestore(cancelSession);
      await retainCancelFailure({ ...cancelSession, restorePending: !restored });
      return;
    }
    const restored = session.mode === "pc" ? true : await attemptRestore(cancelSession);
    if (restored) {
      await finalizeCancelledSession({ ...cancelSession, restorePending: false });
    } else {
      await retainCancelFailure({ ...cancelSession, restorePending: true });
    }
  }).catch(() => undefined);
});
