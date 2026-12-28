import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { chromium } from "./support/test-browser.mjs";
import { ONBOARDING_CSS, ONBOARDING_JS, renderOnboardingContinuePage } from "../apps/worker/src/onboarding-assets.ts";
import { CLOUD_MANUAL_CSS, CLOUD_MANUAL_JS, renderCloudManualsPage } from "../apps/worker/src/cloud-manual-assets.ts";
import { EDITOR_TOOLS_JS } from "../apps/worker/src/editor-tools-assets.ts";

test("guest share claim returns to manual sharing settings without auto-issuing a link", { timeout: 20_000 }, async () => {
  const handoffId = "A".repeat(43);
  const extensionId = "a".repeat(32);
  const operationId = "O".repeat(43);
  const claimIntentId = "00000000-0000-4000-8000-000000000000";
  const draftFingerprint = "a".repeat(64);
  let bootstrapCalls = 0;
  let claimIntentCalls = 0;
  let claimCalls = 0;
  let sharePosts = 0;
  const server = createServer(async (request, response) => {
    const url = new URL(request.url || "/", "http://127.0.0.1");
    response.setHeader("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    const json = (status, body) => { response.writeHead(status, { "content-type": "application/json; charset=utf-8" }); response.end(JSON.stringify(body)); };
    if (url.pathname === "/onboarding/continue") { response.setHeader("content-type", "text/html; charset=utf-8"); response.end(renderOnboardingContinuePage({ bootstrapEnabled: true })); return; }
    if (url.pathname === "/assets/onboarding.js") { response.setHeader("content-type", "application/javascript; charset=utf-8"); response.end(ONBOARDING_JS); return; }
    if (url.pathname === "/assets/onboarding.css") { response.setHeader("content-type", "text/css; charset=utf-8"); response.end(ONBOARDING_CSS); return; }
    if (url.pathname === "/manuals") { response.setHeader("content-type", "text/html; charset=utf-8"); response.end("<!doctype html><title>manuals</title>"); return; }
    if (url.pathname === "/api/onboarding/bootstrap" && request.method === "POST") { bootstrapCalls += 1; json(200, { status: "ready", workspaceId: "11111111-1111-4111-8111-111111111111" }); return; }
    if (url.pathname === "/api/onboarding/claim-intents" && request.method === "POST") { claimIntentCalls += 1; json(200, { claimIntentId }); return; }
    if (url.pathname === `/api/onboarding/claims/${claimIntentId}` && request.method === "POST") { claimCalls += 1; json(200, { status: "claimed", manualId: "manual-share" }); return; }
    if (url.pathname.includes("/share-links") && request.method === "POST") { sharePosts += 1; json(500, { message: "unexpected share issue" }); return; }
    response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  let context;
  try {
    context = await chromium.launchPersistentContext("", { channel, headless: true });
    const page = await context.newPage();
    await page.addInitScript(({ handoffId: id, operationId: op, claimIntentId: intent, draftFingerprint: fingerprint }) => {
      globalThis.chrome = { runtime: { sendMessage: async (_extensionId, message) => {
        if (message.type === "handoff.begin") return { ok: true, status: "active", operationId: op, expiresAt: new Date(Date.now() + 60_000).toISOString() };
        if (message.type === "handoff.recovery") return { ok: false, error: "RECOVERY_NOT_FOUND" };
        if (message.type === "handoff.prepare") return { ok: true, draft: { title: "共有対象", description: "説明", steps: [{ title: "手順", instruction: "操作" }] }, assets: [], draftFingerprint: fingerprint };
        if (message.type === "handoff.finalize-pending") return { ok: true, status: "finalize-pending", operationId: op, claimIntentId: intent, draftFingerprint: fingerprint };
        if (message.type === "handoff.completed") return { ok: true, status: "completed" };
        throw new Error("unexpected message: " + message.type);
      } } };
      globalThis.__shareHandoff = id;
    }, { handoffId, operationId, claimIntentId, draftFingerprint });
    await page.goto(`${baseUrl}/onboarding/continue#handoff=${handoffId}&extensionId=${extensionId}&action=share`);
    await page.getByRole("button", { name: "保存先を準備する" }).click();
    await page.locator("#save-summary").waitFor();
    assert.match(await page.locator("#save-access").innerText(), /メンバーも、保存した原稿を閲覧できます/u);
    assert.match(await page.locator("#save-link-note").innerText(), /リンクは保存後に「共有設定」で作成します/u);
    assert.equal(claimIntentCalls + claimCalls + sharePosts, 0);
    await page.getByRole("button", { name: "この内容で保存する" }).click();
    await page.getByRole("button", { name: "共有設定を開く" }).waitFor({ timeout: 3_000 });
    assert.equal(bootstrapCalls, 1);
    assert.equal(claimIntentCalls, 1);
    assert.equal(claimCalls, 1);
    await page.getByRole("button", { name: "共有設定を開く" }).click();
    await page.waitForURL("**/manuals?shareManualId=manual-share");
    assert.equal(new URL(page.url()).searchParams.get("shareManualId"), "manual-share");
    assert.equal(sharePosts, 0);
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

async function verifySavedDestination(page, button, ref, messages) {
  const { workspaceId, manualId, revisionId, updatedAt, contentVersion } = ref;
  const manual = { id: manualId, title: "予約の確認", currentDraftRevisionId: revisionId, workspaceId };
  const other = { ...manual, id: revisionId, title: "別の手順書" };
  const requests = [];
  const list = "/api/workspaces/" + workspaceId + "/manuals";
  let present = true;
  await page.route("https://manual.test/**", route => {
    const request = route.request();
    const { pathname, search } = new URL(request.url());
    if (request.method() !== "GET" || search) { requests.push("unexpected request"); return route.abort(); }
    const send = (body, contentType) => route.fulfill({ body, contentType });
    if (pathname === "/manuals") return send(renderCloudManualsPage({ workspaceId }), "text/html");
    if (pathname === "/assets/cloud-manual.js") return send(CLOUD_MANUAL_JS, "application/javascript");
    if (pathname === "/assets/editor-tools.js") return send(EDITOR_TOOLS_JS, "application/javascript");
    if (pathname === "/assets/cloud-manual.css") return send(CLOUD_MANUAL_CSS, "text/css");
    if (pathname.startsWith("/s/assets/brand/") || pathname === "/favicon.ico") return route.fulfill({ status: 204 });
    requests.push(pathname);
    if (pathname === list) return route.fulfill({ json: { manuals: present ? [other, manual] : [other] } });
    if (pathname === list + "/" + manualId) return route.fulfill({ json: {
      manual, draft: { id: revisionId, title: manual.title, updatedAt, contentVersion },
      steps: [{ id: "example", position: 1, instruction: "予約時刻を確認します。" }], permissions: { canEdit: true }
    } });
    return route.fulfill({ json: {} });
  });
  const sameTab = page.url().split("/onboarding/")[0] + "/manuals";
  const before = messages.length;
  await button.click();
  await page.locator("#cloud-detail .manual-title").waitFor();
  assert.equal(await page.locator("#cloud-detail .manual-title").count(), 1, "the clicked manual is already open");
  assert.equal(await page.locator("#cloud-detail .manual-title").inputValue(), manual.title);
  assert.equal(page.url(), sameTab);
  assert.deepEqual(requests.slice(0, 2), [list, list + "/" + manualId]);
  assert.equal(requests.some(path => path.includes(revisionId) || path === "unexpected request"), false);
  assert.equal(messages.length, before, "opening the result cannot repeat the transfer");

  for (const scenario of ["reload", "archived", "changed workspace", "incomplete"]) {
    requests.length = 0;
    if (scenario === "reload") await page.reload();
    else {
      present = scenario !== "archived";
      await page.evaluate(({ scenario, workspaceId }) => {
        const key = "meccha-manual:onboarding-operation";
        const state = JSON.parse(sessionStorage.getItem(key));
        const entry = state.entries.find(e => e.handoffId === state.activeHandoffId);
        if (scenario === "changed workspace") entry.cloudRef.workspaceId = entry.cloudRef.revisionId;
        if (scenario === "incomplete") { entry.cloudRef.workspaceId = workspaceId; entry.claimStatus = "completion-pending"; }
        sessionStorage.setItem(key, JSON.stringify(state));
      }, { scenario, workspaceId });
      await page.goto("about:blank");
      await page.goto(sameTab + "#saved");
    }
    await page.locator("#cloud-list button").first().waitFor();
    assert.deepEqual(requests, [list], "no automatic detail for " + scenario);
    if (scenario !== "reload") assert.match(await page.locator("#cloud-message").innerText(), /保存した手順書が見つかりません/);
    assert.equal(page.url(), sameTab);
    assert.equal(await page.locator(".manual-title").count(), 0);
  }
}

async function verifyEndedReceipt(page, destination, isOffice, messages, calls) {
  // Exercise the real receipt in the existing tab. Do not manufacture another
  // launch or change the stored deadline to make the previous one work.
  const key = "meccha-manual:onboarding-operation";
  const snapshot = () => page.evaluate(key => JSON.parse(sessionStorage.getItem(key)).entries[0], key);
  const entry = await snapshot();
  const original = new Date();
  const count = [messages.length, calls.length];
  const button = page.locator("#bootstrap");
  assert.equal(entry.claimStatus, "completed");
  const list = new URL("/manuals", destination).href;
  await page.route(list, route => route.fulfill({ contentType: "text/html", body: "一覧" }), { times: 1 });
  await page.clock.setFixedTime(new Date(Date.parse(entry.recoveryExpiresAt) + 1_000));
  await button.click();
  assert.equal(await button.innerText(), "手順書の一覧を開く", "the completed page can also expire while open");
  await page.reload();
  assert.equal(await button.innerText(), "手順書の一覧を開く");
  assert.match(await page.locator("#status").innerText(), isOffice ? /ダウンロード一覧/ : /保存に使ったアカウント/);
  const after = await snapshot();
  assert.equal(after.recoveryExpiresAt, entry.recoveryExpiresAt);
  assert.equal(after.claimStatus, "completed");
  await button.click();
  assert.equal(page.url(), list, "no stale share, automatic output or detail link");
  assert.deepEqual([messages.length, calls.length], count, "no expired transfer or recovery");
  await page.clock.setFixedTime(original);
  await page.goto(destination);
}

test("pending saves resume the same authenticated status check, including Office in a replacement tab", { timeout: 75_000 }, async (t) => {
  const origin = "https://manual.test", destination = origin + "/onboarding/continue";
  const handoffId = "H".repeat(43), extensionId = "a".repeat(32), launchId = "L".repeat(43);
  const operationId = "O".repeat(43), draftFingerprint = "d".repeat(64);
  const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const claimIntentId = id(1), manualId = id(2);
  const cloudRef = { workspaceId: id(3), manualId, revisionId: id(4), updatedAt: new Date().toISOString(), contentVersion: "a".repeat(32) };
  const browser = await chromium.launch({ channel: "chromium", headless: true });
  try {
    for (const [action, officeFormat, status, protocol, webReceipt] of [
      ["save", undefined, "finalize-pending", 2],
      ["share", undefined, "finalize-pending", 1],
      ["save", undefined, "completion-pending", 1],
      ["share", undefined, "completion-pending", 2],
      ["office", "docx", "finalize-pending", 2],
      ["office", "pptx", "completion-pending", 2],
      ["office", "docx", "completion-pending", 1],
      ["office", "pptx", "finalize-pending", 2, true]
    ]) await t.test([officeFormat || action, webReceipt ? "cached receipt" : status, "v" + protocol].join(" "), async () => {
      const page = await browser.newPage({ locale: "ja-JP" });
      page.setDefaultTimeout(8_000);
      const expiresAt = new Date(Date.now() + 120_000).toISOString();
      const identity = { operationId, claimIntentId, draftFingerprint };
      const hash = new URLSearchParams({ handoff: handoffId, extensionId, launchId, action, ...identity,
        ...(officeFormat && { officeFormat }), ...(protocol === 2 && { claimProtocol: "2" }) });
      const messages = [], calls = [], failures = [];
      let response = 401, receipt = { status: "completed", manualId, cloudRef };
      const completions = () => messages.filter(message => message.type === "handoff.completed");
      try {
        page.on("download", () => failures.push("browser download"));
        page.on("pageerror", error => failures.push(error.message));
        await page.exposeFunction("sendToExtension", (recipient, message) => {
          messages.push(message);
          if (recipient !== extensionId || message.schema !== "meccha-manual/cloud-claim-v" + protocol ||
              message.handoffId !== handoffId || (message.type !== "handoff.office-return" && message.action !== action) || message.officeFormat !== officeFormat ||
              ((officeFormat || message.type === "handoff.page-ready") && message.launchId !== launchId)) failures.push("wrong handoff");
          switch (message.type) {
            case "handoff.page-ready": return { ok: true, status: "ready", expiresAt, extensionId, draftFingerprint, officeFormat };
            case "handoff.office-return": return { ok: true };
            case "handoff.recovery": return { ok: true, status, ...identity, expiresAt, ...(status === "completion-pending" && { manualId }) };
            case "handoff.begin": return { ok: true, status: "active", operationId, expiresAt };
            case "handoff.completed": return message.cloudRef?.manualId === manualId
              ? { ok: true, status: "completed" } : { ok: false, error: "RECOVERY_IDENTITY_REQUIRED" };
            default: failures.push(message.type); return { ok: false };
          }
        });
        await page.addInitScript(() => { globalThis.chrome = { runtime: { sendMessage: (...args) => globalThis.sendToExtension(...args) } }; });
        await page.route("**/*", route => {
          const request = route.request();
          const url = new URL(request.url());
          if (url.origin !== origin || request.method() !== "GET") { failures.push("unexpected request"); return route.abort(); }
          if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: '<p id="synthetic-login">ログイン</p>' });
          if (url.pathname === "/onboarding/continue") return route.fulfill({ contentType: "text/html", body: renderOnboardingContinuePage({ bootstrapEnabled: true }) });
          if (url.pathname === "/assets/onboarding.js") return route.fulfill({ contentType: "application/javascript", body: ONBOARDING_JS });
          if (url.pathname === "/assets/onboarding.css") return route.fulfill({ contentType: "text/css", body: ONBOARDING_CSS });
          if (url.pathname.startsWith("/api/")) {
            calls.push(url.pathname + url.search);
            return route.fulfill({ status: response, json: response === 200 ? receipt : {} });
          }
          return route.fulfill({ status: 204 });
        });
        await page.goto(destination + "#" + hash);
        const button = page.locator("#bootstrap");
        const notice = page.locator("#status");
        await button.click();
        await page.locator("#synthetic-login, #status.error, #status.success").waitFor();
        assert.equal(calls.length, 1, "recovery requires an authenticated receipt");
        assert.equal(completions().length, 0);
        assert.equal(page.url(), origin + "/?return=%2Fonboarding%2Fcontinue", "401 resumes login in this tab without draft or operation data in the URL");
        // The Web tab may have persisted the successful POST just before
        // notifying the extension failed. Its older state must not reopen a write.
        if (webReceipt) await page.evaluate(ref => {
          const key = "meccha-manual:onboarding-operation";
          const state = JSON.parse(sessionStorage.getItem(key));
          Object.assign(state.entries[0], { claimStatus: "completion-pending", workspaceId: ref.workspaceId, manualId: ref.manualId, cloudRef: ref });
          sessionStorage.setItem(key, JSON.stringify(state));
        }, cloudRef);
        await page.goto(destination);
        assert.equal(page.url(), destination);
        // The 403 and 404 produce identical guidance. Wait for each new GET
        // before reading it, so a previous error cannot advance the fixture.
        const statusUrl = origin + "/api/onboarding/claims/" + claimIntentId + "?operationId=" + operationId;
        async function checkStatus(expected, click = () => button.click()) {
          const [reply] = await Promise.all([page.waitForResponse(statusUrl), click()]);
          assert.equal(reply.request().method(), "GET");
          assert.equal(reply.status(), expected);
        }
        for (const code of [403, 404]) {
          response = code;
          if (code === 403) await checkStatus(code);
          else await checkStatus(code, async () => {
            // Read before the extension can answer, even with a fast test browser.
            const pending = await button.evaluate(control => {
              control.click();
              const status = document.getElementById("status");
              return [control.disabled, control.textContent, status.classList.contains("error"), status.textContent];
            });
            assert.deepEqual(pending, [true, "確認中…", false, "保存状況を確認しています。"]);
          });
          await notice.filter({ hasText: "前回と同じアカウント" }).waitFor();
          assert.equal(completions().length, 0);
        }
        response = 200;
        const invalid = status === "completion-pending" || webReceipt ? [
          { status: "pending" },
          { status: "completed", manualId },
          { status: "completed", manualId: id(8), cloudRef: { ...cloudRef, manualId: id(8) } }
        ] : [];
        if (webReceipt) invalid.push({ status: "completed", manualId, cloudRef: { ...cloudRef, revisionId: id(9) } });
        for (const value of invalid) {
          receipt = value;
          await checkStatus(200);
          await page.locator("#status.error").waitFor();
          assert.equal(completions().length, 0, "a different or incomplete claim cannot replace the original receipt");
          assert.deepEqual(failures, [], "a completion record cannot become permission to prepare a new write");
        }
        receipt = { status: "completed", manualId, cloudRef };
        await checkStatus(200, () => button.evaluate(element => { element.click(); element.click(); }));
        await page.locator("#status.success").waitFor();
        assert.equal(completions().length, 1);
        assert.deepEqual(completions()[0].cloudRef, cloudRef);
        for (const [key, value] of Object.entries(identity)) assert.equal(completions()[0][key], value);
        assert.equal(await button.innerText(), officeFormat ? "編集画面を開く" : action === "share" ? "共有設定を開く" : "保存した手順書を開く");
        assert.deepEqual(calls, Array(4 + invalid.length).fill("/api/onboarding/claims/" + claimIntentId + "?operationId=" + operationId));
        assert.equal(await page.locator("h1").innerText(), "手順書を保存しました");
        assert.equal(await page.locator(".prep:visible, .flow:visible, .boundary:visible, .intro:visible").count(), 0);
        if (protocol === 2 && !webReceipt) await verifyEndedReceipt(page, destination, officeFormat, messages, calls);
        if (action === "share") {
          await page.reload();
          assert.match(await notice.innerText(), /この保存操作では共有リンクを発行していません/);
          assert.doesNotMatch(await notice.innerText(), /まだ共有されていません/);
          assert.equal(await button.innerText(), "共有設定を開く");
          assert.equal(calls.length, 4 + invalid.length);
        }
        assert.deepEqual(failures, []);
        if (action === "save") {
          if (protocol === 2) await page.reload();
          assert.equal(await button.innerText(), "保存した手順書を開く");
          assert.equal(calls.length, 4 + invalid.length);
          await verifySavedDestination(page, button, cloudRef, messages);
        }
        if (officeFormat) {
          if (webReceipt) {
            await page.reload();
            assert.equal(page.url(), destination);
            assert.equal(await button.innerText(), "編集画面を開く");
            assert.equal(await page.locator("h1").innerText(), "手順書を保存しました");
            assert.equal(await page.locator(".eyebrow").innerText(), "PowerPoint 出力");
            assert.match(await notice.innerText(), /ダウンロード一覧/);
          }
          const before = messages.length;
          await button.click();
          await notice.filter({ hasText: "編集画面を開きました" }).waitFor();
          assert.deepEqual(failures, [], "return to the original extension after the URL has been cleared");
          assert.deepEqual(messages.slice(before).map(message => message.type), ["handoff.office-return"]);
          assert.equal(calls.length, 4 + invalid.length);
        }
      } finally { await page.close(); }
    });
  } finally { await browser.close(); }
});

test("PDF returns once to the confirmed cloud revision and fails closed on missing media or a changed revision", { timeout: 90_000 }, async () => {
  const origin = "https://manual.test";
  const handoffId = "H".repeat(43), launchId = "L".repeat(43), extensionId = "a".repeat(32);
  const operationId = "O".repeat(43), draftFingerprint = "1".repeat(64);
  const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const workspaceId = id(1), manualId = id(2), revisionId = id(3), claimIntentId = id(4), assetId = id(5), logoId = id(6);
  const cloudRef = { workspaceId, manualId, revisionId, updatedAt: new Date().toISOString(), contentVersion: "b".repeat(32) };
  const api = "/api/workspaces/" + workspaceId;
  const returnUrl = origin + "/onboarding/continue";
  const handoff = returnUrl + "#handoff=" + handoffId + "&extensionId=" + extensionId;
  const launched = handoff + "&launchId=" + launchId;
  const destination = launched + "&action=export_pdf";
  const privateText = "SYNTHETIC_PRIVATE_BOOKING";
  const link = "https://help.example.test/workflow?lang=ja#confirm";
  const draft = { title: "合成の予約操作ガイド", description: "研修用", branding: { themeColor: "#08645f", hasLogo: true }, steps: [
    { type: "action", title: "予定表を開く", instruction: "日付を選びます。", url: link, screenshotId: "image" },
    { type: "action", title: "確認する", instruction: "https://private.example.test/" + privateText },
    { type: "action", title: "予約を保存する", instruction: "保存を押します。" }
  ] };
  const manual = { id: manualId, title: draft.title, currentDraftRevisionId: revisionId, isSample: false };
  const messages = [], requests = [], errors = [], downloads = [];
  const browser = await chromium.launch({ channel: "chromium", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 800 }, locale: "ja-JP" });
    page.setDefaultTimeout(6000);
    page.on("pageerror", error => errors.push(error.message));
    page.on("download", item => downloads.push(item.suggestedFilename()));
    const png64 = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 160; canvas.height = 64;
      const context = canvas.getContext("2d");
      context.fillStyle = "#08645f"; context.fillRect(0, 0, 160, 64);
      return canvas.toDataURL().split(",")[1];
    });
    const png = Buffer.from(png64, "base64");
    let fault = "", saved = false, textOnly = false;
    await page.exposeFunction("testPdfHandoff", (recipient, message) => {
      messages.push({ recipient, ...message });
      const expiresAt = new Date(Date.now() + (fault === "expired" ? -1_000 : 120_000)).toISOString();
      switch (message.type) {
        case "handoff.page-ready": return { ok: true, status: "ready", draftFingerprint, extensionId, expiresAt };
        case "handoff.begin": return { ok: true, status: "active", operationId, expiresAt };
        case "handoff.recovery": return saved && (fault === "new-tab" || fault === "new-tab-login")
          ? { ok: true, status: "completion-pending", operationId, claimIntentId, draftFingerprint, manualId, expiresAt }
          : saved
          ? { ok: true, status: "finalize-pending", operationId, claimIntentId, draftFingerprint, expiresAt }
          : { ok: false, error: "RECOVERY_NOT_FOUND" };
        case "handoff.prepare": return textOnly
          ? { ok: true, draft: { ...draft, steps: draft.steps.slice(1), branding: undefined }, assets: [], draftFingerprint }
          : { ok: true, draft, assets: [{ screenshotId: "image", assetSlot: 0 }], draftFingerprint };
        case "handoff.asset.start": case "handoff.logo.start":
          return { ok: true, totalChunks: 1, byteLength: png.length, contentType: "image/png", sha256: "a".repeat(64) };
        case "handoff.asset.chunk": case "handoff.logo.chunk": return { ok: true, sequence: 0, chunk: png64 };
        case "handoff.finalize-pending": return { ok: true, status: "finalize-pending", operationId, claimIntentId, draftFingerprint };
        case "handoff.completed": return fault === "extension" ? { ok: false } : { ok: true, status: "completed" };
        default: errors.push(message.type); return { ok: false };
      }
    });
    await page.addInitScript(() => {
      globalThis.chrome = { runtime: { sendMessage: (...args) => globalThis.testPdfHandoff(...args) } };
      globalThis.printCalls = 0; globalThis.print = () => { globalThis.printCalls += 1; };
    });
    await page.route("**/*", async route => {
      const request = route.request();
      const { origin: requestOrigin, pathname, search } = new URL(request.url());
      if (requestOrigin !== origin) { errors.push("unexpected external request"); return route.abort(); }
      requests.push([request.method(), pathname, search]);
      const send = (body, contentType = "application/json", status = 200) => route.fulfill({
        status, contentType, headers: { "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; connect-src 'self'; script-src 'self'; style-src 'self'" },
        body: contentType === "application/json" ? JSON.stringify(body) : body
      });
      if (pathname === "/") return send("<!doctype html><title>Login</title>", "text/html");
      if (pathname === "/onboarding/continue") return send(renderOnboardingContinuePage({ bootstrapEnabled: true }), "text/html");
      if (pathname === "/assets/onboarding.js") return send(ONBOARDING_JS, "application/javascript");
      if (pathname === "/assets/onboarding.css") return send(ONBOARDING_CSS, "text/css");
      if (pathname === "/manuals" || pathname === "/sample") return send(renderCloudManualsPage({ workspaceId, mode: pathname === "/sample" ? "sample" : "cloud" }), "text/html");
      if (pathname === "/assets/cloud-manual.css" || pathname === "/assets/manual-sample.css") return send(CLOUD_MANUAL_CSS, "text/css");
      if (pathname === "/assets/cloud-manual.js" || pathname === "/assets/manual-sample.js") return send(CLOUD_MANUAL_JS, "application/javascript");
      if (pathname === "/assets/editor-tools.js") return send(EDITOR_TOOLS_JS, "application/javascript");
      if (pathname === "/api/onboarding/bootstrap") return fault === "login" ? send({}, "application/json", 401) : send({ status: "ready", workspaceId });
      if (pathname === "/api/onboarding/claim-intents") return send({ claimIntentId });
      if (pathname === "/api/onboarding/claim-intents/" + claimIntentId + "/assets/0") return send({ status: "staged" });
      if (pathname === "/api/onboarding/claim-intents/" + claimIntentId + "/branding/logo") return send({ status: "ready", logoId });
      if (pathname === "/api/onboarding/claims/" + claimIntentId) {
        if (request.method() === "POST") {
          saved = true;
          if (fault === "lost-response") return route.abort();
          return send({ status: "claimed", manualId, cloudRef: fault === "bad-ref" ? null :
            fault === "other-destination" ? { ...cloudRef, workspaceId: id(7) } : cloudRef });
        }
        if (!saved || search !== "?operationId=" + operationId) return send({}, "application/json", 403);
        if (fault === "receipt-denied" || fault === "new-tab-login") return send({}, "application/json", 401);
        return send({ status: "completed", manualId, cloudRef: fault === "receipt" ? { ...cloudRef, revisionId: id(9) } : cloudRef });
      }
      if (pathname === api + "/manuals") return fault === "list-denied" ? send({}, "application/json", 403) : send({ manuals: [manual] });
      if (pathname === api + "/manuals/" + manualId) {
        if (fault === "logout") return send({}, "application/json", 401);
        if (fault === "offline") return route.abort();
        const steps = draft.steps.map((step, index) => ({ id: id(10 + index), position: index + 1, type: step.type, title: step.title, instruction: step.instruction,
          url: index === 0 ? step.url : index === 1 ? "javascript:alert(1)" : "https://username:password@private.example.test/",
          assetId: index === 0 && fault !== "omitted-image" ? assetId : null,
          assetUrl: index === 0 && fault !== "omitted-image" ? api + "/assets/" + (fault === "wrong-image" ? id(8) : assetId) : null, annotations: [] }));
        return send({ manual: { ...manual, isSample: fault === "sample", workspaceId: fault === "other-workspace" ? id(7) : workspaceId },
          draft: { id: revisionId, state: "draft", title: fault === "changed" ? "更新後の研修用ガイド" : draft.title, description: draft.description, updatedAt: cloudRef.updatedAt,
            contentVersion: fault === "changed" ? "e".repeat(32) : cloudRef.contentVersion },
          steps: textOnly ? steps.slice(1) : steps,
          branding: textOnly ? { logoId: null, logoUrl: null } : { logoId, logoUrl: api + "/branding/logos/" + (fault === "wrong-logo" ? id(7) : logoId) },
          permissions: { canEdit: true } });
      }
      if (pathname === api + "/assets/" + assetId) return send(fault === "bad-image" ? Buffer.from("broken") : png, "image/png", fault === "image-denied" ? 403 : 200);
      if (pathname === api + "/branding/logos/" + logoId) return send(fault === "bad-logo" ? Buffer.from("broken") : png, "image/png", fault === "logo-denied" ? 401 : 200);
      if (pathname.endsWith("/share-links") && request.method() === "GET") return send({ share: null });
      if (pathname.startsWith("/api/")) errors.push(pathname);
      return send(png, "image/png");
    });
    const preview = page.locator(".manual-print-preview");
    const ready = page.locator('.manual-print-preview[data-print-ready="true"]');
    const print = page.getByRole("button", { name: "PDF / 印刷", exact: true });
    const begin = page.locator("#bootstrap");
    const confirm = page.locator("#save-confirm");
    const prepare = async (nextFault = "") => {
      fault = nextFault; saved = false;
      await page.goto(origin + "/");
      await page.evaluate(() => sessionStorage.clear());
      await page.goto(destination);
      await begin.click();
    };
    const resetAndSubmit = async nextFault => { await prepare(nextFault); await confirm.click(); };
    const printCalls = () => page.evaluate(() => globalThis.printCalls);
    for (const invalid of [
      handoff + "&action=export_pdf",
      destination + "&officeFormat=docx", destination + "&requestedOfficeFormat=pptx",
      destination + "&requestedAction=save", destination + "&requestedAction=share",
      destination + "&requestedAction=office&requestedOfficeFormat=docx",
      launched + "&action=save&requestedAction=export_pdf", launched + "&action=share&requestedAction=export_pdf",
      launched + "&action=office&officeFormat=docx&requestedAction=export_pdf", destination + "&title=" + privateText
    ]) {
      await page.goto(origin + "/");
      await page.goto(invalid);
      assert.equal(await begin.isDisabled(), true, invalid);
      assert.equal(page.url(), returnUrl);
      assert.equal(await page.evaluate(() => sessionStorage.length), 0);
    }
    assert.equal(messages.length, 0);
    assert.equal(requests.some(([, path]) => path.startsWith("/api/")), false);
    await prepare("expired");
    await page.locator("#status.error").waitFor();
    assert.equal(saved, false);
    assert.equal(await confirm.isVisible(), false);
    await prepare();
    await page.locator("#save-cancel").click();
    assert.equal(saved, false);
    assert.equal(await preview.count(), 0);
    await prepare("login");
    await page.waitForURL(url => url.pathname === "/" && url.searchParams.get("return") === "/onboarding/continue");
    fault = "";
    await page.goto(returnUrl);
    assert.equal(page.url(), returnUrl);
    await begin.click();
    await confirm.waitFor();
    assert.match(await page.locator("#save-purpose").innerText(), /PDFに保存/u);
    assert.match(await page.locator("#save-access").innerText(), /メンバーも、保存した原稿を閲覧できます/u);
    assert.match(await page.locator("#save-link-note").innerText(), /保存だけでは共有リンクは作成されません/u);
    assert.equal(requests.some(([, path]) => path.startsWith("/api/onboarding/claim")), false, "no transfer before explicit confirmation");
    assert.equal(await page.evaluate(() => JSON.stringify(sessionStorage).includes("SYNTHETIC_PRIVATE_BOOKING")), false);
    await confirm.click();
    await ready.waitFor();
    assert.equal(page.url(), origin + "/manuals");
    assert.equal(await printCalls(), 0);
    assert.equal(await preview.locator(".manual-print-step").count(), 3);
    assert.equal(await preview.locator("img").count(), 2);
    assert.equal(await preview.locator("a").count(), 1, "only the explicit canonical URL is clickable");
    assert.equal(await preview.locator("a").getAttribute("href"), link);
    assert.equal(await preview.locator("a").getAttribute("rel"), "noopener noreferrer");
    assert.equal(await preview.locator("a").getAttribute("referrerpolicy"), "no-referrer");
    assert.ok(await preview.evaluate(element => element.scrollWidth <= element.clientWidth + 1));
    const storage = await page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }));
    assert.doesNotMatch(storage, /合成の予約操作ガイド|SYNTHETIC_PRIVATE_BOOKING|private\.example|help\.example|pdfRequestedAt|pdfImageMap|pdfLogoId|product-login-return|data:image/u);
    assert.ok(messages.every(message => message.recipient === extensionId && message.handoffId === handoffId && message.launchId === launchId &&
      message.action === "export_pdf" && !Object.hasOwn(message, "officeFormat")));
    assert.equal(messages.filter(message => message.type === "handoff.completed").length, 1);
    assert.deepEqual(messages.find(message => message.type === "handoff.completed").cloudRef, cloudRef);
    await page.keyboard.press("Tab");
    assert.equal(await print.evaluate(node => document.activeElement === node), true);
    await page.keyboard.press("Tab");
    assert.equal(await preview.locator("a").evaluate(node => document.activeElement === node), true);
    const pdf = await page.pdf({ format: "A4" });
    const annotations = pdf.toString("latin1").match(/\/URI\s*\([^)]+\)/g) ?? [];
    assert.deepEqual(annotations, ["/URI (" + link + ")"]);
    await print.click();
    await page.waitForFunction(() => globalThis.printCalls === 1);
    fault = "changed";
    await print.click();
    await preview.locator(".cloud-image-error").waitFor();
    assert.equal(await printCalls(), 1);
    assert.equal(await print.isDisabled(), true);
    assert.equal(await preview.locator(".manual-print-document").isHidden(), true);
    await page.reload();
    await page.locator(".cloud-list-button").waitFor();
    assert.equal(await preview.count(), 0);
    assert.equal(await printCalls(), 0);
    await page.goto(origin + "/");
    await page.goto(origin + "/manuals#export_pdf");
    await page.locator(".cloud-list-button").waitFor();
    assert.equal(await preview.count(), 0, "consumed claims cannot replay from a fragment");
    await page.goto(origin + "/sample#export_pdf");
    await page.locator(".cloud-step").first().waitFor();
    assert.equal(await preview.count(), 0);
    for (const blocked of ["bad-ref", "extension", "other-destination"]) {
      await resetAndSubmit(blocked);
      await page.locator("#status.error").waitFor();
      assert.equal(page.url(), returnUrl);
      assert.equal(await preview.count(), 0);
    }
    for (const mismatch of ["receipt", "sample", "changed", "omitted-image", "wrong-image", "wrong-logo", "other-workspace"]) {
      await resetAndSubmit(mismatch);
      await page.locator("#cloud-message").filter({ hasText: "保存した版を確認できない" }).waitFor();
      assert.equal(await preview.count(), 0, mismatch);
      assert.equal(await printCalls(), 0);
    }
    for (const failedMedia of ["bad-logo", "bad-image"]) {
      await resetAndSubmit(failedMedia);
      await preview.locator(".cloud-image-error").waitFor();
      assert.equal(await print.isDisabled(), true, failedMedia);
      assert.equal(await preview.locator(".manual-print-document").isHidden(), true);
      assert.equal(await printCalls(), 0);
    }
    const assertSessionClosed = async () => {
      await page.locator("#cloud-message").filter({ hasText: "ログイン状態を確認" }).waitFor();
      assert.equal(await page.locator(".manual-editor,.manual-print-preview,[data-manual-print]").count(), 0);
      assert.equal(await printCalls(), 0, "logging out cannot expose a cached PDF via the regular print button");
    };
    for (const unavailable of ["receipt-denied", "list-denied", "logout", "logo-denied", "image-denied"]) {
      await resetAndSubmit(unavailable);
      await assertSessionClosed();
    }
    await resetAndSubmit("lost-response");
    await page.locator("#status.error").waitFor();
    const writes = () => requests.filter(([method, path]) => method === "POST" && path.startsWith("/api/onboarding/claims/")).length;
    const before = writes();
    await begin.click();
    await ready.waitFor();
    assert.equal(writes(), before, "a lost response reconciles with a read only");
    assert.equal(await printCalls(), 0);
    for (const missing of [undefined, 100]) {
      await resetAndSubmit("lost-response");
      await page.locator("#status.error").waitFor();
      await page.evaluate(value => {
        const key = "meccha-manual:onboarding-operation";
        const state = JSON.parse(sessionStorage.getItem(key));
        state.entries[0].pdfImageMap = value;
        sessionStorage.setItem(key, JSON.stringify(state));
      }, missing);
      const attempts = writes();
      await begin.click();
      await page.getByRole("button", { name: "手順書の一覧を開く" }).waitFor();
      assert.equal(writes(), attempts);
      assert.equal(await preview.count(), 0, "missing image evidence must not resume automatically");
    }
    // The extension retains the completion identity if persisting the local
    // receipt fails. A replacement tab does not have the original cloudRef.
    fault = "new-tab-login";
    saved = true;
    await page.goto(origin + "/");
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(destination + "&operationId=" + operationId + "&claimIntentId=" + claimIntentId + "&draftFingerprint=" + draftFingerprint);
    const beforeRecovery = writes();
    const beforeCompleted = messages.filter(message => message.type === "handoff.completed").length;
    await begin.click();
    await page.waitForURL(url => url.pathname === "/" && url.searchParams.get("return") === "/onboarding/continue");
    assert.equal(writes(), beforeRecovery);
    fault = "new-tab";
    await page.goto(returnUrl);
    await begin.click();
    await page.getByRole("button", { name: "手順書の一覧を開く" }).waitFor();
    assert.equal(writes(), beforeRecovery);
    assert.equal(messages.filter(message => message.type === "handoff.completed").length, beforeCompleted + 1);
    assert.deepEqual(messages.filter(message => message.type === "handoff.completed").at(-1).cloudRef, cloudRef);
    assert.equal(await preview.count(), 0);
    textOnly = true;
    await resetAndSubmit("");
    await ready.waitFor();
    assert.equal(await preview.locator("img").count(), 0);
    fault = "logout";
    await print.click();
    await assertSessionClosed();
    const openFromEditor = async () => {
      await page.locator(".manual-mobile-actions button:nth-child(2)").click();
      await page.locator("[data-manual-print]").click();
    };
    for (const failedCheck of ["offline", "other-workspace", "changed"]) {
      await resetAndSubmit("");
      await ready.waitFor();
      fault = failedCheck;
      await print.click();
      await preview.locator(".cloud-image-error").waitFor();
      assert.equal(await print.isDisabled(), true);
      assert.equal(await printCalls(), 0);
      await page.keyboard.press("Escape");
      await page.locator(".cloud-list-button").waitFor();
      assert.equal(await page.locator(".manual-editor,[data-manual-print]").count(), 0, "a failed recheck discards the stale editor");
      fault = "changed";
      await page.locator(".cloud-list-button").click();
      await openFromEditor();
      await ready.waitFor();
      assert.equal(await preview.locator("h1").innerText(), "更新後の研修用ガイド");
      await print.click();
      await page.waitForFunction(() => globalThis.printCalls === 1);
    }
    await resetAndSubmit("");
    await ready.waitFor();
    await page.keyboard.press("Escape");
    fault = "logout";
    await openFromEditor();
    await assertSessionClosed();
    assert.deepEqual(downloads, []);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
