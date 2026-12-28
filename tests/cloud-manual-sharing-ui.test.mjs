import { EDITOR_TOOLS_JS } from "../apps/worker/src/editor-tools-assets.ts";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { chromium } from "./support/test-browser.mjs";
import { CLOUD_MANUAL_CSS, CLOUD_MANUAL_JS, renderCloudManualsPage } from "../apps/worker/src/cloud-manual-assets.ts";

test("cloud manual sharing requires confirmation, keeps token in memory, and stops after reload", { timeout: 20_000 }, async () => {
  const workspaceId = "workspace-share";
  const manualId = "manual-share";
  let share = null;
  let createBody = null;
  const createBodies = [];
  let failPostOnce = false;
  let revokeBody = null;
  const server = createServer(async (request, response) => {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    response.setHeader("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    const json = (status, body) => { response.writeHead(status, { "content-type": "application/json; charset=utf-8" }); response.end(JSON.stringify(body)); };
    if (url.pathname === "/manuals") { response.setHeader("content-type", "text/html; charset=utf-8"); response.end(renderCloudManualsPage({ workspaceId })); return; }
    if (url.pathname === "/assets/cloud-manual.css") { response.setHeader("content-type", "text/css; charset=utf-8"); response.end(CLOUD_MANUAL_CSS); return; }
    if (url.pathname === "/assets/editor-tools.js") { response.writeHead(200,{"content-type":"application/javascript"});response.end(EDITOR_TOOLS_JS);return; }
    if (url.pathname === "/assets/cloud-manual.js") { response.setHeader("content-type", "application/javascript; charset=utf-8"); response.end(CLOUD_MANUAL_JS); return; }
    if (url.pathname === `/api/workspaces/${workspaceId}/manuals` && request.method === "GET") { json(200, { manuals: [{ id: manualId, title: "共有テスト" }] }); return; }
    if (url.pathname === `/api/workspaces/${workspaceId}/manuals/${manualId}` && request.method === "GET") { json(200, { manual: { id: manualId, title: "共有テスト" }, draft: { id: "draft-1", contentVersion: "0123456789abcdef0123456789abcdef", title: "共有テスト", description: "説明", updatedAt: "v1" }, steps: [{ id: "step-1", position: 1, title: "手順", instruction: "操作" }], permissions: { canEdit: true } }); return; }
    if (url.pathname === `/api/workspaces/${workspaceId}/manuals/${manualId}/share-links`) {
      if (request.method === "GET") { json(200, { share }); return; }
      let body = ""; for await (const chunk of request) body += chunk;
      if (request.method === "POST") { createBody = JSON.parse(body); createBodies.push(createBody); if (failPostOnce) { failPostOnce = false; json(503, { message: "作成結果を確認できません" }); return; } share = { shareLinkId: "share-1", expiresAt: createBody.expiresAt, revokedAt: null, permission: "read_only", viewerPath: "/s/" }; json(200, { ...share, reused: false }); return; }
      if (request.method === "DELETE") { revokeBody = JSON.parse(body); share = null; json(200, { revoked: true, shareLinkId: revokeBody.shareLinkId }); return; }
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
    await page.goto(`${baseUrl}/manuals`);
    await page.getByRole("button", { name: "共有テスト" }).click();
    await page.getByRole("button", { name: "共有", exact: true }).click();
    const drawer = page.locator(".manual-share-drawer");
    const notice = drawer.locator("#share-permissions");
    const confirm = drawer.getByRole("checkbox", { name: "共有する内容と有効期限を確認しました" });
    await confirm.waitFor();
    assert.equal(await notice.count(), 1, "発行前に相手の操作と共有停止の限界を案内する");
    assert.equal(await confirm.getAttribute("aria-describedby"), "share-permissions");
    assert.match(await notice.innerText(), /相手は編集できません。PDF保存・印刷は可能です。/u);
    assert.match(await notice.innerText(), /共有を停止しても、保存済みのPDFや印刷物は回収できません。/u);
    assert.doesNotMatch(await drawer.innerText(), /閲覧専用/u);
    for (const [width, height] of [[1366, 768], [390, 844], [320, 568]]) {
      await page.setViewportSize({ width, height });
      assert.ok(await drawer.evaluate(panel => {
        const notice = panel.querySelector("#share-permissions").getBoundingClientRect();
        const check = panel.querySelector("[data-share-confirm]").getBoundingClientRect();
        const issue = panel.querySelector("button[type=submit]").getBoundingClientRect();
        return panel.scrollWidth <= panel.clientWidth + 1 && notice.top >= 0 && notice.bottom <= check.top &&
          check.bottom <= issue.top && issue.bottom <= innerHeight + 1;
      }), width + "pxでも注意書き、確認欄、作成ボタンが順に収まる");
    }
    await page.getByLabel("パスコード（必須・12〜128文字）", { exact: true }).fill("十分に長い共有用コードです");
    await page.getByRole("button", { name: "共有リンクを作成" }).click();
    await page.locator("#cloud-message").filter({hasText:"共有内容と期限を確認してから作成してください。"}).waitFor();
    assert.equal(createBodies.length, 0);
    const feedback = drawer.locator(".share-feedback").filter({hasText:"共有内容と期限を確認してから作成してください。"});
    assert.ok(await feedback.evaluate(el => {
      const box = el.getBoundingClientRect();
      return box.height > 0 && box.top >= 0 && box.bottom <= innerHeight + 1;
    }), "未確認で作成した場合の案内が画面の下に隠れない");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByLabel("共有する内容と有効期限を確認しました").check();
    await page.getByRole("button", { name: "共有リンクを作成" }).click();
    const shareLink = page.locator("input.share-link-value");
    await shareLink.waitFor();
    assert.equal(await notice.count(), 0, "発行後の画面に確認欄を残さない");
    assert.equal(createBody.confirmed, true);
    assert.equal(createBody.token.length, 43);
    assert.equal(createBody.expectedDraftRevisionId, "draft-1");
    assert.match(await shareLink.inputValue(), /\/s\/#token=[A-Za-z0-9_-]{43}/);
    await page.reload();
    await page.getByRole("button", { name: "共有テスト" }).click();
    await page.getByRole("button", { name: "共有", exact: true }).click();
    await page.getByText("共有リンクを再表示できません。新しく作成するには、先に現在の共有を停止してください。").waitFor();
    await page.once("dialog", (dialog) => dialog.accept());
    const revokeResponse = page.waitForResponse((response) => response.url() === `${baseUrl}/api/workspaces/${workspaceId}/manuals/${manualId}/share-links` && response.request().method() === "DELETE" && response.status() === 200);
    await page.getByRole("button", { name: "共有を停止" }).click();
    await page.getByRole("button", { name: "共有リンクを作成" }).waitFor();
    assert.equal(await notice.isVisible(), true, "停止後に再発行する際も案内を表示する");
    assert.equal((await revokeResponse).status(), 200);
    assert.deepEqual(revokeBody, { shareLinkId: "share-1" });
    failPostOnce = true;
    await page.getByLabel("パスコード（必須・12〜128文字）", { exact: true }).fill("十分に長い共有用コードです");
    await page.getByLabel("共有する内容と有効期限を確認しました").check();
    await page.getByRole("button", { name: "共有リンクを作成" }).click();
    await page.locator("#cloud-message").filter({hasText:"共有リンクの作成結果を確認できません"}).waitFor();
    await page.getByRole("button", { name: "共有リンクを作成" }).click();
    await page.locator("input.share-link-value").waitFor();
    assert.equal(createBodies.length, 3);
    assert.equal(createBodies[1].operationId, createBodies[2].operationId);
    assert.equal(createBodies[1].token, createBodies[2].token);
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});
