import { EDITOR_TOOLS_JS } from "../apps/worker/src/editor-tools-assets.ts";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { chromium } from "./support/test-browser.mjs";
import { CLOUD_MANUAL_CSS, CLOUD_MANUAL_JS, renderCloudManualsPage } from "../apps/worker/src/cloud-manual-assets.ts";

test("cloud manual sharing requires confirmation, keeps token in memory, and stops after reload", { timeout: 45_000 }, async () => {
  const workspaceId = "workspace-share";
  const manualId = "manual-share";
  let share = null;
  const savedAt = new Date(Date.now() - 60000).toISOString();
  let createBody = null;
  const createBodies = [];
  let failPostOnce = false;
  let draftWrites = 0;
  let revokeBody = null;
  const actors = [], stops = [];
  let replaceOnStop = false;
  const issueReply = Promise.withResolvers();
  const server = createServer(async (request, response) => {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    if (request.method === "PATCH") draftWrites += 1;
    response.setHeader("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    const json = (status, body) => { response.writeHead(status, { "content-type": "application/json; charset=utf-8" }); response.end(JSON.stringify(body)); };
    if (url.pathname === "/manuals") { response.setHeader("content-type", "text/html; charset=utf-8"); response.end(renderCloudManualsPage({ workspaceId, workspaceName:"研修用の業務部", workspaceSlug:"training-tsm", expectedUserId: "editor-a" })); return; }
    if (url.pathname === "/assets/cloud-manual.css") { response.setHeader("content-type", "text/css; charset=utf-8"); response.end(CLOUD_MANUAL_CSS); return; }
    if (url.pathname === "/assets/editor-tools.js") { response.writeHead(200,{"content-type":"application/javascript"});response.end(EDITOR_TOOLS_JS);return; }
    if (url.pathname === "/assets/cloud-manual.js") { response.setHeader("content-type", "application/javascript; charset=utf-8"); response.end(CLOUD_MANUAL_JS); return; }
    if (url.pathname === `/api/workspaces/${workspaceId}/manuals` && request.method === "GET") { json(200, { manuals: [{ id: manualId, title: "共有テスト" }] }); return; }
    if (url.pathname === `/api/workspaces/${workspaceId}/manuals/${manualId}` && request.method === "GET") { json(200, { manual: { id: manualId, title: "共有テスト" }, draft: { id: "draft-1", contentVersion: "0123456789abcdef0123456789abcdef", title: "共有テスト", description: "説明", updatedAt: savedAt }, steps: [{ id: "step-1", position: 1, title: "手順", instruction: "操作" }], permissions: { canEdit: true } }); return; }
    if (url.pathname === `/api/workspaces/${workspaceId}/manuals/${manualId}/share-links`) {
      actors.push(request.headers["x-expected-user-id"]);
      if (request.method === "GET") { json(200, { share }); return; }
      let body = ""; for await (const chunk of request) body += chunk;
      if (request.method === "POST") { createBody = JSON.parse(body); createBodies.push(createBody); await issueReply.promise; if (failPostOnce) { failPostOnce = false; json(503, { message: "作成結果を確認できません" }); return; } share = { shareLinkId: "share-1", expiresAt: createBody.expiresAt, revokedAt: null, permission: "read_only", viewerPath: "/s/" }; json(200, { ...share, reused: false }); return; }
      if (request.method === "DELETE") {
        revokeBody = JSON.parse(body);
        stops.push(revokeBody);
        share = replaceOnStop
          ? { ...share, revokedAt: null, shareLinkId: "share-2", issuedTitle: "別の配布版", expiresAt: new Date(Date.now() + 3 * 86400000).toISOString() }
          : { ...share, revokedAt: new Date().toISOString() };
        json(200, { revoked: !replaceOnStop, shareLinkId: revokeBody.shareLinkId });
        return;
      }
    }
    response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true, locale: "ja-JP", timezoneId: "Asia/Tokyo" });
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => {
      globalThis.__copies = 0;
      Object.defineProperty(navigator, "clipboard", {
        configurable: true, value: { writeText: async value => {
          globalThis.__copies += 1;
          if (globalThis.__holdCopy) await new Promise(done => { globalThis.__finishCopy = done; });
          if (globalThis.__collectReceipt) globalThis.__testReceipt = value;
          if (globalThis.__denyCopy) throw new DOMException("permission denied", "NotAllowedError");
        } }
      });
    });
    await page.goto(`${baseUrl}/manuals`);
    await page.getByRole("button", { name: "共有テスト" }).click();
    const audience = page.locator("#manual-save-audience");
    for (const [width, height] of [[320, 568], [430, 320], [480, 320], [530, 320], [568, 320], [390, 844]]) {
      await page.setViewportSize({ width, height });
      assert.match(await audience.innerText(), /メンバーも閲覧可.*配布版は変わりません/u);
      assert.equal(await page.locator(".manual-step-paging:visible, .cloud-step-order:visible").count(), 0);
      assert.ok(await page.locator(".cloud-step textarea").evaluate(input => {
        const box = input.getBoundingClientRect();
        const tools = document.querySelector(".manual-mobile-actions").getBoundingClientRect();
        return box.top + 44 <= tools.top && document.documentElement.scrollWidth <= innerWidth;
      }), width + "pxで単一手順の本文にすぐ入力できる");
    }
    await page.setViewportSize({width:320, height:568});
    await page.emulateMedia({reducedMotion:"no-preference"});
    const drawer = page.locator(".manual-share-drawer");
    await drawer.evaluate(panel => {
      panel.addEventListener("animationstart", () => {
        const entrance = panel.getAnimations().find(animation => animation.animationName === "manual-drawer");
        if (!entrance) return;
        const duration = entrance.effect.getTiming().duration;
        const close = panel.querySelector(".share-titlebar button");
        const frames = [0, .25, .5, .75, 1].map(fraction => {
          entrance.currentTime = duration * fraction;
          return {
            opacity: Number(getComputedStyle(panel).opacity),
            edge: innerWidth - close.getBoundingClientRect().right
          };
        });
        globalThis.__shareMotion = { duration, frames };
      }, { once:true });
    });
    await page.getByRole("button", { name: "共有", exact: true }).click();
    const notice = drawer.locator("#share-permissions");
    const confirm = drawer.getByRole("checkbox", { name: "共有する内容と有効期限を確認しました" });
    await confirm.waitFor();
    await page.waitForFunction(() => globalThis.__shareMotion);
    const motion = await page.evaluate(() => globalThis.__shareMotion);
    assert.ok(motion.duration > 0 && motion.duration <= 250);
    assert.ok(motion.frames.every(frame => frame.opacity === 1 && frame.edge >= 5),
      "狭い画面で動き始めても本文の濃さを保ち、閉じるボタンとフォーカス枠が収まる");
    await page.emulateMedia({reducedMotion:"reduce"});
    assert.equal(await drawer.evaluate(panel => getComputedStyle(panel).animationName), "none");
    assert.equal(await notice.count(), 1, "発行前に相手の操作と共有停止の限界を案内する");
    assert.equal(await confirm.getAttribute("aria-describedby"), "share-permissions");
    assert.match(await notice.innerText(), /編集不可。PDF保存・印刷は可能です。/u);
    assert.match(await notice.innerText(), /共有を停止しても、保存済みのPDFや印刷物は回収できません。/u);
    assert.match(await drawer.innerText(), /メンバーも原稿を閲覧可\s*リンク作成後の変更は反映されません/u);
    assert.deepEqual(await drawer.locator(".draft-location bdi").allTextContents(), ["研修用の業務部", "training-tsm"]);
    assert.match(await drawer.innerText(), /リンクとパスコードで誰でも読めます。\s*この2つは別々に伝えてください/u);
    assert.doesNotMatch(await drawer.innerText(), /閲覧専用/u);
    for (const [width, height, roomy] of [[1366, 768], [390, 844], [320, 568], [320, 568, true]]) {
      await page.setViewportSize({ width, height });
      const layout = await drawer.evaluate((panel, extra) => {
        // Leave space for a classic scrollbar and less condensed glyphs.
        const sheet = document.styleSheets[0];
        const rule = extra && sheet.insertRule(".manual-share-drawer {border-right:14px solid transparent;letter-spacing:0.3px}");
        try {
          const notice = panel.querySelector("#share-permissions").getBoundingClientRect();
          const check = panel.querySelector("[data-share-confirm]").getBoundingClientRect();
          const issue = panel.querySelector("button[type=submit]").getBoundingClientRect();
          return {
            overflow:panel.scrollWidth - panel.clientWidth, top:notice.top,
            noticeGap:check.top - notice.bottom, issueGap:issue.top - check.bottom,
            remaining:innerHeight - issue.bottom, height:issue.height
          };
        } finally { if (extra) sheet.deleteRule(rule); }
      }, roomy);
      assert.ok(layout.overflow <= 1 && layout.top >= 0 && layout.noticeGap >= 0 && layout.issueGap >= 0 &&
        layout.remaining >= -1 && layout.height >= 44, width + "pxでも注意書き、確認欄、作成ボタンが順に収まる " + JSON.stringify(layout));
    }
    await page.getByLabel("パスコード（必須・12〜128文字）", { exact: true }).fill("十分に長い共有用コードです");
    await page.getByRole("button", { name: "共有リンクを作成" }).click();
    await page.locator("#cloud-message").filter({hasText:"共有内容と期限を確認してから作成してください。"}).waitFor();
    assert.equal(createBodies.length, 0);
    assert.equal(createBodies.length, 0);
    const feedback = drawer.locator(".share-feedback").filter({hasText:"共有内容と期限を確認してから作成してください。"});
    assert.ok(await feedback.evaluate(el => {
      const box = el.getBoundingClientRect();
      return box.height > 0 && box.top >= 0 && box.bottom <= innerHeight + 1;
    }), "未確認で作成した場合の案内が画面の下に隠れない");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByLabel("共有する内容と有効期限を確認しました").check();
    const expires = page.locator("[data-share-expires]");
    const nextDay = await expires.evaluate(field => {
      const stamp = Date.parse(field.value) + 86400000;
      const date = new Date(stamp);
      return { input: new Date(stamp - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16), iso: date.toISOString() };
    });
    await expires.fill(nextDay.input);
    assert.equal(await confirm.isChecked(), false, "期限を変えたら変更前の確認を引き継がない");
    assert.match(await drawer.locator(".expiry-recheck").innerText(), /もう一度確認/);
    await page.getByRole("button", { name: "共有リンクを作成" }).click();
    assert.equal(createBodies.length, 0);
    await confirm.check();
    await Promise.all([
      page.waitForRequest(request => request.method() === "POST" &&
        request.url() === `${baseUrl}/api/workspaces/${workspaceId}/manuals/${manualId}/share-links`, { timeout: 8_000 }),
      page.getByRole("button", { name: "共有リンクを作成" }).click()
    ]);
    const issueForm = drawer.locator(".share-form");
    assert.equal(await issueForm.locator("input:disabled").count(), 3, "発行中の期限・パスコード・確認を固定する");
    assert.equal(await issueForm.locator('button[type="submit"]:disabled').count(), 1);
    assert.equal(await issueForm.getAttribute("aria-busy"), "true");
    assert.match(await issueForm.innerText(), /作成中/);
    assert.equal(await expires.inputValue(), nextDay.input);
    assert.match(await drawer.locator(".share-feedback:focus").innerText(), /共有リンクを作成しています/);
    await page.keyboard.press("Tab");
    assert.equal(await drawer.getByRole("button", { name: "閉じる", exact: true }).evaluate(el => el === document.activeElement), true);
    await page.keyboard.press("Escape");
    assert.equal(await drawer.isVisible(), false, "応答待ちでも元の画面に戻れる");
    const pendingWarning = page.locator("#cloud-message.warning");
    assert.equal(await pendingWarning.isVisible(), true);
    assert.match(await pendingWarning.innerText(), /作成中.*完了してから編集.*未保存の変更は失われます/u);
    const title = page.getByLabel("タイトル", { exact:true });
    await title.fill("未保存の次の版");
    await page.getByRole("button", { name: "共有", exact: true }).click();
    assert.equal(await issueForm.locator("input:disabled").count(), 3);
    assert.equal(await expires.inputValue(), nextDay.input);
    assert.equal(createBodies.length, 1);
    assert.match(await drawer.locator(".share-feedback").innerText(), /共有リンクを作成しています/);
    const summary = drawer.locator(".share-summary");
    assert.equal(await summary.locator("strong").innerText(), "共有テスト");
    assert.match(await summary.innerText(), /未保存の変更は配布版に含まれません/);
    issueReply.resolve();
    const shareLink = page.locator("input.share-link-value");
    await shareLink.waitFor();
    assert.equal(await notice.count(), 0, "発行後の画面に確認欄を残さない");
    assert.equal(createBody.confirmed, true);
    assert.equal(createBody.expiresAt, nextDay.iso);
    assert.equal(createBody.token.length, 43);
    assert.equal(createBody.expectedDraftRevisionId, "draft-1");
    assert.match(await shareLink.inputValue(), /\/s\/#token=[A-Za-z0-9_-]{43}/);
    assert.match(await drawer.locator(".edition-note").innerText(), /リンク作成時点の内容.*共有を停止してリンクを作り直して/u);
    await page.keyboard.press("Escape");
    assert.equal(await title.inputValue(), "未保存の次の版");
    const showSharing = () => page.getByRole("button", { name: "共有", exact: true }).click();
    const assertExpired = async () => {
      assert.match(await summary.innerText(), /期限が切れて/);
      assert.equal(await drawer.locator(".share-link-value").count(), 0);
      assert.doesNotMatch(await drawer.innerText(), /リンクをコピー|別々に伝え/);
      assert.doesNotMatch(await page.locator("#cloud-message").innerText(), /コピー|別々に伝え/);
      assert.ok(await drawer.getByRole("button", { name: "共有を停止" }).isEnabled());
    };
    await page.clock.setFixedTime(new Date(nextDay.iso));
    await showSharing();
    await assertExpired();
    await page.clock.setFixedTime(new Date());
    share.issuedTitle = "共有テスト";
    share.createdAt = new Date(Date.parse(savedAt) - 120000).toISOString();
    await page.reload();
    await page.getByRole("button", { name: "共有テスト" }).click();
    await page.getByRole("button", { name: "共有", exact: true }).click();
    await page.getByText("共有リンクを再表示できません。", {exact:true}).waitFor();
    assert.match(await drawer.innerText(), /作成済みの共有リンク/u);
    assert.doesNotMatch(await drawer.innerText(), /共有中です/u);
    assert.match(await drawer.locator(".edition-note").innerText(), /リンク作成時点の内容.*反映されません/u);
    assert.equal(await summary.locator(".issued-title bdi").textContent(), "共有テスト");
    assert.equal(await summary.locator(".issued-title + .saved-source bdi").textContent(), "共有テスト");
    assert.equal(await summary.locator(".saved-source b").textContent(), "保存済みの原稿");
    assert.equal(await summary.locator("time").count(), 2);
    assert.notEqual(await summary.locator(".issued-title time").innerText(), await summary.locator(".saved-source time").innerText());
    assert.match(await summary.locator(".later-save").innerText(), /同じ題名.*発行後に保存/u);
    assert.match(await summary.locator(".edition-note").innerText(), /共有を停止してリンクを作り直して/u);
    assert.equal(await drawer.locator(".share-reference b").innerText(), "管理者へ渡す控え番号");
    const referenceCopy = drawer.getByRole("button", { name: "控え番号をコピー", exact: true });
    await page.setViewportSize({width:320,height:568});
    const stopShare = drawer.getByRole("button", { name:"共有を停止", exact:true });
    assert.ok(await stopShare.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight &&
      el.getBoundingClientRect().bottom <= document.querySelector(".share-reference").getBoundingClientRect().top),
      "再発行前の停止操作を、管理者への引き継ぎより先に示す");
    assert.ok(await referenceCopy.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight),
      "短い画面でも停止操作に続けて控え番号をコピーできる");
    await page.evaluate(() => { globalThis.__collectReceipt = true; });
    await referenceCopy.click();
    assert.equal(await page.evaluate(() => globalThis.__testReceipt === "share-1"), true, "入力欄やURLを含めず番号だけを渡す");
    await drawer.getByText(/配布リンクを確認・停止.*検索/).waitFor();
    assert.ok(await drawer.locator(".receipt-status").evaluate(el => {
      const bounds = el.getBoundingClientRect();
      return bounds.bottom <= innerHeight && bounds.top > 0 && el.closest(".share-reference")?.contains(el.previousElementSibling);
    }), "管理者の検索方法がコピー操作の近くに収まる");
    await page.evaluate(() => { globalThis.__denyCopy = true; });
    await referenceCopy.click();
    await drawer.getByText(/控え番号を選択しました/).waitFor();
    assert.equal(await page.evaluate(() => String(window.getSelection())), "share-1");
    await page.evaluate(() => { globalThis.__collectReceipt = false; globalThis.__denyCopy = false; globalThis.__copies = 0; });
    await page.setViewportSize({width:390,height:844});
    const deadline = await drawer.locator(".share-deadline").innerText();
    assert.match(deadline, /\d{1,2}:\d{2}.*まで/u);
    let confirmation;
    page.once("dialog", async dialog => { confirmation = dialog.message(); await dialog.dismiss(); });
    await page.getByRole("button", { name: "共有を停止" }).click();
    assert.equal(revokeBody, null);
    assert.match(confirmation, /保存済みの原稿.*共有テスト/u);
    assert.ok(confirmation.includes(deadline));
    assert.match(confirmation, /発行日時.*\d{1,2}:\d{2}:\d{2}/u);
    assert.ok(!confirmation.includes(createBody.token));
    assert.ok(!confirmation.includes(createBody.passcode));
    page.once("dialog", dialog => dialog.accept());
    const revokeResponse = page.waitForResponse((response) => response.url() === `${baseUrl}/api/workspaces/${workspaceId}/manuals/${manualId}/share-links` && response.request().method() === "DELETE" && response.status() === 200);
    await page.getByRole("button", { name: "共有を停止" }).click();
    await page.getByRole("button", { name: "共有リンクを作成" }).waitFor();
    assert.equal(await drawer.locator(".edition-note").count(), 0);
    assert.equal(await notice.isVisible(), true, "停止後に再発行する際も案内を表示する");
    assert.equal((await revokeResponse).status(), 200);
    assert.deepEqual(revokeBody, { shareLinkId: "share-1" });
    failPostOnce = true;
    await page.getByLabel("パスコード（必須・12〜128文字）", { exact: true }).fill("十分に長い共有用コードです");
    await page.getByLabel("共有する内容と有効期限を確認しました").check();
    await page.getByRole("button", { name: "共有リンクを作成" }).click();
    await page.locator("#cloud-message").filter({hasText:"共有リンクの作成結果を確認できません"}).waitFor();
    assert.equal(await issueForm.getAttribute("aria-busy"), null, "応答待ちは終わり、同じ条件のまま再試行できる");
    assert.equal(await issueForm.locator('button[type="submit"]:enabled').count(), 1);
    const retry = drawer.getByRole("button", { name: "同じ条件で再試行", exact:true });
    assert.ok(await retry.isEnabled());
    assert.equal(await issueForm.locator("input:disabled").count(), 3);
    await drawer.getByRole("button", {name:"閉じる", exact:true}).click();
    await showSharing();
    assert.match(await drawer.locator(".share-feedback").innerText(), /作成結果を確認できません/);
    assert.equal(await issueForm.locator("input:disabled").count(), 3);
    assert.equal(createBodies.length, 2, "再表示だけでは再送しない");
    failPostOnce = true;
    await Promise.all([
      page.waitForResponse(response => response.request().method() === "POST" && response.status() === 503),
      retry.click()
    ]);
    await retry.waitFor();
    assert.equal(createBodies.length, 3);
    await drawer.getByRole("button", {name:"閉じる", exact:true}).click();
    await title.fill("保存したくない変更");
    await showSharing();
    const retrySaved = drawer.getByRole("button", { name:"保存済みの原稿で再試行", exact:true });
    assert.equal(await summary.locator("strong").innerText(), "共有テスト");
    let requestPrompt;
    page.once("dialog", async dialog => { requestPrompt = dialog.message(); await dialog.dismiss(); });
    await retrySaved.click();
    assert.equal(createBodies.length, 3, "再試行の取消では送信しない");
    assert.match(requestPrompt, /保存済みの原稿[\s\S]*共有テスト[\s\S]*有効期限[\s\S]*保存も送信もしません/);
    assert.match(requestPrompt, /ログインが切れている場合、未保存の変更は失われます/);
    assert.ok(!requestPrompt.includes("保存したくない変更") &&
      !requestPrompt.includes(createBody.passcode) && !requestPrompt.includes(createBody.token));
    page.once("dialog", dialog => dialog.accept());
    await retrySaved.click();
    await page.locator("input.share-link-value").waitFor();
    assert.equal(await title.inputValue(), "保存したくない変更");
    assert.equal(createBodies.length, 4);
    assert.equal(draftWrites, 0, "再試行は編集中の変更を保存しない");
    for (const resend of createBodies.slice(2)) {
      assert.ok(JSON.stringify(createBodies[1]) === JSON.stringify(resend),
        "同じ操作、トークン、期限、版、パスコードで再送し、未保存の原稿を含めない");
    }
    const copy = drawer.getByRole("button", { name:"リンクをコピー", exact:true });
    await copy.click();
    assert.equal(await page.evaluate(() => globalThis.__copies), 1);
    await page.locator("#cloud-message").filter({hasText:"共有リンクをコピーしました"}).waitFor();
    await page.evaluate(() => { globalThis.__holdCopy = true; });
    await referenceCopy.click();
    await page.waitForFunction(() => !!globalThis.__finishCopy);
    assert.equal(await copy.getAttribute("aria-disabled"), "true");
    assert.doesNotMatch(await page.locator("#cloud-message").textContent(), /共有リンクをコピー/);
    await copy.evaluate(el => el.click());
    assert.equal(await page.evaluate(() => globalThis.__copies), 2, "控え番号の書き込み中は二重実行しない");
    await page.evaluate(() => { globalThis.__holdCopy = false; globalThis.__finishCopy(); });
    await drawer.locator(".receipt-status").filter({hasText:"控え番号だけをコピーしました"}).waitFor();
    assert.doesNotMatch(await drawer.innerText(), /共有リンクをコピーしました/);
    await drawer.locator(".share-link-value").dispatchEvent("copy", { bubbles:true, cancelable:true });
    assert.equal(await drawer.locator(".receipt-status").textContent(), "", "手動でコピーしたら前の番号の成功表示を消す");
    await copy.click();
    await drawer.locator(".share-feedback").filter({hasText:"共有リンクをコピーしました"}).waitFor();
    assert.equal(await drawer.locator(".receipt-status").innerText(), "");
    await drawer.locator(".share-reference span").dispatchEvent("copy", { bubbles:true });
    assert.doesNotMatch(await drawer.innerText(), /共有リンクをコピーしました/);
    await page.evaluate(() => { globalThis.__denyCopy = true; });
    await copy.click();
    await drawer.locator(".share-feedback").filter({hasText:"コピーしてください"}).waitFor();
    assert.equal(await page.evaluate(() => globalThis.__copies), 4);
    await page.clock.setFixedTime(new Date(createBody.expiresAt));
    await copy.click();
    await assertExpired();
    assert.equal(await page.evaluate(() => globalThis.__copies), 4, "開いたままでも期限後はコピーしない");
    await page.clock.setFixedTime(new Date());
    replaceOnStop = true;
    page.once("dialog", dialog => dialog.accept());
    await drawer.getByRole("button", { name: "共有を停止", exact: true }).click();
    await page.locator("#cloud-message.warning").filter({ hasText: "新しいリンクは停止していません" }).waitFor();
    assert.deepEqual(stops, [{ shareLinkId: "share-1" }, { shareLinkId: "share-1" }]);
    assert.equal(await drawer.locator(".share-reference span").innerText(), "share-2");
    assert.equal(await drawer.locator(".share-link-value").count(), 0);
    assert.match(await drawer.innerText(), /別の配布版/);
    assert.equal(await title.inputValue(), "保存したくない変更");
    assert.ok(actors.length && actors.every(value => value === "editor-a"));
    assert.equal(draftWrites, 0);
  } finally {
    issueReply.resolve();
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});
