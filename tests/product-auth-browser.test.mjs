import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { readFile } from "node:fs/promises";
import test from "node:test";

import worker from "../apps/worker/src/index.ts";
import { D1WorkspaceRepository } from "../apps/worker/src/infra/d1/workspace-repository.ts";
import { chromium } from "./support/test-browser.mjs";

const STAGING_ORIGIN = "https://meccha-manual-staging.meccha-iiyatsu.com";
const GOOGLE_AUTH_ORIGIN = "https://accounts.google.com";
const CHATGPT_AUTH_ORIGIN = "https://auth.openai.com";
const migrations = [
  "0001_d1_identity_workspace.sql", "0002_d1_personal_workspace.sql", "0003_d1_onboarding_bootstrap.sql",
  "0004_d1_cloud_manual_claim.sql", "0005_d1_share_links.sql", "0006_d1_manual_editor_branding.sql",
  "0007_d1_retained_save_recovery.sql", "0008_product_auth_sessions.sql", "0009_d1_owner_transfer.sql"
];

class D1Adapter {
  constructor(database) { this.database = database; }
  prepare(sql) {
    const database = this.database;
    return { bind(...values) {
      return {
        async run() {
          if (/^\s*SELECT\b/iu.test(sql)) return { success: true, meta: { changes: 0 }, results: database.prepare(sql).all(...values) };
          const result = database.prepare(sql).run(...values);
          return { success: true, meta: { changes: Number(result.changes ?? 0), last_row_id: Number(result.lastInsertRowid ?? 0) } };
        },
        async first() { return database.prepare(sql).get(...values) ?? null; },
        async all() { return { results: database.prepare(sql).all(...values) }; }
      };
    } };
  }
  async batch(statements) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
}

async function createFixture(provider = "google") {
  const database = new DatabaseSync(":memory:");
  for (const name of migrations) database.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), "utf8"));
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const publicJwk = { ...await exportJWK(publicKey), kid: "product-auth-browser-test", alg: "RS256", use: "sig" };
  const noncesByCode = new Map();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const target = String(input);
    const code = new URLSearchParams(init.body).get("code") ?? "synthetic-browser-code";
    const nonce = noncesByCode.get(code) ?? "";
    if (target === "https://oauth2.googleapis.com/token") {
      const token = await new SignJWT({ sub: "synthetic-browser-subject", email: "synthetic@example.test", email_verified: true, name: "Synthetic Browser User", nonce })
        .setProtectedHeader({ alg: "RS256", kid: "product-auth-browser-test" })
        .setIssuer("https://accounts.google.com")
        .setAudience("google-browser-test-client")
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);
      return Response.json({ id_token: token });
    }
    if (target === "https://www.googleapis.com/oauth2/v3/certs") return Response.json({ keys: [publicJwk] });
    if (target === "https://auth.openai.com/api/accounts/oauth/token") {
      const token = await new SignJWT({ sub: "synthetic-siwc-subject", name: "Synthetic SIWC User", nonce })
        .setProtectedHeader({ alg: "RS256", kid: "product-auth-browser-test" })
        .setIssuer("https://auth.openai.com")
        .setAudience("synthetic-siwc-client")
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);
      return Response.json({ id_token: token });
    }
    if (target === "https://auth.openai.com/.well-known/jwks.json") return Response.json({ keys: [publicJwk] });
    throw new Error(`unexpected external request: ${target}`);
  };
  const isGoogle = provider === "google";
  return {
    database,
    env: {
      APP_ENV: "staging",
      APP_BASE_URL: STAGING_ORIGIN,
      GOOGLE_OIDC_CLIENT_ID: isGoogle ? "google-browser-test-client" : "",
      GOOGLE_OIDC_CLIENT_SECRET: isGoogle ? "synthetic-client-secret" : "",
      OPENAI_SIWC_CLIENT_ID: isGoogle ? "unregistered-siwc-client" : "synthetic-siwc-client",
      OPENAI_SIWC_CLIENT_SECRET: isGoogle ? "" : "synthetic-siwc-secret",
      OPENAI_SIWC_ENABLED: isGoogle ? "false" : "true",
      DB: new D1Adapter(database),
      ONBOARDING_RATE_LIMITER: { limit: async () => ({ success: true }) }
    },
    setNonce(value, code = "synthetic-browser-code") { noncesByCode.set(code, value); },
    restoreFetch() { globalThis.fetch = originalFetch; database.close(); }
  };
}

function browserRequest(route) {
  const request = route.request();
  const headers = request.headers();
  const method = request.method();
  return new Request(request.url(), {
    method,
    headers,
    body: method === "GET" || method === "HEAD" ? undefined : request.postDataBuffer() ?? undefined
  });
}

test("配布リンクの管理は選択先だけを明示検索し、停止後の再発行・通信断・本人変更を見分ける", { timeout: 45_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const origin = "https://handover.example.invalid";
    const page = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true, reducedMotion: "reduce" });
    page.setDefaultTimeout(6000);
    const actor = "00000000-0000-4000-8000-000000000201";
    const personal = { id: "00000000-0000-4000-8000-000000000101", name: "練習用", slug: "my-space", status: "active", created_at: "2026-08-10T00:00:00Z" };
    const team = { ...personal, id: "00000000-0000-4000-8000-000000000102", slug: "tsm-team" };
    const issue = n => ({
      manualId: "00000000-0000-4000-8000-000000000301",
      shareLinkId: "00000000-0000-4000-8000-00000000040" + n,
      issuedTitle: "【第2版】TSMで明日の仮予約を確定する",
      currentTitle: "改訂中の手順書 <em>予約</em>",
      createdAt: "2026-12-01T00:00:00.000Z", expiresAt: new Date(Date.now() - 60_000).toISOString()
    });
    const old = issue(1), replacement = issue(2);
    replacement.expiresAt = new Date(Date.now() + 3_600_000).toISOString();
    let firstUse = true, memberRole = "admin", memberReads = 0, delayedMembers = null;
    let active = old, searches = [], stops = [], checks = 0, errors = [];
    let deny = false, hold = null, lost = false;
    let emptyLast = false, scope = "workspace", holdCheck = null, holdStop = null;
    const path = "/api/workspaces/" + team.id;
    const stopPath = path + "/manuals/" + old.manualId + "/share-links";
    page.on("pageerror", error => errors.push(error.name));
    await page.addInitScript(() => {
      globalThis.__receipts = [];
      Object.defineProperty(navigator, "clipboard", { configurable:true, value:{ writeText:async text => {
        if (globalThis.__pendingCopy) {
          const success = await new Promise(resolve => { globalThis.__settleCopy = resolve; });
          if (!success) throw new DOMException("blocked", "NotAllowedError");
          return;
        }
        if (globalThis.__blocked) throw new DOMException("blocked", "NotAllowedError");
        globalThis.__receipts.push(text);
      } } });
    });
    await page.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      if (url.origin !== origin) { errors.push("unexpected origin"); return route.abort(); }
      if (url.pathname === "/api/session") return route.fulfill({ json: { authMode: "product", user: { id: actor },
        workspaces: firstUse ? [] : [personal, team], members: { status: "ready" }, manuals: { status: "ready" } } });
      if (url.pathname.startsWith("/api/workspaces/")) {
        const headers = await request.allHeaders();
        if (url.pathname === path + "/members" && method === "GET") {
          if (url.search) errors.push("unexpected member query");
          memberReads++;
          if (delayedMembers) await delayedMembers.promise;
          return route.fulfill({ json: { workspaceId:team.id, currentUserRole:memberRole, members:[] } });
        }
        if (url.search || headers["x-expected-user-id"] !== actor) errors.push("invalid management request");
        if (url.pathname === path + "/share-links/search" && method === "POST") {
          const { query, after } = request.postDataJSON();
          searches.push({ query, after });
          if (hold && query === "遅い検索") await hold.promise;
          if (deny) return route.fulfill({ status: 403, json: { code: "SHARE_SESSION_CHANGED" } });
          if (memberRole === "viewer") return route.fulfill({status:403, json:{code:"ACCESS_FORBIDDEN"}});
          const second = after?.shareLinkId === old.shareLinkId;
          const items = query === "同じ題名" ? [old, replacement] : second && emptyLast ? [] : query === "遅い検索" ? [{ ...old, issuedTitle: "古い結果" }]
            : query === old.shareLinkId && active !== old ? [] : second ? [replacement] : active ? [active] : [];
          const next = active === old && !second ? { createdAt: old.createdAt, shareLinkId: old.shareLinkId } : null;
          return route.fulfill({ json: { workspaceId: team.id, scope, items, next } });
        }
        if (url.pathname === stopPath && method === "DELETE") {
          const body = request.postDataJSON();
          stops.push(body);
          if (holdStop) await holdStop.promise;
          if (lost) {
            active = null;
            return route.abort();
          }
          active = replacement;
          return route.fulfill({ json: { revoked: false, shareLinkId: old.shareLinkId } });
        }
        if (url.pathname === stopPath && method === "GET") {
          checks++;
          if (headers["x-share-check-id"] !== stops.at(-1)?.shareLinkId) errors.push("wrong receipt");
          if (holdCheck) await holdCheck.promise;
          if (deny) return route.fulfill({ status: 403, json: { code: "SHARE_SESSION_CHANGED" } });
          if (memberRole === "viewer") return route.fulfill({status:403, json:{code:"ACCESS_FORBIDDEN"}});
          return route.fulfill({ json: { share: active || { ...replacement, revokedAt: "2026-12-07T00:00:00.000Z" } } });
        }
        errors.push("unexpected workspace operation");
        return route.abort();
      }
      const response = await worker.fetch(browserRequest(route), {}, {});
      return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
    });
    await page.goto(origin + "/#recording-guide");
    const recording = page.locator("#recording-guide[open]");
    await recording.waitFor();
    assert.match(await recording.innerText(), /社内の管理者/);
    await recording.locator("#recording-installed").press("Enter");
    assert.equal(await recording.locator("#recording-site:focus").count(), 1);
    await page.keyboard.press("Escape");
    assert.match(await page.locator(".draft-entry").innerText(), /初回保存時.*[\s\S]*保存先のメンバーも原稿を閲覧/);
    assert.equal(await page.locator(".draft-action").getAttribute("href"), "/manuals/sample");
    assert.equal(await page.locator(".draft-entry .recording-help:focus").count(), 1);
    assert.equal(await page.locator(".draft-entry .recording-help").getAttribute("aria-describedby"), null);
    assert.equal(memberReads + searches.length + stops.length, 0);
    firstUse = false;
    await page.goto("about:blank");
    await page.goto(origin + "/#workspace-shares");
    const open = page.locator("#workspace-shares");
    await open.waitFor();
    const guide = page.getByRole("button", { name: "操作を記録するには" });
    const draft = page.getByRole("link", { name: "保存した原稿を開く" });
    assert.equal(await guide.count(), 1);
    assert.equal(await page.getByRole("group", { name:"現在の利用状況" }).count(), 1);
    assert.equal(await guide.evaluate(el => document.getElementById(el.getAttribute("aria-controls"))?.tagName), "DIALOG");
    assert.equal(await draft.getAttribute("href"), "/manuals");
    for (const width of [568, 480, 430]) {
      await page.setViewportSize({width, height:320});
      await page.evaluate(() => window.scrollTo(0,0));
      for (const action of [guide, draft]) assert.ok(await action.evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight && r.height >= 44 && r.width >= 44;
      }), width + "pxの初期表示で作成と原稿の入口が見える");
    }
    await page.setViewportSize({width:320, height:568});
    await guide.click();
    await page.getByRole("dialog", { name: "操作を記録するには" }).waitFor();
    await page.keyboard.press("Escape");
    assert.ok(await guide.evaluate(button => document.activeElement === button));
    assert.equal(await page.locator(".selected-name bdi").last().innerText(), personal.slug);
    await page.locator("#workspace-name").fill("初めての研修");
    await page.locator("#workspace-slug").fill("first-training");
    await page.locator("#current-workspace").selectOption(team.id);
    assert.equal(await draft.getAttribute("href"), "/manuals", "管理対象を変えても自分の原稿を開く");
    assert.equal(await page.locator(".selected-name bdi").last().innerText(), team.slug);
    assert.match(await page.locator("#current-workspace option:checked").innerText(), /^tsm-team/);
    assert.ok((await page.locator("#shell-message").innerText()).includes(team.slug));
    assert.equal(await page.locator("#workspace-name").inputValue(), "初めての研修");
    assert.equal(await page.locator("#workspace-slug").inputValue(), "first-training");
    assert.equal(await page.locator(".selection-updated").evaluate(el => getComputedStyle(el).animationName), "none");
    await page.locator("#members-nav-button").focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.locator("#members-heading:focus").count(), 1);
    assert.ok((await page.locator(".members-section").innerText()).includes(team.slug));
    await page.locator("#workspace-nav-button").click();
    assert.equal(await page.locator("#workspace-heading:focus").count(), 1);
    assert.equal(await page.locator("#workspace-name").inputValue(), "初めての研修");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(searches.length, 0, "choosing a workspace does not list links");
    await open.tap();
    const dialog = page.locator("#share-inventory");
    const item = dialog.locator(".inventory-item");
    const query = dialog.locator("#inventory-query");
    const state = dialog.locator(".inventory-status");
    await item.waitFor();
    assert.match(await dialog.innerText(), /tsm-team/);
    assert.match(await item.innerText(), /期限切れ・未停止/);
    assert.ok((await item.innerText()).includes(old.currentTitle));
    const number = item.locator(".inventory-id span");
    assert.match(await dialog.innerText(), /引き継ぎには控え番号を渡します/);
    const copy = item.getByRole("button", { name: /^控え番号をコピー/ });
    await copy.tap();
    await item.locator(".inventory-copy-result").filter({hasText:"控え番号だけをコピーしました"}).waitFor();
    assert.match(await item.locator(".inventory-copy-result").innerText(), /期限は切れています。照合用/);
    assert.equal(await number.locator("b").innerText(), old.shareLinkId.slice(-8));
    assert.deepEqual(await item.locator(".inventory-suffix:visible").allTextContents(), Array(2).fill("末尾 " + old.shareLinkId.slice(-8)));
    assert.ok(await dialog.locator(".inventory-target").evaluate(el => {
      const rect=el.getBoundingClientRect();
      return rect.top>=0 && rect.bottom<=innerHeight && rect.bottom<=document.querySelector(".inventory-body").getBoundingClientRect().top+1;
    }), "スクロール中も管理対象のIDを確認できる");
    assert.deepEqual(await page.evaluate(() => globalThis.__receipts), [old.shareLinkId]);
    assert.equal(stops.length, 0, "コピーだけでは停止しない");
    await page.evaluate(() => { globalThis.__blocked = true; });
    await copy.tap();
    await item.locator(".inventory-copy-result[data-error]").waitFor();
    assert.equal(await page.evaluate(() => window.getSelection().toString()), old.shareLinkId);
    assert.deepEqual(await page.evaluate(() => globalThis.__receipts), [old.shareLinkId]);
    await number.selectText();
    assert.equal(await page.evaluate(() => getSelection().toString()), old.shareLinkId);
    await query.fill(await number.innerText());
    assert.equal(await item.count(), 0, "typing cannot leave a stop button for the old query");
    await query.press("Enter");
    await item.filter({ hasText: old.shareLinkId }).waitFor();
    assert.equal(await item.locator("em").count(), 0);
    await query.fill("同じ題名");
    await query.press("Enter");
    await item.nth(1).waitFor();
    assert.match(await item.nth(1).innerText(), /期限内・未停止/);
    await page.evaluate(() => { globalThis.__blocked = false; });
    await copy.first().tap();
    await item.first().locator(".inventory-copy-result").filter({hasText:"コピーしました"}).waitFor();
    await copy.nth(1).tap();
    await item.nth(1).locator(".inventory-copy-result").filter({hasText:"コピーしました"}).waitFor();
    assert.doesNotMatch(await item.nth(1).locator(".inventory-copy-result").innerText(), /期限は切れ/);
    assert.equal(await item.first().locator(".inventory-copy-result").textContent(), "", "前の番号に成功表示を残さない");
    assert.deepEqual(await page.evaluate(() => globalThis.__receipts), [old.shareLinkId, old.shareLinkId, replacement.shareLinkId]);
    await item.first().locator(".inventory-id span").dispatchEvent("copy", { bubbles:true });
    assert.equal(await item.nth(1).locator(".inventory-copy-result").textContent(), "");
    for (const success of [true, false]) {
      await page.evaluate(() => { globalThis.__pendingCopy = true; globalThis.__settleCopy = null; });
      await copy.first().tap();
      await page.waitForFunction(() => !!globalThis.__settleCopy);
      await item.nth(1).locator(".inventory-id span").evaluate(el => {
        window.getSelection().selectAllChildren(el);
        el.dispatchEvent(new Event("copy", { bubbles:true }));
      });
      await page.evaluate(result => globalThis.__settleCopy(result), success);
      await page.waitForFunction(() => !document.querySelector(".inventory-item .copy[aria-disabled=true]"));
      assert.deepEqual(await item.locator(".inventory-copy-result").allTextContents(), ["", ""],
        "手動コピー前の応答で古い番号の結果を表示しない");
      assert.equal(await page.evaluate(() => window.getSelection().toString()), replacement.shareLinkId,
        "遅れて失敗した番号へ選択範囲を戻さない");
    }
    await page.evaluate(() => { globalThis.__pendingCopy = false; });
    await copy.nth(1).tap();
    await item.nth(1).locator(".inventory-copy-result").filter({hasText:"コピーしました"}).waitFor();
    assert.equal(stops.length, 0);
    await query.fill(old.shareLinkId);
    await query.press("Enter");
    await item.waitFor();
    assert.ok(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth && d.querySelector(".inventory-body").scrollWidth <= d.clientWidth));
    await dialog.getByText("次の20件").tap();
    await item.filter({hasText: replacement.shareLinkId}).waitFor();
    await dialog.getByText("前の20件").tap();
    await item.filter({hasText: old.shareLinkId}).waitFor();
    emptyLast = true;
    await dialog.getByText("次の20件").tap();
    await item.filter({ hasText: old.shareLinkId }).waitFor();
    assert.deepEqual(searches.slice(-2).map(e => e.after?.shareLinkId), [old.shareLinkId, undefined]);
    emptyLast = false;
    scope = "mine";
    await dialog.getByText("次の20件").tap();
    await dialog.getByText(/自分が発行した未停止/).waitFor();
    await item.filter({ hasText: old.shareLinkId }).waitFor();
    assert.equal(searches.at(-1).after, undefined);
    scope = "workspace";
    await item.getByRole("button", {name:/^停止の確認/}).tap();
    const confirmation = dialog.locator(".inventory-verify");
    assert.ok((await confirmation.innerText()).includes(old.shareLinkId));
    await dialog.getByText("一覧に戻る").tap();
    assert.equal(await item.locator("button:focus").count(), 1);
    assert.equal(stops.length, 0);
    await page.setViewportSize({ width: 1060, height: 780 });
    hold = Promise.withResolvers();
    const sent = page.waitForRequest(r => r.url().endsWith("/share-links/search") && r.postDataJSON().query === "遅い検索");
    await query.fill("遅い検索");
    await query.press("Enter");
    const delayed = await sent;
    await query.fill("予約");
    await query.press("Enter");
    await item.waitFor();
    hold.resolve();
    await (await delayed.response()).finished();
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    assert.equal(await dialog.getByText("古い結果").count(), 0);
    assert.equal(searches.at(-1).query, "予約");
    await query.fill(old.shareLinkId);
    await query.press("Enter");
    await item.waitFor();
    await item.getByRole("button", {name:/^停止の確認/}).click();
    holdStop = Promise.withResolvers();
    const launched = page.waitForRequest(r => r.url().endsWith(stopPath) && r.method() === "DELETE");
    await dialog.getByText("このリンクを停止").click();
    await launched;
    await dialog.getByRole("button", { name: "閉じる" }).click();
    await dialog.waitFor({ state: "detached" });
    assert.match(await open.innerText(), /停止状況を確認/);
    const beforeReopen = searches.length;
    await page.locator("#current-workspace").selectOption(personal.id);
    assert.doesNotMatch(await open.innerText(), /停止状況を確認/);
    await page.locator("#current-workspace").selectOption(team.id);
    assert.match(await open.innerText(), /停止状況を確認/);
    await page.locator("#members-reload-button").click();
    await page.locator("#member-add-form").waitFor();
    assert.equal(await page.locator("#workspace-name").inputValue(), "初めての研修", "メンバーを開いても作成中の名前を保持する");
    assert.match(await page.locator("#member-shares").innerText(), /停止状況を確認/);
    delayedMembers = Promise.withResolvers();
    await page.locator("#reload-button").click();
    await page.locator("#members-loading-status").waitFor();
    assert.equal(await page.locator("#member-add-form").count(), 0);
    assert.doesNotMatch(await page.locator(".context-summary").innerText(), /管理者/);
    await page.locator("#workspace-name").fill("受付の研修");
    delayedMembers.resolve();
    await page.locator(".context-summary").filter({hasText:"管理者"}).waitFor();
    assert.equal(memberReads, 2);
    assert.equal(await page.locator("#member-add-form, #member-shares").count(), 2);
    assert.equal(await page.locator("#workspace-name").inputValue(), "受付の研修", "権限の再確認中も最新の入力を保つ");
    assert.match(await open.innerText(), /停止状況を確認/);
    assert.equal(checks, 0);
    assert.equal(searches.length, beforeReopen);
    await open.click();
    await state.filter({ hasText: "状況を確認しています" }).waitFor();
    assert.equal(await item.count(), 0);
    assert.equal(checks, 0);
    assert.equal(searches.length, beforeReopen);
    holdStop.resolve();
    await state.filter({ hasText: "新しいリンクは停止していません" }).waitFor();
    assert.deepEqual(stops, [{ shareLinkId: old.shareLinkId }]);
    assert.equal(checks, 1);
    await dialog.getByText("別のリンクを確認").click();
    await item.filter({ hasText: replacement.shareLinkId }).waitFor();
    assert.equal(searches.at(-1).query, replacement.shareLinkId);
    assert.equal(stops.length, 1);
    lost = true;
    await item.getByRole("button", {name:/^停止の確認/}).click();
    await dialog.getByText("このリンクを停止").click();
    await state.filter({ hasText: "停止状況を確認できません" }).waitFor();
    const hide = async hidden => page.evaluate(value => {
      Object.defineProperty(document, "hidden", { configurable: true, value });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
    holdCheck = Promise.withResolvers();
    const waiting = page.waitForRequest(r => r.url().endsWith(stopPath) && r.method() === "GET");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    assert.match(await open.innerText(), /停止状況を確認/);
    await open.click();
    await waiting;
    await hide(true);
    assert.equal(await dialog.locator(".inventory-id").count(), 0);
    assert.ok(!(await dialog.textContent()).includes(team.slug));
    await hide(false);
    holdCheck.resolve();
    await state.filter({ hasText: "停止を確認しました" }).waitFor();
    assert.match(await state.innerText(), /作成者に新しいリンクの発行を依頼/u);
    assert.equal(checks, 3, "復帰時は古い照会結果を使わず、同じ原稿で再確認");
    assert.deepEqual(stops, [old, replacement].map(e => ({ shareLinkId: e.shareLinkId })));
    assert.doesNotMatch(await open.textContent(), /停止状況を確認/);
    assert.equal(await dialog.locator(".inventory-stopped-title").count(), 0, "画面復帰時に前の題名を復元しない");
    assert.ok((await dialog.innerText()).includes(replacement.shareLinkId));
    await hide(true);
    deny = true;
    await hide(false);
    await state.filter({hasText: "アカウント"}).waitFor();
    assert.equal(checks, 4);
    assert.equal(stops.length, 2, "復帰時に停止を再送しない");
    assert.ok(!(await dialog.textContent()).includes(replacement.shareLinkId));
    assert.equal(await item.count(), 0);
    assert.equal(await query.inputValue(), "");
    assert.ok(!(await dialog.innerText()).includes(old.issuedTitle));
    assert.ok(!(await dialog.innerText()).includes(team.slug));
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    assert.ok(await open.evaluate(b => b === document.activeElement));
    deny = false;
    memberRole = "viewer";
    await page.locator("#reload-button").click();
    await page.locator(".context-summary").filter({hasText:"閲覧者"}).waitFor();
    assert.equal(memberReads, 3);
    assert.equal(await page.locator("#member-add-form, #member-shares").count(), 0);
    await open.click();
    await state.filter({hasText:"確認する権限がありません"}).waitFor();
    assert.equal(await dialog.locator(".inventory-id, .inventory-item, .stop").count(), 0);
    assert.ok(!(await dialog.textContent()).includes(team.slug));
    assert.equal(stops.length, 2);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("ゲストと両サイドバーから記録方法を確認でき、案内だけでは通信や記録を開始しない", { timeout: 35_000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const origin = "https://recording-guide.example.invalid";
    const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(5_000);
    const errors = [];
    const requests = [];
    const workspace = { id: "11111111-1111-4111-8111-111111111111", name: "テスト", slug: "test-team", status: "active", created_at: "2026-08-10T00:00:00Z" };
    let signedIn = false;
    let password = false;
    let providerGate;
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("download", () => errors.push("unexpected download"));
    await page.route("**/*", async (route) => {
      const { origin: requestOrigin, pathname } = new URL(route.request().url());
      requests.push(pathname);
      if (requestOrigin !== origin || route.request().method() !== "GET") {
        errors.push("unexpected request " + pathname);
        return route.abort();
      }
      if (pathname === "/api/session") return route.fulfill(signedIn
        ? { json: { user: { id: "fixture", email: "guest@example.invalid" }, workspaces: [workspace] } }
        : { status: 401, json: { code: "SESSION_REQUIRED" } });
      if (pathname === "/api/auth/providers") {
        if (providerGate) await providerGate;
        return route.fulfill({ json: { providers: { google: true }, password } });
      }
      if (pathname === "/api/workspaces/" + workspace.id + "/members") return route.fulfill({ json: { workspaceId: workspace.id, currentUserRole: "editor", members: [] } });
      if (pathname === "/api/workspaces/" + workspace.id + "/manuals") return route.fulfill({ json: { manuals: [] } });
      const response = await worker.fetch(browserRequest(route), {}, {});
      return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
    });
    const trigger = page.getByRole("button", { name: "操作を記録するには" });
    const dialog = page.getByRole("dialog", { name: "操作を記録するには" });
    const body = dialog.getByRole("region", { name: "記録の手順" });
    const close = dialog.getByRole("button", { name: "閉じる" });
    const shot = async (name) => {
      const folder = process.env.MECCHA_RECORDING_GUIDE_SCREENSHOTS;
      if (folder) await page.screenshot({ path: folder + "/" + name + ".png" });
    };
    const focused = (element) => element.evaluate((node) => node === document.activeElement);
    async function checkGuide(name, reducedMotion) {
      assert.equal(await trigger.count(), 1);
      assert.equal(await trigger.getAttribute("aria-describedby"), name.startsWith("guest-") ? "recording-purpose" : null);
      assert.ok(await trigger.evaluate((button) => button.getBoundingClientRect().height >= 44));
      await trigger.focus();
      await shot(name);
      const before = requests.length;
      await page.keyboard.press("Enter");
      await dialog.waitFor();
      assert.ok(await focused(close));
      assert.equal(await dialog.locator("ol > li").count(), 3);
      const warning = await dialog.locator("ol > li").nth(1).innerText();
      assert.match(warning, /未加工で端末[\s\S]*架空[\s\S]*記録を開始/);
      assert.equal(await dialog.locator(".guest-alternative").isVisible(), name.startsWith("guest-"));
      assert.equal(await dialog.locator("a, [download]").count(), 0);
      assert.deepEqual(await dialog.locator("dd code").allTextContents(), ["brave://extensions", "chrome://extensions"]);
      assert.match(await dialog.textContent(), /ログインせず[\s\S]*manifest\.json[\s\S]*記録を開始[\s\S]*終了して編集[\s\S]*未加工[\s\S]*黒塗り[\s\S]*書き出し[\s\S]*ログイン/);
      assert.ok(await body.evaluate((node) => node.scrollTop === 0 && node.scrollWidth <= node.clientWidth));
      assert.ok(await dialog.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
      }));
      assert.equal(await dialog.evaluate((node) => getComputedStyle(node).animationName), reducedMotion ? "none" : "guide-open");
      await shot(name + "-guide");
      await page.keyboard.press("Tab");
      assert.ok(await focused(body));
      await page.keyboard.press("End");
      await page.waitForFunction(() => {
        const panel = document.querySelector(".recording-guide-body");
        return panel.scrollHeight - panel.scrollTop - panel.clientHeight < 2;
      });
      assert.ok(await close.evaluate((button) => button.getBoundingClientRect().top >= 0));
      await page.keyboard.press("Escape");
      assert.ok(await focused(trigger));
      assert.equal(requests.length, before, "reading the guide must be local");
    }
    await page.goto(origin);
    await page.locator("#product-auth-buttons a").waitFor();
    await checkGuide("guest-desktop", true);
    const sample = page.getByRole("link", { name: "サンプルを見る", exact: true });
    assert.equal(await sample.getAttribute("aria-describedby"), "sample-topic sample-note");
    assert.match(await sample.innerText(), /備品の貸出申請[\s\S]*全6手順[\s\S]*拡張機能なし[\s\S]*変更は保存されません/);
    assert.equal(await trigger.getAttribute("aria-describedby"), "recording-purpose");
    assert.match(await page.locator("#recording-purpose").innerText(), /PC用[\s\S]*限定配布[\s\S]*ログインは不要[\s\S]*下書きは端末/);
    assert.match(await page.locator("#login-purpose").innerText(), /クラウド[\s\S]*保存・共有・書き出し/);
    assert.match(await page.locator(".link-recipient").innerText(), /閲覧にログインは不要[\s\S]*パスコード/);
    await page.keyboard.press("Tab");
    assert.ok(await focused(sample));
    const pointerDuration = () => sample.locator(".sample-pointer").evaluate(node => getComputedStyle(node).transitionDuration);
    assert.equal(await pointerDuration(), "0s");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    assert.equal(await pointerDuration(), "0.15s");
    await page.emulateMedia({ reducedMotion: "reduce" });
    const beforeShortcut = requests.length;
    await trigger.press("Enter");
    await dialog.getByRole("button", { name: "サンプルの案内に移動" }).press("Enter");
    assert.ok(await focused(sample));
    assert.equal(await dialog.isVisible(), false);
    assert.equal(requests.length, beforeShortcut);
    assert.ok(!requests.includes("/manuals/sample"));
    await page.setViewportSize({ width: 320, height: 568 });
    // Use a fresh navigation to measure initial focus, independent of the
    // previous page's recorded scroll position at the sample card.
    await page.goto("about:blank");
    await page.goto(origin);
    await page.locator("#product-auth-buttons a").waitFor();
    assert.ok(await trigger.evaluate((button) => button.getBoundingClientRect().top >= 0 && button.getBoundingClientRect().bottom <= innerHeight));
    const jump = page.getByRole("link", { name: "ログイン欄に移動", exact: true });
    assert.ok(await jump.isVisible());
    assert.ok(await page.locator(".recipient-hint").evaluate(node => node.getBoundingClientRect().bottom <= innerHeight));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await checkGuide("guest-mobile", true);
    await trigger.click();
    assert.equal(await body.evaluate((node) => node.scrollTop), 0);
    await close.click();
    assert.ok(await focused(trigger));
    assert.equal(await sample.getAttribute("href"), "/manuals/sample");
    const beforeJump = requests.length;
    await jump.press("Enter");
    assert.ok(await focused(page.locator("#login-options")));
    await page.keyboard.press("Tab");
    assert.ok(await focused(page.locator("#product-auth-buttons a")));
    assert.equal(page.url(), origin + "/");
    assert.equal(requests.length, beforeJump);
    password = true;
    await page.setViewportSize({ width: 320, height: 480 });
    await page.reload();
    await page.locator("#email").waitFor();
    // Reloading after a deliberate jump can restore the prior scroll offset.
    // It must not move keyboard focus to the newly available credentials.
    const entryFocus = () => page.evaluate(() => document.activeElement === document.body);
    assert.ok(await entryFocus(), "reloading after the login jump leaves focus alone");
    await page.goto("about:blank");
    await page.goto(origin);
    await page.locator("#email").waitFor();
    assert.ok(await entryFocus(), "a new guest visit starts without field focus");
    await shot("guest-password");
    assert.equal(await page.locator("#login-heading").innerText(), "ログイン方法を選んでください。");
    assert.equal(await page.locator("#product-auth-buttons a + .auth-divider:last-child").count(), 1);
    assert.equal(await page.evaluate(() => scrollY), 0, "a password field must not scroll past the guest entry");
    await page.reload();
    await page.locator("#email").waitFor();
    assert.ok(await entryFocus(), "reloading at the top leaves the login field unfocused");
    assert.equal(await page.evaluate(() => scrollY), 0, "reloading at the top keeps the guest entry visible");
    await page.keyboard.press("Tab");
    assert.ok(await focused(page.locator(".skip-link")));
    await page.keyboard.press("Tab");
    assert.ok(await focused(jump));
    await page.keyboard.press("Tab");
    assert.ok(await focused(trigger));
    let releaseProviders;
    providerGate = new Promise((resolve) => { releaseProviders = resolve; });
    await page.reload();
    await trigger.focus();
    releaseProviders();
    await page.locator("#email").waitFor();
    assert.ok(await focused(trigger), "a late login response must respect the chosen keyboard target");
    signedIn = true;
    await page.setViewportSize({ width: 320, height: 568 });
    await page.reload();
    await page.locator("#workspace-heading").waitFor();
    await checkGuide("workspace-mobile", true);
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.locator("#manual-nav-button").click();
    await page.locator("#manuals-create-button").waitFor();
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await checkGuide("manuals-desktop", false);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

async function seedProductBrowserSession(fixture, { expired, applicationId = "browser-product-user" }) {
  const token = expired ? "expired-product-browser-token" : "active-product-browser-token";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const now = new Date();
  const issuedAt = new Date(now.getTime() - (expired ? 120_000 : 0));
  const expiresAt = expired ? new Date(now.getTime() - 60_000) : new Date(now.getTime() + 60 * 60_000);
  fixture.database.prepare("INSERT INTO identities(application_id, issuer, subject, status, created_at, updated_at) VALUES (?, 'https://accounts.google.com', 'browser-product-subject', 'active', ?, ?)").run(applicationId, issuedAt.toISOString(), issuedAt.toISOString());
  fixture.database.prepare("INSERT INTO profiles(application_id, display_name, locale, timezone, created_at, updated_at) VALUES (?, 'ブラウザ試験利用者', 'ja-JP', 'Asia/Tokyo', ?, ?)").run(applicationId, issuedAt.toISOString(), issuedAt.toISOString());
  fixture.database.prepare("INSERT INTO workspaces(id, name, slug, status, created_by, created_at, updated_at, workspace_kind) VALUES ('00000000-0000-4000-8000-000000000201', 'ブラウザ試験ワークスペース', 'browser-product', 'active', ?, ?, ?, 'standard')").run(applicationId, issuedAt.toISOString(), issuedAt.toISOString());
  fixture.database.prepare("INSERT INTO workspace_members(workspace_id, application_id, role, status, joined_at, updated_at) VALUES ('00000000-0000-4000-8000-000000000201', ?, 'owner', 'active', ?, ?)").run(applicationId, issuedAt.toISOString(), issuedAt.toISOString());
  fixture.database.prepare("INSERT INTO auth_sessions(id, application_id, token_hash, auth_method, issued_at, expires_at) VALUES ('browser-product-session', ?, ?, 'google', ?, ?)").run(applicationId, tokenHash, issuedAt.toISOString(), expiresAt.toISOString());
  return token;
}

async function runProductSessionBrowser({ expired, initialVisit = false, passwordSupported = false, providerFailureRetry = false, logoutDelayMs = 0 }) {
  const fixture = await createFixture("google");
  if (passwordSupported) {
    fixture.env.SUPABASE_URL = "https://supabase.example.test";
    fixture.env.SUPABASE_ANON_KEY = "synthetic-anon-key";
  }
  const token = initialVisit ? null : await seedProductBrowserSession(fixture, { expired });
  const context = await chromium.launchPersistentContext("", {
    channel: process.platform === "win32" ? "chrome" : "chromium",
    headless: true,
    ignoreHTTPSErrors: true
  });
  const page = await context.newPage();
  let downloadCount = 0;
  page.on("download", () => { downloadCount += 1; });
  if (token) {
    await context.addCookies([{
      name: "__Host-mm_product",
      value: token,
      domain: new URL(STAGING_ORIGIN).hostname,
      path: "/",
      secure: true,
      httpOnly: true,
      sameSite: "Lax"
    }]);
  }
  const routeTrace = [];
  let providerConfigRequests = 0;
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== STAGING_ORIGIN) {
      await route.abort();
      return;
    }
    try {
      if (providerFailureRetry && url.pathname === "/api/auth/providers") {
        providerConfigRequests += 1;
        if (providerConfigRequests <= 1) {
          await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ code: "AUTH_PROVIDER_UNAVAILABLE" }) });
          return;
        }
      }
      if (logoutDelayMs > 0 && url.pathname === "/api/auth/logout") {
        await new Promise((resolve) => setTimeout(resolve, logoutDelayMs));
      }
      const response = await worker.fetch(browserRequest(route), fixture.env, {});
      routeTrace.push(`${route.request().method()} ${url.pathname} ${response.status}`);
      await route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers.entries()),
        body: Buffer.from(await response.arrayBuffer())
      });
    } catch (error) {
      await route.abort("failed");
      throw error;
    }
  });
  try {
    const loginUrl = providerFailureRetry ? `${STAGING_ORIGIN}/?return=%2Fmanuals` : `${STAGING_ORIGIN}/`;
    await page.goto(loginUrl, { waitUntil: "networkidle", timeout: 15_000 });
    if (initialVisit) {
      await page.waitForSelector("#login-form", { state: "attached", timeout: 10_000 });
      await page.waitForSelector("#product-auth-retry", { timeout: 10_000 });
      assert.equal(await page.locator("#login-form").evaluate((element) => getComputedStyle(element).display), "none");
      assert.match((await page.locator("#login-heading").textContent())?.trim() ?? "", /読み込めませんでした/);
      assert.equal(await page.getByText(/ログイン方法を読み込めませんでした/).count(), 1);
      assert.equal(await page.locator("#product-auth-retry").getAttribute("aria-describedby"), "login-heading");
      await page.locator("#email").evaluate((element) => { element.value = "draft@example.test"; });
      await page.locator("#password").evaluate((element) => { element.value = "draft-password"; });
      await page.locator("#product-auth-retry").click();
      await page.waitForSelector('#product-auth-buttons a[href^="/api/auth/google/start"]', { timeout: 10_000 });
      assert.equal(await page.locator("#login-form").evaluate((element) => getComputedStyle(element).display), "grid");
      assert.equal(await page.getByText(/ログイン方法を読み込めませんでした/).count(), 0);
      assert.equal(await page.locator("#email").inputValue(), "draft@example.test");
      assert.equal(await page.locator("#password").inputValue(), "draft-password");
      assert.equal(await page.evaluate(() => document.activeElement?.id), "email");
      assert.equal(new URL(await page.locator('#product-auth-buttons a[href^="/api/auth/google/start"]').getAttribute("href"), STAGING_ORIGIN).searchParams.get("return"), "/manuals");
      assert.equal(providerConfigRequests, 2);
    } else if (expired) {
      await page.waitForSelector("#login-form", { state: "attached", timeout: 10_000 });
      await page.waitForSelector('#product-auth-buttons a[href^="/api/auth/google/start"]', { timeout: 10_000 });
      assert.equal(await page.locator("#login-form").evaluate((element) => getComputedStyle(element).display), "none");
      assert.equal(await page.locator("#logout-button").count(), 0);
      assert.ok(routeTrace.some((entry) => entry.endsWith("/api/session 401")), routeTrace.join(" | "));
      assert.equal(fixture.database.prepare("SELECT revoked_at FROM auth_sessions WHERE id = 'browser-product-session'").get().revoked_at, null);
    } else {
      await page.waitForSelector("#logout-button", { timeout: 10_000 });
      await page.locator("#logout-button").click();
      await page.waitForSelector("#login-form", { state: "attached", timeout: 10_000 });
      await page.waitForFunction(() => {
        const element = document.querySelector("#login-form");
        return element && getComputedStyle(element).display === "none";
      }, null, { timeout: 10_000 });
      assert.equal(await page.locator("#login-form").evaluate((element) => getComputedStyle(element).display), "none");
      if (providerFailureRetry) {
        await page.waitForSelector("#product-auth-retry", { timeout: 10_000 }).catch(async (error) => {
          throw new Error(`${error.message}; providerConfigRequests=${providerConfigRequests}; routeTrace=${routeTrace.join(" | ")}`);
        });
        assert.match((await page.locator("#login-heading").textContent())?.trim() ?? "", /読み込めませんでした/);
        assert.equal(await page.getByText(/ログイン方法を読み込めませんでした/).count(), 1);
        await page.locator("#email").evaluate((element) => { element.value = "draft@example.test"; });
        await page.locator("#password").evaluate((element) => { element.value = "draft-password"; });
        await page.locator("#product-auth-retry").click();
        await page.waitForSelector('#product-auth-buttons a[href^="/api/auth/google/start"]', { timeout: 10_000 });
        assert.equal(await page.locator("#email").inputValue(), "draft@example.test");
        assert.equal(await page.locator("#password").inputValue(), "draft-password");
        assert.equal(new URL(await page.locator('#product-auth-buttons a[href^="/api/auth/google/start"]').getAttribute("href"), STAGING_ORIGIN).searchParams.get("return"), "/manuals");
        assert.equal(providerConfigRequests, 2);
        assert.equal(downloadCount, 0, "provider retry must not trigger a download");
      } else {
        await page.waitForSelector('#product-auth-buttons a[href^="/api/auth/google/start"]', { timeout: 10_000 });
      }
      for (let attempt = 0; attempt < 100 && !routeTrace.some((entry) => entry.endsWith("/api/auth/logout 200")); attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.equal(fixture.database.prepare("SELECT revoked_at IS NOT NULL AS revoked FROM auth_sessions WHERE id = 'browser-product-session'").get().revoked, 1, routeTrace.join(" | "));
      assert.ok(routeTrace.some((entry) => entry.endsWith("/api/auth/logout 200")), routeTrace.join(" | "));
      if (providerFailureRetry) {
        assert.equal(providerConfigRequests, 2, "logout completion must not rerender the ready login UI");
        assert.equal(await page.locator('#product-auth-buttons a[href^="/api/auth/google/start"]').count(), 1);
        assert.equal(await page.locator("#email").inputValue(), "draft@example.test");
        assert.equal(await page.locator("#password").inputValue(), "draft-password");
        assert.equal(new URL(await page.locator('#product-auth-buttons a[href^="/api/auth/google/start"]').getAttribute("href"), STAGING_ORIGIN).searchParams.get("return"), "/manuals");
      }
    }
  } finally {
    await page.close();
    await context.close();
    fixture.restoreFetch();
  }
}

async function runProviderBrowser(provider, { startFailureOnce = false } = {}) {
  const fixture = await createFixture(provider);
  const providerConfig = provider === "google"
    ? { origin: GOOGLE_AUTH_ORIGIN, authorizationPath: "/o/oauth2/v2/auth", callbackPath: "/api/auth/google/callback", clientId: "google-browser-test-client", subject: "synthetic-browser-subject", issuer: "https://accounts.google.com" }
    : { origin: CHATGPT_AUTH_ORIGIN, authorizationPath: "/api/accounts/authorize", callbackPath: "/api/auth/chatgpt/callback", clientId: "synthetic-siwc-client", subject: "synthetic-siwc-subject", issuer: "https://auth.openai.com" };
  const context = await chromium.launchPersistentContext("", {
    channel: process.platform === "win32" ? "chrome" : "chromium",
    headless: true,
    ignoreHTTPSErrors: true
  });
  const page = await context.newPage();
  const browserExternalRequests = [];
  const routeTrace = [];
  let startFailurePending = startFailureOnce;
  await page.route("**/*", async (route) => {
    const requestUrl = new URL(route.request().url());
    routeTrace.push(`${route.request().method()} ${requestUrl.origin}${requestUrl.pathname}`);
    if (requestUrl.origin === providerConfig.origin && requestUrl.pathname === providerConfig.authorizationPath) {
      browserExternalRequests.push({ origin: requestUrl.origin, pathname: requestUrl.pathname, synthetic: true });
      fixture.setNonce(requestUrl.searchParams.get("nonce") ?? "");
      const callback = new URL(`${STAGING_ORIGIN}${providerConfig.callbackPath}`);
      callback.searchParams.set("code", "synthetic-browser-code");
      callback.searchParams.set("state", requestUrl.searchParams.get("state") ?? "");
      await route.fulfill({
        status: 200,
        contentType: "text/html; charset=utf-8",
        body: `<!doctype html><script>location.replace(${JSON.stringify(callback.toString())})</script>`
      });
      return;
    }
    if (requestUrl.origin !== STAGING_ORIGIN) {
      browserExternalRequests.push({ origin: requestUrl.origin, pathname: requestUrl.pathname, synthetic: false });
      await route.abort();
      return;
    }
    try {
      routeTrace.push("worker-start");
      const requestEnv = startFailurePending && requestUrl.pathname === `/api/auth/${provider}/start`
        ? { ...fixture.env, ONBOARDING_RATE_LIMITER: { limit: async () => ({ success: false }) } }
        : fixture.env;
      if (startFailurePending && requestUrl.pathname === `/api/auth/${provider}/start`) startFailurePending = false;
      const response = await worker.fetch(browserRequest(route), requestEnv, {});
      routeTrace.push(`worker-done-${response.status}`);
      const body = Buffer.from(await response.arrayBuffer());
      routeTrace.push(`body-${body.length}`);
      if (requestUrl.pathname === `/api/auth/${provider}/start` && response.status === 302) {
        const providerLocation = response.headers.get("location");
        assert.ok(providerLocation);
        const headers = Object.fromEntries(response.headers.entries());
        delete headers.location;
        await route.fulfill({
          status: 200,
          headers,
          contentType: "text/html; charset=utf-8",
          body: `<!doctype html><script>location.replace(${JSON.stringify(providerLocation)})</script>`
        });
        routeTrace.push("start-as-provider-page");
        return;
      }
      if (requestUrl.pathname === providerConfig.callbackPath && response.status === 302) {
        assert.equal(response.headers.get("referrer-policy"), "no-referrer", "successful callback must prevent callback URL referrer leakage");
        const returnLocation = response.headers.get("location");
        assert.ok(returnLocation);
        const setCookie = response.headers.get("set-cookie") ?? "";
        const sessionCookieMatch = setCookie.match(/__Host-mm_product=([^;]+)/u);
        assert.ok(sessionCookieMatch, "callback must return the first-party session cookie");
        assert.match(setCookie, /__Host-mm_product=[^;]+; Max-Age=\d+; Path=\/; HttpOnly; Secure; SameSite=Lax/u);
        // Playwright's route.fulfill does not populate its cookie jar from a
        // synthetic response. Materialize the exact Worker Set-Cookie value so
        // subsequent browser fetches exercise the real HttpOnly session path.
        await context.addCookies([{
          name: "__Host-mm_product",
          value: decodeURIComponent(sessionCookieMatch[1]),
          domain: new URL(STAGING_ORIGIN).hostname,
          path: "/",
          secure: true,
          httpOnly: true,
          sameSite: "Lax"
        }]);
        const onboarding = await worker.fetch(new Request(returnLocation), fixture.env, {});
        const onboardingBody = Buffer.from(await onboarding.arrayBuffer()).toString("utf8");
        const headers = Object.fromEntries(response.headers.entries());
        delete headers.location;
        await route.fulfill({
          status: 200,
          headers: { ...headers, "content-type": "text/html; charset=utf-8" },
          body: `<script>history.replaceState(null, "", ${JSON.stringify(new URL(returnLocation).pathname + new URL(returnLocation).search)})</script>${onboardingBody}`
        });
        routeTrace.push("callback-as-return-page");
        return;
      }
      await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers.entries()), body });
      routeTrace.push("fulfilled");
    } catch (error) {
      await route.abort("failed");
      throw error;
    }
  });

  try {
    const handoff = "A".repeat(43);
    const requestedAction = "save";
    await page.goto(`${STAGING_ORIGIN}/onboarding/continue#handoff=${handoff}&action=${requestedAction}&requestedAction=${requestedAction}`, { waitUntil: "commit", timeout: 10_000 }).catch((error) => {
      throw new Error(`${error.message}; routeTrace=${routeTrace.join(" | ")}`);
    });
    await page.waitForSelector("#bootstrap", { timeout: 10_000 });
    assert.notEqual((await page.locator("#status").textContent())?.trim(), "", "initial onboarding page must expose a status notice");
    await page.locator("#bootstrap").click();
    const providerSelector = `#product-auth-buttons a[href^="/api/auth/${provider}/start"]`;
    const otherProvider = provider === "google" ? "chatgpt" : "google";
    const otherProviderSelector = `#product-auth-buttons a[href^="/api/auth/${otherProvider}/start"]`;
    await page.waitForSelector(providerSelector, { timeout: 10_000 });
    assert.equal(await page.locator("#login-form").getAttribute("aria-hidden"), "true");
    assert.equal(await page.locator("#login-form").evaluate((element) => getComputedStyle(element).display), "none", "provider-only login must hide the password form in the rendered UI");
    assert.equal(await page.locator(".auth-divider").count(), 0, "a single provider must not show an orphaned separator");
    assert.equal((await page.locator("#login-heading").textContent())?.trim(), `${provider === "google" ? "Google" : "ChatGPT"}でログインしてください。`);
    assert.equal(await page.locator(otherProviderSelector).count(), 0, `${otherProvider} must not expose an unconfigured login action`);
    const providerStartHref = await page.locator(providerSelector).getAttribute("href");
    assert.equal(new URL(providerStartHref, STAGING_ORIGIN).searchParams.get("return"), "/onboarding/continue");
    await page.locator(providerSelector).click();
    if (startFailureOnce) {
      await page.waitForURL((url) => url.pathname === `/api/auth/${provider}/start`, { waitUntil: "domcontentloaded", timeout: 10_000 });
      assert.match(await page.locator("body").innerText(), /ログインを開始できませんでした/u);
      assert.equal(await page.locator("a.primary-button").getAttribute("href"), `${STAGING_ORIGIN}/onboarding/continue`);
      await page.locator("a.primary-button").click();
      await page.waitForURL(`${STAGING_ORIGIN}/onboarding/continue`, { timeout: 10_000 });
      await page.locator("#bootstrap").click();
      await page.waitForSelector(providerSelector, { timeout: 10_000 });
      assert.equal(await page.locator(providerSelector).getAttribute("href") && new URL(await page.locator(providerSelector).getAttribute("href"), STAGING_ORIGIN).searchParams.get("return"), "/onboarding/continue");
      await page.locator(providerSelector).click();
    }
    await page.waitForURL(`${STAGING_ORIGIN}/onboarding/continue`, { timeout: 10_000 }).catch((error) => {
      throw new Error(`${error.message}; routeTrace=${routeTrace.join(" | ")}`);
    });
    await page.waitForFunction((expected) => {
      const raw = sessionStorage.getItem("meccha-manual:onboarding-operation");
      try { return JSON.parse(raw || "null")?.activeHandoffId === expected; } catch { return false; }
    }, handoff, { timeout: 10_000 }).catch(async (error) => {
      throw new Error(`${error.message}; url=${page.url()}; operation=${await page.evaluate(() => sessionStorage.getItem("meccha-manual:onboarding-operation"))}; loginReturn=${await page.evaluate(() => sessionStorage.getItem("meccha-manual:product-login-return"))}; routeTrace=${routeTrace.join(" | ")}`);
    });
    const restored = await page.evaluate(() => ({
      operation: sessionStorage.getItem("meccha-manual:onboarding-operation"),
      loginReturn: sessionStorage.getItem("meccha-manual:product-login-return"),
      hash: location.hash,
      status: document.querySelector("#status")?.textContent?.trim() || ""
    }));
    const operation = JSON.parse(restored.operation || "null");
    assert.equal(restored.loginReturn, null, "login return marker is one-shot and must be consumed after restoration");
    assert.equal(restored.hash, "", "handoff fragment must be scrubbed after it is copied into sessionStorage");
    assert.notEqual(restored.status, "", "restored onboarding page must expose a status notice");
    assert.equal(operation?.version, 2);
    assert.equal(operation?.activeHandoffId, handoff);
    assert.equal(operation?.entries?.length, 1);
    assert.equal(operation.entries[0].handoffId, handoff);
    assert.equal(operation.entries[0].outputAction, requestedAction);
    assert.equal(operation.entries[0].requestedAction, requestedAction);
    assert.equal(operation.entries[0].state, "active");
    assert.match(operation.entries[0].operationId, /^[A-Za-z0-9_-]{43}$/u);
    assert.ok(Number.isFinite(Date.parse(operation.entries[0].createdAt)));
    assert.deepEqual(await page.evaluate(async () => (await fetch("/api/auth/providers", { credentials: "same-origin" })).json()), {
      providers: { google: provider === "google", chatgpt: provider === "chatgpt" },
      password: false
    });

    const cookies = await context.cookies(STAGING_ORIGIN);
    const sessionCookie = cookies.find((cookie) => cookie.name === "__Host-mm_product");
    assert.ok(sessionCookie, `Worker callback must establish the browser session cookie; browser cookies=${cookies.map((cookie) => cookie.name).join(",")}; routeTrace=${routeTrace.join(" | ")}`);
    assert.equal(sessionCookie.path, "/");
    assert.equal(sessionCookie.secure, true);
    assert.equal(sessionCookie.httpOnly, true);
    assert.equal(sessionCookie.sameSite, "Lax");
    assert.equal(await page.evaluate(() => document.cookie.includes("__Host-mm_product")), false, "session token must stay out of JavaScript");

    const sessionResponse = await page.evaluate(async () => {
      const response = await fetch("/api/session", { credentials: "same-origin" });
      return { status: response.status, body: await response.json() };
    });
    assert.equal(sessionResponse.status, 200);
    const identity = fixture.database.prepare("SELECT application_id, issuer, subject FROM identities WHERE issuer = ?").get(providerConfig.issuer);
    assert.equal(sessionResponse.body.user.id, identity.application_id);
    assert.equal(identity.issuer, providerConfig.issuer);
    if (provider === "google") assert.equal(identity.subject, providerConfig.subject);
    else assert.match(identity.subject, /^siwc:[0-9a-f]{64}$/u);
    assert.equal(fixture.database.prepare("SELECT auth_method FROM auth_sessions WHERE application_id = ?").get(identity.application_id).auth_method, provider);
    assert.equal(sessionResponse.body.workspaces.length, 1);
    assert.equal(await page.evaluate(() => location.pathname), "/onboarding/continue");
    assert.deepEqual(browserExternalRequests, [{ origin: providerConfig.origin, pathname: providerConfig.authorizationPath, synthetic: true }]);
  } finally {
    await page.close();
    await context.close();
    fixture.restoreFetch();
  }
}

async function runParallelProviderBrowser(provider) {
  const fixture = await createFixture(provider);
  const providerConfig = provider === "google"
    ? { origin: GOOGLE_AUTH_ORIGIN, authorizationPath: "/o/oauth2/v2/auth", callbackPath: "/api/auth/google/callback" }
    : { origin: CHATGPT_AUTH_ORIGIN, authorizationPath: "/api/accounts/authorize", callbackPath: "/api/auth/chatgpt/callback" };
  const context = await chromium.launchPersistentContext("", {
    channel: process.platform === "win32" ? "chrome" : "chromium",
    headless: true,
    ignoreHTTPSErrors: true
  });
  const pages = [await context.newPage(), await context.newPage()];
  const pending = new WeakMap();
  const callbackStatuses = [];
  let sequence = 0;
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === providerConfig.origin && url.pathname === providerConfig.authorizationPath) {
      const page = route.request().frame().page();
      const state = url.searchParams.get("state") ?? "";
      const code = `parallel-browser-${provider}-${sequence++}`;
      fixture.setNonce(url.searchParams.get("nonce") ?? "", code);
      pending.set(page, { state, code });
      await route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: "<!doctype html><title>provider fixture</title>" });
      return;
    }
    if (url.origin !== STAGING_ORIGIN) {
      await route.abort();
      return;
    }
    const response = await worker.fetch(browserRequest(route), fixture.env, {});
    const headers = Object.fromEntries(response.headers.entries());
    const setCookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
    for (const setCookie of setCookies) {
      const [nameValue, ...attributes] = setCookie.split(";");
      const separator = nameValue.indexOf("=");
      if (separator < 1) continue;
      const name = nameValue.slice(0, separator);
      const value = nameValue.slice(separator + 1);
      const maxAge = attributes.find((attribute) => /^\s*Max-Age=/iu.test(attribute))?.split("=")[1]?.trim();
      if (maxAge === "0") await context.clearCookies({ name });
      else await context.addCookies([{ name, value: decodeURIComponent(value), domain: new URL(STAGING_ORIGIN).hostname, path: "/", secure: true, httpOnly: true, sameSite: "Lax" }]);
    }
    if (url.pathname === `/api/auth/${provider}/start` && response.status === 302) {
      const location = response.headers.get("location");
      await route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: `<!doctype html><script>location.replace(${JSON.stringify(location ?? "")})</script>` });
      return;
    }
    if (url.pathname === providerConfig.callbackPath) {
      callbackStatuses.push({ code: url.searchParams.get("code"), error: url.searchParams.get("error"), status: response.status });
      if (response.status === 302) {
        const returnLocation = response.headers.get("location");
        const returned = returnLocation ? await worker.fetch(new Request(returnLocation), fixture.env, {}) : new Response(null, { status: 200 });
        const returnedHeaders = Object.fromEntries(returned.headers.entries());
        await route.fulfill({ status: 200, headers: returnedHeaders, body: Buffer.from(await returned.arrayBuffer()) });
        return;
      }
    }
    await route.fulfill({ status: response.status, headers, body: Buffer.from(await response.arrayBuffer()) });
  });
  const start = async (page) => {
    await page.goto(`${STAGING_ORIGIN}/api/auth/${provider}/start?return=%2F`, { waitUntil: "domcontentloaded", timeout: 15_000 });
    const transaction = pending.get(page);
    assert.ok(transaction, `${provider} start must reach its provider fixture`);
    return transaction;
  };
  const callback = async (page, transaction, action) => {
    const query = action === "cancel" ? `error=access_denied&state=${encodeURIComponent(transaction.state)}` : `code=${encodeURIComponent(transaction.code)}&state=${encodeURIComponent(transaction.state)}`;
    await page.goto(`${STAGING_ORIGIN}${providerConfig.callbackPath}?${query}`, { waitUntil: "domcontentloaded", timeout: 15_000 });
    return callbackStatuses.at(-1);
  };
  try {
    for (const [firstAction, order] of [["success", [0, 1]], ["success", [1, 0]], ["cancel", [0, 1]], ["cancel", [1, 0]]]) {
      const first = await start(pages[0]);
      const second = await start(pages[1]);
      const transactions = [first, second];
      const firstResult = await callback(pages[order[0]], transactions[order[0]], firstAction === "cancel" && order[0] === 0 ? "cancel" : "success");
      assert.equal(firstResult.status, firstAction === "cancel" && order[0] === 0 ? 401 : 302, `${provider}/${firstAction}/${order.join(",")}`);
      const secondResult = await callback(pages[order[1]], transactions[order[1]], firstAction === "cancel" && order[1] === 0 ? "cancel" : "success");
      assert.equal(secondResult.status, firstAction === "cancel" && order[1] === 0 ? 401 : 302, `${provider}/${firstAction}/${order.join(",")}/second`);
      assert.equal((await context.cookies(STAGING_ORIGIN)).filter((cookie) => cookie.name.startsWith("__Host-mm_oauth_")).length, 0, `${provider} callbacks must clear only their completed transaction cookie`);
    }
    await context.addCookies([
      { name: "__Host-mm_access", value: "legacy-browser-access", domain: new URL(STAGING_ORIGIN).hostname, path: "/", secure: true, httpOnly: true, sameSite: "Lax" },
      { name: "__Host-mm_refresh", value: "legacy-browser-refresh", domain: new URL(STAGING_ORIGIN).hostname, path: "/", secure: true, httpOnly: true, sameSite: "Lax" }
    ]);
    const legacyFirst = await start(pages[0]);
    const legacySecond = await start(pages[1]);
    await callback(pages[0], legacyFirst, "success");
    const afterProductLogin = await context.cookies(STAGING_ORIGIN);
    assert.equal(afterProductLogin.some((cookie) => cookie.name === "__Host-mm_access"), false, `${provider} product success must clear legacy access cookie`);
    assert.equal(afterProductLogin.some((cookie) => cookie.name === "__Host-mm_refresh"), false, `${provider} product success must clear legacy refresh cookie`);
    const productCookie = afterProductLogin.find((cookie) => cookie.name === "__Host-mm_product");
    assert.ok(productCookie, `${provider} product success must issue product cookie`);
    const logout = await pages[0].evaluate(async () => (await fetch("/api/auth/logout", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status);
    assert.equal(logout, 200);
    await pages[0].goto(`${STAGING_ORIGIN}/`, { waitUntil: "domcontentloaded", timeout: 15_000 });
    await pages[0].waitForSelector("#login-form", { state: "attached", timeout: 10_000 });
    await pages[0].waitForSelector(`#product-auth-buttons a[href^="/api/auth/${provider}/start"]`, { timeout: 10_000 });
    assert.equal(await pages[0].locator("#login-form").evaluate((element) => getComputedStyle(element).display), "none", `${provider} logout must return to the provider-only login UI`);
    assert.equal(await pages[0].locator(".auth-divider").count(), 0, `${provider} logout must not show an orphaned separator`);
    assert.equal((await context.cookies(STAGING_ORIGIN)).some((cookie) => cookie.name === "__Host-mm_product"), false, `${provider} product logout must clear product cookie before reload`);
    await callback(pages[1], legacySecond, "success");
  } finally {
    await Promise.all(pages.map((page) => page.close()));
    await context.close();
    fixture.restoreFetch();
  }
}

test("product auth browser uses a synthetic Google callback, a first-party HttpOnly session, and preserves the handoff", { timeout: 60_000 }, async () => {
  await runProviderBrowser("google");
});

test("product auth start recovery returns to the same handoff before retrying Google", { timeout: 60_000 }, async () => {
  await runProviderBrowser("google", { startFailureOnce: true });
});

test("product auth browser keeps parallel transaction cookies and clears legacy credentials for Google and ChatGPT", { timeout: 120_000 }, async () => {
  await runParallelProviderBrowser("google");
  await runParallelProviderBrowser("chatgpt");
});

test("configured synthetic ChatGPT browser provider creates the same session and preserves the handoff", { timeout: 60_000 }, async () => {
  await runProviderBrowser("chatgpt");
});

test("product auth start failure renders a Japanese browser recovery page", { timeout: 60_000 }, async () => {
  const fixture = await createFixture("google");
  const context = await chromium.launchPersistentContext("", {
    channel: process.platform === "win32" ? "chrome" : "chromium",
    headless: true,
    ignoreHTTPSErrors: true
  });
  const page = await context.newPage();
  fixture.env.ONBOARDING_RATE_LIMITER = { limit: async () => ({ success: false }) };
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== STAGING_ORIGIN) {
      await route.abort();
      return;
    }
    const response = await worker.fetch(browserRequest(route), fixture.env, {});
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers.entries()),
      body: Buffer.from(await response.arrayBuffer())
    });
  });
  try {
    const response = await page.goto(`${STAGING_ORIGIN}/api/auth/google/start?return=%2Fonboarding%2Fcontinue`, { waitUntil: "domcontentloaded", timeout: 15_000 });
    assert.equal(response?.status(), 429);
    assert.match(response?.headers()["content-type"] ?? "", /^text\/html;/u);
    assert.equal(response?.headers()["referrer-policy"], "no-referrer");
    assert.match(await page.locator("body").innerText(), /ログインを開始できませんでした/u);
    assert.match(await page.locator("body").innerText(), /再度お試しください/u);
    assert.equal(await page.locator("a.primary-button").getAttribute("href"), `${STAGING_ORIGIN}/onboarding/continue`);
    assert.equal(await page.locator("a.primary-button").count(), 1);
    assert.equal(page.url(), `${STAGING_ORIGIN}/api/auth/google/start?return=%2Fonboarding%2Fcontinue`);
  } finally {
    await page.close();
    await context.close();
    fixture.restoreFetch();
  }
});

test("browser product logout revokes the first-party session and returns to the password login UI", { timeout: 60_000 }, async () => {
  await runProductSessionBrowser({ expired: false });
});

test("expired browser product session receives 401 and renders the password login UI", { timeout: 60_000 }, async () => {
  await runProductSessionBrowser({ expired: true });
});

test("browser provider configuration failure renders retry and preserves return path and input", { timeout: 60_000 }, async () => {
  await runProductSessionBrowser({ expired: false, providerFailureRetry: true, logoutDelayMs: 500 });
});

test("初回ログインのprovider設定失敗はpasswordへfallbackせずretry成功後にpasswordを表示する", { timeout: 60_000 }, async () => {
  await runProductSessionBrowser({ initialVisit: true, passwordSupported: true, providerFailureRetry: true });
});


test("product session preserves the selected viewer after a bad code and shows each member clearly on a phone", { timeout: 45_000 }, async () => {
  const fixture = await createFixture();
  let context;
  try {
    const owner = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const learner = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const workspace = "00000000-0000-4000-8000-000000000201";
    const token = await seedProductBrowserSession(fixture, { expired: false, applicationId: owner });
    const now = new Date().toISOString();
    fixture.database.prepare("INSERT INTO identities VALUES (?, 'https://accounts.google.com', 'browser-learner', 'active', ?, ?)").run(learner, now, now);
    fixture.database.prepare("INSERT INTO profiles VALUES (?, '研修担当', 'ja-JP', 'Asia/Tokyo', ?, ?)").run(learner, now, now);
    const { code } = await new D1WorkspaceRepository(fixture.env.DB).issueJoinCode(learner, now);
    const postedRoles = [], errors = [];
    context = await chromium.launchPersistentContext("", { channel: process.platform === "win32" ? "chrome" : "chromium", headless: true });
    await context.addCookies([{ name: "__Host-mm_product", value: token, domain: new URL(STAGING_ORIGIN).hostname, path: "/", secure: true, httpOnly: true, sameSite: "Lax" }]);
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    page.on("pageerror", error => errors.push(error.name));
    await page.route("**/*", async route => {
      const request = route.request();
      if (new URL(request.url()).origin !== STAGING_ORIGIN) return route.abort();
      if (request.method() === "POST" && request.url().endsWith("/members")) postedRoles.push(request.postDataJSON().role);
      const response = await worker.fetch(browserRequest(route), fixture.env, {});
      await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(STAGING_ORIGIN + "/");
    await page.locator("#members-reload-button").click();
    const join = page.locator("#member-join-code"), role = page.locator("#member-role");
    const add = page.locator("#member-add-submit");
    await join.fill(code);
    await add.click();
    assert.equal(await page.locator("#member-role:focus").count(), 1);
    assert.equal(await role.inputValue(), "");
    await role.selectOption("viewer");
    await join.fill("invalid");
    await add.click();
    await page.locator("#member-join-code-error").waitFor();
    assert.equal(await page.locator("#member-join-code:focus").count(), 1);
    assert.equal(await role.inputValue(), "viewer");
    assert.equal(await add.innerText(), "閲覧者として追加");
    assert.deepEqual(postedRoles, []);
    await join.fill(code);
    await add.click();
    await page.locator("#members-message").filter({ hasText: "メンバーを追加しました" }).waitFor();
    assert.deepEqual(postedRoles, ["viewer"]);
    assert.equal(fixture.database.prepare("SELECT role FROM workspace_members WHERE workspace_id = ? AND application_id = ?").get(workspace, learner).role, "viewer");
    assert.equal(await join.inputValue() === "", true);
    assert.equal(await role.inputValue(), "");
    assert.equal(await add.innerText(), "メンバーを追加");
    const table = page.getByRole("table", { name: "ワークスペースメンバー一覧" });
    assert.equal(await table.getByRole("columnheader").count(), 4);
    const row = table.getByRole("row", { name: /研修担当/ });
    assert.equal(await row.getByRole("combobox", { name: "研修担当さんの権限" }).inputValue(), "viewer");
    assert.equal(await row.getByRole("button", { name: /研修担当さんの\s*利用を停止/ }).count(), 1, await row.ariaSnapshot());
    for (const width of [320, 390, 568, 768, 1024, 1366]) {
      await page.setViewportSize({ width, height: 768 });
      assert.deepEqual(await table.evaluate(node => {
        const fits = node.parentElement.scrollWidth <= node.parentElement.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth;
        const readable = [...node.querySelectorAll("tbody .workspace-name, tbody .badge")].every(item => {
          const range = document.createRange();
          range.selectNodeContents(item);
          const rects = Array.from(range.getClientRects());
          return rects.length > 0 && rects.every(rect => Math.abs(rect.top - rects[0].top) < 3);
        });
        const usable = [...node.querySelectorAll("button, select")].every(control => {
          const box = control.getBoundingClientRect();
          return box.width >= 44 && box.height >= 44 && box.left >= 0 && box.right <= innerWidth;
        });
        return { fits, readable, usable };
      }), { fits: true, readable: true, usable: true }, width + "px の一覧で氏名・権限・状態を横書きのまま読んで操作できる");
    }
    assert.deepEqual(errors, []);
  } finally {
    await context?.close();
    fixture.restoreFetch();
  }
});

test("product session owner transfer confirms, cancels, then atomically demotes actor and reloads UI", { timeout: 45_000 }, async () => {
  const fixture = await createFixture("google");
  let context;
  try {
    const actorId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const token = await seedProductBrowserSession(fixture, { expired: false, applicationId: actorId });
    const workspaceId = "00000000-0000-4000-8000-000000000201";
    const targetId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const now = new Date().toISOString();
    fixture.database.prepare("INSERT INTO identities VALUES (?, 'https://accounts.google.com', 'transfer-browser-target', 'active', ?, ?)").run(targetId, now, now);
    fixture.database.prepare("INSERT INTO profiles VALUES (?, '移管先担当', 'ja-JP', 'Asia/Tokyo', ?, ?)").run(targetId, now, now);
    fixture.database.prepare("INSERT INTO workspace_members VALUES (?, ?, 'editor', 'active', ?, ?)").run(workspaceId, targetId, now, now);
    context = await chromium.launchPersistentContext("", { channel: process.platform === "win32" ? "chrome" : "chromium", headless: true, ignoreHTTPSErrors: true });
    await context.addCookies([{ name: "__Host-mm_product", value: token, domain: new URL(STAGING_ORIGIN).hostname, path: "/", secure: true, httpOnly: true, sameSite: "Lax" }]);
    const page = await context.newPage();
    page.setDefaultTimeout(8_000);
    let posts = 0;
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", async (route) => {
      if (new URL(route.request().url()).origin !== STAGING_ORIGIN) return route.abort();
      if (route.request().url().endsWith("/owner-transfer")) posts += 1;
      const response = await worker.fetch(browserRequest(route), fixture.env, {});
      await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
    });
    await page.goto(STAGING_ORIGIN + "/");
    await page.locator("#members-reload-button").click();
    const button = page.locator("#member-transfer-" + targetId);
    await button.waitFor();
    const cancelled = page.waitForEvent("dialog");
    const cancelClick = button.click();
    const cancelDialog = await cancelled;
    assert.match(cancelDialog.message(), /移管先担当/);
    assert.match(cancelDialog.message(), /対象が管理責任者になり、自分は管理者になります/);
    await cancelDialog.dismiss();
    await cancelClick;
    assert.equal(posts, 0);
    const confirmed = page.waitForEvent("dialog");
    const transferClick = button.click();
    await (await confirmed).accept();
    await transferClick;
    await page.waitForFunction(() => document.querySelector("#members-message")?.textContent.includes("あなたの権限は管理者"));
    assert.equal(posts, 1);
    assert.equal(await page.locator('[id^="member-transfer-"]').count(), 0);
    assert.match(await page.locator(".context-summary").textContent(), /現在の権限：管理者/);
    assert.equal(fixture.database.prepare("SELECT role FROM workspace_members WHERE workspace_id = ? AND application_id = ?").get(workspaceId, actorId).role, "admin");
    assert.equal(fixture.database.prepare("SELECT role FROM workspace_members WHERE workspace_id = ? AND application_id = ?").get(workspaceId, targetId).role, "owner");
    assert.equal(fixture.database.prepare("SELECT count(*) AS n FROM workspace_owner_transfer_permits").get().n, 0);
    assert.equal(fixture.database.prepare("SELECT count(*) AS n FROM audit_logs WHERE workspace_id = ? AND action = 'member.updated' AND target_application_id = ?").get(workspaceId, targetId).n, 1);
    assert.deepEqual(errors, []);
  } finally {
    await context?.close();
    fixture.restoreFetch();
  }
});
