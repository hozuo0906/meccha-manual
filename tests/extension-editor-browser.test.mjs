import assert from "node:assert/strict";
import { stat, readFile, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { resolve, sep } from "node:path";
import test from "node:test";
import { assertControlBoundary, chromium } from "./support/test-browser.mjs";

const extensionRoot = resolve(fileURLToPath(new URL("../apps/extension/", import.meta.url)));

// Synthetic fixtures only. These checkpoints supplement assertions; they do not
// establish real authentication or remote persistence.
async function captureEditorEvidence(page, name, observations = {}) {
  const directory = ".artifacts/unified-editor";
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: `${directory}/${name}.png`, fullPage: true });
  const fontEvidence=[]; const session=await page.context().newCDPSession(page);
  try { await session.send("DOM.enable"); await session.send("CSS.enable");const {root}=await session.send("DOM.getDocument");
    for(const selector of ["#title",".instruction-label textarea",".step-name"]){const {nodeId}=await session.send("DOM.querySelector",{nodeId:root.nodeId,selector});if(nodeId){const {fonts}=await session.send("CSS.getPlatformFontsForNode",{nodeId});fontEvidence.push({selector,computed:await page.locator(selector).first().evaluate(el=>({family:getComputedStyle(el).fontFamily,size:getComputedStyle(el).fontSize,weight:getComputedStyle(el).fontWeight})),fonts});}}
  } finally {await session.detach();}

  await writeFile(`${directory}/${name}.json`, JSON.stringify({
    candidateCommit: process.env.GITHUB_SHA || null,
    fixture: "synthetic-local-editor", screenshot: `${name}.png`,
    viewport: page.viewportSize(),fontEvidence,
    selectedStep: await page.evaluate(() => document.querySelector(".step-article")?.dataset.stepId || null),
    observations
  }, null, 2) + "\n");
}

function serveExtension({ onboardingConfig = null } = {}) {
  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url || "/", "http://127.0.0.1").pathname;
    if (pathname === "/seed.html") {
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.end("<!doctype html><meta charset='utf-8'><title>seed</title>");
      return;
    }
    if (pathname === "/onboarding-config.js" && onboardingConfig) {
      response.setHeader("Content-Type", "text/javascript; charset=utf-8");
      response.end(onboardingConfig);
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
      const contentType = filePath.endsWith(".html")
        ? "text/html; charset=utf-8"
        : filePath.endsWith(".js")
          ? "text/javascript; charset=utf-8"
          : filePath.endsWith(".css")
            ? "text/css; charset=utf-8"
            : "application/octet-stream";
      response.setHeader("Content-Type", contentType);
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return server;
}

async function seedImageEditorDraft(page, baseUrl, id, count = 22) {
  await page.goto(baseUrl + "/seed.html");
  await page.evaluate(async ({ draftId, count }) => {
    const screenshots = [];
    const steps = [];
    for (let index = 1; index <= count; index += 1) {
      const imageCanvas = document.createElement("canvas");
      imageCanvas.width = 960;
      imageCanvas.height = 540;
      const context = imageCanvas.getContext("2d");
      context.fillStyle = index % 2 ? "#eef8fa" : "#eff8f1";
      context.fillRect(0, 0, imageCanvas.width, imageCanvas.height);
      context.fillStyle = "#173d46";
      context.font = "bold 30px system-ui";
      context.fillText("画像編集テスト " + index, 70, 90);
      context.font = "18px system-ui";
      context.fillText("手順画像の位置と保存値を確認します", 70, 130);
      const dataUrl = index % 2 ? imageCanvas.toDataURL("image/jpeg", 0.75) : imageCanvas.toDataURL("image/png");
      screenshots.push({ id: "image-" + index, dataUrl, masks: [{ id: "original-mask-" + index, x: .72, y: .12, width: .1, height: .08 }] });
      steps.push({ id: "step-" + index, order: index, instruction: "手順 " + index, screenshotId: "image-" + index });
    }
    const { draftStore } = await import("/storage/draft-store.js");
    await draftStore.put({
      id: draftId,
      title: "画像編集の回帰確認",
      description: "JPEGとPNGの手順画像",
      steps,
      screenshots
    });
  }, { draftId: id, count });
  await page.goto(baseUrl + "/editor/editor.html#" + id);
  await page.locator(".step-article").waitFor({ state: "visible" });
}

function canvasPoint(box, x, y) {
  return { x: box.x + box.width * x, y: box.y + box.height * y };
}

async function dragCanvas(page, canvas, fromX, fromY, toX, toY) {
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  assert.ok(box);
  const start = canvasPoint(box, fromX, fromY);
  const end = canvasPoint(box, toX, toY);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 6 });
  await page.mouse.up();
}

async function selectStep(page, stepId) {
  if (await page.locator(`#step-${stepId}`).count()) return;
  if (!(await page.locator("#stepNavigation").isVisible())) await page.locator("#openNavigation").click();
  await page.locator(`#steps button[data-step-id="${stepId}"]`).click();
  await page.locator(`#step-${stepId}`).waitFor();
}
async function openStepMenu(page, stepId) {
  await selectStep(page, stepId);
  await page.locator(`#step-${stepId} .step-menu summary`).click();
}
async function openUploadPanel(page, stepId) {
  await selectStep(page, stepId);
  await page.locator(`#step-${stepId} .image-file-actions`).evaluate((node) => { node.open = true; });
}
async function openImageEditor(page, stepId = "step-1") {
  await selectStep(page, stepId);
  await page.locator("#step-" + stepId + " .image-edit-button").click();
  await page.locator("#imageEditorDialog").waitFor({ state: "visible" });
  await page.locator(".advanced-tools").evaluate((node) => { node.open = true; });
}

async function readScreenshot(page, draftId, screenshotId = "image-1") {
  return page.evaluate(async ({ draftId: currentDraftId, screenshotId: currentScreenshotId }) => {
    const { draftStore } = await import("/storage/draft-store.js");
    return (await draftStore.get(currentDraftId)).screenshots.find((item) => item.id === currentScreenshotId);
  }, { draftId, screenshotId });
}

async function withLocalReader(count, run) {
  const server = serveExtension();
  await new Promise((listen) => server.listen(0, "127.0.0.1", listen));
  const base = "http://127.0.0.1:" + server.address().port;
  let context;
  try {
    const channel = process.platform === "win32" ? "chrome" : "chromium";
    context = await chromium.launchPersistentContext("", {
      channel, headless: true, viewport: { width: 1366, height: 850 }, reducedMotion: "reduce"
    });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    const failures = [];
    page.on("pageerror", (error) => failures.push(error.name));
    await context.route(/^https?:/, (route) => {
      if (new URL(route.request().url()).origin === base) return route.continue();
      failures.push("unexpected network request");
      return route.abort();
    });
    const id = "reader-synthetic";
    await seedImageEditorDraft(page, base, id, count);
    await run(page, id);
    assert.deepEqual(failures, []);
  } finally {
    await context?.close();
    server.close();
  }
}

test("visible editor commands stay in the spoken name when the header contracts or the destination changes", { timeout: 30_000 }, async () => {
  await withLocalReader(2, async (page, id) => {
    const name = async (selector, expected) => {
      const control = page.locator(selector);
      await control.waitFor();
      const text = await control.evaluate(node => {
        const after = getComputedStyle(node, "::after").content;
        return after.startsWith('"') ? JSON.parse(after) : node.innerText.trim();
      });
      assert.equal(text, expected, selector);
      assert.ok((await control.ariaSnapshot()).includes(text), selector + " exposes " + text);
    };
    const settings = ".description-details > summary", files = ".header-office-actions > summary";
    await name("#findSteps", "検索");
    await name(settings, "設定");
    await name(files, "書き出す");
    await name("#previewManual", "プレビュー");
    await name("#save", "クラウドに保存");
    await page.setViewportSize({ width: 390, height: 844 });
    await name(settings, "設定");
    await name(files, "出力");
    await name("#previewManual", "読む");
    const save = page.locator("#save");
    const editImage = async (expected, title, finish) => {
      await name("#save", expected);
      await page.locator(".image-edit-button").click();
      await page.locator("#imageEditorDialog [data-editor-save]:enabled").waitFor();
      assert.equal(await save.isDisabled(), true);
      assert.match(await save.getAttribute("title"), /画像の変更/);
      assert.equal(await save.evaluate(el => JSON.parse(getComputedStyle(el, "::after").content)), expected);
      await page.locator("#imageEditorDialog footer " + finish).click();
      await page.locator("#save:enabled").waitFor();
      await name("#save", expected);
      assert.equal(await save.getAttribute("title"), title);
    };
    await editImage("クラウドに保存", "クラウドに保存", "[data-editor-cancel]");
    await page.locator("#previewManual").click();
    await name("#readerPrev", "前へ");
    await name("#readerNext", "次へ");
    await page.locator("#readerNext").click();
    await name("#readerPrev", "前へ");
    await page.locator("#backToEdit").click();
    await page.locator("#save").click();
    await name("#cancelOutput", "閉じる");
    await page.locator("#cancelOutput").click();
    await page.evaluate(async key => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(key);
      draft.cloudRef = { manualId: "manual", workspaceId: "space", revisionId: "v1", updatedAt: draft.updatedAt };
      await draftStore.put(draft);
    }, id);
    await page.reload();
    await page.locator("#cloudSaveState[data-state=changed]").waitFor();
    await page.setViewportSize({ width: 320, height: 480 });
    const pending = page.locator("#cloudSaveState");
    assert.equal(await pending.innerText(), "クラウドに未反映");
    const fallback = await reserveScrollbar(page);
    assert.ok(await pending.evaluate(el => el.getBoundingClientRect().height <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight))));
    await fallback.evaluate(el => el.remove());
    await page.setViewportSize({ width: 390, height: 844 });
    await editImage("クラウドへ更新", "クラウドへ更新", "[data-editor-cancel]");
    await page.setViewportSize({ width: 600, height: 740 });
    await editImage("クラウドへ更新", "クラウドへ更新", "[data-editor-save]");
    await page.setViewportSize({ width: 1366, height: 768 });
    await name("#save", "クラウドへ更新");
  });
});

test("cancel restores a visible image control across responsive layout changes", { timeout: 35_000 }, async () => {
  await withLocalReader(2, async page => {
    const desktop = { width: 1366, height: 768 }, mobile = { width: 390, height: 844 };
    const image = ".image-edit-button";
    const run = async (from, to, start, end, escape = false) => {
      await page.setViewportSize(from);
      if (from === mobile && start === "#adjustImage") await page.locator("#openTools").click();
      await page.locator(start).click();
      const editor = page.locator("#imageEditorDialog");
      await editor.locator("[data-editor-save]:enabled").waitFor();
      await page.setViewportSize(to);
      if (escape) await page.keyboard.press("Escape");
      else await editor.locator("footer [data-editor-cancel]").click();
      await editor.waitFor({ state: "hidden" });
      return page.locator(end).evaluate(button => {
        const { left, right, top, bottom } = button.getBoundingClientRect();
        return { active: document.activeElement === button,
          visible: button.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2)) };
      });
    };
    const results = {
      desktop: await run(desktop, desktop, "#adjustImage", "#adjustImage"),
      mobile: await run(mobile, mobile, "#adjustImage", "#openTools", true),
      narrower: await run(desktop, mobile, "#adjustImage", image),
      wider: await run(mobile, desktop, "#adjustImage", image, true),
      sameButton: await run(desktop, mobile, image, image, true)
    };
    const ok = { active: true, visible: true };
    assert.deepEqual(results, { desktop: ok, mobile: ok, narrower: ok, wider: ok, sameButton: ok });
  });
});

test("step finder searches the current draft without accepting IME input or saving the query", { timeout: 45_000 }, async () => {
  await withLocalReader(20, async (page, id) => {
    await page.evaluate(async id => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      draft.steps[16].instruction = "予約を確認します。\nＴＳＭ で 初回ｶｳﾝｾﾘﾝｸﾞ を選びます。";
      draft.steps[16].privacyReview = { reviewRequired: true, reasonCodes: ["manual_image_review"] };
      draft.steps[18].instruction = "備考の <b>予約</b> を確認します。";
      draft.steps[18].imageState = { status: "none" };
      delete draft.steps[18].screenshotId;
      await draftStore.put(draft);
    }, id);
    await page.reload();
    const current = page.locator('#steps [aria-current="step"]');
    const trigger = page.locator("#findSteps");
    const dialog = page.locator("#stepFinder");
    const input = page.locator("#stepQuery");
    const matches = page.locator("#stepMatches [role=option]");
    const read = () => page.evaluate(async id => JSON.stringify(await (await import("/storage/draft-store.js")).draftStore.get(id)), id);
    const before = await read();
    await trigger.click();
    await input.fill("ｔsm　かうんせりんぐ");
    assert.equal(await matches.count(), 1);
    assert.match(await matches.innerText(), /初回ｶｳﾝｾﾘﾝｸﾞ/);
    assert.equal(await matches.locator("mark").innerText(), "ＴＳＭ");
    await input.fill("カウンセリング");
    assert.equal(await matches.locator("mark").innerText(), "ｶｳﾝｾﾘﾝｸﾞ");
    await input.dispatchEvent("compositionstart");
    await input.dispatchEvent("keydown", { key: "Enter", isComposing: true, bubbles: true });
    assert.equal(await dialog.isVisible(), true);
    assert.equal(await current.getAttribute("data-step-id"), "step-1");
    await input.dispatchEvent("compositionend");
    await input.press("Enter");
    assert.equal(await current.getAttribute("data-step-id"), "step-17");
    assert.equal(await page.locator(".step-heading h3:focus").count(), 1);
    await page.keyboard.press("Control+Shift+f");
    await input.fill("予約");
    assert.equal(await matches.count(), 2);
    assert.equal(await matches.locator(".finder-copy span b").count(), 0);
    assert.match(await matches.last().innerText(), /<b>予約<\/b>/);
    await page.locator("#finderPending").click();
    assert.equal(await matches.count(), 1);
    assert.match(await matches.first().textContent(), /要確認/);
    await input.fill("＃１９");
    assert.equal(await matches.count(), 0);
    assert.equal(await input.getAttribute("aria-activedescendant"), null);
    await input.press("Enter");
    assert.equal(await dialog.isVisible(), true);
    await page.locator("#resetStepFinder").click();
    assert.equal(await matches.count(), 20);
    await input.fill("手順　１９");
    assert.match(await matches.first().textContent(), /説明のみ/);
    await input.press("Escape");
    assert.equal(await current.getAttribute("data-step-id"), "step-17");
    assert.equal(await input.inputValue(), "");
    assert.equal(await matches.count(), 0);
    assert.equal(await read(), before);
    assert.equal(await page.evaluate(() => JSON.stringify(history.state).includes("かうんせりんぐ")), false);
    await page.reload();
    await page.locator('#steps [aria-current="step"][data-step-id="step-17"]').waitFor();
    await page.locator(".instruction-label textarea").focus();
    await page.keyboard.press("Control+Shift+f");
    assert.equal(await dialog.isVisible(), false, "let the active text control own shortcuts");
    await page.locator("#adjustImage").click();
    await page.locator("#imageEditorDialog[open]").waitFor();
    await page.keyboard.press("Control+Shift+f");
    assert.equal(await dialog.isVisible(), false);
  });
});

test("step finder keeps navigation, empty results and focus usable in short and narrow layouts", { timeout: 40_000 }, async () => {
  await withLocalReader(20, async page => {
    const dialog = page.locator("#stepFinder");
    const input = page.locator("#stepQuery");
    const open = page.locator("#findSteps");
    const hit = el => {
      const r = el.getBoundingClientRect();
      const point = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return r.height >= 44 && r.width >= 44 && el.contains(point);
    };
    for (const [width, height] of [[1366,768],[1024,768],[844,390],[480,320],[390,844],[320,568]]) {
      await page.setViewportSize({ width, height });
      if (width <= 768) await page.locator("#openNavigation").click();
      await open.click();
      assert.equal(await input.evaluate(hit), true);
      await input.fill("該当なし");
      await page.locator("#resetStepFinder").click();
      await input.fill("#１");
      await input.press("Enter");
      if (width <= 768) {
        assert.equal(await page.locator("#stepNavigation").isVisible(), false);
        await page.locator("#openNavigation").click();
      }
      await open.click();
      await input.fill("手順");
      for (let i = 1; i < 17; i++) await input.press("ArrowDown");
      const selected = dialog.locator('[aria-selected="true"]');
      assert.equal(await selected.evaluate(hit), true, width + " result visible");
      assert.equal(await input.getAttribute("aria-activedescendant"), await selected.getAttribute("id"));
      assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth), true);
      await input.press("Escape");
      assert.equal(await open.evaluate(el => el === document.activeElement), true);
      if (width <= 768) await page.keyboard.press("Escape");
    }
  });
});

test("the step rail retains nodes while typing and only animates adjacent moves when allowed", { timeout: 35_000 }, async () => {
  await withLocalReader(3, async (page, id) => {
    await page.evaluate(async id => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      for (let order = 4; order <= 200; order++) {
        draft.steps.push({ id: "step-" + order, order, instruction: "操作 " + order, imageState: { status: "none" } });
      }
      await draftStore.put(draft);
    }, id);
    await page.reload();
    await page.locator('#steps [data-step-id="step-200"]').waitFor({ state: "attached" });
    const row = page.locator('#steps [data-step-id="step-1"]');
    const stored = await page.locator('#steps [data-step-id="step-198"]').elementHandle();
    const field = page.locator(".instruction-label textarea");
    await field.fill("案内の修正");
    assert.equal(await row.locator(".step-name").textContent(), "案内の修正");
    assert.equal(await stored.evaluate(node => node.isConnected), true, "typing did not recreate the other 199 buttons");
    assert.equal(await page.locator('#steps button:not([tabindex="-1"])').count(), 1);
    await row.focus();
    await row.press("End");
    assert.equal(await page.locator("#steps button:focus").getAttribute("data-step-id"), "step-200");
    await page.keyboard.press("Home");
    assert.equal(await row.evaluate(node => node === document.activeElement), true);
    await page.evaluate(() => {
      const animate = Element.prototype.animate;
      window.railMotion = [];
      Element.prototype.animate = function(frames, options) {
        if (this.matches("#steps li")) window.railMotion.push(options.duration);
        return animate.call(this, frames, options);
      };
    });
    await row.press("Alt+ArrowDown");
    assert.deepEqual(await page.evaluate(() => window.railMotion), []);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await row.press("Alt+ArrowUp");
    assert.deepEqual(await page.evaluate(() => window.railMotion), [160,160]);
    await page.emulateMedia({ reducedMotion: "reduce", forcedColors: "active" });
    await page.waitForFunction(() => !document.querySelector("#steps").getAnimations({ subtree: true }).length);
    assert.equal(await row.evaluate(el => el === document.activeElement && el.getAttribute("aria-current") === "step"), true);
    await page.keyboard.press("Control+Shift+f");
    await page.locator("#stepQuery").fill("２００");
    await page.locator("#stepMatches [role=option]").click();
    assert.equal(await page.locator("#steps button[aria-current=step]").getAttribute("data-step-id"), "step-200");
    assert.equal(await page.locator("#steps button").count(), 200);
    const lastRow = page.locator('#steps [data-step-id="step-200"]');
    assert.equal(await lastRow.evaluate(button => {
      const view = button.closest("ol").getBoundingClientRect(), row = button.getBoundingClientRect();
      return row.top >= view.top && row.bottom <= view.bottom && button.tabIndex === 0;
    }), true, "the search shortcut must release focus on the original row and reveal the destination");
    await lastRow.press("Home");
    await page.keyboard.press("Tab");
    assert.equal(await lastRow.getAttribute("tabindex"), "0", "leaving the list without Enter keeps the selected row as its tab stop");
  });
});

test("the step rail and move menu use the latest record immediately after image edits", { timeout: 35_000 }, async () => {
  await withLocalReader(3, async (page, id) => {
    await openImageEditor(page, "step-2");
    await page.locator('[data-editor-tool="arrow"]').click();
    await dragCanvas(page, page.locator("#imageEditorCanvas"), .1, .2, .65, .45);
    await page.locator("[data-editor-save]").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    // Do not reselect the row before using its still-mounted textarea and menu.
    const instruction = "予約を開いて担当者を確認します。";
    await page.locator(".instruction-label textarea").fill(instruction);
    const row = page.locator('#steps [aria-current="step"]');
    const updated = await row.locator(".step-name").textContent();
    await page.locator(".step-menu summary").click();
    await page.locator(".step-controls button").filter({ hasText: "前へ移動" }).click();
    await page.locator('#saveState[data-state="saved"]').waitFor();
    const value = await page.evaluate(async id => (await import("/storage/draft-store.js")).draftStore.get(id), id);
    assert.deepEqual({
      label: updated,
      order: value.steps.map(s => s.id),
      first: value.steps[0].instruction,
      position: await row.locator(".step-number").textContent(),
      image: await row.locator(".step-indicator").getAttribute("data-state")
    }, { label: instruction, order: ["step-2", "step-1", "step-3"], first: instruction, position: "1", image: "review" });
  });
});

test("stale editors cannot overwrite, duplicate or export a newer mask, including during a delayed write", { timeout: 100_000 }, async () => {
  await withLocalReader(2, async (page, id) => {
    const other = async () => {
      const tab = await page.context().newPage();
      tab.setDefaultTimeout(7000);
      await tab.goto(page.url());
      await tab.locator("#step-step-1").waitFor();
      return tab;
    };
    const read = () => page.evaluate(async () => (await import("/storage/draft-store.js")).draftStore.list());
    const [stale, writer, output, staleImage] = await Promise.all([other(), other(), other(), other()]);
    // Start a write before the newer edit but let it reach the store afterwards.
    await writer.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      const put = draftStore.put;
      draftStore.put = async (...args) => {
        await new Promise((resolve) => { globalThis.releaseWriter = resolve; });
        return put(...args);
      };
    });
    // In headed Chromium, interact with the visible tab so background frame throttling
    // does not delay the clicks. Keep the pending write and the competing tabs alive.
    await writer.bringToFront();
    await writer.locator("#title").fill("別のタブの文章を残す");
    await writer.waitForFunction(() => Boolean(globalThis.releaseWriter));
    await page.bringToFront();
    await openImageEditor(page);
    await page.locator('[data-editor-tool="mask"]').click();
    await dragCanvas(page, page.locator("#imageEditorCanvas"), .25, .15, .6, .4);
    await page.locator("[data-editor-save]").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    const [saved] = await read();
    assert.equal(saved.screenshots[0].masks.length, 2);
    assert.equal(saved.screenshots[0].privacyReview.reviewRequired, true);
    await writer.bringToFront();
    await writer.evaluate(() => globalThis.releaseWriter());
    await writer.locator("#draftConflict").waitFor();
    assert.ok((await writer.locator("#conflictText").inputValue()).includes("別のタブの文章を残す"));
    await writer.locator("#dismissConflict").click();
    await writer.locator("#retrySave").click();
    await writer.locator("#draftConflict").waitFor();
    const freshTab = writer.waitForEvent("popup");
    await writer.locator("#openCurrentDraft").click();
    const fresh = await freshTab;
    await fresh.bringToFront();
    await fresh.locator('#steps [data-state="review"]').first().waitFor();
    assert.equal(await fresh.locator("#title").inputValue(), saved.title);
    await stale.bringToFront();
    await stale.locator("#previewManual").click();
    await stale.locator("#readerNext").click();
    await stale.locator("#editFromPreview").click();
    await stale.locator('#step-step-2 button[aria-label="表示を拡大"]').click();
    assert.deepEqual(await read(), [saved], "reading and zooming are per-tab operations");
    await stale.locator(".description-details summary").click();
    await stale.locator("#copyDraft").click();
    await stale.locator("#saveCopy").click();
    await stale.locator("#draftConflict").waitFor();
    assert.match(await stale.locator("#copyError").textContent(), /最新版/);
    await staleImage.bringToFront();
    await openImageEditor(staleImage);
    await staleImage.locator('[data-editor-tool="rectangle"]').click();
    await dragCanvas(staleImage, staleImage.locator("#imageEditorCanvas"), .4, .2, .6, .3);
    await staleImage.locator("[data-editor-save]").click();
    await staleImage.locator("#draftConflict").waitFor();
    await output.bringToFront();
    await output.locator("#share").click();
    await output.locator("#draftConflict").waitFor();
    assert.equal(await output.locator("#startShare").isDisabled(), true);
    assert.deepEqual(await read(), [saved]);
    await fresh.bringToFront();
    await fresh.locator("#title").fill("続きから編集");
    await fresh.waitForFunction(async (id) => (await (await import("/storage/draft-store.js")).draftStore.get(id)).title === "続きから編集", id);
    assert.equal((await readScreenshot(fresh, id)).masks.length, 2);
  });
});

test("a changed screen keeps the earlier images and tells the author not to repeat the operation", { timeout: 25_000 }, async () => {
  await withLocalReader(2, async (page, id) => {
    await page.evaluate(async id => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      const last = draft.steps[1];
      last.kind = "navigation";
      delete last.screenshotId;
      last.imageState = { status: "unavailable", reason: "screen_changed", version: 1 };
      draft.screenshots = draft.screenshots.slice(0, 1);
      await draftStore.put(draft);
    }, id);
    await page.reload();
    const read = () => page.evaluate(async id => (await import("/storage/draft-store.js")).draftStore.get(id), id);
    const before = await read();
    await page.locator(".description-details summary").click();
    await page.locator("#copyDraft").click();
    assert.ok(await page.locator("#saveCopy").isDisabled());
    await page.locator("#showMissingSource").click();
    const missing = page.locator("#step-step-2 .image-state-placeholder");
    await missing.waitFor();
    assert.match(await missing.innerText(), /同じ操作を繰り返さず.*画像を追加/);
    assert.equal(await page.locator("#detail [data-inspect-natural], #detail [data-confirm-image]").count(), 0);
    assert.deepEqual(await read(), before);
    await missing.getByRole("button", { name: "説明だけの手順にする" }).click();
    await page.waitForFunction(async id =>
      (await (await import("/storage/draft-store.js")).draftStore.get(id)).steps[1].imageState.status === "none", id);
    const after = await read();
    assert.deepEqual(after.screenshots, before.screenshots);
    assert.deepEqual(after.steps[0], before.steps[0]);
    assert.doesNotMatch(await missing.innerText(), /繰り返さず/);
  });
});

test("copies explicitly distinguish missing references from intentional text and never drop an image silently", { timeout: 30_000 }, async () => {
  await withLocalReader(3, async (page, id) => {
    await page.evaluate(async (id) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const saved = await draftStore.get(id);
      saved.screenshots = saved.screenshots.slice(0, 1);
      saved.steps[1].imageState = { status: "ready", version: 4 };
      saved.steps[2].imageState = { status: "none", version: 1 };
      delete saved.steps[2].screenshotId;
      await draftStore.put(saved);
    }, id);
    await page.reload();
    const click = (selector) => page.locator(selector).click();
    await page.locator('#steps [data-step-id="step-2"] .step-indicator[data-state="unavailable"]').waitFor();
    await click(".description-details summary");
    await click("#copyDraft");
    assert.match(await page.locator("#copyMissingHint").textContent(), /元の手順2の画像/);
    assert.match(await page.locator("#copyChoices li").nth(2).textContent(), /説明のみ/);
    for (const [width, height] of [[320,480],[683,384],[768,620],[390,844],[1366,768]]) {
      await page.setViewportSize({ width, height });
      assert.ok(await page.locator("#copyChoices").evaluate(list => {
        const warning = document.querySelector("#copyMissing").getBoundingClientRect();
        const end = list.lastElementChild.getBoundingClientRect().bottom;
        const box = list.getBoundingClientRect();
        return warning.top >= box.bottom - 1 && (getComputedStyle(list).overflowY !== "visible" || end <= box.bottom + 1);
      }), "a missing-image decision must never overlap the list at " + width);
    }
    assert.equal(await page.locator("#saveCopy").isDisabled(), true);
    await click("#showMissingSource");
    await page.locator("#step-step-2 .image-state-actions").waitFor();
    await click(".description-details summary");
    await click("#copyDraft");
    await click("#copyWithoutMissing");
    await click('#copyChoices input[value="step-2"]');
    assert.equal(await page.locator("#copyMissing").isVisible(), false);
    await click('#copyChoices input[value="step-2"]');
    assert.equal(await page.locator("#copyWithoutMissing").isChecked(), false);
    await click("#copyWithoutMissing");
    await click("#saveCopy");
    await page.locator("#openCopy").waitFor();
    const list = await page.evaluate(async () => (await import("/storage/draft-store.js")).draftStore.list());
    assert.equal(list.find((value) => value.id === id).steps[1].screenshotId, "image-2");
    const copy = list.find((value) => value.id !== id);
    assert.equal(copy.screenshots.length, 1);
    assert.deepEqual(copy.steps.slice(1).map((step) => [step.screenshotId, step.imageState.status]), [[undefined,"none"],[undefined,"none"]]);
  });
});

test("guided copy previews the shorter manual and only rewrites selected templates", { timeout: 45_000 }, async () => {
  await withLocalReader(9, async (page, id) => {
    const click = (selector) => page.locator(selector).click();
    const read = () => page.evaluate(async () => (await import("/storage/draft-store.js")).draftStore.list());
    await page.evaluate(async (draftId) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(draftId);
      draft.title = "新しい手順書";
      const kinds = ["click","navigation","scroll","input","scroll","click","navigation","click","navigation"];
      const captions = ["【一覧】をクリック","次のページへ移動する","画面を下へスクロールする","「状態」で項目を選びます。",
        "画面を下へスクロールする","【参照】をクリック\n担当者の追記","次のページへ移動する","【登録】をクリック","次のページへ移動する"];
      draft.steps.forEach((step, i) => {
        Object.assign(step, {
          at: 1000 + i * 500, kind: kinds[i], instruction: captions[i],
          imageState: { status: "protected", version: 1 }, privacyReview: { reviewRequired: true }
        });
        const image = draft.screenshots[i];
        image.privacyReview = { reviewRequired: true };
        if (i !== 4) image.masks = [];
        if (i === 0 || i === 7) image.annotations = [{ id: "target-" + i, type: "rectangle", x: .1, y: .2, width: .15, height: .1, color: "#E20000", strokeWidth: 3 }];
      });
      await draftStore.put(draft);
    }, id);
    await page.reload();
    await page.locator('#step-step-1 canvas[data-preview-rendered="true"]').waitFor();
    const before = (await read())[0];
    const quick = page.locator("#quickCopy");
    await quick.waitFor();
    assert.match(await quick.textContent(), /7手順にまとめる/);
    assert.match(await quick.getAttribute("aria-description"), /途中の画面1件とスクロール1件/);
    assert.equal(await quick.getAttribute("aria-description"), await page.locator("#quickCopyCompact").getAttribute("aria-description"));
    assert.match(await quick.getAttribute("aria-description"), /先にまとめると、確認する画像は7枚/);
    const hittable = (el) => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    };
    const compact = page.locator("#quickCopyCompact");
    for (const [width, height] of [[320,480],[640,360],[683,384],[768,432],[320,640],[390,844],[769,550],[1024,768],[1366,768]]) {
      await page.setViewportSize({ width, height });
      const entry = width <= 768 ? compact : quick;
      const size = width + "×" + height;
      assert.equal(await entry.evaluate(hittable), true, size + " offers a shorter draft before image review");
      assert.match(await entry.textContent(), /元の9手順は残ります/);
      await assertControlBoundary(entry);
      await entry.press("Enter");
      if (width === 640) {
        await page.evaluate(() => new Promise((resolve) => {
          document.querySelector("#copyDialog").addEventListener("close", () => resolve(), { once: true });
          document.querySelector("#cancelCopy").click();
          document.querySelector("#quickCopyCompact").click();
        }));
        assert.equal(await page.locator("#copyChoices li").count(), 9);
        assert.equal(await page.locator("#copyChoices li:visible").count(), 7);
        assert.equal(await page.locator("#copyName:focus").count(), 1);
      }
      await page.locator("#copyMore").waitFor();
      assert.equal(await page.locator("#copyCount").textContent(), "9件中7件を残す");
      assert.match(await page.locator("#copyHint").textContent(), /途中の画面1件とスクロール1件/);
      assert.match(await page.locator("#copyHint").textContent(), /確認済みの画像と最後の画面は残し/);
      assert.equal(await page.locator("#saveCopy").evaluate(hittable), true, size + " keeps the action visible");
      assert.equal(await page.locator("#copyFields").evaluate((el) => el.scrollWidth <= el.clientWidth), true);
      const stepBox = "#copyChoices input[type=checkbox]";
      const supplement = ["#copyChoices .copy-prompt button", "#copyChoices :is(input[type=text],textarea)"];
      for (const selector of ["#applyWording", "#copyJump", "#showOmitted", stepBox, stepBox, ...supplement,
        ...Array(5).fill(stepBox), ...supplement, "#cancelCopy", "#saveCopy"]) {
        await page.keyboard.press("Tab");
        assert.equal(await page.locator(":focus").evaluate(hittable), true, size + " must not cover " + selector);
        assert.equal(await page.locator(selector + ":focus").count(), 1, size + " reaches " + selector);
      }
      const jump = page.locator("#copyJump");
      assert.equal(await jump.textContent(), "入力欄へ（全2件）");
      await jump.press("Enter");
      const first = page.locator("#copyChoices input[type=text]").first();
      assert.ok(await first.evaluate(el => el === document.activeElement), size + " reaches the first optional field");
      assert.ok(await first.evaluate(hittable), size + " shows the first optional field");
      await page.locator("#copyFields, #copyChoices").evaluateAll((areas) => {
        for (const area of areas) area.scrollTop = area.scrollHeight;
      });
      await page.locator("#copyMore").waitFor({ state: "hidden" });
      await page.keyboard.press("Escape");
      await page.locator("#copyDialog").waitFor({ state: "hidden" });
      assert.equal(await entry.evaluate((el) => document.activeElement === el), true, size + " restores the visible trigger");
      if (width <= 768 && height <= 480) {
        await click("#openNavigation");
        assert.equal(await page.locator('#steps [aria-current="step"]').evaluate(hittable), true, size + " keeps the current step visible");
        await quick.press("Enter");
        await click("#cancelCopy");
        assert.equal(await quick.evaluate((el) => document.activeElement === el), true, size + " returns to the drawer");
        await page.keyboard.press("Escape");
      }
    }
    await quick.press("Enter");
    await page.setViewportSize({ width: 320, height: 640 });
    await click("#cancelCopy");
    await page.locator("#quickCopyCompact:focus").waitFor();
    assert.equal(await compact.evaluate(hittable), true, "resizing during a proposal restores the visible trigger");
    await page.setViewportSize({ width: 1366, height: 768 });
    assert.deepEqual((await read())[0], before);
    await quick.click();
    assert.equal(await page.locator("#copyName").inputValue(), "「登録」までの操作手順");
    const result = page.getByRole("textbox", { name: "手順7 最後に確認すること（任意）" });
    assert.equal(await result.getAttribute("placeholder"), "完了を判断できる表示");
    const filled = page.locator("#copyFilled");
    assert.equal(await filled.innerText(), "任意欄 0 / 2 記入");
    assert.equal(await result.evaluate(el => el.tagName), "TEXTAREA");
    assert.equal(await result.getAttribute("maxlength"), "160");
    const jump = page.locator("#copyJump");
    const field = page.locator("#copyChoices input[type=text]").first();
    await field.fill("仮予約");
    assert.equal(await filled.innerText(), "任意欄 1 / 2 記入");
    const announcements = await field.evaluate(input => {
      const watch = new MutationObserver(() => {});
      watch.observe(document.getElementById("copyFilled"), { childList: true, subtree: true, characterData: true });
      input.value += "済み";
      input.dispatchEvent(new InputEvent("input", { bubbles: true }));
      const total = watch.takeRecords().length;
      watch.disconnect();
      return total;
    });
    assert.equal(announcements, 0, "a stable count must not announce each letter");
    await jump.focus();
    await page.keyboard.down("Enter");
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    assert.equal(await result.evaluate(el => el === document.activeElement), true, "skip a filled field");
    assert.equal(await result.inputValue(), "", "held Enter must not add a line");
    await result.fill("　 ");
    assert.equal(await filled.innerText(), "任意欄 1 / 2 記入");
    await result.fill("一覧が更新されます。");
    await result.press("End");
    await result.press("Enter");
    await page.keyboard.insertText("表示が不明なら再更新しません。");
    assert.equal(await result.inputValue(), "一覧が更新されます。\n表示が不明なら再更新しません。");
    assert.equal(await filled.innerText(), "任意欄 2 / 2 記入");
    await jump.click();
    assert.equal(await field.evaluate(el => el === document.activeElement), true, "return to the start after all fields are filled");
    await field.fill("");
    const selected = page.locator('#copyChoices input[value="step-4"]');
    const last = page.locator('#copyChoices input[value="step-9"]');
    await selected.uncheck();
    assert.equal(await jump.textContent(), "入力欄へ（全1件）");
    assert.equal(await filled.innerText(), "任意欄 1 / 1 記入");
    await jump.click();
    assert.equal(await page.getByRole("textbox", { name: "手順6 最後に確認すること（任意）" }).evaluate(el => el === document.activeElement), true, "skip a deselected field");
    await last.uncheck();
    assert.ok(await jump.isHidden());
    assert.ok(await filled.isHidden());
    await selected.check();
    await last.check();
    assert.equal(await filled.innerText(), "任意欄 1 / 2 記入");
    const view = page.getByRole("button", { name: "手順7の画像を見る" });
    await view.click();
    await page.locator("#readerZoom[open]").waitFor();
    assert.match(await page.locator("#zoomHeading").innerText(), /手順 7.*最後に確認すること/);
    await page.keyboard.press("Escape");
    await page.locator("#readerZoom").waitFor({ state: "hidden" });
    assert.ok(await view.evaluate(n => n === document.activeElement));
    await page.keyboard.press("Tab");
    assert.ok(await result.evaluate(n => n === document.activeElement), "Tab after inspecting the last image must reach its input");
    assert.match(await page.locator("#copyChoices li").last().textContent(), /一覧が更新されます。/);
    await result.fill("");
    assert.equal(await filled.innerText(), "任意欄 0 / 2 記入");
    assert.ok(await page.locator("#saveCopy").isEnabled(), "empty supplements remain optional");
    assert.equal(await page.locator("#copyChoices li:visible").count(), 7);
    assert.match(await page.locator("#copyChoices li").nth(3).textContent(), /下にスクロール/);
    assert.match(await page.locator("#copyChoices li").last().textContent(), /「登録」をクリックした後/);
    assert.equal(await page.locator("#copyDialog").evaluate((dialog) => getComputedStyle(dialog).animationName), "none");
    const freeze = await page.addStyleTag({ content: "#copyDialog, #copyChoices li { animation-play-state: paused !important }" });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    assert.deepEqual(await page.locator("#copyDialog, #copyChoices li:visible").evaluateAll(nodes => {
      const inspect = node => {
        const style = getComputedStyle(node);
        return [style.animationName, style.opacity];
      };
      return [inspect(nodes[0]), inspect(nodes[1])];
    }), [["sheet-in", "1"], ["reveal-row", "1"]], "the opening sheet and first instruction must both stay opaque");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await freeze.evaluate(node => node.remove());
    await click("#applyWording");
    assert.match(await page.locator("#copyChoices li").first().textContent(), /【一覧】をクリック/);
    await click("#applyWording");
    await click("#showOmitted");
    assert.equal(await page.locator("#copyChoices li:visible").count(), 9);
    await click('#copyChoices input[value="step-3"]');
    assert.equal(await page.locator("#copyCount").textContent(), "9件中8件を残す");
    assert.doesNotMatch(await page.locator("#copyChoices li").nth(3).textContent(), /下にスクロール/);
    await click('#copyChoices input[value="step-3"]');
    await click('#copyChoices input[value="step-8"]');
    assert.doesNotMatch(await page.locator("#copyChoices li").last().textContent(), /登録/);
    await click('#copyChoices input[value="step-8"]');
    await click("#showOmitted");
    await page.setViewportSize({ width: 320, height: 640 });
    assert.equal(await page.locator("#saveCopy").evaluate((node) => {
      const r = node.getBoundingClientRect();
      return r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && r.height >= 44;
    }), true);
    await click("#saveCopy");
    await page.locator("#openCopy").waitFor();
    assert.equal(await page.locator("#openCopy").textContent(), "下書きを開く");
    assert.equal(await page.locator("#copyDialog").getAttribute("aria-describedby"), "copySummary copyNext");
    assert.equal(await page.locator("#copySummary strong").innerText(), "7手順");
    assert.match(await page.locator("#copyNext").innerText(), /画像7枚を「原寸」[\s\S]*選ぶ項目名1件と最後の確認点[\s\S]*手順右上の「…」/);
    const all = await read();
    assert.deepEqual(all.find((value) => value.id === id), before);
    const copy = all.find((value) => value.id !== id);
    assert.equal(copy.steps.length, 7);
    assert.equal(copy.screenshots.length, 7);
    assert.equal(copy.steps[0].instruction, "「一覧」をクリックします。");
    assert.match(copy.steps[1].instruction, /「状態」で項目を選びます。\n見つからない場合/);
    assert.equal(copy.screenshots[2].masks.length, 1, "even an intermediate screen with a mask stays selected");
    assert.equal(copy.steps[3].instruction, before.steps[5].instruction);
    assert.equal(copy.steps.at(-1).instruction, "「登録」をクリックした後の画面を確認します。");
    assert.equal(copy.steps.every((step) => step.privacyReview.reviewRequired), true);
  });
});

async function assertVisibleSelectionAfterEscape(page, field, { multiline = false } = {}) {
  const selection = () => field.evaluate(input => ({
    range: [input.selectionStart, input.selectionEnd, input.selectionDirection],
    offset: input.tagName === "TEXTAREA" ? input.scrollTop : input.scrollLeft, focused: input === document.activeElement
  }));
  await field.fill(multiline ? Array(12).fill("一覧で予約を確認").join("\n") : "一覧で明日の予約を確認".repeat(5));
  await field.press(multiline ? "Control+End" : "End");
  await field.press("Shift+ArrowLeft");
  await field.press("Shift+ArrowLeft");
  const before = await selection();
  assert.ok(before.focused && before.offset > 10 && before.range[1] > before.range[0]);
  for (const keep of ["Escape", "Enter", "click"]) {
    await page.keyboard.press("Escape");
    const button = page.locator("#keepText:focus");
    await button.waitFor();
    if (keep === "click") await button.click();
    else if (keep === "Enter") {
      await page.keyboard.down("Enter");
      await page.keyboard.down("Enter");
      await page.keyboard.up("Enter");
    } else await page.keyboard.press(keep);
    await page.locator("#discardPrompt").waitFor({ state: "hidden" });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.deepEqual(await selection(), before, keep + " must keep the selected characters visible");
  }
  const value = await field.inputValue();
  await page.keyboard.insertText("再確認");
  assert.equal(await field.inputValue(), value.slice(0, before.range[0]) + "再確認" + value.slice(before.range[1]));
}

test("guided copy uses only author-entered option names for known selection instructions", { timeout: 45_000 }, async () => {
  await withLocalReader(16, async (page, id) => {
    const read = () => page.evaluate(async () => (await import("/storage/draft-store.js")).draftStore.list());
    await page.evaluate(async (draftId) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(draftId);
      const fieldNames = ["状態", "ステータス", "カテゴリ", "カテゴリー", "種類", "並び順", "表示件数"];
      const instructions = [
        "画面を下へスクロールする", ...fieldNames.map((name) => "「" + name + "」で項目を選びます。"),
        "選択欄から項目を選ぶ", "画面を上へスクロールする", "「独自の欄」で項目を選びます。",
        "「状態」で項目を選びます。\n手動の補足", "「状態」で「保留」を選びます。", "保護された入力欄に入力する",
        "選択欄から項目を選ぶ ", "「状態」で項目を選びます。"
      ];
      draft.steps.forEach((step, index) => {
        const kind = index === 0 || index === 9 ? "scroll" : index === 15 ? "click" : "input";
        Object.assign(step, { kind, instruction: instructions[index], at: index * 500,
          imageState: { status: "protected", version: 1 }, privacyReview: { reviewRequired: true } });
        draft.screenshots[index].masks = [];
        draft.screenshots[index].privacyReview = { reviewRequired: true };
      });
      await draftStore.put(draft);
    }, id);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.reload();
    const [original] = await read();
    const click = (selector) => page.locator(selector).click();
    const options = page.locator("#copyChoices :is(input[type=text],textarea)");
    const state = options.first();
    const caption = (index) => page.locator("#copyChoices li").nth(index).locator("label > span").first().textContent();
    await click("#quickCopyCompact");
    assert.equal(await options.count(), 8);
    assert.deepEqual(await options.evaluateAll((inputs) => inputs.map((el) => el.value)), Array(8).fill(""));
    assert.match(await state.getAttribute("aria-label"), /「状態」で選ぶ項目名/);
    assert.equal(await state.getAttribute("placeholder"), "選んだ項目の名前");
    assert.match(await page.locator(".copy-option small").first().textContent(), /個人情報/);
    await state.fill("取り消す例");
    await click("#cancelCopy");
    await page.locator("#keepText:focus").waitFor();
    await page.keyboard.press("Enter");
    await page.locator("#discardPrompt").waitFor({ state: "hidden" });
    assert.equal(await state.inputValue(), "取り消す例");
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Escape");
      await page.locator("#keepText:focus").waitFor();
      await page.keyboard.press("Escape");
      assert.equal(await page.locator("#copyDialog[open]").count(), 1, "copy text after Escape #" + (i + 1));
      assert.equal(await state.inputValue(), "取り消す例");
    }
    await assertVisibleSelectionAfterEscape(page, state);
    // Closing and opening the short layout switches the scrolling container
    // between the choices and the whole form while the field still has focus.
    const tail = options.last();
    await page.setViewportSize({ width: 390, height: 844 });
    await tail.fill("内容を確認したら一覧の通知と予約の状態を照合します。");
    await tail.press("End");
    await tail.press("Shift+ArrowLeft");
    const range = () => tail.evaluate(el => [el.selectionStart, el.selectionEnd, el.selectionDirection, el.value]);
    const expected = await range();
    for (const [width, height] of [[390, 480], [320, 310], [320, 640]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.ok(await tail.evaluate(el => {
        const box = el.getBoundingClientRect();
        return el === document.activeElement && [box.top + 2, box.bottom - 2].every(y =>
          document.elementFromPoint(box.left + box.width / 2, y) === el);
      }), width + "x" + height + " must keep the active option visible before the next keystroke");
      assert.deepEqual(await range(), expected);
    }
    await click("#cancelCopy");
    await click("#discardText");
    await page.locator("#copyDialog").waitFor({ state: "hidden" });
    await click("#quickCopyCompact");
    assert.equal(await state.inputValue(), "");
    assert.deepEqual(await read(), [original]);
    const session = await page.context().newCDPSession(page);
    try {
      await state.focus();
      // A field's current value alone does not indicate an active composition.
      // Observe a real composing input after the editor has handled it and
      // exercise both commands in that same turn, before any native commit.
      await state.evaluate(input => {
        const preview = () => input.closest("li").querySelector("label > span").textContent;
        const form = document.getElementById("copyForm");
        let active = false;
        input.addEventListener("compositionstart", () => { active = true; }, { once:true });
        input.addEventListener("compositionend", () => { active = false; }, { once:true });
        input.addEventListener("input", event => {
          if (!event.isComposing || input.value !== "かりよやく" || window.copyImeCheck) return;
          const before = preview();
          document.getElementById("applyWording").dispatchEvent(new Event("change", { bubbles:true }));
          const after = preview();
          const prevented = !form.dispatchEvent(new Event("submit", { cancelable:true, bubbles:true }));
          window.copyImeCheck = { before, after, active, focused: document.activeElement === input, prevented,
            count: document.getElementById("copyFilled").textContent };
        });
      });
      await session.send("Input.imeSetComposition", { text: "かりよやく", selectionStart: 5, selectionEnd: 5 });
      await page.waitForFunction(() => !!window.copyImeCheck);
      const sample = await page.evaluate(() => window.copyImeCheck);
      assert.ok(sample.active && sample.focused && sample.prevented, "変換中の入力欄で提出を止める");
      assert.equal(sample.count, "任意欄 0 / 8 記入", "do not count a composing field");
      assert.doesNotMatch(sample.before, /かりよやく/);
      assert.doesNotMatch(sample.after, /かりよやく/);
      assert.equal(await state.inputValue(), "かりよやく");
      assert.doesNotMatch(await caption(1), /かりよやく/);
      assert.deepEqual(await read(), [original], "変換中の提出で未確定の候補を下書きにしない");
      await session.send("Input.insertText", { text: "仮予約" });
      await page.waitForFunction(() => document.activeElement?.value === "仮予約");
    } finally {
      await session.detach();
    }
    await state.press("Enter");
    assert.equal(await state.evaluate((el) => el === document.activeElement), true);
    assert.match(await caption(1), /「状態」で「仮予約」を選びます。見つからない場合は下にスクロール/);
    assert.equal(await page.locator("#copyFilled").innerText(), "任意欄 1 / 8 記入");
    await state.fill("「仮予約」");
    assert.match(await caption(1), /「状態」で「仮予約」を選びます。/);
    await state.fill("仮予約");
    await options.nth(1).fill("この項目名は折り返して複数行に表示されます".repeat(2));
    assert.equal(await options.nth(1).evaluate((input) => {
      const r = input.getBoundingClientRect();
      return [r.top + 1, r.bottom - 1].every((y) => document.elementFromPoint(r.x + r.width / 2, y) === input);
    }), true, "the entire field stays visible as the preview wraps");
    await options.nth(1).fill("確定");
    await options.nth(2).fill("　 ");
    assert.equal(await caption(3), "3. 「カテゴリ」で項目を選びます。");
    await options.last().fill("例<青>");
    assert.equal(await caption(8), "8. 選択欄で「例<青>」を選びます。");
    const check = page.locator('#copyChoices input[value="step-2"]');
    await check.uncheck();
    assert.equal(await state.isVisible(), false);
    assert.doesNotMatch(await caption(1), /仮予約/);
    await check.check();
    assert.equal(await state.inputValue(), "仮予約");
    await click("#applyWording");
    assert.match(await caption(1), /「状態」で「仮予約」を選ぶ見つからない場合は下にスクロールする/);
    assert.equal(await caption(8), "8. 選択欄で「例<青>」を選ぶ");
    await click("#applyWording");
    await click("#showOmitted");
    await click('#copyChoices input[value="step-1"]');
    assert.doesNotMatch(await caption(1), /スクロール/);
    await click('#copyChoices input[value="step-1"]');
    await click("#saveCopy");
    await page.locator("#openCopy").waitFor();
    const all = await read();
    assert.deepEqual(all.find((entry) => entry.id === id), original);
    const copy = all.find((entry) => entry.id !== id);
    assert.equal(copy.steps[0].instruction, "「状態」で「仮予約」を選びます。\n見つからない場合は下にスクロールしてください。");
    assert.equal(copy.steps[1].instruction, "「ステータス」で「確定」を選びます。");
    assert.equal(copy.steps[7].instruction, "選択欄で「例<青>」を選びます。");
    assert.equal(copy.steps[8].instruction, "画面を上にスクロールします。", "keep the scroll step when the next instruction is not a recorder template");
    assert.deepEqual(copy.steps.slice(9).map((step) => step.instruction), original.steps.slice(10).map((step) => step.instruction));
    assert.doesNotMatch(JSON.stringify(copy), /取り消す例|かりよやく/);
    await click("#closeCopy");
    await click("#quickCopyCompact");
    assert.equal(await state.inputValue(), "");
    await state.fill("空き");
    await options.nth(1).fill("選択から外した例");
    await click('#copyChoices input[value="step-3"]');
    await click("#applyWording");
    await click("#saveCopy");
    await page.locator("#openCopy").waitFor();
    const plain = (await read()).find((entry) => entry.id !== id && entry.id !== copy.id);
    assert.equal(plain.steps[0].instruction, "「状態」で「空き」を選ぶ\n見つからない場合は下にスクロールする");
    assert.equal(plain.steps[6].instruction, "選択欄から項目を選ぶ");
    assert.doesNotMatch(JSON.stringify(plain), /選択から外した例|仮予約/);
    await click("#closeCopy");
    await click(".description-details summary");
    await click("#copyDraft");
    assert.equal(await options.count(), 0);
    assert.ok(await page.locator("#copyJump").isHidden());
  });
});

test("guided copy and writing review keep the selected final check in view with a missing image", { timeout: 30_000 }, async () => {
  await withLocalReader(4, async (page, id) => {
    await page.evaluate(async key => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(key);
      const steps = [
        ["input", "「状態」で項目を選びます。"], ["scroll", "画面を下へスクロールする"],
        ["click", "【登録】をクリック"], ["navigation", "次のページへ移動する"]
      ];
      steps.forEach(([kind, instruction], i) => {
        Object.assign(draft.steps[i], { kind, instruction, at: i * 1000, imageState: { status: "protected", version: 1 } });
        draft.screenshots[i].masks = [];
        draft.screenshots[i].privacyReview = { reviewRequired: true };
      });
      draft.screenshots.shift();
      await draftStore.put(draft);
    }, id);
    await page.reload();
    // Model the small body text found on extension pages. A numeric variant
    // may prevent the computed font shorthand from serializing.
    await page.addStyleTag({ content: "body { font-size: 12px; font-variant-numeric: tabular-nums }" });
    // Combine hard breaks and long wrapping text. A probe using the inherited
    // page font can miss the last lines even when every explicit break fits.
    const notice = "更新の通知と予約名の横の「確定」を確認します。\n\n" +
      "片方でも欠けたら再更新せず、一覧を「確定」で絞り、日時・顧客・担当者を照合します。一致する予約が1件なら終了。該当なし・複数・判断できない場合は担当者に確認します。";
    const resizeWithSelection = async result => {
      // With a backwards selection the active end is the first selected
      // character. Keep it visible without scrolling to the opposite end.
      const extraLines = 8;
      const long = notice + "\n照合".repeat(extraLines);
      await result.fill(long);
      await result.evaluate((input, index) => {
        input.setSelectionRange(index, input.value.length, "backward");
        input.scrollTop = 0;
      }, notice.length - 1);
      await page.setViewportSize({ width: 320, height: 320 });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.ok(await result.evaluate((input, { index, extraLines }) => {
        const line = parseFloat(getComputedStyle(input).lineHeight);
        const bottom = input.scrollHeight - extraLines * line;
        return input === document.activeElement && input.selectionDirection === "backward" &&
          input.selectionStart === index && input.selectionEnd === input.value.length &&
          input.scrollTop <= bottom - line && bottom <= input.scrollTop + input.clientHeight + 1;
      }, { index: notice.length - 1, extraLines }), "the first character of a backwards selection stays visible");
      await page.setViewportSize({ width: 1366, height: 768 });


      await result.fill(notice);
      await result.press("Control+End");
      await result.press("Shift+ArrowLeft");
      for (const [width, height] of [[390, 844], [390, 640], [320, 622], [416, 320], [320, 320], [334, 320], [683, 384], [1024, 700]]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.ok(await result.evaluate(input => {
          const r = input.getBoundingClientRect();
          const label = input.closest(".copy-prompt")?.querySelector("span") || input.labels[0];
          const rect = label.getBoundingClientRect();
          // Reserve room for the step caption when the browser brings the field into view.
          const style = getComputedStyle(input);
          return parseFloat(style.scrollMarginBlockStart) >= 44 && parseFloat(style.fontSize) >= 16 &&
            label.contains(document.elementFromPoint(rect.left + 4, rect.top + 3)) &&
            document.activeElement === input && input.selectionStart === input.value.length - 1 &&
            input.selectionEnd === input.value.length && input.scrollTop + input.clientHeight >= input.scrollHeight - 12 &&
            [r.top + 2, r.bottom - 2].every(y => document.elementFromPoint(r.left + r.width / 2, y) === input);
        }), width + "x" + height + " keeps the prompt, selection and both edges of the control in view");
      }
    };
    await page.locator("#quickCopy").click();
    const result = page.locator("#copyChoices textarea");
    await resizeWithSelection(result);
    const missing = page.getByRole("button", { name: "画像なし1件を確認" });
    const save = page.locator("#saveCopy");
    assert.ok(await save.isDisabled() && await save.isHidden());
    await page.setViewportSize({ width: 320, height: 320 });
    await missing.focus();
    await page.keyboard.down("Enter");
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    await page.locator("#copyMissingHint:focus").waitFor();
    assert.ok(await page.locator("#copyMissing").evaluate(note => {
      const r = note.getBoundingClientRect(), area = document.getElementById("copyFields").getBoundingClientRect();
      return r.top >= area.top - 1 && r.bottom <= area.bottom + 1;
    }));
    assert.equal(await page.locator("#copyWithoutMissing").isChecked(), false);
    assert.equal(await result.inputValue(), notice);
    await page.locator("#copyWithoutMissing").check();
    assert.ok(await missing.isHidden() && await save.isVisible() && await save.isEnabled());
    await page.locator("#cancelCopy").click();
    await page.locator("#discardText").click();
    await page.locator("#copyDialog").waitFor({ state: "hidden" });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.locator("#editWording").click();
    // Model a reserved scrollbar and a hint that wraps on other desktop fonts.
    await page.addStyleTag({ content: "@media (width:334px){ #writingList{border-inline-end:16px solid transparent} #writingHint{max-width:20em} }" });
    await resizeWithSelection(page.locator("#writingFields textarea"));
  });
});

test("guided copy can name anonymous actions while inspecting the original image", { timeout: 35_000 }, async () => {
  await withLocalReader(12, async (page, id) => {
    const read = () => page.evaluate(async () => (await import("/storage/draft-store.js")).draftStore.list());
    await page.evaluate(async draftId => {
      const { draftStore } = await import("/storage/draft-store.js");
      const source = await draftStore.get(draftId);
      const lines = [
        "画面を下へスクロールする", "リンクを操作する", "ボタンを操作する", "メニューを操作する", "操作対象を操作する",
        "リンクを操作する\n担当者の追記", "リンクを操作する", "【予約】をクリック", "保護された入力欄を操作する",
        "リンクを操作する", "対象のリンクを開きます。", "次のページへ移動する"
      ];
      source.steps.forEach((step, i) => {
        Object.assign(step, {
          at: i * 100, instruction: lines[i], kind: i === 0 ? "scroll" : i === 6 ? "input" : i === 11 ? "navigation" : "click",
          imageState: { status: "protected", version: 1 }, privacyReview: { reviewRequired: true }
        });
        if (i === 9) delete step.at;
        source.screenshots[i].privacyReview = { reviewRequired: true };
        source.screenshots[i].masks = [];
      });
      await draftStore.put(source);
    }, id);
    await page.setViewportSize({ width: 320, height: 480 });
    await page.reload();
    const [original] = await read();
    const click = selector => page.locator(selector).click();
    await click("#quickCopyCompact");
    const fields = page.locator("#copyChoices :is(input[type=text],textarea)");
    const link = fields.first();
    const jump = page.locator("#copyJump");
    const caption = page.locator("#copyChoices li").nth(1).locator("label > span").first();
    assert.equal(await fields.count(), 5);
    assert.deepEqual(await fields.evaluateAll(nodes => nodes.map(n => n.value)), Array(5).fill(""));
    assert.equal(await jump.innerText(), "入力欄へ（全5件）");
    await jump.click();
    assert.ok(await fields.evaluateAll(nodes => nodes.every(el => {
      const visible = el.closest("label").querySelector("span").firstChild.textContent;
      return el.getAttribute("aria-label").includes(visible);
    })), "speech input can identify a field by its visible label");
    assert.equal(await link.getAttribute("aria-label"), "手順1 リンクの名前（任意）");
    assert.equal(await link.getAttribute("maxlength"), "64");
    assert.equal(await link.getAttribute("autocomplete"), "off");
    await page.locator(".copy-prompt button").first().click();
    await page.locator("#zoomHeading").waitFor();
    assert.match(await page.locator("#zoomHeading").textContent(), /手順 1.*リンクの名前/);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Tab");
    assert.ok(await link.evaluate(el => document.activeElement === el));
    await link.fill(" 初回カウンセリング ");
    assert.match(await caption.textContent(), /「初回カウンセリング」を開きます。見つからない場合は下にスクロール/);
    await click("#applyWording");
    assert.match(await caption.textContent(), /「初回カウンセリング」を開く見つからない場合は下にスクロールする/);
    await click("#showOmitted");
    await click('#copyChoices input[value="step-1"]');
    assert.equal(await link.getAttribute("aria-label"), "手順2 リンクの名前（任意）");
    assert.doesNotMatch(await caption.textContent(), /スクロール/);
    await click('#copyChoices input[value="step-1"]');
    await click("#applyWording");
    await fields.nth(1).fill("「確認」");
    await fields.nth(2).fill("対象<例>");
    await fields.nth(3).fill("残さない名前");
    await click('#copyChoices input[value="step-5"]');
    assert.equal(await jump.innerText(), "入力欄へ（全4件）");
    await jump.click();
    assert.ok(await fields.last().evaluate(el => document.activeElement === el));
    const result = fields.last();
    const note = "通知と「確定」を確認します。\n\n不明なら再更新しません。";
    await result.fill(note);
    assert.equal(await page.locator("#copyChoices li em").last().textContent(), note);
    assert.ok(await result.evaluate(el => el.scrollHeight <= el.clientHeight + 1 && el.maxLength === 160));
    await result.press("End");
    await result.press("Shift+ArrowLeft");
    const selection = () => result.evaluate(el => [el.selectionStart, el.selectionEnd, el.selectionDirection]);
    const savedSelection = await selection();
    for (const [width, height] of [[390, 844], [390, 480], [320, 310], [320, 640]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.ok(await result.evaluate(el => {
        const r = el.getBoundingClientRect();
        return el === document.activeElement && [r.top + 2, r.bottom - 2].every(y =>
          document.elementFromPoint(r.left + r.width / 2, y) === el);
      }), width + "x" + height + " shows the selected result field");
      assert.deepEqual(await selection(), savedSelection);
    }
    await click("#saveCopy");
    await page.locator("#openCopy").waitFor();
    const all = await read();
    assert.deepEqual(all.find(entry => entry.id === id), original);
    const copy = all.find(entry => entry.id !== id);
    assert.deepEqual(copy.steps.slice(0, 3).map(s => s.instruction), [
      "「初回カウンセリング」を開きます。\n見つからない場合は下にスクロールしてください。",
      "「確認」を押します。", "「対象<例>」を開きます。"
    ]);
    assert.equal(copy.steps[3].instruction, original.steps[5].instruction);
    assert.ok(copy.steps.every(s => s.privacyReview.reviewRequired));
    assert.ok(copy.steps.at(-1).instruction.endsWith("\n" + note));
    assert.doesNotMatch(JSON.stringify(copy), /残さない名前/);
    assert.equal(JSON.stringify(copy).split("初回カウンセリング").length, 2);
    await click("#closeCopy");
    await click("#quickCopyCompact");
    assert.equal(await link.inputValue(), "");
  });
});

test("copying selected steps keeps the original and never reuses its cloud destination or excluded images", { timeout: 35_000 }, async () => {
  await withLocalReader(5, async (page, id) => {
    const click = (selector) => page.locator(selector).click();
    const read = () => page.evaluate(async () => (await import("/storage/draft-store.js")).draftStore.list());
    await page.evaluate(async (draftId) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(draftId);
      draft.steps.forEach((step, i) => {
        step.kind = ["click", "navigation", "scroll", "input", "navigation"][i];
        step.at = i * 500;
        step.privateTestValue = "should-not-be-copied";
      });
      draft.screenshots[0].privacyReview = { reviewRequired: true, reasonCodes: ["manual_image_review"] };
      draft.steps[0].privacyReview = draft.screenshots[0].privacyReview;
      draft.cloudRef = { manualId: "not-a-destination" };
      draft.liveHandoff = { id: "test" };
      draft.steps[3].screenshotId = draft.steps[0].screenshotId;
      await draftStore.put(draft);
    }, id);
    await page.reload();
    await page.locator("#steps li").first().waitFor();
    const [original] = await read();
    await click(".description-details summary");
    await click("#copyDraft");
    await click("#copyNone");
    assert.equal(await page.locator("#saveCopy").isDisabled(), true);
    await click("#copyMain");
    assert.equal(await page.locator("#copyCount").textContent(), "3 / 5手順");
    await page.locator("#copyName").fill("練習用の抜粋");
    await page.setViewportSize({ width: 320, height: 640 });
    assert.equal(await page.locator("#copyDialog").evaluate((node) => node.scrollWidth <= node.clientWidth), true);
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      const add = draftStore.add;
      draftStore.add = async (value) => {
        draftStore.add = add;
        throw new Error("synthetic quota");
      };
    });
    await click("#saveCopy");
    await page.locator("#copyError").waitFor();
    assert.deepEqual(await read(), [original]);
    assert.equal(await page.locator("#copyChoices input:checked").count(), 3);
    await click("#saveCopy");
    await page.locator("#openCopy").waitFor();
    const all = await read();
    assert.equal(all.length, 2);
    assert.deepEqual(all.find((entry) => entry.id === id), original);
    const copy = all.find((entry) => entry.id !== id);
    assert.equal(copy.title, "練習用の抜粋");
    assert.deepEqual(copy.steps.map((step) => step.order), [1,2,3]);
    assert.deepEqual(copy.steps.map((step) => step.instruction), ["手順 1", "手順 4", "手順 5"]);
    assert.equal(copy.cloudRef, undefined);
    assert.equal(copy.liveHandoff, undefined);
    assert.equal(JSON.stringify(copy).includes("should-not-be-copied"), false);
    assert.equal(copy.screenshots.length, 2);
    assert.notEqual(copy.screenshots[0].id, original.screenshots[0].id);
    assert.deepEqual(copy.screenshots[0].masks, original.screenshots[0].masks);
    assert.equal(copy.steps[0].screenshotId, copy.steps[1].screenshotId);
    assert.equal(copy.screenshots[0].privacyReview.reviewRequired, true);
    const popup = page.waitForEvent("popup");
    await click("#openCopy");
    const next = await popup;
    await next.locator("#steps li").first().waitFor();
    assert.equal(await next.locator("#title").inputValue(), copy.title);
    assert.equal(await next.locator("#steps li").count(), 3);
    await next.locator("[data-confirm-image]").waitFor();
  });
});

test("editing from preview reveals the focused instruction in short workspaces", { timeout: 30_000 }, async () => {
  await withLocalReader(4, async (page) => {
    for (const [width, height] of [[844,390],[1366,330],[683,384],[320,480],[1280,780]]) {
      await page.setViewportSize({ width, height });
      await page.locator("#previewManual").click();
      await page.locator("#editFromPreview").press("Enter");
      const field = page.locator("#detail textarea:focus");
      await field.waitFor();
      assert.equal(await field.evaluate((node) => {
        const r = node.getBoundingClientRect();
        return [r.top + 5, r.bottom - 5].every((y) => document.elementFromPoint(r.left + 16, y) === node);
      }), true, width + "×" + height + " keeps the instruction above the bottom toolbar");
    }
    await page.setViewportSize({ width: 390, height: 640 });
    const entry = page.locator("#detail textarea");
    const previous = await entry.inputValue();
    await entry.fill("操作文を修正");
    await page.locator("#saveState[data-state=saved]").waitFor();
    await page.locator("#openNavigation").click();
    await page.locator("#undo").press("Enter");
    await page.locator("#saveState[data-state=saved]").waitFor();
    assert.equal(await entry.inputValue(), previous);
    assert.equal(await page.locator("#stepNavigation :focus").count(), 1, "undo must not move focus behind the open drawer");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#openNavigation:focus").count(), 1);
  });
});

async function prepareShortReview(page, id) {
  await page.evaluate(async (id) => {
    const { draftStore } = await import("/storage/draft-store.js");
    const draft = await draftStore.get(id);
    draft.steps.forEach((step, i) => {
      step.kind = i % 2 ? "navigation" : "click";
      step.instruction = i % 2 ? "次のページへ移動する" : "【一覧を絞り込んで予約内容を確認】をクリック";
      step.at = 1000 + i * 400;
      step.imageState = { status: "protected", version: 1 };
      step.privacyReview = { reviewRequired: true };
      const shot = draft.screenshots[i];
      shot.masks = [];
      shot.privacyReview = { reviewRequired: true, reasonCodes: ["manual_image_review"] };
      if (!i) shot.annotations = [{ id: "target", type: "rectangle", x: .1, y: .2, width: .15, height: .1, color: "#E20000", strokeWidth: 3 }];
    });
    await draftStore.put(draft);
  }, id);
  await page.reload();
  await page.locator("#detail [data-confirm-next]:enabled").waitFor();
}

test("a click without a frame offers a safe correction or an explicit review, never an invented target", { timeout: 35_000 }, async () => {
  await withLocalReader(5, async (page, id) => {
    await prepareShortReview(page, id);
    const help = page.locator(".review-frame-help");
    const confirm = page.locator("#detail [data-confirm-image]");
    const canvas = page.locator("#detail canvas");
    assert.equal(await help.count(), 0, "the first click already has a rectangle");
    await selectStep(page, "step-2");
    assert.equal(await help.count(), 0, "a navigation image only needs a visual check");
    await selectStep(page, "step-3");
    await page.locator("#detail [data-confirm-image]:enabled").waitFor();
    assert.match(await page.locator("#review-context").innerText(), /操作枠なし/);
    assert.match(await page.locator(".review-frame-check").innerText(), /再操作せず.*照合/);
    assert.match(await help.innerText(), /操作を繰り返さず.*差し替え/);
    for (const control of [canvas, confirm, page.locator("#detail [data-confirm-next]")]) {
      assert.equal(await control.getAttribute("aria-describedby"), "review-context review-frame-hint");
    }
    const saved = await readScreenshot(page, id, "image-3");
    for (const [width, height] of [[320, 480], [320, 568], [416, 320], [480, 320], [1366, 768]]) {
      await page.setViewportSize({ width, height });
      await selectStep(page, "step-2");
      await selectStep(page, "step-3");
      await page.locator("#detail [data-confirm-image]:enabled").waitFor();
      for (const selector of [".review-frame-check", "[data-review-guidance]", "[data-inspect-natural]", "[data-confirm-next]"]) {
        const visible = await page.locator(selector).evaluate(node => {
          const r = node.getBoundingClientRect();
          return [r.top + 3, r.bottom - 3].every(y => node.contains(document.elementFromPoint(r.left + r.width / 2, y)));
        });
        assert.equal(visible, true, selector + " at " + width + "×" + height);
      }
      for (const control of await help.locator("button").all()) {
        await control.scrollIntoViewIfNeeded();
        const box = await control.boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= width + 1);
      }
    }
    await help.getByRole("button", { name: "画像の差し替えへ" }).press("Enter");
    await page.locator(".image-file-actions[open] button:focus").waitFor();
    assert.deepEqual(await readScreenshot(page, id, "image-3"), saved);
    await help.getByRole("button", { name: "枠を追加" }).press("Enter");
    await page.locator("#imageEditorDialog[open]").waitFor();
    await dragCanvas(page, page.locator("#imageEditorCanvas"), .2, .25, .4, .45);
    await page.locator("[data-editor-save]").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    await page.locator("#detail [data-confirm-image]:enabled").waitFor();
    assert.equal(await help.count(), 0);
    const marked = await readScreenshot(page, id, "image-3");
    assert.deepEqual(marked.annotations.map(item => item.type), ["rectangle"]);
    assert.equal(marked.privacyReview.reviewRequired, true);
    await selectStep(page, "step-5");
    await help.waitFor();
    await confirm.click();
    await help.waitFor({ state: "detached" });
    assert.equal(await canvas.getAttribute("aria-describedby"), null);
    const kept = await readScreenshot(page, id, "image-5");
    assert.deepEqual(kept.annotations || [], []);
    assert.equal(kept.privacyReview.reviewRequired, false);
    await page.locator("#undo").click();
    await help.waitFor();
    assert.equal((await readScreenshot(page, id, "image-5")).privacyReview.reviewRequired, true);
    await openStepMenu(page, "step-5");
    await page.locator(".step-controls").getByRole("button", { name: "複製", exact: true }).click();
    assert.match(await help.innerText(), /同じ画像を使う手順すべて/);
  });
});

test("reviewed clicks without frames remain discoverable before output without blocking or adding a target", { timeout: 40_000 }, async () => {
  await withLocalReader(5, async (page, id) => {
    await prepareShortReview(page, id);
    await page.locator("#share").click();
    const guide = page.locator("#outputFrames");
    assert.equal(await guide.isVisible(), false, "required image reviews come first");
    await page.locator("#cancelOutput").click();
    for (let n = 1; n <= 5; n++) {
      await selectStep(page, "step-" + n);
      const confirm = page.locator("#detail [data-confirm-image]:enabled");
      await confirm.waitFor();
      if (n === 3) assert.match(await page.locator("#review-frame-hint").innerText(), /処理中.*枠.*付けません.*操作を繰り返さず.*差し替え/);
      await confirm.press("Enter");
      await page.locator("#detail [data-confirm-image]").waitFor({ state: "detached" });
    }
    const kept = await readScreenshot(page, id, "image-5");
    assert.deepEqual(kept.annotations || [], []);
    await page.reload();
    await page.locator("#reviewDone").waitFor();
    const flags = page.locator("#steps button:has(.step-unframed:visible)");
    assert.deepEqual(await flags.evaluateAll(nodes => nodes.map(el => el.dataset.stepId)), ["step-3", "step-5"]);
    for (const [width, height, action] of [[1366, 768, "share"], [320, 480, "exportPdf"], [480, 320, "exportWord"], [390, 844, "exportPowerPoint"]]) {
      await page.setViewportSize({ width, height });
      if (action !== "share") await page.locator(".header-office-actions summary").click();
      await page.locator("#" + action).click();
      await guide.waitFor();
      assert.match(await guide.innerText(), /操作枠なし.*2/);
      assert.match(await guide.innerText(), /練習/);
      assert.equal(await guide.getByRole("button").count(), 2);
      await page.locator(action === "share" ? "#startShare:enabled" : "#startRegistration:enabled").waitFor();
      assert.ok(await guide.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      const go = guide.getByRole("button", { name: "手順5を確認", exact: true });
      await go.press("Enter");
      await page.locator("#outputGate").waitFor({ state: "hidden" });
      const note = page.locator("#detail .frame-advice[open] summary:focus");
      await note.waitFor();
      assert.match(await note.innerText(), /操作枠なし/);
      assert.equal(await page.locator("#steps [aria-current=step]").getAttribute("data-step-id"), "step-5");
      assert.ok(await note.evaluate(el => {
        const box = el.getBoundingClientRect();
        return box.height >= 44 && box.left >= 0 && box.right <= innerWidth + 1 &&
          el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
      }), "the selected step and its warning are visible at " + width);
      const fix = page.locator(".frame-advice .frame-tools button:enabled");
      await fix.nth(1).waitFor();
      assert.ok(await fix.evaluateAll(buttons => buttons.every(el => {
        const rect = el.getBoundingClientRect();
        return rect.height >= 44 && el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      })), "both correction controls are reachable at " + width);
      assert.equal(await page.locator(".header-actions details[open]").count(), 0);
      await page.locator("#resumeOutput:enabled").press("Enter");
      await guide.waitFor();
      await page.locator("#cancelOutput").click();
    }
    assert.deepEqual(await readScreenshot(page, id, "image-5"), kept);
    await page.setViewportSize({ width: 1366, height: 850 });
    const summary = page.locator(".frame-advice:not([open]) summary");
    if (await summary.isVisible()) await summary.press("Enter");
    await page.locator(".frame-advice").getByRole("button", { name: "枠を追加" }).click();
    await page.locator("#imageEditorDialog[open]").waitFor();
    await dragCanvas(page, page.locator("#imageEditorCanvas"), .2, .25, .4, .45);
    await page.locator("[data-editor-save]").click();
    await page.locator("#detail [data-confirm-image]:enabled").click();
    await page.locator("#detail [data-confirm-image]").waitFor({ state: "detached" });
    assert.equal(await flags.count(), 1);
    await page.locator("#share").click();
    await guide.getByRole("button", { name: "手順3を確認", exact: true }).waitFor();
    assert.equal(await guide.getByRole("button").count(), 1);
  });
});

test("the last navigation suggests a completion cue without adding the example to the draft", { timeout: 20_000 }, async () => {
  await withLocalReader(4, async (page, id) => {
    await prepareShortReview(page, id);
    await selectStep(page, "step-2");
    const hint = page.locator("#result-instruction-hint");
    assert.equal(await hint.isVisible(), false);
    await selectStep(page, "step-4");
    assert.match(await hint.innerText(), /何を見れば完了/);
    const entry = page.locator("#stepInstruction");
    assert.equal(await entry.inputValue(), "次のページへ移動する");
    await entry.fill("通知とステータスを確認します。");
    assert.equal(await hint.isVisible(), false);
    await page.locator("#saveState[data-state=saved]").waitFor();
    const saved = await page.evaluate(async id => (await import("/storage/draft-store.js")).draftStore.get(id), id);
    assert.equal(saved.steps[3].instruction, "通知とステータスを確認します。");
    await page.locator("#undo").click();
    await hint.waitFor();
  });
});

test("a prepared legacy image is not labelled as reviewed in a proposal, progress or output", { timeout: 25_000 }, async () => {
  await withLocalReader(4, async (page, id) => {
    await prepareShortReview(page, id);
    await page.evaluate(async id => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      for (const i of [0, 2, 3]) {
        draft.steps[i].imageState.status = "ready";
        draft.steps[i].privacyReview.reviewRequired = false;
        draft.screenshots[i].privacyReview.reviewRequired = false;
      }
      delete draft.screenshots[2].privacyReview.reasonCodes;
      await draftStore.put(draft);
    }, id);
    await page.reload();
    await page.locator("#quickCopy").click();
    assert.equal(await page.locator("#copyChoices li").first().locator("label > small").innerText(), "確認済み");
    assert.equal(await page.locator("#copyChoices li").nth(2).locator("label > small").innerText(), "準備済み");
    await page.locator("#cancelCopy").click();
    assert.equal(await page.locator("#reviewCount").innerText(), "画像準備 3 / 4");
    assert.equal(await page.locator("#reviewProgress").getAttribute("aria-label"), "画像の準備状況");
    assert.ok(await page.locator("#reviewDone").isHidden());
    await page.locator("#steps li button").nth(2).click();
    assert.equal(await page.locator("#reviewPrivacy").innerText(), "確認案内を表示");
    await page.locator("#reviewPrivacy").click();
    assert.match(await page.locator("#privacyDetail").innerText(), /目視確認の記録がありません/);
    assert.doesNotMatch(await page.locator("#privacyDetail").innerText(), /置換済み/);
    await page.locator("#share").click();
    await page.locator("#outputIssues .begin-review").click();
    await page.locator("#step-step-2 [data-confirm-image]:enabled").click();
    await page.locator("#reviewDone").waitFor();
    assert.equal(await page.locator("#reviewDone").innerText(), "準備完了");
    await page.locator("#resumeOutput:enabled").click();
    await page.locator("#outputGate[open]").waitFor();
    assert.match(await page.locator("#outputSummary").innerText(), /画像4枚を準備済み/);
    const missing = page.locator("#outputIssues button");
    assert.match(await missing.innerText(), /手順3[\s\S]*目視確認の記録なし.*1枚/);
    await missing.press("Enter");
    await page.locator("#step-step-3 canvas:focus").waitFor();
    assert.match(await page.locator("#status").innerText(), /手順3.*目視確認の記録/);
    assert.equal(await page.locator("#detail [data-confirm-image]").count(), 0);
    await page.locator("#resumeOutput:enabled").click();
    await page.locator("#outputGate[open]").waitFor();
    assert.match(await missing.innerText(), /目視確認の記録なし/);
  });
});

test("optional review counts each prepared image once and returns to its first step", { timeout: 25_000 }, async () => {
  await withLocalReader(4, async (page, id) => {
    await page.evaluate(async id => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      for (const step of draft.steps) {
        step.imageState = { status: "ready", version: 1 };
        delete step.privacyReview;
      }
      draft.steps[3].screenshotId = draft.steps[1].screenshotId;
      draft.screenshots.forEach(shot => { delete shot.privacyReview; });
      draft.screenshots[0].privacyReview = { reviewRequired: false, reasonCodes: ["manual_image_review"] };
      await draftStore.put(draft);
    }, id);
    await page.reload();
    await page.locator("#share").click();
    await page.locator("#outputGate[open]").waitFor();
    await page.setViewportSize({ width: 320, height: 568 });
    assert.match(await page.locator("#outputSummary").innerText(), /画像3枚を準備済み/);
    assert.equal(await page.locator("#reviewCount").textContent(), "画像準備 3 / 3");
    const list = page.locator("#outputIssues");
    assert.match(await list.locator("summary").innerText(), /目視確認の記録なし.*2枚/);
    await list.locator("summary").click();
    assert.deepEqual(await list.locator("button").evaluateAll(rows => rows.map(row => row.firstChild.textContent)), ["手順2", "手順3"]);
    assert.equal(await list.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
    await list.locator("button").first().click();
    await page.locator("#step-step-2 canvas:focus").waitFor();
    assert.match(await page.locator("#resumeOutput").innerText(), /共有内容の確認に戻る/);
    const saved = await page.evaluate(async id => (await (await import("/storage/draft-store.js")).draftStore.get(id)).screenshots[1], id);
    assert.equal(saved.privacyReview, undefined);
  });
});

test("an early Tab follows the saved review and a second Tab keeps an explicit edit in place", { timeout: 30000 }, async () => {
  await withLocalReader(3, async (page, id) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await prepareShortReview(page, id);
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      const put = draftStore.put.bind(draftStore);
      draftStore.put = async (draft, ...rest) => {
        if (rest[0]?.viewOnly !== true) await new Promise(resolve => { window.finishReview = resolve; });
        return put(draft, ...rest);
      };
    });
    const start = async () => {
      await page.locator("[data-confirm-next]:enabled").press("Enter");
      await page.waitForFunction(() => typeof window.finishReview === "function");
      await page.keyboard.press("Tab");
      assert.equal(await page.locator(".review-saving:focus").count(), 1);
    };
    const finish = () => page.evaluate(() => { window.finishReview(); delete window.finishReview; });
    await start();
    await finish();
    await page.locator('#step-step-2 canvas[data-preview-rendered="true"]:focus').waitFor();
    assert.equal((await readScreenshot(page, id, "image-2")).privacyReview.reviewRequired, true);
    await start();
    await page.keyboard.press("Tab");
    assert.equal(await page.locator("#step-step-2 .image-edit-button:focus").count(), 1);
    await finish();
    await page.locator("#step-step-2 .next-review").waitFor();
    assert.equal(await page.locator("#step-step-2 .image-edit-button:focus").count(), 1);
    assert.equal(await page.locator("#step-step-2 canvas[aria-describedby]").count(), 0);
    assert.equal((await readScreenshot(page, id, "image-2")).privacyReview.reviewRequired, false);
    assert.equal((await readScreenshot(page, id, "image-3")).privacyReview.reviewRequired, true);
  });
});

test("one pointer gesture cannot confirm a second picture or use a different control underneath", { timeout: 30_000 }, async () => {
  await withLocalReader(3, async (page, id) => {
    await prepareShortReview(page, id);
    const press = (selector, time, clicks, x = 340) => page.locator(selector).evaluate((node, { time, clicks, x }) => {
      node.focus();
      const event = new PointerEvent("click", { bubbles: true, cancelable: true, detail: clicks,
        pointerType: "touch", clientX: x, clientY: 185 });
      // Keep the gesture interval deterministic even on a busy test machine.
      Object.defineProperty(event, "timeStamp", { value: time });
      return node.dispatchEvent(event);
    }, { time, clicks, x });
    const at = n => page.locator("#step-step-" + n + " canvas[data-preview-rendered=true]").waitFor();
    const count = () => page.locator("#reviewProgress").evaluate(node => node.value);
    await at(1);
    assert.equal(await press("[data-confirm-next]", 1000, 1), true);
    await at(2);
    assert.equal(await press("[data-confirm-next]", 1450, 2), false, "the browser classified the second click");
    assert.equal(await count(), 1);
    assert.equal((await readScreenshot(page, id, "image-2")).privacyReview.reviewRequired, true);
    assert.equal(await press("[data-confirm-next]", 1920, 1), true, "an independent press at the same point");
    await at(3);
    assert.equal(await press("[data-confirm-image]", 2100, 1, 344), false, "two nearby taps may each report a single click");
    assert.equal(await count(), 2);
    assert.equal((await readScreenshot(page, id, "image-3")).privacyReview.reviewRequired, true);
    await page.locator("[data-confirm-image]").press("Enter");
    await page.locator("#saveState[data-state=saved]").waitFor();
    assert.equal(await count(), 3);
    await page.keyboard.press("Control+z");
    await at(3);
    assert.equal(await press("[data-confirm-image]", 3100, 1), true);
    await page.locator("[data-confirm-image]").waitFor({ state: "detached" });
    const plus = '.zoom-controls [aria-label="表示を拡大"]';
    assert.equal(await press(plus, 3300, 1), false);
    assert.equal(await page.locator(".zoom-controls span").textContent(), "100%");
    assert.equal(await press(plus, 3330, 1, 420), true);
    assert.equal(await page.locator(".zoom-controls span").textContent(), "125%");
  });
});

test("holding Enter across a review does not open tools, skip a step or edit text", { timeout: 25_000 }, async () => {
  await withLocalReader(3, async (page, id) => {
    await prepareShortReview(page, id);
    await page.locator("[data-confirm-next]:enabled").focus();
    await page.keyboard.down("Enter");
    await page.locator("#step-step-2 .screenshot-canvas:focus").waitFor();
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    assert.equal(await page.locator("#imageEditorDialog[open]").count(), 0);
    assert.equal(await page.locator(".screenshot-canvas:focus").count(), 1);
    await page.keyboard.press("Enter");
    await page.locator("#imageEditorDialog[open]").waitFor();
    await page.locator("#imageEditorDialog [data-editor-cancel]").first().click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    await page.locator("[data-confirm-image]").focus();
    await page.keyboard.down("Enter");
    await page.locator(".next-review:focus").waitFor();
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    assert.equal(await page.locator("#step-step-2 .next-review:focus").count(), 1);
    await page.keyboard.press("Enter");
    const end = page.locator("#step-step-3 [data-confirm-image]:enabled");
    await end.waitFor();
    const caption = page.locator("#step-step-3 textarea");
    const original = await caption.inputValue();
    await end.focus();
    await page.keyboard.down("Enter");
    await page.locator("#step-step-3 textarea:focus").waitFor();
    await page.keyboard.down("Enter");
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    assert.equal(await caption.inputValue(), original);
    assert.equal((await page.evaluate(async (id) =>
      (await (await import("/storage/draft-store.js")).draftStore.get(id)).steps[2].instruction, id)), original);
    await page.keyboard.press("Enter");
    assert.notEqual(await caption.inputValue(), original, "a new key press can edit the caption normally");
  });
});

test("compact titles show the same name through editing, settings and history", { timeout: 25_000 }, async () => {
  await withLocalReader(2, async page => {
    await page.setViewportSize({ width: 320, height: 480 });
    const title = page.getByRole("textbox", { name: "手順書のタイトル", exact: true });
    const summary = page.locator(".title-summary");
    const settings = page.locator(".description-details summary");
    const original = await title.inputValue();
    const titleHeight = (await title.boundingBox()).height;
    const example = "TSM｜明日の仮予約を確定する（練習用の操作記録）";
    const long = example + "月末処理の注意事項".repeat(3) + "<b>第２版</b>";
    assert.equal(await summary.getAttribute("aria-hidden"), "true");
    await title.fill(example);
    assert.equal(await summary.isVisible(), false);
    await title.press("Tab");
    assert.equal(await summary.textContent(), example);
    const rect = await summary.boundingBox();
    assert.ok(rect.height > 24 && rect.height <= titleHeight, "two lines fit without moving the actions");
    assert.equal(await summary.evaluate(node => node.scrollWidth <= node.clientWidth && node.scrollHeight <= node.clientHeight + 1), true);
    await page.mouse.click(rect.x + 8, rect.y + rect.height - 8);
    assert.equal(await title.evaluate(node => node === document.activeElement), true);
    await page.emulateMedia({ forcedColors: "active" });
    await title.fill(long);
    await settings.click();
    const full = page.locator(".settings-title");
    assert.equal(await full.textContent(), long);
    assert.equal(await full.locator("b").count(), 0);
    assert.equal(await full.evaluate(node => node.scrollWidth <= node.clientWidth), true);
    assert.equal((await title.boundingBox()).height, titleHeight);
    await page.keyboard.press("Escape");
    for (const [key, value] of [["Control+z", example], ["Control+z", original], ["Control+Shift+z", example]]) {
      await page.keyboard.press(key);
      await page.locator("#saveState[data-state=saved]").waitFor();
      assert.equal(await title.inputValue(), value);
      assert.equal(await summary.textContent(), value);
      assert.equal(await full.textContent(), value);
    }
    await title.fill("");
    await title.press("Tab");
    assert.equal(await summary.isVisible(), false);
    assert.equal(await full.textContent(), "無題の手順書");
  });
});

function reserveScrollbar(page) {
  // Simulate full-width Japanese with a classic scrollbar, including on systems with overlay scrollbars.
  return page.addStyleTag({ content: `
    html:root { font-family:"MS Gothic","Noto Sans CJK JP","IPAGothic",monospace }
    .layout, #workSurface { scrollbar-width:none }
    @media (max-width:768px) { .layout { border-inline-end:17px solid transparent } }
    @media (min-width:769px) { #workSurface { border-inline-end:17px solid transparent } }
  ` });
}

test("editing the instruction keeps the caret and returns to the same step in compact layouts", { timeout: 40_000 }, async () => {
  await withLocalReader(4, async (page, id) => {
    const edit = page.locator(".edit-instruction");
    const summary = page.locator(".step-menu summary");
    const bulk = page.locator("#editWording");
    const entry = page.getByRole("textbox", { name: "操作の説明", exact: true });
    const back = page.locator(".return-to-step");
    const saved = () => page.locator("#saveState[data-state=saved]").waitFor();
    const resize = async (width, height) => {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    };
    const visible = async locator => {
      assert.equal(await locator.evaluate(node => {
        const r = node.getBoundingClientRect();
        return r.width >= 44 && r.height >= 44 && [r.top + 3, r.bottom - 3].every(y =>
          node.contains(document.elementFromPoint(r.left + r.width / 2, y)));
      }), true, String(locator) + " must clear both toolbars");
    };
    await resize(844, 390);
    await visible(edit);
    assert.equal(await edit.getAttribute("aria-controls"), await entry.getAttribute("id"));
    const before = await entry.inputValue();
    await edit.focus();
    await page.keyboard.down("Enter");
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    await visible(entry);
    await visible(back);
    assert.equal(await entry.inputValue(), before, "holding Enter must not insert a newline");
    await entry.dispatchEvent("keydown", { key: "Escape", isComposing: true, bubbles: true, cancelable: true });
    assert.equal(await entry.evaluate(node => node === document.activeElement), true);
    const text = "予約日時と担当者を確認してください。".repeat(24);
    await entry.fill(text);
    await entry.press("End");
    await entry.press("Enter");
    await page.keyboard.insertText("確定を選びます。");
    const changed = text + "\n確定を選びます。";
    await saved();
    assert.equal(await entry.inputValue(), changed);
    await resize(1366, 768);
    await entry.press("Control+End");
    for (const [width, height] of [[683,384],[390,844],[320,568],[1366,768]]) {
      await resize(width, height);
      assert.equal(await entry.evaluate(n => n === document.activeElement && n.selectionStart === n.value.length &&
        n.scrollHeight - n.clientHeight - n.scrollTop <= 2), true, "show the final line after reflow at " + width);
    }
    const excerpt = page.locator(".step-heading .instruction-summary");
    await excerpt.waitFor();
    assert.equal(await excerpt.textContent(), changed);
    assert.equal(await page.locator(".step-heading").evaluate(n => n.scrollWidth <= n.clientWidth + 1), true);
    await page.keyboard.press("Escape");
    await excerpt.click();
    await visible(entry);
    await visible(back);
    await entry.evaluate(node => node.setSelectionRange(2, 6));
    for (const [width, height] of [[390,844],[769,330],[416,320],[320,480]]) {
      await resize(width, height);
      await visible(entry);
      await visible(back);
      assert.deepEqual(await entry.evaluate(n => [n === document.activeElement, n.selectionStart, n.selectionEnd]), [true, 2, 6]);
    }
    await page.keyboard.press("Escape");
    await visible(edit);
    assert.equal(await page.locator(".edit-instruction:focus").count(), 1);
    await edit.press("Enter");
    assert.deepEqual(await entry.evaluate(n => [n.selectionStart, n.selectionEnd]), [2, 6]);
    await back.click();
    await visible(edit);
    await page.keyboard.press("Control+z");
    await saved();
    assert.equal(await entry.inputValue(), before);
    assert.equal(await excerpt.textContent(), before);
    await page.keyboard.press("Control+Shift+z");
    await saved();
    await page.reload();
    assert.equal(await entry.inputValue(), changed);
    assert.equal(await page.locator("#steps [aria-current=step]").getAttribute("data-step-id"), "step-1");

    await resize(844, 390);
    await prepareShortReview(page, id);
    await reserveScrollbar(page);
    assert.equal(await page.getByRole("button", { name: "操作文 4件", exact: true }).count(), 1);
    await bulk.focus();
    await resize(416, 320);
    await page.locator(".step-menu summary:focus").waitFor();
    await visible(edit);
    await summary.press("Enter");
    await page.keyboard.press("Tab");
    await page.locator(".step-controls #editWording:focus").waitFor();
    assert.equal(await page.getByRole("button", { name: "操作文を整える 4件", exact: true }).count(), 1);
    await visible(bulk);
    await resize(844, 390);
    await page.locator(".step-heading > #editWording:focus").waitFor();
    assert.equal(await page.locator(".step-menu[open]").count(), 0);
    await resize(416, 320);
    await summary.press("Enter");
    await bulk.press("Enter");
    await page.locator("#writingDialog[open]").waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".step-menu summary:focus").waitFor();
    await visible(summary);
    await edit.press("Enter");
    await visible(entry);
    await visible(back);
    await page.keyboard.press("Escape");
    await page.locator(".edit-instruction:focus").waitFor();
    await visible(edit);
    assert.equal(await page.locator("#detail [data-confirm-next]:enabled").count(), 1);
  });
});

// Keep the full position readable between two 44px targets, even with the
// compact copy proposal sharing their row in landscape.
test("the step number and total fit between the arrows in a 200-step review", { timeout: 30_000 }, async () => {
  await withLocalReader(2, async (page, id) => {
    await page.evaluate(async id => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      for (let order = 3; order <= 200; order++) {
        const screenshotId = "image-" + order;
        draft.steps.push({ id: "step-" + order, order, instruction: "操作 " + order, screenshotId });
        draft.screenshots.push({ ...draft.screenshots[0], id: screenshotId });
      }
      await draftStore.put(draft);
    }, id);
    await prepareShortReview(page, id);
    await page.locator('#steps button[data-step-id="step-199"]').click();
    await page.locator("#step-step-199 canvas[data-preview-rendered=true]").waitFor();
    await reserveScrollbar(page);
    for (const [width, height] of [[320,480],[416,320],[440,320],[480,320],[568,320],[769,330],[941,768]]) {
      await page.setViewportSize({ width, height });
      const floated = width >= 416 && width <= 768;
      if (floated) await page.locator("#quickCopyCompact").waitFor();
      const result = await page.locator(".step-heading h3").evaluate(heading => {
        const box = selector => document.querySelector(selector).getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(heading);
        const rows = Array.from(range.getClientRects()).filter(r => r.width);
        const prev = box(".prev-step"), next = box(".next-step");
        return {
          text: heading.textContent,
          fits: rows.length > 0 && rows.every(r => r.left >= prev.right && r.right <= next.left),
          size: prev.width >= 44 && next.width >= 44,
          visible: [heading.parentElement, document.querySelector(".review-progress")].every(node =>
            node.scrollWidth <= node.clientWidth + 1),
          clearsProposal: next.right < box("#quickCopyCompact").left
        };
      });
      const { clearsProposal, ...geometry } = result;
      assert.deepEqual(geometry, { text: "手順 199 / 200", fits: true, size: true, visible: true }, String(width));
      if (floated) assert.equal(clearsProposal, true);
    }
  });
});

test("short windows show the image, privacy guidance and both decisions before and after advancing", { timeout: 40_000 }, async () => {
  await withLocalReader(15, async (page, id) => {
    await prepareShortReview(page, id);
    await page.locator('#step-step-1 canvas[data-preview-rendered=true]').waitFor();
    const checkControls = async (width, height) => {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const missing = await page.evaluate(() => {
        const issues = [];
        for (const selector of ["#title", ".screenshot-canvas", ".image-edit-button", "[data-inspect-image]",
          "[data-inspect-natural]", "[data-review-guidance]", "[data-confirm-image]", "[data-confirm-next]"]) {
          const node = document.querySelector(selector);
          const r = node.getBoundingClientRect();
          if (node.disabled || r.width < 44 || (!node.hasAttribute("data-review-guidance") && r.height < 44) ||
            ![r.top + 3, r.bottom - 3].every(y => node.contains(document.elementFromPoint(r.left + r.width / 2, y)))) {
            issues.push(selector);
          }
        }
        for (const selector of ["html", ".editor-header", ".layout", "#workSurface", ".screenshot-area", ".image-action-row", ".review-actions"]) {
          const node = document.querySelector(selector);
          if (node.scrollWidth > node.clientWidth + 1) issues.push(selector + " overflows");
        }
        return issues;
      });
      assert.deepEqual(missing, [], width + "×" + height);
    };
    const checkWideGlyphs = async () => {
      const fallback = await reserveScrollbar(page);
      try {
        for (const size of [[320,480],[320,568],[361,480],[416,320],[480,320],[769,330],[769,516]]) {
          await checkControls(...size);
          const saved = await page.locator("#saveState").evaluate(node =>
            node.getBoundingClientRect().height <= Math.ceil(parseFloat(getComputedStyle(node).lineHeight))
          );
          assert.ok(saved, size.join("×") + " keeps the local save label on one line");
          const tooSmall = await page.locator(".prev-step,.next-step,.edit-instruction:visible,#editWording:visible,.step-menu summary").evaluateAll(controls =>
            controls.filter(control => {
              const r = control.getBoundingClientRect();
              return r.width < 44 || r.height < 44;
            }).map(control => control.className || control.tagName)
          );
          assert.deepEqual(tooSmall, [], size.join("×") + " keeps step navigation at full size");
        }
      } finally {
        await fallback.evaluate(node => node.remove());
      }
    };
    await checkWideGlyphs();
    assert.match(await page.locator("#quickCopy").textContent(), /先に\d+手順にまとめる.*要確認 15枚 → \d+枚/);
    assert.match(await page.locator("#quickCopyCompact").textContent(), /先に\d+手順に絞る/);
    assert.equal(await page.locator("[data-confirm-image]").innerText(), "確認済みにする");
    assert.equal(await page.locator("[data-confirm-next]").innerText(), "確認して次へ");
    const sizes = [[320,480],[320,568],[360,640],[390,844],[440,320],[480,320],[640,360],[768,432],[769,432],[915,412],
      [1024,540],[1366,330],[1366,768],[844,390]];
    for (const size of sizes) {
      await checkControls(...size);
      if (size[0] === 320) assert.ok((await page.locator("#title").boundingBox()).width >= 290);
    }
    assert.equal(await page.getByRole("textbox", { name: "手順書のタイトル", exact: true }).count(), 1);
    await page.locator(".title-entry").click({ position: { x: 12, y: 22 } });
    assert.equal(await page.locator("#title:focus").count(), 1);
    assert.ok((await page.locator(".zoom-controls > span").boundingBox()).width >= 44);
    await page.locator("[data-confirm-next]").click();
    await page.locator('#step-step-2 canvas[data-preview-rendered=true]').waitFor();
    assert.equal(await page.locator(".screenshot-canvas:focus").count(), 1);
    assert.equal(await page.locator("#reviewProgress").evaluate(node => node.value), 1);
    await page.emulateMedia({ forcedColors: "active" });
    for (const size of sizes) await checkControls(...size);
    await checkWideGlyphs();
    await page.setViewportSize({ width: 480, height: 320 });
    const inspect = page.locator("[data-inspect-image]");
    await inspect.focus();
    await page.keyboard.down("Enter");
    await page.locator("#dismissZoom:focus").waitFor();
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    assert.equal(await page.locator("#readerZoom[open]").count(), 1, "holding Enter keeps the zoom open");
    await page.keyboard.down("Enter");
    await page.locator("[data-inspect-image]:focus").waitFor();
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    assert.equal(await page.locator("#readerZoom[open]").count(), 0, "holding Enter on close does not reopen it");
    for (const key of ["Tab", "Tab", "Enter", "Shift+Tab", "Enter"]) {
      await page.keyboard.press(key);
      assert.equal(await page.locator(".zoom-controls button:focus").evaluate(node => {
        const r = node.getBoundingClientRect();
        return [r.top + 2, r.bottom - 2].every(y => node.contains(document.elementFromPoint(r.x + 12, y)));
      }), true, key + " keeps the zoom control visible");
    }
    assert.equal(await page.locator(".zoom-controls span").textContent(), "100%");
  });
});

test("short step lists show the current row and keep the proposal, next review and history reachable", { timeout: 40_000 }, async () => {
  await withLocalReader(15, async (page, id) => {
    await prepareShortReview(page, id);
    const hits = (node) => {
      const r = node.getBoundingClientRect();
      return r.height >= 44 && [r.top + 4, r.bottom - 4].every((y) =>
        node.contains(document.elementFromPoint(r.left + r.width / 2, y)));
    };
    const resize = async (width, height) => {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    };
    const checkFocus = async selector => page.locator(selector).evaluate(node =>
      node === document.activeElement && node.contains(document.elementFromPoint(
        node.getBoundingClientRect().left + 10, node.getBoundingClientRect().top + 10)));
    await page.locator('#steps [aria-current="step"]').focus();
    for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowDown");
    await resize(1366, 330);
    const rowRetained = await page.locator('#steps button[data-step-id="step-11"]').evaluate(hits);
    assert.equal(await page.locator("#steps button:focus").getAttribute("data-step-id"), "step-11");
    assert.equal(await page.locator('#steps [aria-current="step"]').getAttribute("data-step-id"), "step-1");
    await resize(1366, 768);
    await page.locator("#workSurface").evaluate(node => { node.scrollTop = node.scrollHeight; });
    await page.locator("#quickCopy").focus();
    await resize(1366, 330);
    const movedTrigger = await checkFocus("#quickCopy");
    await resize(683, 384);
    const mobileTrigger = await checkFocus("#quickCopyCompact");
    assert.deepEqual({ rowRetained, movedTrigger, mobileTrigger }, { rowRetained: true, movedTrigger: true, mobileTrigger: true });
    await page.locator("#previewManual").focus();
    for (const [width, height] of [[844,390],[1366,330],[915,412],[480,320],[320,356],[769,550],[1024,768]]) {
      const size = width + "×" + height;
      await page.setViewportSize({ width, height });
      if (width <= 768) await page.locator("#openNavigation").click();
      const current = page.locator('#steps [aria-current="step"]');
      await current.waitFor();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      assert.equal(await current.evaluate(hits), true, size + " shows the active step");
      for (const selector of ["#jumpReview", "#undo", "#redo"]) {
        assert.equal(await page.locator(selector).evaluate(hits), true, size + " shows " + selector);
      }
      await current.focus();
      await page.keyboard.press("ArrowDown");
      assert.equal(await page.locator("#steps button:focus").evaluate(hits), true, size + " arrow focus");
      await page.keyboard.press("Enter");
      if (width <= 768) await page.locator("#openNavigation").click();
      assert.equal(await current.evaluate(hits), true, size + " shows the step after selection");
      assert.equal(await page.evaluate(() => document.querySelector(".layout").scrollTop), 0, size + " keeps the editor stable");
      if (width <= 768) await page.keyboard.press("Escape");
      await page.locator("#workSurface").evaluate(node => { node.scrollTop = 0; });
      if (width > 768) {
        for (const selector of ["#quickCopy", "#organizeSteps"]) {
          assert.equal(await page.locator(selector).evaluate(hits), true, size + " shows " + selector);
        }
      }
    }
  });
});

test("inline image editing cannot reorder a different step via the step list", { timeout: 25_000 }, async () => {
  await withLocalReader(5, async (page, id) => {
    const other = page.locator('#steps button[data-step-id="step-2"]');
    const keys = () => page.locator("#steps button").evaluateAll(nodes => nodes.map(row => row.dataset.stepId));
    const original = await keys();
    await openImageEditor(page);
    await page.locator("#imageEditorDialog [data-editor-save]:enabled").waitFor();
    await other.focus();
    await page.keyboard.press("Alt+ArrowDown");
    assert.deepEqual(await keys(), original);
    assert.equal(await other.evaluate(node => node === document.activeElement), false);
    assert.equal(await page.locator("#step-step-1").count(), 1);
    await page.locator("header [data-editor-cancel]").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    await other.press("Alt+ArrowDown");
    await page.locator("#saveState[data-state=saved]").waitFor();
    const stored = await page.evaluate(async id => (await (await import("/storage/draft-store.js")).draftStore.get(id)).steps.map(row => row.id), id);
    assert.deepEqual(stored, ["step-1","step-3","step-2","step-4","step-5"]);
  });
});

test("the tablet tools are reachable without covering the step menu or scrolling content", { timeout: 30_000 }, async () => {
  await withLocalReader(2, async (page) => {
    for (const width of [769, 900, 1024, 1150]) {
      await page.setViewportSize({ width, height: 690 });
      const tools = page.locator(".step-heading .inline-tools");
      const menu = page.locator(".step-menu summary");
      const box = await menu.boundingBox();
      const target = await tools.boundingBox();
      assert.ok(box && target && box.x + box.width <= target.x && target.x + target.width <= width);
      await menu.click();
      await page.locator(".step-controls").waitFor();
      await menu.click();
      await tools.click();
      await page.locator('#contextTools[data-panel-open="true"]').waitFor();
      await page.keyboard.press("Escape");
      assert.equal(await tools.getAttribute("aria-expanded"), "false");
      assert.equal(await tools.evaluate((node) => node === document.activeElement), true);
    }
  });
});

test("review advances only after a confirmed image is saved and never approves the next image", { timeout: 30_000 }, async () => {
  await withLocalReader(4, async (page, draftId) => {
    await page.evaluate(async (id) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      for (const image of draft.screenshots) {
        image.privacyReview = { reviewRequired: true, reasonCodes: ["manual_image_review"] };
      }
      await draftStore.put(draft);
    }, draftId);
    await page.reload();
    const advance = page.locator("[data-confirm-next]");
    await page.setViewportSize({ width: 1366, height: 330 });
    await page.locator('#step-step-1 canvas[data-preview-rendered="true"]').waitFor();
    // Zoomed previews keep the full width so the user can pan the image.
    await page.getByRole("button", { name: "表示を拡大", exact: true }).click();
    await page.locator('.screenshot-preview[data-zoomed=true]').waitFor();
    await page.locator("#step-step-1 .image-file-actions summary").click();
    // The user has seen the image and scrolls down to its review controls.
    // Keep this one preview until the step or image changes.
    const review = await advance.evaluate(async (button) => {
      button.scrollIntoView({ block: "start", behavior: "instant" });
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      const canvas = document.querySelector("#step-step-1 .screenshot-canvas");
      const viewport = document.querySelector("#workSurface").getBoundingClientRect();
      return {
        imageAbove: canvas.getBoundingClientRect().bottom < viewport.top,
        visible: button.getBoundingClientRect().top >= viewport.top && button.getBoundingClientRect().bottom <= viewport.bottom,
        enabled: !button.disabled,
        rendered: canvas.dataset.previewRendered
      };
    });
    assert.deepEqual(review, { imageAbove: true, visible: true, enabled: true, rendered: "true" });
    await advance.click();
    await page.locator('#step-step-2 canvas[data-preview-rendered="true"]').waitFor();
    assert.equal((await readScreenshot(page, draftId)).privacyReview.reviewRequired, false);
    assert.equal((await readScreenshot(page, draftId, "image-2")).privacyReview.reviewRequired, true);
    await page.setViewportSize({ width: 320, height: 660 });
    await page.locator("#detail [data-confirm-image]").click();
    await page.locator("#step-step-2 .next-review").waitFor();
    await page.locator(".next-review").click();
    await page.locator('#step-step-3 canvas[data-preview-rendered="true"]').waitFor();
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      draftStore.put = async () => { throw new Error("synthetic failure"); };
    });
    await advance.click();
    await page.locator("#retrySave").waitFor();
    assert.equal(await page.locator("#detail article").getAttribute("data-step-id"), "step-3");
    assert.equal((await readScreenshot(page, draftId, "image-3")).privacyReview.reviewRequired, true);
    await page.reload();
    await advance.click();
    await page.locator("#step-step-4 [data-confirm-image]").waitFor();
    assert.equal(await advance.count(), 0);
    await page.locator("#detail [data-confirm-image]").click();
    await page.waitForFunction(() => document.getElementById("reviewProgress").value === 4);
    await page.reload();
    // The progress control is mounted only after the saved draft loads.
    await page.locator("#reviewProgress").waitFor({ state: "attached" });
    await page.waitForFunction(() => document.getElementById("reviewProgress").value === 4);
  });
});

function assertOpaqueMask(pixel) {
  // Brave's canvas readback can shift each RGB channel by one level.
  // Never allow transparency, and keep exact channel checks in Chromium.
  const tolerance = /(?:^|[\\/])brave(?:\.exe)?$/i.test(process.env.MECCHA_TEST_CHROME_PATH || "") ? 1 : 0;
  assert.equal(pixel[3], 255);
  assert.ok([17, 24, 39].every((value, index) => Math.abs(pixel[index] - value) <= tolerance),
    "the visible crop must show the solid mask instead of the light source image");
}

test("editor inspection follows each protected target across resize without changing the manual or its review", { timeout: 40_000 }, async () => {
  await withLocalReader(2, async (page, id) => {
    await page.evaluate(async id => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      const frame = { type: "rectangle", color: "#087f7a", width: .12, height: .09, strokeWidth: 3 };
      draft.screenshots[0].annotations = [
        { ...frame, id: "first", x: .08, y: .08 },
        { ...frame, id: "last", x: .81, y: .79 }
      ];
      draft.screenshots[0].privacyReview = { reviewRequired: true, reasonCodes: ["manual_image_review"] };
      await draftStore.put(draft);
    }, id);
    const read = () => page.evaluate(async id => JSON.stringify(await (await import("/storage/draft-store.js")).draftStore.get(id)), id);
    await page.reload();
    const original = await read();
    const open = page.locator("[data-inspect-image]");
    const dialog = page.locator("#readerZoom");
    const outline = dialog.locator(".inspect-outline");
    const aligned = position => page.waitForFunction(({ x, y }) => {
      const rect = document.querySelector("#zoomCanvas").getBoundingClientRect();
      const view = document.querySelector("#zoomViewport").getBoundingClientRect();
      const box = document.querySelector(".inspect-outline").getBoundingClientRect();
      return Math.abs(box.left - (rect.left + x * rect.width)) < 1 &&
        Math.abs(box.top - (rect.top + y * rect.height)) < 1 &&
        box.top >= view.top - 1 && box.bottom <= view.bottom + 1 && box.left >= view.left - 1 && box.right <= view.right + 1;
    }, position);
    await open.click();
    await aligned({ x: .08, y: .08 });
    assertOpaqueMask(await page.locator("#zoomCanvas").evaluate(canvas =>
      [...canvas.getContext("2d").getImageData(Math.floor(.77 * canvas.width), Math.floor(.16 * canvas.height), 1, 1).data]));
    await page.locator("#inspectNext").click();
    await aligned({ x: .81, y: .79 });
    assert.equal(await page.locator("#zoomTarget").innerText(), "操作箇所 2 / 2");
    assert.equal(await outline.evaluate(el => el.getAnimations().length), 0);
    for (const [width, height] of [[320,568],[480,320],[1024,768]]) {
      await page.setViewportSize({ width, height });
      await aligned({ x: .81, y: .79 });
      assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1), true);
    }
    await page.locator("#zoomFit").click();
    assert.equal(await outline.isVisible(), false);
    await page.locator("#inspectPrevious").press("Enter");
    await aligned({ x: .08, y: .08 });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.querySelector("#zoomCanvas").width === 1);
    assert.equal(await open.evaluate(el => document.activeElement === el), true);
    assert.equal(await read(), original);
    assert.equal(await page.locator("[data-confirm-image]").isEnabled(), true);
    const natural = page.getByRole("button", { name: "画像を原寸で左上から確認" });
    for (const [width, height] of [[320,480],[480,320],[1366,768]]) {
      await page.setViewportSize({ width, height });
      await natural.press("Enter");
      await page.locator("#readerZoom[open]").waitFor();
      assert.equal(await page.locator("#actualZoom").innerText(), "100%");
      assert.equal(await outline.isVisible(), false, "the first target must not displace the top left corner");
      assert.ok(await page.locator("#zoomCanvas").evaluate(canvas => {
        const view = document.querySelector("#zoomViewport");
        const rect = canvas.getBoundingClientRect();
        return view.scrollTop === 0 && view.scrollLeft === 0 && rect.width === canvas.width && rect.height === canvas.height;
      }));
      assertOpaqueMask(await page.locator("#zoomCanvas").evaluate(canvas =>
        [...canvas.getContext("2d").getImageData(Math.floor(.77 * canvas.width), Math.floor(.16 * canvas.height), 1, 1).data]));
      await page.locator("#zoomTarget").press("Enter");
      await aligned({ x: .08, y: .08 });
      await page.keyboard.press("Escape");
      await page.locator("[data-inspect-natural]:focus").waitFor();
      assert.equal(await read(), original);
    }
    await selectStep(page, "step-2");
    await open.click();
    assert.equal(await page.locator("#zoomTarget").isVisible(), false);
    assert.equal(await page.locator("#inspectTargets").isVisible(), false);
    assert.equal(await outline.isVisible(), false);
  });
});

test("a single recorded proposal identifies its step and leaves the current explanation in place", { timeout: 30_000 }, async () => {
  await withLocalReader(2, async (page, id) => {
    await page.evaluate(async (key) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(key);
      Object.assign(draft.steps[0], { kind: "click", at: 10, instruction: "日付を確かめます。" });
      Object.assign(draft.steps[1], { kind: "click", at: 330, instruction: "対象のボタンを押します。" });
      await draftStore.put(draft);
    }, id);
    await page.setViewportSize({ width: 1024, height: 660 });
    await page.reload();
    const entry = page.locator("#stepInstruction"), review = page.locator("#editWording");
    const menu = page.locator(".step-menu summary");
    await review.waitFor();
    assert.equal(await page.getByRole("button", { name: "操作文 1件", exact: true }).count(), 1);
    assert.match(await review.getAttribute("aria-description"), /手順2の記録文/);
    assert.match(await page.locator(".edit-instruction").getAttribute("aria-description"), /手順1の入力欄/);
    assert.doesNotMatch(await menu.getAttribute("title"), /操作文/);
    await page.setViewportSize({ width: 320, height: 480 });
    await page.locator(".step-controls #editWording").waitFor({ state: "attached" });
    assert.match(await menu.getAttribute("title"), /操作文を整える（1件）/);
    assert.equal(await menu.getAttribute("aria-description"), await menu.getAttribute("title"));
    await menu.press("Enter");
    await review.press("Enter");
    const input = page.locator("#writingFields [data-kind=target]");
    await input.waitFor();
    assert.deepEqual(await page.locator("#writingList .writing-step").allInnerTexts(), ["手順 2"]);
    await input.fill("予約を確定");
    await page.locator("#writingApply").click();
    await page.locator("#stepInstruction:focus").waitFor();
    await page.waitForFunction(() => document.querySelector("#status").textContent.includes("1手順の操作文を更新"));
    assert.equal(await entry.inputValue(), "日付を確かめます。");
    assert.equal(await review.evaluate(el => el.hidden), true);
    assert.equal(await menu.getAttribute("aria-description"), null);
    assert.doesNotMatch(await menu.getAttribute("title"), /操作文/);
    const saved = await page.evaluate(async (key) => (await import("/storage/draft-store.js")).draftStore.get(key), id);
    assert.equal(saved.steps[1].instruction, "「予約を確定」を押します。");
  });
});

test("writing review keeps the selection in a long final check and saves line breaks", { timeout: 30_000 }, async () => {
  await withLocalReader(2, async (page, id) => {
    await page.evaluate(async (key) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(key);
      Object.assign(draft.steps[0], { kind: "click", instruction: "【登録】をクリック", at: 0 });
      Object.assign(draft.steps[1], { kind: "navigation", instruction: "次のページへ移動する", at: 1000 });
      await draftStore.put(draft);
    }, id);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.reload();
    await page.locator(".step-controls #editWording").waitFor({ state: "attached" });
    await page.locator(".step-menu summary").click();
    await page.locator("#editWording").click();
    const result = page.locator("#writingFields textarea[data-kind=result]");
    await result.waitFor();
    assert.ok(await result.evaluate(input => input === document.activeElement));
    await assertVisibleSelectionAfterEscape(page, result, { multiline: true });
    const value = await result.inputValue();
    await page.locator("#writingApply").click();
    await page.waitForFunction(() => document.querySelector("#status").textContent.includes("1手順の操作文を更新"));
    const saved = await page.evaluate(async key => (await import("/storage/draft-store.js")).draftStore.get(key), id);
    assert.equal(saved.steps[1].instruction, "次のページへ移動する\n" + value);
  });
});

test("review the wording of an already checked manual before sharing without changing its pictures", { timeout: 35_000 }, async () => {
  await withLocalReader(7, async (page, id) => {
    const read = () => page.evaluate(async (key) => (await import("/storage/draft-store.js")).draftStore.get(key), id);
    await page.evaluate(async (key) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const item = await draftStore.get(key);
      const templates = [
        ["click", "【予約】をクリック"],
        ["input", "「状態」で項目を選びます。\n見つからない場合は下にスクロールしてください。"],
        ["input", "「状態」で項目を選びます。\n担当者が追記した説明"],
        ["input", "保護された入力欄に入力する"],
        ["click", "対象のリンクを開きます。\n見つからない場合は左にスクロールしてください。"],
        ["click", "【更新】をクリック"],
        ["navigation", "次のページへ移動する"]
      ];
      item.steps.forEach((step, i) => {
        const [kind, instruction] = templates[i];
        Object.assign(step, { kind, instruction, at: i * 1000, imageState: { status: "ready", version: 2 } });
        item.screenshots[i].privacyReview = { reviewRequired: false };
      });
      await draftStore.put(item);
    }, id);
    await page.reload();
    const before = await read();
    const option = page.locator("#writingFields [data-kind=option]");
    const openReview = page.locator("#editWording");
    const confirm = page.locator("#writingApply");
    const previous = page.locator("#writingPolite");
    await page.locator("#share").click();
    const prompt = page.locator("#writingFromOutput");
    await prompt.waitFor();
    assert.match(await prompt.innerText(), /項目名.*1件/);
    await prompt.click();
    await option.waitFor();
    assert.equal(await page.locator("#outputGate").isVisible(), false);
    assert.equal(await option.evaluate((node) => document.activeElement === node), true);
    assert.equal(await previous.isChecked(), false);
    assert.equal(await confirm.isDisabled(), true);
    assert.equal(await page.locator("#writingFields :is(input,textarea)").count(), 3);
    assert.equal(await option.inputValue(), "");
    await page.setViewportSize({ width: 416, height: 320 });
    const example = page.locator("#writingFields .writing-example").first();
    assert.equal(await example.locator("span").innerText(), "現在");
    assert.ok((await option.getAttribute("aria-describedby")).split(" ").includes(await example.getAttribute("id")));
    await option.fill("消える");
    assert.equal(await example.locator("span").innerText(), "変更案");
    const repeated = await option.evaluate(input => {
      const watch = new MutationObserver(() => {});
      watch.observe(document.getElementById("writingCount"), { childList: true, subtree: true, characterData: true });
      input.value += "はず";
      input.dispatchEvent(new InputEvent("input", { bubbles: true }));
      const count = watch.takeRecords().length;
      watch.disconnect();
      return count;
    });
    assert.equal(repeated, 0, "unchanged live counts must not announce each character");
    await page.waitForFunction(() => {
      const list = document.getElementById("writingList").getBoundingClientRect();
      const preview = document.querySelector("#writingFields .writing-example").getBoundingClientRect();
      const input = document.activeElement;
      return input.matches("#writingFields input") && input.getBoundingClientRect().top >= list.top &&
        preview.bottom <= list.bottom + 1;
    }, null, { timeout: 2500 });
    assert.match(await example.innerText(), /消えるはず/);
    await page.setViewportSize({ width: 1366, height: 850 });
    await page.locator("#writingCancel").click();
    await page.locator("#keepText:focus").waitFor();
    await page.keyboard.press("Escape");
    assert.match(await example.innerText(), /消えるはず/);
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Escape");
      await page.locator("#keepText:focus").waitFor();
      await page.keyboard.press("Escape");
      assert.equal(await page.locator("#writingDialog[open]").count(), 1, "writing after Escape #" + (i + 1));
      assert.match(await example.innerText(), /消えるはず/);
    }
    await page.setViewportSize({ width: 320, height: 640 });
    await assertVisibleSelectionAfterEscape(page, option);
    await page.setViewportSize({ width: 1366, height: 850 });
    await page.keyboard.press("Escape");
    await page.locator("#discardText").click();
    await page.locator("#writingDialog").waitFor({ state: "hidden" });
    assert.deepEqual((await read()).steps, before.steps);
    await openReview.click();
    assert.equal(await option.inputValue(), "");
    assert.equal(await previous.isChecked(), false);
    await previous.check();
    const view = page.locator("#writingFields button").first();
    await page.evaluate(() => {
      const original = Image.prototype.decode;
      Image.prototype.decode = () => new Promise((_, reject) => {
        window.rejectWordingImage = () => { Image.prototype.decode = original; reject(new Error()); };
      });
    });
    await view.click();
    await page.locator('#writingFields button[aria-busy="true"]').waitFor({ timeout: 3000 });
    await option.focus();
    assert.equal(await view.innerText(), "画像を見る");
    await page.evaluate(() => window.rejectWordingImage());
    assert.equal(await page.locator("#writingFields [role=alert]").count(), 0);
    assert.equal(await page.locator("#readerZoom").isVisible(), false);
    await page.evaluate(() => {
      const original = Image.prototype.decode;
      Image.prototype.decode = () => { Image.prototype.decode = original; return Promise.reject(new Error()); };
    });
    await view.click();
    await page.locator("#writingFields [role=alert]").waitFor({ timeout: 3000 });
    assert.equal(await page.locator("#readerZoom").isVisible(), false);
    await view.click();
    await page.locator("#readerZoom[open]").waitFor();
    assert.match(await page.locator("#zoomHeading").textContent(), /手順 2.*で選ぶ項目名/);
    assert.equal(await page.locator("#writingFields [role=alert]").count(), 0);
    const pixel = await page.locator("#zoomCanvas").evaluate((c) =>
      [...c.getContext("2d").getImageData(Math.floor(c.width * .77), Math.floor(c.height * .16), 1, 1).data]);
    assertOpaqueMask(pixel);
    await page.keyboard.press("Escape");
    await page.locator("#readerZoom").waitFor({ state: "hidden" });
    await page.waitForFunction(() => document.activeElement?.matches("#writingFields button"));
    // The native dialog restores the opener synchronously. A queued close
    // event must not subsequently take focus back from the next field.
    await view.click();
    await page.locator("#readerZoom[open]").waitFor();
    await option.evaluate((input) => {
      document.getElementById("readerZoom").close();
      input.focus();
    });
    await page.waitForFunction(() => !document.getElementById("zoomHeading").textContent);
    assert.equal(await option.evaluate((input) => input === document.activeElement), true, "A late close stole the option input");
    const session = await page.context().newCDPSession(page);
    try {
      await option.focus();
      await session.send("Input.imeSetComposition", { text: "かりよやく", selectionStart: 5, selectionEnd: 5 });
      // CDP can acknowledge the command before dispatching the composition events.
      await page.waitForFunction(() => document.activeElement?.value === "かりよやく");
      assert.doesNotMatch(await page.locator("#writingFields .writing-preview").first().innerText(), /かりよやく/);
      assert.equal(await confirm.isDisabled(), true);
      await session.send("Input.insertText", { text: "仮予約" });
      await page.waitForFunction(() => document.activeElement?.value === "仮予約");
    } finally { await session.detach(); }
    await page.locator("#writingFields [data-kind=target]").fill("予約<詳細>");
    const completion = page.locator("#writingFields textarea[data-kind=result]");
    assert.equal(await completion.getAttribute("maxlength"), "160");
    await completion.fill("一覧に「確定」と表示されます。\n\n分からなければ確認します。");
    assert.match(await page.locator("#writingFields .writing-example p").last().textContent(), /表示されます。\n\n分からなければ確認します。/);
    assert.equal(await page.locator("#writingCount").innerText(), "5手順を変更");
    await confirm.click();
    await page.waitForFunction(() => document.getElementById("status").textContent.includes("5手順の操作文を更新"));
    const edited = await read();
    assert.deepEqual(edited.steps.map((step) => step.instruction), [
      "「予約」をクリックします。",
      "「状態」で「仮予約」を選びます。\n見つからない場合は下にスクロールしてください。",
      before.steps[2].instruction, before.steps[3].instruction,
      "「予約<詳細>」を開きます。\n見つからない場合は左にスクロールしてください。",
      "「更新」をクリックします。",
      "「更新」をクリックした後の画面を確認します。\n一覧に「確定」と表示されます。\n\n分からなければ確認します。"
    ]);
    assert.deepEqual(edited.screenshots, before.screenshots);
    assert.deepEqual(edited.steps.map((s) => s.imageState), before.steps.map((s) => s.imageState));
    assert.doesNotMatch(JSON.stringify(edited), /消えるはず|かりよやく/);
    await page.locator("#undo").click();
    await openReview.waitFor();
    await page.waitForFunction(() => document.getElementById("status").textContent.includes("取り消して"));
    assert.deepEqual((await read()).steps, before.steps);
    await page.locator("#redo").click();
    await page.waitForFunction(() => document.getElementById("status").textContent.includes("やり直して"));
    assert.deepEqual((await read()).steps, edited.steps);
    await page.reload();
    await page.locator("#share").click();
    await page.locator("#outputGate[open]").waitFor();
    assert.equal(await prompt.isVisible(), false);
    assert.equal(await page.locator("#reviewProgress").evaluate((element) => element.value), 7);
  });
});

test("writing review can name a plain copied link without changing its scroll note", { timeout: 25_000 }, async () => {
  await withLocalReader(5, async (page, id) => {
    const read = () => page.evaluate(async key => (await import("/storage/draft-store.js")).draftStore.get(key), id);
    await page.evaluate(async key => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(key);
      const note = "\n見つからない場合は左にスクロールする";
      const plain = "リンクを操作する";
      const lines = [plain + note, plain + "\n手動の説明", plain + note + note, plain + note + "\n", "「予約」を開く" + note];
      draft.steps.forEach((step, i) => Object.assign(step, { at: i + 1, kind: "click", instruction: lines[i] }));
      await draftStore.put(draft);
    }, id);
    await page.reload();
    const before = await read();
    await page.locator("#step-step-1 canvas").waitFor();
    const open = page.locator("#editWording");
    assert.ok(await open.isVisible());
    await open.click();
    const field = page.locator("#writingFields [data-kind=target]");
    assert.equal(await field.count(), 1);
    assert.equal(await page.locator("#writingPolite").isChecked(), false);
    await field.fill("初回カウンセリング");
    await page.locator("#writingApply").click();
    await page.waitForFunction(() => document.querySelector("#status").textContent.includes("1手順の操作文を更新"));
    await page.reload();
    const after = await read();
    assert.equal(after.steps[0].instruction, "「初回カウンセリング」を開く\n見つからない場合は左にスクロールする");
    assert.deepEqual(after.steps.slice(1), before.steps.slice(1));
    assert.deepEqual(after.screenshots, before.screenshots);
  });
});

test("writing review preserves shortening when filling one label and restores visible keyboard focus", { timeout: 35_000 }, async () => {
  await withLocalReader(5, async (page, id) => {
    await page.evaluate(async (key) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const item = await draftStore.get(key);
      const templates = [
        ["click", "【明日】をクリック"],
        ["navigation", "次のページへ移動する"],
        ["input", "「状態」で項目を選びます。"],
        ["click", "ボタンを操作する"],
        ["navigation", "次のページへ移動する"]
      ];
      item.steps.forEach((step, i) => {
        const [kind, instruction] = templates[i];
        Object.assign(step, { kind, instruction, at: i * 1000, imageState: { status: "protected", version: 1 } });
        item.screenshots[i].privacyReview = { reviewRequired: true };
        item.screenshots[i].masks = [];
        item.screenshots[i].annotations = i ? [] : [
          { id: "t1", type: "rectangle", x: .1, y: .1, width: .25, height: .15, color: "#E20000", strokeWidth: 3 }
        ];
      });
      await draftStore.put(item);
    }, id);
    await page.reload();
    const open = page.locator("#editWording");
    await page.locator("#quickCopy").waitFor();
    assert.match(await page.locator("#quickCopy strong").textContent(), /5枚 → 4枚/);
    await open.click();
    assert.match(await page.locator("#writingHint").innerText(), /先に「4手順にまとめる」/);
    assert.equal(await page.locator("#writingPolite").isChecked(), false);
    assert.equal(await page.locator("#writingApply").isDisabled(), true);
    await page.locator("#writingFields [data-kind=option]").fill("仮予約");
    assert.equal(await page.locator("#writingCount").innerText(), "1手順を変更");
    await page.locator("#writingApply").click();
    await page.waitForFunction(() => document.querySelector("#status").textContent.includes("1手順の操作文を更新"));
    assert.equal(await page.locator("#organizeSteps").isVisible(), true);
    assert.match(await page.locator("#quickCopy").innerText(), /4手順にまとめる/);
    for (const [width, height] of [[320, 480], [683, 384]]) {
      await page.setViewportSize({ width, height });
      const more = page.locator(".step-menu summary");
      if (width === 320) {
        await page.locator(".step-controls #editWording").waitFor({ state: "attached" });
        await more.click();
      }
      await open.click();
      await page.locator("#writingPolite").check();
      await page.locator("#writingFields [data-kind=target]").fill("予約を更新");
      await page.locator("#writingFields [data-kind=result]").fill("確定と表示されます。");
      assert.equal(await page.locator("#writingDialog").evaluate((d) => d.scrollWidth <= d.clientWidth && d.scrollHeight <= d.clientHeight + 1), true);
      await page.locator("#writingApply").click();
      await page.waitForFunction(() => document.activeElement?.matches("#detail textarea"));
      assert.equal(await open.isVisible(), false);
      assert.equal(await open.evaluate(button => button.hidden), true);
      await page.waitForFunction(() => {
        const el = document.activeElement;
        const box = el.getBoundingClientRect();
        return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) === el;
      }, null, { timeout: 3000 });
      await page.keyboard.press("Tab");
      await page.evaluate(() => document.querySelector("#undo").click());
      if (width === 320) await more.click();
      await open.waitFor();
      assert.equal(await open.isEnabled(), true);
      if (width === 320) await more.click();
      await page.locator("#quickCopyCompact").waitFor();
    }
  });
});

test("file and settings menus never conceal a phone image approved from preflight", { timeout: 40000 }, async () => {
  await withLocalReader(8, async (page, id) => {
    await prepareShortReview(page, id);
    await page.setViewportSize({ width: 390, height: 844 });
    const progress = () => page.locator("#reviewProgress").evaluate(n => n.value);
    for (const [index, selector] of ["exportPdf", "exportWord", "exportPowerPoint"].entries()) {
      await page.locator(".header-office-actions summary").click();
      await page.locator("#" + selector).click();
      await page.locator("#outputIssues .begin-review").click();
      const canvas = page.locator(".screenshot-canvas[data-preview-rendered=true]:focus");
      await canvas.waitFor();
      assert.equal(await page.locator(".header-actions details[open]").count(), 0);
      assert.ok(await canvas.evaluate(c => {
        const rect = c.getBoundingClientRect();
        return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === c;
      }), selector + " must show the image itself before approval");
      await page.keyboard.press("Tab");
      await page.locator("[data-confirm-next]:focus").waitFor();
      // An already open overlay must fail closed, even on a keyboard activation.
      await page.locator(".description-details").evaluate(el => { el.open = true; });
      await page.keyboard.press("Enter");
      await canvas.waitFor();
      assert.equal(await progress(), index);
      assert.equal(await page.locator(".description-details[open]").count(), 0);
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await page.locator("#step-step-" + (index + 2) + " canvas:focus").waitFor();
      assert.equal(await progress(), index + 1);
    }
    await page.locator("#mobileShare").click();
    await page.locator("#cancelOutput").click();
    await page.locator("#mobileShare:focus").waitFor();
  });
});

test("each output explains its own next action before the user hands off the draft", { timeout: 35000 }, async () => {
  await withLocalReader(2, async (page, id) => {
    const saved = () => page.evaluate(async id => (await import("/storage/draft-store.js")).draftStore.get(id), id);
    const before = await saved();
    const pages = page.context().pages().length;
    const gate = page.locator("#outputGate[open]");
    for (const [selector, expected] of [
      ["share", /共有する版.*閲覧範囲.*期限.*パスコード.*まだリンクを発行しません/],
      ["save", /^保存しても共有リンクは作成されません/],
      ["exportWord", /Wordファイルをダウンロード/],
      ["exportPowerPoint", /PowerPointファイルをダウンロード/],
      ["exportPdf", /印刷プレビュー.*PDFに保存/]
    ]) {
      if (selector.startsWith("export") && !await page.locator("#" + selector).isVisible()) {
        await page.locator(".header-office-actions summary").click();
      }
      await page.locator("#" + selector).click();
      const submit = gate.locator(".gate-actions button:visible").first();
      await gate.locator(".gate-actions button:visible:enabled").first().waitFor();
      assert.equal(await submit.getAttribute("aria-describedby"), "outputNext");
      assert.match(await gate.locator("#outputNext").innerText(), expected);
      assert.match(await gate.locator("dl").innerText(), /メンバーも手順書を閲覧/);
      if (selector !== "share") assert.doesNotMatch(await gate.innerText(), /期限・パスコード/);
      await page.keyboard.press("Escape");
      await gate.waitFor({ state: "detached" });
    }
    assert.equal(page.context().pages().length, pages);
    assert.deepEqual((await saved()).steps, before.steps);
    assert.deepEqual((await saved()).screenshots, before.screenshots);
  });
});

test("a slow preflight preserves the visible keyboard row in an expanded review list", { timeout: 35000 }, async () => {
  await withLocalReader(20, async (page, id) => {
    await page.evaluate(async id => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      for (const shot of draft.screenshots.slice(1)) {
        shot.privacyReview = { reviewRequired: true, reasonCodes: ["manual_image_review"] };
      }
      await draftStore.put(draft);
    }, id);
    await page.reload();
    await page.locator(".screenshot-canvas[data-preview-rendered=true]").waitFor();
    await page.evaluate(() => {
      const decode = HTMLImageElement.prototype.decode;
      const delay = new Promise(resolve => { window.releaseCheck = resolve; });
      HTMLImageElement.prototype.decode = async function() {
        if (this.src.startsWith("data:image/") && document.getElementById("outputGate").open) await delay;
        return decode.call(this);
      };
    });
    await page.locator("#share").click();
    await page.locator("#outputIssues summary").click();
    const row = page.locator('#outputIssues [data-review-key="19"]');
    await row.focus();
    await page.evaluate(() => window.releaseCheck());
    await page.locator("#gateStatus").filter({ hasText: "画像をすべて確認" }).waitFor();
    assert.ok(await row.evaluate(el => {
      const box = el.getBoundingClientRect();
      const list = el.parentElement.getBoundingClientRect();
      return el === document.activeElement && box.top >= list.top && box.bottom <= list.bottom &&
        el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    }), "preflight must not reset a scrolled list behind the keyboard cursor");
    await page.keyboard.press("Enter");
    await page.locator("#step-step-19 canvas:focus").waitFor();
  });
});

test("output preflight returns to a usable proposal and a keyboard review of each image", { timeout: 35_000 }, async () => {
  await withLocalReader(8, async (page, id) => {
    await prepareShortReview(page, id);
    const share = page.locator("#share");
    const first = page.locator("#outputIssues .begin-review");
    const writing = page.locator("#writingFromOutput:enabled");
    for (const exit of ["escape", "close", "writing"]) {
      await share.click();
      await writing.waitFor();
      assert.match(await first.innerText(), /残り8枚を順に確認/);
      assert.ok(await page.locator("#startShare").isDisabled());
      if (exit === "escape") await page.keyboard.press("Escape");
      if (exit === "close") await page.locator("#cancelOutput").click();
      if (exit === "writing") {
        await writing.click();
        await page.locator("#writingCancel").click();
      }
      await page.locator("#quickCopy:enabled").waitFor();
      assert.ok(await page.locator("#organizeSteps").isEnabled());
      await page.locator("#quickCopy").click();
      const last = page.locator("#copyChoices li").last();
      const note = last.getByRole("textbox", { name: /最後に確認すること/ });
      assert.equal(await note.inputValue(), "");
      await note.fill("完了と表示されます。\n該当しない場合は担当者に確認します。");
      if (exit === "writing") {
        await page.locator("#saveCopy").click();
        await page.locator("#openCopy").waitFor();
        const copies = await page.evaluate(async () => (await import("/storage/draft-store.js")).draftStore.list());
        assert.equal(copies.find(draft => draft.id === id).steps.at(-1).instruction, "次のページへ移動する");
        assert.match(copies.find(draft => draft.id !== id).steps.at(-1).instruction, /\n完了と表示されます。\n該当しない場合は担当者に確認します。$/);
        await page.locator("#closeCopy").click();
      } else {
        await page.locator("#cancelCopy").click();
        await page.locator("#discardText").click();
        await page.locator("#copyDialog").waitFor({ state: "hidden" });
      }
    }
    await share.click();
    await writing.waitFor();
    const list = page.locator("#outputIssues details");
    assert.equal(await list.locator("button:visible").count(), 0);
    await list.locator("summary").click();
    assert.equal(await list.locator("button:visible").count(), 8);
    assert.match(await list.locator("button").first().innerText(), /予約内容を確認/);
    await first.click();
    const review = page.locator("#review-context");
    for (let i = 1; i <= 8; i++) {
      await page.locator("#step-step-" + i + " canvas:focus[data-preview-rendered=true]").waitFor();
      assert.match(await review.innerText(), new RegExp("共有前・残り" + (9 - i) + "枚"));
      await page.keyboard.press("Tab");
      assert.equal(await page.locator((i === 8 ? "[data-confirm-image]" : "[data-confirm-next]") + ":focus").count(), 1);
      await page.keyboard.press("Enter");
    }
    await page.locator("#resumeOutput:focus").waitFor();
    assert.equal(await page.locator("#outputGate[open]").count(), 0);
    assert.equal(await page.locator("#reviewDone").innerText(), "目視で確認済み");
    await page.keyboard.press("Enter");
    await writing.waitFor();
    assert.match(await page.locator("#outputSummary").innerText(), /画像8枚を確認済み/);
    assert.equal(await page.locator("#outputIssues button").count(), 0);
  });
});

test("a broken picture points back to its original step and keyboard retry remains available", { timeout: 30_000 }, async () => {
  await withLocalReader(4, async (page, id) => {
    await prepareShortReview(page, id);
    await page.evaluate(async id => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      draft.screenshots[3].dataUrl = "data:image/png;base64,AAAA";
      await draftStore.put(draft);
    }, id);
    await page.reload();
    await page.locator("#quickCopy").click();
    const view = page.locator(".copy-prompt button").last();
    await view.click();
    const alert = page.locator(".copy-prompt [role=alert]");
    assert.match(await alert.innerText(), /元の手順4/);
    await page.locator("#copyChoices input[type=checkbox]").first().uncheck();
    assert.match(await alert.innerText(), /元の手順4/);
    await page.locator("#cancelCopy").click();
    await page.locator("#share").click();
    await page.locator("#outputIssues summary").click();
    await page.locator("#outputIssues .review-list button").last().click();
    const retry = page.getByRole("button", { name: "もう一度読み込む" });
    await retry.waitFor();
    assert.ok(await retry.evaluate(button => button === document.activeElement));
    await retry.press("Enter");
    await page.locator("#step-step-4 .image-state-placeholder button:focus").waitFor();
    await page.locator("#share").click();
    assert.match(await page.locator("#outputIssues").innerText(), /画像を読み込めません/);
    assert.ok(await page.locator("#startShare").isDisabled());
    assert.equal(await page.locator(".begin-review").count(), 0);
  });
});

test("return from image and wording review to the chosen output without sending the draft", { timeout: 45_000 }, async () => {
  await withLocalReader(2, async (page, id) => {
    await page.evaluate(async (id) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      for (const image of draft.screenshots) image.privacyReview = { reviewRequired: true, reasonCodes: ["manual_image_review"] };
      Object.assign(draft.steps[0], { at: 1, kind: "click", instruction: "リンクを操作する" });
      Object.assign(draft.steps[1], { at: 2, kind: "navigation", instruction: "次のページへ移動する" });
      await draftStore.put(draft);
    }, id);
    await page.reload();
    const pageCount = page.context().pages().length;
    const resume = page.locator("#resumeOutput");
    const gate = page.locator("#outputGate[open]");
    const prompt = page.locator("#writingFromOutput");
    const assertFocus = async (selector) => page.waitForFunction((selector) => {
      const el = document.activeElement;
      if (!el?.matches(selector)) return false;
      const box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    }, selector, { timeout: 3500 });
    await page.locator("#share").click();
    await page.locator("#outputIssues summary").click();
    assert.equal(await page.locator("#outputIssues .review-list button").count(), 2);
    await page.locator("#outputIssues button").last().click();
    await assertFocus('#step-step-2 canvas[data-preview-rendered="true"]');
    assert.doesNotMatch(await page.locator("#status").textContent(), /閉じました/);
    assert.equal(await resume.isVisible(), false);
    await page.setViewportSize({ width: 320, height: 480 });
    await page.locator("#detail [data-confirm-next]").click();
    await assertFocus('#step-step-1 canvas[data-preview-rendered="true"]');
    assert.equal(await resume.isVisible(), false);
    await page.locator("#detail [data-confirm-image]").click();
    await assertFocus("#resumeOutput");
    assert.equal(await gate.count(), 0);
    assert.match(await resume.textContent(), /共有内容の確認に戻る/);
    await assertControlBoundary(resume);
    await resume.press("Enter");
    await gate.waitFor();
    assert.equal(await page.locator("#outputIssues button").count(), 0);
    await page.locator("#writingFromOutput:enabled").waitFor();
    assert.match(await prompt.textContent(), /操作箇所.*確認点/);
    await prompt.click();
    await page.locator("#writingFields [data-kind=target]").fill("初回カウンセリング");
    await page.locator("#writingFields [data-kind=result]").fill("入力内容が正しいことを確認します。");
    await page.locator("#writingApply").click();
    await assertFocus("#resumeOutput");
    await resume.click();
    await gate.waitFor();
    assert.match(await page.locator("#outputGateTitle").textContent(), /共有/);
    assert.equal(await prompt.isVisible(), false);
    await page.locator("#cancelOutput").click();
    assert.equal(await resume.isVisible(), false);
    assert.equal(page.context().pages().length, pageCount);
    await page.reload();
    assert.equal(await resume.isVisible(), false);
    assert.equal(await page.locator("#reviewProgress").evaluate((e) => e.value), 2);
  });
});

test("the empty share dialog points to the first step before allowing a handoff", { timeout: 20_000 }, async () => {
  await withLocalReader(1, async (page, id) => {
    await page.evaluate(async (id) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      await draftStore.put({ ...draft, steps: [], screenshots: [] });
    }, id);
    await page.reload();
    await page.locator("#share").click();
    await page.locator("#outputGate[open]").waitFor();
    assert.match(await page.locator("#outputSummary").textContent(), /手順がまだありません/);
    await page.getByText("共有するには、最初の手順を追加してください。").waitFor();
    assert.equal(await page.locator("#startShare").isDisabled(), true);
    await page.locator("#outputIssues button").click();
    await page.locator("#detail textarea").fill("予約を選びます。");
    await page.waitForFunction(() => document.activeElement.matches("#detail textarea"));
    await page.locator("#resumeOutput").click();
    await page.locator("#startShare:enabled").waitFor();
  });
});


test("phone single-step view crops the protected canvas and drops the close-up when navigating", { timeout: 25_000 }, async () => {
  await withLocalReader(2, async (page, draftId) => {
    await page.evaluate(async (id) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      draft.screenshots[0].annotations = [{
        id: "ring", type: "rectangle", x: .68, y: .08, width: .18, height: .16, color: "#dc2626", strokeWidth: 3
      }];
      await draftStore.put(draft);
    }, draftId);
    await page.reload();
    await page.setViewportSize({ width: 320, height: 680 });
    await page.locator("#previewManual").click();
    await page.locator("#readerSteps .reader-visual[data-painted]").first().waitFor();
    await page.locator("#readerMode").click();
    const detail = page.locator(".reader-closeup canvas");
    await detail.waitFor();
    const pixel = await detail.evaluate((canvas) => {
      const x = Math.floor(canvas.width / 2);
      const y = Math.floor(canvas.height / 2);
      return [...canvas.getContext("2d").getImageData(x, y, 1, 1).data];
    });
    assertOpaqueMask(pixel);
    await page.locator("#readerNext").click();
    assert.equal(await detail.count(), 0);
    await page.locator("#readerPrev").click();
    await detail.waitFor();
    await page.setViewportSize({ width: 1024, height: 768 });
    await detail.waitFor({ state: "detached" });
    await page.setViewportSize({ width: 390, height: 844 });
    await detail.waitFor();
    await page.locator("#readerMode").click();
    assert.equal(await detail.count(), 0);
  });
});

test("short single-step previews keep the target and zoom action beside long directions", { timeout: 30_000 }, async () => {
  await withLocalReader(2, async (page, draftId) => {
    await page.evaluate(async (id) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      draft.steps[0].instruction = "日付、担当者と予約内容を確認して「予約を確定」を押します。\n" + "選択中の予定が正しいか、もう一度確認してください。".repeat(5);
      await draftStore.put(draft);
    }, draftId);
    await page.reload();
    await page.locator("#previewManual").click();
    await page.locator("#readerSteps .reader-visual[data-painted]").first().waitFor();
    await page.locator("#readerMode").click();
    const active = page.locator("#readerSteps section:visible");
    await active.locator(".reader-context").waitFor();
    for (const [width, height] of [[480, 320], [568, 320], [640, 360], [769, 430], [844, 390], [1024, 560]]) {
      await page.setViewportSize({ width, height });
      const result = await active.evaluate(async (section) => {
        await Promise.all(section.getAnimations().map((a) => a.finished.catch(() => {})));
        const scroller = document.querySelector("#readerScroll");
        const bounds = scroller.getBoundingClientRect();
        const measure = (key) => section.querySelector(key).getBoundingClientRect();
        const image = measure(".reader-visual"), zoom = measure(".reader-enlarge"), text = measure(".reader-context");
        return {
          visible: image.top >= bounds.top - 1 && image.height >= 100 && image.bottom <= bounds.bottom + 1,
          beside: image.left > text.right && image.bottom <= zoom.top + 1,
          zoom: zoom.bottom <= bounds.bottom + 1 && zoom.height >= 44 && zoom.width >= 44,
          fits: scroller.scrollWidth <= scroller.clientWidth + 1,
          scrollable: text.bottom <= bounds.top + scroller.scrollHeight + 1
        };
      });
      assert.deepEqual(result, { visible: true, beside: true, zoom: true, fits: true, scrollable: true }, width + "x" + height);
    }
    await active.locator(".reader-enlarge").click();
    await page.locator("#readerZoom[open]").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#readerNext").click();
    assert.equal(await active.count(), 1);
    assert.equal(await active.getAttribute("data-index"), "1");
  });
});

test("preview keeps the requested heading in view while cropped screenshots replace placeholder sizes", { timeout: 25_000 }, async () => {
  await withLocalReader(5, async (page, id) => {
    await page.evaluate(async id => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      const cropped = document.createElement("canvas");
      cropped.width = 1220;
      cropped.height = 158;
      draft.screenshots[3].dataUrl = cropped.toDataURL();
      draft.steps[4].instruction = "更新後の表示を確認します。\n予約に表示された日付とお客様のお名前を照合します。";
      await draftStore.put(draft);
    }, id);
    await page.reload();
    await page.setViewportSize({ width: 1366, height: 768 });
    await selectStep(page, "step-5");
    await page.locator("#previewManual").click();
    await page.locator("#readerSteps section:last-child [data-painted]").waitFor();
    await page.waitForFunction(() => document.querySelector('#readerSteps section[data-index="3"] .reader-visual').style.aspectRatio.includes("1220"));
    const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await frames();
    const top = () => page.locator("#readerSteps section:last-child h3").evaluate(el =>
      el.getBoundingClientRect().top - document.querySelector("#readerScroll").getBoundingClientRect().top);
    assert.ok(await top() >= 0, "the previous crop must not scroll the chosen instruction out of sight");
    await page.locator("#readerScroll").evaluate(el => { el.scrollTop = 0; });
    await frames();
    assert.equal(await page.locator("#readerPosition").innerText(), "手順 1 / 5");
  });
});

test("a short penultimate step remains the edit target at the reader's scroll limit", { timeout: 25_000 }, async () => {
  await withLocalReader(8, async (page, draftId) => {
    await page.evaluate(async (id) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      for (const step of draft.steps.slice(-2)) {
        delete step.screenshotId;
        step.imageState = { status: "none", version: 1, attempts: 0 };
      }
      draft.screenshots = draft.screenshots.slice(0, -2);
      await draftStore.put(draft);
    }, draftId);
    await page.reload();
    const frames = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
    await page.locator("#previewManual").click();
    await page.locator("#readerSteps [data-painted]").first().waitFor();
    await page.locator("#readerToc button").nth(6).click();
    await frames();
    assert.equal(await page.locator("#readerPosition").textContent(), "手順 7 / 8");
    await page.locator("#editFromPreview").click();
    assert.equal(await page.locator("#detail article").getAttribute("data-step-id"), "step-7");
    await page.locator("#previewManual").click();
    await frames();
    assert.equal(await page.locator("#readerPosition").textContent(), "手順 7 / 8");
    await page.locator("#readerScroll").evaluate((node) => { node.scrollTop = 0; });
    await frames();
    assert.equal(await page.locator("#readerPosition").textContent(), "手順 1 / 8");
  });
});

test("preview practice follows the painted rectangles across sizes, keeps masks and leaves the draft unchanged", { timeout: 45_000 }, async () => {
  await withLocalReader(3, async (page, id) => {
    const read = () => page.evaluate(async id => (await import("/storage/draft-store.js")).draftStore.get(id), id);
    await page.locator("#previewManual").click();
    assert.equal(await page.locator("#readerPractice").isVisible(), false, "no rectangle to practice");
    await page.locator("#backToEdit").click();
    await page.evaluate(async id => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      const box = { id: "target", type: "rectangle", x: .68, y: .08, width: .18, height: .16, color: "#dc2626", strokeWidth: 3 };
      draft.steps[0].instruction = "日時と担当者を照合し、「次へ」を押します。\n予約内容を確認してください。編集画面が開きます。ここではまだ保存されません。";
      draft.screenshots[0].annotations = [box];
      draft.screenshots[2].annotations = [{ ...box, id: "left", x: 0, y: .93, width: .022, height: .036 }, { ...box, id: "right", x: .82 }];
      await draftStore.put(draft);
    }, id);
    await page.reload();
    const saved = await read();
    const button = page.locator("#readerPractice");
    const target = page.locator(".reader-target");
    const where = async n => assert.equal(await page.locator("#readerPosition").innerText(), "手順 " + n + " / 3");
    await selectStep(page, "step-2");
    await page.locator("#previewManual").click();
    assert.equal(await target.count(), 0);
    await button.click();
    await where(1);
    await target.waitFor();
    assert.equal(await button.getAttribute("aria-pressed"), "true");
    assert.match(await page.locator("#practiceHint").innerText(), /実際の画面/);
    for (const [width, height] of [[1366, 768], [844, 390], [480, 320], [320, 680], [390, 844], [1024, 768]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => {
        const b = document.querySelector(".reader-target");
        const canvas = b?.parentElement.querySelector("canvas");
        if (!canvas) return false;
        const rect = canvas.getBoundingClientRect();
        const scale = Math.min(rect.width / canvas.width, rect.height / canvas.height);
        const x = rect.x + rect.width / 2 + (.77 - .5) * canvas.width * scale;
        const y = rect.y + rect.height / 2 + (.16 - .5) * canvas.height * scale;
        const mark = b.querySelector("span").getBoundingClientRect();
        return Math.abs(mark.x + mark.width / 2 - x) <= 1 && Math.abs(mark.y + mark.height / 2 - y) <= 1;
      });
      if (width === 480) {
        const fits = await page.locator("#readerSteps section:visible .reader-context").evaluate(el =>
          el.getBoundingClientRect().bottom <= document.querySelector("#readerScroll").getBoundingClientRect().bottom);
        assert.equal(fits, true, "keep short instructions and the pre-save warning together on the short viewport");
      }
      const hit = await target.boundingBox();
      assert.ok(hit.width >= 43.9 && hit.height >= 43.9, "the touch target remains usable");
      assert.equal(await page.locator(".reader-bar").evaluate(el => el.scrollWidth <= el.clientWidth), true);
      assertOpaqueMask(await target.evaluate(b => [...b.parentElement.querySelector("canvas").getContext("2d").getImageData(720, 80, 1, 1).data]));
      assert.equal(await page.locator("#readerSteps img").count(), 0);
    }
    // A touch on a different step can still be part of a multi-click sequence.
    await target.dispatchEvent("click", { detail: 2, bubbles: true });
    await where(2);
    assert.equal(await target.count(), 0, "a step without rectangles cannot reuse the last hit target");
    await page.locator("#readerNext").click();
    await where(3);
    await target.waitFor();
    assert.equal(await target.getAttribute("aria-describedby"), "reader-heading-2");
    await target.press("Enter");
    await where(3);
    assert.match(await target.getAttribute("aria-label"), /2.*2/);
    await target.press("Space");
    await page.locator("#practiceDone").waitFor();
    assert.equal(await target.count(), 0);
    assert.match(await page.locator("#practiceResult").innerText(), /3 \/ 3/);
    assert.equal(await page.locator("#practiceResume").isVisible(), false);
    await page.locator("#practiceReplay").click();
    await page.locator("#readerToc button").last().click();
    await target.press("Enter");
    assert.equal(await button.getAttribute("aria-label"), "閲覧に戻る");
    assert.match(await page.locator("#practiceNotice").innerText(), /閲覧に戻る.*中断.*編集でリセット/);
    await button.click();
    assert.equal(await button.getAttribute("aria-label"), "練習を再開");
    for (const id of ["backToEdit", "editFromPreview"]) {
      assert.match(await page.locator("#" + id).getAttribute("aria-description"), /最初から/);
    }
    await page.locator("#readerToc button").first().click();
    await button.click();
    await where(3);
    await target.waitFor();
    assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 1);
    assert.match(await target.getAttribute("aria-label"), /2.*2/, "switching to reading does not discard the first tap");
    assert.equal(await page.locator("#readerNext").getAttribute("aria-label"), "飛ばして結果へ");
    await page.locator("#readerNext").click();
    await page.locator("#practiceDone").waitFor();
    assert.equal(await page.locator("#practiceDone > span").isVisible(), false);
    assert.match(await page.locator("#practiceResult").innerText(), /1 \/ 3/);
    await page.locator("#practiceResume").click();
    await where(1);
    await target.click();
    await where(3);
    await target.waitFor();
    assert.match(await target.getAttribute("aria-label"), /2.*2/);
    await target.click();
    await page.locator("#practiceDone").waitFor();
    // Replay started at step 3. Finishing the remaining targets did not
    // show the intervening illustration on step 2 of this run.
    assert.equal(await page.locator("#practiceDone > span").isVisible(), false);
    assert.match(await page.locator("#practiceResult").innerText(), /3 \/ 3.*手順2.*表示/);
    await page.locator("#practiceResume").click();
    await where(2);
    await page.locator("#readerSteps section:visible [data-painted]").waitFor();
    assert.equal(await target.count(), 0);
    await page.locator("#readerNext").click();
    await page.locator("#practiceDone[data-complete]").waitFor();
    assert.equal(await page.locator("#practiceDone > span").isVisible(), true);
    assert.match(await page.locator("#practiceResult").innerText(), /3 \/ 3/);
    await page.locator("#practiceReplay").click();
    await where(1);
    await target.waitFor();
    await page.locator("#readerSteps section:visible .reader-enlarge").click();
    await page.locator("#readerZoom[open]").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#readerZoom").waitFor({ state: "hidden" });
    await where(1);
    await button.click();
    assert.equal(await target.count(), 0);
    assert.equal(await page.locator("#readerMode").getAttribute("aria-pressed"), "false");
    await page.locator("#backToEdit").click();
    await page.locator("#previewManual").click();
    assert.equal(await button.getAttribute("aria-pressed"), "false");
    assert.deepEqual(await read(), saved);
  });
});

test("preview practice skips missing images and stale targets during fast navigation", { timeout: 30_000 }, async () => {
  await withLocalReader(3, async (page, id) => {
    await page.evaluate(async id => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      for (const screenshot of draft.screenshots) screenshot.annotations = [
        { id: "box", type: "rectangle", x: .3, y: .5, width: .1, height: .17, color: "#dc2626", strokeWidth: 3 }
      ];
      draft.screenshots[1].dataUrl = "data:image/png;base64,AA==";
      await draftStore.put(draft);
    }, id);
    await page.reload();
    await page.locator("#previewManual").click();
    await page.locator("#readerMode").click();
    await page.locator("#readerPractice").click();
    await page.locator(".reader-target").waitFor();
    await page.evaluate(() => {
      const stale = document.querySelector(".reader-target");
      document.querySelector("#readerNext").click();
      stale.click();
    });
    await page.locator("#readerSteps section:visible .reader-warning").waitFor();
    assert.equal(await page.locator(".reader-target").count(), 0);
    assert.match(await page.locator("#practiceHint").innerText(), /次へ/);
    await page.keyboard.press("ArrowRight");
    await page.locator(".reader-target").waitFor();
    await page.locator("#readerNext").click();
    await page.locator("#practiceDone").waitFor();
    assert.match(await page.locator("#practiceResult").innerText(), /0 \/ 3.*画像/);
    assert.equal(await page.locator("#practiceDone > span").isVisible(), false);
    assert.equal(await page.locator("#practiceResume").isVisible(), true);
    await page.locator("#readerPractice").click();
    assert.equal(await page.locator("#readerMode").getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("#readerPosition").innerText(), "手順 3 / 3");
    await page.locator("#editFromPreview").click();
    await page.locator("#step-step-3").waitFor();
  });
});

test("the local reader displays only painted pixels, preserves the selected step and works at phone width", { timeout: 35_000 }, async () => {
  await withLocalReader(11, async (page) => {
    const click = (selector) => page.locator(selector).click();
    const waitForPaint = () => page.locator("#readerSteps section:visible [data-painted=true]").first().waitFor();
    const blackout = (selector) => page.locator(selector).evaluate((canvas) =>
      [...canvas.getContext("2d").getImageData(720, 80, 1, 1).data]);
    await selectStep(page, "step-3");
    await page.locator("#detail textarea").fill("設定画面を開きます。\n入力内容を確認します。");
    await click("#previewManual");
    await page.locator("#readerSteps section[data-index='2'] [data-painted=true]").waitFor();
    assert.equal(await page.locator("#readerToc [aria-current]").textContent(), "3. 設定画面を開きます。");
    assert.equal(await page.locator("#readerSteps .reader-context").textContent(), "入力内容を確認します。");
    assert.equal(await page.locator("#readerSteps img").count(), 0, "no original bitmap is embedded");
    assertOpaqueMask(await blackout("#readerSteps section[data-index='2'] canvas"));
    await click("#readerMode");
    assert.equal(await page.locator("#readerSteps section:visible").count(), 1);
    await page.keyboard.press("ArrowRight");
    await waitForPaint();
    assert.equal(await page.locator("#readerPosition").textContent(), "手順 4 / 11");
    for (const width of [1024, 390, 320]) {
      await page.setViewportSize({ width, height: width === 320 ? 680 : 840 });
      await waitForPaint();
      const visual = page.locator("#readerSteps section:visible .reader-visual");
      if (width <= 390) {
        const { width: w, height } = await visual.boundingBox();
        assert.ok(Math.abs(w / height - 16 / 9) < .05, "a landscape screenshot must not sit in a tall empty frame");
      }
      await click("#readerSteps section:visible .reader-enlarge");
      assertOpaqueMask(await blackout("#zoomCanvas"));
      await click("#zoomBigger");
      await page.keyboard.press("ArrowRight");
      assert.equal(await page.locator("#readerPosition").textContent(), "手順 4 / 11", "pan must not advance a step");
      await click("#zoomNatural");
      assert.equal(await page.locator("#actualZoom").textContent(), "100%");
      await click("#zoomFit");
      assert.ok(await page.locator("#readerZoom footer").evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => document.querySelector("#zoomCanvas").width === 1);
      assert.equal(await page.locator("#manualPreview").isVisible(), true);
      assert.equal(await page.locator(".reader-enlarge:focus").count(), 1);
    }
    await click("#editFromPreview");
    await page.waitForFunction(() => !document.querySelector("#readerSteps canvas"));
    assert.equal(await page.locator("#step-step-4 textarea").inputValue(), "手順 4");
    assert.equal(await page.locator("#detail textarea:focus").count(), 1);
  });
});

test("step cleanup is opt-in, excludes edited or final screens and is reversible as one change", { timeout: 35_000 }, async () => {
  await withLocalReader(12, async (page, id) => {
    await page.evaluate(async (id) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      for (const [index, step] of draft.steps.entries()) {
        const image = draft.screenshots[index];
        image.masks = [];
        step.at = 1000 + index * 400;
        step.kind = index % 2 === 0 ? "click" : "navigation";
        step.imageState = { status: "protected", version: 1, attempts: 1, reason: null };
        step.privacyReview = { reviewRequired: true, reasonCodes: ["manual_image_review"] };
        image.privacyReview = { ...step.privacyReview };
        if (step.kind === "navigation") step.instruction = "次のページへ移動する";
        else image.annotations = [{ id: "box", type: "rectangle", x: .1, y: .2, width: .2, height: .3, color: "#dc2626", strokeWidth: 3 }];
      }
      draft.steps[5].instruction = "この画面は確認に必要です";
      draft.screenshots[7].masks = [{ id: "kept", x: .1, y: .1, width: .1, height: .1 }];
      draft.steps[9].imageState.version = 2;
      await draftStore.put(draft);
    }, id);
    await page.reload();
    const click = (selector) => page.locator(selector).click();
    const ids = () => page.locator("#steps button").evaluateAll((buttons) => buttons.map((el) => el.dataset.stepId));
    await page.locator("#organizeSteps").waitFor();
    const original = await ids();
    assert.match(await page.locator("#organizeSteps").textContent(), /途中の画面を外す/);
    await click("#organizeSteps");
    assert.match(await page.locator("#cleanupHint").textContent(), /この手順書から直接外します/);
    assert.deepEqual(await page.locator("#cleanupChoices input").evaluateAll((boxes) => boxes.map((b) => b.value)), ["step-2", "step-4"]);
    await page.keyboard.press("Escape");
    assert.deepEqual(await ids(), original);
    await click("#organizeSteps");
    await page.locator("#cleanupChoices input").last().uncheck();
    assert.equal(await page.locator("#cleanupResult").textContent(), "12手順 → 11手順");
    await page.locator("#cleanupChoices button").first().click();
    await page.locator("#step-step-2").waitFor();
    await click("#organizeSteps");
    assert.equal(await page.locator("#cleanupChoices input").last().isChecked(), false, "inspecting a step must retain exclusions");
    assert.equal(await page.locator("#cleanupResult").textContent(), "12手順 → 11手順");
    await click("#applyCleanup");
    await page.locator("#saveState[data-state=saved]").waitFor();
    assert.deepEqual(await ids(), original.filter((item) => item !== "step-2"));
    assert.equal(await page.locator("#reviewCount").textContent(), "画像確認 0 / 11");
    await click("#undo");
    assert.deepEqual(await ids(), original);
    await click("#organizeSteps");
    assert.equal(await page.locator("#cleanupChoices input").count(), 2);
    await page.keyboard.press("Control+z");
    assert.equal(await page.locator("#cleanupDialog").isVisible(), true);
    await page.keyboard.press("Escape");
    await click("#redo");
    await page.locator("#saveState[data-state=saved]").waitFor();
    await page.reload();
    await page.locator("#steps button").first().waitFor();
    assert.deepEqual(await ids(), original.filter((item) => item !== "step-2"));
    assert.deepEqual((await readScreenshot(page, id, "image-8")).masks.map((mask) => mask.id), ["kept"]);
    assert.equal(await readScreenshot(page, id, "image-2"), undefined);
    await click("#jumpReview");
    assert.equal(await page.locator("#step-step-3").isVisible(), true);
  });
});

test("a broken screenshot in the local reader has an actionable warning and no raw fallback", { timeout: 20_000 }, async () => {
  await withLocalReader(3, async (page, id) => {
    await page.evaluate(async (id) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      draft.screenshots[1].dataUrl = "data:image/png;base64,Qg==";
      await draftStore.put(draft);
    }, id);
    await page.reload();
    await page.locator("#previewManual").click();
    await page.locator("#readerMode").click();
    await page.locator("#readerNext").click();
    const section = page.locator("#readerSteps section:visible");
    await section.getByText(/画像を表示できません/).waitFor();
    assert.equal(await section.locator("img, canvas, .reader-enlarge").count(), 0);
    await page.locator("#editFromPreview").click();
    assert.equal(await page.locator("#step-step-2").isVisible(), true);
  });
});

test("selected-only preview contains portrait images and releases the previous pixel buffer", { timeout: 35_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = "http://127.0.0.1:" + server.address().port;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  const draftId = "editor-preview-buffer-regression";
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1024, height: 768 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(6_000);
    await seedImageEditorDraft(page, baseUrl, draftId);
    const portraitDataUrl = await page.evaluate(() => {
      const canvas = document.createElement("canvas"); canvas.width = 240; canvas.height = 1200;
      const context = canvas.getContext("2d"); context.fillStyle = "#eaf8fb"; context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = "#087f7a"; context.fillRect(42, 120, 156, 960);
      return canvas.toDataURL("image/png");
    });
    await page.evaluate(async ({ draftId: currentDraftId, portrait }) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(currentDraftId);
      draft.screenshots.find((screenshot) => screenshot.id === "image-1").dataUrl = portrait;
      await draftStore.put(draft);
    }, { draftId, portrait: portraitDataUrl });
    await page.reload();

    const preview = page.locator("#step-step-1 .screenshot-preview");
    const canvas = page.locator("#step-step-1 .screenshot-canvas");
    await page.waitForFunction(() => {
      const target = document.querySelector("#step-step-1 .screenshot-canvas");
      return target?.width === 240 && target?.height === 1200 && target?.dataset.previewRendered === "true";
    });
    const firstFrame = await preview.boundingBox();
    assert.ok(firstFrame && Math.abs(firstFrame.width / firstFrame.height - 16 / 9) < .03, "画像の縦横比にかかわらずプレビュー枠を固定する");
    assert.equal(await canvas.evaluate((element) => element.style.aspectRatio), "", "canvasへ画像ごとの比率を設定しない");

    await canvas.evaluate((element) => { globalThis.__previousPreview = element; });
    await selectStep(page, "step-22");
    assert.equal(await page.locator(".step-article").count(), 1, "画像は選択手順の1枚だけを描画する");
    assert.equal(await page.evaluate(() => globalThis.__previousPreview.isConnected), false);
    assert.equal(await page.evaluate(() => globalThis.__previousPreview.width), 1, "非選択画像のpixel bufferを解放する");
    await selectStep(page, "step-1");
    await page.waitForFunction(() => {
      const target = document.querySelector("#step-step-1 .screenshot-canvas");
      return target?.width === 240 && target?.height === 1200 && target?.dataset.previewRendered === "true";
    });
    const restoredFrame = await preview.boundingBox();
    assert.ok(restoredFrame && Math.abs(restoredFrame.width / restoredFrame.height - 16 / 9) < .03, "再表示時も目次の移動先を変えない");
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("editor navigation and image edits persist exact annotation and mask coordinates", { timeout: 45_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = "http://127.0.0.1:" + server.address().port;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  const draftId = "editor-image-workspace-regression";
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1366, height: 768 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(4_000);
    await seedImageEditorDraft(page, baseUrl, draftId);
    assert.equal(await page.locator("h1#editor-heading").textContent(), "手順書を編集");
    assert.equal(await page.evaluate(() => document.activeElement?.id), "editor-heading", "編集画面の初期フォーカスはページ見出しから開始する");

    await page.locator('#steps button[data-step-id="step-17"][aria-controls="workSurface"]').click();
    await page.waitForFunction(() => {
      const article = document.querySelector("#step-step-17");
      return article && article.getBoundingClientRect().top >= 0 && article.getBoundingClientRect().top < innerHeight;
    });
    const step17Box = await page.locator("#step-step-17").boundingBox();
    assert.ok(step17Box && step17Box.y < 160, "手順17の画像を同じ作業領域で編集する");
    assert.equal(await page.locator("#step-step-18").count(), 0, "長い本文へ全手順を並べない");
    await page.locator("#step-step-17 textarea").fill("手順17の説明を保持");
    assert.equal(await page.locator("#step-step-17 textarea").inputValue(), "手順17の説明を保持");
    await page.locator('#steps button[data-step-id="step-1"][aria-controls="workSurface"]').click();
    await page.locator("#step-step-1").scrollIntoViewIfNeeded();
    assert.equal(await page.locator(".step-article").count(), 1);

    await openImageEditor(page);
    const canvas = page.locator("#imageEditorCanvas");
    await page.locator('[data-editor-tool="text"]').click();
    await dragCanvas(page, canvas, .05, .05, .05, .05);
    await page.locator("[data-editor-text]").fill("保存する文字");
    await page.locator("[data-editor-font-size]").fill("32");
    await page.locator("[data-editor-font-size]").press("Enter");
    assert.equal(await page.locator("#imageEditorDialog").isVisible(), true, "文字サイズ入力中のEnterでdialogを閉じない");

    await page.locator('[data-editor-tool="rectangle"]').click();
    await dragCanvas(page, canvas, .1, .35, .3, .5);
    await page.locator('[data-editor-tool="ellipse"]').click();
    await dragCanvas(page, canvas, .45, .35, .65, .5);
    await page.locator('[data-editor-tool="arrow"]').click();
    await dragCanvas(page, canvas, .4, .8, .15, .65);
    await page.locator('[data-editor-tool="mask"]').click();
    await dragCanvas(page, canvas, .35, .15, .5, .25);
    assert.equal(await page.locator("[data-editor-selection] > div").count(), 6);
    await page.locator("[data-editor-save]").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });

    const firstSaved = await readScreenshot(page, draftId);
    assert.deepEqual(firstSaved.annotations.map((item) => item.type).sort(), ["arrow", "ellipse", "rectangle", "text"]);
    const firstText = firstSaved.annotations.find((item) => item.type === "text");
    assert.equal(firstText.text, "保存する文字");
    assert.equal(firstText.fontSize, 32);
    const firstArrow = firstSaved.annotations.find((item) => item.type === "arrow");
    assert.ok(firstArrow.x1 > firstArrow.x2, "逆向き矢印の向きを保存する");
    assert.equal(firstSaved.masks.length, 2);
    assert.deepEqual(firstSaved.masks.find((item) => item.id === "original-mask-1"), { id: "original-mask-1", x: .72, y: .12, width: .1, height: .08 }, "既存maskを元の座標で保持する");

    await openImageEditor(page);
    const selectRow = async (index) => {
      const row = page.locator("[data-editor-selection] > div").nth(index);
      await row.scrollIntoViewIfNeeded();
      await row.locator("button").first().click();
    };
    const beforeTransforms = structuredClone(await readScreenshot(page, draftId));
    await page.locator('[data-editor-tool="select"]').click();
    await selectRow(1);
    await dragCanvas(page, canvas, .2, .42, .25, .47);
    await selectRow(2);
    const ellipseBefore = beforeTransforms.annotations.find((item) => item.type === "ellipse");
    await dragCanvas(page, canvas, ellipseBefore.x + ellipseBefore.width - .01, ellipseBefore.y + ellipseBefore.height - .01, ellipseBefore.x + ellipseBefore.width + .1, ellipseBefore.y + ellipseBefore.height + .1);
    await selectRow(3);
    const arrowBefore = beforeTransforms.annotations.find((item) => item.type === "arrow");
    const arrowBounds = { x: Math.min(arrowBefore.x1, arrowBefore.x2), y: Math.min(arrowBefore.y1, arrowBefore.y2), width: Math.abs(arrowBefore.x2 - arrowBefore.x1), height: Math.abs(arrowBefore.y2 - arrowBefore.y1) };
    await dragCanvas(page, canvas, arrowBounds.x + arrowBounds.width - .01, arrowBounds.y + arrowBounds.height - .01, arrowBounds.x + arrowBounds.width + .1, arrowBounds.y + arrowBounds.height + .1);
    await selectRow(4);
    const maskBefore = beforeTransforms.masks.find((item) => item.id !== "original-mask-1");
    await dragCanvas(page, canvas, maskBefore.x + maskBefore.width / 2, maskBefore.y + maskBefore.height / 2, maskBefore.x + maskBefore.width / 2 + .06, maskBefore.y + maskBefore.height / 2 + .06);
    await page.locator("[data-editor-save]").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });

    const moved = await readScreenshot(page, draftId);
    const newMaskAfterMove = moved.masks.find((item) => item.id !== "original-mask-1");
    assert.ok(newMaskAfterMove.x !== maskBefore.x || newMaskAfterMove.y !== maskBefore.y, "new mask move must change coordinates before deletion");
    await openImageEditor(page);
    await selectRow(5);
    const maskBeforeResize = moved.masks.find((item) => item.id !== "original-mask-1");
    await dragCanvas(page, canvas, maskBeforeResize.x + maskBeforeResize.width - .01, maskBeforeResize.y + maskBeforeResize.height - .01, maskBeforeResize.x + maskBeforeResize.width + .05, maskBeforeResize.y + maskBeforeResize.height + .05);
    await page.locator("[data-editor-save]").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    const resized = await readScreenshot(page, draftId);
    const newMaskAfterResize = resized.masks.find((item) => item.id !== "original-mask-1");
    assert.ok(newMaskAfterResize.width > maskBeforeResize.width && newMaskAfterResize.height > maskBeforeResize.height, "new mask resize must persist width and height");
    await openImageEditor(page);
    await page.locator("[data-editor-selection] > div").nth(4).locator("[data-editor-delete]").click();
    await page.locator("[data-editor-save]").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });

    const transformed = await readScreenshot(page, draftId);
    const beforeRectangle = beforeTransforms.annotations.find((item) => item.type === "rectangle");
    const afterRectangle = transformed.annotations.find((item) => item.type === "rectangle");
    assert.ok(afterRectangle.x !== beforeRectangle.x || afterRectangle.y !== beforeRectangle.y, "四角の移動座標を保存する");
    const beforeEllipse = beforeTransforms.annotations.find((item) => item.type === "ellipse");
    const afterEllipse = transformed.annotations.find((item) => item.type === "ellipse");
    assert.ok(afterEllipse.width > beforeEllipse.width && afterEllipse.height > beforeEllipse.height, "丸のresize寸法を保存する");
    const afterArrow = transformed.annotations.find((item) => item.type === "arrow");
    assert.ok(afterArrow.x1 > afterArrow.x2 && afterArrow.x1 !== arrowBefore.x1 && afterArrow.x2 === arrowBefore.x2, "逆向き矢印のresizeで向きを維持する");
    assert.equal(transformed.masks.length, 1, "既存mask削除を保存する");

    await page.reload();
    await openImageEditor(page);
    assert.equal(await page.locator("[data-editor-selection] > div").count(), 5, "保存後reloadでも注釈を再編集できる");
    await page.locator("[data-editor-cancel]").first().click();
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("image editor cancel, empty text, and save retry preserve draft values", { timeout: 30_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = "http://127.0.0.1:" + server.address().port;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  const draftId = "editor-image-cancel-retry";
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true });
    const page = await context.newPage();
    page.setDefaultTimeout(4_000);
    await seedImageEditorDraft(page, baseUrl, draftId);
    await openImageEditor(page);
    await page.locator('[data-editor-tool="text"]').click();
    await dragCanvas(page, page.locator("#imageEditorCanvas"), .08, .08, .08, .08);
    const textField = page.locator("[data-editor-text]");
    await textField.fill("");
    await textField.fill("再入力した文字");
    await page.locator("[data-editor-font-size]").fill("32");
    const baseline = await readScreenshot(page, draftId);
    await page.keyboard.press("Escape");
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    assert.deepEqual(await readScreenshot(page, draftId), baseline, "cancel/EscでIDBを変更しない");

    await openImageEditor(page);
    const originalPut = await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      globalThis.__originalPut = draftStore.put;
      draftStore.put = async () => { throw new Error("synthetic failure"); };
      return true;
    });
    assert.equal(originalPut, true);
    await page.locator("[data-editor-tool=\"text\"]").click();
    await dragCanvas(page, page.locator("#imageEditorCanvas"), .12, .12, .12, .12);
    await page.locator("[data-editor-text]").fill("保存再試行");
    await page.locator("[data-editor-font-size]").fill("10");
    await page.locator("[data-editor-save]").click();
    await page.getByText("画像を保存できませんでした。編集内容を保持しています。もう一度保存してください。", { exact: true }).waitFor();
    assert.equal(await page.locator("[data-editor-text]").inputValue(), "保存再試行");
    assert.equal(await page.locator("[data-editor-font-size]").inputValue(), "10");
    for (const width of [1440, 1024, 390]) {
      await page.setViewportSize({width, height:900});
      assert.ok(await page.locator("#saveState").evaluate(node => { const box=node.getBoundingClientRect(); return box.top >= 0 && box.bottom <= innerHeight; }), "保存失敗の状態が画面上端で切れない");
      assert.ok(await page.locator("#retrySave").evaluate(node => { const box=node.getBoundingClientRect(), header=document.querySelector('.editor-header').getBoundingClientRect(); return box.top >= header.top && box.bottom <= header.bottom; }), "再試行はヘッダー内に収まる");
      assert.ok(await page.locator("#retrySave").evaluate(node => node.getBoundingClientRect().height >= 44));
      assert.ok(await page.locator("#status").evaluate(node => node.scrollWidth <= node.clientWidth && node.scrollHeight <= node.clientHeight + 1), "保存失敗の説明を省略しない");
      await captureEditorEvidence(page, "image-save-failed-" + width, { failure: "synthetic-IDB-write", stateFullyVisible:true });
    }
    await page.setViewportSize({width:1280,height:720});
    await captureEditorEvidence(page, "image-save-failed", { operation: "apply-image-text", failure: "synthetic-IDB-write", editorStillOpen: await page.locator("#imageEditorDialog").isVisible() });
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      draftStore.put = globalThis.__originalPut;
    });
    await page.locator("#retrySave").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    const retried = await readScreenshot(page, draftId);
    assert.equal(retried.annotations.find((item) => item.type === "text")?.text, "保存再試行");
    assert.equal(retried.annotations.find((item) => item.type === "text")?.fontSize, 10);
    await captureEditorEvidence(page, "image-save-retried", { operation: "retry-same-image-edit", persistedTextMatches: retried.annotations.some((item) => item.type === "text" && item.text === "保存再試行" && item.fontSize === 10) });

    await openImageEditor(page);
    const savingRow = page.locator("[data-editor-selection] > div").first();
    await savingRow.scrollIntoViewIfNeeded();
    const savingButton = savingRow.locator("button").first();
    await savingButton.focus();
    await savingButton.press("Enter");
    await page.locator("[data-editor-text]").fill("保存中も保持");
    await page.locator("[data-editor-font-size]").fill("32");
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      globalThis.__pendingPut = null;
      globalThis.__putCalls = 0;
      draftStore.put = async (candidate) => {
        globalThis.__putCalls += 1;
        return new Promise((resolve) => { globalThis.__pendingPut = { candidate, resolve }; });
      };
    });
    await page.locator("[data-editor-save]").click();
    await page.waitForFunction(() => globalThis.__pendingPut !== null && globalThis.__putCalls === 1);
    const editorControls = page.locator("[data-editor-tool], [data-editor-text], [data-editor-font-size], [data-editor-selection] button, [data-editor-save]");
    assert.ok(await editorControls.evaluateAll((elements) => elements.every((element) => element.disabled)), "保存中は編集入力・一覧・保存をdisabledにする");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#imageEditorDialog").isVisible(), true, "保存中のEscapeでdialogを閉じない");
    assert.match(await page.locator("#status").textContent(), /保存しています/);
    await captureEditorEvidence(page, "image-save-pending", { operation: "delayed-IDB-write-and-Escape", writeCalls: await page.evaluate(() => globalThis.__putCalls), controlsDisabled: await editorControls.evaluateAll((elements) => elements.every((element) => element.disabled)) });
    await page.evaluate(async () => {
      const pending = globalThis.__pendingPut;
      await globalThis.__originalPut(pending.candidate);
      pending.resolve();
    });
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    await page.reload();
    await openImageEditor(page);
    const reloadedRow = page.locator("[data-editor-selection] > div").first();
    await reloadedRow.scrollIntoViewIfNeeded();
    const reloadedButton = reloadedRow.locator("button").first();
    await reloadedButton.focus();
    await reloadedButton.press("Enter");
    assert.equal(await page.locator("[data-editor-text]").inputValue(), "保存中も保持");
    assert.equal(await page.locator("[data-editor-font-size]").inputValue(), "32");
    await page.locator("[data-editor-cancel]").first().click();
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("a pending image write preserves concurrent title, step text, order, add, and delete edits", { timeout: 25_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1024, height: 768 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(5_000);
    await page.goto(`${baseUrl}/seed.html`);
    const originalDataUrl = await page.evaluate(() => {
      const canvas = document.createElement("canvas"); canvas.width = 2; canvas.height = 2;
      const context = canvas.getContext("2d"); context.fillStyle = "#ffffff"; context.fillRect(0, 0, 2, 2);
      return canvas.toDataURL("image/png");
    });
    await page.evaluate(async (dataUrl) => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({
        id: "pending-image-concurrent-edits",
        title: "元のタイトル",
        description: "説明",
        steps: [
          { id: "step-1", order: 1, instruction: "元の手順1", screenshotId: "image-1" },
          { id: "step-2", order: 2, instruction: "元の手順2" },
          { id: "step-3", order: 3, instruction: "削除する手順" }
        ],
        screenshots: [{ id: "image-1", dataUrl, annotations: [], masks: [] }]
      });
    }, originalDataUrl);
    await page.goto(`${baseUrl}/editor/editor.html#pending-image-concurrent-edits`);
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      globalThis.__originalDraftPut = draftStore.put;
      globalThis.__pendingDraftPut = null;
      globalThis.__draftPutCalls = 0;
      draftStore.put = async (candidate) => {
        globalThis.__draftPutCalls += 1;
        if (globalThis.__draftPutCalls === 1) return new Promise((resolve) => { globalThis.__pendingDraftPut = { candidate, resolve }; });
        return globalThis.__originalDraftPut(candidate);
      };
    });
    const replacementDataUrl = await page.evaluate(() => {
      const canvas = document.createElement("canvas"); canvas.width = 2; canvas.height = 2;
      const context = canvas.getContext("2d"); context.fillStyle = "#087f7a"; context.fillRect(0, 0, 2, 2);
      return canvas.toDataURL("image/png");
    });
    await page.locator("#step-step-1 .image-upload-panel input[type=file]").setInputFiles({
      name: "replacement.png", mimeType: "image/png", buffer: Buffer.from(replacementDataUrl.split(",")[1], "base64")
    });
    await page.waitForFunction(() => globalThis.__pendingDraftPut !== null && globalThis.__draftPutCalls === 1);

    // These edits happen while the first IDB write is still unresolved. The
    // controls deliberately use the real editor event handlers so the test
    // covers the same queued persistence path as a user interaction.
    await page.locator("#title").fill("同時編集後のタイトル");
    await page.locator("#step-step-1 textarea").fill("同時編集後の説明");
    await page.locator("#addStep").click();
    await openStepMenu(page, "step-2");
    await page.locator("#step-step-2 button").filter({ hasText: "前へ移動" }).click();
    await openStepMenu(page, "step-3");
    await page.locator("#step-step-3 button").filter({ hasText: "削除" }).click();
    await page.evaluate(() => globalThis.__pendingDraftPut.resolve());
    await page.waitForFunction(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      const value = await draftStore.get("pending-image-concurrent-edits");
      return value?.title === "同時編集後のタイトル" && value.steps.length === 3 && value.steps.every((step, index) => step.order === index + 1);
    });
    const stored = await page.evaluate(async () => (await (await import("/storage/draft-store.js")).draftStore.get("pending-image-concurrent-edits")));
    assert.equal(stored.title, "同時編集後のタイトル");
    assert.equal(stored.steps.find((step) => step.id === "step-1")?.instruction, "同時編集後の説明");
    assert.equal(stored.steps.some((step) => step.id === "step-3"), false, "削除した手順を復活させない");
    assert.equal(stored.steps.some((step) => step.instruction === "新しい手順"), true, "追加した手順を保持する");
    assert.deepEqual(stored.steps.map((step) => step.id), ["step-1", "step-2", stored.steps.find((step) => step.instruction === "新しい手順")?.id]);
    assert.notEqual(stored.screenshots[0].dataUrl, originalDataUrl, "画像の変更を保持する");
    await page.locator("#saveState[data-state=saved]").waitFor();
    const undone = await replayEdit(page, stored.id, "undo");
    assert.equal(undone.title, stored.title, "undoing the image must preserve edits made during the write");
    assert.deepEqual(undone.steps.map(({ id, instruction }) => [id, instruction]), stored.steps.map(({ id, instruction }) => [id, instruction]));
    assert.equal(undone.screenshots[0].dataUrl, originalDataUrl);
    assert.notEqual(undone.steps[0].imageState?.status, "queued");
    const restored = await replayEdit(page, stored.id, "redo");
    assert.deepEqual(restored.steps, stored.steps);
    assert.deepEqual(restored.screenshots, stored.screenshots);
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("image replacement invalidates an open editor before its stale save can reuse the screenshot id", { timeout: 25_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  const draftId = "stale-image-editor-replacement";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1024, height: 768 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(5_000);
    await page.goto(`${baseUrl}/seed.html`);
    const { oldDataUrl, replacementDataUrl } = await page.evaluate(() => {
      const makeImage = (color) => {
        const canvas = document.createElement("canvas"); canvas.width = 4; canvas.height = 3;
        const context = canvas.getContext("2d"); context.fillStyle = color; context.fillRect(0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/png");
      };
      return { oldDataUrl: makeImage("#173d46"), replacementDataUrl: makeImage("#087f7a") };
    });
    await page.evaluate(async ({ draftId: currentDraftId, oldDataUrl }) => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({
        id: currentDraftId,
        title: "stale editor replacement",
        description: "",
        steps: [{ id: "stale-step", order: 1, instruction: "画像差し替え", screenshotId: "shared-id" }],
        screenshots: [{
          id: "shared-id",
          dataUrl: oldDataUrl,
          annotations: [{ id: "old-annotation", type: "text", x: .1, y: .1, width: .3, height: .1, color: "#087f7a", strokeWidth: 3, text: "旧画像の注釈", fontSize: 24 }],
          masks: [{ id: "old-mask", x: .6, y: .2, width: .2, height: .2 }]
        }]
      });
    }, { draftId, oldDataUrl });
    await page.goto(`${baseUrl}/editor/editor.html#${draftId}`);
    await openImageEditor(page, "stale-step");
    await page.locator("[data-editor-save]:not([disabled])").waitFor();
    await page.evaluate(() => {
      const originalCreateImageBitmap = globalThis.createImageBitmap;
      globalThis.__uploadBitmapStarted = false;
      globalThis.__releaseUploadBitmap = null;
      globalThis.createImageBitmap = async (...args) => {
        const bitmap = await originalCreateImageBitmap(...args);
        globalThis.__uploadBitmapStarted = true;
        await new Promise((resolve) => { globalThis.__releaseUploadBitmap = resolve; });
        return bitmap;
      };
    });
    const input = page.locator("#step-stale-step .image-upload-panel input[type=file]");
    await input.setInputFiles({ name: "replacement.png", mimeType: "image/png", buffer: Buffer.from(replacementDataUrl.split(",")[1], "base64") });
    await page.waitForFunction(() => globalThis.__uploadBitmapStarted && typeof globalThis.__releaseUploadBitmap === "function");
    await page.evaluate(() => globalThis.__releaseUploadBitmap());
    await page.getByText("画像を端末に保存しました。公開できない情報が残っていないか確認してください。", { exact: true }).waitFor();
    assert.equal(await page.locator("#imageEditorDialog").isVisible(), false, "差し替え対象Aの旧editorだけを閉じる");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-editor-trigger")), "shared-id", "対象Aの新画像編集ボタンへフォーカスを戻す");

    const replaced = await readScreenshot(page, draftId, "shared-id");
    assert.notEqual(replaced.dataUrl, oldDataUrl, "置換後は旧bitmapのdata URLを保持しない");
    assert.deepEqual(replaced.annotations, [], "置換後の新bitmapに旧dialogの注釈を引き継がない");
    assert.deepEqual(replaced.masks, [], "置換後の新bitmapに旧dialogのマスクを引き継がない");
    if (await page.locator("#imageEditorDialog").isVisible()) await page.locator("[data-editor-save]").click();
    await page.waitForTimeout(150);
    const afterStaleSave = await readScreenshot(page, draftId, "shared-id");
    assert.deepEqual(afterStaleSave.annotations, [], "置換完了後の旧dialog保存が新bitmapへ注釈を反映しない");
    assert.deepEqual(afterStaleSave.masks, [], "置換完了後の旧dialog保存が新bitmapへマスクを反映しない");
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("image upload keeps old content on failure and restores focus for add and replacement actions", { timeout: 25_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  const draftId = "image-upload-focus-contract";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1024, height: 768 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(5_000);
    await page.goto(`${baseUrl}/seed.html`);
    const { oldDataUrl, replacementDataUrl } = await page.evaluate(() => {
      const makeImage = (color) => {
        const canvas = document.createElement("canvas"); canvas.width = 4; canvas.height = 3;
        const context = canvas.getContext("2d"); context.fillStyle = color; context.fillRect(0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/png");
      };
      return { oldDataUrl: makeImage("#173d46"), replacementDataUrl: makeImage("#087f7a") };
    });
    await page.evaluate(async ({ draftId: currentDraftId, oldDataUrl }) => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({
        id: currentDraftId,
        title: "image upload focus contract",
        description: "",
        steps: [
          { id: "replace-step", order: 1, instruction: "差し替え", screenshotId: "replace-image" },
          { id: "add-step", order: 2, instruction: "追加" }
        ],
        screenshots: [{ id: "replace-image", dataUrl: oldDataUrl, annotations: [], masks: [] }]
      });
    }, { draftId, oldDataUrl });
    await page.goto(`${baseUrl}/editor/editor.html#${draftId}`);
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      globalThis.__focusContractOriginalPut = draftStore.put;
      draftStore.put = async () => { throw new Error("synthetic upload failure"); };
    });
    const replaceInput = page.locator("#step-replace-step .image-upload-panel input[type=file]");
    await openUploadPanel(page, "replace-step");
    await page.locator("#step-replace-step .image-upload-panel button").focus();
    await replaceInput.setInputFiles({ name: "replacement.png", mimeType: "image/png", buffer: Buffer.from(replacementDataUrl.split(",")[1], "base64") });
    await page.getByText("画像を差し替えられませんでした。元の内容は変更されていません。もう一度お試しください。", { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), "画像を選び直す", "差し替え失敗後は再試行ボタンへフォーカスを戻す");
    const afterFailure = await readScreenshot(page, draftId, "replace-image");
    assert.equal(afterFailure.dataUrl, oldDataUrl, "差し替え失敗時は旧bitmapを保持する");

    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      draftStore.put = globalThis.__focusContractOriginalPut;
    });
    await replaceInput.setInputFiles({ name: "replacement.png", mimeType: "image/png", buffer: Buffer.from(replacementDataUrl.split(",")[1], "base64") });
    await page.getByText("画像を端末に保存しました。公開できない情報が残っていないか確認してください。", { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-editor-trigger")), "replace-image", "差し替え成功後は新画像の編集ボタンへフォーカスを戻す");

    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      draftStore.put = async () => { throw new Error("synthetic add failure"); };
    });
    const addInput = page.locator("#step-add-step .image-upload-panel input[type=file]");
    await openUploadPanel(page, "add-step");
    await page.locator("#step-add-step .image-upload-panel button").focus();
    await addInput.setInputFiles({ name: "addition.png", mimeType: "image/png", buffer: Buffer.from(replacementDataUrl.split(",")[1], "base64") });
    await page.getByText("画像を追加できませんでした。元の内容は変更されていません。もう一度お試しください。", { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), "画像を選ぶ", "画像追加失敗後は追加ボタンへフォーカスを戻す");
    const afterAdditionFailure = await page.evaluate(async () => (await (await import("/storage/draft-store.js")).draftStore.get("image-upload-focus-contract")));
    assert.equal(afterAdditionFailure.screenshots.length, 1, "追加失敗時は既存画像だけを保持する");
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("shared replacement closes the target step editor while retaining the shared source for another step", { timeout: 25_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  const draftId = "shared-target-editor-replacement";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1024, height: 768 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(5_000);
    await page.goto(`${baseUrl}/seed.html`);
    const { oldDataUrl, replacementDataUrl } = await page.evaluate(() => {
      const makeImage = (color) => {
        const canvas = document.createElement("canvas"); canvas.width = 4; canvas.height = 3;
        const context = canvas.getContext("2d"); context.fillStyle = color; context.fillRect(0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/png");
      };
      return { oldDataUrl: makeImage("#173d46"), replacementDataUrl: makeImage("#087f7a") };
    });
    const oldAnnotations = [{ id: "shared-old-annotation", type: "text", x: .1, y: .1, width: .3, height: .1, color: "#087f7a", strokeWidth: 3, text: "共有元の注釈", fontSize: 24 }];
    const oldMasks = [{ id: "shared-old-mask", x: .6, y: .2, width: .2, height: .2 }];
    await page.evaluate(async ({ draftId: currentDraftId, oldDataUrl: currentOldDataUrl, oldAnnotations: currentAnnotations, oldMasks: currentMasks }) => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({
        id: currentDraftId,
        title: "shared target editor replacement",
        description: "",
        steps: [
          { id: "shared-a-step", order: 1, instruction: "A差し替え", screenshotId: "shared-image" },
          { id: "shared-b-step", order: 2, instruction: "B共有元", screenshotId: "shared-image" }
        ],
        screenshots: [{ id: "shared-image", dataUrl: currentOldDataUrl, annotations: currentAnnotations, masks: currentMasks }]
      });
    }, { draftId, oldDataUrl, oldAnnotations, oldMasks });
    await page.goto(`${baseUrl}/editor/editor.html#${draftId}`);
    await openImageEditor(page, "shared-a-step");
    await page.locator("[data-editor-save]:not([disabled])").waitFor();
    await page.evaluate(() => {
      const originalCreateImageBitmap = globalThis.createImageBitmap;
      globalThis.__sharedTargetUploadStarted = false;
      globalThis.__releaseSharedTargetUpload = null;
      globalThis.createImageBitmap = async (...args) => {
        const bitmap = await originalCreateImageBitmap(...args);
        globalThis.__sharedTargetUploadStarted = true;
        await new Promise((resolve) => { globalThis.__releaseSharedTargetUpload = resolve; });
        return bitmap;
      };
    });
    const input = page.locator("#step-shared-a-step .image-upload-panel input[type=file]");
    await input.setInputFiles({ name: "shared-replacement.png", mimeType: "image/png", buffer: Buffer.from(replacementDataUrl.split(",")[1], "base64") });
    await page.waitForFunction(() => globalThis.__sharedTargetUploadStarted && typeof globalThis.__releaseSharedTargetUpload === "function");
    await page.evaluate(() => globalThis.__releaseSharedTargetUpload());
    await page.getByText("画像を端末に保存しました。公開できない情報が残っていないか確認してください。", { exact: true }).waitFor();
    const after = await page.evaluate(async (currentDraftId) => (await (await import("/storage/draft-store.js")).draftStore.get(currentDraftId)), draftId);
    const newAId = after.steps.find((step) => step.id === "shared-a-step")?.screenshotId;
    const oldB = after.screenshots.find((item) => item.id === "shared-image");
    const newA = after.screenshots.find((item) => item.id === newAId);
    assert.notEqual(newAId, "shared-image", "Aだけ新しい画像IDへ切り替える");
    assert.equal(after.steps.find((step) => step.id === "shared-b-step")?.screenshotId, "shared-image", "Bは共有元画像を保持する");
    assert.deepEqual(oldB.annotations, oldAnnotations, "Bの共有元注釈を保持する");
    assert.deepEqual(oldB.masks, oldMasks, "Bの共有元マスクを保持する");
    assert.deepEqual(newA.annotations, [], "Aの新画像へ旧注釈を混入させない");
    assert.deepEqual(newA.masks, [], "Aの新画像へ旧マスクを混入させない");
    assert.equal(await page.locator("#imageEditorDialog").isVisible(), false, "Aの旧dialogだけを閉じる");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-editor-trigger")), newAId, "Aの新画像編集ボタンへfocusを戻す");
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("replacement does not steal focus from another control after an editor was closed", { timeout: 25_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  const draftId = "closed-editor-focus-guard";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1024, height: 768 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(5_000);
    await seedImageEditorDraft(page, baseUrl, draftId);
    await openImageEditor(page);
    await page.locator("[data-editor-save]:not([disabled])").waitFor();
    await page.locator("[data-editor-cancel]").first().click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    const replacementDataUrl = await page.evaluate(() => {
      const canvas = document.createElement("canvas"); canvas.width = 4; canvas.height = 3;
      const context = canvas.getContext("2d"); context.fillStyle = "#087f7a"; context.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png");
    });
    await page.evaluate(() => {
      const originalCreateImageBitmap = globalThis.createImageBitmap;
      globalThis.__closedEditorUploadStarted = false;
      globalThis.__releaseClosedEditorUpload = null;
      globalThis.createImageBitmap = async (...args) => {
        const bitmap = await originalCreateImageBitmap(...args);
        globalThis.__closedEditorUploadStarted = true;
        await new Promise((resolve) => { globalThis.__releaseClosedEditorUpload = resolve; });
        return bitmap;
      };
    });
    await page.locator("#title").focus();
    const input = page.locator("#step-step-1 .image-upload-panel input[type=file]");
    await input.setInputFiles({ name: "closed-editor-replacement.png", mimeType: "image/png", buffer: Buffer.from(replacementDataUrl.split(",")[1], "base64") });
    await page.waitForFunction(() => globalThis.__closedEditorUploadStarted && typeof globalThis.__releaseClosedEditorUpload === "function");
    await page.evaluate(() => globalThis.__releaseClosedEditorUpload());
    await page.getByText("画像を端末に保存しました。公開できない情報が残っていないか確認してください。", { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.id), "title", "閉じたeditorの参照だけでは別controlのfocusを奪わない");
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("replacement closes only the target image editor and preserves another editor through save retry", { timeout: 30_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  const draftId = "image-editor-target-identity";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1024, height: 768 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(5_000);
    await page.goto(`${baseUrl}/seed.html`);
    const { imageA, replacementA, imageB } = await page.evaluate(() => {
      const makeImage = (color) => {
        const canvas = document.createElement("canvas"); canvas.width = 4; canvas.height = 3;
        const context = canvas.getContext("2d"); context.fillStyle = color; context.fillRect(0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/png");
      };
      const sharedImage = makeImage("#173d46");
      return { imageA: sharedImage, replacementA: makeImage("#087f7a") };
    });
    await page.evaluate(async ({ draftId: currentDraftId, imageA: currentImageA }) => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({
        id: currentDraftId,
        title: "target editor identity",
        description: "",
        steps: [
          { id: "editor-a-step", order: 1, instruction: "差し替え対象", screenshotId: "shared-image" },
          { id: "editor-b-step", order: 2, instruction: "編集中の別画像", screenshotId: "shared-image" }
        ],
        screenshots: [{ id: "shared-image", dataUrl: currentImageA, annotations: [], masks: [] }]
      });
    }, { draftId, imageA });
    await page.goto(`${baseUrl}/editor/editor.html#${draftId}`);
    await page.evaluate(() => {
      const originalCreateImageBitmap = globalThis.createImageBitmap;
      globalThis.__targetUploadStarted = false;
      globalThis.__releaseTargetUpload = null;
      globalThis.createImageBitmap = async (...args) => {
        const bitmap = await originalCreateImageBitmap(...args);
        globalThis.__targetUploadStarted = true;
        await new Promise((resolve) => { globalThis.__releaseTargetUpload = resolve; });
        return bitmap;
      };
    });
    const inputA = page.locator("#step-editor-a-step .image-upload-panel input[type=file]");
    await openUploadPanel(page, "editor-a-step");
    await page.locator("#step-editor-a-step .image-upload-panel button").focus();
    await inputA.setInputFiles({ name: "replacement-a.png", mimeType: "image/png", buffer: Buffer.from(replacementA.split(",")[1], "base64") });
    await page.waitForFunction(() => globalThis.__targetUploadStarted && typeof globalThis.__releaseTargetUpload === "function");

    await openImageEditor(page, "editor-b-step");
    await page.locator("[data-editor-save]:not([disabled])").waitFor();
    await page.locator('[data-editor-tool="text"]').click();
    await dragCanvas(page, page.locator("#imageEditorCanvas"), .08, .08, .08, .08);
    await page.locator("[data-editor-text]").fill("別画像の編集を保持");
    await page.locator("[data-editor-font-size]").fill("24");

    await page.evaluate(() => globalThis.__releaseTargetUpload());
    await page.getByText("画像を端末に保存しました。公開できない情報が残っていないか確認してください。", { exact: true }).waitFor();
    assert.equal(await page.locator("#imageEditorDialog").isVisible(), true, "別画像のeditorは対象画像の差し替え後も開いたままにする");

    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      globalThis.__targetEditorOriginalPut = draftStore.put;
      draftStore.put = async () => { throw new Error("synthetic editor save failure"); };
    });
    await page.locator("[data-editor-save]").click();
    await page.getByText("画像を保存できませんでした。編集内容を保持しています。もう一度保存してください。", { exact: true }).waitFor();
    assert.equal(await page.locator("#imageEditorDialog").isVisible(), true, "別画像editorの保存失敗後も編集内容を保持する");
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      draftStore.put = globalThis.__targetEditorOriginalPut;
    });
    await page.locator("[data-editor-save]").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    const stored = await readScreenshot(page, draftId, "shared-image");
    assert.equal(stored.annotations.find((item) => item.type === "text")?.text, "別画像の編集を保持", "別画像の注釈を保存できる");
    const afterSharedReplacement = await page.evaluate(async () => (await (await import("/storage/draft-store.js")).draftStore.get("image-editor-target-identity")));
    assert.notEqual(afterSharedReplacement.steps[0].screenshotId, "shared-image", "差し替え対象stepは新画像IDへ切り替える");
    assert.equal(afterSharedReplacement.steps[1].screenshotId, "shared-image", "共有元の別stepは旧画像IDを保持する");
    assert.deepEqual(afterSharedReplacement.screenshots.find((item) => item.id === afterSharedReplacement.steps[0].screenshotId)?.annotations, [], "新しいA画像へBの注釈を混入させない");
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("image editor cancels stale decode generation", { timeout: 20_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = "http://127.0.0.1:" + server.address().port;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  const draftId = "editor-image-late-decode";
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true });
    const page = await context.newPage();
    page.setDefaultTimeout(4_000);
    await seedImageEditorDraft(page, baseUrl, draftId);
    await page.waitForFunction(() => document.querySelector(".screenshot-canvas")?.dataset.previewRendered === "true");
    await page.evaluate(() => {
      globalThis.__decodeQueue = [];
      globalThis.__originalDecode = Image.prototype.decode;
      Image.prototype.decode = () => new Promise((resolve, reject) => globalThis.__decodeQueue.push({ resolve, reject }));
    });
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      for (const pending of globalThis.__decodeQueue) pending.reject(new Error("discard preview decode"));
      globalThis.__decodeQueue = [];
    });
    await page.evaluate(() => { globalThis.__firstDecodeStart = globalThis.__decodeQueue.length; });
    await openImageEditor(page);
    await page.waitForFunction(() => globalThis.__decodeQueue.length > globalThis.__firstDecodeStart);
    await page.evaluate(() => { globalThis.__firstEditorDecode = globalThis.__decodeQueue.length - 1; });
    await page.locator("[data-editor-cancel]").first().click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    await page.evaluate(() => { globalThis.__secondDecodeStart = globalThis.__decodeQueue.length; });
    await openImageEditor(page);
    await page.waitForFunction(() => globalThis.__decodeQueue.length > globalThis.__secondDecodeStart);
    await page.evaluate(() => { globalThis.__secondEditorDecode = globalThis.__decodeQueue.length - 1; globalThis.__decodeQueue[globalThis.__firstEditorDecode].reject(new Error("stale decode")); });
    assert.equal(await page.locator("#imageEditorDialog").isVisible(), true);
    await page.evaluate(() => globalThis.__decodeQueue[globalThis.__secondEditorDecode].resolve());
    await page.waitForFunction(() => document.querySelector("[data-editor-save]")?.disabled === false);
    await page.locator("[data-editor-cancel]").first().click();
    await page.evaluate(() => { Image.prototype.decode = globalThis.__originalDecode; });
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("draft startup ignores a delayed read for a different URL and restores the current step after structural edits", { timeout: 45_000 }, async () => {
  const server = serveExtension();
  await new Promise(resolveServer => server.listen(0, "127.0.0.1", resolveServer));
  const base = "http://127.0.0.1:" + server.address().port;
  let context;
  try {
    context = await chromium.launchPersistentContext("", { headless: true, locale: "ja-JP", viewport: {width: 1366, height: 840} });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(base + "/seed.html");
    const other = await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      const a = { id: "draft-first", title: "旧原稿", description: "変更しない", steps: [], screenshots: [] };
      await draftStore.put(a);
      const steps = [1,2,3,4].map(order => ({ id: "row-" + order, order, instruction: "手順" + order, imageState: {status:"none"} }));
      await draftStore.put({ id: "draft-next", title: "確認用の原稿", description: "", steps, screenshots: [] });
      return a;
    });
    const source = await readFile(resolve(extensionRoot, "storage/draft-store.js"), "utf8");
    await page.route(base + "/storage/draft-store.js", route => route.fulfill({
      contentType: "text/javascript",
      body: source + `
        const read = draftStore.get;
        draftStore.get = async id => {
          const value = await read(id);
          if (id === "draft-first" && location.hash === "#draft-first") await new Promise(r => { window.finishEarlier = r; });
          return value;
        };`
    }));
    await page.goto(base + "/editor/editor.html#draft-first");
    await page.waitForFunction(() => Boolean(window.finishEarlier));
    await page.evaluate(() => { location.hash = "draft-next"; window.finishEarlier(); });
    await page.locator("#title").waitFor();
    assert.equal(await page.locator("#title").inputValue(), "確認用の原稿");
    const current = () => page.locator(".step-article").getAttribute("data-step-id");
    async function restore(expected) {
      await page.locator('#saveState[data-state="saved"]').waitFor();
      assert.equal(await current(), expected);
      await page.reload();
      await page.locator(".step-article").waitFor();
      assert.equal(await current(), expected);
      assert.equal(await page.locator('#steps [aria-current="step"]').getAttribute("data-step-id"), expected);
    }
    await openStepMenu(page, "row-2");
    await page.locator(".step-controls").getByRole("button", { name: "複製", exact: true }).click();
    const copyId = await current();
    assert.ok(copyId && copyId !== "row-2");
    await restore(copyId);
    await openStepMenu(page, copyId);
    await page.locator(".step-controls").getByRole("button", { name: "削除", exact: true }).click();
    await restore("row-3");
    await selectStep(page, "row-2");
    await page.locator("#addStep").click();
    const addedId = await current();
    assert.ok(addedId && addedId !== "row-2");
    await page.locator("#undo").click();
    assert.equal(await current(), "row-2");
    await page.locator("#redo").click();
    await restore(addedId);
    assert.deepEqual(await page.evaluate(async () => (await import("/storage/draft-store.js")).draftStore.get("draft-first")), other);
    await page.locator("#previewManual").click();
    await page.locator("#manualPreview[open]").waitFor();
    await page.evaluate(() => { location.hash = "draft-first"; });
    await page.waitForFunction(() => location.hash === "#draft-next");
    assert.equal(await current(), addedId);
    assert.equal(await page.locator("#manualPreview[open]").isVisible(), true);
    await page.keyboard.press("Escape");
    await page.locator("#manualPreview").waitFor({ state: "hidden" });
    await page.evaluate(() => { location.hash = "not-found"; });
    await page.getByRole("heading", { name: "下書きが見つかりません" }).waitFor();
    await page.evaluate(() => { location.hash = "draft-next"; });
    await page.locator(".step-article").waitFor();
    assert.equal(await current(), addedId);
    assert.deepEqual(errors, []);
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise(resolveServer => server.close(resolveServer));
  }
});

test("draft startup waits for real content, exposes a slow read retry and never saves a blank form", { timeout: 35_000 }, async () => {
  const server = serveExtension();
  await new Promise(resolveServer => server.listen(0, "127.0.0.1", resolveServer));
  const base = "http://127.0.0.1:" + server.address().port;
  const id = "slow-draft-editor";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { headless: true, locale: "ja-JP", viewport: { width: 320, height: 520 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(base + "/seed.html");
    await page.evaluate(async id => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({ id, title: "配布前の確認", description: "予約一覧に戻る", steps: [], screenshots: [] });
    }, id);
    const saved = () => page.evaluate(async id => (await import("/storage/draft-store.js")).draftStore.get(id), id);
    const original = await saved();
    const source = await readFile(resolve(extensionRoot, "storage/draft-store.js"), "utf8");
    let behavior = "hold";
    await page.route(base + "/storage/draft-store.js", route => {
      const wait = `
        const read = draftStore.get;
        draftStore.get = async id => {
          draftStore.get = read;
          const value = await read(id);
          await new Promise(resolve => { window.releaseRead = resolve; });
          return value;
        };`;
      const fail = 'draftStore.get = async () => { throw new Error("storage unavailable"); };';
      return route.fulfill({ contentType: "text/javascript", body: source + "\n" + (behavior === "hold" ? wait : behavior === "fail" ? fail : "") });
    });
    await page.clock.install();
    await page.goto(base + "/editor/editor.html#" + id);
    await page.waitForFunction(() => !!window.releaseRead);
    assert.equal(await page.getByRole("heading", { name: "下書きを開いています" }).isVisible(), true);
    assert.equal(await page.locator("#title, #saveState, #description, #save, #share").count(), 0);
    assert.equal(await page.locator("#retryOpen").isVisible(), false);
    assert.deepEqual(await saved(), original);
    await page.clock.fastForward(6000);
    await page.locator("#retryOpen").waitFor();
    assert.equal(await page.locator("#retryOpen").evaluate(button => button.getBoundingClientRect().right <= innerWidth), true);
    await page.evaluate(() => window.releaseRead());
    await page.locator("#title").waitFor();
    assert.equal(await page.locator("#title").inputValue(), original.title);
    assert.equal(await page.locator("#description").inputValue(), original.description);
    assert.equal(await page.locator("#retryOpen, #editorLoading").count(), 0);
    assert.deepEqual(await saved(), original);

    behavior = "fail";
    await page.reload();
    await page.getByRole("heading", { name: "下書きを読み込めませんでした" }).waitFor();
    assert.equal(await page.locator("#title, #save, #saveState").count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement?.id), "openDraftTitle");
    behavior = "ready";
    await page.getByRole("button", { name: "もう一度読み込む" }).click();
    await page.locator("#title").waitFor();
    assert.equal(await page.locator("#title").inputValue(), original.title);
    assert.deepEqual(await saved(), original);
    assert.deepEqual(errors, []);
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise(resolveServer => server.close(resolveServer));
  }
});

test("output gate cancel preserves edits, save failure blocks handoff, and pending config stays local", { timeout: 20_000 }, async () => {
  const server = serveExtension({ onboardingConfig: 'export const STAGING_ONBOARDING_ORIGIN = "https://meccha-manual-staging.meccha-iiyatsu.com"; export function getOnboardingOrigin() { return null; }' });
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true });
    const page = await context.newPage();
    await page.addInitScript(() => {
      globalThis.__handoffStorageWrites = 0;
      globalThis.chrome = { runtime: { id: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }, storage: { local: { set: async () => { globalThis.__handoffStorageWrites += 1; }, get: async () => ({}), remove: async () => undefined } } };
    });
    await page.goto(`${baseUrl}/seed.html`);
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({ id: "output-gate-fixture", title: "元のタイトル", description: "説明", steps: [], screenshots: [] });
    });
    await page.goto(`${baseUrl}/editor/editor.html#output-gate-fixture`);
    await page.locator("#title").fill("取消後も残るタイトル");
    await page.locator("#save").click();
    await page.locator("#outputGate").waitFor({ state: "visible" });
    await page.locator("#cancelOutput").click();
    assert.equal(await page.locator("#title").inputValue(), "取消後も残るタイトル");
    await page.reload();
    await page.locator("#title").waitFor();
    assert.equal(await page.locator("#title").inputValue(), "取消後も残るタイトル");

    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      draftStore.put = async () => { throw new Error("storage unavailable"); };
    });
    await page.locator("#save").click();
    assert.equal(await page.locator("#outputGate").evaluate((element) => element.open), true);
    await page.waitForFunction(() => document.querySelector("#gateStatus")?.textContent.includes("端末に保存できない"));
    assert.equal(await page.locator("#startRegistration").isDisabled(), true);
    await page.locator("#cancelOutput").click();

    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      draftStore.put = async () => undefined;
    });
    await page.locator("#save").click();
    assert.equal(await page.locator("#startRegistration").isDisabled(), true);
    assert.match(await page.locator("#gateStatus").textContent(), /保存先を準備できません/);
    assert.equal(await page.locator("#outputGate").evaluate((element) => element.open), true);
    assert.equal(await page.evaluate(() => globalThis.__handoffStorageWrites), 0, "pending CTA must not persist unused handoffs");
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("sidepanel keeps restore-pending finish guidance when refresh succeeds or fails", { timeout: 15_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true });
    const page = await context.newPage();
    await page.addInitScript(() => {
      globalThis.__draftListMode = "ok";
      const originalGetAll = IDBObjectStore.prototype.getAll;
      IDBObjectStore.prototype.getAll = function (...args) {
        if (globalThis.__draftListMode === "fail" && this.name === "drafts") {
          const request = {};
          queueMicrotask(() => request.onerror?.());
          return request;
        }
        return originalGetAll.apply(this, args);
      };
      globalThis.__refreshMode = "ok";
      globalThis.__statusPhase = "recording";
      globalThis.__restorePending = false;
      globalThis.__finishResult = { draftId: "restore-pending-sidepanel-fixture", restorePending: true, imageCount: 2, missingImageCount: 0 };
      globalThis.__finishError = false;
      globalThis.__tabsCreateMode = "ok";
      globalThis.__tabsCreateCalls = [];
      globalThis.__editorReadyListeners = [];
      globalThis.chrome = {
        runtime: {
          getURL: (path) => `chrome-extension://test/${path}`,
          onMessage: {
            addListener: (listener) => globalThis.__editorReadyListeners.push(listener),
            removeListener: (listener) => { globalThis.__editorReadyListeners = globalThis.__editorReadyListeners.filter((candidate) => candidate !== listener); }
          },
          sendMessage: async (message) => {
            if (message?.type === "capture:status") {
              if (globalThis.__refreshMode === "fail") throw new Error("STATUS_UNAVAILABLE");
              return { ok: true, value: { phase: globalThis.__statusPhase, restorePending: globalThis.__restorePending, events: [], stepImageRefs: [] } };
            }
            if (message?.type === "capture:finish") {
              if (globalThis.__finishError) {
                globalThis.__statusPhase = "idle";
                globalThis.__restorePending = false;
                return { ok: false, error: "FINISH_RESPONSE_LOST" };
              }
              const result = globalThis.__finishResult;
              globalThis.__statusPhase = result.restorePending ? "finish_failed" : "idle";
              globalThis.__restorePending = Boolean(result.restorePending);
              return { ok: true, value: result };
            }
            return { ok: true, value: null };
          }
        },
        tabs: {
          create: async (details) => {
            globalThis.__tabsCreateCalls.push(details);
            if (globalThis.__tabsCreateMode === "fail") throw new Error("TABS_UNAVAILABLE");
            const id = globalThis.__tabsCreateCalls.length;
            queueMicrotask(() => {
              const draftId = decodeURIComponent(new URL(details.url).hash.slice(1));
              const sender = { tab: { id }, url: details.url };
              for (const listener of [...globalThis.__editorReadyListeners]) listener({ type: "editor:ready", draftId, ready: true }, sender);
            });
            return { id };
          }
        }
      };
    });
    await page.goto(`${baseUrl}/sidepanel/sidepanel.html`);
    await page.locator("#finish").waitFor({ state: "visible" });

    await page.locator("#finish").click();
    await page.waitForFunction(() => /保存済み/.test(document.querySelector("#status")?.textContent || ""));
    assert.equal(await page.locator("#restore").evaluate((element) => element.hidden), false);
    assert.equal(await page.evaluate(() => globalThis.__tabsCreateCalls.length), 1, "finish success should open the editor once");

    await page.evaluate(() => {
      globalThis.__refreshMode = "ok";
      globalThis.__finishError = true;
      globalThis.__statusPhase = "recording";
    });
    await page.locator("#finish").waitFor({ state: "visible" });
    await page.locator("#finish").click();
    await page.waitForFunction(() => /記録終了の結果を確認できませんでした/.test(document.querySelector("#status")?.textContent || ""));
    assert.equal(await page.locator("#finish").evaluate((element) => element.hidden), true, "idle after a lost finish response must not offer an unverified retry");
    assert.doesNotMatch(await page.locator("#status").textContent(), /保存済み/);

    await page.evaluate(() => {
      globalThis.__refreshMode = "ok";
      globalThis.__finishError = false;
      globalThis.__statusPhase = "recording";
      globalThis.__finishResult = { draftId: "normal-sidepanel-fixture", restorePending: false, imageCount: 2, missingImageCount: 0 };
    });
    await page.locator("#finish").waitFor({ state: "visible" });
    await page.locator("#finish").click();
    await page.waitForFunction(() => /画像付きの手順を保存しました/.test(document.querySelector("#status")?.textContent || ""));
    assert.equal(await page.locator("#restore").evaluate((element) => element.hidden), true, "normal finish should not show restore guidance");

    await page.evaluate(() => {
      globalThis.__refreshMode = "ok";
      globalThis.__tabsCreateMode = "ok";
      globalThis.__draftListMode = "ok";
      globalThis.__statusPhase = "recording";
      globalThis.__finishResult = { draftId: "refresh-failure-sidepanel-fixture", restorePending: true, imageCount: 2, missingImageCount: 0 };
    });
    await page.locator("#finish").waitFor({ state: "visible" });
    await page.evaluate(() => { globalThis.__refreshMode = "fail"; });
    await page.locator("#finish").click();
    await page.waitForFunction(() => /保存済み/.test(document.querySelector("#status")?.textContent || ""));
    assert.equal(await page.locator("#restore").evaluate((element) => element.hidden), false, "restore remains available when status refresh fails");
    assert.equal(await page.locator("#finish").evaluate((element) => element.hidden), true, "saved finish must hide stale recording controls after refresh failure");

    await page.evaluate(() => {
      globalThis.__refreshMode = "ok";
      globalThis.__tabsCreateMode = "fail";
      globalThis.__draftListMode = "ok";
      globalThis.__statusPhase = "recording";
      globalThis.__finishResult = { draftId: "double-failure-sidepanel-fixture", restorePending: false, imageCount: 2, missingImageCount: 0 };
    });
    await page.locator("#finish").waitFor({ state: "visible" });
    await page.evaluate(() => { globalThis.__draftListMode = "fail"; });
    await page.locator("#finish").click();
    await page.waitForFunction(() => /もう一度この画面を開いて確認してください/.test(document.querySelector("#status")?.textContent || ""));
    assert.equal(await page.locator("#finish").evaluate((element) => element.hidden), true, "saved finish must hide stale recording controls after list failure");
    assert.doesNotMatch(await page.locator("#status").textContent(), /下書き一覧から開いてください/);
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("sidepanel exposes a retryable cancel failure and returns to the empty state", { timeout: 15_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true });
    const page = await context.newPage();
    await page.addInitScript(() => {
      globalThis.__phase = "cancel_failed";
      globalThis.__cancelCalls = 0;
      globalThis.chrome = {
        runtime: {
          getURL: (path) => `chrome-extension://test/${path}`,
          sendMessage: async (message) => {
            if (message?.type === "capture:status") {
              return {
                ok: true,
                value: {
                  phase: globalThis.__phase,
                  events: [],
                  stepImageRefs: [],
                  sessionId: null,
                  hasDrafts: false,
                  restorePending: false
                }
              };
            }
            if (message?.type === "capture:cancel") {
              globalThis.__cancelCalls += 1;
              globalThis.__phase = null;
              return { ok: true, value: { cancelled: true, restorePending: false } };
            }
            return { ok: true, value: null };
          }
        },
        tabs: {
          query: async () => [],
          create: async () => ({ id: 1 })
        }
      };
    });
    await page.goto(`${baseUrl}/sidepanel/sidepanel.html`);
    await page.waitForFunction(() => /キャンセルが完了していません/.test(document.querySelector("#status")?.textContent || ""));
    assert.equal(await page.locator("#start").isDisabled(), true, "start must be unavailable while cancellation is retryable");
    assert.equal(await page.locator("#finish").evaluate((element) => element.hidden), true, "finish must be unavailable after cancel failure");
    assert.equal(await page.locator("#resume").evaluate((element) => element.hidden), true, "resume must be unavailable after cancel failure");
    assert.equal(await page.locator("#cancel").evaluate((element) => element.hidden), false, "cancel retry must remain available");
    assert.equal(await page.locator("#emptyState").evaluate((element) => element.hidden), true, "empty state must stay hidden while retry is pending");

    await page.locator("#cancel").click();
    await page.waitForFunction(() => globalThis.__phase === null
      && document.querySelector("#emptyState")?.hidden === false
      && document.querySelector("#cancel")?.hidden === true);
    assert.equal(await page.evaluate(() => globalThis.__cancelCalls), 1, "cancel retry should be sent once");
    assert.equal(await page.locator("#start").isDisabled(), false, "start must be available after cancellation succeeds");
    assert.equal(await page.locator("#finish").evaluate((element) => element.hidden), true);
    assert.equal(await page.locator("#resume").evaluate((element) => element.hidden), true);
    assert.equal(await page.locator("#cancel").evaluate((element) => element.hidden), true);
    assert.equal(await page.locator("#emptyState").evaluate((element) => element.hidden), false);
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("sidepanel refreshes drafts independently from unchanged capture state", { timeout: 20_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true });
    const sourcePage = await context.newPage();
    await sourcePage.goto(`${baseUrl}/seed.html`);
    await sourcePage.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({
        id: "sidepanel-draft-refresh-fixture",
        title: "最初のタイトル",
        description: "説明",
        updatedAt: "2026-09-27T00:00:00.000Z",
        steps: [{ id: "step", order: 1, instruction: "手順" }],
        screenshots: []
      });
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      globalThis.__statusCalls = 0;
      globalThis.chrome = {
        runtime: {
          getURL: (path) => `chrome-extension://test/${path}`,
          sendMessage: async (message) => {
            if (message?.type === "capture:status") {
              globalThis.__statusCalls += 1;
              return { ok: true, value: { phase: "idle", events: [], stepImageRefs: [], sessionId: null } };
            }
            return { ok: true, value: null };
          }
        },
        tabs: { create: async () => ({ id: 1 }) }
      };
    });
    await page.goto(`${baseUrl}/sidepanel/sidepanel.html`);
    await page.locator(".draft-card h3").waitFor();
    assert.equal(await page.locator(".draft-card h3").textContent(), "最初のタイトル");
    const openButton = page.locator(".draft-card button");
    await openButton.focus();
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.draftId), "sidepanel-draft-refresh-fixture");

    await sourcePage.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({
        id: "sidepanel-draft-refresh-fixture",
        title: "別ページから更新したタイトル",
        description: "説明",
        updatedAt: "2026-09-27T00:01:00.000Z",
        steps: [{ id: "step", order: 1, instruction: "手順" }],
        screenshots: []
      });
    });
    await page.waitForFunction(() => document.querySelector(".draft-card h3")?.textContent === "別ページから更新したタイトル", null, { timeout: 5_000 });
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.draftId), "sidepanel-draft-refresh-fixture", "draft refresh should preserve button focus");
    assert.ok(await page.evaluate(() => globalThis.__statusCalls > 1), "draft refresh should poll while capture status is unchanged");

    await sourcePage.evaluate(async () => {
      await new Promise((resolve, reject) => {
        const request = indexedDB.open("meccha-manual-guest", 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const transaction = request.result.transaction("drafts", "readwrite");
          transaction.objectStore("drafts").delete("sidepanel-draft-refresh-fixture");
          transaction.oncomplete = () => { request.result.close(); resolve(); };
          transaction.onerror = () => reject(transaction.error);
        };
      });
    });
    await page.waitForFunction(() => document.querySelectorAll(".draft-card").length === 0
      && document.querySelector("#draftSection")?.hidden === true
      && document.querySelector("#emptyState")?.hidden === false, null, { timeout: 5_000 });
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("ready config opens the registration tab once and keeps local edits", { timeout: 20_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true });
    const page = await context.newPage();
    await page.addInitScript(() => {
      globalThis.__tabsCreateCalls = 0;
      globalThis.__tabsUpdateCalls = [];
      globalThis.__createdTabUrl = null;
      globalThis.__handoffStorageWrites = 0;
      globalThis.__expireNextReady = false;
      globalThis.__delayReadyPoll = false;
      globalThis.__handoffStorage = {};
      globalThis.chrome = {
        runtime: { id: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" },
        storage: { local: {
          set: async (values) => { globalThis.__handoffStorageWrites += 1; Object.assign(globalThis.__handoffStorage, values); },
          get: async (key) => {
            const result = key ? { [key]: globalThis.__handoffStorage[key] } : globalThis.__handoffStorage;
            if (globalThis.__delayReadyPoll && typeof key === "string" && key.includes(":handoff-ready:") && result[key]?.pageReadyAt) {
              globalThis.__delayReadyPoll = false;
              await new Promise((resolve) => setTimeout(resolve, 50));
            }
            return result;
          },
          remove: async () => undefined
        } },
        tabs: {
          create: async ({ url, active }) => { globalThis.__tabsCreateCalls += 1; globalThis.__createdTabUrl = url; return { id: 17, active }; },
          update: async (tabId, details) => {
            globalThis.__tabsUpdateCalls.push({ tabId, ...details });
            if (details.url) {
              const readyKey = Object.keys(globalThis.__handoffStorage).find((key) => key.includes(":handoff-ready:") && !globalThis.__handoffStorage[key]?.pageReadyAt);
              globalThis.__handoffStorage[readyKey] = {
                ...globalThis.__handoffStorage[readyKey],
                pageReadyAt: new Date().toISOString(),
                activationDeadlineAt: globalThis.__expireNextReady ? new Date(Date.now() + 10).toISOString() : globalThis.__handoffStorage[readyKey]?.activationDeadlineAt,
                activatedAt: null
              };
              globalThis.__expireNextReady = false;
            }
            return { id: tabId, ...details };
          }
        }
      };
    });
    await page.goto(`${baseUrl}/seed.html`);
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({ id: "ready-output-gate-fixture", title: "元のタイトル", description: "説明", steps: [], screenshots: [] });
    });
    await page.goto(`${baseUrl}/editor/editor.html#ready-output-gate-fixture`);
    await page.locator("#title").fill("編集を保持するタイトル");
    await page.locator("#save").click();
    await page.locator("#startRegistration:not([disabled])").waitFor();
    assert.equal(await page.locator("#startRegistration").isDisabled(), false);
    await page.evaluate(() => {
      chrome.storage.local.set = async () => { throw new Error("HANDOFF_STORAGE_UNAVAILABLE"); };
    });
    await page.locator("#startRegistration").click();
    await page.waitForFunction(() => /^保存の準備ができませんでした。編集画面からもう一度お試しください。/.test(document.querySelector("#gateStatus")?.textContent || ""));
    assert.equal(await page.evaluate(() => globalThis.__tabsUpdateCalls.length), 0, "handoff storage failure must not navigate to a registration URL");
    await page.evaluate(() => {
      chrome.storage.local.set = async (values) => { globalThis.__handoffStorageWrites += 1; Object.assign(globalThis.__handoffStorage, values); };
    });
    await page.locator("#startRegistration").click();
    await page.waitForFunction(() => globalThis.__tabsUpdateCalls.length === 2);
    assert.equal(await page.evaluate(() => globalThis.__tabsUpdateCalls.length), 2);
    assert.equal(await page.evaluate(() => globalThis.__createdTabUrl), "about:blank");
    assert.equal(await page.evaluate(() => globalThis.__tabsUpdateCalls.length), 2);
    assert.equal(await page.evaluate(() => globalThis.__tabsUpdateCalls[0]?.tabId), 17);
    assert.equal(await page.evaluate(() => globalThis.__tabsUpdateCalls[0]?.active), false);
    assert.equal(await page.evaluate(() => globalThis.__tabsUpdateCalls[1]?.tabId), 17);
    assert.equal(await page.evaluate(() => globalThis.__tabsUpdateCalls[1]?.active), true);
    assert.match(await page.evaluate(() => globalThis.__tabsUpdateCalls.find(({ url }) => url)?.url || ""), /^https:\/\/meccha-manual-staging\.meccha-iiyatsu\.com\/onboarding\/continue#handoff=[A-Za-z0-9_-]{43}&extensionId=a{32}&claimProtocol=2&launchId=[A-Za-z0-9_-]{43}$/);
    assert.equal(await page.locator("#title").inputValue(), "編集を保持するタイトル");
    assert.equal(await page.evaluate(() => globalThis.__handoffStorageWrites), 3);
    assert.equal(await page.locator("#handoffProgress").evaluate((element) => element.hidden), true);

    await page.evaluate(() => { globalThis.__expireNextReady = true; globalThis.__delayReadyPoll = true; });
    await page.locator("#save").click();
    await page.locator("#startRegistration").click();
    await page.waitForFunction(() => document.querySelector("#activateHandoff")?.hidden === false, null, { timeout: 12_000 });
    assert.equal(await page.locator("#outputGate").evaluate((element) => element.open), true, "an expired automatic activation should remain in the gate");
    assert.equal(await page.evaluate(() => globalThis.__tabsUpdateCalls.filter(({ active }) => active === true).length), 1);
    await page.locator("#activateHandoff").click();
    await page.waitForFunction(() => globalThis.__tabsUpdateCalls.filter(({ active }) => active === true).length === 2);
    await page.locator("#outputGate").waitFor({ state: "hidden" });
    const activeTabIds = await page.evaluate(() => globalThis.__tabsUpdateCalls.filter(({ active }) => active === true).map(({ tabId }) => tabId));
    assert.deepEqual(activeTabIds, [17, 17], "manual activation should reuse the prepared tab");
    assert.equal(await page.locator("#outputGate").evaluate((element) => element.open), false, "the same prepared tab should be manually activated");

    // Simulate a click after a rejection was recorded but before the
    // storage event reached the editor.
    await page.evaluate(() => { globalThis.__expireNextReady = true; globalThis.__delayReadyPoll = true; });
    await page.locator("#save").click();
    await page.locator("#startRegistration").click();
    await page.locator("#activateHandoff").waitFor();
    const rejectedKey = await page.evaluate(() => {
      const [key, record] = Object.entries(globalThis.__handoffStorage).find(([k, value]) =>
        k.includes(":handoff-ready:") && value.activationPolicy === "manual" && !value.activatedAt);
      globalThis.__handoffStorage[key] = { ...record, pageReadyAt: null, incompatiblePage: true, activationPolicy: "cancelled" };
      return key;
    });
    await page.locator("#activateHandoff").click();
    await page.locator("#gateStatus").filter({ hasText: "画面が古い" }).waitFor({ timeout: 2_000 });
    assert.equal(await page.evaluate(key => globalThis.__handoffStorage[key].activationPolicy, rejectedKey), "cancelled");
    assert.equal(await page.evaluate(() => globalThis.__tabsUpdateCalls.filter(({ active }) => active).length), 2);
    assert.equal(await page.locator("#activateHandoff").isVisible(), false);
    assert.equal(await page.locator("#startRegistration").isEnabled(), true);
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

// Two independent 8s application deadlines plus browser startup, 20 decoded
// images and teardown. The two per-attempt 12s assertions below still apply.
test("handoff timeout keeps the editor visible and activation is explicit and idempotent", { timeout: 45_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true });
    const page = await context.newPage();
    page.setDefaultTimeout(3_000);
    await page.addInitScript(() => {
      globalThis.__tabsCreateCalls = 0;
      globalThis.__tabsUpdateCalls = [];
      globalThis.__failActivationUpdate = false;
      globalThis.__delayActivationUpdate = false;
      globalThis.__releaseActivationUpdate = null;
      globalThis.__handoffStorage = {};
      globalThis.chrome = {
        runtime: { id: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" },
        storage: { local: {
          set: async (values) => Object.assign(globalThis.__handoffStorage, values),
          get: async (key) => key ? { [key]: globalThis.__handoffStorage[key] } : globalThis.__handoffStorage,
          remove: async () => undefined
        } },
        tabs: {
          create: async ({ url, active }) => { globalThis.__tabsCreateCalls += 1; return { id: 21 + globalThis.__tabsCreateCalls, url, active }; },
          update: async (tabId, details) => {
            globalThis.__tabsUpdateCalls.push({ tabId, ...details });
            if (details.active && globalThis.__delayActivationUpdate) {
              globalThis.__delayActivationUpdate = false;
              await new Promise((resolve) => { globalThis.__releaseActivationUpdate = resolve; });
            }
            if (details.active && globalThis.__failActivationUpdate) throw new Error("TAB_CLOSED");
            return { id: tabId, ...details };
          }
        }
      };
    });
    await seedImageEditorDraft(page, baseUrl, "timeout-output-gate-fixture", 20);
    await page.locator("#steps button").nth(16).click();
    await page.locator(".instruction-label textarea").fill("17番の編集を認証中断後も保持します");
    const retainedImages = await page.evaluate(async () => { const { draftStore } = await import("/storage/draft-store.js"); return (await draftStore.get("timeout-output-gate-fixture")).screenshots; });
    await page.locator("#save").click();
    await page.locator("#startRegistration").click();
    await page.waitForFunction(() => document.querySelector("#activateHandoff")?.hidden === false, null, { timeout: 12_000 });
    assert.equal(await page.locator("#outputGate").evaluate((element) => element.open), true);
    assert.equal(await page.locator("#handoffProgress").evaluate((element) => element.hidden), true);
    assert.match(await page.locator("#gateStatus").textContent(), /ログインや接続が必要な場合があります/);
    await captureEditorEvidence(page, "auth-handoff-interrupted", { operation: "synthetic-registration-timeout", status: await page.locator("#gateStatus").textContent(), explicitResumeVisible: await page.locator("#activateHandoff").isVisible() });
    await page.evaluate(() => { globalThis.__delayActivationUpdate = true; });
    await page.locator("#activateHandoff").click();
    await page.waitForFunction(() => typeof globalThis.__releaseActivationUpdate === "function");
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#outputGate").evaluate((element) => element.open), true, "Esc must not cancel an activation already in progress");
    assert.equal(await page.locator("#cancelOutput").isDisabled(), true, "cancel must wait for activation to settle");
    assert.equal(await page.locator("#startRegistration").isDisabled(), true, "a new handoff must wait for activation to settle");
    await page.evaluate(() => document.querySelector("#activateHandoff")?.click());
    await page.evaluate(() => globalThis.__releaseActivationUpdate?.());
    await page.waitForFunction(() => document.querySelector("#outputGate")?.open === false);
    assert.equal(await page.evaluate(() => globalThis.__tabsUpdateCalls.filter(({ active }) => active === true).length), 1);

    await page.locator("#save").click();
    await page.locator("#startRegistration").click();
    await page.waitForFunction(() => globalThis.__tabsUpdateCalls.filter(({ url }) => url).length === 2, null, { timeout: 5_000 });
    const launchIds = await page.evaluate(() => globalThis.__tabsUpdateCalls.filter(({ url }) => url).map(({ url }) => new URL(url).hash.match(/[&?]launchId=([A-Za-z0-9_-]{43})$/)?.[1]));
    assert.equal(launchIds.length, 2);
    assert.notEqual(launchIds[0], launchIds[1], "retry must use a new launch id");
    await page.waitForFunction(() => document.querySelector("#activateHandoff")?.hidden === false, null, { timeout: 12_000 });
    await page.evaluate(() => { globalThis.__failActivationUpdate = true; });
    await page.locator("#activateHandoff").click();
    await page.waitForFunction(() => /ログインしてクラウドに保存/.test(document.querySelector("#gateStatus")?.textContent || ""));
    assert.equal(await page.locator("#activateHandoff").evaluate((element) => element.hidden), true, "closed activation tab should require a fresh handoff");
    assert.equal(await page.locator("#startRegistration").isDisabled(), false, "fresh handoff should remain available after activation failure");
    await captureEditorEvidence(page, "auth-closed-tab-recovery", { operation: "synthetic-closed-registration-tab", freshHandoffAvailable: !(await page.locator("#startRegistration").isDisabled()), status: await page.locator("#gateStatus").textContent() });
    await page.locator("#cancelOutput").click();
    await page.locator("#outputGate").waitFor({ state: "hidden" });
    await page.reload();
    assert.equal(await page.locator(".step-article").getAttribute("data-step-id"), "step-17");
    assert.equal(await page.locator(".instruction-label textarea").inputValue(), "17番の編集を認証中断後も保持します");
    const restored = await page.evaluate(async () => { const { draftStore } = await import("/storage/draft-store.js"); return draftStore.get("timeout-output-gate-fixture"); });
    assert.equal(restored.steps.length, 20); assert.deepEqual(restored.screenshots, retainedImages);
    await captureEditorEvidence(page, "auth-step17-restored", { operation: "cancel-after-closed-registration-tab-and-editor-reload", steps: restored.steps.length, selectedStep: restored.selectedStepId, imagesUnchanged: true });
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("cancel during delayed handoff preparation cannot activate a late tab", { timeout: 15_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true });
    const page = await context.newPage();
    page.setDefaultTimeout(3_000);
    await page.addInitScript(() => {
      globalThis.__tabsUpdateCalls = [];
      globalThis.__tabsRemoveCalls = [];
      globalThis.__handoffStorage = {};
      globalThis.__delayFirstStorageSet = true;
      globalThis.__delayNextStorageSet = false;
      globalThis.__storageSetStarted = false;
      globalThis.__releaseStorageSet = null;
      globalThis.__delayTabsCreate = false;
      globalThis.__tabsCreateStarted = false;
      globalThis.__releaseTabsCreate = null;
      globalThis.__nextTabId = 31;
      globalThis.__tabUrlState = { url: "", pendingUrl: "about:blank" };
      globalThis.chrome = {
        runtime: { id: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" },
        storage: { local: {
          set: async (values) => {
            if (globalThis.__delayFirstStorageSet || globalThis.__delayNextStorageSet) {
              globalThis.__delayFirstStorageSet = false;
              globalThis.__delayNextStorageSet = false;
              globalThis.__storageSetStarted = true;
              await new Promise((resolve) => { globalThis.__releaseStorageSet = resolve; });
            }
            Object.assign(globalThis.__handoffStorage, values);
          },
          get: async (key) => key ? { [key]: globalThis.__handoffStorage[key] } : globalThis.__handoffStorage,
          remove: async () => undefined
        } },
        tabs: {
          create: async ({ url, active }) => {
            if (globalThis.__delayTabsCreate) {
              globalThis.__delayTabsCreate = false;
              globalThis.__tabsCreateStarted = true;
              await new Promise((resolve) => { globalThis.__releaseTabsCreate = resolve; });
            }
            return { id: globalThis.__nextTabId++, url, active };
          },
          get: async (tabId) => ({ id: tabId, ...globalThis.__tabUrlState }),
          remove: async (tabId) => { globalThis.__tabsRemoveCalls.push(tabId); },
          update: async (tabId, details) => { globalThis.__tabsUpdateCalls.push({ tabId, ...details }); return { id: tabId, ...details }; }
        }
      };
    });
    await page.goto(`${baseUrl}/seed.html`);
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({ id: "cancel-during-handoff-fixture", title: "元のタイトル", description: "説明", steps: [], screenshots: [] });
    });
    await page.goto(`${baseUrl}/editor/editor.html#cancel-during-handoff-fixture`);
    await page.locator("#save").click();
    await page.locator("#startRegistration").click();
    await page.waitForFunction(() => globalThis.__storageSetStarted === true);
    await page.locator("#cancelOutput").click();
    await page.waitForFunction(() => document.querySelector("#outputGate")?.open === false);
    await page.evaluate(() => globalThis.__releaseStorageSet?.());
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => globalThis.__tabsUpdateCalls.some(({ active }) => active === true)), false);
    assert.equal(await page.evaluate(() => globalThis.__tabsUpdateCalls.some(({ url }) => Boolean(url))), false);
    assert.deepEqual(await page.evaluate(() => globalThis.__tabsRemoveCalls), [31], "cancel must remove its own provisional tab");
    assert.ok(await page.evaluate(async () => Boolean(await (await import("/storage/draft-store.js")).draftStore.get("cancel-during-handoff-fixture"))), "cancel must keep the local draft");

    await page.locator("#save").click();
    await page.waitForFunction(() => document.querySelector("#outputGate")?.open === true);
    assert.equal(await page.locator("#outputGate").evaluate((element) => element.open), true, "cancelled preparation must leave the editor resumable");

    await page.evaluate(() => { globalThis.__delayTabsCreate = true; });
    await page.locator("#startRegistration").click();
    await page.waitForFunction(() => globalThis.__tabsCreateStarted === true);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.querySelector("#outputGate")?.open === false);
    await page.evaluate(() => globalThis.__releaseTabsCreate?.());
    await page.waitForTimeout(150);
    assert.deepEqual(await page.evaluate(() => globalThis.__tabsRemoveCalls), [31, 32], "cancel after delayed tab creation must remove the returned provisional tab");

    await page.locator("#save").click();
    await page.waitForFunction(() => document.querySelector("#outputGate")?.open === true);
    await page.evaluate(() => {
      globalThis.__delayNextStorageSet = true;
      globalThis.__storageSetStarted = false;
      globalThis.__tabUrlState = { url: "", pendingUrl: "about:blank" };
    });
    await page.locator("#startRegistration").click();
    await page.waitForFunction(() => globalThis.__storageSetStarted === true);
    await page.evaluate(() => { globalThis.__tabUrlState = { url: "https://user.example.test/page" }; });
    await page.locator("#cancelOutput").click();
    await page.waitForFunction(() => document.querySelector("#outputGate")?.open === false);
    await page.evaluate(() => globalThis.__releaseStorageSet?.());
    await page.waitForTimeout(150);
    assert.deepEqual(await page.evaluate(() => globalThis.__tabsRemoveCalls), [31, 32], "cancel must keep a provisional tab after the user navigates it away");
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("cancel prevents late editor activation when cancellation persistence fails", { timeout: 15_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true });
    const page = await context.newPage();
    page.setDefaultTimeout(3_000);
    await page.addInitScript(() => {
      globalThis.__handoffStorage = {};
      globalThis.__tabsUpdateCalls = [];
      globalThis.__failCancelPolicySet = true;
      globalThis.__holdReadyRead = false;
      globalThis.__releaseReadyRead = null;
      globalThis.chrome = {
        runtime: { id: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" },
        storage: { local: {
          set: async (values) => {
            if (globalThis.__failCancelPolicySet && Object.values(values).some((value) => value?.activationPolicy === "cancelled")) {
              globalThis.__failCancelPolicySet = false;
              throw new Error("CANCEL_POLICY_STORAGE_UNAVAILABLE");
            }
            Object.assign(globalThis.__handoffStorage, values);
          },
          get: async (key) => {
            if (key && key.includes(":handoff-ready:") && globalThis.__holdReadyRead) {
              globalThis.__holdReadyRead = false;
              await new Promise((resolve) => { globalThis.__releaseReadyRead = resolve; });
            }
            return key ? { [key]: globalThis.__handoffStorage[key] } : globalThis.__handoffStorage;
          },
          remove: async () => undefined
        } },
        tabs: {
          create: async ({ url, active }) => ({ id: 41, url, active }),
          update: async (tabId, details) => {
            globalThis.__tabsUpdateCalls.push({ tabId, ...details });
            if (details.url) {
              const readyKey = Object.keys(globalThis.__handoffStorage).find((key) => key.includes(":handoff-ready:"));
              globalThis.__handoffStorage[readyKey] = { ...globalThis.__handoffStorage[readyKey], pageReadyAt: new Date().toISOString(), activatedAt: null };
              globalThis.__holdReadyRead = true;
            }
            return { id: tabId, ...details };
          }
        }
      };
    });
    await page.goto(`${baseUrl}/seed.html`);
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({ id: "cancel-ready-storage-failure-fixture", title: "cancel ready fixture", description: "", steps: [], screenshots: [] });
    });
    await page.goto(`${baseUrl}/editor/editor.html#cancel-ready-storage-failure-fixture`);
    await page.locator("#save").click();
    await page.locator("#startRegistration").click();
    await page.waitForFunction(() => globalThis.__holdReadyRead === false && typeof globalThis.__releaseReadyRead === "function");
    await page.locator("#cancelOutput").click();
    await page.waitForFunction(() => document.querySelector("#outputGate")?.open === false);
    await page.evaluate(() => globalThis.__releaseReadyRead?.());
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => globalThis.__tabsUpdateCalls.some(({ active }) => active === true)), false, "late ready must not foreground after synchronous cancellation");
    assert.equal(await page.evaluate(() => Object.values(globalThis.__handoffStorage).find((value) => value?.launchId)?.activationPolicy), "auto", "the failed cancellation write must be observable in the fixture");
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("keyboard shape controls add, adjust, undo and persist real masks and marks without dragging", { timeout: 35_000 }, async () => {
  await withLocalReader(1, async (page, draftId) => {
    const savedBefore = await readScreenshot(page, draftId);
    const press = (key) => page.keyboard.press(key);
    const tool = (type) => page.locator(`[data-editor-tool="${type}"]`);
    const add = page.locator("[data-shape-add]");
    const rows = page.locator("[data-editor-selection] > div");
    const focusIs = (locator) => locator.evaluate((button) => {
      const rect = button.getBoundingClientRect();
      return button === document.activeElement && rect.height >= 44 &&
        [rect.top + 1, rect.bottom - 1].every((y) => button.contains(document.elementFromPoint(rect.x + rect.width / 2, y)));
    });
    // Check the actual lossless PNG at intrinsic resolution. Reading a
    // displayed canvas via getImageData can shift RGB by one in Brave.
    const pixel = (selector, x, y) => page.locator(selector).evaluate(async (canvas, [x, y]) => {
      const png = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      const decoder = new ImageDecoder({ data: await png.arrayBuffer(), type: "image/png" });
      try {
        const { image } = await decoder.decode();
        try {
          const rgba = new Uint8Array(4);
          const rect = { x: Math.floor(x * canvas.width), y: Math.floor(y * canvas.height), width: 1, height: 1 };
          await image.copyTo(rgba, { format: "RGBA", rect });
          return [...rgba];
        } finally { image.close(); }
      } finally { decoder.close(); }
    }, [x, y]);
    const black = [17, 24, 39, 255];
    const teal = [8, 127, 122, 255];
    const canvas = "#imageEditorCanvas";
    const preview = ".screenshot-canvas[data-preview-rendered=true]";
    const start = async (type) => {
      await tool(type).press("Enter");
      assert.equal(await focusIs(add), true, type + " の追加ボタンが画面に収まる");
      assert.equal(await add.getAttribute("aria-describedby"), "shapeKeyboardHelp");
      await press("Enter");
    };
    await page.setViewportSize({ width: 683, height: 384 });
    await openImageEditor(page);
    await start("mask");
    assert.deepEqual(await pixel(canvas, .5, .5), black);
    assert.match(await page.locator("#shapeKeyboardHelp").innerText(), /黒/);
    await press("Enter");
    await press("Space");
    assert.equal(await rows.count(), 2, "連打しても同じ黒塗りを重ねない");
    await press("Tab");
    const moveLeft = page.getByRole("button", { name: "黒塗りを左に移動", exact: true });
    assert.equal(await focusIs(moveLeft), true);
    await press("Control+z");
    assert.equal(await rows.count(), 1);
    assert.notDeepEqual(await pixel(canvas, .5, .5), black);
    assert.equal(await focusIs(add), true, "移動ボタンが消えたら追加ボタンに戻る");
    await press("Control+Shift+z");
    assert.deepEqual(await pixel(canvas, .5, .5), black);
    await page.keyboard.down("ArrowRight");
    await page.keyboard.down("ArrowRight");
    await page.keyboard.down("ArrowRight");
    await page.keyboard.up("ArrowRight");
    assert.deepEqual(await pixel(canvas, .652, .5), black);
    await press("Control+z");
    assert.notDeepEqual(await pixel(canvas, .643, .5), black, "キーの長押しを一度で元に戻す");
    await press("ArrowDown");
    await press("Shift+ArrowRight");
    assert.deepEqual(await pixel(canvas, .643, .5), black);
    await press("Control+z");
    assert.notDeepEqual(await pixel(canvas, .643, .5), black, "幅だけを元に戻す");
    await press("Control+Shift+z");
    await page.setViewportSize({ width: 320, height: 480 });
    await start("rectangle");
    await press("ArrowLeft");
    await press("Shift+ArrowDown");
    await page.setViewportSize({ width: 1366, height: 768 });
    await tool("arrow").press("Enter");
    await page.locator(canvas).press("Enter");
    await press("ArrowUp");
    await press("Shift+ArrowRight");
    await page.locator("[data-editor-save]").press("Enter");
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });

    const saved = await readScreenshot(page, draftId);
    assert.equal(saved.masks.length, 2);
    assert.deepEqual(saved.masks[0], savedBefore.masks[0]);
    assert.equal(saved.dataUrl, savedBefore.dataUrl, "端末の下書きでは元画像と黒塗りを別に保持する");
    assert.deepEqual(saved.annotations.map((item) => item.type), ["rectangle", "arrow"]);
    const [box, arrow] = saved.annotations;
    const mask = saved.masks[1];
    const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} ≈ ${b}`);
    close(mask.y, .445); close(mask.width, .285);
    close(box.x, .335); close(box.height, .245);
    close(arrow.y1, .615); close(arrow.y2, .375); close(arrow.x1, .34); close(arrow.x2, .665);
    await page.reload();
    await page.locator(preview).waitFor();
    assert.deepEqual(await pixel(preview, .643, .5), black);
    assert.deepEqual(await pixel(preview, .5, .5), black, "後から追加した矢印も黒塗りの下に描く");
    assert.deepEqual(await pixel(preview, box.x, .45), teal);
    assert.deepEqual(await pixel(preview, arrow.x1, arrow.y1), teal);
    await openImageEditor(page);
    assert.equal(await add.count(), 1, "開き直しても二重に追加しない");
    await page.getByRole("button", { name: "黒塗り 2", exact: true }).press("Enter");
    assert.equal(await focusIs(moveLeft), true);
    await press("Delete");
    assert.equal(await page.locator(canvas).evaluate((node) => node === document.activeElement), true);
    await press("Escape");
    assert.deepEqual((await readScreenshot(page, draftId)).masks, saved.masks, "取消時は削除した黒塗りを保持する");
  });
});

test("shape buttons keep masks, ellipses and reversed arrows inside the image without dragging", { timeout: 30_000 }, async () => {
  await withLocalReader(1, async (page, draftId) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openImageEditor(page);
    const add = async (type) => {
      await page.locator(`[data-editor-tool="${type}"]`).click();
      const rows = page.locator("[data-editor-selection] > div");
      const count = await rows.count();
      await page.locator("[data-shape-add]").dblclick();
      assert.equal(await rows.count(), count + 1, "ダブルクリックしても追加は一件");
    };
    const action = async (name, times = 1) => {
      const button = page.getByRole("button", { name, exact: true });
      await button.click();
      if (times > 1) await button.evaluate((node, n) => {
        for (let index = 1; index < n; index++) node.click();
      }, times);
    };
    await add("ellipse");
    await action("円を上に移動");
    await action("円の幅を広げる");
    await action("円の高さを縮める");
    await add("mask");
    await action("黒塗りを左に移動", 25);
    await action("黒塗りの高さを伸ばす", 35);
    await action("黒塗りを下に移動", 5);
    await add("arrow");
    await action("矢印の先端を下に移動", 12);
    await action("矢印の先端を左に移動", 40);
    await action("矢印を上に移動", 35);
    await page.locator("[data-editor-save]").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    const { masks, annotations } = await readScreenshot(page, draftId);
    assert.equal(masks.length, 2);
    assert.equal(masks[1].x, 0);
    assert.equal(masks[1].y + masks[1].height, 1);
    assert.deepEqual(annotations.map((item) => item.type), ["ellipse", "arrow"]);
    const [circle, arrow] = annotations;
    assert.ok(circle.y < .38 && circle.width > .32 && circle.height < .24);
    assert.ok(arrow.x1 > arrow.x2 && arrow.x2 === 0, "水平な矢印を反転しても先端を画面の左端で止める");
    assert.ok(Math.min(arrow.y1, arrow.y2) === 0 && Math.abs(arrow.y1 - arrow.y2) < 1e-8);
  });
});

test("image editing keeps the canvas, keyboard target and actions visible in short windows", { timeout: 30_000 }, async () => {
  await withLocalReader(1, async (page) => {
    await page.locator(".image-edit-button").click();
    await page.locator("#imageEditorDialog[open]").waitFor();
    const viewports = [[640,360], [683,384], [568,320], [512,288], [768,432], [769,432], [768,800],
      [320,480], [390,844], [1024,768], [1366,768]];
    for (const [width,height] of viewports) {
      await page.setViewportSize({ width, height });
      await page.locator('[data-editor-tool="replacement"]').click();
      await page.keyboard.press("Enter");
      await page.keyboard.press("ArrowRight");
      const result = await page.locator("#imageEditorDialog").evaluate((dialog) => {
        const get = (selector) => dialog.querySelector(selector);
        const button = get('[data-replacement-action="add"]');
        const tools = get(".image-editor-tools");
        const rect = button.getBoundingClientRect();
        const pane = tools.getBoundingClientRect();
        const visible = (node) => {
          const box = node.getBoundingClientRect();
          return box.width >= 44 && box.height >= 44 && [box.top + 1, box.bottom - 1].every((y) =>
            node.contains(document.elementFromPoint(box.left + box.width / 2, y)));
        };
        return {
          focused: document.activeElement === button && visible(button),
          ring: rect.top >= pane.top + 5 && rect.bottom <= pane.bottom - 5,
          canvas: visible(get("#imageEditorCanvas")),
          actions: [...dialog.querySelectorAll("[data-editor-cancel], [data-editor-save]")].every(visible),
          fits: [dialog, tools, get(".image-editor-actions")].every((node) => node.scrollWidth <= node.clientWidth + 1)
        };
      });
      assert.deepEqual(result, { focused:true, ring:true, canvas:true, actions:true, fits:true }, width + "×" + height);
    }
    await page.locator(".image-editor-actions [data-editor-cancel]").click();
    await page.locator("#imageEditorDialog").waitFor({state:"hidden"});
  });
});

test("a manually added step accepts a sanitized image and opens the editor", { timeout: 20_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1024, height: 768 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(4_000);
    await page.goto(`${baseUrl}/seed.html`);
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({ id: "manual-upload-fixture", title: "合成画像の確認", description: "", steps: [{ id: "manual-step", order: 1, instruction: "手動で追加した手順" }], screenshots: [] });
    });
    await page.goto(`${baseUrl}/editor/editor.html#manual-upload-fixture`);
    // The editor can still be waiting for IndexedDB after the load event.
    await page.locator("#step-manual-step .image-file-actions summary").click();
    await page.getByRole("button", { name: "画像を選ぶ", exact: true }).waitFor();
    const input = page.locator(".image-upload-panel input[type=file]");
    assert.equal(await input.count(), 1, "画像がない手順には画像追加欄を表示する");
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
    await input.setInputFiles({ name: "synthetic-with-metadata.png", mimeType: "image/png", buffer: png });
    await page.waitForFunction(() => Boolean(document.querySelector(".screenshot-canvas")));
    const stored = await page.evaluate(async () => (await (await import("/storage/draft-store.js")).draftStore.get("manual-upload-fixture")));
    assert.equal(stored.screenshots.length, 1);
    assert.equal(stored.steps[0].screenshotId, stored.screenshots[0].id);
    assert.equal(stored.screenshots[0].dataUrl.startsWith("data:image/"), true, "画像は再エンコードしたdata URLとして保存する");
    await page.locator("#step-manual-step .image-edit-button").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "visible" });
    assert.equal(await page.locator("[data-editor-tool]").count(), 8);
    assert.equal(await page.locator('[data-editor-tool="replacement"]').textContent(), "個人情報");
    await page.locator('[data-editor-tool="replacement"]').click();
    assert.equal(await page.locator("[data-editor-replacement-type]").isVisible(), true);
    const replacementAdd = page.locator('[data-replacement-action="add"]');
    assert.equal(await replacementAdd.isVisible(), true);
    assert.equal(await replacementAdd.evaluate((element) => document.activeElement === element), true, "置換モード開始時は範囲追加へフォーカスを移す");
    // A focused button can still be clipped by the tool pane or covered by the footer.
    async function expectReplacementFocusInView(width) {
      await page.waitForFunction((expectedWidth) => {
        const button = document.querySelector('[data-replacement-action="add"]');
        if (innerWidth !== expectedWidth || document.activeElement !== button) return false;
        const rect = button.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const pane = button.closest(".image-editor-tools").getBoundingClientRect();
        const workspace = button.closest(".image-editor-workspace").getBoundingClientRect();
        return rect.top >= Math.max(pane.top, workspace.top, 0) + 5
          && rect.bottom <= Math.min(pane.bottom, workspace.bottom, innerHeight) - 5
          && rect.left >= Math.max(pane.left, workspace.left, 0) + 5
          && rect.right <= Math.min(pane.right, workspace.right, innerWidth) - 5
          && document.elementFromPoint(x, rect.top + 1) === button
          && document.elementFromPoint(x, rect.bottom - 1) === button;
      }, width);
    }
    await expectReplacementFocusInView(1024);
    await page.keyboard.press("Enter");
    await page.locator('[data-editor-selection] button').first().waitFor({ state: "visible" });
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.locator('[data-editor-save]').isVisible(), true);
    assert.equal(await page.locator('[data-editor-cancel]').first().isVisible(), true);
    await expectReplacementFocusInView(1024);
    const observations = { addButtonFocused: true, addButtonInView: true, sourceTextHidden: true };
    await captureEditorEvidence(page, "replacement-keyboard-1024", { operation: "replacement-add-enter-and-arrow", ...observations });
    await page.setViewportSize({ width: 1366, height: 768 });
    await expectReplacementFocusInView(1366);
    await captureEditorEvidence(page, "replacement-keyboard-1366", { operation: "replacement-mode-responsive", ...observations });
    await page.setViewportSize({ width: 390, height: 844 });
    await expectReplacementFocusInView(390);
    await captureEditorEvidence(page, "replacement-keyboard-390", { operation: "replacement-mode-responsive", ...observations });
    await page.setViewportSize({ width: 320, height: 640 });
    await expectReplacementFocusInView(320);
    await page.setViewportSize({ width: 768, height: 768 });
    await expectReplacementFocusInView(768);
    await page.keyboard.press("Shift+Tab");
    await page.setViewportSize({ width: 1024, height: 768 });
    assert.equal(await page.locator("[data-editor-replacement-person]").evaluate((field) => field === document.activeElement), true, "幅が変わっても別の入力欄からフォーカスを奪わない");
    await page.locator("[data-editor-cancel]").first().click();
    assert.equal(await page.locator("#imageEditorDialog").isVisible(), false);
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("JPEG header scanning accepts fill bytes and TEM before SOF, while malformed segments fail closed", { timeout: 20_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1024, height: 768 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(4_000);
    await page.goto(`${baseUrl}/seed.html`);
    await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({ id: "jpeg-marker-fixture", title: "JPEGマーカー確認", description: "", steps: [{ id: "jpeg-step", order: 1, instruction: "JPEGを追加" }], screenshots: [] });
    });
    await page.goto(`${baseUrl}/editor/editor.html#jpeg-marker-fixture`);

    const jpegDataUrl = await page.evaluate(() => {
      const canvas = document.createElement("canvas"); canvas.width = 320; canvas.height = 180;
      const context = canvas.getContext("2d"); context.fillStyle = "#087f7a"; context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = "#ffffff"; context.font = "bold 24px system-ui"; context.fillText("JPEG fixture", 24, 60);
      return canvas.toDataURL("image/jpeg", .82);
    });
    const jpegBytes = Buffer.from(jpegDataUrl.split(",")[1], "base64");
    assert.deepEqual([...jpegBytes.subarray(0, 2)], [0xff, 0xd8], "canvas JPEGはSOIから始まる");
    const decoratedJpeg = Buffer.concat([jpegBytes.subarray(0, 2), Buffer.from([0xff, 0xff, 0x01, 0xff]), jpegBytes.subarray(2)]);
    const input = page.locator("#step-jpeg-step .image-upload-panel input[type=file]");
    await input.setInputFiles({ name: "fill-tem.jpeg", mimeType: "image/jpeg", buffer: decoratedJpeg });
    await page.getByText("画像を端末に保存しました。公開できない情報が残っていないか確認してください。", { exact: true }).waitFor();
    const stored = await page.evaluate(async () => (await (await import("/storage/draft-store.js")).draftStore.get("jpeg-marker-fixture")));
    assert.equal(stored?.screenshots?.length, 1, "保存完了表示後にIDBへ画像が保存される");
    assert.equal(typeof stored.screenshots[0]?.dataUrl, "string");
    assert.equal(stored.screenshots[0].dataUrl.startsWith("data:image/"), true);
    const storedImage = await page.evaluate(async (dataUrl) => {
      const image = new Image(); image.src = dataUrl; await image.decode();
      return { width: image.naturalWidth, height: image.naturalHeight, dataUrl: image.src };
    }, stored.screenshots[0].dataUrl);
    assert.deepEqual({ width: storedImage.width, height: storedImage.height }, { width: 320, height: 180 }, "SOF後の寸法を保存する");
    assert.equal(storedImage.dataUrl.startsWith("data:image/png"), true, "保存時にメタデータを除いたPNGへ正規化する");
    assert.notEqual(storedImage.dataUrl, `data:image/jpeg;base64,${decoratedJpeg.toString("base64")}`, "入力JPEGのマーカー列をそのまま保存しない");

    await page.reload();
    await page.waitForFunction(() => {
      const canvas = document.querySelector("#step-jpeg-step .screenshot-canvas");
      return canvas?.width === 320 && canvas?.height === 180 && canvas?.dataset.previewRendered === "true";
    });
    const reloaded = await page.evaluate(async () => (await (await import("/storage/draft-store.js")).draftStore.get("jpeg-marker-fixture")));
    assert.equal(reloaded.screenshots[0].dataUrl, stored.screenshots[0].dataUrl, "再読込後も保存済み画像bytesを保持する");

    const assertMalformed = async (bytes, name) => {
      await input.setInputFiles({ name, mimeType: "image/jpeg", buffer: bytes });
      await page.getByText("画像の大きさを確認できませんでした。別の画像を選んでください。", { exact: true }).waitFor();
      const afterReject = await page.evaluate(async () => (await (await import("/storage/draft-store.js")).draftStore.get("jpeg-marker-fixture")));
      assert.equal(afterReject.screenshots[0].dataUrl, stored.screenshots[0].dataUrl, `${name}は保存済み画像を変更しない`);
    };
    await assertMalformed(Buffer.from([0xff, 0xd8, 0xff]), "truncated.jpeg");
    await assertMalformed(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x00]), "truncated-segment.jpeg");
    await assertMalformed(Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0a, 0x08, 0x00, 0x01, 0x00, 0x01, 0x03]), "short-sof.jpeg");
    await assertMalformed(Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x03, 0x00, 0x00, 0x00]), "mismatched-sof-components.jpeg");
    await assertMalformed(Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0c, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00]), "long-sof-components.jpeg");
    await input.setInputFiles({ name: "jpeg-as-png.png", mimeType: "image/png", buffer: jpegBytes });
    await page.locator("#step-jpeg-step .image-upload-message[data-state=error]").waitFor();
    const wrongMimeDraft = await page.evaluate(async () => (await (await import("/storage/draft-store.js")).draftStore.get("jpeg-marker-fixture")));
    assert.equal(wrongMimeDraft.screenshots[0].dataUrl, stored.screenshots[0].dataUrl, "MIMEとJPEGヘッダーが一致しない入力は保存済み画像を変更しない");
    await input.setInputFiles({ name: "renamed.gif", mimeType: "image/png", buffer: Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00\x00\x00", "binary") });
    await page.locator("#step-jpeg-step .image-upload-message[data-state=error]").waitFor();
    const afterGifReject = await page.evaluate(async () => (await (await import("/storage/draft-store.js")).draftStore.get("jpeg-marker-fixture")));
    assert.equal(afterGifReject.screenshots[0].dataUrl, stored.screenshots[0].dataUrl, "MIME typeを偽装したGIFは保存済み画像を変更しない");
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("image upload keeps transparency, isolates shared replacements, and rejects oversized decoded images", { timeout: 20_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1024, height: 768 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(4_000);
    await page.goto(`${baseUrl}/seed.html`);
    const originalDataUrl = await page.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 2; canvas.height = 2;
      return canvas.toDataURL("image/png");
    });
    await page.evaluate(async ({ originalDataUrl }) => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({
        id: "shared-image-upload-fixture",
        title: "画像差し替えの確認",
        description: "",
        steps: [
          { id: "shared-step-1", order: 1, instruction: "一つ目", screenshotId: "shared-image" },
          { id: "shared-step-2", order: 2, instruction: "二つ目", screenshotId: "shared-image" }
        ],
        screenshots: [{ id: "shared-image", dataUrl: originalDataUrl, annotations: [], masks: [] }]
      });
    }, { originalDataUrl });
    await page.goto(`${baseUrl}/editor/editor.html#shared-image-upload-fixture`);
    const input = page.locator("#step-shared-step-1 .image-upload-panel input[type=file]");
    assert.equal(await input.getAttribute("tabindex"), "-1", "ファイル選択用の補助入力をTab順から外す");
    const transparentDataUrl = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 2; canvas.height = 2;
      const context = canvas.getContext("2d");
      context.clearRect(0, 0, 2, 2);
      context.fillStyle = "rgba(8, 127, 122, .5)";
      context.fillRect(1, 1, 1, 1);
      return canvas.toDataURL("image/png");
    });
    const transparentPng = Buffer.from(transparentDataUrl.split(",")[1], "base64");
    await input.setInputFiles({ name: "transparent.png", mimeType: "image/png", buffer: transparentPng });
    await page.getByText("画像を端末に保存しました。公開できない情報が残っていないか確認してください。", { exact: true }).waitFor();
    const replaced = await page.evaluate(async () => {
      const { draftStore } = await import("/storage/draft-store.js");
      const current = await draftStore.get("shared-image-upload-fixture");
      const image = new Image(); image.src = current.screenshots.find((item) => item.id === current.steps[0].screenshotId).dataUrl; await image.decode();
      const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d"); context.drawImage(image, 0, 0);
      return { current, alpha: context.getImageData(0, 0, 1, 1).data[3] };
    });
    assert.notEqual(replaced.current.steps[0].screenshotId, "shared-image", "共有画像の差し替えは対象手順専用の画像に分ける");
    assert.equal(replaced.current.steps[1].screenshotId, "shared-image", "別手順の画像参照を保持する");
    assert.equal(replaced.current.screenshots.find((item) => item.id === "shared-image").dataUrl, originalDataUrl, "共有元画像を変更しない");
    assert.equal(replaced.alpha, 0, "透明PNGの透明度を保持する");

    await page.evaluate(() => {
      globalThis.__originalCreateImageBitmap = globalThis.createImageBitmap;
      globalThis.__decodeCalled = false;
      globalThis.createImageBitmap = async () => {
        globalThis.__decodeCalled = true;
        return { width: 12_001, height: 1, close() {} };
      };
    });
    await selectStep(page, "shared-step-2");
    const secondInput = page.locator("#step-shared-step-2 .image-upload-panel input[type=file]");
    const oversizedPng = Buffer.from(transparentPng);
    oversizedPng.writeUInt32BE(12_001, 16);
    await secondInput.setInputFiles({ name: "too-wide.png", mimeType: "image/png", buffer: oversizedPng });
    await page.getByText("画像の解像度が高すぎます。縦横12,000px以下、合計4,000万画素以内の画像を選んでください。", { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => globalThis.__decodeCalled), false, "画像の寸法を確認できないままデコードしない");
    const afterReject = await page.evaluate(async () => (await (await import("/storage/draft-store.js")).draftStore.get("shared-image-upload-fixture")));
    assert.equal(afterReject.steps[1].screenshotId, "shared-image", "解像度超過時は下書きを変更しない");
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

async function withPendingSharedReplacement(run) {
  await withLocalReader(2, async (page, draftId) => {
    const replacement = await page.evaluate(async (id) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      for (const image of draft.screenshots) image.privacyReview = { reviewRequired: true, reasonCodes: ["manual_image_review"] };
      const copy = structuredClone(draft.steps[0]);
      copy.id = "copy";
      draft.steps.splice(1, 0, copy);
      draft.steps.forEach((step, index) => { step.order = index + 1; });
      await draftStore.put(draft);
      return draft.screenshots[1].dataUrl.split(",")[1];
    }, draftId);
    await page.reload();
    await page.evaluate(() => {
      const decode = globalThis.createImageBitmap;
      globalThis.createImageBitmap = async (...args) => {
        globalThis.createImageBitmap = decode;
        const bitmap = await decode(...args);
        const failed = await new Promise((release) => { globalThis.releaseReplacement = release; });
        if (failed) { bitmap.close(); throw new Error("synthetic decode failure"); }
        return bitmap;
      };
    });
    await page.locator("#step-step-1 .image-upload-panel input").setInputFiles({
      name: "replacement.png", mimeType: "image/png", buffer: Buffer.from(replacement, "base64")
    });
    await page.waitForFunction(() => typeof globalThis.releaseReplacement === "function");
    await run(page, draftId);
  });
}

async function replayEdit(page, draftId, action) {
  const read = () => page.evaluate(async (id) => (await import("/storage/draft-store.js")).draftStore.get(id), draftId);
  const previous = (await read()).localRevision;
  await page.keyboard.press(action === "undo" ? "Control+z" : "Control+Shift+z");
  await page.waitForFunction(async ({ id, previous }) => {
    const stored = await (await import("/storage/draft-store.js")).draftStore.get(id);
    return stored.localRevision !== previous && document.getElementById("saveState").dataset.state === "saved";
  }, { id: draftId, previous });
  return read();
}

test("undo separates a delayed replacement from edits found by search and never restores a queued image", { timeout: 25_000 }, async () => {
  await withPendingSharedReplacement(async (page, draftId) => {
    const read = () => page.evaluate(async (id) => (await import("/storage/draft-store.js")).draftStore.get(id), draftId);
    const initial = await read();
    await page.locator("#findSteps").click();
    await page.locator("#stepQuery").fill("手順 ３");
    await page.locator("#stepQuery").press("Enter");
    const other = page.locator("#step-step-2 textarea");
    const updated = "ご希望の日時を選択します。";
    await other.fill(updated);
    assert.equal(await page.locator("#undo").isDisabled(), true);
    await page.evaluate(() => globalThis.releaseReplacement());
    await page.locator("#undo:enabled").waitFor();
    await page.locator("#saveState[data-state=saved]").waitFor();
    assert.equal(await other.inputValue(), updated);
    const applied = await read();
    assert.notEqual(applied.steps[0].screenshotId, initial.steps[0].screenshotId);
    assert.equal(applied.steps[0].privacyReview.reviewRequired, true);
    const withoutImageChange = await replayEdit(page, draftId, "undo");
    assert.equal(withoutImageChange.steps[2].instruction, updated, "undo the upload alone");
    assert.equal(await other.inputValue(), updated);
    assert.deepEqual(withoutImageChange.steps[0], initial.steps[0]);
    assert.deepEqual(withoutImageChange.screenshots, initial.screenshots);
    const original = await replayEdit(page, draftId, "undo");
    assert.deepEqual(original.steps, initial.steps, "undoing text must not restore a pending upload");
    assert.deepEqual(original.screenshots, initial.screenshots);
    const edited = await replayEdit(page, draftId, "redo");
    assert.deepEqual(edited.steps, withoutImageChange.steps);
    const replaced = await replayEdit(page, draftId, "redo");
    assert.deepEqual(replaced.steps, applied.steps);
    assert.deepEqual(replaced.screenshots, applied.screenshots);
    await page.reload();
    await other.waitFor();
    assert.equal(await other.inputValue(), updated);
    assert.deepEqual((await read()).steps, applied.steps);
  });
});

test("a shared image cannot be confirmed until its replacement finishes on the other step", { timeout: 25_000 }, async () => {
  await withPendingSharedReplacement(async (page, draftId) => {
    const shape = page.locator('[data-open-tool="rectangle"]');
    assert.equal(await shape.isDisabled(), true, "The toolbar must not offer an edit that is ignored during replacement");
    assert.equal(await page.locator("#detail .image-edit-button").isDisabled(), true);
    assert.equal(await page.locator("[data-inspect-image]").isDisabled(), true);
    assert.ok(await page.locator("[data-inspect-natural]").isDisabled());
    assert.equal(await page.locator("#detail .screenshot-canvas").getAttribute("aria-disabled"), "true");
    await selectStep(page, "step-2");
    assert.equal(await shape.isEnabled(), true);
    await page.locator('#detail canvas[data-preview-rendered="true"]').waitFor();
    assert.equal(await page.locator("[data-confirm-image]").isEnabled(), true, "an unrelated image remains reviewable");
    assert.equal(await page.locator("[data-inspect-image]").isEnabled(), true);
    assert.ok(await page.locator("[data-inspect-natural]").isEnabled());
    await selectStep(page, "copy");
    await page.locator('#detail canvas[data-preview-rendered="true"]').waitFor();
    const advance = page.locator("[data-confirm-next]");
    assert.equal(await advance.isDisabled(), true);
    assert.equal(await page.locator("[data-inspect-image]").isDisabled(), true);
    assert.equal(await page.locator("[data-confirm-image]").isDisabled(), true);
    const natural = page.locator("[data-inspect-natural]");
    assert.ok(await natural.isDisabled());
    await natural.dispatchEvent("click");
    assert.equal(await page.locator("#readerZoom[open]").count(), 0);
    assert.match(await page.locator("#detail .image-state-actions").textContent(), /差し替え中/);
    await advance.dispatchEvent("click");
    assert.equal(await page.locator("#detail article").getAttribute("data-step-id"), "copy");
    await page.locator("#step-copy textarea").fill("別手順で編集中の説明");
    await page.evaluate(() => globalThis.releaseReplacement());
    await page.locator("#step-copy [data-confirm-next]:enabled").waitFor();
    assert.equal(await page.locator("#step-copy textarea").evaluate((node) => node === document.activeElement), true);
    assert.equal((await readScreenshot(page, draftId)).privacyReview.reviewRequired, true, "review still requires an explicit click");
    await advance.click();
    await page.locator("#step-step-2").waitFor();
    await page.reload();
    const stored = await page.evaluate(async (id) => (await import("/storage/draft-store.js")).draftStore.get(id), draftId);
    const [target, copy, other] = stored.steps;
    assert.notEqual(target.screenshotId, "image-1");
    assert.equal(target.imageState.status, "protected");
    assert.equal(stored.screenshots.find((image) => image.id === target.screenshotId).privacyReview.reviewRequired, true);
    assert.equal(copy.screenshotId, "image-1");
    assert.equal(copy.instruction, "別手順で編集中の説明");
    assert.equal(copy.imageState.status, "ready");
    assert.equal(stored.screenshots.find((image) => image.id === other.screenshotId).privacyReview.reviewRequired, true);
  });
});

test("undoing edits during a failed replacement keeps the failure and the explicit recovery action", { timeout: 25_000 }, async () => {
  await withPendingSharedReplacement(async (page, draftId) => {
    await selectStep(page, "step-2");
    await page.locator("#step-step-2 textarea").fill("別の説明");
    await page.evaluate(() => globalThis.releaseReplacement(true));
    await page.locator("#undo:enabled").waitFor();
    await page.locator("#saveState[data-state=saved]").waitFor();
    const reverted = await replayEdit(page, draftId, "undo");
    assert.equal(reverted.steps[2].instruction, "手順 2");
    assert.equal(reverted.steps[0].imageState?.status, "failed");
    const redone = await replayEdit(page, draftId, "redo");
    assert.equal(redone.steps[2].instruction, "別の説明");
    assert.equal(redone.steps[0].imageState?.status, "failed");
    await selectStep(page, "step-1");
    await page.locator(".image-upload-message[data-state=error]").waitFor();
    await page.getByRole("button", { name: "元の画像を使う" }).press("Enter");
    await page.locator("#detail canvas:focus").waitFor();
    await page.locator(".image-upload-message[data-state=error]").waitFor({ state: "hidden" });
    await page.locator("#saveState[data-state=saved]").waitFor();
    assert.equal((await readScreenshot(page, draftId)).privacyReview.reviewRequired, true);
  });
});

test("a shared image can be reviewed after a failed replacement without dismissing that failure", { timeout: 25_000 }, async () => {
  await withPendingSharedReplacement(async (page, draftId) => {
    await selectStep(page, "copy");
    await page.getByText(/同じ画像を使う別の手順で差し替え中/).waitFor();
    await page.evaluate(() => globalThis.releaseReplacement(true));
    await page.locator("#step-copy [data-confirm-image]:enabled").click();
    await page.locator("#step-copy .next-review").waitFor();
    await selectStep(page, "step-1");
    await page.locator(".image-upload-message[data-state=error]").waitFor();
    const stored = await page.evaluate(async (id) => (await import("/storage/draft-store.js")).draftStore.get(id), draftId);
    assert.equal(stored.steps[0].screenshotId, "image-1");
    assert.equal(stored.steps[0].imageState.status, "failed");
    assert.equal(stored.steps[1].imageState.status, "ready");
    assert.equal(stored.screenshots.length, 2);
  });
});

test("a shared image can be replaced again from the copy without reselecting it", { timeout: 25_000 }, async () => {
  await withPendingSharedReplacement(async (page, draftId) => {
    await selectStep(page, "copy");
    await page.getByText(/同じ画像を使う別の手順で差し替え中/).waitFor();
    await page.evaluate(() => globalThis.releaseReplacement());
    await page.locator("#step-copy [data-confirm-next]:enabled").waitFor();
    const old = await readScreenshot(page, draftId);
    const source = await readScreenshot(page, draftId, "image-2");
    await page.locator("#step-copy .image-upload-panel input").setInputFiles({
      name: "second.png", mimeType: "image/png", buffer: Buffer.from(source.dataUrl.split(",")[1], "base64")
    });
    await page.locator("#step-copy [data-confirm-next]:enabled").waitFor();
    const replaced = await readScreenshot(page, draftId);
    assert.ok(replaced.dataUrl !== old.dataUrl, "the file chosen on the copy must also persist");
    assert.equal(replaced.privacyReview.reviewRequired, true);
  });
});

test("a shared image edit cannot invalidate a pending replacement on another step", { timeout: 25_000 }, async () => {
  await withPendingSharedReplacement(async (page, draftId) => {
    await openImageEditor(page, "copy");
    await page.locator('[data-editor-tool="text"]').click();
    await dragCanvas(page, page.locator("#imageEditorCanvas"), .15, .18, .15, .18);
    await page.locator("[data-editor-text]").fill("複製先の注釈");
    await page.locator("[data-editor-save]").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    await page.evaluate(() => globalThis.releaseReplacement());
    await page.locator("#step-copy [data-confirm-next]:enabled").waitFor();
    const stored = await page.evaluate(async (id) => (await import("/storage/draft-store.js")).draftStore.get(id), draftId);
    assert.notEqual(stored.steps[0].screenshotId, "image-1");
    const fresh = stored.screenshots.find((entry) => entry.id === stored.steps[0].screenshotId);
    assert.deepEqual(fresh.annotations, []);
    const shared = stored.screenshots.find((entry) => entry.id === "image-1");
    assert.equal(shared.annotations.some((entry) => entry.text === "複製先の注釈"), true);
    assert.equal(shared.privacyReview.reviewRequired, true);
  });
});

test("image upload enforces draft image count and total capacity", { timeout: 20_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1024, height: 768 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(4_000);
    await page.goto(`${baseUrl}/seed.html`);
    const tinyPng = await page.evaluate(() => {
      const canvas = document.createElement("canvas"); canvas.width = 2; canvas.height = 2;
      return canvas.toDataURL("image/png");
    });
    await page.evaluate(async ({ tinyPng }) => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({
        id: "image-limit-fixture",
        title: "画像上限の確認",
        description: "",
        steps: [
          { id: "limit-step-1", order: 1, instruction: "一つ目", screenshotId: "image-0" },
          { id: "limit-step-2", order: 2, instruction: "二つ目", screenshotId: "image-0" }
        ],
        screenshots: Array.from({ length: 100 }, (_, index) => ({ id: `image-${index}`, dataUrl: tinyPng, annotations: [], masks: [] }))
      });
    }, { tinyPng });
    await page.goto(`${baseUrl}/editor/editor.html#image-limit-fixture`);
    const countInput = page.locator("#step-limit-step-1 .image-upload-panel input[type=file]");
    const upload = Buffer.from(tinyPng.split(",")[1], "base64");
    await countInput.setInputFiles({ name: "count-limit.png", mimeType: "image/png", buffer: upload });
    await page.getByText("画像は100件まで追加できます。", { exact: true }).waitFor();
    const countDraft = await page.evaluate(async () => (await (await import("/storage/draft-store.js")).draftStore.get("image-limit-fixture")));
    assert.equal(countDraft.screenshots.length, 100, "画像件数超過時は下書きを変更しない");

    await page.evaluate(async ({ tinyPng }) => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({ id: "image-total-fixture", title: "画像合計サイズの確認", description: "", steps: [{ id: "total-step", order: 1, instruction: "一つ目", screenshotId: "total-image" }], screenshots: [{ id: "total-image", dataUrl: tinyPng, annotations: [], masks: [] }] });
    }, { tinyPng });
    await page.goto(`${baseUrl}/seed.html`);
    await page.goto(`${baseUrl}/editor/editor.html#image-total-fixture`);
    await page.evaluate(() => {
      globalThis.__originalReadAsDataURL = FileReader.prototype.readAsDataURL;
      FileReader.prototype.readAsDataURL = function () {
        Object.defineProperty(this, "result", { configurable: true, value: `data:image/png;base64,${"A".repeat(140_000_000)}` });
        queueMicrotask(() => this.onload?.());
      };
    });
    const totalInput = page.locator("#step-total-step .image-upload-panel input[type=file]");
    await totalInput.setInputFiles({ name: "total-limit.png", mimeType: "image/png", buffer: upload });
    await page.getByText("画像の合計サイズが大きすぎます。画像を減らすか、小さい画像を選んでください。", { exact: true }).waitFor();
    const totalDraft = await page.evaluate(async () => (await (await import("/storage/draft-store.js")).draftStore.get("image-total-fixture")));
    assert.equal(totalDraft.screenshots[0].id, "total-image", "合計サイズ超過時は元画像を保持する");
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test("20-step image-first editor keeps selection, undo, image color and responsive controls", { timeout: 60_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, reducedMotion: "reduce" });
    const page = await context.newPage(); page.setDefaultTimeout(5_000);
    for (const width of [1366, 1024, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const draftId = `twenty-step-unified-${width}`;
      await seedImageEditorDraft(page, baseUrl, draftId, 20);
      assert.equal(await page.locator(".step-article").count(), 1);
      const header = await page.locator(".editor-header").boundingBox();
      const preview = await page.locator(".screenshot-preview").boundingBox();
      const caption = await page.locator(".instruction-label textarea").boundingBox();
      assert.ok(header.height >= 64 && header.height <= 96, "保存状態を収めるコンパクトなヘッダー");
      assert.ok(preview.y < 180 && preview.y + preview.height < 700, "画像が初期画面に収まる");
      assert.ok(caption.y < 760, "画像の下に操作文が見える");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, "横方向にはみ出さない");
      if (width === 1024) assert.equal(await page.locator("#contextTools").isVisible(), false);
      if (width === 390) assert.equal(await page.locator("#stepNavigation").isVisible(), false);
      await selectStep(page, "step-17");
      await page.locator("#step-step-17 textarea").fill("17番の説明を修正");
      assert.equal(await page.locator(".step-article").getAttribute("data-step-id"), "step-17");
      await openStepMenu(page, "step-17");
      await page.getByRole("button", { name: "前へ移動", exact: true }).click();
      assert.match(await page.locator("#step-step-17 h3").textContent(), /16 \/ 20/);
      await page.keyboard.press("Control+z");
      assert.match(await page.locator("#step-step-17 h3").textContent(), /17 \/ 20/);
      await openStepMenu(page, "step-17");
      await page.locator(".step-controls .danger").click();
      assert.equal(await page.locator(".step-article").getAttribute("data-step-id"), "step-18");
      await page.keyboard.press("Control+z");
      assert.equal(await page.locator(".step-article").getAttribute("data-step-id"), "step-17");
      assert.equal(await page.locator("#step-step-17 textarea").inputValue(), "17番の説明を修正");
      if (width === 390) await page.locator("#openNavigation").click();
      await page.locator("#addStep").click();
      const addedId = await page.locator(".step-article").getAttribute("data-step-id");
      assert.notEqual(addedId, "step-17");
      assert.match(await page.locator(".step-article h3").textContent(), /18 \/ 21/);
      assert.equal(await page.locator(".instruction-label textarea").evaluate((node) => node === document.activeElement), true);
      await page.keyboard.press("Control+z");
      await selectStep(page, "step-17");
      await openImageEditor(page, "step-17");
      assert.equal(await page.locator("#imageEditorDialog").evaluate((node) => node.matches(":modal")), false, "別画面ではなく中央で画像を編集する");
      await page.locator('[data-editor-tool="rectangle"]').click();
      await dragCanvas(page, page.locator("#imageEditorCanvas"), .2, .2, .45, .4);
      await page.locator("[data-editor-color]").evaluate((node) => { node.value = "#df4a36"; node.dispatchEvent(new Event("input", { bubbles: true })); });
      await mkdir(".artifacts/unified-editor", { recursive: true });
      if(width>768){const footer=await page.locator(".image-editor-actions").boundingBox(),statusBar=await page.locator("#status").boundingBox();assert.ok(footer.y+footer.height<=statusBar.y+1,"Apply/Cancel remains above the status bar");}
      if(width===390){const header=await page.locator('.image-editor-form>header').boundingBox(),canvas=await page.locator('#imageEditorCanvas').boundingBox(),tools=await page.locator('.image-editor-tools').boundingBox();assert.ok(canvas.y>=header.y+header.height-1,"画像は編集見出しに隠れない");assert.ok(canvas.y+canvas.height<=tools.y+1,"画像と設定が重ならない");}
      await page.screenshot({ path: `.artifacts/unified-editor/inline-tools-${width}.png` });
      await page.locator("[data-editor-save]").click();
      await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
      assert.equal((await readScreenshot(page, draftId, "image-17")).annotations[0].color, "#df4a36");
      assert.equal(await page.locator(".step-article").getAttribute("data-step-id"), "step-17");
      await page.screenshot({ path: `.artifacts/unified-editor/selected-step-${width}.png` });
      await page.reload();
      assert.equal(await page.locator(".step-article").getAttribute("data-step-id"), "step-17", "再読込でも選択IDを引き継ぐ");
    }
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise((resolveServer) => server.close(resolveServer)); }
});

test("output waits from file decode through IDB and blocks unreviewed or failed images", { timeout: 30_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1366, height: 900 } });
    const page = await context.newPage(); page.setDefaultTimeout(5_000);
    await seedImageEditorDraft(page, baseUrl, "pending-file-output", 20);
    await selectStep(page, "step-17");
    await page.evaluate(() => {
      const original = globalThis.createImageBitmap;
      globalThis.__decodeStarted = false;
      globalThis.createImageBitmap = async (...args) => { globalThis.__decodeStarted = true; await new Promise((resolve) => { globalThis.__releaseDecode = resolve; }); return original(...args); };
    });
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
    await page.locator("#detail input[type=file]").setInputFiles({ name: "safe-synthetic.png", mimeType: "image/png", buffer: png });
    await page.waitForFunction(() => globalThis.__decodeStarted);
    await page.locator("#share").click();
    assert.equal(await page.locator("#startShare").isDisabled(), true, "decode開始直後に共有が先行しない");
    assert.match(await page.locator("#outputIssues").textContent(), /手順17/);
    await captureEditorEvidence(page, "image-decode-pending-share-blocked", { operation: "share-during-delayed-image-decode", shareDisabled: await page.locator("#startShare").isDisabled(), issues: await page.locator("#outputIssues").textContent() });
    await page.locator("#cancelOutput").click();
    assert.equal(await page.locator(".step-article").getAttribute("data-step-id"), "step-17");
    await page.evaluate(() => globalThis.__releaseDecode());
    await page.waitForFunction(() => document.querySelector("#step-step-17 .image-status")?.dataset.state === "review");
    await page.locator("#share").click();
    assert.equal(await page.locator("#startShare").isDisabled(), true, "手動画像は明示確認まで共有しない");
    await captureEditorEvidence(page, "image-needs-review-share-blocked", { operation: "share-before-image-review", shareDisabled: await page.locator("#startShare").isDisabled() });
    await page.locator("#outputIssues button").first().click();
    await page.locator("#step-step-17 .image-state-actions button").first().click();
    await page.locator("#share").click();
    await page.locator("#startShare:not([disabled])").waitFor();
    assert.equal(await page.locator("#startShare").isDisabled(), false);
    await page.locator("#cancelOutput").click();
    await page.locator("#detail input[type=file]").setInputFiles({ name: "broken.png", mimeType: "image/png", buffer: Buffer.from("broken") });
    await page.locator(".image-upload-message[data-state=error]").waitFor();
    await page.locator("#share").click();
    assert.equal(await page.locator("#startShare").isDisabled(), true, "失敗した差し替えを黙って除外しない");
    await captureEditorEvidence(page, "image-replacement-failed-share-blocked", { operation: "share-after-invalid-image-replacement", shareDisabled: await page.locator("#startShare").isDisabled(), issues: await page.locator("#outputIssues").textContent() });
    await page.locator("#outputIssues button").click();
    await page.locator("#step-step-17 .image-state-actions button").first().click();
    await page.locator("#share").click();
    await page.locator("#startShare:not([disabled])").waitFor();
    assert.equal(await page.locator("#startShare").isDisabled(), false);
    await captureEditorEvidence(page, "image-original-restored-share-ready", { operation: "explicitly-keep-original-image-after-replacement-failure", shareDisabled: await page.locator("#startShare").isDisabled() });
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise((resolveServer) => server.close(resolveServer)); }
});

test("raw native image confirmation keeps bytes and reopens Office and cloud output", { timeout: 30_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1366, height: 900 } });
    const page = await context.newPage(); page.setDefaultTimeout(5_000);
    const draftId = "raw-native-confirmation-fixture";
    await seedImageEditorDraft(page, baseUrl, draftId, 1);
    await page.goto(`${baseUrl}/seed.html`);
    const rawDataUrl = await page.evaluate(async (id) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      const review = { replacementCount: 0, protectedRegionCount: 0, reviewRequired: true, reasonCodes: ["manual_image_review"], replacements: [] };
      draft.steps[0].imageState = { status: "protected", reason: null, attempts: 1, version: 1 };
      draft.steps[0].privacyReview = structuredClone(review);
      draft.screenshots[0].privacyReview = review;
      await draftStore.put(draft);
      return draft.screenshots[0].dataUrl;
    }, draftId);
    await page.goto(`${baseUrl}/editor/editor.html#${draftId}`);
    await page.locator("#step-step-1").waitFor();

    await page.locator("details.header-office-actions").evaluate((node) => { node.open = true; });
    await page.locator("#exportWord").click();
    await page.locator("#outputGate").waitFor({ state: "visible" });
    assert.equal(await page.locator("#startRegistration").isDisabled(), true, "Office output must stay blocked before raw image confirmation");
    await page.locator("#outputIssues button").first().click();
    await page.locator("#step-step-1 .image-state-actions button").first().click();
    await page.waitForFunction(async (id) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      return draft?.steps?.[0]?.imageState?.status === "ready" && draft.steps[0].privacyReview?.reviewRequired === false && draft.screenshots[0].privacyReview?.reviewRequired === false;
    }, draftId);
    const confirmed = await page.evaluate(async (id) => (await (await import("/storage/draft-store.js")).draftStore.get(id)), draftId);
    assert.equal(confirmed.screenshots[0].dataUrl, rawDataUrl, "confirmation must retain the original native image bytes");
    assert.equal(confirmed.steps[0].imageState.status, "ready");
    assert.equal(confirmed.steps[0].privacyReview.reviewRequired, false);
    assert.equal(confirmed.screenshots[0].privacyReview.reviewRequired, false);

    await page.locator("details.header-office-actions").evaluate((node) => { node.open = true; });
    await page.locator("#exportWord").click();
    await page.locator("#outputGate").waitFor({ state: "visible" });
    await page.locator("#startRegistration:not([disabled])").waitFor();
    assert.equal(await page.locator("#startRegistration").isDisabled(), false, "Office output must resume after explicit image confirmation");
    await page.locator("#cancelOutput").click();
    await page.locator("#share").click();
    await page.locator("#outputGate").waitFor({ state: "visible" });
    await page.locator("#startShare:not([disabled])").waitFor();
    assert.equal(await page.locator("#startShare").isDisabled(), false, "cloud output must resume after explicit image confirmation");
    await page.locator("#cancelOutput").click();
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise((resolveServer) => server.close(resolveServer)); }
});

test("an unassigned zero-event cover stays gated after add-step until the same image is confirmed", { timeout: 30_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  const draftId = "zero-event-cover-add-step-gate";
  const rawDataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1366, height: 900 } });
    const page = await context.newPage(); page.setDefaultTimeout(5_000);
    await page.goto(baseUrl + "/seed.html");
    await page.evaluate(async ({ draftId: id, dataUrl }) => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({
        id,
        title: "撮影画像の確認",
        description: "",
        steps: [],
        screenshots: [{ id: "cover", dataUrl, masks: [], privacyReview: { replacementCount: 0, protectedRegionCount: 0, reviewRequired: true, reasonCodes: ["manual_image_review"], replacements: [] } }]
      });
    }, { draftId, dataUrl: rawDataUrl });
    await page.goto(`${baseUrl}/editor/editor.html#${draftId}`);
    await page.locator("#addStep").click();
    await page.locator(".step-article").first().waitFor();
    const assigned = await page.evaluate(async (id) => (await (await import("/storage/draft-store.js")).draftStore.get(id)), draftId);
    assert.equal(assigned.steps.length, 1);
    assert.equal(assigned.steps[0].screenshotId, "cover");
    assert.equal(assigned.steps[0].imageState.status, "protected");
    assert.equal(assigned.steps[0].privacyReview.reviewRequired, true);
    const stepId = assigned.steps[0].id;

    await page.locator("details.header-office-actions").evaluate((node) => { node.open = true; });
    await page.locator("#exportWord").click();
    await page.locator("#outputGate").waitFor({ state: "visible" });
    assert.equal(await page.locator("#startRegistration").isDisabled(), true, "an unreviewed orphan cover must block Office output");
    await page.locator("#outputIssues button").click();
    await page.locator(`#step-${stepId} .image-state-actions button`).first().click();
    await page.waitForFunction(async (id) => {
      const draft = await (await import("/storage/draft-store.js")).draftStore.get(id);
      return draft?.steps?.[0]?.imageState?.status === "ready" && draft.steps[0].privacyReview?.reviewRequired === false;
    }, draftId);
    const confirmed = await page.evaluate(async (id) => (await (await import("/storage/draft-store.js")).draftStore.get(id)), draftId);
    assert.equal(confirmed.screenshots[0].dataUrl, rawDataUrl, "confirmation must keep the cover bytes");
    assert.equal(confirmed.screenshots[0].privacyReview.reviewRequired, false);

    await page.locator("details.header-office-actions").evaluate((node) => { node.open = true; });
    await page.locator("#exportWord").click();
    await page.locator("#outputGate").waitFor({ state: "visible" });
    await page.locator("#startRegistration:not([disabled])").waitFor();
    await page.locator("#cancelOutput").click();
    await page.locator("#share").click();
    await page.locator("#outputGate").waitFor({ state: "visible" });
    await page.locator("#startShare:not([disabled])").waitFor();
    await page.locator("#cancelOutput").click();
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise((resolveServer) => server.close(resolveServer)); }
});

test("Office selection rejects empty and blank steps before opening the auth gate", { timeout: 30_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  const draftId = "office-step-validation-before-gate";
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1366, height: 900 } });
    const page = await context.newPage(); page.setDefaultTimeout(5_000);
    await page.goto(baseUrl + "/seed.html");
    await page.evaluate(async (id) => {
      const { draftStore } = await import("/storage/draft-store.js");
      await draftStore.put({ id, title: "手順の検証", description: "", steps: [], screenshots: [] });
    }, draftId);
    await page.goto(`${baseUrl}/editor/editor.html#${draftId}`);
    await page.locator("details.header-office-actions").evaluate((node) => { node.open = true; });
    await page.locator("#exportWord").click();
    assert.equal(await page.locator("#outputGate").evaluate((element) => element.open), false, "zero steps must be rejected before the auth gate");
    assert.match(await page.locator("#officeExportStatus").textContent(), /手順を1件以上、200件以内/u);

    await page.locator("#addStep").click();
    const instruction = page.locator("#detail textarea");
    await instruction.fill("");
    await page.locator("details.header-office-actions").evaluate((node) => { node.open = true; });
    await page.locator("#exportWord").click();
    assert.equal(await page.locator("#outputGate").evaluate((element) => element.open), false, "blank instruction must be rejected before the auth gate");
    assert.match(await page.locator("#officeExportStatus").textContent(), /手順1の説明を入力/u);
    assert.equal(await instruction.evaluate((element) => document.activeElement === element), true, "invalid instruction should receive focus");

    await instruction.fill("確認して保存します。");
    await page.locator("details.header-office-actions").evaluate((node) => { node.open = true; });
    await page.locator("#exportWord").click();
    await page.locator("#outputGate").waitFor({ state: "visible" });
    await page.locator("#startRegistration:not([disabled])").waitFor();
    assert.equal(await page.locator("#startRegistration").isDisabled(), false, "valid steps should resume the normal Office gate");
    await page.locator("#cancelOutput").click();
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise((resolveServer) => server.close(resolveServer)); }
});

test("editing a confirmed image requires a fresh review before output", { timeout: 30_000 }, async () => {
  const server = serveExtension();
  await new Promise((resolveServer) => server.listen(0, "127.0.0.1", resolveServer));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  const draftId = "confirmed-image-edit-review-gate";
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, viewport: { width: 1366, height: 900 } });
    const page = await context.newPage(); page.setDefaultTimeout(5_000);
    await seedImageEditorDraft(page, baseUrl, draftId, 1);
    await page.goto(baseUrl + "/seed.html");
    const original = await page.evaluate(async (id) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const draft = await draftStore.get(id);
      const review = { replacementCount: 1, protectedRegionCount: 0, reviewRequired: false, reasonCodes: ["synthetic_review"], replacements: [{ id: "kept-region", kind: "name", text: "山田 花子", x: .1, y: .1, width: .2, height: .1 }] };
      draft.steps[0].imageState = { status: "ready", reason: null, attempts: 1, version: 1 };
      draft.steps[0].privacyReview = structuredClone(review);
      draft.screenshots[0].privacyReview = review;
      draft.steps.push({ id: "step-2", order: 2, instruction: "同じ画像を参照", screenshotId: draft.screenshots[0].id, imageState: { status: "ready", reason: null, attempts: 1, version: 1 }, privacyReview: structuredClone(review) });
      await draftStore.put(draft);
      return draft.screenshots[0].dataUrl;
    }, draftId);
    await page.goto(`${baseUrl}/editor/editor.html#${draftId}`);
    await openImageEditor(page, "step-1");
    await page.locator("[data-editor-save]:not([disabled])").waitFor();
    await page.locator("[data-editor-save]").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    let unchanged = await page.evaluate(async (id) => (await (await import("/storage/draft-store.js")).draftStore.get(id)), draftId);
    assert.equal(unchanged.screenshots[0].privacyReview.reviewRequired, false, "no-op save keeps the review state");
    await openImageEditor(page, "step-1");
    await page.locator("[data-editor-cancel]").first().click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    unchanged = await page.evaluate(async (id) => (await (await import("/storage/draft-store.js")).draftStore.get(id)), draftId);
    assert.equal(unchanged.screenshots[0].privacyReview.reviewRequired, false, "cancel keeps the review state");
    await openImageEditor(page, "step-1");
    await page.locator('[data-editor-tool="rectangle"]').click();
    await dragCanvas(page, page.locator("#imageEditorCanvas"), .2, .2, .45, .4);
    await page.locator("[data-editor-save]").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });
    const edited = await page.evaluate(async (id) => (await (await import("/storage/draft-store.js")).draftStore.get(id)), draftId);
    assert.equal(edited.screenshots[0].dataUrl, original, "annotation edits keep the source bytes");
    assert.equal(edited.screenshots[0].privacyReview.reviewRequired, true);
    assert.equal(edited.screenshots[0].privacyReview.replacementCount, 1, "existing replacement metadata is retained");
    assert.deepEqual(edited.screenshots[0].privacyReview.replacements.map((item) => item.id), ["kept-region"]);
    assert.equal(edited.steps[0].privacyReview.reviewRequired, true);
    assert.equal(edited.steps[1].privacyReview.reviewRequired, true, "all referencing steps require review");
    assert.equal(edited.steps[0].imageState.status, "protected");
    assert.equal(edited.steps[1].imageState.status, "protected");

    // A second edit starts from the protected step object. The save replaces
    // draft.steps with a clone, so confirmation must render the current step
    // rather than the stale object captured by the editor button closure.
    await openImageEditor(page, "step-1");
    await page.locator('[data-editor-tool="rectangle"]').click();
    await dragCanvas(page, page.locator("#imageEditorCanvas"), .5, .2, .7, .35);
    await page.locator("[data-editor-save]").click();
    await page.locator("#imageEditorDialog").waitFor({ state: "hidden" });

    await page.locator("details.header-office-actions").evaluate((node) => { node.open = true; });
    await page.locator("#exportWord").click();
    await page.locator("#outputGate").waitFor({ state: "visible" });
    assert.equal(await page.locator("#startRegistration").isDisabled(), true, "changed pixels must block Office until review");
    await page.locator("#cancelOutput").click();
    await page.locator("#share").click();
    await page.locator("#outputGate").waitFor({ state: "visible" });
    assert.equal(await page.locator("#startShare").isDisabled(), true, "changed pixels must block cloud output until review");
    await page.locator("#outputIssues button").first().click();
    await page.locator("#step-step-1 .image-state-actions button").first().click();
    await page.waitForFunction(() => document.querySelector("#step-step-1 .image-status")?.dataset.state === "ready");
    assert.match(await page.locator("#privacySummary").textContent(), /確認済みの画像/u, "確認後は選択中の画像パネルへ確認済みを即時表示する");
    await page.waitForFunction(async (id) => {
      const draft = await (await import("/storage/draft-store.js")).draftStore.get(id);
      return draft?.steps?.every((step) => step.imageState?.status === "ready" && step.privacyReview?.reviewRequired === false);
    }, draftId);
    await page.locator("details.header-office-actions").evaluate((node) => { node.open = true; });
    await page.locator("#exportWord").click();
    await page.locator("#outputGate").waitFor({ state: "visible" });
    await page.locator("#startRegistration:not([disabled])").waitFor();
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise((resolveServer) => server.close(resolveServer)); }
});

test("restored step rail and unavailable draft recovery stay visible without writing an empty draft", { timeout: 45_000 }, async () => {
  const server = serveExtension(); await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = "http://127.0.0.1:" + server.address().port; let context;
  try {
    context = await chromium.launchPersistentContext("", { channel: "chromium", headless: true, locale: "ja-JP", reducedMotion: "reduce" });
    const page = await context.newPage(); const errors = []; page.on("pageerror", error => errors.push(error.message));
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 }); const id = "restored-rail-" + width;
      await seedImageEditorDraft(page, baseUrl, id, 20); await selectStep(page, "step-17");
      await page.locator("#step-step-17 textarea").fill("参照をクリックして詳細を開きます");
      await page.waitForFunction(() => document.querySelector("#saveState")?.textContent === "端末に保存済み");
      await page.reload(); await page.locator("#step-step-17").waitFor();
      if (width === 390) await page.locator("#openNavigation").click();
      assert.ok(await page.locator('#steps [aria-current="step"]').evaluate(node => { const row = node.getBoundingClientRect(), rail = document.querySelector('#steps').getBoundingClientRect(); return row.top >= rail.top && row.bottom <= rail.bottom; }), "復帰した手順17が目次内にも見える");
      await captureEditorEvidence(page, "restored-step-rail-" + width, { selectedStep: "step-17", railVisible: true });
      await page.goto(baseUrl + "/seed.html");
      await page.goto(baseUrl + "/editor/editor.html#missing-quality-draft");
      await page.getByRole("heading", { name: "下書きが見つかりません", exact: true }).waitFor();
      assert.match(await page.locator(".editor-unavailable p:not(.eyebrow)").innerText(), /「この端末の下書き」/);
      assert.equal(await page.locator("#save").count(), 0); assert.equal(await page.getByRole("button", { name: "もう一度読み込む" }).isVisible(), true);
      assert.equal(await page.evaluate(async () => Boolean(await (await import('/storage/draft-store.js')).draftStore.get('missing-quality-draft'))), false);
      await captureEditorEvidence(page, "local-draft-missing-" + width, { emptyDraftWritten: false });
    }
    assert.deepEqual(errors, []);
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});

test("preview keyboard navigation keeps the focused contents entry aligned with the step", { timeout: 25_000 }, async () => {
  await withLocalReader(16, async (page) => {
    await page.locator("#previewManual").click();
    await page.locator("#readerToc button").first().focus();
    for (const [key, step] of [["ArrowRight", 2], ["Enter", 2], ["ArrowDown", 3], ["ArrowUp", 2], ["End", 16], ["ArrowLeft", 15], ["Home", 1]]) {
      await page.keyboard.press(key);
      assert.equal(await page.locator("#readerPosition").textContent(), "手順 " + step + " / 16");
      assert.equal(await page.locator("#readerToc button").nth(step - 1).evaluate((button) => {
        const row = button.getBoundingClientRect();
        const list = button.closest("ol").getBoundingClientRect();
        return document.activeElement === button && button.getAttribute("aria-current") === "step"
          && row.top >= list.top - 1 && row.bottom <= list.bottom + 1;
      }), true, key + " keeps the active entry visible and focused");
    }
    const scroll = page.locator("#readerScroll");
    await scroll.evaluate(node => { node.scrollTop = node.scrollHeight; });
    await page.locator('#readerToc li:last-child [aria-current="step"]:focus').waitFor();
    await page.keyboard.press("Tab");
    assert.equal(await page.locator("#readerScroll:focus").count(), 1);
    await scroll.evaluate(node => { node.scrollTop = 0; });
    await page.locator('#readerToc li:first-child [aria-current="step"]').waitFor();
    assert.equal(await page.locator("#readerScroll:focus").count(), 1, "scrolling while reading never steals focus");
  });
});

test("preview keyboard navigation survives disabled end controls and hidden image actions", { timeout: 25_000 }, async () => {
  await withLocalReader(3, async (page) => {
    await page.locator("#previewManual").click();
    const press = async (key, step) => {
      await page.keyboard.press(key);
      assert.equal(await page.locator("#readerPosition").textContent(), "手順 " + step + " / 3");
      assert.equal(await page.locator("#manualPreview :focus:visible").count(), 1, "focus stays in the preview after " + key);
    };
    await page.locator("#readerNext").focus();
    await press("Enter", 2);
    await press("Enter", 3);
    assert.equal(await page.locator("#readerNext").isDisabled(), true);
    await press("ArrowLeft", 2);
    await page.locator("#readerPrev").focus();
    await press("Enter", 1);
    assert.equal(await page.locator("#readerPrev").isDisabled(), true);
    await press("ArrowRight", 2);
    await page.locator("#readerMode").click();
    await page.locator("#readerSteps section:visible .reader-enlarge:enabled").focus();
    await press("ArrowRight", 3);
    await press("ArrowLeft", 2);
    await page.locator("#editFromPreview").press("Enter");
    await page.locator("#step-step-2 textarea:focus").waitFor();
  });
});

test("closing preview zoom reveals its focus target without moving an already visible action", { timeout: 30_000 }, async () => {
  await withLocalReader(3, async (page) => {
    const action = page.locator("#readerSteps section:first-child .reader-enlarge:enabled");
    const geometry = () => action.evaluate((button) => {
      const scroll = button.closest("#readerScroll");
      const viewport = scroll.getBoundingClientRect();
      const rect = button.getBoundingClientRect();
      return {
        top: scroll.scrollTop, above: rect.top - viewport.top, below: viewport.bottom - rect.bottom,
        hit: button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))
      };
    });
    const closeZoom = async () => {
      await page.locator("#readerZoom[open]").waitFor();
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => document.querySelector("#zoomCanvas").width === 1);
      assert.equal(await action.evaluate((button) => document.activeElement === button), true);
      assert.equal(await page.locator("#readerPosition").textContent(), "手順 1 / 3");
    };
    for (const [width, height] of [[1366, 850], [1024, 768], [320, 490], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.locator("#previewManual").click();
      await action.waitFor();
      const before = await geometry();
      if (width === 1366) assert.ok(before.below < 0, "the first image extends under the fixed footer");
      // Click the visible image itself. A locator click can first scroll its button into view.
      const image = await page.locator("#readerSteps section:first-child .reader-visual").boundingBox();
      await page.mouse.click(image.x + image.width / 2, image.y + 40);
      await closeZoom();
      const after = await geometry();
      assert.ok(after.hit && after.above >= 5 && after.below >= 5, width + "px: the entire focus ring is visible");
      assert.ok(after.top - before.top <= Math.max(0, 7 - before.below), "only scroll enough to reveal focus");
      if (before.below >= 6) assert.equal(after.top, before.top);
      await page.keyboard.press("Enter");
      await closeZoom();
      assert.equal((await geometry()).top, after.top, "keyboard zoom preserves the reading position");
      await page.locator("#backToEdit").click();
      await page.locator("#manualPreview").waitFor({ state: "hidden" });
    }
  });
});
