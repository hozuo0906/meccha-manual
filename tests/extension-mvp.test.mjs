import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { mergeCaptureEvents } from "../apps/extension/background/event-merge.js";
import { cleanDraft } from "../apps/extension/background/cloud-claim.js";
import { nextRecoveryJournal } from "../apps/extension/background/recovery-journal.js";
import { recoverWindowSession } from "../apps/extension/background/session-recovery.js";
import { isSensitiveInput, normalizeCaptureEvent, safeControlName, safeTargetLabel, selectionInstruction } from "../apps/extension/capture/privacy.js";
import { addMask, addStep, deleteStep, moveStep, removeMask, updateStepInstruction } from "../apps/extension/editor/draft-model.js";
import { proposeInstruction, proposedSteps, selectionField } from "../apps/extension/editor/step-cleanup.js";
import { VIEWPORTS, targetOuterBounds } from "../apps/extension/responsive/viewports.js";
import { applyResponsiveViewport, originalWindowSnapshot, restoreOriginalWindow } from "../apps/extension/responsive/window-lifecycle.js";

test("manifest uses required minimal MV3 permissions", async () => {
  const manifest = JSON.parse(await readFile(new URL("../apps/extension/manifest.json", import.meta.url), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.permissions.includes("activeTab"), true);
  assert.equal(manifest.permissions.includes("scripting"), true);
  assert.equal(manifest.permissions.includes("storage"), true);
  assert.equal(manifest.permissions.includes("debugger"), false);
  assert.equal(manifest.permissions.includes("tabs"), false);
  assert.deepEqual(manifest.host_permissions, ["https://meccha-manual-staging.meccha-iiyatsu.com/*"]);
  assert.deepEqual(manifest.content_scripts, [{
    matches: ["https://meccha-manual-staging.meccha-iiyatsu.com/onboarding/continue"],
    js: ["content/onboarding-access-return.js"],
    run_at: "document_start"
  }]);
});

test("original state and bounds form a serializable suspension-safe snapshot", () => {
  assert.deepEqual(originalWindowSnapshot({ id: 9, left: 1, top: 2, width: 1200, height: 800, state: "maximized", ignored: true }), { id: 9, left: 1, top: 2, width: 1200, height: 800, state: "maximized" });
});

test("responsive lifecycle normalizes before bounds and verifies corrected inner viewport", async () => {
  const calls = [];
  let state = "maximized";
  let bounds = { width: 1200, height: 800 };
  const windowsApi = {
    get: async () => ({ id: 9, state, ...bounds }),
    update: async (_id, update) => { calls.push(update); if (update.state) state = update.state; bounds = { ...bounds, ...update }; }
  };
  const measurements = [{ innerWidth: 1180, innerHeight: 720 }, { innerWidth: 380, innerHeight: 834 }, { innerWidth: 390, innerHeight: 844 }];
  const result = await applyResponsiveViewport({ windowId: 9, tabId: 3, viewport: VIEWPORTS.smartphonePortrait, windowsApi, measure: async () => measurements.shift() });
  assert.deepEqual(calls[0], { state: "normal" });
  assert.equal(calls.length, 3);
  assert.deepEqual(result, { actual: { innerWidth: 390, innerHeight: 844 }, attempts: 2 });
});

test("responsive correction is bounded and fails closed when clamped", async () => {
  let updates = 0;
  const windowsApi = { get: async () => ({ id: 1, state: "normal", width: 500, height: 500 }), update: async () => { updates += 1; } };
  await assert.rejects(applyResponsiveViewport({ windowId: 1, tabId: 1, viewport: VIEWPORTS.tabletPortrait, windowsApi, measure: async () => ({ innerWidth: 400, innerHeight: 400 }) }), /RESPONSIVE_VIEWPORT_UNAVAILABLE/);
  assert.equal(updates, 3);
});

test("phone portrait allows only a stable browser minimum width at the correct height", async () => {
  const resize = async ({ widths = [451, 451, 451], height = 844, clamped = true, viewport = VIEWPORTS.smartphonePortrait } = {}) => {
    let current = { id: 1, width: 1350, height: 930, state: "normal" };
    let attempt = -1;
    const windowsApi = {
      get: async () => current,
      update: async (_id, bounds) => {
        attempt += 1;
        current = { ...current, ...bounds, width: clamped ? widths[attempt] + 436 : bounds.width };
      }
    };
    const measure = async () => attempt < 0
      ? { innerWidth: 914, innerHeight: 840 } : { innerWidth: widths[attempt], innerHeight: height };
    return applyResponsiveViewport({ windowId: 1, tabId: 3, viewport, windowsApi, measure });
  };
  assert.deepEqual(await resize(), { actual: { innerWidth: 451, innerHeight: 844 }, attempts: 3 });
  assert.equal((await resize({ widths: [451, 451, 390] })).actual.innerWidth, 390);
  for (const options of [
    { widths: [481, 481, 481] }, { widths: [451, 462, 451] }, { widths: [375, 375, 375] },
    { height: 780 }, { clamped: false }, { viewport: VIEWPORTS.tabletPortrait }
  ]) await assert.rejects(resize(options), /RESPONSIVE_VIEWPORT_UNAVAILABLE/);
});

test("a late side panel height correction must settle without a fourth window resize", async () => {
  const run = async (overrides = {}) => {
    const sizes = [[1180,813], [788,844], [402,836], [402,844], overrides.inner ?? [402,844]];
    let reads = 0, writes = 0;
    let current = { id: 1, width: 1180, height: 900, state: "normal" };
    const windowsApi = {
      get: async () => reads === 5 ? { ...current, ...overrides.outer } : current,
      async update(id, bounds) {
        assert.equal(id, 1);
        assert.ok(++writes <= 3);
        current = { ...current, ...bounds, width: Math.max(788, bounds.width) };
      }
    };
    const measure = async () => {
      const [innerWidth, innerHeight] = sizes[reads++];
      return { innerWidth, innerHeight };
    };
    const result = await applyResponsiveViewport({ windowId: 1, tabId: 3, viewport: VIEWPORTS.smartphonePortrait, windowsApi, measure });
    assert.equal(reads, 5);
    assert.equal(writes, 3);
    return result;
  };
  assert.deepEqual(await run(), { attempts: 3, actual: { innerWidth: 402, innerHeight: 844 } });
  for (const changed of [{ inner: [402,836] }, { inner: [403,844] }, { outer: { width: 800 } }, { outer: { height: 953 } }, { outer: { state: "maximized" } }]) {
    await assert.rejects(run(changed), /RESPONSIVE_VIEWPORT_UNAVAILABLE/);
  }
});

test("restore returns to normal, restores bounds, then restores non-normal state", async () => {
  const calls = [];
  const windowsApi = { get: async () => ({ state: "fullscreen" }), update: async (_id, value) => { calls.push(value); } };
  await restoreOriginalWindow({ id: 1, left: 2, top: 3, width: 1000, height: 700, state: "maximized" }, windowsApi);
  assert.deepEqual(calls, [{ state: "normal" }, { left: 2, top: 3, width: 1000, height: 700 }, { state: "maximized" }]);
});

test("restore failure retains a retryable session instead of clearing recovery data", async () => {
  const persisted = [];
  const session = { id: "capture", originalWindow: { id: 1, state: "normal" }, events: [{ kind: "click" }] };
  const result = await recoverWindowSession(session, { persist: async (value) => persisted.push(value), restore: async () => { throw new Error("window unavailable"); } });
  assert.deepEqual(result, { restored: false });
  assert.equal(persisted.at(-1).restorePending, true);
  assert.equal(persisted.at(-1).phase, "restore_pending");
  assert.deepEqual(persisted.at(-1).events, session.events);
});

test("all five responsive modes remain available", () => {
  assert.deepEqual(Object.keys(VIEWPORTS), ["pc", "smartphonePortrait", "smartphoneLandscape", "tabletPortrait", "tabletLandscape"]);
  assert.deepEqual(targetOuterBounds(VIEWPORTS.smartphonePortrait, { innerWidth: 1000, innerHeight: 700 }, { width: 1016, height: 788 }), { width: 406, height: 932 });
});

test("input values and dynamic input metadata never enter normalized events", () => {
  const event = normalizeCaptureEvent({ kind: "input", at: 1, eventId: "frame:1", target: { tagName: "input", ariaLabel: "秘密の値", associatedLabel: "秘密の値", placeholder: "秘密の値", value: "秘密の値" } });
  assert.deepEqual(event, { kind: "input", at: 1, label: "入力欄", eventId: "frame:1" });
  assert.equal(JSON.stringify(event).includes("秘密の値"), false);
});

test("only exact visible native-select labels become local purposes and survive recovery", () => {
  const labels = [
    ["状態", "state"], ["ステータス", "status"], ["カテゴリ", "category"], ["カテゴリー", "categoryLong"],
    ["種類", "type"], ["並び順", "sortOrder"], ["表示件数", "pageSize"]
  ];
  for (const [label, purpose] of labels) {
    for (const suffix of ["", " 必須", " 任意"]) {
      const target = { tagName: "select", privateValueContext: false, id: "filter-select",
        associatedLabel: label + suffix, value: "SYNTHETIC-VALUE", option: "SYNTHETIC-OPTION" };
      const raw = { kind: "input", eventId: "fixture:1", at: 1, target, selectionPurpose: "wrong" };
      const event = normalizeCaptureEvent(raw);
      assert.deepEqual(event, { kind: "input", eventId: "fixture:1", at: 1, label: "選択欄", selectionPurpose: purpose });
      assert.equal(selectionInstruction(event.selectionPurpose), `「${label}」で項目を選びます。`);
      const journal = nextRecoveryJournal(null, { sessionId: "fixture", events: [raw] });
      const restored = nextRecoveryJournal(journal, { sessionId: "fixture", events: [event] });
      assert.deepEqual(mergeCaptureEvents({ events: [] }, restored.events).events, [event]);
    }
  }
});

test("select purposes never accept private, ambiguous, value-derived or arbitrary metadata", () => {
  const base = { tagName: "select", privateValueContext: false, id: "fixture", associatedLabel: "状態" };
  const normalize = (changes) => normalizeCaptureEvent({ kind: "input", at: 1, label: "選択欄",
    selectionPurpose: "status", target: { ...base, ...changes } });
  for (const associatedLabel of [" 状態", "状態 ", "状態必須", "状態  必須", "状態\n必須", "状態 任意 必須",
    "状態（任意）", "状\u200b態", "ｽﾃｰﾀｽ", "状態：顧客名", "予約種別", "種類 任意\u0000", "constructor", ["状態"], null]) {
    assert.deepEqual(normalize({ associatedLabel }), { kind: "input", at: 1, label: "選択欄" });
  }
  for (const change of [
    { privateValueContext: true }, { privateValueContext: undefined }, { id: "" }, { role: "combobox" },
    { ariaLabel: "状態" }, { associatedLabel: undefined, value: "状態", title: "状態", visibleText: "状態" },
    { tagName: "input", type: "checkbox" }, { tagName: "div", role: "combobox" }
  ]) assert.deepEqual(normalize(change), { kind: "input", at: 1, label: "選択欄" });
  for (const change of [{ name: "access_token" }, { id: "secret" }, { autocomplete: "cc-number" },
    { type: "password" }, { ariaLabel: "暗証番号" }, { associatedLabel: "状態 認証コード" }]) {
    const event = normalize(change);
    assert.deepEqual(event, { kind: "input", at: 1, label: "保護された入力欄" });
    assert.deepEqual(normalizeCaptureEvent(event), event);
  }
  for (const purpose of ["状態", "unknown", "__proto__", "toString", "state\n", ["state"], null]) {
    const event = normalizeCaptureEvent({ kind: "input", at: 1, label: "選択欄", selectionPurpose: purpose });
    assert.deepEqual(event, { kind: "input", at: 1, label: "選択欄" });
    assert.equal(selectionInstruction(purpose), "選択欄から項目を選ぶ");
  }
  assert.equal(normalizeCaptureEvent({ kind: "input", label: "入力欄", selectionPurpose: "state" }).selectionPurpose, undefined);
  assert.equal(normalizeCaptureEvent({ kind: "input", label: "選択欄", selectionPurpose: "state", value: "extra" }).selectionPurpose, undefined);
  assert.equal(normalizeCaptureEvent({ kind: "click", target: base, selectionPurpose: "state" }).selectionPurpose, undefined);
});

test("cloud metadata keeps the fixed instruction but never the local select classification", () => {
  const event = normalizeCaptureEvent({ kind: "input", at: 1, eventId: "fixture:1", target: {
    tagName: "select", id: "status", privateValueContext: false, associatedLabel: "ステータス 必須"
  } });
  const step = { id: "first", order: 1, instruction: selectionInstruction(event.selectionPurpose) };
  const metadata = cleanDraft({ title: "手順書", description: "", steps: [{ ...step, ...event }], screenshots: [] });
  assert.deepEqual(metadata.steps, [{ id: "first", order: 1, instruction: "「ステータス」で項目を選びます。" }]);
});

test("associated labels participate in sensitive classification", () => {
  for (const target of [{ type: "password" }, { autocomplete: "cc-number" }, { name: "access_token" }, { associatedLabel: "個人番号" }, { associatedLabel: "カード CVC" }, { ariaLabel: "eyJabcdefghijk.payload.signature" }, { associatedLabel: "4111 1111 1111 1111" }]) {
    assert.equal(isSensitiveInput(target), true);
    assert.equal(normalizeCaptureEvent({ kind: "input", at: 1, target }).label, "保護された入力欄");
  }
});

test("click labels use only short control names and fall back for values or sensitive candidates", () => {
  assert.equal(safeTargetLabel({ tagName: "button", visibleText: "参照" }), "参照");
  assert.equal(safeTargetLabel({ tagName: "button", ariaLabel: "保存" }), "保存");
  assert.equal(safeTargetLabel({ tagName: "button", ariaLabel: "保存 SECRET_VALUE" }), "ボタン");
  assert.equal(safeTargetLabel({ role: "link", ariaLabel: "顧客名 12345" }), "顧客名 12345");
  assert.equal(safeTargetLabel({ role: "menuitem", associatedLabel: "利用者の入力" }), "利用者の入力");
  assert.equal(safeTargetLabel({ tagName: "button", ariaLabel: "user@example.com" }), "ボタン");
  assert.equal(safeTargetLabel({ tagName: "button", ariaLabel: "012-3456-7890" }), "ボタン");
  assert.equal(safeTargetLabel({ tagName: "button", ariaLabel: "a".repeat(41) }), "ボタン");
  assert.equal(safeControlName({ tagName: "select", ariaLabel: "参照" }), null);
  assert.equal(safeTargetLabel({ tagName: "input", type: "button", ariaLabel: "参照", controlCaption: "参照" }), "参照");
  assert.equal(safeTargetLabel({ tagName: "input", type: "submit", controlCaption: "送信" }), "送信");
  assert.equal(safeTargetLabel({ tagName: "input", type: "image", imageAlt: "画像で検索" }), "画像で検索");
  assert.equal(safeTargetLabel({ tagName: "input", type: "button", controlCaption: "user@example.com" }), "ボタン");
  assert.equal(safeTargetLabel({ tagName: "input", type: "text", controlCaption: "利用者が入力した値" }), "入力欄");
  assert.equal(safeTargetLabel({ tagName: "button", ariaLabel: "任意の個人情報" }), "任意の個人情報");
  assert.equal(safeTargetLabel({ tagName: "input", type: "text", ariaLabel: "利用者が入力した値" }), "入力欄");
  const normalized = normalizeCaptureEvent({ kind: "click", at: 1, eventId: "click:1", target: {
    tagName: "button", ariaLabel: "参照", associatedLabel: "問い合わせ本文", placeholder: "秘密の入力値"
  } });
  assert.deepEqual(normalized, { kind: "click", at: 1, label: "参照", labelSource: "caption", eventId: "click:1" });
  assert.equal(JSON.stringify(normalized).includes("問い合わせ本文"), false);
  assert.deepEqual(normalizeCaptureEvent({ kind: "click", at: 2, target: { role: "menuitem" } }), { kind: "click", at: 2, label: "メニュー" });
  assert.deepEqual(normalizeCaptureEvent({ kind: "click", at: 3, target: { tagName: "button", ariaLabel: "メニュー" } }), { kind: "click", at: 3, label: "メニュー", labelSource: "caption" });
  assert.deepEqual(normalizeCaptureEvent({ kind: "click", at: 4, target: { tagName: "button", ariaLabel: "入力欄" } }), { kind: "click", at: 4, label: "入力欄", labelSource: "caption" });
  const journal = nextRecoveryJournal(null, { sessionId: "caption-provenance", events: [normalized] });
  assert.deepEqual(journal.events[0], normalized, "recovery journal must retain validated caption provenance");
  assert.deepEqual(normalizeCaptureEvent({ kind: "click", at: 5, label: "user@example.com", labelSource: "caption" }), { kind: "click", at: 5, label: "操作対象" }, "untrusted caption provenance must be revalidated");
});

test("click labels reject URL-shaped captions without a fixed TLD allowlist", () => {
  const urlCaptions = [
    "tenant.example.dev",
    "portal.example.io/path?query=1#fragment",
    "customer.example.co.uk:443",
    "https://tenant.example.dev/path",
    "ftp://portal.example.io/resource",
    "127.0.0.1:8080/health",
    "[::1]:443/health",
    "https://例え.テスト/ページ",
    "tenant.example.\ndev",
    "Open (tenant.example.dev)",
    "参照：https://tenant.example.dev/path",
    "参照（portal.example.io）"
  ];
  for (const ariaLabel of urlCaptions) {
    assert.equal(safeTargetLabel({ tagName: "button", ariaLabel }), "ボタン", ariaLabel);
  }
  assert.equal(safeTargetLabel({ tagName: "button", ariaLabel: "参照" }), "参照");
});

test("click labels reject decorated schemes, IP addresses, and international phone numbers", () => {
  for (const ariaLabel of [
    "参照：about:blank",
    "参照：mailto:alice@localhost",
    "参照：tel:+81-3-0000-0000",
    "参照：data:text/plain,hello",
    "参照：[2001:db8::1]:443/admin",
    "参照：127.0.0.1:8080/health",
    "+33 1 42 68 53 00",
    "+1 (202) 555-0182",
    "00 44 20 7946 0958"
  ]) {
    assert.equal(safeTargetLabel({ tagName: "button", ariaLabel }), "ボタン", ariaLabel);
  }
});

test("click labels reject compatibility-normalized phone, postal, and card values", () => {
  for (const ariaLabel of [
    "０９０－１２３４－５６７８",
    "１２３－４５６７",
    "４１１１ １１１１ １１１１ １１１１"
  ]) {
    assert.equal(safeTargetLabel({ tagName: "button", ariaLabel }), "ボタン", ariaLabel);
  }
});

test("click labels reject email-shaped captions on single-label domains", () => {
  for (const ariaLabel of ["alice@localhost", "user@intranet", "参照：alice@localhost"]) {
    assert.equal(safeTargetLabel({ tagName: "button", ariaLabel }), "ボタン", ariaLabel);
  }
});

test("click caption privacy checks remove invisible format characters before detection", () => {
  for (const ariaLabel of [
    "alice@lo\u200bcalhost",
    "to\u200bken",
    "03(1234)5678",
    "03(12\u200b34)5678"
  ]) {
    assert.equal(safeTargetLabel({ tagName: "button", ariaLabel }), "ボタン", ariaLabel);
  }
});

test("click caption privacy checks reject Unicode mailboxes and domestic phone formatting", () => {
  for (const ariaLabel of ["山田@localhost", "利用者@社内", "03(1234)5678", "+81 (3) 1234-5678"]) {
    assert.equal(safeTargetLabel({ tagName: "button", ariaLabel }), "ボタン", ariaLabel);
  }
});

test("click caption privacy checks compact layout whitespace for email detection", () => {
  for (const ariaLabel of ["alice@\nlocalhost", "alice@\u2028localhost", "alice@ localhost", "利用者@\n社内", "利用者@\u2028社内"]) {
    assert.equal(safeTargetLabel({ tagName: "button", ariaLabel }), "ボタン", ariaLabel);
  }
  assert.equal(safeTargetLabel({ tagName: "button", ariaLabel: "保存 @ 次へ" }), "保存 @ 次へ");
});

test("click caption privacy checks every at-sign layout candidate", () => {
  const newline = String.fromCharCode(0x0a);
  const ordinaryCaption = "保存 @ 次へ / 進む @ 戻る";
  assert.equal(safeTargetLabel({ tagName: "button", ariaLabel: `view @ next alice${newline}@localhost` }), "ボタン");
  assert.equal(safeTargetLabel({ tagName: "button", ariaLabel: `alice${newline}@localhost view @ next` }), "ボタン");
  assert.equal(safeTargetLabel({ tagName: "button", ariaLabel: ordinaryCaption }), ordinaryCaption);
});

test("click caption privacy checks email boundaries across controls, marks, and mailbox scripts", () => {
  const controls = {
    c0: String.fromCharCode(0x0a),
    c1: String.fromCharCode(0x80),
    cf: "\u200b",
    mark: "\u034f",
  };
  const mailboxCases = [
    ["ASCII local before @", "alice{gap}@localhost"],
    ["ASCII domain after @", "alice@{gap}localhost"],
    ["Japanese local before @", "利用者{gap}@社内"],
    ["Japanese domain after @", "利用者@{gap}社内"],
  ];
  for (const [name, template] of mailboxCases) {
    for (const [controlName, gap] of Object.entries(controls)) {
      const value = template.replace("{gap}", gap);
      assert.equal(safeTargetLabel({ tagName: "button", ariaLabel: value }), "ボタン", `${name} ${controlName}`);
    }
  }

  const mailboxBodies = [
    ["ASCII", "alice", "localhost"],
    ["Japanese", "利用者", "社内"],
  ];
  const insertionCases = [
    ["local start", (local, domain, gap) => `${gap}${local}@${domain}`],
    ["local middle", (local, domain, gap) => `${local.slice(0, 2)}${gap}${local.slice(2)}@${domain}`],
    ["local end", (local, domain, gap) => `${local}${gap}@${domain}`],
    ["domain start", (local, domain, gap) => `${local}@${gap}${domain}`],
    ["domain middle", (local, domain, gap) => `${local}@${domain.slice(0, 2)}${gap}${domain.slice(2)}`],
    ["domain end", (local, domain, gap) => `${local}@${domain}${gap}`],
  ];
  for (const [scriptName, local, domain] of mailboxBodies) {
    for (const [positionName, build] of insertionCases) {
      for (const [controlName, gap] of Object.entries({ lf: "\n", space: " ", ...controls })) {
        const value = build(local, domain, gap);
        assert.equal(safeTargetLabel({ tagName: "button", ariaLabel: value }), "ボタン", `${scriptName} ${positionName} ${controlName}`);
      }
    }
  }

  for (const [controlName, gap] of Object.entries(controls)) {
    const ariaLabel = `保存${gap} @ 次へ`;
    const expected = ariaLabel.replace(/[\p{Cc}]/gu, " ").replace(/\s+/gu, " ").trim().replace(/\p{Cf}/gu, "");
    assert.equal(safeTargetLabel({ tagName: "button", ariaLabel }), expected, `${controlName} ordinary layout`);
  }

  for (const ariaLabel of [
    `alice${controls.c1}@localhost`,
    `alice${controls.cf}@localhost`,
    `alice${controls.mark}@localhost`,
    `alice@${controls.c1}localhost`,
    `alice@${controls.cf}localhost`,
    `alice@${controls.mark}localhost`,
  ]) {
    assert.equal(safeTargetLabel({ tagName: "button", ariaLabel }), "ボタン", JSON.stringify(ariaLabel));
  }
});

test("click caption privacy checks combining-mark mailboxes and all Unicode Cc controls", () => {
  for (const ariaLabel of [
    "उपयोगकर्ता@\nआंतरिक",
    "to\u0080ken",
    "090-12\u008034-5678"
  ]) {
    assert.equal(safeTargetLabel({ tagName: "button", ariaLabel }), "ボタン", ariaLabel);
  }
});

test("click caption privacy checks Unicode decimal digits beyond NFKC", () => {
  const adlamPhone = String.fromCodePoint(...[0, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8].map((digit) => 0x1e950 + digit));
  for (const ariaLabel of [
    "٠٩٠-١٢٣٤-٥٦٧٨",
    "۰۹۰-۱۲۳۴-۵۶۷۸",
    "١٢٣-٤٥٦٧",
    "۴۱۱۱ ۱۱۱۱ ۱۱۱۱ ۱۱۱۱",
    adlamPhone
  ]) {
    assert.equal(safeTargetLabel({ tagName: "button", ariaLabel }), "ボタン", ariaLabel);
  }
});

test("click caption privacy checks enforce the returned caption boundary after format-character removal", () => {
  const caption = safeTargetLabel({ tagName: "button", ariaLabel: "保存" + "\u200b".repeat(100) });
  assert.equal(caption, "保存");
  assert.ok(Array.from(caption).length <= 40);
});

test("click labels keep ordinary punctuated captions while rejecting valid international hostnames", () => {
  assert.equal(safeTargetLabel({ tagName: "button", ariaLabel: "詳細." }), "詳細.");
  assert.equal(safeTargetLabel({ tagName: "button", ariaLabel: "次へ..." }), "次へ...");
  assert.equal(safeTargetLabel({ tagName: "button", ariaLabel: "例え.テスト" }), "ボタン");
});

test("all caption sources reject the existing sensitive-name vocabulary", () => {
  for (const field of ["visibleText", "title", "controlCaption", "imageAlt"]) {
    for (const caption of ["PIN 1234", "auth 1234", "Use card ending 1234", "credit 1234"]) {
      assert.equal(safeTargetLabel({ tagName: "button", [field]: caption }), "ボタン", `${field}: ${caption}`);
    }
  }
});

test("persisted instructions distinguish caption provenance from semantic fallback", async () => {
  const source = await readFile(new URL("../apps/extension/background/service-worker.js", import.meta.url), "utf8");
  assert.match(source, /const semanticLabels = new Set\(/);
  assert.match(source, /semanticLabels\.has\(event\.label\)/);
  assert.match(source, /event\.labelSource === "caption"/);
});

test("recorded fallback actions use only known templates and retain the omitted direction in either style", () => {
  const link = { kind: "click", instruction: "リンクを操作する", target: { value: "値は使わない" } };
  assert.equal(proposeInstruction(link, { scroll: "下" }), "対象のリンクを開きます。\n見つからない場合は下にスクロールしてください。");
  assert.equal(proposeInstruction(link, { scroll: "下", polite: false }), "リンクを操作する\n見つからない場合は下にスクロールする");
  assert.equal(proposeInstruction(link, { scroll: "不明" }), "対象のリンクを開きます。");
  for (const label of ["ボタン", "メニュー", "入力欄", "選択欄", "ファイル選択", "保護された入力欄", "操作対象"]) {
    const step = { kind: "click", instruction: label + "を操作する" };
    assert.match(proposeInstruction(step), /ます。$/u);
    assert.equal(proposeInstruction(step, { polite: false }), step.instruction);
  }
  const click = { kind: "click", instruction: "【登録】をクリック" };
  const navigation = { kind: "navigation", instruction: "次のページへ移動する" };
  assert.equal(proposeInstruction(navigation, { previous: click }), "「登録」をクリックした後の画面を確認します。");
  assert.equal(proposeInstruction(navigation), "切り替わった画面を確認します。");
  assert.equal(proposeInstruction({ ...navigation, instruction: "「登録完了」を確認します。" }), undefined);
  for (const instruction of ["リンクを操作する ", "独自リンクを操作する", "リンクを操作する\n追記", "【登録】をクリック\n社内用"]) {
    assert.equal(proposeInstruction({ kind: "click", instruction }, { scroll: "下" }), undefined);
  }
});

test("only author-supplied option names complete selection templates, even on an already shortened draft", () => {
  const step = { kind: "input", instruction: selectionInstruction("state"), value: "推測しない", label: "推測しない" };
  const note = "\n見つからない場合は右にスクロールしてください。";
  const copy = { ...step, instruction: proposeInstruction(step, { scroll: "右" }) };
  assert.equal(copy.instruction, "「状態」で項目を選びます。" + note);
  assert.equal(selectionField(copy), "「状態」");
  assert.equal(proposeInstruction(copy, { optionName: " 仮予約 ", scroll: "下" }), "「状態」で「仮予約」を選びます。" + note);
  assert.equal(proposeInstruction(copy, { optionName: "　 " }), copy.instruction);
  const generic = { ...step, instruction: "選択欄で該当する項目を選びます。\n見つからない場合は上にスクロールする" };
  assert.equal(selectionField(generic), "選択欄");
  assert.equal(proposeInstruction(generic, { optionName: "確定", polite: false }), "選択欄で「確定」を選ぶ\n見つからない場合は上にスクロールする");
  for (const instruction of [
    "「状態」で「確認中」を選びます。", "「独自」で項目を選びます。", "保護された入力欄に入力する",
    step.instruction + "\n担当者へ連絡", copy.instruction + "\n補足", copy.instruction + " ", step.instruction + "\n"
  ]) {
    const custom = { ...step, instruction };
    assert.equal(selectionField(custom), undefined);
    assert.equal(proposeInstruction(custom, { optionName: "確定", scroll: "左" }), undefined);
  }
  assert.equal(selectionField({ ...step, kind: "click" }), undefined);
});

test("shortening keeps reviewed or edited scroll screens and scrolls before non-template instructions", () => {
  const scroll = { id: "s", at: 10, kind: "scroll", instruction: "画面を下へスクロールする", screenshotId: "s1", imageState: { version: 1 } };
  const link = { id: "l", at: 20, kind: "click", instruction: "リンクを操作する", screenshotId: "s2" };
  const omitted = (next = link, screen = {}, status = "protected", prev = scroll) =>
    [...proposedSteps([prev, next], (step) => step === prev ? screen : {}, (step) => step === prev ? status : "ready")];
  assert.deepEqual(omitted(), ["s"]);
  assert.deepEqual(omitted(link, {}, "ready"), []);
  assert.deepEqual(omitted(link, {}, "protected", { ...scroll, imageState: { version: 2 } }), []);
  for (const screen of [{ masks: [{}] }, { annotations: [{}] }, { privacyReview: { replacementCount: 1 } }, { privacyReview: { protectedRegionCount: 1 } }]) {
    assert.deepEqual(omitted(link, screen), []);
  }
  assert.deepEqual(omitted({ ...link, instruction: "リンクを操作する\n担当者の追記" }), []);
  assert.deepEqual(omitted({ ...link, kind: "input", instruction: "「独自の欄」で項目を選びます。" }), []);
  assert.deepEqual(omitted({ ...link, kind: "input", instruction: "「状態」で項目を選びます。\n見つからない場合は上にスクロールしてください。" }), []);
  assert.deepEqual(omitted({ ...link, kind: "input", instruction: selectionInstruction("status") }), ["s"]);
  assert.deepEqual(proposedSteps([scroll], () => ({}), () => "protected"), new Set());
});

test("draft model can add, edit, delete, reorder steps and manage normalized masks", () => {
  const draft = { steps: [{ id: "a", order: 1, instruction: "A" }, { id: "b", order: 2, instruction: "B" }], screenshots: [{ id: "s", masks: [] }] };
  const added = addStep(draft);
  assert.equal(added.instruction, "新しい手順");
  updateStepInstruction(draft, "a", "新しい説明");
  moveStep(draft, added.id, "up");
  addMask(draft, "s", { x: 0.1, y: 0.2, width: 0.3, height: 0.4 });
  removeMask(draft, "s", draft.screenshots[0].masks[0].id);
  deleteStep(draft, "b");
  assert.equal(draft.steps.some((step) => step.id === "b"), false);
});

test("adding a step assigns an unassigned image's manual review gate", () => {
  const privacyReview = { replacementCount: 0, protectedRegionCount: 0, reviewRequired: true, reasonCodes: ["manual_image_review"], replacements: [] };
  const draft = { steps: [], screenshots: [{ id: "cover", dataUrl: "data:image/png;base64,AA", masks: [], privacyReview }] };
  const added = addStep(draft, "表紙の手順");
  assert.equal(added.screenshotId, "cover");
  assert.equal(added.imageState.status, "protected");
  assert.deepEqual(added.privacyReview, privacyReview);
});

test("event merging is deduplicated and chronological", () => {
  const session = { events: [{ kind: "click", at: 20, eventId: "b", label: "ボタン" }] };
  const merged = mergeCaptureEvents(session, [
    { kind: "navigation", at: 30, eventId: "c" },
    { kind: "input", at: 10, eventId: "a", target: { tagName: "input" } },
    { kind: "click", at: 40, eventId: "b", target: { tagName: "button" } }
  ]);
  assert.deepEqual(merged.events.map(({ eventId }) => eventId), ["a", "b", "c"]);
});

test("local recovery journal carries bounded normalized finish events", () => {
  const journal = nextRecoveryJournal(null, {
    sessionId: "capture",
    phase: "finish_failed",
    events: [{ kind: "input", at: 1, eventId: "a", target: { tagName: "input", value: "秘密" } }]
  });
  assert.equal(journal.phase, "finish_failed");
  assert.equal(journal.events.length, 1);
  assert.equal(JSON.stringify(journal).includes("秘密"), false);
});

test("editor exposes a locally persisted add-step control", async () => {
  const editor = await readFile(new URL("../apps/extension/editor/editor.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../apps/extension/editor/editor.html", import.meta.url), "utf8");
  assert.match(editor, /addStep\(draft\)/);
  assert.match(editor, /await persist\("手順を追加して、この端末に保存しました。"\)/);
  assert.match(html, /id="addStep"/);
});

test("editor acknowledges readiness only after the initial draft render", async () => {
  const editor = await readFile(new URL("../apps/extension/editor/editor.js", import.meta.url), "utf8");
  const renderIndex = editor.search(/render\(\);\s*notifyEditorReady\(\);/);
  assert.ok(renderIndex >= 0, "editor must render before acknowledging readiness");
  assert.match(editor, /type: "editor:ready", draftId: id, ready: true/);
  assert.match(editor, /chrome\.runtime\?\.sendMessage/);
  assert.match(editor, /service-worker\.js|editor:ready/);
});

test("recorder drains deferred actions, container scroll and generic SPA navigation", async () => {
  const source = await readFile(new URL("../apps/extension/content/recorder.js", import.meta.url), "utf8");
  for (const event of ["click", "input", "change", "scroll", "pagehide", "popstate", "hashchange"]) assert.equal(source.includes(`removeEventListener("${event}"`), true);
  assert.match(source, /pendingInput = \{ target: event\.target, eventId: nextEventId\(\) \}/);
  assert.match(source, /trackedActions = new Map/);
  assert.match(source, /pendingNavigation/);
  assert.match(source, /pendingEvents\.push\(\.\.\.trackedActions\.values\(\)\)/);
  assert.match(source, /target\.scrollLeft/);
  assert.match(source, /deltaX/);
  assert.match(source, /HISTORY_EVENT = "meccha-manual:history-navigation"/);
  assert.match(source, /associatedLabel/);
  assert.match(source, /label\[for=/);
  assert.match(source, /hasNestedValueControl/);
  assert.match(source, /element\.querySelector\?\.\("input,textarea,select/);
  assert.match(source, /boundedVisibleText/);
  assert.match(source, /visitedNodes/);
  assert.match(source, /boundedAttribute/);
  assert.match(source, /document\.createTreeWalker/);
  assert.match(source, /visitedNodes > 256/);
  assert.match(source, /ariaLabel: captionSourcesAllowed \? element\.getAttribute\("aria-label"\)/);
  assert.match(source, /placeholder: captionSourcesAllowed \? element\.getAttribute\("placeholder"\)/);
  assert.match(source, /hasEditableBoundary/);
  assert.match(source, /controlCaption/);
  assert.match(source, /imageAlt/);
  assert.match(source, /title: captionSourcesAllowed \? boundedAttribute\(element\.getAttribute\("title"\)\)/);
  assert.match(source, /return pendingEvents\.sort/);
  assert.match(source, /\.closest\("button,a,input,select,textarea/);
  assert.doesNotMatch(source, /value:/);
  assert.doesNotMatch(source, /Array\.from\(element\.innerText/);
});

test("service worker keeps durable recovery, native capture and independent reinjection", async () => {
  const source = await readFile(new URL("../apps/extension/background/service-worker.js", import.meta.url), "utf8");
  assert.match(source, /serializeSessionOperation/);
  assert.match(source, /chrome\.storage\.local\.set\(\{ \[RECOVERY_KEY\]: next \}\)/);
  assert.match(source, /persistRecoveryJournal\(session\.id, acceptedPendingEvents\)/);
  assert.match(source, /captureVisibleTab/);
  assert.doesNotMatch(source, /verifySensitiveMasks|takeMaskedScreenshot|captureWithMaskBoundary/);
  assert.match(source, /if \(session\?\.mode === "pc"\) return true/);
  assert.match(source, /navigationFallback = \{ sessionId: session\.id, events \}/);
  assert.match(source, /await injectRecorder\(tabId\)/);
  assert.match(source, /captureLiveStore\.list\(session\.id\)/);
  assert.match(source, /imageByEventId\.has\(event\.eventId\)/);
});

test("service worker recovers starting sessions and injects bridge/recorder into eligible frames", async () => {
  const source = await readFile(new URL("../apps/extension/background/service-worker.js", import.meta.url), "utf8");
  assert.match(source, /recoverInterruptedStartingSession/);
  assert.match(source, /const target = \{ tabId, allFrames: true \}/);
  assert.match(source, /world: "MAIN", files: \["content\/history-bridge\.js"\]/);
  assert.match(source, /flatMap\(\(\{ result \}\) => Array\.isArray\(result\)/);
});

test("popup exposes local recent draft reopening and explicit reinjection recovery", async () => {
  const popup = await readFile(new URL("../apps/extension/popup/popup.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../apps/extension/popup/popup.html", import.meta.url), "utf8");
  assert.match(popup, /draftStore\.list\(\)/);
  assert.match(popup, /capture:resume/);
  assert.match(popup, /if \(state\.mode\) mode\.value = state\.mode/);
  assert.match(html, /id="recentDraft"/);
  assert.match(html, /id="resume"/);
});

test("S1 extension has no application network-write primitive", async () => {
  const root = new URL("../apps/extension/", import.meta.url);
  async function files(url) {
    const entries = await readdir(url, { withFileTypes: true });
    return (await Promise.all(entries.map((entry) => entry.isDirectory() ? files(new URL(`${entry.name}/`, url)) : [new URL(entry.name, url)]))).flat();
  }
  for (const file of await files(root)) {
    if (!/\.(?:js|html)$/.test(file.pathname)) continue;
    const source = await readFile(file, "utf8");
    assert.doesNotMatch(source, /\bfetch\s*\(|XMLHttpRequest|WebSocket\s*\(/, file.pathname);
  }
});
