import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import test from "node:test";
import worker from "../apps/worker/src/index.ts";
import { chromium } from "./support/test-browser.mjs";
import { CLOUD_MANUAL_CSS, CLOUD_MANUAL_JS, renderCloudManualsPage } from "../apps/worker/src/cloud-manual-assets.ts";
import { MANUAL_SAMPLE_DETAIL, MANUAL_SAMPLE_IMAGE_PATHS } from "../apps/worker/src/manual-sample-assets.ts";

const origin = "https://meccha-manual-staging.meccha-iiyatsu.com";

test("unauthenticated sample edits only in memory, resets fixture and sends zero API requests at three widths", { timeout: 120_000 }, async () => {
  const browser = await chromium.launch({ channel: "chromium", headless: true });
  const storageCalls = [];
  const deny = () => { storageCalls.push("business storage"); throw new Error("unexpected business storage access"); };
  const env = {
    APP_ENV: "staging", APP_BASE_URL: origin,
    GOOGLE_OIDC_CLIENT_ID: "sample-browser-test", GOOGLE_OIDC_CLIENT_SECRET: "synthetic-secret",
    DB: { prepare: deny, batch: deny }, MANUAL_ASSETS: { get: deny, put: deny },
    ONBOARDING_RATE_LIMITER: { limit: deny },
    ASSETS: { async fetch(request) {
      const path = new URL(request.url).pathname;
      if (!Object.values(MANUAL_SAMPLE_IMAGE_PATHS).includes(path)) return new Response(null, { status: 404 });
      return new Response(await readFile(new URL(`../apps/worker/brand-assets${path}`, import.meta.url)), { headers: { "content-type": "image/png" } });
    } }
  };
  try {
    for (const [width, height] of [[1366, 900], [1024, 768], [390, 844]]) {
      const page = await browser.newPage({ viewport: { width, height }, locale: "ja-JP" });
      page.setDefaultTimeout(7000);
      const writes = [], apiReads = [], errors = [], violations = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("request", (request) => {
        if (!new URL(request.url()).pathname.startsWith("/api/")) return;
        (request.method() === "GET" || request.method() === "HEAD" ? apiReads : writes).push(request.method() + " " + new URL(request.url()).pathname);
      });
      await page.exposeFunction("recordCspViolation", (directive) => violations.push(directive));
      await page.addInitScript(() => addEventListener("securitypolicyviolation", (event) => window.recordCspViolation(event.violatedDirective)));
      await page.route(origin + "/**", async (route) => {
        const request = route.request();
        const result = await worker.fetch(new Request(request.url(), { method: request.method(), headers: request.headers(), ...(request.postDataBuffer() ? { body: request.postDataBuffer() } : {}) }), env, {});
        await route.fulfill({ status: result.status, headers: Object.fromEntries(result.headers), body: new URL(request.url()).pathname === "/assets/manual-sample.js"
          ? (await result.text()).replace('  const librarySettings=', '  globalThis.sampleSnapshot = () => JSON.parse(JSON.stringify({ editorState, dirty, undo: undoStack.length, redo: redoStack.length }));\n  const librarySettings=')
          : Buffer.from(await result.arrayBuffer()) });
      });
      const response = await page.goto(origin + "/manuals/sample?shareManualId=ignored");
      assert.equal(response.status(), 200);
      const badge = page.locator(".cloud-save-state");
      await badge.filter({ hasText: "サンプル・保存されません" }).waitFor();
      assert.equal(await page.locator("#cloud-manuals").getAttribute("data-workspace-id"), "");
      assert.equal(await page.getByLabel("タイトル", { exact: true }).inputValue(), MANUAL_SAMPLE_DETAIL.draft.title);
      const openSteps = async () => { if (width <= 760) await page.locator(".manual-mobile-actions").getByRole("button", { name: "手順", exact: true }).click(); };
      const openTools = async () => { if (width <= 1100 && !await page.locator(".manual-context-tools[data-panel-open=true]").count()) await page.getByRole("button", { name: "操作案内", exact: true }).filter({ visible: true }).click(); };
      const limits = page.locator(".sample-limits");
      const summary = limits.locator("summary");
      const openLimits = async () => {
        await openTools();
        if (!await limits.evaluate(el => el.open)) await summary.click();
      };
      const edit = page.getByRole("button", { name: "説明を編集", exact: true });
      const editHere = async number => {
        assert.equal(await edit.count(), 1);
        await edit.click();
        assert.ok(await page.getByLabel("手順 " + number + "の説明", { exact: true }).evaluate(el => {
          const r = el.getBoundingClientRect();
          return el === document.activeElement && document.elementFromPoint(r.left + 10, r.top + 10) === el;
        }), "edit the selected instruction in view");
      };
      assert.match(await page.locator("#cloud-message").textContent(), /画像を押すと拡大.*次の手順.*変更は消えます/);
      const reorder = page.getByRole("group", { name: "手順の並べ替え" });
      assert.deepEqual(await reorder.getByRole("button").allTextContents(), ["上へ", "下へ"]);
      assert.equal(await limits.evaluate(el => el.open), false);
      assert.equal(await page.locator(".manual-mobile-actions").getByRole("button", { name: "共有", includeHidden: true }).count(), 0);
      if (width === 390) {
        await page.waitForFunction(() => document.querySelector(".cloud-step-image")?.naturalWidth === 800);
        const scrollPosition = () => page.locator(".manual-step-center").evaluate(el => el.scrollTop);
        const before = await scrollPosition();
        await editHere(1);
        assert.equal(await scrollPosition(), before, "stay in place for a fully visible field");
        assert.ok(await page.locator(".cloud-step-actions button").evaluateAll(buttons => {
          const view = buttons[0].closest(".manual-step-center").getBoundingClientRect();
          return buttons.length === 3 && buttons.every(button => {
            const box = button.getBoundingClientRect();
            return box.width >= 44 && box.height >= 44 && box.top >= view.top && box.bottom + 5 <= view.bottom;
          });
        }), "the first instruction and all three step actions fit above the mobile bar");
        assert.ok(await page.locator(".manual-step-paging button").last().evaluate(button =>
          button.getBoundingClientRect().top >= button.closest(".manual-step-center").getBoundingClientRect().top
        ), "the next button stays fully visible");
        await edit.focus();
        for (const viewport of [{width:1024,height:768},{width:390,height:844}]) {
          await page.setViewportSize(viewport);
          await page.locator(".sample-edit:visible:focus").waitFor();
        }
        await page.setViewportSize({ width: 320, height: 320 });
        await editHere(1);
        assert.ok(await page.locator(".manual-instruction textarea").evaluate(field => {
          const box = field.getBoundingClientRect();
          const view = field.closest(".manual-step-center").getBoundingClientRect();
          return box.top - 5 >= view.top && box.bottom + 5 <= view.bottom;
        }), "the fixed bars leave room for the entire focused field");
        await page.keyboard.press("Tab");
        assert.ok(await reorder.getByRole("button", { name: "下へ" }).evaluate(button => {
          const box = button.getBoundingClientRect();
          return button === document.activeElement && button.contains(document.elementFromPoint(box.left + 10, box.bottom - 5));
        }));
        await page.keyboard.press("Shift+Tab");
        assert.ok(await page.locator(".manual-instruction textarea").evaluate(field => {
          const box = field.getBoundingClientRect(), view = field.closest(".manual-step-center").getBoundingClientRect();
          return field === document.activeElement && box.top - 5 >= view.top && box.bottom + 5 <= view.bottom;
        }), "returning to a partially visible field reveals the entire focus ring");
        await page.getByRole("button", { name: "操作案内", exact: true }).click();
        await summary.click();
        await page.waitForFunction(() => {
          const limits = document.querySelector(".sample-limits .cloud-note");
          const panel = limits.closest(".manual-context-tools");
          return limits.getBoundingClientRect().bottom <= panel.getBoundingClientRect().bottom + 1;
        });
        await page.keyboard.press("Escape");
        await page.setViewportSize({ width, height });
      }
      for (const [index, step] of MANUAL_SAMPLE_DETAIL.steps.entries()) {
        await openSteps();
        // Navigation is the ordinary editor navigation, fed by the sample fixture.
        await page.locator(`.manual-step-nav button[data-step-key="${step.clientKey}"]`).click();
        assert.equal(await page.getByLabel(`手順 ${index + 1}のタイトル`, { exact: true }).inputValue(), step.title);
        assert.equal(await page.getByLabel(`手順 ${index + 1}の説明`, { exact: true }).inputValue(), step.instruction);
        assert.equal(await page.getByLabel(`手順 ${index + 1}の説明`, { exact: true }).isDisabled(), false);
        await page.waitForFunction(() => { const image = document.querySelector(".cloud-step-image"); return image?.complete && image.naturalWidth === 800 && !image.hidden; });
        assert.equal(new URL(await page.locator(".cloud-step-image").getAttribute("src"), origin).pathname, step.assetUrl);
        assert.equal(await badge.isVisible(), true);
        await editHere(index + 1);
        await page.getByRole("button", { name: "画像を拡大して確認", exact: true }).click();
        const dialog = page.getByRole("dialog", { name: "手順画像を拡大して確認" });
        await dialog.waitFor();
        assert.match(await dialog.getByRole("heading").textContent(), /サンプル/);
        await dialog.getByRole("button", { name: "原寸表示", exact: true }).click();
        await dialog.getByRole("button", { name: "全体表示", exact: true }).click();
        await page.keyboard.press("Escape");
        assert.equal(await page.getByRole("button", { name: "画像を拡大して確認", exact: true }).evaluate((button) => document.activeElement === button), true);
      }
      await page.getByText("手順書の説明", { exact: true }).click();
      assert.equal(await page.getByLabel("手順書全体の説明", { exact: true }).inputValue(), MANUAL_SAMPLE_DETAIL.draft.description);
      assert.equal(await page.getByLabel("手順書全体の説明", { exact: true }).isDisabled(), false);
      const state = () => page.evaluate(() => globalThis.sampleSnapshot());
      assert.equal((await state()).dirty, false, "focusing an instruction does not edit it");
      const keys = () => page.locator(".manual-step-nav ol button").evaluateAll(buttons => buttons.map(button => button.dataset.stepKey));
      const closePanels = async () => { if (await page.locator(".manual-panel-backdrop:visible").count()) await page.keyboard.press("Escape"); };
      const history = async (name) => { await openTools(); await page.getByRole("button", { name, exact: true }).click(); };
      await page.getByLabel("タイトル", { exact: true }).fill("編集したサンプル");
      const description = page.getByLabel("手順書全体の説明", { exact: true });
      assert.equal(await description.isVisible(), false, "moving to the title dismisses the description");
      await page.locator(".manual-description summary").click();
      assert.equal(await description.isVisible(), true);
      await description.fill("説明を編集しました");
      assert.equal((await state()).editorState.title, "編集したサンプル");
      assert.equal((await state()).editorState.description, "説明を編集しました");
      await history("取り消す");
      assert.equal((await state()).editorState.description, MANUAL_SAMPLE_DETAIL.draft.description);
      await history("やり直す");
      await closePanels();
      await page.getByText("手順書の説明", { exact: true }).click();
      assert.equal(await page.getByLabel("手順書全体の説明", { exact: true }).inputValue(), "説明を編集しました");
      await page.getByText("手順書の説明", { exact: true }).click();

      await openSteps();
      await page.locator('.manual-step-nav button[data-step-key="sample-step-1"]').click();
      await openSteps();
      await page.locator('.manual-step-nav button[data-step-key="sample-step-1"]').focus();
      await page.keyboard.press("ArrowDown");
      assert.equal(await page.locator('.manual-step-nav [aria-current="step"]').getAttribute("data-step-key"), "sample-step-2");
      await page.keyboard.press("ArrowUp");
      assert.equal(await page.locator('.manual-step-nav [aria-current="step"]').getAttribute("data-step-key"), "sample-step-1");
      await closePanels();
      await page.getByLabel("手順 1のタイトル", { exact: true }).fill("編集した手順");
      await page.getByLabel("手順 1の説明", { exact: true }).fill("操作を編集しました");
      assert.equal((await state()).editorState.steps[0].title, "編集した手順");
      assert.equal((await state()).editorState.steps[0].instruction, "操作を編集しました");
      await page.getByRole("button", { name: "下へ", exact: true }).click();
      await editHere(2);
      assert.equal((await keys())[1], "sample-step-1");
      assert.equal(await page.getByLabel("手順 2の説明", { exact: true }).inputValue(), "操作を編集しました");
      await page.getByRole("button", { name: "上へ", exact: true }).click();
      await openSteps();
      const first = page.locator('.manual-step-nav button[data-step-key="sample-step-1"]');
      await first.focus();
      await page.keyboard.press("Alt+ArrowDown");
      assert.equal((await state()).editorState.steps[1].clientKey, "sample-step-1");
      await page.keyboard.press("Alt+ArrowUp");
      assert.deepEqual(await keys(), MANUAL_SAMPLE_DETAIL.steps.map(step => step.clientKey));
      await closePanels();
      // Undo/redo shortcuts outside inputs use the shared memory history.
      await page.locator("[data-manual-save]").focus();
      await page.keyboard.press("Control+z");
      assert.equal((await state()).editorState.steps[1].clientKey, "sample-step-1");
      await page.locator("[data-manual-save]").focus();
      await page.keyboard.press("Control+Shift+z");
      assert.equal((await state()).editorState.steps[0].clientKey, "sample-step-1");

      await openSteps();
      await page.locator("[data-step-add]").focus();
      await page.keyboard.press("Enter");
      assert.equal(await page.locator(".cloud-image-empty").textContent(), "説明のみの手順");
      assert.equal(await page.getByLabel("手順 2の説明", { exact: true }).evaluate(input => input === document.activeElement), true);
      await page.keyboard.type("Keyboard instruction");
      const added = (await state()).editorState.steps[1];
      assert.equal(added.instruction, "Keyboard instruction");
      assert.equal(added.assetId, undefined);
      assert.equal(added.assetUrl, undefined);
      assert.equal((await state()).editorState.steps.length, 7);
      await editHere(2);
      await openLimits();
      assert.equal(await summary.textContent(), "このサンプルで使えない機能");
      if (width <= 1100) {
        await summary.focus();
        await page.keyboard.press("Tab");
        assert.equal(await page.locator(".manual-context-tools .manual-panel-close:focus").count(), 1);
        await page.keyboard.press("Shift+Tab");
        assert.ok(await summary.evaluate(el => el === document.activeElement));
      }
      const addImage = page.getByRole("button", { name: "画像を追加する", exact: true });
      assert.equal(await addImage.isDisabled(), true);
      await addImage.dispatchEvent("click");
      await closePanels();
      await page.getByRole("button", { name: "この手順を削除", exact: true }).click();
      assert.equal((await state()).editorState.steps.length, 6);
      await history("取り消す");
      assert.equal((await state()).editorState.steps[1].instruction, "Keyboard instruction");
      await history("やり直す");
      assert.equal((await state()).editorState.steps.length, 6);
      await closePanels();
      assert.equal(await badge.textContent(), "サンプル・保存されません");
      assert.equal(await page.locator(".manual-toolbar").getByText(/クラウドに未保存/).count(), 0);
      await page.locator("[data-manual-save]").click();
      assert.match(await page.locator("#cloud-message").textContent(), /保存するにはアカウント登録／ログインが必要/);
      await page.locator(".manual-editor").dispatchEvent("submit");
      assert.match(await page.locator("#cloud-message").textContent(), /アカウント登録／ログイン/);
      await openLimits();
      const share = limits.locator(".manual-share");
      assert.equal(await share.isVisible(), true);
      assert.equal(await share.isDisabled(), true);
      assert.match(await share.getAttribute("title"), /登録／ログイン/);
      await share.dispatchEvent("click");
      await page.locator(".share-form").dispatchEvent("submit");
      assert.equal(await page.locator(".share-form button[type=submit]").isDisabled(), true);
      assert.equal(await page.locator(".manual-share-drawer").isVisible(), false);
      assert.equal(await page.locator("[data-save-for-print]").count(), 0, "unregistered samples have no cloud save shortcut");
      for (const name of ["PDF・印刷プレビュー", "Wordで書き出す", "PowerPointで書き出す", "チームの見た目", "矢印・文字を追加", "切り抜き", "画像を差し替える"]) {
        await openLimits();
        const button = page.getByRole("button", { name, exact: true });
        assert.equal(await button.isDisabled(), true);
        await button.dispatchEvent("click"); // Exercise handler gates even on disabled DOM.
      }
      await page.locator('.cloud-image-tools input[type=file]').setInputFiles({ name: "synthetic.png", mimeType: "image/png", buffer: await readFile(new URL("../apps/worker/brand-assets/assets/manual-sample/list.png", import.meta.url)) });
      assert.equal(await page.locator(".image-editor-dialog,.branding-dialog,.manual-print-dialog").count(), 0);
      await openTools();
      const note = page.locator(".manual-context-tools > .cloud-note").first();
      assert.match(await note.textContent(), /「説明を編集」.*「取り消す」/);
      assert.match(await note.textContent(), /ページを離れると編集内容は消えます/);
      assert.equal(await note.isVisible(), true);
      await closePanels();

      if (width === 1366) {
        await page.locator("[data-step-add]").evaluate(button => { for (let i = 0; i < 195; i++) button.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
        assert.equal((await state()).editorState.steps.length, 200);
        assert.equal(await page.locator("[data-step-add]").isDisabled(), true);
        await closePanels();
        const search = page.getByRole("searchbox", { name: "手順を探す" });
        const current = page.locator('.manual-step-nav [aria-current="step"]');
        await search.press("Tab");
        assert.ok(await current.evaluate(node => node === document.activeElement));
        await page.keyboard.press("Home");
        assert.equal(await current.getAttribute("data-step-key"), "sample-step-1");
        await page.keyboard.press("End");
        assert.ok(await current.evaluate(node => node === node.closest("ol").lastElementChild.firstElementChild));
        await page.keyboard.press("Home");
        await page.keyboard.press("Tab");
        assert.equal(await page.locator(".manual-step-nav :focus").count(), 0, "skip the remaining 199 entries");
        await page.keyboard.press("Shift+Tab");
        assert.ok(await current.evaluate(node => node === document.activeElement));
      }
      await openTools();
      const beforeReload = await state();
      page.once("dialog", async dialog => { assert.equal(dialog.type(), "confirm"); await dialog.dismiss(); });
      await page.getByRole("button", { name: "サンプルを読み直す", exact: true }).click();
      assert.deepEqual(await state(), beforeReload, "cancel reload keeps edits and history");
      page.once("dialog", async dialog => { assert.match(dialog.message(), /編集中の変更を破棄/); await dialog.accept(); });
      await page.getByRole("button", { name: "サンプルを読み直す", exact: true }).click();
      const reset = await state();
      assert.equal(reset.editorState.title, MANUAL_SAMPLE_DETAIL.draft.title);
      assert.equal(reset.editorState.description, MANUAL_SAMPLE_DETAIL.draft.description);
      assert.deepEqual(reset.editorState.steps, MANUAL_SAMPLE_DETAIL.steps);
      assert.equal(reset.dirty, false);
      assert.equal(reset.undo, 0);
      assert.equal(reset.redo, 0);
      assert.equal(await page.getByLabel("タイトル", { exact: true }).inputValue(), MANUAL_SAMPLE_DETAIL.draft.title);
      assert.equal(await page.locator(".manual-step-nav ol button").count(), 6);
      await openTools();
      assert.equal(await page.getByRole("button", { name: "取り消す", exact: true }).isDisabled(), true);
      assert.equal(await page.getByRole("button", { name: "やり直す", exact: true }).isDisabled(), true);
      // No pending edits: reload does not ask for confirmation.
      const unexpectedDialog = dialog => { errors.push("unexpected clean reload confirmation"); dialog.dismiss(); };
      page.on("dialog", unexpectedDialog);
      await page.getByRole("button", { name: "サンプルを読み直す", exact: true }).click();
      page.off("dialog", unexpectedDialog);
      await page.waitForFunction(() => document.querySelector(".cloud-step-image")?.naturalWidth === 800);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `no horizontal page overflow at ${width}`);
      const sampleReader = page.getByRole("dialog",{name:"原稿の読者表示"});
      await page.locator(".manual-step-center .draft-open").click();
      assert.match(await sampleReader.locator(".draft-reader-status").innerText(), /サンプルの変更は保存されません/);
      for (const [index,step] of MANUAL_SAMPLE_DETAIL.steps.entries()) {
        if (index) await sampleReader.getByRole("button",{name:"次の手順",exact:true}).click();
        await sampleReader.locator(".draft-reader-media>img").waitFor();
        assert.equal(await sampleReader.locator(".draft-reader-media button.cloud-image-retry").count(),0);
        assert.equal(await sampleReader.locator(".draft-reader-copy h2").innerText(),step.title);
      }
      await page.keyboard.press("Escape");
      await sampleReader.waitFor({state:"detached"});
      assert.deepEqual(apiReads, [], "sample requires no API reads");
      assert.deepEqual(writes, [], "sample sends zero API writes");
      if (width === 390) {
        await mkdir(".artifacts/manual-sample", { recursive: true });
        await page.screenshot({ path: ".artifacts/manual-sample/sample-stage-b-390.png" });
      }
      await page.getByRole("button", { name: "ログイン画面へ戻る", exact: true }).click();
      const entry = page.getByRole("link", { name: "サンプルを見る", exact: true });
      await entry.waitFor();
      await entry.focus();
      await page.keyboard.press("Enter");
      await badge.waitFor();
      assert.equal(new URL(page.url()).pathname, "/manuals/sample");
      if (width === 390) {
        const field = page.locator(".manual-instruction textarea");
        await page.setViewportSize({ width: 320, height: 568 });
        await page.evaluate(() => { document.documentElement.style.fontSize = "32px"; });
        await editHere(1);
        assert.ok(await field.evaluate(el => {
          const pane = el.closest(".manual-step-center").getBoundingClientRect();
          const label = el.closest(".manual-instruction").getBoundingClientRect();
          const actions = el.closest(".cloud-step").querySelector(".cloud-step-actions").getBoundingClientRect();
          return getComputedStyle(el).fontSize === "32px" && el.scrollHeight > el.clientHeight &&
            el.selectionStart === el.value.length && el.scrollTop + el.clientHeight >= el.scrollHeight - 1 &&
            label.top >= pane.top + 5 && actions.bottom + 5 <= pane.bottom;
        }), "at twice the text size show the label, insertion point and controls when editing starts");
        await page.evaluate(() => { document.documentElement.style.removeProperty("font-size"); });
        await field.fill(Array.from({length:10}, (_, n) => "照合する項目 " + (n + 1)).join("\n"));
        await field.press("Control+End");
        await page.waitForFunction(() => {
          const el = document.querySelector(".manual-instruction textarea");
          const box = el.getBoundingClientRect(), pane = el.closest(".manual-step-center").getBoundingClientRect();
          return el.scrollHeight <= el.clientHeight + 1 && box.top >= pane.top + 5 && box.bottom <= pane.bottom - 5;
        });
        await page.setViewportSize({ width, height });
        const long = "備品名と返却日を照合します。".repeat(28);
        await field.fill(long);
        await field.press("Control+End");
        await page.waitForFunction(() => {
          const controls = document.querySelector(".cloud-step-actions");
          const pane = controls.closest(".manual-step-center").getBoundingClientRect();
          const label = document.querySelector(".manual-instruction").getBoundingClientRect();
          return controls.getBoundingClientRect().bottom + 5 <= pane.bottom && label.top >= pane.top + 5;
        });
        await page.setViewportSize({ width, height: 440 });
        await page.waitForFunction(() => {
          const target = document.querySelector(".manual-instruction textarea");
          const box = target.getBoundingClientRect();
          const pane = target.closest(".manual-step-center").getBoundingClientRect();
          return box.top - 5 >= pane.top && box.bottom + 5 <= pane.bottom &&
            target.scrollTop > 0 && target.scrollTop + target.clientHeight >= target.scrollHeight - 1;
        });
        assert.deepEqual(await field.evaluate(el => [el === document.activeElement, el.selectionStart, el.selectionEnd]),
          [true, long.length, long.length], "the end of a long instruction stays in view");
        await field.evaluate(el => new Promise(resolve => {
          el.addEventListener("scroll", resolve, { once: true });
          el.scrollTop = 0;
        }));
        await page.setViewportSize({ width, height: 410 });
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.deepEqual(await field.evaluate(el => [el.scrollTop, el.selectionStart, el.selectionEnd]),
          [0, long.length, long.length], "resizing does not interrupt a reader looking back at the first lines");
        await page.setViewportSize({ width:320, height:568 });
        // A resize can be delivered between navigation and its first scroll
        // event. Model that ordering even on browsers with a fast paint.
        await field.evaluate(el => {
          const delayScroll = event => event.stopImmediatePropagation();
          el.addEventListener("scroll", delayScroll, true);
          el.addEventListener("keyup", function shrink(event) {
            if (event.key !== "End") return;
            el.removeEventListener("keyup", shrink);
            el.style.height = "96px";
            window.dispatchEvent(new Event("resize"));
            el.removeEventListener("scroll", delayScroll, true);
          });
        });
        await field.press("Control+Home");
        await field.press("Control+End");
        assert.ok(await field.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop <= 1),
          "the caret follows End even when a resize beats the scroll event");
        await field.evaluate(el => {
          el.style.removeProperty("height");
          return new Promise(resolve => {
            el.addEventListener("scroll", resolve, {once:true});
            el.scrollTop = 0;
          });
        });
        await field.press("Control+Home");
        await field.press("Control+End");
        await page.waitForFunction(() => document.querySelector(".manual-instruction textarea").scrollTop > 0);
        await page.setViewportSize({ width:320, height:312 });
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.ok(await field.evaluate(el => el.scrollTop + el.clientHeight >= el.scrollHeight - 1),
          "resizing follows the caret again after returning to the end with the keyboard");
        await field.evaluate(el => el.setSelectionRange(2, 8, "backward"));
        await page.setViewportSize({ width, height });
        assert.deepEqual(await field.evaluate(el => [el === document.activeElement, el.selectionStart, el.selectionEnd, el.selectionDirection]),
          [true, 2, 8, "backward"]);
        assert.equal(await field.inputValue(), long);
        const remove = page.getByRole("button", { name: "この手順を削除", exact: true });
        for (let i = 0; i < MANUAL_SAMPLE_DETAIL.steps.length; i++) await remove.click();
        assert.equal(await edit.isDisabled(), true);
        assert.equal(await page.locator(".manual-mobile-actions button:first-child:focus").count(), 1);
        assert.equal(await page.locator(".draft-open:enabled").count(),0);
        await page.setViewportSize({width:1366,height:768});
        await page.locator("[data-step-add]:focus").waitFor();
        await page.keyboard.press("Enter");
        assert.equal(await edit.isEnabled(), true);
        await editHere(1);
      }
      assert.deepEqual(writes, []);
      assert.deepEqual(errors, []);
      assert.deepEqual(violations, []);
      await page.close();
    }
    assert.deepEqual(storageCalls, []);
  } finally { await browser.close(); }
});


test("cloud sample entry appears only in the unfiltered zero-manual state", { timeout: 30_000 }, async () => {
  const browser = await chromium.launch({ channel: "chromium", headless: true });
  try {
    for (const state of ["empty", "loaded", "failed"]) {
      const page = await browser.newPage();
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route(origin + "/**", async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path === "/manuals") return route.fulfill({ contentType: "text/html", body: renderCloudManualsPage({ workspaceId: "sample-entry" }) });
        if (path === "/assets/cloud-manual.css") return route.fulfill({ contentType: "text/css", body: CLOUD_MANUAL_CSS });
        if (path === "/assets/cloud-manual.js") return route.fulfill({ contentType: "application/javascript", body: CLOUD_MANUAL_JS });
        if (path === "/api/workspaces/sample-entry/manuals") return route.fulfill({
          status: state === "failed" ? 503 : 200, contentType: "application/json",
          body: JSON.stringify(state === "failed" ? { message: "一時的に読み込めません。" } : { manuals: state === "empty" ? [] : [{ id: "synthetic-manual", title: "既存の手順書" }] })
        });
        return route.fulfill({ status: 404, body: "" });
      });
      await page.goto(origin + "/manuals");
      const entry = page.getByRole("link", { name: "サンプルを見る", exact: true });
      if (state === "empty") {
        await entry.waitFor();
        assert.equal(await entry.getAttribute("href"), "/manuals/sample");
        const sample = page.locator(".cloud-empty-library").getByRole("button", { name: "サンプルを自分のワークスペースに入れる", exact: true });
        const hint = locator => locator.evaluate(node => {
          const text = document.getElementById(node.getAttribute("aria-describedby"));
          return text?.getClientRects().length ? text.innerText : "";
        });
        assert.match(await hint(entry), /保存されません/);
        assert.match(await hint(sample), /保存して編集/);
        assert.equal(await page.getByRole("heading", { name: "備品貸出のサンプル", exact: true }).isVisible(), true);
      } else {
        if (state === "failed") await page.getByRole("button", { name: "もう一度読み込む", exact: true }).waitFor();
        else await page.locator(".cloud-list-button").waitFor();
        assert.equal(await entry.count(), 0);
      }
      if (state !== "failed") {
        await page.getByLabel("手順書を検索").fill("検索0件");
        await page.getByText("一致する手順書がありません。検索する言葉を変えてください。", { exact: true }).waitFor();
        assert.equal(await entry.count(), 0);
      }
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
});
