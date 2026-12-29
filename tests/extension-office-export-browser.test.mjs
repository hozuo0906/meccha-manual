import assert from "node:assert/strict";
import { mkdir, stat, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { resolve, sep } from "node:path";
import test from "node:test";
import { assertExportedMask, chromium } from "./support/test-browser.mjs";

const extensionRoot = resolve(fileURLToPath(new URL("../apps/extension/", import.meta.url)));

function serveExtension() {
  const requests = [];
  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url || "/", "http://127.0.0.1").pathname;
    requests.push({ method: request.method, pathname });
    if (pathname === "/seed.html") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end("<!doctype html><meta charset='utf-8'><title>seed</title>");
      return;
    }
    const relativePath = decodeURIComponent(pathname.replace(/^\/+/, ""));
    const filePath = resolve(extensionRoot, relativePath);
    if (filePath !== extensionRoot && !filePath.startsWith(`${extensionRoot}${sep}`)) {
      response.writeHead(404).end();
      return;
    }
    try {
      const info = await stat(filePath);
      if (!info.isFile()) throw new Error("not a file");
      const body = await readFile(filePath);
      if (relativePath.replaceAll("\\", "/") === "export/office-export.js" && server.officeModuleDelayMs) {
        await new Promise((resolveDelay) => setTimeout(resolveDelay, server.officeModuleDelayMs));
      }
      const contentType = filePath.endsWith(".html")
        ? "text/html; charset=utf-8"
        : filePath.endsWith(".js")
          ? "text/javascript; charset=utf-8"
          : filePath.endsWith(".css")
            ? "text/css; charset=utf-8"
            : "application/octet-stream";
      response.writeHead(200, { "content-type": contentType });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  server.requests = requests;
  server.officeModuleDelayMs = 0;
  return server;
}

function zipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = new Map();
  let cursor = 0;
  while (cursor + 4 <= bytes.length) {
    const signature = view.getUint32(cursor, true);
    if (signature === 0x04034b50) {
      const compressedLength = view.getUint32(cursor + 18, true);
      const nameLength = view.getUint16(cursor + 26, true);
      const extraLength = view.getUint16(cursor + 28, true);
      const nameStart = cursor + 30;
      const name = new TextDecoder().decode(bytes.subarray(nameStart, nameStart + nameLength));
      const bodyStart = nameStart + nameLength + extraLength;
      entries.set(name, bytes.subarray(bodyStart, bodyStart + compressedLength));
      cursor = bodyStart + compressedLength;
      continue;
    }
    if (signature === 0x02014b50 || signature === 0x06054b50) break;
    throw new Error(`unexpected ZIP signature 0x${signature.toString(16)}`);
  }
  return entries;
}

function entryText(entries, name) {
  return new TextDecoder().decode(entries.get(name));
}

async function seedDraft(page, baseUrl, draftId) {
  await page.goto(`${baseUrl}/seed.html`);
  return page.evaluate(async (id) => {
    const screenshots = [];
    const steps = [];
    for (let index = 1; index <= 20; index += 1) {
      const canvas = document.createElement("canvas");
      canvas.width = index % 2 ? 1200 : 660;
      canvas.height = index % 2 ? 660 : 1200;
      const context = canvas.getContext("2d");
      context.fillStyle = index % 2 ? "#e9f6f7" : "#f4f0fa";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = "#173d46";
      context.font = "bold 32px sans-serif";
      context.fillText(`操作手順 ${index}（架空）`, 32, 56);
      context.font = "24px sans-serif";
      context.fillText("顧客名: 山田花子（架空）", 32, 102);
      context.fillText(`受付番号: DEMO-${String(index).padStart(3, "0")}`, 32, 140);
      context.fillStyle = "#087f7a";
      context.fillRect(canvas.width * 0.62, canvas.height * 0.18, canvas.width * 0.2, canvas.height * 0.12);
      context.fillStyle = "#e3007a";
      context.font = "bold 18px sans-serif";
      context.fillText("MASK-" + index, canvas.width * 0.64, canvas.height * 0.25);
      screenshots.push({
        id: `image-${index}`,
        dataUrl: canvas.toDataURL("image/png"),
        masks: [{ id: `mask-${index}`, x: 0.6, y: 0.16, width: 0.24, height: 0.16 }]
      });
      steps.push({ id: `step-${index}`, order: index, instruction: `手順 ${index} の操作を確認して保存します。`, screenshotId: `image-${index}` });
    }
    const { draftStore } = await import("/storage/draft-store.js");
    await draftStore.put({ id, title: "ローカルOffice出力の確認", description: "20手順の編集済み画像を端末へ保存します。", steps, screenshots });
    return { sourceDataUrl: screenshots[0].dataUrl };
  }, draftId);
}

async function captureEvidence(page, name) {
  const directory = ".artifacts/unified-editor";
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: `${directory}/${name}.png`, fullPage: true });
}

async function downloadBytes(page, button) {
  try {
    await button.click({ timeout: 30_000 });
    await page.locator("#outputGate").waitFor({ state: "visible", timeout: 30_000 });
    const action = page.locator("#startRegistration");
    assert.match(await action.textContent(), /ログインして(?:Word|PowerPoint)を書き出す/u);
    const [download] = await Promise.all([page.waitForEvent("download", { timeout: 30_000 }), action.click({ timeout: 30_000 })]);
    await page.locator("#officeExportStatus[data-state=success]").waitFor({ state: "attached" });
    assert.equal(await page.locator("#officeFilename").textContent(), download.suggestedFilename());
    assert.match(await page.locator("#officeExportStatus").textContent(), /ダウンロードを開始しました/u);
    assert.match(await page.locator("#officeResultNote").textContent(), /ダウンロード履歴/u);
    assert.equal(await page.locator("#officeMeter").isVisible(), false);
    assert.match(await page.locator("#status").textContent(), /ダウンロードを開始しました/u);
    return readFile(await download.path());
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({
      status: document.querySelector("#officeExportStatus")?.textContent || "",
      state: document.querySelector("#officeExportStatus")?.dataset.state || "",
      wordDisabled: Boolean(document.querySelector("#exportWord")?.disabled),
      powerpointDisabled: Boolean(document.querySelector("#exportPowerPoint")?.disabled)
    })).catch(() => ({}));
    throw new Error(`Office download failed: ${error.message}; diagnostic=${JSON.stringify(diagnostic)}`);
  }
}

async function startAuthenticatedExport(page, button) {
  await button.click({ timeout: 30_000 });
  await page.locator("#outputGate").waitFor({ state: "visible", timeout: 30_000 });
  await page.locator("#startRegistration").click({ timeout: 30_000 });
}

async function assertAllMasks(page, entries, folder, format) {
  // Interior of the 60–84% by 16–32% mask, away from rasterized edges.
  for (let index = 1; index <= 20; index++) {
    const landscape = index % 2 === 1;
    const size = landscape ? [1200, 660] : [660, 1200];
    const area = landscape ? { x: 732, y: 111, width: 264, height: 96 } : { x: 403, y: 204, width: 144, height: 168 };
    const bytes = entries.get(`${folder}/media/image${index}.png`);
    assert.ok(bytes?.length, `${format} image ${index} must be present`);
    await assertExportedMask(page, bytes, size, area, `${format} image ${index}`);
  }
}

test("local extension editor requires the auth gate before downloading 20 edited images", { timeout: 180_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const draftId = "extension-office-browser-fixture";
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1366, height: 900 }, locale: "ja-JP" });
    await context.addInitScript(() => {
      const values = new Map();
      const listeners = [];
      const readyPrefix = "meccha-manual:handoff-ready:";
      const handoffPrefix = "meccha-manual:handoff:";
      const emit = (changes) => listeners.forEach((listener) => { try { listener(changes, "local"); } catch {} });
      const local = {
        async get(key = null) {
          if (key === null) return Object.fromEntries(values.entries());
          if (Array.isArray(key)) return Object.fromEntries(key.filter((name) => values.has(name)).map((name) => [name, values.get(name)]));
          return values.has(key) ? { [key]: values.get(key) } : {};
        },
        async set(items) {
          const changes = {};
          for (const [key, value] of Object.entries(items || {})) {
            const next = key.startsWith(readyPrefix) && value && value.pageReadyAt === null
              ? { ...value, pageReadyAt: new Date().toISOString() }
              : value;
            changes[key] = { oldValue: values.get(key), newValue: next };
            values.set(key, next);
          }
          if (Object.keys(changes).length) emit(changes);
        },
        async remove(key) {
          const keys = Array.isArray(key) ? key : [key];
          const changes = {};
          for (const name of keys) if (values.has(name)) { changes[name] = { oldValue: values.get(name) }; values.delete(name); }
          if (Object.keys(changes).length) emit(changes);
        }
      };
      let nextTabId = 100;
      const tabs = new Map();
      const completeAuthClaim = async (url) => {
        try {
          const parsed = new URL(url);
          const params = new URLSearchParams(parsed.hash.slice(1));
          const handoffId = params.get("handoff");
          const metadataKey = handoffPrefix + handoffId;
          const metadata = (await local.get(metadataKey))[metadataKey];
          if (!metadata || params.get("action") !== "office" || params.get("officeFormat") !== metadata.officeFormat) return;
          const claim = {
            operationId: "OOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOO",
            claimIntentId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            draftFingerprint: metadata.draftFingerprint,
            completedManualId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
          };
          // Model the server coordinator's durable ordering: finalize-pending
          // is recorded before the completed receipt reaches the editor.
          await local.set({ [metadataKey]: { ...metadata, ...claim, status: "finalize-pending" } });
          await local.set({ [metadataKey]: { ...metadata, ...claim, status: "completed" } });
        } catch {}
      };
      const runtime = { id: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", async sendMessage() { return { ok: true }; } };
      const chromeApi = globalThis.chrome || {};
      chromeApi.runtime = runtime;
      chromeApi.storage = { local, onChanged: { addListener(listener) { listeners.push(listener); } } };
      chromeApi.tabs = {
        async create(details) { const id = nextTabId++; tabs.set(id, { id, url: details?.url || "about:blank" }); return { id, url: details?.url || "about:blank" }; },
        async get(id) { return tabs.get(id) || null; },
        async remove(id) { tabs.delete(id); },
        async update(id, details) { const tab = tabs.get(id) || { id }; Object.assign(tab, details || {}); tabs.set(id, tab); if (details?.url) await completeAuthClaim(details.url); return tab; }
      };
      globalThis.chrome = chromeApi;
    });
    const page = await context.newPage();
    page.setDefaultTimeout(8_000);
    const { sourceDataUrl } = await seedDraft(page, baseUrl, draftId);
    await page.goto(`${baseUrl}/editor/editor.html#${draftId}`);
    await page.waitForFunction(() => document.querySelectorAll('.step-image-status[data-state="ready"]').length === 20);
    await captureEvidence(page, "office-extension-editor-1366");
    await page.locator(".office-actions").evaluate((details) => { details.open = true; });
    await captureEvidence(page, "office-extension-header-menu-1366");
    await page.setViewportSize({ width: 390, height: 844 });
    const headerMenu = page.locator(".header-office-menu");
    const headerSummary = page.locator(".office-actions > summary");
    await page.locator(".office-actions").evaluate((details) => { details.open = true; });
    const headerMenuBox = await headerMenu.boundingBox();
    assert.ok(headerMenuBox && headerMenuBox.x >= 0 && headerMenuBox.y >= 0 && headerMenuBox.x + headerMenuBox.width <= 390 && headerMenuBox.y + headerMenuBox.height <= 844, "390pxの書き出しメニューが画面内に収まる");
    await captureEvidence(page, "office-extension-header-menu-390");
    await page.locator(".office-actions").evaluate((details) => { details.open = false; });
    await page.setViewportSize({ width: 1366, height: 900 });

    // Exercise the real image editor before export so at least one output pixel
    // is changed through the editor path, while all twenty references remain.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await page.locator("#step-step-1 .image-edit-button").click();
      await page.locator("#imageEditorDialog").waitFor({ state: "visible" });
      assert.equal(await page.locator('[data-replacement-action="add"]').count(), 1);
      assert.equal(await page.locator('[data-replacement-action="help"]').count(), 1);
      assert.equal(await page.locator('[data-replacement-action="add"]').getAttribute("aria-describedby"), await page.locator('[data-replacement-action="help"]').getAttribute("id"));
      await page.locator("[data-editor-cancel]").first().click();
      await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    }
    await page.locator("#step-step-1 .image-edit-button").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "visible" });
    await captureEvidence(page, "office-extension-image-editor-1366");
    await page.locator('[data-editor-tool="replacement"]').click();
    await page.keyboard.press("Enter");
    await page.locator('[data-editor-selection] button').first().waitFor({ state: "visible" });
    await captureEvidence(page, "office-extension-replacement-1366");
    await page.setViewportSize({ width: 390, height: 844 });
    await captureEvidence(page, "office-extension-replacement-390");
    await page.locator('[data-replacement-action="add"]').evaluate((element) => element.scrollIntoView({ block: "center", inline: "nearest" }));
    await page.locator('[data-replacement-action="add"]').focus();
    const replacementGeometry = await page.locator('[data-replacement-action="add"]').evaluate((element) => {
      const button = element.getBoundingClientRect();
      const footer = document.querySelector(".image-editor-actions").getBoundingClientRect();
      const probe = document.elementFromPoint(button.left + button.width / 2, button.top + button.height / 2);
      return { button, footer, probeIsButton: probe === element || element.contains(probe) };
    });
    assert.ok(replacementGeometry.button.bottom <= replacementGeometry.footer.top + 1 || replacementGeometry.button.top >= replacementGeometry.footer.bottom - 1, "390px replacement controls must not overlap the apply footer");
    assert.equal(replacementGeometry.probeIsButton, true, "keyboard-focused replacement control must remain hit-testable");
    await captureEvidence(page, "office-extension-replacement-390-controls");
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.locator("[data-editor-save]").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    // Image editing invalidates the prior review. Confirm the edited image
    // through the same user-facing action before the twenty-image export.
    const confirm = page.locator("#step-step-1 [data-confirm-image]");
    await page.locator('#step-step-1 canvas[data-preview-rendered="true"]').waitFor();
    // Long navigation rails must not enlarge the outer grid. Scrolling a
    // review control into view used to push all three columns under the header.
    const layout = await confirm.evaluate((element) => {
      element.scrollIntoView({ block: "start", behavior: "instant" });
      const outer = document.querySelector(".layout");
      return {
        extra: outer.scrollHeight - outer.clientHeight,
        top: outer.scrollTop,
        clipped: document.querySelector("#workSurface").getBoundingClientRect().top < outer.getBoundingClientRect().top - 1
      };
    });
    assert.ok(layout.extra <= 1 && layout.top === 0 && !layout.clipped, JSON.stringify(layout));
    await confirm.click();
    await page.waitForFunction(() => document.querySelectorAll('.step-image-status[data-state="ready"]').length === 20);
    const requiresReview = await page.evaluate(async (id) => {
      const { draftStore } = await import("/storage/draft-store.js");
      return (await draftStore.get(id))?.steps?.[0]?.privacyReview?.reviewRequired;
    }, draftId);
    assert.equal(requiresReview, false, "the edited image review must be persisted before export");

    const officeDetails = page.locator(".office-actions");
    await officeDetails.locator("summary").click();
    const word = page.locator("#exportWord");
    const powerpoint = page.locator("#exportPowerPoint");
    assert.equal(await word.isVisible(), true);
    assert.equal(await powerpoint.isVisible(), true);
    assert.equal(await page.locator("#outputGate").isVisible(), false, "Office actions start from the editor without an open gate");

    await page.evaluate(() => {
      const count = document.querySelector("#officeProgress");
      window.__stepCounts = [];
      new MutationObserver(() => { window.__stepCounts.push(count.value); }).observe(count, { attributes: true, attributeFilter: ["value"] });
    });
    const wordBytes = await downloadBytes(page, word);
    const completed = await page.evaluate(() => window.__stepCounts);
    assert.deepEqual([...new Set(completed)], Array.from({ length: 21 }, (_, i) => i));
    assert.equal(await page.locator("#officeProgress").getAttribute("max"), "20");
    const wordEntries = zipEntries(wordBytes);
    const wordImages = [...wordEntries.keys()].filter((name) => /^word\/media\/image\d+\.(png|jpeg)$/u.test(name));
    assert.equal(wordImages.length, 20, "Word keeps every referenced image");
    assert.match(entryText(wordEntries, "word/document.xml"), /20手順/u);
    assert.match(entryText(wordEntries, "word/document.xml"), /手順 20/u);
    assert.notDeepEqual([...wordEntries.get("word/media/image1.png")], [...Buffer.from(sourceDataUrl.split(",")[1], "base64")], "Word receives pixels different from the original capture");
    await assertAllMasks(page, wordEntries, "word", "Word");

    const powerpointBytes = await downloadBytes(page, powerpoint);
    assert.equal(await page.locator(".office-action-buttons > button").first().getAttribute("id"), "exportPowerPoint");
    const powerpointEntries = zipEntries(powerpointBytes);
    const powerpointImages = [...powerpointEntries.keys()].filter((name) => /^ppt\/media\/image\d+\.(png|jpeg)$/u.test(name));
    assert.equal(powerpointImages.length, 20, "PowerPoint keeps every referenced image");
    assert.match(entryText(powerpointEntries, "ppt/slides/slide20.xml"), /手順 20/u);
    await assertAllMasks(page, powerpointEntries, "ppt", "PowerPoint");
    assert.equal(server.requests.some(({ method }) => method !== "GET"), false, "local Office export does not issue writes");
    assert.equal(server.requests.some(({ pathname }) => pathname.startsWith("/api/")), false, "local Office export does not call cloud APIs");

    // An image that is still being prepared blocks output with a retryable message.
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get("extension-office-browser-fixture");
      draft.steps[19].imageState = { status: "queued", reason: null, attempts: 1, version: 1 };
      await draftStore.put(draft);
    });
    await page.reload();
    await page.waitForFunction(async () => (await (await import("/storage/draft-store.js")).draftStore.get("extension-office-browser-fixture"))?.steps?.[19]?.imageState?.status === "unavailable");
    await page.locator(".office-actions").evaluate((details) => { details.open = true; });
    let unreadyDownloads = 0;
    const countUnreadyDownload = () => { unreadyDownloads += 1; };
    page.on("download", countUnreadyDownload);
    await page.locator("#exportWord").click();
    await page.locator("#outputGate").waitFor({ state: "visible" });
    assert.equal(await page.locator("#startRegistration").isDisabled(), true, "unready images keep the authenticated Office gate disabled");
    assert.notEqual((await page.locator("#gateStatus").textContent()).trim(), "");
    page.off("download", countUnreadyDownload);
    await page.locator("#cancelOutput").click();
    await page.locator("#outputGate").waitFor({ state: "hidden" });
    await page.locator("#status").filter({ hasText: "準備を閉じました" }).waitFor();

    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get("extension-office-browser-fixture");
      delete draft.steps[19].imageState;
      await draftStore.put(draft);
    });
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll('.step-image-status[data-state="ready"]').length === 20);

    // Changing the title while the first dynamic Office module load is pending
    // must be rejected before any stale package is downloaded.
    await page.locator(".office-actions > summary").click();
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll('.step-image-status[data-state="ready"]').length === 20);
    await page.locator(".office-actions > summary").click();
    server.officeModuleDelayMs = 300;
    let delayedImportDownloads = 0;
    const countDelayedImportDownload = () => { delayedImportDownloads += 1; };
    page.on("download", countDelayedImportDownload);
    await startAuthenticatedExport(page, page.locator("#exportWord"));
    await page.waitForFunction(() => document.querySelector("#officeExportStatus")?.textContent?.includes("作成") === true);
    await page.locator("#title").fill("dynamic import待機中の変更");
    await page.locator("#officeExportStatus[data-state=warning]").waitFor();
    assert.equal(delayedImportDownloads, 0, "async import待機中の変更はダウンロードしない");
    page.off("download", countDelayedImportDownload);
    server.officeModuleDelayMs = 0;

    // A completed handoff authorizes only its own draft. Simulate editing
    // while the one-time Office intent is being removed from local storage.
    await page.evaluate(() => {
      const local = chrome.storage.local;
      const remove = local.remove;
      local.remove = async key => {
        if (typeof key === "string" && key.startsWith("meccha-manual:office-intent:")) {
          await new Promise(resolve => { window.__releaseOfficeIntent = resolve; });
          local.remove = remove;
        }
        return remove.call(local, key);
      };
    });
    let intentDownloads = 0;
    const countIntentDownload = () => { intentDownloads++; };
    page.on("download", countIntentDownload);
    await startAuthenticatedExport(page, page.locator("#exportPowerPoint"));
    await page.waitForFunction(() => typeof window.__releaseOfficeIntent === "function" && !document.querySelector("#outputGate").open);
    await page.locator("#title").fill("認証の直後に編集したタイトル");
    await page.waitForFunction(() => document.querySelector("#saveState").dataset.state === "saved");
    await page.evaluate(() => window.__releaseOfficeIntent());
    await page.locator("#officeExportStatus[data-state=warning]").filter({ hasText: "中止" }).waitFor();
    assert.equal(intentDownloads, 0, "a title change before snapshot capture invalidates the authenticated edition");
    page.off("download", countIntentDownload);

    // Mutating the title while the final fingerprint digest is pending must
    // still be rejected before the synchronous Office build/download.
    await page.locator(".office-actions").evaluate((details) => { details.open = true; });
    await page.evaluate(() => {
      const subtle = crypto.subtle;
      const original = subtle.digest.bind(subtle);
      const encode = HTMLCanvasElement.prototype.toBlob;
      let images = 0;
      HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
        return encode.call(this, value => { if (value) images++; callback(value); }, ...args);
      };
      let release;
      const gate = new Promise((resolve) => { release = resolve; });
      Object.defineProperty(subtle, "digest", { configurable: true, value: async (...args) => {
        if (images === 20) { window.__officeDigestReady = true; await gate; }
        return original(...args);
      } });
      window.__releaseOfficeDigest = release;
      window.__restoreOfficeDigest = () => {
        HTMLCanvasElement.prototype.toBlob = encode;
        Object.defineProperty(subtle, "digest", { configurable: true, value: original });
      };
    });
    let digestDownloads = 0;
    const countDigestDownload = () => { digestDownloads += 1; };
    page.on("download", countDigestDownload);
    await startAuthenticatedExport(page, page.locator("#exportWord"));
    await page.waitForFunction(() => window.__officeDigestReady === true);
    assert.equal(await page.locator("#officeCount").textContent(), "20 / 20");
    assert.match(await page.locator("#officeExportStatus").textContent(), /内容を確認/u);
    assert.equal(await page.locator("#officeFilename").textContent(), "");
    await page.locator("#title").fill("final digest待機中の変更");
    await page.evaluate(() => window.__releaseOfficeDigest?.());
    await page.locator("#officeExportStatus[data-state=warning]").waitFor();
    assert.equal(digestDownloads, 0, "final fingerprint changes do not trigger a download");
    page.off("download", countDigestDownload);
    await page.evaluate(() => window.__restoreOfficeDigest?.());

    // Hold the first real canvas encoding, mutate the title while export is
    // definitely in flight, then release the encoder. A wall-clock delay is
    // too weak here because the export may finish before the mutation.
    const holdEncoding = async () => {
      await page.locator(".office-actions").evaluate((details) => { details.open = true; });
      await page.evaluate(() => {
        const original = HTMLCanvasElement.prototype.toBlob;
        let held = null;
        window.__restoreOfficeToBlob = () => { HTMLCanvasElement.prototype.toBlob = original; held = null; };
        window.__releaseOfficeToBlob = () => { const pending = held; held = null; if (pending) original.apply(pending.canvas, pending.args); };
        window.__oversizeHeld = () => { const item = held; held = null; item.args[0]({ size: 64 * 1024 * 1024 + 1 }); };
        window.__officeToBlobStarted = false;
        HTMLCanvasElement.prototype.toBlob = function heldToBlob(...args) {
          if (!held) { held = { canvas: this, args }; window.__officeToBlobStarted = true; return; }
          return original.apply(this, args);
        };
      });
      await startAuthenticatedExport(page, page.locator("#exportWord"));
      await page.waitForFunction(() => window.__officeToBlobStarted === true);
    };
    let changedDownloads = 0;
    const countChangedDownload = () => { changedDownloads += 1; };
    page.on("download", countChangedDownload);
    await holdEncoding();
    assert.equal(await page.locator("#officeProgress").getAttribute("value"), "0");
    assert.equal(await page.locator("#officeMeter").isVisible(), true);
    assert.equal(await page.locator("#exportPowerPoint").isDisabled(), true);
    await page.setViewportSize({ width: 320, height: 320 });
    const largeText = await page.addStyleTag({ content: ".header-office-menu :is(p,h2) { font-size: 200% !important }" });
    await headerSummary.focus();
    await page.keyboard.press("Tab");
    assert.equal(await headerMenu.evaluate(el => document.activeElement === el), true, "Tab enters the progress region");
    assert.equal(await headerMenu.evaluate(el => el.scrollHeight > el.clientHeight), true, "large text overflows the short menu");
    await page.keyboard.press("End");
    await page.waitForFunction(() => document.querySelector(".header-office-menu").scrollTop > 0);
    await page.keyboard.press("Escape");
    assert.equal(await headerSummary.evaluate(el => document.activeElement === el), true);
    await largeText.evaluate(el => el.remove());
    await page.setViewportSize({ width: 1366, height: 900 });
    assert.match(await page.locator("#status").textContent(), /Wordファイルを作成/u);
    await page.locator("#title").fill("編集中に変更したタイトル");
    await page.evaluate(() => window.__releaseOfficeToBlob?.());
    await page.locator("#officeExportStatus[data-state=warning]").waitFor({ state: "attached" });
    assert.match(await page.locator("#status").textContent(), /中止/u);
    await page.locator(".office-actions > summary").click();
    assert.equal(await page.locator("#officeMeter").isVisible(), false);
    assert.equal(await page.locator("#officeResultNote").isVisible(), false);
    assert.match(await page.locator("#officeExportStatus").textContent(), /内容が変わった|中止/u);
    assert.equal(changedDownloads, 0, "changed snapshots do not trigger a download");
    await page.evaluate(() => window.__restoreOfficeToBlob());

    await holdEncoding();
    await headerSummary.click();
    await page.locator("#stepInstruction").evaluate(field => {
      field.focus();
      field.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
      field.value = "仮予約を確定";
      field.dispatchEvent(new InputEvent("input", { bubbles: true, isComposing: true }));
    });
    await page.evaluate(() => window.__releaseOfficeToBlob());
    const interrupted = page.locator("#officeExportStatus[data-state=warning]");
    await interrupted.waitFor({ state: "attached" });
    assert.equal(changedDownloads, 0, "uncommitted Japanese input stops the old download");
    await page.locator("#stepInstruction").evaluate(field => field.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true })));
    await page.evaluate(() => window.__restoreOfficeToBlob());

    await holdEncoding();
    await headerSummary.click();
    await page.locator("#step-step-1 .image-edit-button").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "visible" });
    await page.evaluate(() => window.__releaseOfficeToBlob());
    await interrupted.waitFor({ state: "attached" });
    for (const id of ["exportPdf", "exportWord", "exportPowerPoint"]) assert.equal(await page.locator("#" + id).isDisabled(), true);
    await page.locator("[data-editor-cancel]").first().click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    assert.equal(await word.isEnabled(), true);
    await page.evaluate(() => window.__restoreOfficeToBlob());

    await holdEncoding();
    await page.locator("#title").fill("編集中に容量超過が届いた原稿");
    await page.evaluate(() => window.__oversizeHeld());
    await interrupted.waitFor({ state: "attached" });
    assert.match(await interrupted.textContent(), /中止/u);
    assert.equal(await page.locator("#officeSplit").isVisible(), false);
    assert.equal(changedDownloads, 0, "a stale size error offers neither download nor split for a different edition");
    page.off("download", countChangedDownload);
    await page.evaluate(() => window.__restoreOfficeToBlob());

    const retryBytes = await downloadBytes(page, page.locator("#exportWord"));
    assert.equal(zipEntries(retryBytes).get("word/media/image20.png")?.length > 0, true, "retry exports the final image");
    assert.match(entryText(zipEntries(retryBytes), "word/document.xml"), /仮予約を確定/u);

    // A rendered Blob over the image budget must fail before arrayBuffer and
    // download, then recover after the encoder is restored.
    let oversizedArrayBufferCalls = 0;
    await page.evaluate(() => {
      const original = HTMLCanvasElement.prototype.toBlob;
      window.__restoreOfficeToBlob = () => { HTMLCanvasElement.prototype.toBlob = original; };
      HTMLCanvasElement.prototype.toBlob = function oversizedToBlob(callback) {
        callback({ size: 64 * 1024 * 1024 + 1, arrayBuffer: async () => { window.__oversizedArrayBufferCalls = (window.__oversizedArrayBufferCalls || 0) + 1; throw new Error("arrayBuffer must not run"); } });
      };
      window.__oversizedArrayBufferCalls = 0;
    });
    let oversizedDownloads = 0;
    const countOversizedDownload = () => { oversizedDownloads += 1; };
    page.on("download", countOversizedDownload);
    await startAuthenticatedExport(page, page.locator("#exportWord"));
    await page.locator("#officeExportStatus").filter({ hasText: "画像容量が大きいため" }).waitFor();
    assert.equal(await page.locator("#officeFilename").textContent(), "");
    assert.equal(await page.locator("#officeMeter").isVisible(), false);
    assert.equal(await page.locator("#exportWord").isEnabled(), true);
    assert.equal(oversizedDownloads, 0, "oversized rendered images do not trigger a download");
    const split = page.locator("#officeSplit");
    assert.equal(await split.isVisible(), true);
    await page.setViewportSize({ width: 568, height: 320 });
    await split.click();
    await page.locator("#copyDialog[open]").waitFor();
    const submitCopy = page.locator("#saveCopy");
    assert.equal(await submitCopy.isDisabled(), true, "a split starts without silently duplicating all steps");
    assert.equal(await page.locator("#copyAll").isVisible(), false);
    assert.equal(await page.locator("#copyChoices").evaluate(list => {
      const area = list.getBoundingClientRect(), fields = list.parentElement.getBoundingClientRect();
      return Math.min(area.bottom, fields.bottom) - Math.max(area.top, fields.top) >= 96;
    }), true, "at least two rows of the selection fit next to the short form");
    const checked = () => page.locator("#copyChoices input:checked").evaluateAll(boxes => boxes.map(box => box.value));
    await page.locator("#copyFirst").click();
    assert.deepEqual(await checked(), Array.from({ length:10 }, (_, i) => "step-" + (i + 1)));
    assert.match(await page.locator("#copyName").inputValue(), /^前半/u);
    await page.locator("#copyLast").click();
    assert.deepEqual(await checked(), Array.from({ length:10 }, (_, i) => "step-" + (i + 11)));
    assert.match(await page.locator("#copyName").inputValue(), /^後半/u);
    assert.ok(await page.locator("#copyChoices").evaluate(list => {
      const row = list.querySelector("input:checked").closest("li").getBoundingClientRect();
      const area = list.getBoundingClientRect();
      return row.top + 1 >= area.top && row.bottom <= area.bottom;
    }), "selecting the second half reveals its first step");
    await page.locator("#copyName").fill("個別に決めたコピー名");
    await page.locator("#copyChoices").evaluate(list => {
      for (const box of list.querySelectorAll("input:not(:checked)")) box.click();
    });
    assert.equal(await submitCopy.isDisabled(), true);
    assert.match(await page.locator("#copyCount").textContent(), /減らして/u);
    await page.locator("#copyNone").click();
    assert.equal(await page.locator("#copyName").inputValue(), "個別に決めたコピー名");
    await page.locator("#copyChoices input[type=checkbox]").first().check();
    await page.locator("#copyChoices input[type=checkbox]").last().check();
    await page.locator("#saveCopy").click();
    await page.locator("#copyDone").waitFor();
    const counts = await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      const original = await draftStore.get("extension-office-browser-fixture");
      const copy = await draftStore.get(document.querySelector("#openCopy").hash.slice(1));
      return [original.steps.length, original.screenshots.length, copy.steps.length, copy.screenshots.length];
    });
    assert.deepEqual(counts, [20, 20, 2, 2], "capacity recovery keeps the original and copies only selected steps");
    const remaining = page.locator("#copyRest");
    assert.equal(await remaining.textContent(), "残り18手順を選ぶ");
    const firstCopy = await page.locator("#openCopy").getAttribute("href");
    await remaining.click();
    assert.deepEqual(await checked(), Array.from({ length:18 }, (_, i) => "step-" + (i + 2)));
    assert.match(await page.locator("#copyName").inputValue(), /^残り・/u);
    assert.equal(await page.evaluate(() => document.activeElement?.id), "copyTitle");
    assert.equal(await page.locator("#openCopy").getAttribute("href"), null);
    await submitCopy.click();
    await page.locator("#copyDone").waitFor();
    assert.equal(await remaining.isVisible(), false);
    assert.notEqual(await page.locator("#openCopy").getAttribute("href"), firstCopy);
    const portions = await page.evaluate(async (first) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const ids = ["extension-office-browser-fixture", first.split("#")[1], document.querySelector("#openCopy").hash.slice(1)];
      return Promise.all(ids.map(async id => {
        const draft = await draftStore.get(id);
        return [draft.steps.length, draft.screenshots.length, Boolean(draft.cloudRef)];
      }));
    }, firstCopy);
    assert.deepEqual(portions.map(part => part.slice(0, 2)), [[20, 20], [2, 2], [18, 18]]);
    assert.deepEqual(portions.slice(1).map(part => part[2]), [false, false]);
    await page.locator("#closeCopy").click();
    await page.waitForFunction(() => document.activeElement?.id === "officeSplit");
    assert.equal(oversizedDownloads, 0, "copying a subset never retries the export");
    oversizedArrayBufferCalls = await page.evaluate(() => window.__oversizedArrayBufferCalls);
    await page.setViewportSize({ width: 1366, height: 900 });
    assert.equal(oversizedArrayBufferCalls, 0, "oversized rendered images fail before arrayBuffer");
    page.off("download", countOversizedDownload);
    await page.evaluate(() => window.__restoreOfficeToBlob?.());
    const recoveredBytes = await downloadBytes(page, page.locator("#exportWord"));
    assert.equal(zipEntries(recoveredBytes).get("word/media/image20.png")?.length > 0, true, "Office export can be retried after a capacity failure");
    assert.equal(await split.isVisible(), false);
    const previous = await page.locator("#officeFilename").textContent();
    await page.locator("#title").fill("出力後に編集した別の題名");
    await page.locator("#officeExportStatus[data-state=previous]").waitFor();
    assert.equal(await page.locator("#officeFilename").textContent(), previous);
    assert.equal(await page.locator("#officeChanges").isVisible(), true);
    assert.equal(await page.locator("#officeResultNote").isVisible(), false);
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});
