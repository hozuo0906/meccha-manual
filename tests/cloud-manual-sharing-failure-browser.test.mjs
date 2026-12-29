import { EDITOR_TOOLS_JS } from "../apps/worker/src/editor-tools-assets.ts";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import test from "node:test";
import { chromium } from "./support/test-browser.mjs";
import { CLOUD_MANUAL_CSS, CLOUD_MANUAL_JS, renderCloudManualsPage } from "../apps/worker/src/cloud-manual-assets.ts";

// Mask credentials even though this test uses only synthetic values.
async function captureSharingEvidence(page, name, observations) {
  const directory = ".artifacts/uiux-20261001/screens";
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: `${directory}/${name}.png`, fullPage: true,
    mask: [page.locator("[data-share-passcode]"), page.locator("input.share-link-value")] });
  await writeFile(`${directory}/${name}.json`, JSON.stringify({
    candidateCommit: process.env.GITHUB_SHA || null,
    fixture: "synthetic-cloud-sharing-mock-API", screenshot: `${name}.png`,
    viewport: page.viewportSize(), status: await page.locator("#cloud-message").textContent(),
    observations
  }, null, 2) + "\n");
}

test("cloud sharing keeps explicit failures, dirty edits, and stale delayed responses recoverable", { timeout: 60_000 }, async () => {
  const workspaceId = "workspace-share-failure";
  const manuals = [
    { id: "manual-1", title: "Manual One", draftId: "draft-1" },
    { id: "manual-2", title: "Manual Two", draftId: "draft-2" }
  ];
  const shares = new Map();
  const postBodies = [];
  let failureStatus = null;
  let metadataStatus = 200;
  let canEdit = true;
  let revokeFailureStatus = null;
  const revokeBodies = [];
  let delayedManualId = null;
  let releaseDelayedPost = null;
  let delayedPostReadyResolve;
  const delayedPostReady = new Promise((resolve) => { delayedPostReadyResolve = resolve; });
  const server = createServer(async (request, response) => {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    response.setHeader("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    const json = (status, body) => { response.writeHead(status, { "content-type": "application/json; charset=utf-8" }); response.end(JSON.stringify(body)); };
    if (url.pathname === "/manuals") { response.setHeader("content-type", "text/html; charset=utf-8"); response.end(renderCloudManualsPage({ workspaceId })); return; }
    if (url.pathname === "/assets/cloud-manual.css") { response.setHeader("content-type", "text/css; charset=utf-8"); response.end(CLOUD_MANUAL_CSS); return; }
    if (url.pathname === "/assets/editor-tools.js") { response.writeHead(200,{"content-type":"application/javascript"});response.end(EDITOR_TOOLS_JS);return; }
    if (url.pathname === "/assets/cloud-manual.js") { response.setHeader("content-type", "application/javascript; charset=utf-8"); response.end(CLOUD_MANUAL_JS); return; }
    if (url.pathname === `/api/workspaces/${workspaceId}/manuals` && request.method === "GET") { json(200, { manuals: manuals.map(({ id, title }) => ({ id, title })) }); return; }
    const detailMatch = url.pathname.match(new RegExp(`/api/workspaces/${workspaceId}/manuals/(manual-[12])$`));
    if (detailMatch && request.method === "GET") {
      const manual = manuals.find((item) => item.id === detailMatch[1]);
      json(200, { manual: { id: manual.id, title: manual.title }, draft: { id: manual.draftId, contentVersion: "0123456789abcdef0123456789abcdef", title: manual.title, description: "Description", updatedAt: "v1" }, steps: [{ id: `${manual.id}-step`, position: 1, title: "Step", instruction: "Instruction" }], permissions: { canEdit } });
      return;
    }
    const shareMatch = url.pathname.match(new RegExp(`/api/workspaces/${workspaceId}/manuals/(manual-[12])/share-links$`));
    if (shareMatch) {
      const manualId = shareMatch[1];
      if (request.method === "GET") {
        if (metadataStatus !== 200) json(metadataStatus, { message: "共有設定の取得失敗" });
        else json(200, { share: shares.get(manualId) || null });
        return;
      }
      let body = ""; for await (const chunk of request) body += chunk;
      if (request.method === "POST") {
        const parsed = JSON.parse(body); postBodies.push({ manualId, body: parsed });
        if (failureStatus) { const status = failureStatus; failureStatus = null; json(status, { message: `拒否 ${status}` }); return; }
        if (delayedManualId === manualId) {
          await new Promise((resolve) => { releaseDelayedPost = resolve; delayedPostReadyResolve(); });
        }
        const share = { shareLinkId: `share-${manualId}`, expiresAt: parsed.expiresAt, revokedAt: null, permission: "read_only", viewerPath: "/s/" };
        shares.set(manualId, share); json(200, { ...share, reused: false }); return;
      }
      if (request.method === "DELETE") { const parsed = JSON.parse(body); revokeBodies.push({ manualId, body: parsed }); if (revokeFailureStatus) { const status = revokeFailureStatus; revokeFailureStatus = null; json(status, { message: `停止拒否 ${status}` }); return; } shares.set(manualId, { ...shares.get(manualId), revokedAt: new Date().toISOString() }); json(200, { revoked: true, shareLinkId: parsed.shareLinkId }); return; }
    }
    response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true });
    const page = await context.newPage();page.setDefaultTimeout(5000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${baseUrl}/manuals`);
    const list = page.locator("#cloud-list button");
    await list.first().waitFor();
    await list.nth(0).click();
    await page.getByRole("button", {name:"共有",exact:true}).click();
    await page.locator("[data-share-passcode]").waitFor();
    const passcode = "A secure passcode";
    const fillShareForm = async () => {
      await page.locator("[data-share-passcode]").fill(passcode);
      await page.locator("[data-share-confirm]").check();
      await page.locator(".share-form button.primary").click();
    };

    await page.locator(".manual-share-drawer").getByRole("button",{name:"閉じる",exact:true}).click();
    await page.locator('input[aria-label="タイトル"]').fill("Unsaved title");
    await page.getByRole("button",{name:"共有",exact:true}).click();
    await fillShareForm();
    await page.locator("#cloud-message.warning").waitFor();
    assert.equal(postBodies.length, 0);
    await page.locator(".manual-share-drawer").getByRole("button",{name:"閉じる",exact:true}).click();
    await page.getByRole("button", {name:"手順書一覧",exact:true}).click();
    page.once("dialog", (dialog) => dialog.accept());
    // Start response clocks at the reload action, not while the drawer/list is
    // still being operated. Await both together so neither rejects unobserved.
    const [detailReloadResponse, metadataReloadResponse] = await Promise.all([
      page.waitForResponse((response) => response.url() === `${baseUrl}/api/workspaces/${workspaceId}/manuals/manual-1` && response.request().method() === "GET" && response.status() === 200),
      page.waitForResponse((response) => response.url() === `${baseUrl}/api/workspaces/${workspaceId}/manuals/manual-1/share-links` && response.request().method() === "GET" && response.status() === 200),
      list.nth(0).click()
    ]);
    assert.equal(detailReloadResponse.status(), 200);
    assert.equal(metadataReloadResponse.status(), 200);
    await page.waitForFunction(() => document.querySelector('input[aria-label="タイトル"]')?.value === "Manual One" && document.querySelector("[data-share-passcode]")?.isConnected);

    await page.getByRole("button",{name:"共有",exact:true}).click();
    for (const status of [400, 403, 409]) {
      failureStatus = status;
      const expectedPostCount = postBodies.length + 1;
      const responsePromise = page.waitForResponse((response) => response.url() === `${baseUrl}/api/workspaces/${workspaceId}/manuals/manual-1/share-links` && response.request().method() === "POST" && response.status() === status);
      await fillShareForm();
      const response = await responsePromise;
      assert.equal(response.status(), status);
      assert.equal(postBodies.length, expectedPostCount);
      await page.locator("#cloud-message").filter({hasText:`拒否 ${status}`}).waitFor();
      assert.equal(postBodies.at(-1)?.body.confirmed, true);
      assert.equal(await page.locator(".share-form[aria-busy=true]").count(), 0);
      assert.equal(await page.locator(".share-form :is(input,button):enabled").count(), 4);
      assert.equal(await page.locator("[data-share-passcode]").inputValue(), passcode);
      assert.equal(await page.locator("input.share-link-value").count(), 0);
      await captureSharingEvidence(page, `share-create-rejected-${status}`, { operation: "create-rejected", responseStatus: status, exposedLinkCount: await page.locator("input.share-link-value").count() });
    }

    delayedManualId = "manual-1";
    await fillShareForm();
    await delayedPostReady;
    assert.equal(typeof releaseDelayedPost, "function");
    await page.getByRole("button", {name:"閉じる",exact:true}).click();
    await page.getByRole("button", {name:"手順書一覧",exact:true}).click();
    await list.nth(1).click();
    await page.waitForFunction(() => document.querySelector(".manual-title")?.value === "Manual Two");
    await page.getByRole("button", {name:"共有",exact:true}).click();
    const postsBeforeBusyAttempt = postBodies.length;
    await fillShareForm();
    await page.locator("#cloud-message.warning").waitFor();
    assert.equal(postBodies.length, postsBeforeBusyAttempt);
    const delayedResponse = page.waitForResponse((response) => response.url() === `${baseUrl}/api/workspaces/${workspaceId}/manuals/manual-1/share-links` && response.request().method() === "POST" && response.status() === 200);
    releaseDelayedPost();
    releaseDelayedPost = null;
    assert.equal((await delayedResponse).status(), 200);
    assert.equal(await page.getByLabel("タイトル",{exact:true}).inputValue(), "Manual Two");
    assert.equal(await page.locator("[data-share-passcode]").isVisible(), true);

    delayedManualId = null;
    await fillShareForm();
    await page.locator("#cloud-message").filter({hasText:"共有リンクを作成しました。"}).waitFor();
    const shareLink = await page.locator("input.share-link-value").inputValue();
    for (const status of [400, 403]) {
      revokeFailureStatus = status;
      const responsePromise = page.waitForResponse((response) => response.url() === `${baseUrl}/api/workspaces/${workspaceId}/manuals/manual-2/share-links` && response.request().method() === "DELETE" && response.status() === status);
      await page.once("dialog", (dialog) => dialog.accept());
      await page.getByRole("button", { name: "共有を停止" }).click();
      assert.equal((await responsePromise).status(), status);
      await page.locator("#cloud-message").filter({hasText:`停止拒否 ${status}`}).waitFor();
      assert.equal(await page.locator("input.share-link-value").inputValue(), shareLink);
    }
    const shareEndpoint = `${baseUrl}/api/workspaces/${workspaceId}/manuals/manual-2/share-links`;
    const secret = await page.locator("input.share-link-value").elementHandle();
    const retryCheck = page.getByRole("button", { name: "停止状況を確認", exact: true });
    const message = page.locator("#cloud-message");
    const checkStillOpen = async () => {
      const before = revokeBodies.length;
      const [check] = await Promise.all([
        page.waitForRequest(request => request.url() === shareEndpoint && request.method() === "GET"),
        retryCheck.click()
      ]);
      assert.equal((await check.allHeaders())["x-share-check-id"], transportFailedShareLinkId);
      await message.filter({ hasText: "選択したリンクは未停止です" }).waitFor();
      assert.equal(revokeBodies.length, before);
      assert.equal(await page.locator(".share-link-value").count(), 0);
    };
    let abortRevoke = true;
    await page.route(shareEndpoint, async (route) => {
      if (abortRevoke && route.request().method() === "DELETE") {
        abortRevoke = false;
        await route.abort("failed");
        return;
      }
      await route.continue();
    });
    const transportRequest = page.waitForRequest((request) => request.url() === shareEndpoint && request.method() === "DELETE");
    await page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "共有を停止" }).click();
    const actualTransportRequest = await transportRequest;
    await message.filter({ hasText: "停止の結果を受け取れませんでした" }).waitFor();
    assert.equal(await secret.evaluate(link => link.value === ""), true);
    assert.equal(await page.locator("input.share-link-value").count(), 0);
    assert.equal(await page.getByRole("button", { name: "リンクをコピー", exact: true }).count(), 0);
    const transportFailedShareLinkId = actualTransportRequest.postDataJSON()?.shareLinkId;
    assert.equal(transportFailedShareLinkId, shares.get("manual-2")?.shareLinkId);
    await captureSharingEvidence(page, "share-revoke-transport-result-unknown", { operation: "revoke-transport-interrupted", exposedLinkCount: await page.locator("input.share-link-value").count(), retryTargetsSameLink: transportFailedShareLinkId === shares.get("manual-2")?.shareLinkId });
    await page.unroute(shareEndpoint);
    await checkStillOpen();

    revokeFailureStatus = 503;
    const unknownResponse = page.waitForResponse((response) => response.url() === `${baseUrl}/api/workspaces/${workspaceId}/manuals/manual-2/share-links` && response.request().method() === "DELETE" && response.status() === 503);
    await page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "共有を停止" }).click();
    assert.equal((await unknownResponse).status(), 503);
    await message.filter({ hasText: "停止の結果を受け取れませんでした" }).waitFor();
    assert.equal(await page.locator("input.share-link-value").count(), 0);
    const failedShareLinkId = revokeBodies.at(-1)?.body.shareLinkId;
    assert.equal(failedShareLinkId, transportFailedShareLinkId);
    await captureSharingEvidence(page, "share-revoke-server-result-unknown", { operation: "revoke-503", responseStatus: 503, retryTargetsSameLink: failedShareLinkId === transportFailedShareLinkId });
    await checkStillOpen();
    const verification = Promise.withResolvers();
    const requested = page.waitForRequest(r => r.method() === "GET" && r.url() === shareEndpoint);
    await page.route(shareEndpoint, async route => {
      if (route.request().method() !== "GET") return route.continue();
      await verification.promise;
      await route.fulfill({ status: 503, json: { message: "照会の一時中断" } });
    });
    const retryResponse = page.waitForResponse((response) => response.url() === `${baseUrl}/api/workspaces/${workspaceId}/manuals/manual-2/share-links` && response.request().method() === "DELETE" && response.status() === 200);
    await page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "共有を停止" }).click();
    assert.equal((await retryResponse).status(), 200);
    await requested;
    try {
      assert.equal(await secret.evaluate(link => link.value === ""), true);
      assert.equal(await page.locator("input.share-link-value").count(), 0);
      await page.getByRole("button", { name: "閉じる", exact: true }).click();
      await page.getByRole("button", { name: "手順書一覧", exact: true }).click();
      await list.first().click();
      await page.locator("#cloud-message").filter({ hasText: "停止状況の確認が終わってから" }).waitFor();
      assert.equal(await page.locator(".manual-title").inputValue(), "Manual Two");
      await page.keyboard.press("Escape");
    } finally {
      verification.resolve();
    }
    await page.locator("#cloud-message").filter({ hasText: "停止は再送されません" }).waitFor();
    await page.unroute(shareEndpoint);
    const changeManual = async index => {
      await page.getByRole("button", { name: "手順書一覧", exact: true }).click();
      assert.equal(await list.nth(1).locator(".manual-list-handover").count(), 1);
      assert.equal(await list.nth(0).locator(".manual-list-handover").count(), 0);
      await list.nth(index).click();
      await page.waitForFunction(title => document.querySelector('input[aria-label="タイトル"]')?.value === title, manuals[index].title);
      await page.getByRole("button", { name: "共有", exact: true }).click();
    };
    await changeManual(0);
    assert.equal(await retryCheck.count(), 0);
    assert.equal(await page.locator(".share-reference span").innerText(), shares.get("manual-1").shareLinkId);
    await page.getByRole("button", { name: "閉じる", exact: true }).click();
    await changeManual(1);
    await page.getByRole("button", { name: "閉じる", exact: true }).click();
    await page.getByRole("button", { name: "共有", exact: true }).click();
    assert.equal(await page.locator(".share-reference span").innerText(), failedShareLinkId);
    assert.equal(await page.locator("input.share-link-value").count(), 0);
    const attempts = revokeBodies.length;
    await page.getByRole("button", { name: "停止状況を確認", exact: true }).click();
    await page.locator("#cloud-message").filter({hasText:"共有リンクを停止しました。必要なら新しいリンクを作成してください。"}).waitFor();
    assert.equal(await page.locator("input.share-link-value").count(), 0);
    assert.equal(revokeBodies.length, attempts, "再確認は同じ原稿の GET だけ");
    assert.equal(await page.locator(".manual-list-handover").count(), 0);
    assert.equal(failedShareLinkId, transportFailedShareLinkId);
    assert.equal(revokeBodies.at(-1)?.body.shareLinkId, failedShareLinkId);
    await captureSharingEvidence(page, "share-revoke-retry-completed", { operation: "retry-revoke-same-link", retryTargetsSameLink: revokeBodies.at(-1)?.body.shareLinkId === failedShareLinkId, exposedLinkCount: await page.locator("input.share-link-value").count(), serverSharePresent: shares.has("manual-2") });

    // Reopening another active manual with the same name must not replace the last
    // uncertain operation or expose its link or passcode.
    const openSettings = async (i, reload = false) => {
      if (reload) await page.reload();
      else {
        await page.getByRole("button", {name:"閉じる",exact:true}).click();
        await page.getByRole("button", {name:"手順書一覧",exact:true}).click();
      }
      await list.nth(i).click();
      await page.getByRole("button",{name:"共有",exact:true}).click();
    };
    const drawer = page.locator(".manual-share-drawer");
    const retry = drawer.getByRole("button", {name:"同じ条件で再試行",exact:true});
    const result = page.locator("#cloud-message");
    manuals[1].title = manuals[0].title;
    await openSettings(1, true);
    failureStatus = 503;
    await fillShareForm();
    await retry.waitFor();
    const uncertain = postBodies.at(-1);
    assert.equal(uncertain.manualId, "manual-2");
    const sent = postBodies.length;
    await openSettings(0);
    await drawer.getByRole("button", {name:"共有を停止"}).waitFor();
    assert.equal(await drawer.locator("input").count(), 0);
    assert.equal(await retry.count(), 0);
    await openSettings(1);
    assert.equal(await retry.count(), 1);
    assert.equal(await page.locator("[data-share-passcode]").inputValue(), "");
    assert.equal(postBodies.length, sent);
    await drawer.getByRole("button",{name:"閉じる",exact:true}).click();
    await page.locator(".manual-title").fill("共有しない改題");
    await page.getByRole("button",{name:"共有",exact:true}).click();
    failureStatus = 401;
    let warning;
    page.once("dialog", async dialog => { warning = dialog.message(); await dialog.accept(); });
    await drawer.getByRole("button", { name:"保存済みの原稿で再試行" }).click();
    assert.match(warning, /未保存の変更は失われます/);
    await result.filter({hasText:/前回の作成結果.*ログイン/}).waitFor();
    assert.match(await result.innerText(), /未保存の変更は残っていません/);
    assert.ok(JSON.stringify(postBodies.at(-1)) === JSON.stringify(uncertain));
    assert.equal(await drawer.count(), 0);
    assert.deepEqual(await list.allTextContents(), ["画面を更新する"]);
    await openSettings(1, true);
    assert.equal(postBodies.length, sent + 1);
    assert.equal(await retry.count(), 0);
    failureStatus = 401;
    await fillShareForm();
    await result.filter({hasText:/ログイン/}).waitFor();
    assert.doesNotMatch(await result.innerText(), /前回の作成結果|再試行/);
    assert.equal(await drawer.count(), 0);
    assert.deepEqual(await list.allTextContents(), ["画面を更新する"]);
    assert.equal(postBodies.length, sent + 2);

    // A rejected stop does not mean that access to the edition has ended.
    revokeFailureStatus = 401;
    await openSettings(0, true);
    page.once("dialog", dialog => dialog.accept());
    await drawer.getByRole("button", {name:"共有を停止"}).click();
    await result.filter({hasText:/ログイン.*停止状況/}).waitFor();
    assert.equal(await drawer.count(), 0);
    assert.ok(shares.has("manual-1"));
    const stops = revokeBodies.length;
    metadataStatus = 403;
    await openSettings(0, true);
    assert.match(await drawer.innerText(), /権限.*発行者.*管理者.*題名.*停止の完了/);
    assert.doesNotMatch(await drawer.innerText(), /再読み込み|共有中|作成済み/);
    assert.equal(await drawer.locator("input,.danger,form").count(), 0);
    metadataStatus = 503;
    await openSettings(0, true);
    assert.match(await drawer.innerText(), /時間をおいて再読み込み/);
    canEdit = false;
    metadataStatus = 403;
    await page.reload();
    await list.first().click();
    const audience = page.locator("#manual-save-audience");
    await audience.waitFor();
    for (const width of [320, 1366]) {
      await page.setViewportSize({width, height:568});
      assert.match(await audience.innerText(), /共有の停止は発行者か.*管理者に依頼/);
      assert.equal(await page.getByRole("button", {name:"共有", exact:true}).count(), 0);
      assert.ok(await audience.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    }
    assert.equal(postBodies.length, sent + 2);
    assert.equal(revokeBodies.length, stops);
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

for (const [method, status] of [["POST", 200], ["DELETE", 200], ["POST", 401], ["DELETE", 401]]) {
  const scenario = status === 401
    ? `cloud warns before editing during a delayed share ${method} and closes on sign-out`
    : `cloud image editing waits for delayed share ${method} and remains usable afterwards`;
  test(scenario, { timeout: 60_000 }, async () => {
    let releaseShare;
    let markShareStarted;
    const shareStarted = new Promise((resolve) => { markShareStarted = resolve; });
    const shareResponse = new Promise((resolve) => { releaseShare = resolve; });
    let png;
    let share = method === "DELETE" ? { shareLinkId: "synthetic-share", expiresAt: new Date(Date.now() + 86_400_000).toISOString(), permission: "read_only" } : null;
    let draft = { id: "draft", title: "共有と画像の排他", description: "合成fixture", updatedAt: "v1", contentVersion: "a".repeat(32) };
    let steps = [1, 2].map((position) => ({ id: `step-${position}`, position, title: `手順${position}`, instruction: "内容を確認する", assetId: "image", assetUrl: "/api/workspaces/team/assets/image", annotations: [{ id: `rectangle-${position}`, type: "rectangle", x: .1, y: .1, width: .2, height: .2, color: "#df4a36", strokeWidth: 4 }] }));
    const mutations = [];
    const server = createServer(async (request, response) => {
      const path = new URL(request.url, "http://127.0.0.1").pathname;
      const send = (body, type = "application/json") => { response.writeHead(200, { "content-type": type, "cache-control": "no-store" }); response.end(type === "application/json" ? JSON.stringify(body) : body); };
      if (path === "/manuals") return send(renderCloudManualsPage({ workspaceId: "team" }), "text/html; charset=utf-8");
      if (path === "/assets/cloud-manual.js") return send(CLOUD_MANUAL_JS, "application/javascript");
      if (path === "/assets/editor-tools.js") return send(EDITOR_TOOLS_JS, "application/javascript");
      if (path === "/assets/cloud-manual.css") return send(CLOUD_MANUAL_CSS, "text/css");
      if (path === "/api/workspaces/team/manuals") return send({ manuals: [{ id: "manual", title: draft.title }] });
      if (path === "/api/workspaces/team/manuals/manual") return send({ manual: { id: "manual", title: draft.title }, draft, steps, permissions: { canEdit: true } });
      if (path === "/api/workspaces/team/assets/image") return send(png, "image/png");
      if (path.endsWith("/share-links")) {
        if (request.method === "GET") return send({ share });
        // Hold the response until the editor has been used with the drawer closed.
        let body = ""; for await (const chunk of request) body += chunk;
        mutations.push(request.method);
        markShareStarted();
        await shareResponse;
        if (status === 401) {
          response.writeHead(401, { "content-type": "application/json", "cache-control": "no-store" });
          return response.end(JSON.stringify({ error: "not_authenticated" }));
        }
        if (request.method === "POST") {
          share = { shareLinkId: "synthetic-share", expiresAt: JSON.parse(body).expiresAt, permission: "read_only", viewerPath: "/s/" };
          return send(share);
        }
        share = { ...share, revokedAt: new Date().toISOString() };
        return send({ revoked: true, shareLinkId: share.shareLinkId });
      }
      if (request.method === "PUT") {
        for await (const _chunk of request) { /* Drain the synthetic image. */ }
        mutations.push("PUT");
        return send({ assetId: "image", assetUrl: "/api/workspaces/team/assets/image" });
      }
      if (path.endsWith("/draft") && request.method === "PATCH") {
        let body = ""; for await (const chunk of request) body += chunk;
        const saved = JSON.parse(body);
        draft = { ...draft, title: saved.title, description: saved.description, updatedAt: "v2" };
        steps = saved.steps.map((step, index) => ({ ...step, position: index + 1, assetUrl: "/api/workspaces/team/assets/image" }));
        mutations.push("PATCH");
        return send({ updatedAt: draft.updatedAt });
      }
      response.writeHead(404).end();
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    let browser;
    try {
      browser = await chromium.launch({ channel: "chromium", headless: true });
      const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, locale: "ja-JP" });
      page.setDefaultTimeout(5000);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      png = Buffer.from(await page.evaluate(() => {
        const canvas = document.createElement("canvas"); canvas.width = 320; canvas.height = 180;
        const context = canvas.getContext("2d"); context.fillStyle = "#ffffff"; context.fillRect(0, 0, 320, 180);
        return canvas.toDataURL("image/png").split(",")[1];
      }), "base64");
      const origin = `http://127.0.0.1:${server.address().port}`;
      await page.goto(`${origin}/manuals`);
      await page.locator("#cloud-list button").first().click();
      await page.getByRole("button", { name: "共有", exact: true }).click();
      if (method === "POST") {
        await page.locator("[data-share-passcode]").fill("Synthetic passcode");
        await page.locator("[data-share-confirm]").check();
        await page.getByRole("button", { name: "共有リンクを作成", exact: true }).click();
      } else {
        page.once("dialog", (dialog) => dialog.accept());
        await page.getByRole("button", { name: "共有を停止", exact: true }).click();
      }
      await shareStarted;
      await page.locator(".manual-share-drawer").getByRole("button", { name: "閉じる", exact: true }).click();
      const notice = page.locator("#cloud-message.warning");
      assert.equal(await notice.isVisible(), true);
      assert.match(await notice.innerText(), method === "POST" ? /作成中/u : /停止中/u);
      assert.match(await notice.innerText(), /完了してから編集.*未保存の変更は失われます/u);
      if (status === 401) {
        await page.locator(".manual-title").fill("応答を待つ間だけの入力");
        releaseShare();
        const result = page.locator("#cloud-message");
        await result.filter({ hasText: "未保存の変更は残っていません" }).waitFor();
        assert.match(await result.innerText(), method === "POST" ? /発行状況/u : /停止状況/u);
        assert.equal(await page.locator(".manual-title,.manual-share-drawer,.cloud-step").count(), 0);
        assert.deepEqual(mutations, [method]);
        assert.deepEqual(errors, []);
        return;
      }
      for (const name of ["矢印・文字を追加", "切り抜き"]) {
        await page.getByRole("button", { name, exact: true }).click();
        await page.waitForFunction(() => document.querySelector("#cloud-message.warning")?.textContent === "共有操作の完了後に画像を編集してください。" || Boolean(document.querySelector("#imageEditorDialog canvas")));
        assert.equal(await page.locator("#imageEditorDialog").count(), 0, "Pending share must not open an image editor that its response would detach");
        assert.equal(await page.locator("#cloud-message.warning").textContent(), "共有操作の完了後に画像を編集してください。");
      }
      assert.deepEqual(mutations, [method]);
      releaseShare();
      await page.locator("#cloud-message.success").filter({ hasText: method === "POST" ? "共有リンクを作成しました" : "共有リンクを停止しました" }).waitFor();
      assert.equal(await page.locator("#imageEditorDialog").count(), 0);

      // No reload: the same screen can edit, apply, save, switch, and reopen.
      await page.getByRole("button", { name: "矢印・文字を追加", exact: true }).click();
      await page.waitForFunction(() => document.querySelector("#imageEditorDialog canvas")?.width === 320 && !document.querySelector("[data-editor-save]")?.disabled);
      assert.equal(await page.locator(".manual-share").isDisabled(), true, "An open editor also prevents starting sharing");
      assert.equal(await page.locator(".manual-mobile-actions [data-mobile-share]").isDisabled(), true);
      await page.locator("[data-editor-selection] button").filter({ hasText: /四角/ }).first().click();
      await page.locator("[data-editor-color]").fill("#a14eba");
      await page.locator("[data-editor-color]").dispatchEvent("input");
      await page.locator("[data-editor-save]").click();
      await page.locator("#imageEditorDialog").waitFor({ state: "detached" });
      await page.getByRole("button", { name: "変更を保存", exact: true }).click();
      await page.waitForFunction(() => document.querySelector(".cloud-save-state")?.textContent === "クラウドに保存済み");
      assert.equal(steps[0].annotations[0].color, "#a14eba");
      await page.locator('[data-step-key="step-2"] button, button[data-step-key="step-2"]').first().click();
      assert.equal(await page.locator(".cloud-step").getAttribute("data-step-key"), "step-2");
      await page.getByRole("button", { name: "切り抜き", exact: true }).click();
      await page.waitForFunction(() => document.querySelector("#imageEditorDialog canvas")?.width === 320 && !document.querySelector("[data-editor-save]")?.disabled);
      await page.locator("[data-editor-cancel]").first().click();
      await page.locator("#imageEditorDialog").waitFor({ state: "detached" });
      assert.equal(await page.locator(".manual-share").isDisabled(), false);
      assert.equal(await page.locator(".manual-mobile-actions [data-mobile-share]").isDisabled(), false);
      assert.deepEqual(mutations, [method, "PUT", "PATCH"]);
      assert.deepEqual(errors, []);
    } finally {
      releaseShare();
      await browser?.close();
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
  });
}
