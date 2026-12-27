import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { generateKeyPairSync } from "node:crypto";
import { readFile, rm, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { resolve, join, relative, sep, basename } from "node:path";
import test from "node:test";
import { chromium } from "./support/test-browser.mjs";
import { exportJWK, SignJWT } from "jose";
import { fingerprintDraft, handoffReadyStorageKey, handoffStorageKey } from "../apps/extension/editor/handoff.js";
import { ONBOARDING_CSS, ONBOARDING_JS, renderOnboardingContinuePage } from "../apps/worker/src/onboarding-assets.ts";
import cloudWorker from "../apps/worker/src/index.ts";

const STAGING_ORIGIN = "https://meccha-manual-staging.meccha-iiyatsu.com";
const ACCESS_ISSUER = "https://access.example.invalid";
const ACCESS_AUDIENCE = "meccha-manual-staging";
const ACCESS_JWKS_URL = `${ACCESS_ISSUER}/.well-known/jwks.json`;
const extensionRoot = resolve(fileURLToPath(new URL("../apps/extension/", import.meta.url)));
const migrations = [
  "0001_d1_identity_workspace.sql", "0002_d1_personal_workspace.sql", "0003_d1_onboarding_bootstrap.sql",
  "0004_d1_cloud_manual_claim.sql", "0005_d1_share_links.sql", "0006_d1_manual_editor_branding.sql", "0007_d1_retained_save_recovery.sql"
];

class LocalStatement {
  constructor(database, sql, values = []) { this.database = database; this.sql = sql; this.values = values; }
  bind(...values) { return new LocalStatement(this.database, this.sql, values); }
  async run() { if (/^\s*SELECT changes\(\) AS direct_changes\s*$/iu.test(this.sql)) return { success: true, results: [this.database.prepare(this.sql).get(...this.values)] }; const result = this.database.prepare(this.sql).run(...this.values); return { success: true, meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } }; }
  async first() { return this.database.prepare(this.sql).get(...this.values) ?? null; }
  async all() { return { success: true, results: this.database.prepare(this.sql).all(...this.values) }; }
}

class LocalD1 {
  constructor(database) { this.database = database; this.tail = Promise.resolve(); }
  prepare(sql) { return new LocalStatement(this.database, sql); }
  batch(statements) {
    const task = this.tail.then(async () => {
      this.database.exec("BEGIN IMMEDIATE");
      try { const result = []; for (const statement of statements) result.push(await statement.run()); this.database.exec("COMMIT"); return result; }
      catch (error) { this.database.exec("ROLLBACK"); throw error; }
    });
    this.tail = task.catch(() => undefined);
    return task;
  }
}

class MemoryR2 {
  constructor() { this.objects = new Map(); }
  async put(key, body, options = {}) {
    if (options.onlyIf?.etagDoesNotMatch === "*" && this.objects.has(key)) return null;
    const bytes = body instanceof Uint8Array ? body.slice() : new Uint8Array(await new Response(body).arrayBuffer());
    this.objects.set(key, { body: bytes, size: bytes.byteLength, httpMetadata: { ...(options.httpMetadata ?? {}) }, customMetadata: { ...(options.customMetadata ?? {}) } });
    return { etag: `local-${this.objects.size}` };
  }
  async head(key) { const object = this.objects.get(key); return object ? { size: object.size, httpMetadata: { ...object.httpMetadata }, customMetadata: { ...object.customMetadata } } : null; }
  async get(key) { const object = this.objects.get(key); return object ? { body: new Response(object.body).body, size: object.size, httpMetadata: { ...object.httpMetadata }, customMetadata: { ...object.customMetadata } } : null; }
  async delete(key) { this.objects.delete(key); }
}

async function createFixture() {
  const database = new DatabaseSync(":memory:");
  for (const name of migrations) database.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), "utf8"));
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const publicJwk = { ...await exportJWK(publicKey), kid: "office-runtime-local", alg: "RS256", use: "sig" };
  const token = await new SignJWT({ type: "app", sub: "office-runtime-local-user" })
    .setProtectedHeader({ alg: "RS256", kid: publicJwk.kid }).setIssuer(ACCESS_ISSUER).setAudience(ACCESS_AUDIENCE)
    .setIssuedAt().setExpirationTime("5m").sign(privateKey);
  return {
    database,
    token,
    publicJwk,
    env: { APP_ENV: "staging", APP_BASE_URL: STAGING_ORIGIN, ACCESS_ISSUER, ACCESS_AUDIENCE, ACCESS_JWKS_URL, DB: new LocalD1(database), MANUAL_ASSETS: new MemoryR2(), ONBOARDING_RATE_LIMITER: { limit: async () => ({ success: true }) } }
  };
}

function workerRequest(request, token) {
  const headers = new Headers(request.headers());
  headers.set("Cf-Access-Jwt-Assertion", token);
  headers.set("Cf-Connecting-IP", "198.51.100.10");
  if (!headers.has("content-length") && headers.has("x-asset-byte-length")) headers.set("content-length", headers.get("x-asset-byte-length"));
  const body = ["GET", "HEAD"].includes(request.method()) ? undefined : request.postDataBuffer() ?? undefined;
  const input = new Request(request.url(), { method: request.method(), headers, body });
  Object.defineProperty(input, "cf", { value: { colo: "NRT", asn: 64500 }, configurable: true });
  return input;
}

function profilePath(path) {
  const resolved = resolve(path);
  const temp = resolve(tmpdir());
  const rel = relative(temp, resolved);
  assert.ok(rel && rel !== ".." && !rel.startsWith(`..${sep}`), "isolated profile must stay below the OS temp directory");
  assert.match(basename(resolved), /^meccha-manual-office-runtime-/);
  return resolved;
}

async function openExtension(profile) {
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    headless: true,
    ignoreHTTPSErrors: true,
    args: [`--disable-extensions-except=${extensionRoot}`, `--load-extension=${extensionRoot}`]
  });
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent("serviceworker", { timeout: 15_000 });
    const extensionId = new URL(worker.url()).hostname;
    assert.match(extensionId, /^[a-p]{32}$/);
    return { context, worker, extensionId };
  } catch (error) {
    await closeContext(context);
    throw error;
  }
}

async function closeContext(context) {
  if (!context) return;
  await Promise.race([Promise.resolve().then(() => context.close()).catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 5_000).unref())]);
}

async function putDraft(worker, draft) {
  await worker.evaluate(async (value) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("meccha-manual-guest", 1);
      request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains("drafts")) request.result.createObjectStore("drafts", { keyPath: "id" }); };
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const transaction = db.transaction("drafts", "readwrite"); transaction.objectStore("drafts").put(structuredClone(value));
      transaction.oncomplete = resolve; transaction.onerror = () => reject(transaction.error); transaction.onabort = () => reject(transaction.error);
    });
    db.close();
  }, draft);
}

async function setStorage(worker, key, value) {
  await worker.evaluate(({ key: storageKey, value: storageValue }) => new Promise((resolve, reject) => {
    chrome.storage.local.set({ [storageKey]: storageValue }, () => { const error = chrome.runtime.lastError; if (error) reject(new Error(error.message)); else resolve(); });
  }), { key, value });
}

async function getStorage(worker, key) {
  return worker.evaluate((storageKey) => new Promise((resolve, reject) => {
    chrome.storage.local.get(storageKey, (result) => { const error = chrome.runtime.lastError; if (error) reject(new Error(error.message)); else resolve(result?.[storageKey] ?? null); });
  }), key);
}

function officeIntentStorageKey(draftId) {
  return `meccha-manual:office-intent:${draftId}`;
}

async function watchOfficeReturnReceipt(worker, handoffId) {
  await worker.evaluate((id) => {
    globalThis.__officeReturnReceiptEvents = [];
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      const value = changes[`meccha-manual:handoff:${id}`]?.newValue;
      if (value?.officeReturnReceipt) globalThis.__officeReturnReceiptEvents.push(value.officeReturnReceipt);
    });
  }, handoffId);
}

async function sendExternalMessage(page, extensionId, message) {
  return page.evaluate(async ({ id, payload }) => chrome.runtime.sendMessage(id, payload), { id: extensionId, payload: message });
}

async function tabIdForPage(worker, page) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const id = await worker.evaluate((url) => new Promise((resolve, reject) => {
      chrome.tabs.query({}, (tabs) => { const error = chrome.runtime.lastError; if (error) reject(new Error(error.message)); else resolve(tabs.find((tab) => tab.url === url)?.id ?? null); });
    }), page.url());
    if (Number.isInteger(id)) return id;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return null;
}

async function createStagingPage(context, fixture) {
  const page = await context.newPage();
  await page.route("**/*", route => serveStaging(route, fixture));
  return page;
}

async function serveStaging(route, fixture) {
  const url = new URL(route.request().url());
  if (url.origin !== STAGING_ORIGIN) { await route.abort(); return; }
  if (url.pathname === "/onboarding/continue") {
    await route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: renderOnboardingContinuePage({ bootstrapEnabled: true }) }); return;
  }
  if (url.pathname === "/assets/onboarding.css") {
    await route.fulfill({ status: 200, contentType: "text/css; charset=utf-8", body: ONBOARDING_CSS }); return;
  }
  if (url.pathname === "/assets/onboarding.js") {
    await route.fulfill({ status: 200, contentType: "application/javascript; charset=utf-8", body: ONBOARDING_JS }); return;
  }
  if (url.pathname.startsWith("/api/") || url.pathname === "/manuals" || url.pathname.startsWith("/assets/cloud-manual.")) {
    const response = await cloudWorker.fetch(workerRequest(route.request(), fixture.token), fixture.env, {});
    await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers.entries()), body: Buffer.from(await response.arrayBuffer()) }); return;
  }
  await route.fulfill({ status: 200, contentType: "text/plain; charset=utf-8", body: "" });
}

async function waitForCompleted(worker, key) {
  await worker.evaluate(async (storageKey) => {
    const deadline = Date.now() + 40_000;
    while (Date.now() < deadline) {
      const value = await new Promise((resolve, reject) => chrome.storage.local.get(storageKey, (result) => chrome.runtime.lastError ? reject(new Error(chrome.runtime.lastError.message)) : resolve(result?.[storageKey])));
      if (value?.status === "completed") return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const latest = await new Promise((resolve, reject) => chrome.storage.local.get(storageKey, (result) => chrome.runtime.lastError ? reject(new Error(chrome.runtime.lastError.message)) : resolve(result?.[storageKey] ?? null)));
    throw new Error(`handoff did not reach completed: ${JSON.stringify(latest)}`);
  }, key);
}

test("actual MV3 coordinator completes authenticated Office docx and pptx claims", { timeout: 180_000 }, async () => {
  const originalFetch = globalThis.fetch;
  const fixture = await createFixture();
  globalThis.fetch = async (url, options) => String(url) === ACCESS_JWKS_URL ? Response.json({ keys: [fixture.publicJwk] }) : originalFetch(url, options);
  try {
    for (const [index, officeFormat] of ["docx", "pptx"].entries()) {
      const profile = profilePath(await mkdtemp(join(tmpdir(), "meccha-manual-office-runtime-")));
      let context;
      try {
        let worker; let extensionId;
        ({ context, worker, extensionId } = await openExtension(profile));
        const handoffId = String.fromCharCode(76 + index).repeat(43);
        const launchId = String.fromCharCode(78 + index).repeat(43);
        const draft = {
          id: `office-runtime-draft-${officeFormat}`,
          title: `Office runtime ${officeFormat}`,
          description: "authenticated coordinator fixture",
          updatedAt: "2026-10-03T00:00:00.000Z",
          steps: [{ id: `office-runtime-step-${officeFormat}`, order: 1, instruction: "設定を確認する", screenshotId: `office-runtime-image-${officeFormat}` }],
          screenshots: [{ id: `office-runtime-image-${officeFormat}`, dataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", masks: [] }]
        };
        await putDraft(worker, draft);
        const draftFingerprint = await fingerprintDraft(draft);
        const expiresAt = new Date(Date.now() + 120_000).toISOString();
        await setStorage(worker, handoffStorageKey(handoffId), { handoffId, draftId: draft.id, outputAction: "office", officeFormat, extensionId, draftUpdatedAt: draft.updatedAt, draftFingerprint, expiresAt });
        await setStorage(worker, officeIntentStorageKey(draft.id), { draftId: draft.id, handoffId, officeFormat, draftFingerprint, expiresAt });
        const originalEditor = await context.newPage();
        await originalEditor.goto(`chrome-extension://${extensionId}/editor/editor.html#${draft.id}`, { waitUntil: "domcontentloaded" });
        await originalEditor.locator("#editor-heading").waitFor({ state: "visible", timeout: 15_000 });
        await originalEditor.close();
        const page = await createStagingPage(context, fixture);
        await page.goto(`${STAGING_ORIGIN}/onboarding/continue`, { waitUntil: "domcontentloaded" });
        const tabId = await tabIdForPage(worker, page);
        assert.ok(Number.isInteger(tabId));
        await setStorage(worker, handoffReadyStorageKey(handoffId, launchId), { handoffId, launchId, tabId, requestedAction: "office", requestedOfficeFormat: officeFormat, expiresAt, activationPolicy: "manual", pageReadyAt: new Date().toISOString(), activatedAt: new Date().toISOString() });
        await page.goto(`${STAGING_ORIGIN}/onboarding/continue#handoff=${handoffId}&extensionId=${extensionId}&claimProtocol=2&launchId=${launchId}&action=office&officeFormat=${officeFormat}`, { waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => location.hash === "");
        await page.waitForFunction(() => {
          try {
            const state = JSON.parse(sessionStorage.getItem("meccha-manual:onboarding-operation") || "null");
            const entry = state?.entries?.find((item) => item?.handoffId === state?.activeHandoffId);
            return typeof entry?.draftFingerprint === "string" && typeof entry?.expiresAt === "string";
          } catch { return false; }
        }, null, { timeout: 10_000 });
        await page.locator("#bootstrap").click();
        await page.getByRole("button", { name: "この内容で保存する" }).click();
        await waitForCompleted(worker, handoffStorageKey(handoffId));
        const completed = await getStorage(worker, handoffStorageKey(handoffId));
        assert.equal(completed.outputAction, "office");
        assert.equal(completed.officeFormat, officeFormat);
        assert.equal(completed.draftFingerprint, draftFingerprint);
        assert.ok(completed.claimIntentId, "completion must carry the authenticated claim identity");
        assert.ok(completed.cloudRef?.workspaceId && completed.cloudRef?.manualId && completed.cloudRef?.revisionId, "completion must carry the server cloud reference");
        const claim = fixture.database.prepare("SELECT status, operation_id, manual_id FROM claim_intents ORDER BY created_at DESC LIMIT 1").get();
        assert.equal(claim.status, "completed");
        assert.equal(claim.operation_id, completed.operationId);
        assert.equal(claim.manual_id, completed.completedManualId);
        assert.equal(fixture.database.prepare("SELECT COUNT(*) AS count FROM manuals").get().count, index + 1);
        assert.equal([...fixture.env.MANUAL_ASSETS.objects.values()].filter((object) => object.httpMetadata.contentType === "image/png").length, index + 1);
        await watchOfficeReturnReceipt(worker, handoffId);
        const wrongFormat = officeFormat === "docx" ? "pptx" : "docx";
        const wrongFormatReply = await sendExternalMessage(page, extensionId, {
          schema: "meccha-manual/cloud-claim-v2",
          type: "handoff.office-return",
          handoffId,
          launchId,
          officeFormat: wrongFormat
        });
        assert.deepEqual(wrongFormatReply, { ok: false, error: "OFFICE_RETURN_REJECTED" }, "a return for another Office format must be rejected");
        const wrongLaunchReply = await sendExternalMessage(page, extensionId, {
          schema: "meccha-manual/cloud-claim-v2",
          type: "handoff.office-return",
          handoffId,
          launchId: "Z".repeat(43),
          officeFormat
        });
        assert.deepEqual(wrongLaunchReply, { ok: false, error: "OFFICE_RETURN_REJECTED" }, "a return for another launch must be rejected");
        assert.deepEqual(await worker.evaluate(() => globalThis.__officeReturnReceiptEvents || []), [], "rejected returns must not issue an Office receipt");
        assert.equal((await getStorage(worker, handoffStorageKey(handoffId)))?.officeReturnReceipt, undefined, "rejected returns must not persist an Office receipt");
        let resolveDownload;
        const downloadPromise = new Promise((resolve) => { resolveDownload = resolve; });
        const downloadListener = (candidate) => resolveDownload(candidate);
        const pageListener = (candidate) => candidate.on("download", downloadListener);
        context.on("page", pageListener);
        try {
          const editorPagePromise = context.waitForEvent("page", { timeout: 15_000 });
          await page.waitForFunction(() => document.querySelector("#bootstrap")?.disabled === false, null, { timeout: 10_000 });
          await page.locator("#bootstrap").click();
          const editorPage = await editorPagePromise;
          await editorPage.waitForLoadState("domcontentloaded");
          assert.match(editorPage.url(), new RegExp(`^chrome-extension://${extensionId}/editor/editor\\.html#${draft.id}$`));
          const download = await Promise.race([
            downloadPromise,
            new Promise((_, reject) => setTimeout(() => reject(new Error("Office download did not start")), 30_000))
          ]);
          const filePath = await download.path();
          assert.ok(filePath, "Office download must expose a file path");
          const bytes = await readFile(filePath);
          assert.deepEqual([...bytes.subarray(0, 4)], [0x50, 0x4b, 0x03, 0x04], "Office output must be a ZIP package");
          assert.match(await download.suggestedFilename(), new RegExp(`\\.${officeFormat}$`));
          const receipts = await worker.evaluate(() => globalThis.__officeReturnReceiptEvents || []);
          assert.ok(receipts.some((receipt) => receipt.handoffId === handoffId && receipt.launchId === launchId && receipt.officeFormat === officeFormat && receipt.draftFingerprint === draftFingerprint), "editor return must use a real SW-issued Office receipt");
          assert.equal(await getStorage(worker, officeIntentStorageKey(draft.id)), null, "Office intent must be consumed after the download");
          assert.equal((await getStorage(worker, handoffStorageKey(handoffId)))?.officeReturnReceipt, undefined, "Office return receipt must be consumed by the resumed editor");
          let duplicateDownloads = 0;
          editorPage.on("download", () => { duplicateDownloads += 1; });
          const duplicateReply = await editorPage.evaluate(async ({ hid, lid, format, fingerprint }) => chrome.runtime.sendMessage({
            schema: "meccha-manual/cloud-claim-v2",
            type: "handoff.office-return-consume",
            handoffId: hid,
            launchId: lid,
            officeFormat: format,
            draftFingerprint: fingerprint
          }), { hid: handoffId, lid: launchId, format: officeFormat, fingerprint: draftFingerprint });
          assert.deepEqual(duplicateReply, { ok: true, value: { ok: false, error: "OFFICE_RETURN_CONSUME_REJECTED" } }, "a consumed receipt must reject a second editor return");
          assert.equal(duplicateDownloads, 0, "a rejected second editor return must not download again");
        } finally {
          context.off("page", pageListener);
        }
      } finally {
        await closeContext(context);
        await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);
      }
    }
  } finally {
    globalThis.fetch = originalFetch;
    fixture.database.close();
  }
});

function localSaveFixture(id, title) {
  return {
    id, title, description: "合成テスト専用", updatedAt: "2026-10-03T00:00:00.000Z",
    steps: [{ id: "s1", order: 1, instruction: "予定表を開きます。", screenshotId: "i1" }],
    screenshots: [{ id: "i1", dataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", masks: [{ x: 0, y: 0, width: 1, height: 1 }] }]
  };
}

test("a legacy save page detected after the readiness timeout dismisses manual activation", { timeout: 40_000 }, async () => {
  const profile = profilePath(await mkdtemp(join(tmpdir(), "meccha-manual-office-runtime-")));
  const { promise: responseAllowed, resolve: allowResponse } = Promise.withResolvers();
  let context;
  try {
    let worker, extensionId;
    ({ context, worker, extensionId } = await openExtension(profile));
    const api = [];
    await context.route(/^https?:\/\//, async route => {
      const url = new URL(route.request().url());
      if (url.origin === STAGING_ORIGIN && url.pathname === "/onboarding/continue") {
        await responseAllowed;
        return route.fulfill({ contentType: "text/html; charset=utf-8", body:
          '<main id="onboarding"><p id="status"></p><button id="bootstrap">保存</button></main>' });
      }
      if (url.pathname.startsWith("/api/")) api.push(url.pathname);
      return route.abort();
    });
    const draft = localSaveFixture("slow-legacy", "端末の手順を保つ");
    await putDraft(worker, draft);
    const editor = await context.newPage();
    editor.setDefaultTimeout(12_000);
    await editor.goto("chrome-extension://" + extensionId + "/editor/editor.html#" + draft.id);
    await editor.locator("#steps button").first().waitFor();
    const saved = () => editor.evaluate(async id => (await import("../storage/draft-store.js")).draftStore.get(id), draft.id);
    const before = await saved();
    await editor.locator("#save").click();
    await editor.locator("#startRegistration:enabled").waitFor();
    const opening = context.waitForEvent("page", { timeout: 25_000 });
    await editor.locator("#startRegistration:enabled").click();
    const show = editor.locator("#activateHandoff");
    await show.waitFor();
    allowResponse();
    const legacy = await opening;
    await legacy.locator("#bootstrap:disabled").waitFor({ timeout: 7_000 });
    const state = () => worker.evaluate(async () => {
      const records = await chrome.storage.local.get(null);
      return Object.entries(records).find(([key]) => key.includes(":handoff-ready:"))?.[1]?.activationPolicy;
    });
    assert.equal(await state(), "cancelled");
    await editor.locator("#gateStatus").filter({ hasText: "画面が古い" }).waitFor();
    assert.equal(await state(), "cancelled", "manual activation must not undo a late rejection");
    assert.equal(await editor.locator("#outputGate").isVisible(), true);
    assert.match(await editor.locator("#gateStatus").innerText(), /画面が古い.*端末に残/);
    assert.equal(await show.isVisible(), false);
    assert.equal(await editor.locator("#startRegistration").isEnabled(), true);
    assert.ok(await editor.evaluate(async () => (await chrome.tabs.getCurrent()).active));
    assert.equal(await fingerprintDraft(await saved()), await fingerprintDraft(before));
    assert.deepEqual(api, []);
  } finally {
    allowResponse();
    await closeContext(context);
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);
  }
});

const interruptedClaims = [
  { from: "exportPdf", to: "exportPdf", edit: true },
  { from: "exportPdf", to: "share", edit: true, completionPending: true, image: "review" },
  { from: "exportWord", to: "exportPdf" },
  { from: "save", to: "exportPdf", edit: true, image: "missing" },
  { from: "share", to: "exportWord", edit: true, image: "review" },
  { from: "exportWord", to: "exportPowerPoint" },
  { from: "exportPdf", to: "exportPdf", expired: true, pending: true },
  { from: "save", to: "save", incomplete: "title" },
  { from: "save", to: "exportWord", incomplete: "instruction" },
  { from: "save", to: "exportPdf", incomplete: "steps" }
];

for (const [index, scenario] of interruptedClaims.entries()) {
  const reason = scenario.incomplete ? "with incomplete " + scenario.incomplete : scenario.expired ? "after expiry" : scenario.edit ? "after editing" : "after changing the output";
  test(`an interrupted claim for ${scenario.from} is checked without resending or exporting for ${scenario.to} ${reason}`,
    { timeout: 60_000 }, async t => verifyInterruptedClaim(t, scenario, index));
}

async function verifyInterruptedClaim(t, scenario, index) {
  const fixture = await createFixture();
  const profile = profilePath(await mkdtemp(join(tmpdir(), "meccha-manual-office-runtime-")));
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    if (String(url) === ACCESS_JWKS_URL) return Response.json({ keys: [fixture.publicJwk] });
    throw new Error("Unexpected network request from the local worker");
  };
  let context;
  const stop = () => { void closeContext(context); };
  t.signal.addEventListener("abort", stop, { once: true });
  try {
    let worker, extensionId;
    ({ context, worker, extensionId } = await openExtension(profile));
    const requests = [], downloads = [], errors = [];
    let handoffTab;
    let interruption;
    context.on("page", page => {
      page.on("download", download => downloads.push(download.suggestedFilename()));
      page.on("pageerror", error => errors.push(error.message));
    });
    await context.addInitScript(() => { window.print = () => { window.printAttempted = true; }; });
    await context.route(/^https?:\/\//, async route => {
      const request = route.request();
      const { origin, pathname, search } = new URL(request.url());
      if (origin === STAGING_ORIGIN && pathname === "/onboarding/continue" && handoffTab) {
        // Let Playwright attach to the inactive about:blank tab before
        // serving the in-memory response, as in the Office auth fixture.
        const page = await handoffTab;
        if (page.url() === "about:blank") await page.waitForLoadState("domcontentloaded");
        handoffTab = null;
      }
      if (origin === STAGING_ORIGIN && pathname.startsWith("/api/")) {
        requests.push({ method: request.method(), pathname, search });
        if (interruption && request.method() === "POST" && pathname.startsWith("/api/onboarding/claims/")) {
          // Drop either the request or its response. Only the worker can
          // commit a manual. The extension must keep the same recovery ID.
          if (interruption !== "pending") {
            const response = await cloudWorker.fetch(workerRequest(request, fixture.token), fixture.env, {});
            if (!response.ok) errors.push("Initial claim failed: " + response.status);
          }
          interruption = null;
          return route.abort("failed");
        }
      }
      return serveStaging(route, fixture);
    });
    const actionByControl = { exportPdf: "export_pdf", exportWord: "office", exportPowerPoint: "office", save: "save", share: "share" };
    const statusCheck = "前回の保存結果を確認する";
    const clickOutput = async (editor, control) => {
      if (control.startsWith("export")) {
        const menu = editor.locator(".header-office-actions");
        if (!await menu.evaluate(node => node.open)) await menu.locator("summary").click();
      }
      await editor.locator("#" + control).click();
    };
    const openGate = async (editor, control, expectReview = false) => {
      await clickOutput(editor, control);
      const start = editor.locator("#outputGate[open] " + (control === "share" ? "#startShare" : "#startRegistration") + (expectReview ? ":disabled" : ":enabled"));
      if (expectReview) {
        await editor.locator("#gateStatus").filter({ hasText: "確認が必要な手順" }).waitFor();
        await editor.locator("#outputIssues button").waitFor();
      }
      await start.waitFor({ timeout: 10_000 }).catch(async cause => {
        const status = await editor.locator("#gateStatus").textContent();
        const issues = await editor.locator("#outputIssues").textContent();
        throw new Error([control, status, issues, ...errors].join(" | "), { cause });
      });
      return start;
    };
    const launch = async (editor, control, resultsOnly) => {
      const start = await openGate(editor, control);
      assert.equal(await start.innerText() === statusCheck, resultsOnly, control + " recovery label");
      if (resultsOnly && (scenario.image || scenario.incomplete)) {
        assert.equal(await editor.locator("#outputIssues button").count(), 0);
        assert.equal(await editor.locator("#outputSummaryTitle:visible, #outputSummary:visible").count(), 0);
        assert.doesNotMatch(await editor.locator("#gateStatus").innerText(), /手順を選んで|画像の問題/);
      }
      handoffTab = context.waitForEvent("page", { timeout: 10_000 });
      const [page] = await Promise.all([handoffTab, start.click()]);
      page.setDefaultTimeout(10_000);
      try {
        await page.locator("#bootstrap:enabled").waitFor();
        await editor.locator("#outputGate[open]").waitFor({ state: "detached", timeout: 12_000 });
      } catch (cause) {
        const status = await editor.locator("#gateStatus").textContent();
        const webStatus = await page.locator("#status").textContent({ timeout: 1_500 }).catch(() => "unavailable");
        const label = await page.locator("#bootstrap").textContent({ timeout: 1_500 }).catch(() => "unavailable");
        throw new Error([new URL(editor.url()).hash, control, status, webStatus, label, ...errors].join(" | "), { cause });
      }
      return page;
    };
    const readSession = page => page.evaluate(() => {
      const state = JSON.parse(sessionStorage.getItem("meccha-manual:onboarding-operation"));
      return state.entries.find(entry => entry.handoffId === state.activeHandoffId);
    });
    const id = "pending-output-" + index;
    const draft = localSaveFixture(id, "保存前の研修資料 " + index);
    await putDraft(worker, draft);
    const editor = await context.newPage();
    editor.setDefaultTimeout(10_000);
    await editor.setViewportSize({ width: 1440, height: 900 });
    await editor.goto("chrome-extension://" + extensionId + "/editor/editor.html#" + id);
    await editor.waitForFunction(expectedTitle => document.querySelector("#title")?.value === expectedTitle && document.querySelector("#steps button"), draft.title);
    const readDraft = () => editor.evaluate(async key => (await import("../storage/draft-store.js")).draftStore.get(key), id);
    interruption = scenario.pending ? "pending" : "lost";
    const first = await launch(editor, scenario.from, false);
    assert.equal(await first.locator(".prep:visible,.flow:visible,.boundary:visible").count(), 3, "regular saves retain all preparation guidance");
    await first.locator("#bootstrap").click();
    await first.locator("#save-confirm").click();
    await first.locator("#status.error").waitFor();
    const entry = await readSession(first);
    await first.close();
    const key = handoffStorageKey(entry.handoffId);
    const previous = await getStorage(worker, key);
    assert.equal(previous.status, "finalize-pending");
    assert.equal(previous.outputAction, actionByControl[scenario.from]);
    const claim = fixture.database.prepare("SELECT * FROM claim_intents WHERE id=?").get(previous.claimIntentId);
    assert.equal(claim.status, scenario.pending ? "pending" : "completed");
    assert.equal(claim.operation_id, previous.operationId);
    const past = new Date(Date.now() - 60_000).toISOString();
    if (scenario.expired) await setStorage(worker, key, { ...previous, expiresAt: past });
    if (scenario.completionPending) {
      // The existing local transaction may have persisted only its receipt.
      await setStorage(worker, key, { ...previous, status: "completion-pending", completedManualId: claim.manual_id,
        cloudRef: { workspaceId: claim.workspace_id, manualId: claim.manual_id, revisionId: claim.completed_revision_id,
          updatedAt: claim.completed_updated_at, contentVersion: claim.completed_content_version, savedFingerprint: previous.draftFingerprint } });
    }
    const editedTitle = scenario.incomplete === "title" ? "" : scenario.edit ? "編集後の研修資料 " + index : draft.title;
    if (scenario.edit || scenario.incomplete === "title") {
      await editor.locator("#title").fill(editedTitle);
      await editor.waitForFunction(async ({ key, title }) => (await (await import("../storage/draft-store.js")).draftStore.get(key))?.title === title, { key: id, title: editedTitle });
    }
    if (scenario.incomplete === "instruction") {
      await editor.locator("#detail textarea").fill("");
      await editor.locator("#saveState[data-state=saved]").waitFor();
      assert.equal((await readDraft()).steps[0].instruction, "");
    } else if (scenario.incomplete === "steps") {
      await editor.locator(".step-menu summary").click();
      await editor.locator(".step-menu button.danger").click();
      await editor.locator("#detail .editor-empty").waitFor();
      await editor.locator("#saveState[data-state=saved]").waitFor();
      assert.equal((await readDraft()).steps.length, 0);
    }
    if (scenario.image) {
      const replacement = await readDraft();
      if (scenario.image === "missing") replacement.screenshots = [];
      else {
        replacement.screenshots[0].masks = [];
        replacement.screenshots[0].privacyReview = { reviewRequired: true, reasonCodes: ["manual_image_review"] };
      }
      await putDraft(worker, replacement);
      await editor.reload();
      await editor.locator("#steps button").first().waitFor();
    }
    const before = await readDraft();
    assert.equal((await fingerprintDraft(before)) !== previous.draftFingerprint, Boolean(scenario.edit || scenario.incomplete));
    const apiStart = requests.length;
    if (scenario.from === "exportWord" && scenario.to === "exportPdf") {
      const start = await openGate(editor, scenario.to);
      assert.equal(await start.innerText(), statusCheck);
      const intentKey = officeIntentStorageKey(id);
      const intent = await getStorage(worker, intentKey);
      assert.equal(intent?.handoffId, previous.handoffId);
      // Another tab learned that the previous operation expired. A completion
      // event would instead let the original editor consume a valid export.
      await setStorage(worker, key, { ...previous, status: "expired" });
      await start.click();
      await editor.locator("#gateStatus").filter({ hasText: "前回の保存状況が変わりました" }).waitFor();
      assert.deepEqual(await getStorage(worker, intentKey), intent, "a stale check must not clear the Office intent");
      assert.equal(requests.length, apiStart);
      await editor.locator("#cancelOutput").click();
      await setStorage(worker, key, previous);
    }
    const recovery = await launch(editor, scenario.to, true);
    assert.equal(await recovery.locator("#bootstrap").innerText(), statusCheck);
    const resumed = await readSession(recovery);
    const checkResultScreen = async () => {
      assert.equal(await recovery.locator(".prep:visible, .flow:visible, .boundary:visible, #save-summary:visible").count(), 0,
        "a read-only result must not advertise a new save or a confirmation");
      const copy = await recovery.locator("body").innerText();
      assert.doesNotMatch(copy, /保存へ進みます|手順書を保存|この内容で保存する/);
      assert.match(await recovery.title(), /前回の保存結果/);
    };
    await checkResultScreen();
    assert.match(await recovery.locator("#status").innerText(), /今の手順書は送信しません/);
    assert.equal(resumed.handoffId, previous.handoffId);
    assert.equal(resumed.outputAction, previous.outputAction);
    assert.equal(resumed.officeFormat, previous.officeFormat);
    assert.notEqual(resumed.launchId, entry.launchId);
    const ready = await getStorage(worker, handoffReadyStorageKey(previous.handoffId, resumed.launchId));
    assert.equal(ready.resultOnly, true);
    assert.match(ready.checkUntil, /Z$/);
    assert.ok(Date.parse(ready.checkUntil) > Date.now());
    assert.equal(requests.length, apiStart, "no requests before checking the previous save");
    const sender = { schema: "meccha-manual/cloud-claim-v2", handoffId: previous.handoffId,
      action: previous.outputAction, launchId: resumed.launchId, ...(previous.officeFormat && { officeFormat: previous.officeFormat }) };
    const check = { ...sender, type: "handoff.recovery", resultOnly: true };
    const identity = await sendExternalMessage(recovery, extensionId, check);
    assert.equal(identity.ok, true);
    assert.equal(identity.resultOnly, true);
    assert.equal(identity.draftFingerprint, previous.draftFingerprint);
    assert.equal(identity.operationId, previous.operationId);
    assert.equal(identity.claimIntentId, previous.claimIntentId);
    const blocked = await sendExternalMessage(recovery, extensionId, { ...sender, type: "handoff.prepare" });
    assert.equal(blocked.ok, false, "a result check may not read the current draft");
    assert.equal(blocked.draft, undefined);
    const other = await createStagingPage(context, fixture);
    await other.goto(STAGING_ORIGIN + "/onboarding/continue");
    const foreign = await sendExternalMessage(other, extensionId, check);
    assert.equal(foreign.ok, false, "the same recovery identifiers in another tab are not a coordinator");
    await other.close();
    const expectedRequest = { method: "GET", pathname: "/api/onboarding/claims/" + claim.id, search: "?operationId=" + claim.operation_id };
    await recovery.locator("#bootstrap").click();
    if (scenario.pending) {
      await recovery.locator("#status").filter({ hasText: "前回の保存結果がまだ確定していません" }).waitFor();
      await recovery.locator("#bootstrap:enabled").waitFor();
      assert.deepEqual(requests.slice(apiStart), [expectedRequest]);
      await checkResultScreen();
      assert.equal((await getStorage(worker, key)).status, "finalize-pending");
      assert.equal(await recovery.locator("#save-confirm").isVisible(), false);
      // Expire only the local D1 fixture after checking the pending result.
      fixture.database.prepare("UPDATE claim_intents SET expires_at=? WHERE id=?").run(past, claim.id);
      await recovery.locator("#bootstrap").click();
      await recovery.locator("#status").filter({ hasText: /期限/ }).waitFor();
      assert.equal((await getStorage(worker, key)).status, "expired");
      assert.equal((await readDraft()).cloudRef ?? null, null);
      assert.match(await recovery.locator(".recovery-guide").innerText(), /この端末の下書き/);
    } else {
      await recovery.locator("#status").filter({ hasText: "前回の保存が完了しています" }).waitFor();
      const resolved = await getStorage(worker, key);
      assert.equal(resolved.status, "completed");
      assert.equal(resolved.officeReturnReceipt, undefined);
      if (previous.outputAction === "office") {
        const forbiddenReturn = await sendExternalMessage(recovery, extensionId, {
          schema: sender.schema, type: "handoff.office-return", handoffId: previous.handoffId,
          launchId: resumed.launchId, officeFormat: previous.officeFormat
        });
        assert.equal(forbiddenReturn.ok, false, "checking an earlier Office result cannot issue a download receipt");
      }
      assert.equal((await readDraft()).cloudRef.manualId, claim.manual_id);
      assert.equal((await readDraft()).cloudRef.savedFingerprint, previous.draftFingerprint);
      const manual = fixture.database.prepare("SELECT title FROM manuals WHERE id=?").get(claim.manual_id);
      assert.equal(manual.title, draft.title, "the already committed edition stays intact");
    }
    assert.deepEqual(requests.slice(apiStart), scenario.pending ? [expectedRequest, expectedRequest] : [expectedRequest]);
    const after = await readDraft();
    await checkResultScreen();
    assert.equal(after.title, editedTitle);
    assert.equal(await fingerprintDraft(after), await fingerprintDraft(before));
    assert.deepEqual(after.screenshots, before.screenshots);
    assert.equal(await recovery.locator("#save-confirm").isVisible(), false);
    assert.equal(await recovery.locator(".manual-print-preview").count(), 0);
    assert.equal(await recovery.evaluate(() => window.printAttempted ?? false), false);
    assert.equal(await getStorage(worker, officeIntentStorageKey(id)), null);
    await recovery.close();
    await editor.bringToFront();
    if (scenario.incomplete) {
      await clickOutput(editor, scenario.to);
      if (scenario.incomplete === "title") {
        await editor.waitForFunction(() => document.querySelector("#title").validationMessage.includes("タイトル"));
      } else {
        const message = scenario.incomplete === "steps" ? /手順は1件以上/ : /手順1の説明/;
        await editor.locator("#officeExportStatus").filter({ hasText: message }).waitFor({ state: "attached" });
      }
      assert.equal(await editor.locator("#outputGate[open]").count(), 0, "a new output must still reject incomplete content");
      assert.deepEqual(requests.slice(apiStart), [expectedRequest]);
    } else {
      const fresh = await openGate(editor, scenario.to, Boolean(scenario.image));
      assert.notEqual(await fresh.innerText(), statusCheck);
      assert.equal(await fresh.isDisabled(), Boolean(scenario.image), "the next real output must still check the new images");
      await editor.locator("#cancelOutput").click();
    }
    await editor.close();
    assert.equal(fixture.database.prepare("SELECT COUNT(*) AS count FROM claim_intents").get().count, 1);
    assert.equal(fixture.database.prepare("SELECT COUNT(*) AS count FROM manuals").get().count, scenario.pending ? 0 : 1);
    assert.equal(fixture.database.prepare("SELECT COUNT(*) AS count FROM share_links").get().count, 0);
    assert.deepEqual(downloads, []);
    assert.deepEqual(errors, []);
  } finally {
    t.signal.removeEventListener("abort", stop);
    await closeContext(context);
    globalThis.fetch = originalFetch;
    fixture.database.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);
  }
}
