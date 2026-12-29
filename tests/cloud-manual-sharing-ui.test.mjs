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
      assert.ok(await page.locator(".manual-instruction textarea").evaluate(input => {
        const box = input.getBoundingClientRect();
        const tools = document.querySelector(".manual-mobile-actions").getBoundingClientRect();
        return box.top + 44 <= tools.top && document.documentElement.scrollWidth <= innerWidth;
      }), width + "pxで単一手順の本文にすぐ入力できる");
    }
    const reading = page.locator(".manual-step-center .draft-open");
    await reading.click();
    const preview = page.getByRole("dialog",{name:"原稿の読者表示"});
    await preview.waitFor();
    assert.equal(await preview.locator(".draft-reader-media").count(),0);
    assert.equal(await preview.locator("footer span").textContent(),"1 / 1");
    assert.equal(await preview.locator("footer button:not([hidden]):disabled").count(),2);
    await page.keyboard.press("Escape");
    await preview.waitFor({state:"detached"});
    assert.ok(await reading.evaluate(el=>el===document.activeElement));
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
    const shortcut = drawer.getByRole("button", { name:"控え番号へ", exact:true });
    const closeShare = drawer.getByRole("button", { name:"閉じる", exact:true });
    const receiptVisible = () => page.waitForFunction(() => {
      const panel = document.querySelector(".manual-share-drawer");
      const head = panel.querySelector(".share-titlebar").getBoundingClientRect();
      const ref = panel.querySelector(".share-reference");
      return panel.scrollWidth <= panel.clientWidth + 1 && [ref.querySelector("button"), ref.querySelector("span"), ref.querySelector(".receipt-status")].every(el => {
        const r = el.getBoundingClientRect();
        return r.height && r.top >= head.bottom + 4 && r.bottom <= innerHeight;
      });
    }, null, { timeout:3000 });
    // The number may wrap below a visible button with a wider font. Check
    // the top-of-drawer layout, not the copy result that was just revealed.
    const checkJump = async () => {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const cut = await drawer.evaluate(el => {
        const top = el.scrollTop;
        const limit = el.getBoundingClientRect().bottom - 5;
        return [".share-reference button", ".share-reference span"].some(selector =>
          el.querySelector(selector).getBoundingClientRect().bottom + top > limit);
      });
      assert.equal(await shortcut.isVisible(), cut, "番号と操作が先頭から見える場合にだけ移動を省く");
    };
    await checkJump();
    await page.setViewportSize({width:320,height:900});
    await checkJump();
    assert.equal(await shortcut.isVisible(), false, "番号と操作が両方収まるときは移動不要");
    await summary.evaluate(el => { el.style.letterSpacing = ".12em"; });
    await page.setViewportSize({width:320,height:568});
    await checkJump();
    await summary.evaluate(el => { el.style.removeProperty("letter-spacing"); });
    await page.setViewportSize({width:321,height:568});
    await page.setViewportSize({width:320,height:568});
    await checkJump();
    // Reading the edition summary again must not take the outcome away
    // from a copy button that is still visible.
    await drawer.evaluate(el => {
      const status = el.querySelector(".receipt-status");
      const button = el.querySelector(".share-reference button");
      const bottom = el.getBoundingClientRect().bottom;
      status.style.minHeight = Math.max(108, innerHeight - status.getBoundingClientRect().top + 12) + "px";
      el.scrollTop = Math.max(0, el.scrollTop + button.getBoundingClientRect().bottom - bottom + 12);
    });
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const summaryResult = drawer.locator(".receipt-brief");
    assert.ok(await drawer.locator(".receipt-status").evaluate(el => el.getBoundingClientRect().bottom > innerHeight));
    assert.equal(await summaryResult.isVisible(), true, "見出しまで戻っても成功が表示される");
    assert.equal(await summaryResult.textContent(), "コピー済み");
    assert.ok(await summaryResult.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
    await drawer.locator(".receipt-status").evaluate(el => el.style.removeProperty("min-height"));
    await page.setViewportSize({width:568,height:320});
    await shortcut.waitFor();
    await receiptVisible();
    assert.ok(await referenceCopy.evaluate(el => el === document.activeElement), "向きを変えても控えと結果を見失わない");
    await page.keyboard.press("Tab");
    assert.ok(await shortcut.evaluate(el => el === document.activeElement));
    await page.keyboard.press("Tab");
    assert.ok(await closeShare.evaluate(el => el === document.activeElement));
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    assert.ok(await referenceCopy.evaluate(el => el === document.activeElement));
    await drawer.evaluate(el => {el.scrollTop = 0;});
    const writes = await page.evaluate(() => globalThis.__copies);
    await shortcut.press("Enter");
    assert.ok(await referenceCopy.evaluate(el => el === document.activeElement));
    assert.equal(await page.evaluate(() => globalThis.__copies), writes, "移動だけではコピーしない");
    await receiptVisible();
    assert.equal(await drawer.locator(".receipt-status").evaluate(el => getComputedStyle(el).animationName), "none");
    await closeShare.focus();
    const point = await referenceCopy.evaluate(el => {
      const panel = el.closest(".manual-share-drawer");
      panel.scrollTop += el.getBoundingClientRect().top - (innerHeight - 32);
      const b = el.getBoundingClientRect();
      return { x:b.left + b.width / 2, y:b.top + 20 };
    });
    assert.ok(point.y < 320 && point.y > 260);
    await page.mouse.click(point.x, point.y);
    assert.equal(await page.evaluate(() => globalThis.__copies), writes + 1,
      "画面の端に見えているボタンが、押してから離すまでの間に移動しない");
    await receiptVisible();
    await page.evaluate(() => { globalThis.__denyCopy = true; });
    await referenceCopy.click();
    await drawer.getByText(/控え番号を選択しました/).waitFor();
    assert.equal(await page.evaluate(() => String(window.getSelection())), "share-1");
    await receiptVisible();
    await page.evaluate(() => { document.documentElement.style.fontSize = "32px"; });
    await page.setViewportSize({ width:320, height:240 });
    const brief = drawer.locator(".receipt-brief");
    await brief.waitFor();
    assert.equal(await brief.textContent(), "手動コピー");
    assert.ok(await brief.evaluate(el => {
      const bounds = el.getBoundingClientRect();
      return bounds.top >= document.querySelector(".share-titlebar").getBoundingClientRect().bottom &&
        bounds.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth;
    }), "文字を拡大してもコピー拒否の結果が操作のすぐ横に見える");
    await page.keyboard.press("Tab");
    assert.ok(await drawer.locator(".receipt-status").evaluate(el => el === document.activeElement),
      "収まらない案内にはキーで移動できる");
    await page.keyboard.press("Shift+Tab");
    assert.ok(await referenceCopy.evaluate(el => el === document.activeElement));
    await page.keyboard.press("Tab");
    const copyNotice = drawer.locator(".receipt-status");
    await copyNotice.dispatchEvent("copy", { bubbles:true, cancelable:true });
    await copyNotice.waitFor({ state:"hidden", timeout:3000 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.ok(await referenceCopy.evaluate(el => el === document.activeElement),
      "詳細にフォーカスしたまま手動コピーしても、共有画面内で操作を続けられる");
    assert.equal(await shortcut.isVisible(), true);
    await page.evaluate(() => { document.documentElement.style.removeProperty("font-size"); });
    await page.setViewportSize({width:280,height:360});
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.ok(await drawer.locator(".share-titlebar").evaluate(row => {
      const parts = [...row.querySelectorAll("h3,button")];
      return parts.length === 3 && parts.every(el => {
        const box = el.getBoundingClientRect(), text = document.createRange();
        text.selectNodeContents(el);
        const lines = [...text.getClientRects()].filter(r => r.width && r.height);
        return lines.length && Math.max(...lines.map(r => r.bottom)) - Math.min(...lines.map(r => r.top)) < 34 &&
          box.left >= 0 && box.right <= innerWidth && box.height >= 44 && box.width >= 44 &&
          el.scrollWidth <= el.clientWidth + 1;
      });
    }), "幅280でも共有設定、控えへの移動、閉じるをそれぞれ1行で確認できる");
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
    const deferredCopy = async (control, deny) => {
      await page.evaluate(deny => { globalThis.__denyCopy = deny; globalThis.__holdCopy = true; globalThis.__finishCopy = null; }, deny);
      await control.click();
      await page.waitForFunction(() => typeof globalThis.__finishCopy === "function");
      return async () => {
        await page.evaluate(() => { globalThis.__holdCopy = false; globalThis.__finishCopy(); });
        await drawer.locator("[data-share-copy][aria-disabled=true]").first().waitFor({ state:"detached" });
      };
    };
    const settleReopened = await deferredCopy(copy, false);
    const countWaiting = await page.evaluate(() => globalThis.__copies);
    await page.keyboard.press("Escape");
    await showSharing();
    assert.equal(await referenceCopy.getAttribute("aria-disabled"), "true", "開き直しても前の書き込みを待つ");
    assert.equal(await referenceCopy.getAttribute("aria-busy"), "true");
    await referenceCopy.press("Enter");
    assert.equal(await page.evaluate(() => globalThis.__copies), countWaiting);
    await settleReopened();
    assert.equal(await referenceCopy.getAttribute("aria-busy"), null);
    assert.equal(await referenceCopy.getAttribute("aria-disabled"), null);
    assert.doesNotMatch(await drawer.innerText(), /共有リンクをコピーしました/);
    // The clipboard may answer after the user switches to the other kind of data.
    const rejectAfterSelection = await deferredCopy(copy, true);
    await drawer.locator(".share-reference span").evaluate(el => window.getSelection().selectAllChildren(el));
    await rejectAfterSelection();
    assert.ok(await drawer.locator(".share-reference span").evaluate(el => window.getSelection().toString() === el.textContent),
      "フォーカスが動かない手動選択も、遅れて届いた拒否で取り替えない");
    const rejectLink = await deferredCopy(copy, true);
    await referenceCopy.focus();
    const receiptNumber = drawer.locator(".share-reference span");
    await receiptNumber.evaluate(el => window.getSelection().selectAllChildren(el));
    await rejectLink();
    const keptNumber = await receiptNumber.evaluate(el => window.getSelection().toString() === el.textContent &&
      document.activeElement !== document.querySelector(".share-link-value"));
    const rejectNumber = await deferredCopy(referenceCopy, true);
    await shareLink.evaluate(input => {input.focus(); input.select();});
    await rejectNumber();
    const keptLink = await shareLink.evaluate(input => input === document.activeElement && input.selectionStart === 0 &&
      input.selectionEnd === input.value.length && !document.querySelector(".receipt-status").textContent);
    const overlapping = await deferredCopy(copy, false);
    await referenceCopy.focus();
    await receiptNumber.evaluate(el => window.getSelection().selectAllChildren(el));
    await receiptNumber.dispatchEvent("copy", { bubbles:true, cancelable:true });
    const warning = drawer.locator(".share-feedback");
    assert.match(await warning.textContent(), /コピーが重なりました/);
    await overlapping();
    assert.match(await warning.textContent(), /もう一度コピー/);
    assert.equal(await warning.getAttribute("data-kind"), "warning");
    assert.ok(await receiptNumber.evaluate(el => window.getSelection().toString() === el.textContent &&
      !document.querySelector(".share-feedback").textContent.includes(el.textContent)));
    assert.doesNotMatch(await drawer.innerText(), /共有リンクをコピーしました/);
    await referenceCopy.click();
    await drawer.locator(".receipt-status").filter({hasText:"控え番号だけをコピーしました"}).waitFor();
    assert.doesNotMatch(await drawer.innerText(), /コピーが重なりました/);
    const lateLink = await deferredCopy(copy, false);
    await referenceCopy.focus();
    await lateLink();
    const noStaleSuccess = !/共有リンクをコピーしました/.test(await drawer.innerText());
    const writesBeforeExpiry = await page.evaluate(() => globalThis.__copies);
    await page.clock.setFixedTime(new Date(createBody.expiresAt));
    // Run the expiry check without moving focus away from the receipt.
    await copy.evaluate(el => el.click());
    await assertExpired();
    const keptFocus = await referenceCopy.evaluate(el => el === document.activeElement);
    assert.equal(await page.evaluate(() => globalThis.__copies), writesBeforeExpiry, "開いたままでも期限後はコピーしない");
    assert.deepEqual({ keptNumber, keptLink, noStaleSuccess, keptFocus }, {
      keptNumber:true, keptLink:true, noStaleSuccess:true, keptFocus:true
    });
    await page.clock.setFixedTime(new Date());
    const settlePreviousReceipt = await deferredCopy(referenceCopy, false);
    replaceOnStop = true;
    page.once("dialog", dialog => dialog.accept());
    await drawer.getByRole("button", { name: "共有を停止", exact: true }).click();
    await page.locator("#cloud-message.warning").filter({ hasText: "新しいリンクは停止していません" }).waitFor();
    assert.deepEqual(stops, [{ shareLinkId: "share-1" }, { shareLinkId: "share-1" }]);
    assert.equal(await drawer.locator(".share-reference span").innerText(), "share-2");
    assert.equal(await drawer.locator(".share-link-value").count(), 0);
    assert.match(await drawer.innerText(), /別の配布版/);
    assert.equal(await referenceCopy.getAttribute("aria-disabled"), "true", "別の配布版に切り替わっても前の書き込みを待つ");
    await receiptNumber.evaluate(el => window.getSelection().selectAllChildren(el));
    await receiptNumber.dispatchEvent("copy", { bubbles:true, cancelable:true });
    const assertNotStopped = async () => {
      assert.match(await drawer.locator(".share-feedback").innerText(), /新しいリンクは停止していません/);
      assert.match(await page.locator("#cloud-message").textContent(), /新しいリンクは停止していません/);
    };
    await assertNotStopped();
    await settlePreviousReceipt();
    await assertNotStopped();
    assert.match(await drawer.innerText(), /コピーが重なりました/);
    assert.equal(await referenceCopy.getAttribute("aria-busy"), null);
    assert.doesNotMatch(await drawer.innerText(), /控え番号だけをコピーしました/);
    assert.match(await drawer.innerText(), /別の配布版/);
    await referenceCopy.click();
    await drawer.locator(".receipt-status").filter({ hasText:"控え番号だけをコピーしました" }).waitFor();
    assert.doesNotMatch(await drawer.innerText(), /コピーが重なりました/);
    await assertNotStopped();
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
