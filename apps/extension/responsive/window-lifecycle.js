import { targetOuterBounds, VIEWPORTS } from "./viewports.js";

export const MAX_RESIZE_ATTEMPTS = 3;
export const VIEWPORT_TOLERANCE_PX = 4;

export function originalWindowSnapshot(window) {
  return {
    id: window.id,
    left: window.left,
    top: window.top,
    width: window.width,
    height: window.height,
    state: window.state
  };
}

function withinTolerance(actual, target, tolerance) {
  return Math.abs(actual.innerWidth - target.width) <= tolerance && Math.abs(actual.innerHeight - target.height) <= tolerance;
}

export async function applyResponsiveViewport({ windowId, tabId, viewport, windowsApi, measure, maxAttempts = MAX_RESIZE_ATTEMPTS, tolerance = VIEWPORT_TOLERANCE_PX }) {
  let current = await windowsApi.get(windowId);
  if (current.state !== "normal") {
    await windowsApi.update(windowId, { state: "normal" });
    current = await windowsApi.get(windowId);
  }

  let actual = await measure(tabId);
  let bounds = targetOuterBounds(viewport, actual, current);
  let previousWidth;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    await windowsApi.update(windowId, bounds);
    actual = await measure(tabId);
    current = await windowsApi.get(windowId);
    if (withinTolerance(actual, viewport, tolerance)) return { actual, attempts: attempt + 1 };
    // A docked side panel imposes a minimum outer width in some browsers.
    // Accept only a stable browser-imposed phone width at the requested
    // portrait height. Never relax the limit for a bad measure or a resize
    // that was still settling. Report the measured size to the recorder.
    const clamped = viewport === VIEWPORTS.smartphonePortrait &&
      Number.isSafeInteger(actual.innerWidth) && Number.isSafeInteger(actual.innerHeight) &&
      actual.innerWidth > viewport.width && actual.innerWidth <= 480 &&
      Math.abs(actual.innerHeight - viewport.height) <= tolerance &&
      current.width > bounds.width + tolerance &&
      Math.abs(current.width - bounds.width - (actual.innerWidth - viewport.width)) <= tolerance;
    if (clamped && previousWidth === actual.innerWidth && attempt === maxAttempts - 1) {
      // The last correction may have just fixed the height as the panel
      // docked. Verify the settled page and outer bounds without resizing.
      const settled = await measure(tabId);
      const outer = await windowsApi.get(windowId);
      if (settled.innerWidth === actual.innerWidth && settled.innerHeight === actual.innerHeight &&
          outer.width === current.width && outer.height === current.height &&
          outer.state === "normal" && current.state === "normal") {
        return { actual, attempts: attempt + 1 };
      }
    }
    previousWidth = actual.innerWidth;
    bounds = {
      width: Math.max(320, current.width + viewport.width - actual.innerWidth),
      height: Math.max(320, current.height + viewport.height - actual.innerHeight)
    };
  }
  throw new Error("RESPONSIVE_VIEWPORT_UNAVAILABLE");
}

export async function restoreOriginalWindow(original, windowsApi) {
  const current = await windowsApi.get(original.id);
  if (current.state !== "normal") await windowsApi.update(original.id, { state: "normal" });
  await windowsApi.update(original.id, { left: original.left, top: original.top, width: original.width, height: original.height });
  if (original.state !== "normal") await windowsApi.update(original.id, { state: original.state });
}
