import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { cleanDraft, handleExternalCloudClaimMessage, safeMessage } from "../apps/extension/background/cloud-claim.js";
import { buildContinueUrl, canonicalDraftJson, createHandoffMetadata, findRecoverableHandoff, fingerprintDraft, handoffReadyStorageKey, handoffStorageKey, legacyFingerprintDraft, previousResultOnly, pruneExpiredHandoffs, withHandoffDraftLock } from "../apps/extension/editor/handoff.js";

const validMessage = { schema: "meccha-manual/cloud-claim-v2", type: "handoff.prepare", handoffId: "A".repeat(43), action: "save" };

test("external claim message schema rejects unknown fields and credential shaped values", () => {
  assert.equal(safeMessage(validMessage, "handoff.prepare"), true);
  assert.equal(safeMessage({ ...validMessage, type: "handoff.begin" }, "handoff.begin"), true);
  assert.equal(safeMessage({ ...validMessage, extra: true }, "handoff.prepare"), false);
  assert.equal(safeMessage({ ...validMessage, accessToken: "secret" }, "handoff.prepare"), false);
  assert.equal(safeMessage({ ...validMessage, type: "handoff.unknown" }, "handoff.unknown"), false);
  assert.equal(safeMessage({ schema: validMessage.schema, type: "handoff.finalize-pending", handoffId: validMessage.handoffId, action: "save", operationId: "O".repeat(43), claimIntentId: "00000000-0000-4000-8000-000000000000", draftFingerprint: "a".repeat(64) }, "handoff.finalize-pending"), true);
  assert.equal(safeMessage({ schema: validMessage.schema, type: "handoff.recovery", handoffId: validMessage.handoffId, action: "save" }, "handoff.recovery"), true);
});

test("draft validation fails closed instead of dropping invalid content", () => {
  const draft = { title: "手順書", description: "説明", steps: [{ id: "s1", order: 1, instruction: "保存する" }], screenshots: [{ id: "image", dataUrl: "data:image/png;base64,AA==", masks: [] }] };
  assert.deepEqual(cleanDraft(draft).steps, draft.steps);
  assert.equal(cleanDraft({ ...draft, steps: [...draft.steps, { id: "bad", order: 2, instruction: "x".repeat(501) }] }), null);
  assert.equal(cleanDraft({ ...draft, screenshots: [{ ...draft.screenshots[0], masks: [{ x: 0.9, y: 0, width: 0.2, height: 0.2 }] }] }), null);
  assert.equal(cleanDraft({ ...draft, steps: [{ ...draft.steps[0], screenshotId: "missing" }] }), null);
  assert.equal(cleanDraft({ ...draft, screenshots: [draft.screenshots[0], draft.screenshots[0]] }), null);
});

test("handoff metadata carries only a draft fingerprint for completion CAS", async () => {
  const draft = { id: "draft-1", title: "手順書", description: "説明", updatedAt: "2026-09-23T00:00:00.000Z", steps: [{ id: "s1", order: 1, instruction: "保存する", screenshotId: "image" }], screenshots: [{ id: "image", dataUrl: "data:image/png;base64,AA==", masks: [] }] };
  const fingerprint = await fingerprintDraft(draft);
  const metadata = createHandoffMetadata(draft.id, "save", Date.now(), "a".repeat(32), draft.updatedAt, fingerprint);
  assert.match(fingerprint, /^[a-f0-9]{64}$/);
  assert.equal(metadata.draftFingerprint, fingerprint);
  assert.equal(JSON.stringify(metadata).includes(draft.description), false);
  assert.notEqual(await fingerprintDraft({ ...draft, steps: [{ ...draft.steps[0], instruction: "別の内容" }] }), fingerprint);
  assert.equal(canonicalDraftJson(draft).includes(draft.screenshots[0].dataUrl), true);
});

test("draft fingerprint stays canonical across timestamp-only saves", async () => {
  const draft = { id: "draft-same-content", title: "手順書", description: "説明", updatedAt: "2026-09-23T00:00:00.000Z", steps: [{ id: "s1", order: 1, instruction: "保存する" }], screenshots: [] };
  assert.equal(await fingerprintDraft({ ...draft, updatedAt: "2026-09-23T00:01:00.000Z" }), await fingerprintDraft(draft));
});

test("expired completion-pending handoff remains available for cleanup recovery", async () => {
  const removed = [];
  await pruneExpiredHandoffs({
    async get() { return { "meccha-manual:handoff:pending": { status: "completion-pending", expiresAt: "2026-09-20T00:00:00.000Z" }, "meccha-manual:handoff:finalize": { status: "finalize-pending", expiresAt: "2026-09-20T00:00:00.000Z" }, "meccha-manual:handoff:old": { status: "active", expiresAt: "2026-09-20T00:00:00.000Z" } }; },
    async remove(keys) { removed.push(...keys); }
  }, Date.parse("2026-09-23T00:00:00.000Z"));
  assert.deepEqual(removed, ["meccha-manual:handoff:old"]);
});

test("pending handoff recovery is reused for the same draft even after a draft edit", async () => {
  const storage = {
    async get() { return {
      "meccha-manual:handoff:pending": {
        handoffId: "A".repeat(43), draftId: "draft-1", draftFingerprint: "b".repeat(64), outputAction: "save",
        status: "finalize-pending", operationId: "O".repeat(43), claimIntentId: "00000000-0000-4000-8000-000000000000"
      }
    }; }
  };
  const recovered = await findRecoverableHandoff("draft-1", "a".repeat(64), storage);
  assert.equal(recovered.handoffId, "A".repeat(43));
  assert.match(buildContinueUrl("https://meccha-manual-staging.meccha-iiyatsu.com", recovered.handoffId, "b".repeat(32), recovered), /operationId=O{43}&claimIntentId=00000000-0000-4000-8000-000000000000&draftFingerprint=b{64}$/);
});

test("fresh handoff is reused only for the same draft content and does not add recovery params", async () => {
  const fingerprint = "a".repeat(64);
  const storage = {
    async get() { return {
      "meccha-manual:handoff:fresh": {
        handoffId: "A".repeat(43), draftId: "draft-1", draftFingerprint: fingerprint, outputAction: "save",
        expiresAt: new Date(Date.now() + 60_000).toISOString()
      }
    }; }
  };
  const recovered = await findRecoverableHandoff("draft-1", fingerprint, storage);
  assert.equal(recovered.handoffId, "A".repeat(43));
  assert.doesNotMatch(buildContinueUrl("https://meccha-manual-staging.meccha-iiyatsu.com", recovered.handoffId, "b".repeat(32), recovered), /operationId=/);
  assert.equal(await findRecoverableHandoff("draft-1", "b".repeat(64), storage), null);
});

test("annotation canonical shape is compatible for legacy drafts and fails closed for invalid values", async () => {
  const draft = { id: "annotated", title: "手順書", description: "説明", updatedAt: "2026-09-23T00:00:00.000Z", steps: [], screenshots: [{ id: "image", dataUrl: "data:image/png;base64,AA==", masks: [] }] };
  const empty = { ...draft, screenshots: [{ ...draft.screenshots[0], annotations: [] }] };
  assert.equal(canonicalDraftJson(empty), canonicalDraftJson(draft));
  assert.equal(await legacyFingerprintDraft(empty), await legacyFingerprintDraft(draft));
  assert.equal(await legacyFingerprintDraft(empty), "8e4ab419c999c3986fa7b18fb253731cc068ec5d66592e5044c4e1a7c821f59e");
  assert.equal(await fingerprintDraft(empty), "36baaa2d9bee4191d06d656e82fd844840a43a6b12e5549a348fc1905edc45ff");
  assert.notEqual(await fingerprintDraft(empty), await legacyFingerprintDraft(empty));
  const annotated = { ...draft, screenshots: [{ ...draft.screenshots[0], annotations: [{ id: "a1", type: "rectangle", x: .1, y: .1, width: .2, height: .2, color: "#dc2626", strokeWidth: 3 }] }] };
  assert.match(canonicalDraftJson(annotated), /"annotations":/);
  assert.notEqual(await fingerprintDraft(annotated), await fingerprintDraft(draft));
  assert.notEqual(await legacyFingerprintDraft(annotated), await legacyFingerprintDraft(draft));
  assert.equal(cleanDraft({ ...annotated, screenshots: [{ ...annotated.screenshots[0], annotations: [{ id: "bad", type: "rectangle", x: "bad", y: .1, width: .2, height: .2 }] }] }), null);
  assert.throws(() => canonicalDraftJson({ ...draft, screenshots: [{ ...draft.screenshots[0], annotations: "bad" }] }));
});

test("share output keeps an explicit action through handoff recovery", async () => {
  const fingerprint = "a".repeat(64);
  const share = createHandoffMetadata("draft-share", "share", Date.now(), "b".repeat(32), "2026-09-23T00:00:00.000Z", fingerprint);
  assert.equal(share.outputAction, "share");
  assert.match(buildContinueUrl("https://meccha-manual-staging.meccha-iiyatsu.com", share.handoffId, share.extensionId, null, "share"), /#handoff=.*&extensionId=.*&action=share$/);
  assert.equal(safeMessage({ ...validMessage, action: "share" }, "handoff.prepare"), true);
});

test("Office output carries a required format through the auth handoff", async () => {
  const fingerprint = "c".repeat(64);
  const office = createHandoffMetadata("draft-office", "office", Date.now(), "c".repeat(32), "2026-09-23T00:00:00.000Z", fingerprint, "docx");
  assert.equal(office.officeFormat, "docx");
  const url = new URL(buildContinueUrl("https://meccha-manual-staging.meccha-iiyatsu.com", office.handoffId, office.extensionId, null, "office", "d".repeat(43), "docx"));
  assert.equal(url.hash.includes("action=office"), true);
  assert.equal(new URLSearchParams(url.hash.slice(1)).get("officeFormat"), "docx");
  assert.equal(safeMessage({ ...validMessage, type: "handoff.prepare", action: "office", officeFormat: "docx" }, "handoff.prepare"), true);
  assert.throws(() => createHandoffMetadata("draft-office", "office", Date.now(), "c".repeat(32), undefined, fingerprint), /office format/);
  assert.throws(() => buildContinueUrl("https://meccha-manual-staging.meccha-iiyatsu.com", office.handoffId, office.extensionId, null, "office", null, "xlsx"), /INVALID_OFFICE_FORMAT/);
});

test("PDF binds the launch to one revision and cannot switch between output actions", async () => {
  const origin = "https://meccha-manual-staging.meccha-iiyatsu.com";
  const extension = "a".repeat(32);
  const launch = "B".repeat(43);
  const fingerprint = "d".repeat(64);
  const pdf = createHandoffMetadata("local-pdf", "export_pdf", Date.now(), extension, undefined, fingerprint);
  const pending = { ...pdf, status: "finalize-pending", operationId: "C".repeat(43), claimIntentId: crypto.randomUUID() };
  const storage = { async get() { return { [handoffStorageKey(pdf.handoffId)]: pending }; } };
  const recover = (action, version = fingerprint) => findRecoverableHandoff(pdf.draftId, version, storage, action);
  assert.deepEqual(await recover("export_pdf"), pending);
  assert.equal(await recover("export_pdf", "e".repeat(64)), null);
  for (const action of ["save", "share"]) assert.equal(await recover(action), null);
  const link = (recovery, action, attempt = launch, format) => buildContinueUrl(origin, pdf.handoffId, extension, recovery, action, attempt, format);
  const fragment = new URLSearchParams(new URL(link(pending, "export_pdf")).hash.slice(1));
  assert.equal(fragment.get("action"), "export_pdf");
  assert.equal(fragment.get("launchId"), launch);
  assert.equal(fragment.has("officeFormat"), false);
  assert.equal(fragment.has("requestedAction"), false);
  assert.throws(() => link(null, "export_pdf", null), /INVALID_PDF_INTENT/u);
  assert.throws(() => link(null, "export_pdf", launch, "docx"));
  for (const next of ["save", "share"]) {
    assert.throws(() => link(pending, next), /INVALID_PDF_INTENT/u);
    assert.throws(() => link({ ...pending, outputAction: next }, "export_pdf"), /INVALID_PDF_INTENT/u);
  }
  assert.throws(() => link({ ...pending, officeFormat: "pptx" }, "export_pdf"), /INVALID_PDF_INTENT/u);
});

test("pending saves require a result-only check for changed content, output format, destination or expiry", async () => {
  const origin = "https://meccha-manual-staging.meccha-iiyatsu.com";
  const extension = "a".repeat(32), launch = "S".repeat(43);
  const draft = { id: "synthetic-pending", title: "研修用", description: "", updatedAt: "2026-10-03T00:00:00.000Z",
    steps: [{ id: "step", order: 1, instruction: "確認する", screenshotId: "image" }],
    screenshots: [{ id: "image", dataUrl: "synthetic-image", masks: [] }] };
  const edited = structuredClone(draft);
  edited.screenshots[0].masks.push({ x: 0.2, y: 0.1, width: 0.4, height: 0.3 });
  const fingerprint = await fingerprintDraft(draft);
  const outputs = [["save"], ["share"], ["export_pdf"], ["office", "docx"], ["office", "pptx"]];
  for (const [action, format] of outputs) {
    for (const status of ["finalize-pending", "completion-pending"]) {
      const pending = { ...createHandoffMetadata(draft.id, action, Date.now(), extension, draft.updatedAt, fingerprint, format),
        status, operationId: "R".repeat(43), claimIntentId: crypto.randomUUID() };
      const storage = { async get() { return { [handoffStorageKey(pending.handoffId)]: pending }; } };
      for (const [next, nextFormat] of outputs) {
        const same = (action === next && format === nextFormat) || (["save", "share"].includes(action) && ["save", "share"].includes(next));
        assert.equal(await previousResultOnly(draft, next, nextFormat, storage), same ? null : pending);
        if (same) assert.equal(await findRecoverableHandoff(draft.id, fingerprint, storage, next, nextFormat), pending);
        assert.equal(await previousResultOnly(edited, next, nextFormat, storage), pending, "a new mask changes the export edition");
      }
      const link = (entry, id = launch) => buildContinueUrl(origin, pending.handoffId, extension, entry, action, id, format, true);
      const hash = new URLSearchParams(new URL(link(pending)).hash.slice(1));
      assert.equal(hash.get("resultOnly"), "1");
      assert.equal(hash.get("action") ?? "save", action);
      assert.equal(hash.get("officeFormat"), format ?? null);
      assert.equal(hash.get("operationId"), pending.operationId);
      assert.equal(hash.get("claimIntentId"), pending.claimIntentId);
      assert.equal(hash.get("draftFingerprint"), fingerprint);
      assert.equal(hash.has("requestedAction"), false);
      assert.throws(() => link(pending, null));
      assert.throws(() => link({ ...pending, operationId: undefined }));
      assert.throws(() => link({ ...pending, status: "completed" }));
      pending.expiresAt = new Date(Date.now() - 1000).toISOString();
      assert.equal(await previousResultOnly(draft, action, format, storage), pending);
      assert.equal(await previousResultOnly({ ...draft, id: "different-draft" }, action, format, storage), null);
    }
  }
});

test("PDF rejects the wrong tab, pending action, cancellation and unconfirmed receipt before accessing a draft", async () => {
  const prev = globalThis.chrome;
  const handoffId = "P".repeat(43), launchId = "Q".repeat(43);
  const sender = { url: "https://meccha-manual-staging.meccha-iiyatsu.com/onboarding/continue", frameId: 0, tab: { id: 15 } };
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const identity = { draftFingerprint: "a".repeat(64), operationId: "J".repeat(43), claimIntentId: crypto.randomUUID() };
  const metadata = { ...identity, handoffId, draftId: "synthetic-pdf", expiresAt, status: "finalize-pending", outputAction: "export_pdf" };
  const ready = { handoffId, launchId, requestedAction: "export_pdf", tabId: 15, activationPolicy: "auto", expiresAt };
  const records = { [handoffStorageKey(handoffId)]: metadata, [handoffReadyStorageKey(handoffId, launchId)]: ready };
  const request = (type, change = {}, from = sender) => handleExternalCloudClaimMessage({
    schema: "meccha-manual/cloud-claim-v2", type, action: "export_pdf", handoffId, launchId, ...change
  }, from);
  globalThis.chrome = { storage: { local: { async get(key) { return { [key]: records[key] }; } } } };
  try {
    assert.equal((await request("handoff.recovery")).status, "finalize-pending");
    assert.equal((await request("handoff.begin", { officeFormat: "docx" })).error, "HANDOFF_REQUEST_REJECTED");
    assert.equal((await request("handoff.begin", { launchId: undefined })).error, "HANDOFF_REQUEST_REJECTED");
    const other = { ...sender, tab: { id: 16 } };
    for (const type of ["handoff.begin", "handoff.prepare", "handoff.recovery", "handoff.expired"]) {
      const response = await request(type, type === "handoff.expired" ? identity : {}, other);
      assert.equal(response.ok, false, type);
      assert.equal(response.draft, undefined);
      assert.equal(response.draftFingerprint, undefined);
    }
    assert.equal((await request("handoff.completed", { manualId: crypto.randomUUID() })).error, "RECOVERY_IDENTITY_REQUIRED");
    ready.activationPolicy = "cancelled";
    assert.equal((await request("handoff.recovery")).error, "RECOVERY_NOT_FOUND");
    ready.activationPolicy = "auto";
    ready.requestedAction = "save";
    assert.equal((await request("handoff.begin")).error, "HANDOFF_EXPIRED_OR_UNKNOWN");
    assert.equal((await request("handoff.prepare", { action: "save", launchId: undefined })).ok, false);
  } finally {
    if (prev === undefined) delete globalThis.chrome;
    else globalThis.chrome = prev;
  }
});

test("a separate recovery launch may only check its own result until its check deadline", async () => {
  const original = globalThis.chrome;
  const sender = { url: "https://meccha-manual-staging.meccha-iiyatsu.com/onboarding/continue", frameId: 0, tab: { id: 17 } };
  const records = {};
  const storage = {
    async get(key) { return key === null ? records : { [key]: records[key] }; },
    async remove(keys) { for (const key of keys) delete records[key]; }
  };
  globalThis.chrome = { storage: { local: storage } };
  try {
    for (const [action, officeFormat] of [["save"], ["share"], ["export_pdf"], ["office", "docx"]]) {
      const now = Date.now(), checkUntil = new Date(now + 60_000).toISOString();
      const metadata = createHandoffMetadata("fixture", action, now, "a".repeat(32), undefined, "c".repeat(64), officeFormat);
      const identity = { operationId: "M".repeat(43), claimIntentId: crypto.randomUUID(), draftFingerprint: metadata.draftFingerprint };
      const handoffId = metadata.handoffId, launchId = "N".repeat(43);
      const readyKey = handoffReadyStorageKey(handoffId, launchId);
      const handoff = records[handoffStorageKey(handoffId)] = { ...metadata, ...identity, status: "finalize-pending" };
      const ready = records[readyKey] = { handoffId, launchId, requestedAction: action, requestedOfficeFormat: officeFormat,
        tabId: sender.tab.id, activationPolicy: "auto", expiresAt: handoff.expiresAt, resultOnly: true, checkUntil };
      const request = (type, fields = {}, source = sender) => handleExternalCloudClaimMessage({
        schema: validMessage.schema, type, action, handoffId, launchId, ...(officeFormat && { officeFormat }), ...fields
      }, source);
      const check = () => request("handoff.recovery", { resultOnly: true });
      assert.equal((await check()).resultOnly, true);
      assert.equal((await request("handoff.recovery")).ok, false);
      assert.equal((await request("handoff.recovery", { resultOnly: true }, { ...sender, tab: { id: 18 } })).ok, false);
      for (const type of ["handoff.begin", "handoff.prepare", "handoff.finalize-pending"]) {
        const fields = type === "handoff.finalize-pending" ? identity : {};
        assert.equal((await request(type, fields)).ok, false, type);
        assert.equal((await request(type, { ...fields, launchId: undefined })).ok, false, type + " without a launch id");
      }
      ready.activationPolicy = "cancelled";
      assert.equal((await check()).ok, false);
      ready.activationPolicy = "auto";
      handoff.expiresAt = ready.expiresAt = new Date(now - 1_000).toISOString();
      await pruneExpiredHandoffs(storage, now);
      assert.equal((await check()).ok, true, "expired writes still allow checking an existing result");
      ready.checkUntil = new Date(now - 500).toISOString();
      assert.equal((await check()).ok, false, "the separate read deadline must be enforced");
      await pruneExpiredHandoffs(storage, now);
      assert.equal(records[readyKey], undefined);
      assert.equal(records[handoffStorageKey(handoffId)].status, "finalize-pending");
    }
  } finally {
    if (original === undefined) delete globalThis.chrome;
    else globalThis.chrome = original;
  }
});

test("Office output never adopts a pending save claim", async () => {
  const storage = {
    async get() { return {
      "meccha-manual:handoff:save": {
        handoffId: "E".repeat(43), draftId: "draft-office", draftFingerprint: "d".repeat(64), outputAction: "save",
        status: "finalize-pending", operationId: "P".repeat(43), claimIntentId: "00000000-0000-4000-8000-000000000000"
      },
      "meccha-manual:handoff:office": {
        handoffId: "F".repeat(43), draftId: "draft-office", draftFingerprint: "d".repeat(64), outputAction: "office", officeFormat: "pptx",
        status: "finalize-pending", operationId: "Q".repeat(43), claimIntentId: "11111111-1111-4111-8111-111111111111"
      }
    }; }
  };
  const selected = await findRecoverableHandoff("draft-office", "d".repeat(64), storage, "office", "pptx");
  assert.equal(selected.handoffId, "F".repeat(43));
  assert.equal(await findRecoverableHandoff("draft-office", "d".repeat(64), storage, "office", "docx"), null);
});

test("Office completion requires the authenticated claim identity and matching cloud receipt", async () => {
  const handoffId = "G".repeat(43);
  const manualId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const sender = { url: "https://meccha-manual-staging.meccha-iiyatsu.com/onboarding/continue" };
  const previousChrome = globalThis.chrome;
  globalThis.chrome = { storage: { local: { async get() { return {}; } } } };
  try {
    const message = { schema: "meccha-manual/cloud-claim-v2", type: "handoff.completed", handoffId, action: "office", officeFormat: "docx", manualId,
      cloudRef: { workspaceId: manualId, manualId, revisionId: manualId, updatedAt: "2026-10-03T00:00:00.000Z", contentVersion: "a".repeat(32), savedFingerprint: "a".repeat(64) } };
    assert.deepEqual(await handleExternalCloudClaimMessage(message, sender), { ok: false, error: "RECOVERY_IDENTITY_REQUIRED" });
  } finally {
    if (previousChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = previousChrome;
  }
});

test("Office completion rejects an active handoff even with a matching coordinator receipt", async () => {
  const handoffId = "H".repeat(43);
  const launchId = "L".repeat(43);
  const operationId = "O".repeat(43);
  const claimIntentId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const manualId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const draftFingerprint = "b".repeat(64);
  const metadata = {
    handoffId, draftId: "draft-office-active", outputAction: "office", officeFormat: "pptx", status: "active",
    expiresAt, draftUpdatedAt: "2026-10-03T00:00:00.000Z", draftFingerprint, operationId, claimIntentId
  };
  const ready = { handoffId, launchId, tabId: 7, activationPolicy: "active", expiresAt };
  const sender = { url: "https://meccha-manual-staging.meccha-iiyatsu.com/onboarding/continue", frameId: 0, tab: { id: 7 } };
  const previousChrome = globalThis.chrome;
  globalThis.chrome = { storage: { local: { async get(key) {
    return key === handoffStorageKey(handoffId) ? { [key]: metadata } : { [key]: ready };
  } } } };
  try {
    const message = { schema: "meccha-manual/cloud-claim-v2", type: "handoff.completed", handoffId, action: "office", officeFormat: "pptx", launchId,
      manualId, operationId, claimIntentId, draftFingerprint,
      cloudRef: { workspaceId: manualId, manualId, revisionId: manualId, updatedAt: "2026-10-03T00:00:00.000Z", contentVersion: "c".repeat(32) } };
    assert.deepEqual(await handleExternalCloudClaimMessage(message, sender), { ok: false, error: "RECOVERY_MISMATCH" });
  } finally {
    if (previousChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = previousChrome;
  }
});

test("Office completion accepts the Worker cloudRef shape and adds the local fingerprint receipt", async () => {
  const handoffId = "J".repeat(43);
  const launchId = "K".repeat(43);
  const operationId = "L".repeat(43);
  const claimIntentId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const manualId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
  const draftFingerprint = "d".repeat(64);
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const metadata = {
    handoffId, draftId: "draft-office-worker-shape", outputAction: "office", officeFormat: "docx", status: "finalize-pending",
    expiresAt, draftUpdatedAt: "2026-10-03T00:00:00.000Z", draftFingerprint, operationId, claimIntentId, sourceCloudRef: null
  };
  const ready = { handoffId, launchId, tabId: 11, activationPolicy: "active", expiresAt };
  const cloudRef = { workspaceId: manualId, manualId, revisionId: manualId, updatedAt: "2026-10-03T00:00:00.000Z", contentVersion: "e".repeat(32) };
  const records = new Map([[handoffStorageKey(handoffId), metadata], [handoffReadyStorageKey(handoffId, launchId), ready]]);
  const previousChrome = globalThis.chrome;
  const previousIndexedDB = globalThis.indexedDB;
  const storedKeys = [];
  globalThis.chrome = { storage: { local: {
    async get(key) {
      if (key === null) return Object.fromEntries(records);
      if (typeof key === "string") return records.has(key) ? { [key]: records.get(key) } : {};
      return {};
    },
    async set(values) { for (const [key, value] of Object.entries(values)) { records.set(key, value); storedKeys.push(key); } }
  } } };
  globalThis.indexedDB = { open() {
    const request = {};
    const transaction = {
      oncomplete: null,
      onerror: null,
      onabort: null,
      objectStore() {
        return {
          get() {
            const read = { result: { id: metadata.draftId } };
            queueMicrotask(() => { read.onsuccess?.(); queueMicrotask(() => transaction.oncomplete?.()); });
            return read;
          },
          put() {}
        };
      }
    };
    request.result = { transaction() { return transaction; }, close() {} };
    queueMicrotask(() => request.onsuccess?.());
    return request;
  } };
  try {
    const sender = { url: "https://meccha-manual-staging.meccha-iiyatsu.com/onboarding/continue", frameId: 0, tab: { id: 11 } };
    const message = { schema: "meccha-manual/cloud-claim-v2", type: "handoff.completed", handoffId, action: "office", officeFormat: "docx", launchId,
      manualId, operationId, claimIntentId, draftFingerprint, cloudRef };
    assert.deepEqual(await handleExternalCloudClaimMessage(message, sender), { ok: true, status: "completed" });
    const saved = records.get("meccha-manual:cloud-ref:" + metadata.draftId);
    assert.equal(saved.savedFingerprint, draftFingerprint);
    assert.equal("savedFingerprint" in cloudRef, false, "the Worker response does not carry the local receipt field");
    assert.ok(storedKeys.includes(handoffStorageKey(handoffId)));
    const mismatch = await handleExternalCloudClaimMessage({ ...message, draftFingerprint: "f".repeat(64) }, sender);
    assert.deepEqual(mismatch, { ok: false, error: "RECOVERY_MISMATCH" });
  } finally {
    if (previousChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = previousChrome;
    if (previousIndexedDB === undefined) delete globalThis.indexedDB;
    else globalThis.indexedDB = previousIndexedDB;
  }
});

test("guest claim rejects mismatched messages but recovers a pending draft across output actions", async () => {
  const handoffId = "A".repeat(43);
  const sender = { url: "https://meccha-manual-staging.meccha-iiyatsu.com/onboarding/continue" };
  const previousChrome = globalThis.chrome;
  globalThis.chrome = {
    storage: {
      local: {
        async get() {
          return { [`meccha-manual:handoff:${handoffId}`]: {
            handoffId, outputAction: "save", draftId: "draft-share", draftFingerprint: "a".repeat(64),
            expiresAt: new Date(Date.now() + 60_000).toISOString()
          } };
        }
      }
    }
  };
  try {
    assert.deepEqual(await handleExternalCloudClaimMessage({ ...validMessage, handoffId, action: "share" }, sender), { ok: false, error: "HANDOFF_EXPIRED_OR_UNKNOWN" });
  } finally {
    if (previousChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = previousChrome;
  }
  const fingerprint = "b".repeat(64);
  const storage = {
    async get() { return { [`meccha-manual:handoff:${handoffId}`]: {
      handoffId, draftId: "draft-share", draftFingerprint: fingerprint, outputAction: "share",
      status: "finalize-pending", operationId: "O".repeat(43), claimIntentId: "00000000-0000-4000-8000-000000000000"
    } }; }
  };
  assert.equal((await findRecoverableHandoff("draft-share", fingerprint, storage, "share")).outputAction, "share");
  const saveRecovery = await findRecoverableHandoff("draft-share", fingerprint, storage, "save");
  assert.equal(saveRecovery.outputAction, "share");
  const url = new URL(buildContinueUrl("https://meccha-manual-staging.meccha-iiyatsu.com", handoffId, "a".repeat(32), saveRecovery, "save"));
  const params = new URLSearchParams(url.hash.slice(1));
  assert.equal(params.get("action"), "share");
  assert.equal(params.get("requestedAction"), "save");
  assert.equal(params.get("operationId"), saveRecovery.operationId);
});

test("draft lock requires Web Locks and holds the callback across async work", async () => {
  const calls = [];
  const result = await withHandoffDraftLock("draft-1", async () => { calls.push("callback"); await Promise.resolve(); return "locked"; }, {
    locks: { async request(name, callback) { calls.push(name); return callback({ name }); } }
  });
  assert.equal(result, "locked");
  assert.deepEqual(calls, ["meccha-manual:handoff:draft:draft-1", "callback"]);
  await assert.rejects(() => withHandoffDraftLock("draft-1", async () => {}, {}), /HANDOFF_LOCK_UNAVAILABLE/);
});

test("completed handoff is not selected for a changed draft", async () => {
  const storage = {
    async get() { return {
      "meccha-manual:handoff:completed": {
        handoffId: "A".repeat(43), draftId: "draft-1", draftFingerprint: "b".repeat(64), outputAction: "save",
        status: "completed", operationId: "O".repeat(43), claimIntentId: "00000000-0000-4000-8000-000000000000", completedManualId: "manual-1"
      }
    }; }
  };
  assert.equal(await findRecoverableHandoff("draft-1", "a".repeat(64), storage), null);
});

test("D extension distribution is pinned to staging and version 0.2.11", async () => {
  const manifest = JSON.parse(await readFile("apps/extension/manifest.json", "utf8"));
  assert.equal(manifest.version, "0.2.11");
  assert.deepEqual(manifest.externally_connectable.matches, ["https://meccha-manual-staging.meccha-iiyatsu.com/*"]);
});


test("known pending, failed and unreviewed images block output instead of being dropped", async () => {
  const base = { id: "review", title: "確認", description: "", steps: [{ id: "s1", order: 1, instruction: "保存する" }], screenshots: [] };
  for (const status of ["queued", "capturing", "unavailable", "failed", "protected", "unknown"]) {
    assert.equal(cleanDraft({ ...base, steps: [{ ...base.steps[0], imageState: { status, version: 1 } }] }), null, status);
  }
  assert.ok(cleanDraft({ ...base, steps: [{ ...base.steps[0], imageState: { status: "none", version: 1 } }] }));
  assert.equal(cleanDraft({ ...base, steps: [{ ...base.steps[0], imageState: { status: "ready", version: 1 } }] }), null);
  const ready = { ...base, steps: [{ ...base.steps[0], screenshotId: "image", imageState: { status: "ready", version: 1 } }], screenshots: [{ id: "image", dataUrl: "data:image/png;base64,AA==", masks: [] }] };
  assert.ok(cleanDraft(ready));
  assert.equal(cleanDraft({ ...ready, steps: [{ ...ready.steps[0], imageState: { status: "none", version: 1 } }] }), null);
  assert.notEqual(await fingerprintDraft(ready), await fingerprintDraft({ ...ready, steps: [{ ...ready.steps[0], imageState: { status: "protected", version: 1 } }] }));
  assert.equal(await fingerprintDraft({ ...ready, editorState: { selectedStepId: "s1", zoom: 200 } }), await fingerprintDraft(ready));
});


test("output prunes orphan screenshots but rejects referenced pending privacy review independently of image state", () => {
  const image = { id: "image", dataUrl: "data:image/png;base64,AA==", masks: [] };
  const step = { id: "s1", order: 1, instruction: "確認する", screenshotId: "image", imageState: { status: "ready", version: 1 } };
  const draft = { title: "手順書", description: "", steps: [step], screenshots: [{ ...image, id: "orphan", privacyReview: { reviewRequired: true } }, image] };
  assert.deepEqual(cleanDraft(draft).screenshots.map((item) => item.id), ["image"]);
  assert.equal(cleanDraft({ ...draft, steps: [{ ...step, privacyReview: { reviewRequired: true } }] }), null);
  assert.equal(cleanDraft({ ...draft, screenshots: [{ ...image, privacyReview: { reviewRequired: true } }] }), null);
  assert.deepEqual(cleanDraft({ ...draft, steps: [{ id: "s1", order: 1, instruction: "説明のみ", imageState: { status: "none", version: 2 } }] }).screenshots, []);
});

test("raw capture review blocks cloud output until confirmation while retaining the same image bytes", () => {
  const review = { replacementCount: 0, protectedRegionCount: 0, reviewRequired: true, reasonCodes: ["manual_image_review"], replacements: [] };
  const image = { id: "raw-image", dataUrl: "data:image/jpeg;base64,AA==", masks: [], privacyReview: review };
  const step = { id: "raw-step", order: 1, instruction: "確認する", screenshotId: image.id, imageState: { status: "protected", reason: null, version: 1 }, privacyReview: review };
  const raw = { title: "手順書", description: "", steps: [step], screenshots: [image] };
  assert.equal(cleanDraft(raw), null, "未確認raw画像はcloud claimを拒否する");
  const originalDataUrl = raw.screenshots[0].dataUrl;
  const confirmedReview = { ...review, reviewRequired: false };
  const confirmed = { ...raw, steps: [{ ...step, imageState: { ...step.imageState, status: "ready" }, privacyReview: confirmedReview }], screenshots: [{ ...image, privacyReview: confirmedReview }] };
  const clean = cleanDraft(confirmed);
  assert.ok(clean, "利用者確認後はcloud claimできる");
  assert.equal(confirmed.screenshots[0].dataUrl, originalDataUrl, "確認は画像bytesを加工・差替えしない");
});


test("pending save is recovered before Share even when local content changed", async () => {
  for (const status of ["finalize-pending", "completion-pending"]) {
    const pending = { handoffId: "B".repeat(43), draftId: "draft-1", draftFingerprint: "a".repeat(64), outputAction: "save", status, operationId: "O".repeat(43), claimIntentId: "00000000-0000-4000-8000-000000000000" };
    const freshShare = { handoffId: "C".repeat(43), draftId: "draft-1", draftFingerprint: "b".repeat(64), outputAction: "share", expiresAt: new Date(Date.now() + 60000).toISOString() };
    const storage = { async get() { return { freshShare, pending }; } };
    const recovered = await findRecoverableHandoff("draft-1", "b".repeat(64), storage, "share");
    assert.equal(recovered.handoffId, pending.handoffId);
    assert.equal(recovered.draftFingerprint, pending.draftFingerprint);
    const params = new URLSearchParams(new URL(buildContinueUrl("https://meccha-manual-staging.meccha-iiyatsu.com", recovered.handoffId, "a".repeat(32), recovered, "share")).hash.slice(1));
    assert.equal(params.get("action"), null, "original save action remains canonical");
    assert.equal(params.get("requestedAction"), "share");
    assert.equal(params.get("draftFingerprint"), pending.draftFingerprint);
  }
});

test("local branding participates in the handoff fingerprint and prepares only bounded color/logo metadata", async () => {
  const draft = { id: "brand-local", title: "手順書", description: "", steps: [], screenshots: [], branding: { themeColor: "#A14EBA", logoDataUrl: "data:image/png;base64,AQ==" } };
  assert.deepEqual(cleanDraft(draft).branding, { themeColor: "#a14eba", hasLogo: true });
  assert.equal(JSON.stringify(cleanDraft(draft)).includes("base64"), false);
  assert.notEqual(await fingerprintDraft(draft), await fingerprintDraft({ ...draft, branding: { ...draft.branding, themeColor: "#123456" } }));
  assert.notEqual(await fingerprintDraft(draft), await fingerprintDraft({ ...draft, branding: { ...draft.branding, logoDataUrl: "data:image/png;base64,Ag==" } }));
  assert.notEqual(await fingerprintDraft(draft), await fingerprintDraft({ ...draft, branding: { themeColor: "#a14eba" } }));
  for (const branding of [null, [], { themeColor: "var(--accent)" }, { logoDataUrl: "https://other.invalid/logo.png" }, { logoDataUrl: "data:image/svg+xml;base64,AQ==" }, { themeColor: "#123456", externalUrl: "https://other.invalid" }, { logoDataUrl: "data:image/png;base64," + "A".repeat(14 * 1024 * 1024) }]) assert.equal(cleanDraft({ ...draft, branding }), null);
  assert.equal(safeMessage({ ...validMessage, type: "handoff.logo.start" }, "handoff.logo.start"), true);
  assert.equal(safeMessage({ ...validMessage, type: "handoff.logo.start", assetSlot: 0 }, "handoff.logo.start"), false);
  assert.equal(safeMessage({ ...validMessage, type: "handoff.logo.chunk", sequence: 0 }, "handoff.logo.chunk"), true);
});
