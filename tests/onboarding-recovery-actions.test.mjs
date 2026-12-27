import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { ONBOARDING_JS } from "../apps/worker/src/onboarding-assets.ts";
import { handleExternalCloudClaimMessage } from "../apps/extension/background/cloud-claim.js";
import { buildContinueUrl, createHandoffMetadata, findRecoverableHandoff, fingerprintDraft, handoffStorageKey } from "../apps/extension/editor/handoff.js";

const ORIGIN = "https://meccha-manual-staging.meccha-iiyatsu.com";
function memoryIndexedDb(drafts) {
  return { open() { const request = {}; queueMicrotask(() => {
    request.result = { close() {}, transaction() {
      const tx = { objectStore() { return {
        get(id) { const r = {}; queueMicrotask(() => { r.result = structuredClone(drafts.get(id)); r.onsuccess?.(); queueMicrotask(() => tx.oncomplete?.()); }); return r; },
        put(value) { drafts.set(value.id, structuredClone(value)); const r = {}; queueMicrotask(() => { r.onsuccess?.(); queueMicrotask(() => tx.oncomplete?.()); }); return r; }
      }; } }; return tx;
    } }; request.onsuccess?.();
  }); return request; } };
}
async function runRecovery({ requestedAction, changed = false, serverStatus = "completed", withBranding = false, confirmationWaitMs = 0, navigateAt }) {
  const originalNow = Date.now;
  const previous = { chrome: globalThis.chrome, indexedDB: globalThis.indexedDB, OffscreenCanvas: globalThis.OffscreenCanvas, createImageBitmap: globalThis.createImageBitmap };
  const storage = new Map();
  const original = { id: "pending-local", title: "保存応答が失われた手順書", description: "", updatedAt: "2026-10-01T00:00:00.000Z", selectedStepId: "step-17", steps: [], screenshots: [] };
  const logoBytes = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));
  if (withBranding) {
    original.branding = { themeColor: "#A14EBA", logoDataUrl: "data:image/png;base64,AQ==" };
    original.steps = [{ id: "natural", order: 17, instruction: "  保存を確認する\n次の行" }, { id: "empty", order: 18, instruction: " " }, { id: "long", order: 19, instruction: "😀".repeat(200) }];
    globalThis.createImageBitmap = async (blob) => { assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), new Uint8Array([1])); return { width: 4000, height: 2000, close() {} }; };
    globalThis.OffscreenCanvas = class {
      constructor(width, height) { assert.ok(width * height <= 4_000_000); this.width = width; this.height = height; }
      getContext() { return { clearRect() {}, drawImage() {} }; }
      async convertToBlob() { return new Blob([logoBytes], { type: "image/png" }); }
    };
  }
  const current = changed ? { ...original, title: "保存後に追加した新しい編集" } : original;
  const drafts = new Map([[original.id, current]]);
  const local = {
    async get(key) { return key === null ? Object.fromEntries(storage) : { [key]: structuredClone(storage.get(key)) }; },
    async set(entries) { for (const [key, value] of Object.entries(entries)) storage.set(key, structuredClone(value)); }
  };
  globalThis.chrome = { storage: { local } };
  globalThis.indexedDB = memoryIndexedDb(drafts);
  try {
    const oldFingerprint = await fingerprintDraft(original);
    const pending = { ...createHandoffMetadata(original.id, "save", Date.now(), "a".repeat(32), original.updatedAt, oldFingerprint), status: "finalize-pending", operationId: "O".repeat(43), claimIntentId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" };
    storage.set(handoffStorageKey(pending.handoffId), pending);
    const recovered = await findRecoverableHandoff(original.id, await fingerprintDraft(current), local, requestedAction);
    assert.equal(recovered.handoffId, pending.handoffId);
    const url = new URL(buildContinueUrl(ORIGIN, recovered.handoffId, "a".repeat(32), recovered, requestedAction));
    const cloudRef = { workspaceId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", manualId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", revisionId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", updatedAt: "2026-10-01T00:01:00.000Z", contentVersion: "a".repeat(32) };
    const session = new Map(); const messages = []; const requests = [];
    const button = { textContent: "", listeners: new Map(), addEventListener(type, callback) { this.listeners.set(type, callback); }, removeEventListener(type) { this.listeners.delete(type); } };
    const status = { textContent: "", className: "", focus() {} };
    const summaryNodes = new Map();
    const location = { hash: url.hash, pathname: url.pathname, search: url.search, origin: url.origin, href: url.href, assign(target) { this.href = target; } };
    const context = {
      document: { querySelector(selector) { return selector === "#onboarding" ? { dataset: { bootstrapEnabled: "true" } } : selector === "#status" ? status : selector.startsWith("#save-") ? (summaryNodes.get(selector) || (summaryNodes.set(selector, { focus() {} }), summaryNodes.get(selector))) : button; } },
      window: { addEventListener() {} }, location,
      history: { replaceState() { location.hash = ""; } },
      sessionStorage: { getItem(key) { return session.get(key) ?? null; }, setItem(key, value) { session.set(key, value); } },
      chrome: { runtime: { async sendMessage(_id, message) {
        messages.push(structuredClone(message));
        const result = await handleExternalCloudClaimMessage(message, { url: ORIGIN + "/onboarding/continue" });
        if (navigateAt === "before-post" && message.type === "handoff.finalize-pending") location.hash = "#handoff=" + "N".repeat(43);
        return result;
      } } },
      async fetch(path, options) {
        requests.push({ path, method: options.method, ...(options.method === "POST" ? { body: JSON.parse(options.body) } : {}) });
        if (withBranding && options.method === "PUT" && path === `/api/onboarding/claim-intents/${pending.claimIntentId}/branding/logo`) {
          assert.deepEqual(new Uint8Array(await options.body.arrayBuffer()), logoBytes, "only the freshly rasterized logo reaches the web");
          assert.equal(options.headers["X-Claim-Operation-Id"], pending.operationId);
          assert.equal(options.headers["X-Asset-Byte-Length"], String(logoBytes.length));
          return Response.json({ status: "ready", logoId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" });
        }
        if (options.method === "GET" && path === `/api/onboarding/claims/${pending.claimIntentId}?operationId=${pending.operationId}`) {
          if (serverStatus === "moved-401") {
            location.hash = "#handoff=" + "N".repeat(43);
            return Response.json({}, { status: 401 });
          }
          if (serverStatus === "moved-completed") {
            return { ok: true, status: 200, async json() {
              location.hash = "#handoff=" + "N".repeat(43);
              return { status: "completed", manualId: cloudRef.manualId, cloudRef };
            } };
          }
          if (serverStatus === "forbidden") return Response.json({ error: "CLAIM_INTENT_NOT_FOUND" }, { status: 404 });
          return Response.json(serverStatus === "completed" ? { status: "completed", manualId: cloudRef.manualId, cloudRef } : { status: serverStatus, claimIntentId: pending.claimIntentId, operationId: pending.operationId, workspaceId: cloudRef.workspaceId, expiresAt: pending.expiresAt });
        }
        if (options.method === "POST" && path === `/api/onboarding/claims/${pending.claimIntentId}` && serverStatus === "pending" && !changed) {
          return { ok: true, status: 200, async json() {
            if (navigateAt === "after-post") location.hash = "#handoff=" + "N".repeat(43);
            return { status: "claimed", manualId: cloudRef.manualId, cloudRef };
          } };
        }
        throw new Error("Unexpected cloud write: " + path);
      },
      crypto, URL, URLSearchParams, Date, TextEncoder, TextDecoder, Uint8Array, Blob, btoa, atob
    };
    runInNewContext(ONBOARDING_JS, context);
    assert.equal(typeof button.listeners.get("click"), "function", status.textContent);
    const running = button.listeners.get("click")();
    if (serverStatus === "pending" && !changed) {
      const confirmationDeadline = originalNow() + 5000;
      while (!summaryNodes.get("#save-confirm")?.onclick && originalNow() < confirmationDeadline) await new Promise(resolve => setTimeout(resolve, 5));
      assert.equal(typeof summaryNodes.get("#save-confirm")?.onclick, "function", status.textContent);
      assert.equal(requests.some(request => request.method !== "GET"), false, "pending retries wait for confirmation before uploads and finalize");
      if (confirmationWaitMs) {
        const afterWait = Date.now() + confirmationWaitMs;
        Date.now = () => afterWait;
        const prepareMessage = messages.find(message => message.type === "handoff.prepare");
        const expiredSnapshot = await handleExternalCloudClaimMessage({ ...prepareMessage, type: "handoff.logo.start" }, { url: ORIGIN + "/onboarding/continue" });
        assert.equal(expiredSnapshot.error, "DRAFT_CHANGED", "the original real extension snapshot has expired before confirmation");
      }
      summaryNodes.get("#save-confirm").onclick();
    }
    await running;
    assert.equal(messages.filter(message => message.type === "handoff.prepare").length, serverStatus === "pending" && !changed ? 2 : serverStatus === "pending" ? 1 : 0, "confirmed retries refresh snapshots; result recovery never prepares");
    assert.ok(messages.every((message) => message.action === "save"), "every recovery/claim message preserves the original save action");
    assert.equal(requests.filter((request) => request.path === "/api/onboarding/claim-intents").length, 0);
    assert.equal(requests.filter((request) => request.path === "/api/onboarding/bootstrap").length, 0);
    assert.equal(drafts.get(original.id).title, current.title);
    assert.equal(drafts.get(original.id).selectedStepId, "step-17");
    if (navigateAt || serverStatus.startsWith("moved-")) {
      assert.equal(location.href, url.href, "a previous 401 must not overwrite navigation");
      assert.equal(session.has("meccha-manual:product-login-return"), false);
      assert.equal(messages.some(message => message.type === "handoff.completed"), false, "do not finish the previous handoff");
      assert.equal(storage.get(handoffStorageKey(pending.handoffId)).status, "finalize-pending");
      assert.equal(drafts.get(original.id).cloudRef, undefined);
      return requests;
    }
    if (serverStatus === "expired") {
      assert.equal(storage.get(handoffStorageKey(pending.handoffId)).status, "expired");
      assert.equal(drafts.get(original.id).cloudRef, undefined);
      assert.equal(await findRecoverableHandoff(original.id, await fingerprintDraft(current), local, requestedAction), null);
      assert.equal(button.textContent, "この保存操作は期限切れです");
      assert.match(status.textContent, /もう一度保存・共有できます/);
      assert.equal(messages.filter((item) => item.type === "handoff.expired").length, 1);
      const requestCount = requests.length;
      const launchRevisit = new URL(url);
      const launchParams = new URLSearchParams(launchRevisit.hash.slice(1)); launchParams.set("launchId", "L".repeat(43)); launchRevisit.hash = launchParams.toString();
      for (const hash of [url.hash, launchRevisit.hash, ""]) {
        location.hash = hash;
        button.listeners.clear(); button.textContent="";button.disabled=false;button.onclick=null;status.textContent="";
        runInNewContext(ONBOARDING_JS, context);
        await Promise.resolve(); await Promise.resolve();
        assert.match(status.textContent, /もう一度保存・共有できます/, "terminal guidance survives queued page-ready callbacks");
        assert.equal(button.disabled, true);
        assert.equal(button.listeners.has("click"), false);
        assert.equal(requests.length, requestCount, "revisit and stripped-URL refresh never restart a terminal operation");
        assert.equal(button.textContent, "この保存操作は期限切れです");
        assert.equal(messages.filter((item) => item.type === "handoff.expired").length, 1);
      }
    } else if (serverStatus === "completed" || (serverStatus === "pending" && !changed)) {
      assert.equal(drafts.get(original.id).cloudRef.manualId, cloudRef.manualId);
      assert.equal(button.textContent, requestedAction === "share" ? "共有設定を開く" : "保存した手順書を開く");
      button.onclick();
      assert.equal(location.href, requestedAction === "share" ? `/manuals?shareManualId=${cloudRef.manualId}` : "/manuals#saved");
    } else {
      assert.equal(requests.length, 1, "changed local data never overwrites the old pending snapshot");
      assert.equal(storage.get(handoffStorageKey(pending.handoffId)).status, "finalize-pending");
      assert.equal(drafts.get(original.id).cloudRef, undefined);
    }
    return requests;
  } finally {
    Date.now = originalNow;
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; }
  }
}

test("Save response loss then Share recovers the old manual using GET only and preserves requested share destination", async () => {
  const calls = await runRecovery({ requestedAction: "share" });
  assert.deepEqual(calls.map((call) => call.method), ["GET"]);
});
test("Save response loss then local edit then Save recovers the old snapshot while preserving all new local edits", async () => {
  const calls = await runRecovery({ requestedAction: "save", changed: true });
  assert.deepEqual(calls.map((call) => call.method), ["GET"]);
});
test("pending Save then Share retries only the existing claim when the old snapshot still matches", async () => {
  const calls = await runRecovery({ requestedAction: "share", serverStatus: "pending" });
  assert.deepEqual(calls.map((call) => call.method), ["GET", "POST"]);
});
test("pending old snapshot with newer local edits blocks writes until the original result is known", async () => {
  await runRecovery({ requestedAction: "share", changed: true, serverStatus: "pending" });
});


test("onboarding transfers rasterized per-manual branding and uses natural bounded titles for new local steps", async () => {
  const requests = await runRecovery({ requestedAction: "save", serverStatus: "pending", withBranding: true });
  assert.deepEqual(requests.map((row) => row.method), ["GET", "PUT", "POST"]);
  const manual = requests.at(-1).body.manual;
  assert.deepEqual(manual.branding, { themeColor: "#a14eba", logoId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" });
  assert.equal(manual.steps[0].title, "保存を確認する");
  assert.equal(manual.steps[1].title, "操作の説明");
  assert.equal(Array.from(manual.steps[2].title).length, 128);
  assert.equal(JSON.stringify(manual).includes("logoDataUrl"), false);
});

test("confirmation after the real 10-minute snapshot TTL refreshes the logo snapshot and saves within the 15-minute handoff TTL", async () => {
  const requests = await runRecovery({ requestedAction: "save", serverStatus: "pending", withBranding: true, confirmationWaitMs: 11 * 60 * 1000 });
  assert.deepEqual(requests.map(row => row.method), ["GET", "PUT", "POST"]);
  assert.equal(requests.at(-1).body.manual.branding.logoId, "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee");
});

for (const navigateAt of ["before-post", "after-post"]) {
  test(`opening another operation leaves the previous save recoverable: ${navigateAt}`, async () => {
    const requests = await runRecovery({ requestedAction: "save", serverStatus: "pending", navigateAt });
    assert.deepEqual(requests.map(row => row.method), navigateAt === "before-post" ? ["GET"] : ["GET", "POST"]);
  });
}

for (const serverStatus of ["moved-401", "moved-completed"]) {
  test(`a different handoff is already opening when a previous status arrives: ${serverStatus}`, async () => {
    const requests = await runRecovery({ requestedAction: "save", serverStatus });
    assert.deepEqual(requests.map(row => row.method), ["GET"]);
  });
}

for (const requestedAction of ["save", "share"]) for (const changed of [false, true]) {
  test(`server-confirmed expiry releases ${requestedAction} recovery with changed local content=${changed}`, async () => {
    const calls = await runRecovery({ requestedAction, changed, serverStatus: "expired" });
    assert.deepEqual(calls.map((call) => call.method), ["GET"], "authenticated Web result is reconciled without new upload/finalize or extension networking");
  });
}
test("revoked claim permission preserves the unresolved handoff and all changed local content", async () => {
  const calls = await runRecovery({ requestedAction: "share", changed: true, serverStatus: "forbidden" });
  assert.deepEqual(calls.map((call) => call.method), ["GET"]);
});
