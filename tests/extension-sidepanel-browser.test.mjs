import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "./support/test-browser.mjs";

const extensionRoot = resolve(fileURLToPath(new URL("../apps/extension/", import.meta.url)));
const START_READY_EXPRESSION = "document.readyState === 'complete' && document.visibilityState === 'visible' && innerWidth > 0 && innerHeight > 0 && document.documentElement.clientWidth > 0 && document.documentElement.clientHeight > 0 && (!globalThis.visualViewport || (visualViewport.width > 0 && visualViewport.height > 0)) && (() => { const start = document.querySelector('#start'); const startSection = document.querySelector('#startSection'); const finish = document.querySelector('#finish'); const status = document.querySelector('#status'); return Boolean(start && startSection && finish && status && !start.hidden && !start.disabled && start.getClientRects().length > 0 && !startSection.hidden && finish.hidden); })()";

const waitForExtensionValue = async (read, predicate, message) => {
  const deadline = Date.now() + 15_000;
  let value;
  do {
    value = await read();
    if (predicate(value)) return value;
    await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  } while (Date.now() < deadline);
  throw new Error(`${message}: ${JSON.stringify(value)}`);
};

const waitForTabTarget = (browserCdp, url) => waitForExtensionValue(
  async () => (await browserCdp.send("Target.getTargets", { filter: [{ type: "tab", exclude: false }] })).targetInfos
    .find((info) => info.url === url),
  (value) => Boolean(value),
  "synthetic tab target was not discoverable"
);

const waitForActionListener = (worker) => waitForExtensionValue(
  () => worker.evaluate(() => chrome.action?.onClicked?.hasListeners?.() === true),
  (value) => value === true,
  "action listener was not registered"
);

const waitForSidePanelTarget = async (worker, browserCdp, extensionId) => {
  await waitForExtensionValue(
    () => worker.evaluate(async () => chrome.runtime.getContexts
      ? chrome.runtime.getContexts({ contextTypes: ["SIDE_PANEL"] })
      : []),
    (value) => Array.isArray(value) && value.length > 0,
    "action did not create a SIDE_PANEL extension context"
  );
  return waitForExtensionValue(
    async () => (await browserCdp.send("Target.getTargets", { filter: [{}] })).targetInfos
      .find((info) => info.type === "page" && info.url === `chrome-extension://${extensionId}/sidepanel/sidepanel.html`),
    (value) => Boolean(value),
    "native sidepanel page target was not discoverable"
  );
};

async function openNativePanel(worker, browserCdp, extensionId, targetId) {
  await browserCdp.send("Extensions.triggerAction", { id: extensionId, targetId });
  return connectNativePanel(worker, browserCdp, extensionId);
}

async function connectNativePanel(worker, browserCdp, extensionId) {
  const panelTarget = await waitForSidePanelTarget(worker, browserCdp, extensionId);
  const { sessionId } = await browserCdp.send("Target.attachToTarget", { targetId: panelTarget.targetId, flatten: false });
  let evaluationId = 0;
  const sendNativeCommand = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++evaluationId;
    const timer = setTimeout(() => { browserCdp.off("Target.receivedMessageFromTarget", receive); reject(new Error(`native sidepanel ${method} timed out`)); }, 5_000);
    const receive = (event) => {
      if (event.sessionId !== sessionId) return;
      const result = JSON.parse(event.message);
      if (result.id !== id) return;
      clearTimeout(timer);
      browserCdp.off("Target.receivedMessageFromTarget", receive);
      if (result.error) reject(new Error(result.error.message));
      else resolve(result.result);
    };
    browserCdp.on("Target.receivedMessageFromTarget", receive);
    browserCdp.send("Target.sendMessageToTarget", { sessionId, message: JSON.stringify({ id, method, params }) }).catch(reject);
  });
  const evaluateNative = async (expression, awaitPromise = false) => {
    const response = await sendNativeCommand("Runtime.evaluate", { expression, awaitPromise, returnByValue: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.text);
    return response.result?.value;
  };
  const waitForNativeValue = async (expression, predicate, awaitPromise = false) => {
    const deadline = Date.now() + 15_000;
    let value;
    do {
      value = await evaluateNative(expression, awaitPromise);
      if (predicate(value)) return value;
      await new Promise((resolve) => setTimeout(resolve, 100));
    } while (Date.now() < deadline);
    return value;
  };
  const clickNative = async (selector) => {
    const clicked = await evaluateNative(`(() => { const element = document.querySelector(${JSON.stringify(selector)}); if (!element || element.hidden || element.disabled) return false; element.click(); return true; })()`);
    assert.equal(clicked, true, `native sidepanel control ${selector} should be clickable`);
  };
  return { evaluateNative, waitForNativeValue, clickNative, sendNativeCommand };
}

test("a missing local draft can open this tab's draft list and recover an existing manuscript", { timeout: 50_000 }, async () => {
  let context;
  try {
    context = await chromium.launchPersistentContext("", {
      channel: "chromium", headless: true, viewport: null,
      args: ["--window-size=1280,850", `--disable-extensions-except=${extensionRoot}`, `--load-extension=${extensionRoot}`]
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker", { timeout: 15_000 });
    const extensionId = new URL(worker.url()).hostname;
    const url = `chrome-extension://${extensionId}/editor/editor.html#`;
    const page = await context.newPage();
    const browserCdp = await context.browser().newBrowserCDPSession();
    await page.goto(url + "no-such-draft");
    await page.locator("#openDrafts").waitFor({ timeout: 8000 });
    const before = await page.evaluate(async () => {
      const { draftStore } = await import("../storage/draft-store.js");
      const draft = {
        id: "recovered-draft", title: "受付の手順書", updatedAt: new Date().toISOString(), description: "",
        steps: [{ id: "one", order: 1, instruction: "予約を確認します" }], screenshots: []
      };
      await draftStore.put(draft);
      return draft;
    });
    assert.equal(await worker.evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ["SIDE_PANEL"] })).length), 0);
    await page.getByRole("button", { name: "この端末の下書きを開く" }).click();
    const panel = await connectNativePanel(worker, browserCdp, extensionId);
    const row = '#drafts button[data-draft-id="recovered-draft"]';
    assert.equal(await panel.waitForNativeValue(`!!document.querySelector('${row}')`, Boolean), true);
    const next = context.waitForEvent("page");
    await panel.clickNative(row);
    const editor = await next;
    await editor.locator("#title").waitFor();
    assert.equal(editor.url(), url + "recovered-draft");
    assert.equal(await editor.locator("#title").inputValue(), before.title);
    assert.equal(await page.locator("#save").count(), 0);
    assert.deepEqual(await editor.evaluate(async () => (await import("../storage/draft-store.js")).draftStore.list()), [before]);
  } finally {
    await context?.close();
  }
});

test("real MV3 action opens sidepanel and records separate step images", { timeout: 60_000 }, async () => {
  const server = createServer((_request, response) => {
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    const fixture = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>&#30003;&#35531;&#31649;&#29702;</title><style>:root{font-family:system-ui,sans-serif;color:#17324d;background:#eef4f7}body{margin:0;padding:32px}.app{max-width:920px;margin:auto;background:#fff;border-radius:18px;padding:28px;box-shadow:0 12px 36px #17324d22}.top{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #d9e5eb;padding-bottom:18px}.eyebrow{font-size:12px;color:#39758d;letter-spacing:.12em}.state{background:#e4f4ec;color:#21714d;border-radius:999px;padding:8px 14px;font-weight:700}.cards{display:grid;grid-template-columns:repeat(2,1fr);gap:16px;margin:22px 0}.card{border:1px solid #d9e5eb;border-radius:14px;padding:18px;background:#fbfdfe}.card h2{font-size:18px;margin:0 0 10px}.meta{color:#617685;font-size:13px}.action{background:#216b84;color:#fff;border:0;border-radius:10px;padding:12px 18px;font-size:16px;cursor:pointer}.notice{background:#fff4d6;border-left:4px solid #e3a62f;padding:12px 16px;margin-top:12px}</style></head><body><main class="app"><div class="top"><div><div class="eyebrow">&#26989;&#21209;&#12509;&#12540;&#12479;&#12523; / &#30003;&#35531;&#31649;&#29702;</div><h1>&#20170;&#36913;&#12398;&#30003;&#35531;&#19968;&#35239;</h1></div><span class="state" id="state">&#21463;&#20184;&#20013;</span></div><div class="cards"><article class="card"><h2>&#20132;&#36890;&#36027;&#31934;&#31639;</h2><p class="meta">&#21942;&#26997;&#37096; &#12539; &#23665;&#30000; &#22826;&#37070;　2026/09/26</p><p>&#26481;&#20140;&#39365;&#12363;&#12425;&#35386;&#21839;&#20808;&#12414;&#12391;&#12398;&#20132;&#36890;&#36027;&#12434;&#30003;&#35531;&#12375;&#12390;&#12356;&#12414;&#12377;&#12290;</p></article><article class="card"><h2>&#20633;&#21697;&#36092;&#20837;</h2><p class="meta">&#31649;&#29702;&#37096; &#12539; &#20304;&#34276; &#33457;&#23376;　2026/09/25</p><p>&#20250;&#35696;&#23460;&#29992;&#12514;&#12491;&#12479;&#12540;&#12398;&#36092;&#20837;&#30003;&#35531;&#12391;&#12377;&#12290;</p></article></div><div class="notice" id="notice">&#30906;&#35469;&#12364;&#24517;&#35201;&#12394;&#30003;&#35531;&#12364;&#12354;&#12426;&#12414;&#12377;&#12290;</div><button id="do" class="action">参照</button></main><script>const state=document.querySelector("#state");const notice=document.querySelector("#notice");const button=document.querySelector("#do");button.addEventListener("pointerdown",()=>{if(state.textContent==="\u53d7\u4ed8\u4e2d"){state.textContent="\u627f\u8a8d\u5f85\u3061";state.style.background="#e8eafd";state.style.color="#4250a0";notice.textContent="2\u4ef6\u306e\u7533\u8acb\u304c\u627f\u8a8d\u5f85\u3061\u3067\u3059\u3002\u5185\u5bb9\u3092\u78ba\u8a8d\u3057\u3066\u304f\u3060\u3055\u3044\u3002";}else{state.textContent="\u78ba\u8a8d\u6e08\u307f";state.style.background="#e4f4ec";state.style.color="#21714d";notice.textContent="\u627f\u8a8d\u5f85\u3061\u306e\u7533\u8acb\u3092\u8868\u793a\u3057\u3066\u3044\u307e\u3059\u3002";}});</script></body></html>`;

    response.end(fixture);
  });
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}/`;
  const userDataDir = await mkdtemp(join(tmpdir(), "meccha-manual-sidepanel-runtime-"));
  let context;
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      // captureVisibleTab returns the physical tab area *after* the side panel
      // opens. A Playwright-emulated viewport would clip and offset the target.
      viewport: null,
      args: ["--window-size=1480,960", "--enable-unsafe-extension-debugging", `--disable-extensions-except=${extensionRoot}`, `--load-extension=${extensionRoot}`]
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker", { timeout: 15_000 });
    const extensionId = new URL(worker.url()).hostname;
    const target = await context.newPage();
    await target.goto(baseUrl);
    await target.bringToFront();
    const browserCdp = await context.browser().newBrowserCDPSession();
    const targetInfo = await waitForTabTarget(browserCdp, baseUrl);
    await waitForActionListener(worker);
    const { evaluateNative, waitForNativeValue, clickNative, sendNativeCommand } =
      await openNativePanel(worker, browserCdp, extensionId, targetInfo.targetId);
    const expectNativeImages = async () => {
      const imageState = await waitForNativeValue(
        "[...document.querySelectorAll('.step-card img')].map((image) => ({ complete: image.complete, width: image.naturalWidth, src: image.src }))",
        (value) => Array.isArray(value) && value.length === 2 && value.every((image) => image.complete && image.width > 0)
      );
      assert.equal(imageState.length, 2, "two captured events should have two image cards");
      assert.notEqual(imageState[0].src, imageState[1].src, "each operation should retain its own screenshot");
    };
    await evaluateNative("document.readyState === 'complete'");
    const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id);
    assert.ok(tabId, "synthetic target tab should be discoverable");
    const activeTabProbe = await worker.evaluate(async (id) => {
      try {
        await chrome.scripting.executeScript({ target: { tabId: id }, func: () => document.title });
        return true;
      } catch {
        return false;
      }
    }, tabId);
    assert.equal(activeTabProbe, true, "action should grant activeTab scripting access to the synthetic tab");
    assert.equal(await waitForNativeValue(START_READY_EXPRESSION, (value) => value === true), true, "sidepanel start control should be ready before native click");
    const rubricDirectory = join(process.cwd(), ".artifacts", "uiux-20261001", "screens");
    await mkdir(rubricDirectory, { recursive: true });
    const guestScreenshot = await sendNativeCommand("Page.captureScreenshot", { format: "png" });
    const guestScreenshotData = guestScreenshot?.data?.value || guestScreenshot?.data || guestScreenshot?.result?.data || guestScreenshot?.result?.result?.data;
    assert.equal(typeof guestScreenshotData, "string", "native guest start screen should contain PNG data");
    await writeFile(join(rubricDirectory, "native-guest-start.png"), Buffer.from(guestScreenshotData, "base64"));
    const guestViewport = await evaluateNative("({ width: innerWidth, height: innerHeight })");
    await clickNative("#start");
    await waitForNativeValue("document.querySelector('#finish')?.hidden === false", (value) => value === true);
    assert.equal(await target.url(), baseUrl, "synthetic target should remain open while recording");
    assert.match(await target.content(), /id=["']do["']/, "synthetic target should retain its action button");
    assert.equal(await target.locator("#do").textContent(), "参照", "unmodified visible target label must match the recorded instruction");
    assert.equal(await target.locator("#do").getAttribute("aria-label"), null);
    await target.locator("#do").click();
    const stateAfterFirstClick = await target.locator("#state").textContent();
    await waitForNativeValue(
      "[...document.querySelectorAll('.step-card img')].map((image) => ({ complete: image.complete, width: image.naturalWidth }))",
      (value) => Array.isArray(value) && value.length === 1 && value[0].complete && value[0].width > 0
    );
    const captionProgress = await waitForNativeValue("document.querySelector('#liveCurrentStep')?.textContent", (value) => typeof value === "string" && value.includes("【参照】をクリック"));
    assert.equal(await evaluateNative("coverOption.hidden && !saveCover.checked && saveCover.disabled"), true);
    assert.match(captionProgress, /【参照】をクリック/);
    await new Promise((resolve) => setTimeout(resolve, 700));
    await target.locator("#do").click();
    const stateAfterSecondClick = await target.locator("#state").textContent();
    assert.equal(await target.locator("#do").textContent(), "参照", "the captured pixels retain the visible caption target");
    assert.notEqual(stateAfterFirstClick, stateAfterSecondClick, "synthetic workflow should visibly change between events");
    await expectNativeImages();
    const targetGeometry = await target.locator("#do").evaluate((button) => {
      const rect = button.getBoundingClientRect();
      return {
        x: (rect.left + rect.width / 2) / innerWidth, y: (rect.top + rect.height / 2) / innerHeight,
        width: innerWidth * devicePixelRatio, height: innerHeight * devicePixelRatio
      };
    });
    const previewGeometry = await evaluateNative(`(() => {
      const image = document.querySelector(".is-current .step-frame img");
      const marker = document.querySelector(".is-current .click-target")?.getBoundingClientRect();
      if (!image || !marker) return null;
      const rect = image.getBoundingClientRect();
      return {
        x: (marker.left + marker.width / 2 - rect.left) / rect.width,
        y: (marker.top + marker.height / 2 - rect.top) / rect.height,
        width: image.naturalWidth, height: image.naturalHeight
      };
    })()`);
    assert.ok(previewGeometry, "the verified click rectangle should appear on the native panel");
    for (const axis of ["width", "height"]) {
      assert.ok(Math.abs(previewGeometry[axis] - targetGeometry[axis]) <= 2, "native screenshot matches target " + axis);
    }
    for (const axis of ["x", "y"]) {
      assert.ok(Math.abs(previewGeometry[axis] - targetGeometry[axis]) < .005, "marker center matches target " + axis);
    }
    const progressState = await waitForNativeValue(
      "(() => { const progress = document.querySelector('#liveProgress'); const live = document.querySelector('#liveSection'); return { active: progress && !progress.hidden, progressBeforeLive: progress && live && progress.compareDocumentPosition(live) & Node.DOCUMENT_POSITION_FOLLOWING ? true : false, current: document.querySelector('#liveCurrentStep')?.textContent, status: document.querySelector('#liveCurrentStatus')?.textContent }; })()",
      (value) => value?.active === true && value.progressBeforeLive === true && value.current?.startsWith("手順 2") && value.status?.includes("保存済み")
    );
    assert.equal(progressState.active, true, "recording progress should be visible while recording");
    assert.equal(progressState.progressBeforeLive, true, "recording progress should remain before the scrollable step list");
    await evaluateNative("new Promise((resolve) => { document.querySelector('#liveSection').scrollTop = document.querySelector('#liveSection').scrollHeight; requestAnimationFrame(resolve); })", true);
    const stickyProgress = await waitForNativeValue(
      "(() => { const progress = document.querySelector('#liveProgress'); const rect = progress?.getBoundingClientRect(); return { top: rect?.top, bottom: rect?.bottom, listTop: document.querySelector('#liveSection')?.getBoundingClientRect().top, height: innerHeight, current: document.querySelector('#liveCurrentStep')?.textContent }; })()",
      (value) => Number.isFinite(value?.top) && value.top >= 0 && value.bottom <= value.listTop && value.bottom < value.height && value.current?.startsWith("手順 2")
    );
    assert.ok(stickyProgress.top >= 0 && stickyProgress.bottom <= stickyProgress.listTop, `current recording progress stays visible without covering the scrollable steps: ${JSON.stringify(stickyProgress)}`);
    const recordingScreenshotPath = process.env.MECCHA_SIDEPANEL_RECORDING_SCREENSHOT || join(process.cwd(), ".artifacts", "experience-repair", "sidepanel-recording.png");
    await mkdir(resolve(recordingScreenshotPath, ".."), { recursive: true });
    const recordingLayout = await sendNativeCommand("Page.getLayoutMetrics");
    const recordingContentSize = recordingLayout?.cssContentSize || recordingLayout?.contentSize;
    const recordingScreenshot = await sendNativeCommand("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      ...(recordingContentSize?.width && recordingContentSize?.height ? {
        clip: { x: 0, y: 0, width: recordingContentSize.width, height: recordingContentSize.height, scale: 1 }
      } : {})
    });
    assert.ok(recordingScreenshot, "native recording sidepanel screenshot should be captured");
    const recordingScreenshotData = recordingScreenshot?.data?.value || recordingScreenshot?.data || recordingScreenshot?.result?.data || recordingScreenshot?.result?.result?.data;
    assert.equal(typeof recordingScreenshotData, "string", "native recording screenshot should contain base64 data");
    await writeFile(recordingScreenshotPath, Buffer.from(recordingScreenshotData, "base64"));
    await writeFile(join(rubricDirectory, "native-recording-two-steps.png"), Buffer.from(recordingScreenshotData, "base64"));
    await target.bringToFront();
    await clickNative("#finish");
    const editorUrlPrefix = `chrome-extension://${extensionId}/editor/editor.html#`;
    let editorPage;
    const editorDeadline = Date.now() + 10_000;
    while (!editorPage && Date.now() < editorDeadline) {
      editorPage = context.pages().find((candidate) => candidate.url().startsWith(editorUrlPrefix));
      if (!editorPage) await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(editorPage, "successful finish should open the saved draft editor");
    const sidePanelTargetClosed = async () => {
      const deadline = Date.now() + 5_000;
      while (Date.now() < deadline) {
        const targetsAfterFinish = await browserCdp.send("Target.getTargets", { filter: [{}] });
        const targetStillOpen = targetsAfterFinish.targetInfos.some((info) => info.type === "page" && info.url === `chrome-extension://${extensionId}/sidepanel/sidepanel.html`);
        if (!targetStillOpen) return true;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return false;
    };
    assert.equal(await sidePanelTargetClosed(), true, "successful finish should close the native recording sidepanel after editor ready");
    await editorPage.waitForSelector("#title");
    await editorPage.waitForFunction(() => document.querySelector("#title")?.value === "新しい手順書");
    assert.equal(await editorPage.locator("#title").inputValue(), "新しい手順書");
    assert.equal(await editorPage.locator("#steps li").count(), 2, "editor should show both recorded steps");
    const stepButtons = editorPage.locator("#steps li button");
    const imageSources = [];
    const imagePixels = [];
    const readStoredDraft = () => editorPage.evaluate(async () => new Promise((resolve) => {
      const request = indexedDB.open("meccha-manual-guest", 1);
      request.onerror = () => resolve(null);
      request.onsuccess = () => {
        const transaction = request.result.transaction("drafts", "readonly");
        const getAll = transaction.objectStore("drafts").getAll();
        getAll.onsuccess = () => resolve(getAll.result.find((draft) => draft.steps?.length >= 2) || null);
        getAll.onerror = () => resolve(null);
      };
    }));
    for (const index of [0, 1]) {
      const stepButton = stepButtons.nth(index);
      const instruction = await stepButton.locator(".step-name").textContent();
      assert.equal(await stepButton.getAttribute("aria-controls"), "workSurface", "the TOC controls the single editor surface");
      const stepId = await stepButton.getAttribute("data-step-id");
      assert.ok(stepId, "each TOC entry must identify the stored step");
      const articleId = `step-${stepId}`;
      await stepButton.click();
      const article = editorPage.locator(`#workSurface [id="${articleId}"]`);
      await article.scrollIntoViewIfNeeded();
      assert.equal(await article.getAttribute("data-step-id"), stepId, "the article must correspond to the selected step");
      assert.equal(await stepButton.getAttribute("aria-current"), "step");
      const detailInstruction = article.locator("textarea");
      await detailInstruction.waitFor();
      assert.equal(await detailInstruction.inputValue(), instruction, "editor detail should match the selected step text");
      const image = article.locator('canvas[data-preview-rendered="true"]');
      await image.waitFor();
      const imageState = await image.evaluate((element) => ({
        width: element.width,
        height: element.height,
        dataUrl: element.toDataURL(),
        pixelHash: Array.from(element.getContext("2d").getImageData(0, 0, element.width, element.height).data)
          .reduce((hash, value) => (hash * 31 + value) >>> 0, 7)
      }));
      assert.ok(imageState.width > 0 && imageState.height > 0, "selected step canvas should have rendered dimensions");
      imageSources.push(imageState.dataUrl);
      imagePixels.push(imageState.pixelHash);
      const beforeDraft = await readStoredDraft();
      const beforeStep = beforeDraft?.steps?.find((step) => step.id === stepId);
      const beforeImage = beforeDraft?.screenshots?.find((screenshot) => screenshot.id === beforeStep?.screenshotId);
      assert.equal(beforeStep?.privacyReview?.reviewRequired, true, "raw screenshot must wait for explicit image confirmation");
      assert.ok(beforeImage?.dataUrl, "raw screenshot bytes must be stored before confirmation");
      const reviewButton = article.locator('[data-confirm-image]');
      assert.equal(await reviewButton.count(), 1, "each raw screenshot must expose an explicit confirmation action");
      assert.match(await reviewButton.innerText(), /^(確認のみ|確認済みにする)$/u);
      await reviewButton.click();
      await editorPage.waitForFunction(({ articleId }) => document.querySelector(`[id="${articleId}"] .image-status`)?.textContent === "画像の準備ができました", { articleId });
      await editorPage.waitForFunction(async (stepId) => new Promise((resolve) => {
        const request = indexedDB.open("meccha-manual-guest", 1);
        request.onerror = () => resolve(false);
        request.onsuccess = () => {
          const transaction = request.result.transaction("drafts", "readonly");
          const getAll = transaction.objectStore("drafts").getAll();
          getAll.onsuccess = () => resolve(Boolean(getAll.result.find((draft) => draft.steps?.some((step) => step.id === stepId && step.privacyReview?.reviewRequired === false))));
          getAll.onerror = () => resolve(false);
        };
      }), stepId);
      const afterDraft = await readStoredDraft();
      const afterStep = afterDraft?.steps?.find((step) => step.id === stepId);
      const afterImage = afterDraft?.screenshots?.find((screenshot) => screenshot.id === afterStep?.screenshotId);
      assert.equal(afterStep?.privacyReview?.reviewRequired, false, "only the explicit confirmation may clear image review");
      assert.equal(afterImage?.privacyReview?.reviewRequired, false, "screenshot review state must follow the confirmed step");
      assert.equal(afterImage?.dataUrl, beforeImage.dataUrl, "confirmation must retain the same screenshot bytes");
    }
    assert.notEqual(imageSources[0], imageSources[1], "each selected step should retain its own screenshot");
    assert.notEqual(imagePixels[0], imagePixels[1], "each selected step canvas should contain different pixels");
    if (process.env.MECCHA_SIDEPANEL_DRAFT) {
      const draftSnapshot = await editorPage.evaluate(async () => new Promise((resolve) => {
        const request = indexedDB.open("meccha-manual-guest", 1);
        request.onerror = () => resolve(null);
        request.onsuccess = () => {
          const transaction = request.result.transaction("drafts", "readonly");
          const getAll = transaction.objectStore("drafts").getAll();
          getAll.onsuccess = () => resolve(JSON.stringify(getAll.result.find((draft) => draft.steps?.length >= 2) || null));
          getAll.onerror = () => resolve(null);
        };
      }));
      assert.ok(draftSnapshot, "actual draftStore record should be exported");
      const draftPath = resolve(process.env.MECCHA_SIDEPANEL_DRAFT);
      await mkdir(resolve(draftPath, ".."), { recursive: true });
      await writeFile(draftPath, draftSnapshot, "utf8");
    }
    const screenshotPath = process.env.MECCHA_SIDEPANEL_SCREENSHOT || join(process.cwd(), "test-results", "issue260-sidepanel.png");
    await mkdir(resolve(screenshotPath, ".."), { recursive: true });
    await editorPage.screenshot({ path: screenshotPath });
    await editorPage.screenshot({ path: join(rubricDirectory, "native-recording-finished-editor.png") });
    await writeFile(join(rubricDirectory, "native-recording-operation.json"), JSON.stringify({
      candidateCommit: process.env.GITHUB_SHA || null,
      fixture: "synthetic-business-page-native-MV3",
      screenshots: ["native-guest-start.png", "native-recording-two-steps.png", "native-recording-finished-editor.png"],
      viewport: guestViewport,
      operations: ["extension-action-opens-guest-panel", "start", "click-first-state", "click-second-state", "finish-opens-editor"],
      recordedSteps: await editorPage.locator("#steps li").count(),
      distinctStoredImages: imageSources[0] !== imageSources[1],
      distinctRenderedPixels: imagePixels[0] !== imagePixels[1],
      progressVisible: progressState.active,
      progressAboveScrollableList: stickyProgress.bottom <= stickyProgress.listTop
    }, null, 2) + "\n");
  } finally {
    await context?.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => undefined);
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("zero-step capture needs explicit consent and excludes the paused screen when opening or reopening a draft", { timeout: 70_000 }, async () => {
  const server = createServer((_request, response) => {
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.end(`<!doctype html><html lang="ja"><title>予約一覧</title>
      <body><button onclick="document.body.style.background='#ffbf63';this.textContent='一時停止中の画面'">操作練習</button></body></html>`);
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  const url = `http://127.0.0.1:${server.address().port}/`;
  let context;
  try {
    context = await chromium.launchPersistentContext("", {
      channel: "chromium", headless: true, viewport: null,
      args: ["--window-size=1480,960", "--enable-unsafe-extension-debugging", `--disable-extensions-except=${extensionRoot}`, `--load-extension=${extensionRoot}`]
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker", { timeout: 15_000 });
    const extensionId = new URL(worker.url()).hostname;
    const target = await context.newPage();
    await target.goto(url);
    const fullWidth = await target.evaluate(() => innerWidth);
    const browserCdp = await context.browser().newBrowserCDPSession();
    const { targetId } = await waitForTabTarget(browserCdp, url);
    await waitForActionListener(worker);
    const open = async () => {
      await target.bringToFront();
      const panel = await openNativePanel(worker, browserCdp, extensionId, targetId);
      assert.equal(await panel.waitForNativeValue(START_READY_EXPRESSION, Boolean), true);
      return panel;
    };
    const waitEditor = async () => {
      const page = await waitForExtensionValue(
        () => context.pages().find((item) => item.url().startsWith(`chrome-extension://${extensionId}/editor/editor.html#`)),
        Boolean, "editor should open"
      );
      await page.waitForFunction(() => document.querySelector("#title")?.value === "新しい手順書");
      await waitForExtensionValue(
        () => worker.evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ["SIDE_PANEL"] })).length),
        (count) => count === 0, "the side panel should close only after the editor is ready"
      );
      await page.waitForFunction((width) => innerWidth >= width - 1, fullWidth, { timeout: 5_000 });
      return page;
    };
    for (const scenario of ["paused", "default", "explicit"]) {
      const { clickNative, evaluateNative, waitForNativeValue } = await open();
      await clickNative("#start");
      assert.equal(await waitForNativeValue("!saveCover.disabled && !coverOption.hidden", Boolean), true);
      assert.equal(await evaluateNative("saveCover.checked"), false);
      if (scenario !== "default") {
        await clickNative("#saveCover");
        assert.equal(await evaluateNative("saveCover.checked"), true);
      }
      if (scenario === "paused") {
        await clickNative("#pause");
        assert.equal(await waitForNativeValue("!resume.hidden && !resume.disabled", Boolean), true);
        assert.equal(await evaluateNative("coverOption.hidden && !saveCover.checked && saveCover.disabled"), true);
        assert.match(await evaluateNative("emptyDraftHint.innerText"), /手順は後から追加/);
        await target.locator("button").click();
        assert.equal(await target.locator("button").textContent(), "一時停止中の画面");
      }
      await clickNative("#finish");
      const editor = await waitEditor();
      const saved = await editor.evaluate(async () => {
        const { draftStore } = await import(chrome.runtime.getURL("storage/draft-store.js"));
        const draft = await draftStore.get(decodeURIComponent(location.hash.slice(1)));
        return { steps: draft.steps.length, images: draft.screenshots.map((image) => image.privacyReview?.reviewRequired) };
      });
      assert.deepEqual(saved, { steps: 0, images: scenario === "explicit" ? [true] : [] }, scenario);
      const editorUrl = editor.url();
      await editor.close();
      if (scenario === "paused") {
        const panel = await open();
        assert.equal(await panel.waitForNativeValue("!!document.querySelector('#drafts button')", Boolean), true);
        await panel.clickNative("#drafts button");
        const reopened = await waitEditor();
        assert.equal(reopened.url(), editorUrl);
        await reopened.getByRole("button", { name: "手順を追加", exact: true }).last().click();
        await reopened.waitForSelector("#steps li");
        assert.equal(await reopened.locator("#stepCount").textContent(), "1");
        await reopened.close();
        await target.reload();
      }
    }
  } finally {
    await context?.close();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("the sidepanel returns to the recorded tab without resuming, capturing another tab or switching windows implicitly", { timeout: 60_000 }, async () => {
  const server = createServer((_request, response) => {
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.end('<!doctype html><html lang="ja"><title>合成ページ識別子</title><button>予約一覧</button></html>');
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  const url = `http://127.0.0.1:${server.address().port}/`;
  let context;
  try {
    context = await chromium.launchPersistentContext("", {
      channel: "chromium", headless: true, viewport: null,
      args: ["--window-size=1366,860", "--enable-unsafe-extension-debugging", `--disable-extensions-except=${extensionRoot}`, `--load-extension=${extensionRoot}`]
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker", { timeout: 15_000 });
    const extensionId = new URL(worker.url()).hostname;
    const target = await context.newPage();
    await target.goto(url);
    await target.bringToFront();
    const browserCdp = await context.browser().newBrowserCDPSession();
    const { targetId } = await waitForTabTarget(browserCdp, url);
    await waitForActionListener(worker);
    const panel = await openNativePanel(worker, browserCdp, extensionId, targetId);
    const until = async (expression) => assert.equal(await panel.waitForNativeValue(expression, Boolean), true, expression);
    await until(START_READY_EXPRESSION);
    await panel.clickNative("#start");
    await until("!saveCover.disabled");
    await panel.clickNative("#saveCover");
    const original = await worker.evaluate(async () => {
      const { activeCaptureSession: session } = await chrome.storage.session.get("activeCaptureSession");
      return { windowId: session.windowId, tabId: session.tabId };
    });
    const isTargetSelected = () => worker.evaluate(async (id) => (await chrome.tabs.get(id)).active, original.tabId);
    const other = await context.newPage();
    await other.goto(url + "unrelated");
    await other.bringToFront();
    await until("!returnToTab.disabled && !targetNotice.hidden");
    assert.match(await panel.evaluateNative("targetMessage.innerText"), /記録されません/);
    assert.doesNotMatch(await panel.evaluateNative("document.body.innerText"), /合成ページ識別子|127\.0\.0\.1/);
    assert.equal(await panel.evaluateNative("coverOption.hidden && !saveCover.checked"), true);
    await other.locator("button").click();
    await panel.clickNative("#returnToTab");
    await until("targetNotice.hidden && !saveCover.disabled");
    assert.equal(await isTargetSelected(), true);
    assert.equal(await panel.evaluateNative("saveCover.checked"), false);
    await panel.clickNative("#pause");
    await until("!resume.hidden && !resume.disabled");
    await other.bringToFront();
    await until("resume.disabled && !returnToTab.disabled");
    await panel.clickNative("#returnToTab");
    await until("targetNotice.hidden && !resume.disabled && !resume.hidden");
    assert.equal(await isTargetSelected(), true);
    assert.equal(await panel.evaluateNative("introTitle.dataset.phase"), "paused");
    await target.locator("button").click();
    await panel.clickNative("#resume");
    await until("!pause.hidden && !pause.disabled && introTitle.dataset.phase === 'recording'");
    assert.equal(await panel.evaluateNative("liveCount.innerText"), "0");
    await target.locator("button").click();
    await until("liveCount.innerText === '1' && document.querySelectorAll('.step-card img').length === 1");
    await panel.clickNative("#pause");
    await until("!resume.hidden && !resume.disabled");

    // Open the panel in another synthetic window. Headless browsers may mark
    // both windows focused, so check the original tab selection directly.
    await other.bringToFront();
    await until("!returnToTab.disabled");
    await worker.evaluate((windowId) => chrome.sidePanel.close({ windowId }), original.windowId);
    await waitForExtensionValue(
      () => worker.evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ["SIDE_PANEL"] })).length),
      (value) => value === 0, "previous sidepanel should be closed"
    );
    const secondUrl = url + "other-window";
    await worker.evaluate(async (url) => { await chrome.windows.create({ url, focused: true }); }, secondUrl);
    const secondTarget = await waitForTabTarget(browserCdp, secondUrl);
    const otherPanel = await openNativePanel(worker, browserCdp, extensionId, secondTarget.targetId);
    assert.equal(await otherPanel.waitForNativeValue("!returnToTab.disabled && !targetNotice.hidden", Boolean), true);
    assert.match(await otherPanel.evaluateNative("returnToTab.innerText"), /別ウィンドウ/);
    assert.equal(await isTargetSelected(), false, "opening the panel must not change the other window");
    await otherPanel.clickNative("#returnToTab");
    await waitForExtensionValue(isTargetSelected, Boolean, "explicit switch should select the original tab");
    assert.equal(await otherPanel.evaluateNative("introTitle.dataset.phase"), "paused");
    assert.equal(await otherPanel.evaluateNative("resume.disabled"), true);
  } finally {
    await context?.close();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

async function withSyntheticPanel(run) {
  const browser = await chromium.launch({ headless: true, channel: "chromium" });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(5_000);
    // Exercise the real panel with a controllable local transport for lost
    // replies, concurrent sessions and a delayed editor-ready handshake.
    await page.route("**/*", (route) => {
      const { pathname } = new URL(route.request().url());
      if (!/^\/(sidepanel|popup|assets|capture|storage)\/[\w.-]+\.(js|html|css|png)$/.test(pathname)) return route.abort();
      return route.fulfill({ path: join(extensionRoot, pathname) });
    });
    await page.addInitScript(() => {
      const listeners = new Set();
      const fixture = window.panelFixture = {
        state: location.pathname.includes("/popup/") ? { phase: null } : { phase: "recording", events: [], sessionId: "one", coverSessionId: "first" },
        finishes: [], returns: [], closeCalls: 0, requests: 0, failOpen: true
      };
      window.chrome = {
        runtime: {
          getURL: (path) => location.origin + "/" + path,
          onMessage: { addListener: (fn) => listeners.add(fn), removeListener: (fn) => listeners.delete(fn) },
          sendMessage: async (message) => {
            if (message.type === "capture:status") {
              fixture.requests++;
              fixture.statusWindowId = message.windowId;
              if (fixture.offline) throw Error("OFFLINE");
              return { ok: true, value: structuredClone(fixture.state) };
            }
            if (message.type === "capture:return-to-tab") {
              fixture.returns.push(message);
              if (fixture.beforeReturn) Object.assign(fixture.state, fixture.beforeReturn);
              if (fixture.rejectReturn || message.sessionId !== fixture.state.sessionId || fixture.state.restorePending) return { ok: false };
              if (!fixture.state.targetInOtherWindow) fixture.state.targetActive = true;
              return { ok: true, value: { returned: true } };
            }
            if (message.type === "capture:finish") {
              fixture.finishes.push(message);
              if (fixture.saved) {
                fixture.state = { phase: null };
                return { ok: true, value: fixture.saved };
              }
              fixture.state.phase = "finish_failed";
              return { ok: false };
            }
            if (message.type === "capture:close-panel") fixture.closeCalls++;
            return { ok: true, value: { closed: false } };
          }
        },
        windows: { getCurrent: async () => ({ id: 1 }) },
        tabs: { create: async ({ url }) => {
          if (fixture.failOpen) throw Error("EDITOR_UNAVAILABLE");
          fixture.ready = () => listeners.forEach((fn) => fn({ type: "editor:ready", draftId: "draft", ready: true }, { url }));
          return { id: 2 };
        } }
      };
    });
    await page.goto("http://127.0.0.1/sidepanel/sidepanel.html");
    await page.waitForSelector("#introTitle[data-phase=recording]");
    await run(page);
  } finally {
    await browser.close();
  }
}

test("long local draft lists keep the committed Japanese search and the focused draft across updates", { timeout: 35_000 }, async () => {
  await withSyntheticPanel(async (page) => {
    await page.setViewportSize({ width: 280, height: 420 });
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      for (let i = 0; i < 28; i++) {
        await draftStore.put({
          id: "draft-" + i, title: i < 2 ? "TSM 予約を確定する" : "月次集計の確認 " + i,
          steps: Array(i ? 18 : 8).fill({}), updatedAt: new Date(Date.UTC(2026, 11, 27, 8, 30 - i)).toISOString(),
          screenshots: [{ id: "hidden", dataUrl: "data:image/png;base64,UNREVIEWED" }]
        });
      }
      panelFixture.state = { phase: null };
    });
    const search = page.locator("#draftSearch");
    assert.ok((await search.getAttribute("aria-label")).includes(await search.getAttribute("placeholder")));
    const shown = page.locator("#drafts article:not([hidden])");
    await page.locator("#jumpDrafts").click();
    assert.equal(await page.locator("#draftSearch:focus").count(), 1);
    assert.equal(await shown.count(), 28);
    assert.equal(await page.locator("#draftSection img").count(), 0);
    assert.doesNotMatch(await page.locator("#draftSection").innerHTML(), /UNREVIEWED/);
    await search.fill("ｔｓｍ　８手順");
    assert.equal(await shown.count(), 1, "8手順 must not match 18手順");
    assert.match(await shown.innerText(), /8手順/);
    await search.evaluate(node => {
      node.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
      node.value = "月次";
      node.dispatchEvent(new InputEvent("input", { bubbles: true, isComposing: true }));
      node.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, isComposing: true }));
    });
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get("draft-21");
      await draftStore.put({ ...draft, updatedAt: "2026-12-28T00:00:00.000Z" });
      panelFixture.state.phase = "idle";
    });
    await page.waitForFunction(() => document.querySelector("#drafts button")?.dataset.draftId === "draft-21");
    assert.equal(await page.locator("#draftSearch:focus").count(), 1);
    assert.equal(await shown.count(), 1, "polling keeps the committed query until composition ends");
    await search.evaluate(node => node.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true })));
    assert.equal(await shown.count(), 26);
    await search.press("ArrowDown");
    const focused = page.locator("#drafts button:focus");
    assert.equal(await focused.getAttribute("data-draft-id"), "draft-21");
    for (let i = 0; i < 8; i++) await page.keyboard.press("Tab");
    const before = await focused.evaluate(node => ({ id: node.dataset.draftId, y: node.getBoundingClientRect().top }));
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get("draft-27");
      await draftStore.put({ ...draft, updatedAt: "2026-12-29T00:00:00.000Z" });
      panelFixture.state.phase = null;
    });
    await page.waitForFunction(() => document.querySelector("#drafts button")?.dataset.draftId === "draft-27");
    assert.equal(await focused.getAttribute("data-draft-id"), before.id);
    assert.ok(Math.abs((await focused.boundingBox()).y - before.y) < 2);
    assert.ok(await focused.evaluate(node => {
      const rect = node.getBoundingClientRect();
      return [rect.top + 2, rect.bottom - 2].every(y => document.elementFromPoint(rect.left + 12, y) === node);
    }));
    await search.press("Escape");
    assert.equal(await shown.count(), 28);
    await search.fill("該当しないもの");
    assert.equal(await page.locator("#noDrafts").isVisible(), true);
    const hint = page.locator("#draftSearchExample");
    assert.equal(await search.getAttribute("aria-describedby"), "draftSearchExample");
    assert.match(await hint.innerText(), /スペース.*\n例\s+予約 8手順/u);
    assert.ok(await hint.evaluate(node => {
      const box = node.getBoundingClientRect();
      return box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight;
    }));
    await search.fill("予約 8手順");
    assert.equal(await shown.count(), 1);
    assert.equal(await shown.locator("h3").innerText(), "TSM 予約を確定する");
    assert.match(await shown.locator("p").innerText(), /^8手順/u);
    assert.ok(await page.locator("#noDrafts").isHidden());
    await search.fill("該当しないもの");
    await page.locator("#clearSearch").click();
    assert.equal(await shown.count(), 28);
    assert.equal(await page.locator("#draftSearch:focus").count(), 1);
    await page.locator("#backToRecord").click();
    assert.equal(await page.locator("#mode:focus").count(), 1);
    assert.equal(await page.evaluate(() => scrollY), 0);
    await page.setViewportSize({ width: 360, height: 600 });
    await page.goto("http://127.0.0.1/popup/popup.html");
    await page.waitForFunction(() => document.querySelector("#recentDraft").options.length === 28);
    assert.match(await page.locator('#recentDraft option[value="draft-0"]').textContent(), /^8手順/);
    assert.match(await page.locator('#recentDraft option[value="draft-1"]').textContent(), /^18手順/);
    assert.match(await page.locator("#recentDetails").textContent(), /更新/);
    assert.ok(await page.locator("#openDraft").evaluate(node => node.getBoundingClientRect().bottom <= innerHeight));
    await page.locator("#recentDraft").selectOption("draft-0");
    assert.match(await page.locator("#recentDetails").textContent(), /2026\/12\/27/);
  });
});

test("reading previous steps silences live announcements and keeps a compact, reachable jump to new steps", { timeout: 25_000 }, async () => {
  await withSyntheticPanel(async (page) => {
    await page.setViewportSize({ width: 320, height: 384 });
    await page.evaluate(() => {
      panelFixture.state.events = Array.from({ length: 22 }, (_, i) => ({ kind: "click", label: "一覧を確認", eventId: "e" + i, at: i }));
    });
    const list = page.locator("#liveSection");
    const latest = page.locator("#liveLatest");
    await page.waitForFunction(() => document.querySelector("#liveSection").scrollTop > 0);
    await list.focus();
    await list.evaluate(node => node.scrollTop = 250);
    await latest.waitFor();
    const anchor = page.locator('#liveSteps [data-event-id="e3"]');
    const y = (await anchor.boundingBox()).y;
    assert.equal(await page.locator("#liveProgress").getAttribute("aria-live"), "off");
    await page.evaluate(() => {
      panelFixture.state.events.push({ kind: "click", label: "最後に" + "長い操作の説明".repeat(5), eventId: "e22", at: 22 });
      panelFixture.state.stepImageRefs = [{ eventId: "e22", version: 1, status: "unavailable" }];
    });
    await page.waitForFunction(() => document.querySelector("#latestLabel").textContent === "新着 1件");
    assert.ok(Math.abs((await anchor.boundingBox()).y - y) < 2);
    assert.equal(await page.locator("#liveSection:focus").count(), 1);
    assert.equal(await page.locator(".is-arriving").count(), 0);
    assert.ok((await latest.boundingBox()).height >= 44);
    await page.emulateMedia({ reducedMotion: "reduce", forcedColors: "active" });
    await latest.press("Enter");
    await page.waitForFunction(() => document.querySelector("#liveLatest").hidden);
    assert.equal(await page.locator("#liveProgress").getAttribute("aria-live"), "polite");
    assert.equal(await page.locator("#liveSection:focus").count(), 1);
    await page.evaluate(() => panelFixture.state.phase = "paused");
    await page.locator("#resume").waitFor();
    assert.equal(await page.locator("#resume").evaluate(node => getComputedStyle(node).animationName), "none");
    assert.ok(await page.locator("#introTitle").evaluate(node => node.getBoundingClientRect().top >= 0));
    assert.ok(await page.locator("#finish").evaluate(node => node.getBoundingClientRect().bottom <= innerHeight));
  });
});

test("a saved recording with a missing image retains its warning across the next status poll", { timeout: 15_000 }, async () => {
  await withSyntheticPanel(async (page) => {
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({ id: "draft", title: "画像の確認", steps: [{}], screenshots: [] });
      panelFixture.saved = { draftId: "draft", imageCount: 0, missingImageCount: 1 };
      panelFixture.failOpen = false;
    });
    await page.locator("#finish").click();
    await page.waitForFunction(() => Boolean(panelFixture.ready));
    await page.evaluate(() => panelFixture.ready());
    await page.waitForSelector('#status[data-saved="true"]');
    const count = await page.evaluate(() => panelFixture.requests);
    await page.waitForFunction(before => panelFixture.requests > before, count);
    assert.match(await page.locator("#status").innerText(), /1件は画像を記録できませんでした/);
    assert.match(await page.locator("#introTitle").innerText(), /下書き保存済み/);
    assert.equal(await page.locator("#drafts button").count(), 1);
    assert.ok(await page.locator("#openRecording").isVisible());
    assert.equal(await page.evaluate(() => panelFixture.finishes.length), 1);
  });
});

test("another recording takes priority over a late finish receipt and its shortcut", { timeout: 20_000 }, async () => {
  await withSyntheticPanel(async (page) => {
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({ id: "draft", title: "完了した下書き", steps: [{}], screenshots: [] });
      panelFixture.saved = { draftId: "draft", imageCount: 1 };
      panelFixture.failOpen = false;
    });
    await page.locator("#finish").press("Enter");
    await page.waitForFunction(() => Boolean(panelFixture.ready));
    await page.evaluate(() => {
      panelFixture.state = { phase: "recording", sessionId: "two", events: [] };
      panelFixture.ready();
    });
    await page.waitForSelector("#finish:enabled:not([aria-busy])");
    assert.ok(await page.locator("#openRecording").isHidden());
    assert.ok(await page.locator("#liveSection:focus").count(), "Enter must not stop the newer session");
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => panelFixture.finishes.length), 1);
    await page.evaluate(() => { panelFixture.state = { phase: null }; });
    await page.waitForSelector("#start:enabled");
    assert.ok(await page.locator("#openRecording").isHidden());
    assert.ok(await page.locator("#jumpDrafts").isVisible());
  });
});

test("narrow sidepanel keeps cover consent scoped to a single recording and leaves recovery controls available", { timeout: 40_000 }, async () => {
  await withSyntheticPanel(async (page) => {
    const cover = page.getByRole("checkbox", { name: "操作がない場合、今の画面を1枚残す" });
    await cover.waitFor();
    for (const [width, height] of [[360, 816], [320, 480], [280, 360]]) {
      await page.setViewportSize({ width, height });
      await page.locator("#liveSection").focus();
      await page.keyboard.press("Tab");
      assert.ok(await cover.evaluate((input) => {
        const box = input.getBoundingClientRect();
        return document.activeElement === input && document.documentElement.scrollWidth <= innerWidth
          && input.closest("label").getBoundingClientRect().height >= 44
          && document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === input;
      }), `the focused choice should remain visible at ${width} × ${height}`);
      await page.keyboard.press("Space");
      assert.equal(await cover.isChecked(), true);
      assert.match(await page.locator("#emptyDraftHint").textContent(), /未加工/);
      await page.keyboard.press("Space");
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement.id), "pause");
    }
    const resetConsent = async (change) => {
      await cover.check();
      await page.evaluate((patch) => Object.assign(panelFixture.state, patch), change);
      await page.waitForFunction(() => !document.querySelector("#saveCover").checked);
    };
    await cover.check();
    const polls = await page.evaluate(() => panelFixture.requests);
    await page.waitForFunction((previous) => panelFixture.requests > previous, polls);
    assert.equal(await cover.isChecked(), true, "an unchanged poll should retain an explicit choice");
    await resetConsent({ coverSessionId: "after-remote-resume" });
    await resetConsent({ sessionId: "two" });
    await resetConsent({ restorePending: true });
    assert.equal(await cover.isVisible(), false);
    await page.evaluate(() => { panelFixture.state.restorePending = false; });
    await cover.check();
    await page.evaluate(() => { panelFixture.offline = true; });
    await page.waitForSelector("#introTitle[data-phase=unavailable]");
    assert.equal(await page.locator("#saveCover").isChecked(), false);
    assert.equal(await cover.isVisible(), false);
    await page.evaluate(() => { panelFixture.offline = false; });
    await cover.check();
    await page.locator("#finish").click();
    await page.waitForSelector("#introTitle[data-phase=finish_failed]");
    assert.equal(await cover.isVisible(), false);
    assert.match(await page.locator("#emptyDraftHint").textContent(), /画面を撮影しません/);
    assert.match(await page.locator("#emptyDraftHint").textContent(), /手順は後から追加/);
    await page.locator("#finish").click();
    await page.waitForFunction(() => panelFixture.finishes.length === 2);
    assert.deepEqual(await page.evaluate(() => panelFixture.finishes), [
      { type: "capture:finish", sessionId: "two", coverSessionId: "after-remote-resume" },
      { type: "capture:finish", sessionId: "two" }
    ]);
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({ id: "draft", title: "保存済み", steps: [], screenshots: [] });
      panelFixture.state = { phase: null };
    });
    const reopen = page.locator("#drafts button");
    await reopen.click();
    await page.waitForSelector('#drafts button[aria-describedby="draftOpenError"]:focus');
    assert.match(await page.locator("#drafts #draftOpenError").innerText(), /この端末に残って/);
    assert.doesNotMatch(await page.locator("#status").innerText(), /開けません/);
    assert.ok(await reopen.evaluate((button) => document.activeElement === button));
    await page.evaluate(() => { panelFixture.failOpen = false; });
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => Boolean(panelFixture.ready));
    assert.equal(await page.evaluate(() => panelFixture.closeCalls), 0);
    await page.evaluate(() => {
      panelFixture.state = { phase: "restore_pending", restorePending: true, sessionId: "recovery" };
      panelFixture.ready();
    });
    await page.waitForSelector("#restore:enabled");
    assert.equal(await page.evaluate(() => panelFixture.closeCalls), 0, "do not close a panel that now needs restoration");
  });
});

test("the return button is keyboard accessible and cannot outlive its recording or interfere with recovery", { timeout: 35_000 }, async () => {
  await withSyntheticPanel(async (page) => {
    const back = page.locator("#returnToTab");
    const update = (state) => page.evaluate((next) => Object.assign(panelFixture.state, next), state);
    const focused = (id) => page.waitForFunction((expected) => document.activeElement.id === expected, id);
    const checkTarget = async (width, height) => {
      await page.setViewportSize({ width, height });
      await back.focus();
      assert.ok(await back.evaluate((button) => {
        const rect = button.getBoundingClientRect();
        return button === document.activeElement && rect.height >= 44 && document.documentElement.scrollWidth <= innerWidth
          && document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === button;
      }), `return action remains focused and visible at ${width} × ${height}`);
    };
    assert.equal(await page.evaluate(() => panelFixture.statusWindowId), 1);
    await page.locator("#saveCover").check();
    await update({ targetActive: false });
    await back.waitFor();
    await focused("returnToTab");
    assert.equal(await page.locator("#saveCover").isChecked(), false);
    assert.equal(await page.locator("#saveCover").isVisible(), false);
    await update({ phase: "paused" });
    await page.waitForSelector("#introTitle[data-phase=paused]");
    assert.equal(await page.locator("#resume").isDisabled(), true);
    for (const [width, height] of [[360, 816], [320, 480], [280, 360]]) await checkTarget(width, height);
    await page.evaluate(() => { panelFixture.rejectReturn = true; });
    await page.keyboard.press("Enter");
    await page.waitForSelector("#status[data-tone=error]");
    await focused("returnToTab");
    await page.evaluate(() => { panelFixture.rejectReturn = false; });
    await page.keyboard.press("Space");
    await focused("resume");
    assert.equal(await page.locator("#introTitle").innerText(), "一時停止中");
    assert.equal(await back.isVisible(), false);
    const sameWindow = { type: "capture:return-to-tab", sessionId: "one", windowId: 1 };
    assert.deepEqual(await page.evaluate(() => panelFixture.returns), [sameWindow, sameWindow]);
    await update({ phase: "reinjection_failed", targetActive: false, targetInOtherWindow: true });
    await back.waitFor();
    await checkTarget(280, 360);
    assert.match(await back.innerText(), /別ウィンドウ/);
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => panelFixture.returns.length === 3 && !document.querySelector("#returnToTab").disabled);
    assert.deepEqual(await page.evaluate(() => panelFixture.returns.at(-1)), { ...sameWindow, allowWindowSwitch: true });
    assert.equal(await page.locator("#resume").isDisabled(), true);
    await update({ targetUnavailable: true, targetInOtherWindow: false });
    await back.waitFor({ state: "hidden" });
    assert.match(await page.locator("#targetMessage").innerText(), /見つかりません/);
    await update({ targetUnavailable: false, captureLimitReached: "steps" });
    await page.locator("#targetNotice").waitFor({ state: "hidden" });
    await update({ phase: "recording", captureLimitReached: null });
    await back.waitFor();
    await page.evaluate(() => { panelFixture.beforeReturn = { sessionId: "next", targetActive: true }; });
    await back.click();
    await back.waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => panelFixture.returns.length), 4);
    assert.equal(await page.evaluate(() => panelFixture.returns.at(-1).sessionId), "one");
    assert.doesNotMatch(await page.locator("#status").innerText(), /戻れません/);
    await update({ targetActive: false });
    await back.waitFor();
    await page.evaluate(() => { panelFixture.beforeReturn = { restorePending: true }; });
    await back.click();
    await page.waitForSelector("#restore:enabled");
    assert.equal(await back.isVisible(), false);
    assert.equal(await page.evaluate(() => panelFixture.returns.length), 5);
  });
});

test("real MV3 navigation does not warn while recording, preserves events, and keeps site warnings", { timeout: 60_000 }, async () => {
  const server = createServer((_request, response) => {
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.end(`<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>navigation fixture</title></head><body>
      <main><h1>申請一覧</h1><a id="normal-link" href="/next">次の一覧へ</a>
      <form id="request-form" action="/form-next" method="get"><label>申請番号<input id="request-id" name="requestId"></label><button id="submit-form" type="submit">申請を送信</button></form>
      <a id="site-warning" href="/site-warning">サイトの警告を確認</a></main>
      <script>
        let showSiteWarning = false;
        document.querySelector('#site-warning').addEventListener('click', () => { showSiteWarning = true; });
        addEventListener('beforeunload', (event) => {
          if (!showSiteWarning) return;
          event.preventDefault();
          event.returnValue = '';
        });
      </script>
    </body></html>`);
  });
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}/`;
  const userDataDir = await mkdtemp(join(tmpdir(), "meccha-manual-navigation-runtime-"));
  let context;
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      args: ["--enable-unsafe-extension-debugging", `--disable-extensions-except=${extensionRoot}`, `--load-extension=${extensionRoot}`]
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker", { timeout: 15_000 });
    const extensionId = new URL(worker.url()).hostname;
    const target = await context.newPage();
    await target.goto(baseUrl);
    const browserCdp = await context.browser().newBrowserCDPSession();
    const targetInfo = await waitForTabTarget(browserCdp, baseUrl);
    await waitForActionListener(worker);
    await browserCdp.send("Extensions.triggerAction", { id: extensionId, targetId: targetInfo.targetId });
    const panelTarget = await waitForSidePanelTarget(worker, browserCdp, extensionId);
    const { sessionId } = await browserCdp.send("Target.attachToTarget", { targetId: panelTarget.targetId, flatten: false });
    let evaluationId = 0;
    const evaluateNative = (expression) => new Promise((resolve, reject) => {
      const id = ++evaluationId;
      const timer = setTimeout(() => {
        browserCdp.off("Target.receivedMessageFromTarget", receive);
        reject(new Error("native navigation sidepanel evaluation timed out"));
      }, 5_000);
      const receive = (event) => {
        if (event.sessionId !== sessionId) return;
        const result = JSON.parse(event.message);
        if (result.id !== id) return;
        clearTimeout(timer);
        browserCdp.off("Target.receivedMessageFromTarget", receive);
        if (result.error) reject(new Error(`${result.error.message}: ${JSON.stringify(result.error.data || null)}`));
        else resolve(result.result?.result?.value);
      };
      browserCdp.on("Target.receivedMessageFromTarget", receive);
      browserCdp.send("Target.sendMessageToTarget", {
        sessionId,
        message: JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, returnByValue: true } })
      }).catch(reject);
    });
    const waitForNativeValue = async (expression, predicate) => {
      const deadline = Date.now() + 15_000;
      let value;
      do {
        value = await evaluateNative(expression);
        if (predicate(value)) return value;
        await new Promise((resolve) => setTimeout(resolve, 100));
      } while (Date.now() < deadline);
      throw new Error(`timed out waiting for native navigation sidepanel value: ${JSON.stringify(value)}`);
    };
    const clickNative = async (selector) => {
      const clicked = await evaluateNative(`(() => { const element = document.querySelector(${JSON.stringify(selector)}); if (!element || element.hidden || element.disabled) return false; element.click(); return true; })()`);
      assert.equal(clicked, true, `native sidepanel control ${selector} should be clickable`);
    };
    const waitForRecorder = async (label) => {
      const deadline = Date.now() + 15_000;
      let state;
      do {
        state = await worker.evaluate(async (id) => {
          const { activeCaptureSession: session } = await chrome.storage.session.get("activeCaptureSession");
          let recorder = false;
          try {
            const [result] = await chrome.scripting.executeScript({
              target: { tabId: id },
              func: () => typeof globalThis.__mecchaManualRecorder === "function"
            });
            recorder = result?.result === true;
          } catch {
            recorder = false;
          }
          return { session, recorder };
        }, tabId);
        if (state?.session?.phase === "recording" && state.session.tabId === tabId && state.recorder) return state;
        await new Promise((resolve) => setTimeout(resolve, 100));
      } while (Date.now() < deadline);
      assert.fail(`${label}: recording session and recorder injection were not both ready`);
    };
    await target.bringToFront();
    const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id);
    assert.ok(tabId, "navigation fixture tab should be active");
    await waitForNativeValue(START_READY_EXPRESSION, (value) => value === true);
    await clickNative("#start");
    await waitForRecorder("initial page");

    let unexpectedDialog;
    const unexpectedDialogHandler = async (dialog) => {
      unexpectedDialog = dialog.type();
      await dialog.dismiss();
    };
    target.on("dialog", unexpectedDialogHandler);
    await target.locator("#normal-link").click({ noWaitAfter: true });
    assert.equal(unexpectedDialog, undefined, "normal link navigation should not show an unload warning");
    await target.waitForURL(`${baseUrl}next`);
    await waitForRecorder("normal link destination");
    await target.locator("#request-id").fill("申請-001");
    await target.locator("#submit-form").click({ noWaitAfter: true });
    assert.equal(unexpectedDialog, undefined, "form navigation should not show an unload warning");
    await target.waitForURL((url) => url.pathname === "/form-next" && url.searchParams.get("requestId") === "申請-001");
    await waitForRecorder("form destination");
    target.off("dialog", unexpectedDialogHandler);

    let siteWarningType;
    const siteWarning = new Promise((resolve) => {
      target.once("dialog", async (dialog) => {
        siteWarningType = dialog.type();
        await dialog.dismiss();
        resolve();
      });
    });
    await target.locator("#site-warning").click();
    await siteWarning;
    assert.equal(siteWarningType, "beforeunload", "the site's own beforeunload warning should remain visible");
    assert.match(await target.url(), /\/form-next\?requestId=/, "dismissing the site's warning should keep the page open");

    await clickNative("#finish");
    const editorUrlPrefix = `chrome-extension://${extensionId}/editor/editor.html#`;
    let editorPage;
    const editorDeadline = Date.now() + 15_000;
    while (!editorPage && Date.now() < editorDeadline) {
      editorPage = context.pages().find((candidate) => candidate.url().startsWith(editorUrlPrefix));
      if (!editorPage) await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(editorPage, "successful finish should open the saved draft editor");
    await editorPage.waitForSelector("#steps li");
    const instructions = await editorPage.locator("#steps li button").allTextContents();
    assert.ok(instructions.some((instruction) => instruction.includes("【次の一覧へ】をクリック")), "click before normal navigation should be retained");
    assert.ok(instructions.some((instruction) => instruction.includes("次のページへ移動する")), "navigation event should be retained");
    assert.ok(instructions.some((instruction) => instruction.includes("入力欄に入力する")), "input event before form navigation should be retained");
    assert.ok(instructions.some((instruction) => instruction.includes("【申請を送信】をクリック")), "form submit click should be retained");
  } finally {
    await context?.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => undefined);
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("recording a focused input keeps typing available while its screenshot is captured", { timeout: 60_000 }, async () => {
  const server = createServer((_request, response) => {
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.end(`<!doctype html><html lang="ja"><body><main><form id="form"><label for="entry">入力</label><input id="entry" autocomplete="off"><button id="submit" type="submit">確定</button></form></main><script>
      window.entryTrace = [];
      for (const type of ["blur", "change", "submit", "keydown", "input"]) addEventListener(type, (event) => entryTrace.push({ type, key: event.key || "" }), true);
      document.querySelector("#form").addEventListener("submit", (event) => event.preventDefault());
    </script></body></html>`);
  });
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}/`;
  const userDataDir = await mkdtemp(join(tmpdir(), "meccha-manual-input-focus-runtime-"));
  let context;
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      args: ["--enable-unsafe-extension-debugging", `--disable-extensions-except=${extensionRoot}`, `--load-extension=${extensionRoot}`]
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker", { timeout: 15_000 });
    const extensionId = new URL(worker.url()).hostname;
    const target = await context.newPage();
    await target.goto(baseUrl);
    await target.bringToFront();
    const browserCdp = await context.browser().newBrowserCDPSession();
    const targetInfo = await waitForTabTarget(browserCdp, baseUrl);
    await waitForActionListener(worker);
    await browserCdp.send("Extensions.triggerAction", { id: extensionId, targetId: targetInfo.targetId });
    const panelTarget = await waitForSidePanelTarget(worker, browserCdp, extensionId);
    const { sessionId } = await browserCdp.send("Target.attachToTarget", { targetId: panelTarget.targetId, flatten: false });
    let evaluationId = 0;
    const evaluateNative = (expression) => new Promise((resolve, reject) => {
      const id = ++evaluationId;
      const timer = setTimeout(() => { browserCdp.off("Target.receivedMessageFromTarget", receive); reject(new Error("native input sidepanel evaluation timed out")); }, 5_000);
      const receive = (event) => {
        if (event.sessionId !== sessionId) return;
        const result = JSON.parse(event.message);
        if (result.id !== id) return;
        clearTimeout(timer);
        browserCdp.off("Target.receivedMessageFromTarget", receive);
        if (result.error) reject(new Error(`${result.error.message}: ${JSON.stringify(result.error.data || null)}`));
        else resolve(result.result?.result?.value);
      };
      browserCdp.on("Target.receivedMessageFromTarget", receive);
      browserCdp.send("Target.sendMessageToTarget", { sessionId, message: JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, returnByValue: true } }) }).catch(reject);
    });
    const waitForNativeValue = async (expression, predicate) => {
      const deadline = Date.now() + 15_000;
      let value;
      do {
        value = await evaluateNative(expression);
        if (predicate(value)) return value;
        await new Promise((resolve) => setTimeout(resolve, 100));
      } while (Date.now() < deadline);
      throw new Error(`timed out waiting for native input sidepanel value: ${JSON.stringify(value)}`);
    };
    const clickNative = async (selector) => {
      const clicked = await evaluateNative(`(() => { const element = document.querySelector(${JSON.stringify(selector)}); if (!element || element.hidden || element.disabled) return false; element.click(); return true; })()`);
      assert.equal(clicked, true, `native sidepanel control ${selector} should be clickable`);
    };
    const readInputCaptureDiagnostic = async () => {
      const storage = await worker.evaluate(async () => {
        const [{ activeCaptureSession: session }, { captureRecoveryJournal: recovery }] = await Promise.all([
          chrome.storage.session.get("activeCaptureSession"),
          chrome.storage.local.get("captureRecoveryJournal")
        ]);
        const summarize = (value) => value ? {
          phase: value.phase || null,
          failureCategory: value.failureCategory || null,
          eventCount: Array.isArray(value.events) ? value.events.length : null,
          eventKinds: Array.isArray(value.events) ? value.events.slice(-4).map((event) => event?.kind || null) : [],
          stepImageRefs: Array.isArray(value.stepImageRefs)
            ? value.stepImageRefs.slice(-4).map((ref) => ({ status: ref?.status || null, eventId: typeof ref?.eventId === "string" ? ref.eventId.slice(0, 80) : null }))
            : [],
          pendingImageCount: Array.isArray(value.stepImageRefs) ? value.stepImageRefs.filter((ref) => ref?.status === "capturing").length : null
        } : null;
        return { session: summarize(session), recovery: summarize(recovery) };
      });
      const panel = await evaluateNative(`(() => { const text = (selector) => { const value = document.querySelector(selector)?.textContent; return typeof value === "string" ? value.slice(0, 160) : null; }; const liveCountText = text("#liveCount"); return { readyState: document.readyState, status: text("#status"), liveCurrentStep: text("#liveCurrentStep"), liveCurrentStatus: text("#liveCurrentStatus"), liveCount: liveCountText === null ? null : Number.parseInt(liveCountText, 10), imageCardCount: document.querySelectorAll("#liveSteps .step-card").length, imageStatuses: [...document.querySelectorAll("#liveSteps [data-state]")].slice(0, 8).map((element) => element.getAttribute("data-state")) }; })()`);
      const input = await target.evaluate(() => {
        const element = document.querySelector("#entry");
        return {
          activeId: document.activeElement?.id || null,
          value: typeof element?.value === "string" ? element.value.slice(0, 2) : null,
          valueLength: typeof element?.value === "string" ? element.value.length : null
        };
      });
      return { storage, panel, input };
    };
    await target.bringToFront();
    const tabId = await worker.evaluate(async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id);
    assert.ok(tabId, "input fixture tab should be active");
    await waitForNativeValue(START_READY_EXPRESSION, (value) => value === true);
    await clickNative("#start");
    assert.equal(await waitForNativeValue("document.querySelector('#finish')?.hidden === false", (value) => value === true), true);
    await evaluateNative("document.querySelector('#saveCover').focus()");
    await clickNative("#saveCover");
    await target.locator("#entry").click();
    assert.equal(await waitForNativeValue("document.querySelectorAll('.step-card img').length", (value) => value === 1), 1);
    assert.equal(await evaluateNative("document.querySelector('#saveCover').checked"), false, "a recorded step clears the cover choice");
    await target.evaluate(() => { window.entryTrace = []; });
    await target.keyboard.type("a");
    try {
      assert.equal(await waitForNativeValue("document.querySelectorAll('.step-card img').length", (value) => value === 2), 2);
    } catch (error) {
      const diagnostic = await readInputCaptureDiagnostic();
      throw new Error(`${error.message}; focused input capture diagnostic: ${JSON.stringify(diagnostic)}`, { cause: error });
    }
    await target.keyboard.type("b");
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.equal(await target.locator("#entry").inputValue(), "ab");
    assert.deepEqual(await target.evaluate(() => ({ active: document.activeElement?.id, value: document.querySelector("#entry")?.value })), { active: "entry", value: "ab" });
    const trace = await target.evaluate(() => window.entryTrace);
    assert.equal(trace.some(({ type, key }) => type === "blur" || type === "change" || type === "submit" || key === "Enter"), false);
    await clickNative("#finish");
    const editorUrlPrefix = `chrome-extension://${extensionId}/editor/editor.html#`;
    let editorPage;
    const editorDeadline = Date.now() + 10_000;
    while (!editorPage && Date.now() < editorDeadline) {
      editorPage = context.pages().find((candidate) => candidate.url().startsWith(editorUrlPrefix));
      if (!editorPage) await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(editorPage, "successful finish should open the saved draft editor");
    await editorPage.waitForSelector("#steps li");
    assert.equal(await editorPage.locator("#steps li").count(), 2, "input click and typing should produce two steps");
  } finally {
    await context?.close();
    await rm(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => undefined);
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});
