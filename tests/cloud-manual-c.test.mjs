import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, test } from "node:test";
import { exportJWK, SignJWT } from "jose";
import worker from "../apps/worker/src/index.ts";
import { handleCloudManualRoute } from "../apps/worker/src/cloud-manual-router.ts";
import { CloudManualRepository } from "../apps/worker/src/infra/d1/cloud-manual-repository.ts";

const BASE_URL = "https://meccha-manual-staging.meccha-iiyatsu.com";
const ISSUER = "https://access.example.invalid";
const AUDIENCE = "meccha-manual-staging";
const JWKS_URL = `${ISSUER}/.well-known/jwks.json`;
const OWNER_SUBJECT = "cloud-owner";
const OWNER_OPERATION = "cloud-manual-operation-0001";
const NOW = "2026-09-23T00:00:00.000Z";
const ONE_PIXEL_PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const publicJwk = { ...await exportJWK(publicKey), kid: "cloud-c-test", alg: "RS256", use: "sig" };
const migrationNames = [
  "0001_d1_identity_workspace.sql",
  "0002_d1_personal_workspace.sql",
  "0003_d1_onboarding_bootstrap.sql",
  "0004_d1_cloud_manual_claim.sql",
  "0006_d1_manual_editor_branding.sql", "0007_d1_retained_save_recovery.sql", "0008_product_auth_sessions.sql", "0009_d1_owner_transfer.sql", "0010_d1_manual_archive_events.sql"
];

class LocalStatement {
  constructor(database, sql, values = []) { this.database = database; this.sql = sql; this.values = values; }
  bind(...values) {
    if (values.length > 100) throw new Error("D1 parameter limit exceeded");
    const boundBytes = values.reduce((total, value) => total + new TextEncoder().encode(String(value ?? "")).byteLength, 0);
    if (boundBytes > 100 * 1024) throw new Error("D1 bound value limit exceeded");
    return new LocalStatement(this.database, this.sql, values);
  }
  async run() {
    if (/^\s*SELECT changes\(\) AS direct_changes\s*$/iu.test(this.sql)) return { success: true, results: [this.database.prepare(this.sql).get(...this.values)] };
    const beforeTotalChanges = Number(this.database.prepare("SELECT total_changes() AS total_changes").get().total_changes);
    const result = this.database.prepare(this.sql).run(...this.values);
    const afterTotalChanges = Number(this.database.prepare("SELECT total_changes() AS total_changes").get().total_changes);
    return { success: true, meta: { changes: afterTotalChanges - beforeTotalChanges, last_row_id: Number(result.lastInsertRowid) } };
  }
  async first() { return this.database.prepare(this.sql).get(...this.values) ?? null; }
  async all() { return { success: true, results: this.database.prepare(this.sql).all(...this.values) }; }
}

class LocalD1 {
  constructor(database) { this.database = database; this.failAt = -1; this.beforeBatch = null; this.batchCount = 0; this.tail = Promise.resolve(); this.lastError = null; }
  prepare(sql) { return new LocalStatement(this.database, sql); }
  async batch(statements) {
    const task = this.tail.then(async () => {
      this.batchCount += 1;
      this.beforeBatch?.();
      this.database.exec("BEGIN IMMEDIATE");
      try {
        const results = [];
        let operationIndex = 0;
        for (const [index, statement] of statements.entries()) {
          const isDirectChanges = /^\s*SELECT changes\(\) AS direct_changes\s*$/iu.test(statement.sql);
          if (!isDirectChanges && operationIndex++ === this.failAt) throw new Error("injected D1 failure");
          results.push(await statement.run());
        }
        this.database.exec("COMMIT");
        return results;
      } catch (error) {
        this.lastError = error;
        this.database.exec("ROLLBACK");
        throw error;
      }
    });
    this.tail = task.catch(() => undefined);
    return task;
  }
}

class DetailRaceD1 {
  constructor(inner, applyCommit) { this.inner = inner; this.applyCommit = applyCommit; this.applied = false; }
  prepare(sql) {
    const statement = this.inner.prepare(sql);
    return {
      bind: (...values) => {
        const bound = statement.bind(...values);
        return {
          first: async () => {
            const result = await bound.first();
            if (!this.applied && /manual_revisions/u.test(sql)) {
              this.applied = true;
              this.applyCommit();
            }
            return result;
          },
          all: (...args) => bound.all(...args),
          run: (...args) => bound.run(...args)
        };
      }
    };
  }
  batch(statements) { return this.inner.batch(statements); }
}

class AssetReservationRaceD1 {
  constructor(inner, afterStage = () => {}) {
    this.inner = inner;
    this.afterStage = afterStage;
    this.assetReads = 0;
    this.releaseFirstAssetRead = null;
    this.firstAssetReadReady = new Promise((resolve) => { this.releaseFirstAssetRead = resolve; });
    this.releaseSecondAssetRead = null;
    this.secondAssetReadReady = new Promise((resolve) => { this.releaseSecondAssetRead = resolve; });
    this.stagedRelease = false;
    this.intentId = null;
  }
  prepare(sql) {
    const statement = this.inner.prepare(sql);
    const isInitialAssetRead = /FROM claim_assets a/u.test(sql) && /c\.actor_application_id = \?3/u.test(sql);
    return {
      bind: (...values) => {
        const bound = statement.bind(...values);
        return {
          first: async (...args) => {
            const result = await bound.first(...args);
            if (isInitialAssetRead) {
              const readNo = this.assetReads += 1;
              if (readNo === 1) await this.firstAssetReadReady;
              else if (readNo === 2) {
                this.releaseFirstAssetRead();
                await this.secondAssetReadReady;
              }
            }
            return result;
          },
          all: (...args) => bound.all(...args),
          run: async (...args) => {
            const result = await bound.run(...args);
            if (!this.stagedRelease && /UPDATE claim_assets SET status = 'staged'/u.test(sql)) {
              this.stagedRelease = true;
              this.inner.database.prepare("UPDATE claim_intents SET status = 'completed' WHERE id = ?").run(this.intentId);
              this.afterStage();
              this.releaseSecondAssetRead();
            }
            return result;
          }
        };
      }
    };
  }
  batch(statements) { return this.inner.batch(statements); }
}

class MemoryR2 {
  constructor() { this.objects = new Map(); this.putCount = 0; this.failPut = false; this.failAfterPut = false; this.failHead = false; this.failGet = false; }
  async put(key, body, options = {}) {
    this.putCount += 1;
    if (this.failPut) throw new Error("injected R2 put failure");
    if (options.onlyIf?.etagDoesNotMatch === "*" && this.objects.has(key)) return null;
    const bytes = body instanceof Uint8Array ? body.slice() : new Uint8Array(await new Response(body).arrayBuffer());
    this.objects.set(key, { body: bytes, size: bytes.byteLength, httpMetadata: { ...(options.httpMetadata ?? {}) }, customMetadata: { ...(options.customMetadata ?? {}) } });
    if (this.failAfterPut) throw new Error("injected R2 response loss after put");
    return { etag: `etag-${this.putCount}` };
  }
  async head(key) {
    if (this.failHead) throw new Error("injected R2 head failure");
    const object = this.objects.get(key);
    return object ? { size: object.size, httpMetadata: { ...object.httpMetadata }, customMetadata: { ...object.customMetadata } } : null;
  }
  async get(key) {
    if (this.failGet) throw new Error("injected R2 get failure");
    const object = this.objects.get(key);
    return object ? { body: new Response(object.body).body, size: object.size, httpMetadata: { ...object.httpMetadata }, customMetadata: { ...object.customMetadata } } : null;
  }
  async delete(key) { this.objects.delete(key); }
}

let database;
let d1;
let r2;
let env;
const originalFetch = globalThis.fetch;

beforeEach(async () => {
  database = new DatabaseSync(":memory:");
  for (const name of migrationNames) database.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), "utf8"));
  d1 = new LocalD1(database);
  r2 = new MemoryR2();
  env = {
    APP_ENV: "staging",
    APP_BASE_URL: BASE_URL,
    ACCESS_ISSUER: ISSUER,
    ACCESS_AUDIENCE: AUDIENCE,
    ACCESS_JWKS_URL: JWKS_URL,
    DB: d1,
    MANUAL_ASSETS: r2,
    ONBOARDING_RATE_LIMITER: { limit: async () => ({ success: true }) }
  };
  globalThis.fetch = async (url) => {
    assert.equal(String(url), JWKS_URL);
    return Response.json({ keys: [publicJwk] });
  };
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  database?.close();
});

function count(table, where = "") { return Number(database.prepare(`SELECT count(*) AS n FROM ${table}${where}`).get().n); }
function one(sql, ...values) { return database.prepare(sql).get(...values); }
function all(sql, ...values) { return database.prepare(sql).all(...values); }

async function accessToken(subject = OWNER_SUBJECT, claims = {}) {
  const issued = Math.floor(Date.now() / 1000);
  return new SignJWT({ type: "app", sub: subject, ...claims })
    .setProtectedHeader({ alg: "RS256", kid: publicJwk.kid })
    .setIssuer(ISSUER).setAudience(AUDIENCE).setIssuedAt(issued).setExpirationTime(issued + 300).sign(privateKey);
}

async function request(path, { method = "GET", body, headers = {}, subject = OWNER_SUBJECT, origin = BASE_URL, claims = {} } = {}) {
  const requestHeaders = new Headers(headers);
  requestHeaders.set("Cf-Access-Jwt-Assertion", await accessToken(subject, claims));
  if (origin !== null) requestHeaders.set("origin", origin);
  if (body !== undefined && typeof body !== "string" && !(body instanceof Uint8Array)) {
    requestHeaders.set("content-type", "application/json");
    body = JSON.stringify(body);
  }
  requestHeaders.set("cf-connecting-ip", "198.51.100.10");
  const input = new Request(`${BASE_URL}${path}`, { method, headers: requestHeaders, body });
  Object.defineProperty(input, "cf", { value: { colo: "NRT", asn: 64500 }, configurable: true });
  return input;
}

async function jsonRequest(path, options = {}) {
  const { parse = true, ...requestOptions } = options;
  const response = await worker.fetch(await request(path, requestOptions), env, {});
  let payload = null;
  if (parse) {
    try { payload = await response.json(); } catch { /* binary response */ }
  }
  return { response, payload };
}

async function bootstrap() {
  const result = await jsonRequest("/api/onboarding/bootstrap", { method: "POST", body: { operationId: OWNER_OPERATION } });
  assert.equal(result.response.status, 200, JSON.stringify(result.payload));
  const owner = one("SELECT application_id AS id FROM identities WHERE subject = ?", OWNER_SUBJECT);
  assert.ok(owner?.id);
  return { workspaceId: result.payload.workspaceId, actorId: owner.id };
}

async function stageClaim(expectedWorkspaceId, { operationId = "cloud-manual-operation-0002", assetCount = 1, bytes = ONE_PIXEL_PNG, slot = 0, contentType = "image/png" } = {}) {
  const intent = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId, operationId, assetCount } });
  assert.equal(intent.response.status, 201, JSON.stringify(intent.payload));
  const staged = await uploadIntentAsset(intent.payload, operationId, slot, bytes, contentType);
  return { ...intent.payload, operationId, assetCount, bytes, sha256: await digest(bytes), staged };
}

async function uploadIntentAsset(intent, operationId, slot, bytes, contentType = "image/png") {
  const sha256 = await digest(bytes);
  return jsonRequest(`/api/onboarding/claim-intents/${intent.claimIntentId}/assets/${slot}`, {
    method: "PUT", body: bytes,
    headers: {
      "content-type": contentType,
      "content-length": String(bytes.byteLength),
      "x-claim-operation-id": operationId,
      "x-asset-sha256": sha256,
      "x-asset-byte-length": String(bytes.byteLength)
    }
  });
}

async function digest(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

test("製品session cookieが自然消去された業務routeはAccess設定不足へfallbackせずログインへ戻す", async () => {
  const productEnv = { ...env, GOOGLE_OIDC_CLIENT_ID: "synthetic-google-client", GOOGLE_OIDC_CLIENT_SECRET: "synthetic-secret" };
  const providerEnvs = [
    productEnv,
    { ...env, OPENAI_SIWC_CLIENT_ID: "synthetic-chatgpt-client", OPENAI_SIWC_CLIENT_SECRET: "synthetic-secret", OPENAI_SIWC_ENABLED: "true" }
  ];
  const makeRequest = async (headers = {}, expectedWorkspaceId) => new Request(`${BASE_URL}/api/onboarding/claim-intents`, {
    method: "POST",
    headers: { origin: BASE_URL, "content-type": "application/json", ...headers },
    body: JSON.stringify({ operationId: "product-boundary-0001", assetCount: 0, expectedWorkspaceId })
  });

  for (const providerEnv of providerEnvs) {
    const noAccessEnv = { ...providerEnv, ACCESS_ISSUER: undefined, ACCESS_AUDIENCE: undefined, ACCESS_JWKS_URL: undefined };
    const response = await handleCloudManualRoute(await makeRequest(), noAccessEnv);
    assert.equal(response?.status, 401);
    assert.equal((await response?.json()).code, "SESSION_REQUIRED");
  }

  let response = await handleCloudManualRoute(await makeRequest({ cookie: "__Host-mm_product=invalid-product-token" }), productEnv);
  assert.equal(response?.status, 401);
  assert.equal((await response?.json()).code, "SESSION_REQUIRED");

  response = await handleCloudManualRoute(await makeRequest(), { ...productEnv, DB: undefined });
  assert.equal(response?.status, 503);
  assert.equal((await response?.json()).code, "D1_UNAVAILABLE");

  response = await handleCloudManualRoute(await makeRequest({ "Cf-Access-Jwt-Assertion": "invalid.jwt" }), productEnv);
  assert.equal(response?.status, 401);
  assert.equal((await response?.json()).code, "ACCESS_JWT_INVALID");

  const { workspaceId } = await bootstrap();
  response = await handleCloudManualRoute(await makeRequest({ "Cf-Access-Jwt-Assertion": await accessToken() }, workspaceId), productEnv);
  assert.equal(response?.status, 201, await response?.clone().text());

  response = await handleCloudManualRoute(await makeRequest({ "Cf-Access-Jwt-Assertion": await accessToken(OWNER_SUBJECT, { sub: "", common_name: "runner.example" }) }), productEnv);
  assert.equal(response?.status, 403);
  assert.equal((await response?.json()).code, "ACCESS_ACTOR_FORBIDDEN");
});

function claimBody(staged, { title = "最初の手順", description = "画像を含む手順書", steps = undefined } = {}) {
  return {
    operationId: staged.operationId,
    manual: {
      title,
      description,
      steps: steps ?? [{ type: "action", title: "画像を見る", instruction: "画像を確認する", actionType: "click", targetText: null, url: null, assetSlot: staged.assetCount > 0 ? 0 : null }]
    },
    assets: staged.assetCount > 0 ? [{ assetSlot: 0, sha256: staged.sha256 }] : []
  };
}

test("保存先が開けないときはブラウザーだけに復帰方法を示し、読取りで作り直さない", async () => {
  const { workspaceId } = await bootstrap();
  database.prepare("UPDATE workspaces SET status = 'suspended' WHERE id = ?").run(workspaceId);
  const res = await worker.fetch(await request("/manuals", { headers:{ accept:"text/html,application/xhtml+xml" } }), env, {});
  assert.equal(res.status, 403);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.match(res.headers.get("content-type"), /^text\/html/);
  const text = await res.text();
  assert.match(text, /保存した原稿を表示するには[\s\S]*初回の保存時に個人ワークスペースを準備/);
  assert.match(text, /href="\/#recording-guide"[\s\S]*href="\/manuals\/sample"[\s\S]*href="\/"/);
  assert.doesNotMatch(text, /<script|data-workspace|data-expected-user/);
  assert.equal(text.includes(workspaceId), false);
  const { response, payload } = await jsonRequest("/manuals");
  assert.equal(response.status, 403);
  assert.equal(payload.code, "PERSONAL_WORKSPACE_UNAVAILABLE");
  assert.deepEqual(database.prepare("SELECT id FROM workspaces WHERE status='active'").all(), []);
});

test("bootstrap→画像付きclaim→list/detail→asset proxyは保存内容とsha参照を再表示する", async () => {
  const { workspaceId } = await bootstrap();
  const pageResponse = await worker.fetch(await request("/manuals"), env, {});
  assert.equal(pageResponse.status, 200);
  assert.match(pageResponse.headers.get("content-type") ?? "", /^text\/html/u);
  const pageHtml = await pageResponse.text();
  assert.match(pageHtml, new RegExp(`data-workspace-id="${workspaceId}"`));
  assert.match(pageHtml, /data-workspace-name="Personal Workspace" data-workspace-slug="[^"]+"/u);
  const css = await jsonRequest(`/assets/cloud-manual.css?v=20260923`);
  assert.equal(css.response.status, 200);
  assert.match(css.response.headers.get("content-type") ?? "", /^text\/css/u);
  const js = await jsonRequest(`/assets/cloud-manual.js?v=20260923`);
  assert.equal(js.response.status, 200);
  assert.match(js.response.headers.get("content-type") ?? "", /javascript/u);
  const staged = await stageClaim(workspaceId);
  assert.equal(staged.staged.response.status, 200, JSON.stringify(staged.staged.payload));

  const claimed = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body: claimBody(staged) });
  assert.equal(claimed.response.status, 200, JSON.stringify(claimed.payload));
  assert.equal(claimed.payload.status, "claimed");

  const listed = await jsonRequest(`/api/workspaces/${workspaceId}/manuals`);
  assert.equal(listed.response.status, 200);
  assert.equal(listed.payload.manuals.length, 1);
  assert.equal(listed.payload.manuals[0].title, "最初の手順");

  const detail = await jsonRequest(`/api/workspaces/${workspaceId}/manuals/${claimed.payload.manualId}`);
  assert.equal(detail.response.status, 200);
  assert.equal(detail.payload.draft.title, "最初の手順");
  assert.equal(detail.payload.steps.length, 1);
  assert.equal(detail.payload.steps[0].assetId, one("SELECT asset_id FROM claim_assets WHERE claim_intent_id = ?", staged.claimIntentId).asset_id);
  assert.equal(detail.payload.steps[0].assetId !== null, true);
  assert.equal(detail.payload.steps[0].assetUrl, `/api/workspaces/${workspaceId}/assets/${detail.payload.steps[0].assetId}`);

  const asset = await jsonRequest(`/api/workspaces/${workspaceId}/manuals/${claimed.payload.manualId}/assets/${detail.payload.steps[0].assetId}`, { parse: false });
  assert.equal(asset.response.status, 200);
  assert.equal(asset.response.headers.get("content-type"), "image/png");
  assert.deepEqual(new Uint8Array(await asset.response.arrayBuffer()), staged.bytes);
});

test("manual detailはrevision読取後のcommitをstepへ混在させず同一snapshotを返す", async () => {
  const { workspaceId, actorId } = await bootstrap();
  const staged = await stageClaim(workspaceId, { operationId: "detail-snapshot-race-0001", assetCount: 0 });
  const claimed = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, {
    method: "POST",
    body: claimBody(staged, {
      title: "snapshot前",
      description: "snapshot前",
      steps: [{ type: "action", title: "step前", instruction: "確認", actionType: "click", targetText: null, url: null, assetSlot: null }]
    })
  });
  assert.equal(claimed.response.status, 200, JSON.stringify(claimed.payload));
  const path = `/api/workspaces/${workspaceId}/manuals/${claimed.payload.manualId}`;
  const before = (await jsonRequest(path)).payload;
  const revisionId = before.draft.id;
  const stepId = before.steps[0].id;
  const racedD1 = new DetailRaceD1(d1, () => {
    database.prepare("UPDATE manual_revisions SET title = ?, description = ?, content_version = ?, updated_at = ? WHERE id = ?")
      .run("snapshot後", "snapshot後", "f".repeat(32), "2026-09-23T00:00:00.002Z", revisionId);
    database.prepare("UPDATE manual_steps SET title = ?, updated_at = ? WHERE id = ?")
      .run("step後", "2026-09-23T00:00:00.002Z", stepId);
  });
  const detail = await new CloudManualRepository(racedD1).getManual(actorId, workspaceId, claimed.payload.manualId);
  assert.equal(racedD1.applied, true);
  assert.equal(detail?.draft?.contentVersion, before.draft.contentVersion);
  assert.equal(detail?.steps[0]?.title, before.steps[0].title);
  assert.equal(one("SELECT content_version FROM manual_revisions WHERE id = ?", revisionId).content_version, "f".repeat(32));
  assert.equal(one("SELECT title FROM manual_steps WHERE id = ?", stepId).title, "step後");
});

test("MANUAL_ASSETSなしではcloud manual API・画面・static assetをmigrationとして拒否し副作用を残さない", async () => {
  const { workspaceId } = await bootstrap();
  const staged = await stageClaim(workspaceId, { operationId: "binding-guard-operation-0001", assetCount: 0 });
  const claimed = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body: claimBody(staged, { title: "binding guard", description: "保存済み", steps: [] }) });
  assert.equal(claimed.response.status, 200, JSON.stringify(claimed.payload));
  const path = `/api/workspaces/${workspaceId}/manuals/${claimed.payload.manualId}`;
  const before = (await jsonRequest(path)).payload;
  const claimCount = count("claim_intents");
  const manualCount = count("manuals");
  const pending = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId: "binding-guard-operation-0002", assetCount: 0 } });
  assert.equal(pending.response.status, 201);
  env.MANUAL_ASSETS = undefined;

  const claim = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId: "binding-guard-operation-0003", assetCount: 0 } });
  assert.equal(claim.response.status, 503);
  assert.equal(claim.payload.code, "MANUAL_MIGRATION_IN_PROGRESS");
  assert.equal(count("claim_intents"), claimCount + 1);
  const finalize = await jsonRequest(`/api/onboarding/claims/${pending.payload.claimIntentId}`, { method: "POST", body: claimBody(pending, { title: "保存されない", description: "bindingなし", steps: [] }) });
  assert.equal(finalize.response.status, 503);
  assert.equal(finalize.payload.code, "MANUAL_MIGRATION_IN_PROGRESS");
  assert.equal(count("manuals"), manualCount);

  const listed = await jsonRequest(`/api/workspaces/${workspaceId}/manuals`);
  assert.equal(listed.response.status, 503);
  assert.equal(listed.payload.code, "MANUAL_MIGRATION_IN_PROGRESS");
  const patchResult = await jsonRequest(`${path}/draft`, {
    method: "PATCH",
    body: { title: "変更されない", description: "変更されない", expectedUpdatedAt: before.draft.updatedAt, steps: [] }
  });
  assert.equal(patchResult.response.status, 503);
  assert.equal(patchResult.payload.code, "MANUAL_MIGRATION_IN_PROGRESS");
  assert.equal(count("manuals"), manualCount);
  assert.equal(one("SELECT title FROM manuals WHERE id = ?", claimed.payload.manualId).title, before.manual.title);

  const direct = await handleCloudManualRoute(await request(`/api/workspaces/${workspaceId}/manuals`), env);
  assert.equal(direct?.status, 503);
  assert.equal((await direct.json()).code, "MANUAL_MIGRATION_IN_PROGRESS");
  for (const assetPath of ["/assets/cloud-manual.css?v=20260923", "/assets/cloud-manual.js?v=20260923", "/manuals"]) {
    const response = await jsonRequest(assetPath);
    assert.equal(response.response.status, 503, assetPath);
    assert.equal(response.payload.code, "MANUAL_MIGRATION_IN_PROGRESS", assetPath);
  }
  const session = await jsonRequest("/api/session");
  assert.equal(session.response.status, 200);
  assert.equal(session.payload.manuals.status, "migration");
});

test("cloud manualのstep URLは既存manual APIと同じHTTP/HTTPS正規化・拒否境界を使う", async () => {
  const { workspaceId } = await bootstrap();
  const staged = await stageClaim(workspaceId, { operationId: "step-url-contract-0001", assetCount: 0 });
  const claimed = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, {
    method: "POST",
    body: claimBody(staged, { title: "URL契約", description: "正規化", steps: [{ type: "action", title: "移動", instruction: "開く", actionType: "navigate", targetText: null, url: "HTTPS://example.com:000443/?q=a", assetSlot: null }] })
  });
  assert.equal(claimed.response.status, 200, JSON.stringify(claimed.payload));
  const path = `/api/workspaces/${workspaceId}/manuals/${claimed.payload.manualId}`;
  const detail = await jsonRequest(path);
  assert.equal(detail.payload.steps[0].url, "https://example.com/?q=a");
  const invalidClaim = await stageClaim(workspaceId, { operationId: "step-url-contract-0002", assetCount: 0 });
  const invalidClaimResult = await jsonRequest(`/api/onboarding/claims/${invalidClaim.claimIntentId}`, {
    method: "POST",
    body: claimBody(invalidClaim, { title: "拒否", description: "不正URL", steps: [{ type: "action", title: "移動", instruction: "開く", actionType: "navigate", targetText: null, url: "javascript:alert(1)", assetSlot: null }] })
  });
  assert.equal(invalidClaimResult.response.status, 400);
  assert.equal(invalidClaimResult.payload.code, "STEP_URL_INVALID");
  assert.equal(count("manuals"), 1);
  const invalidUrls = [
    "javascript:alert(1)",
    "/relative/path",
    "https://user:secret@example.com/",
    "https://example.com\\path",
    "https://example.com/path with space",
    "https://example.com:99999/",
    "https://xn--bcher-kva.example/",
    "https://example.com/" + "あ".repeat(680)
  ];
  for (const [index, url] of invalidUrls.entries()) {
    const before = (await jsonRequest(path)).payload;
    const result = await jsonRequest(`${path}/draft`, {
      method: "PATCH",
      body: { title: before.manual.title, description: before.draft.description, expectedUpdatedAt: before.draft.updatedAt, steps: [{ id: before.steps[0].id, type: before.steps[0].type, title: before.steps[0].title, instruction: before.steps[0].instruction, actionType: before.steps[0].actionType, targetText: before.steps[0].targetText, url, assetId: null }] }
    });
    assert.equal(result.response.status, 400, `${index}:${url}`);
    assert.equal(result.payload.code, "STEP_URL_INVALID", `${index}:${url}`);
    const after = (await jsonRequest(path)).payload;
    assert.equal(after.steps[0].url, before.steps[0].url, `${index}:${url}`);
    assert.equal(after.manual.updatedAt, before.manual.updatedAt, `${index}:${url}`);
  }
  const before = (await jsonRequest(path)).payload;
  const valid = await jsonRequest(`${path}/draft`, {
    method: "PATCH",
    body: { title: before.manual.title, description: before.draft.description, expectedUpdatedAt: before.draft.updatedAt, steps: [{ id: before.steps[0].id, type: before.steps[0].type, title: before.steps[0].title, instruction: before.steps[0].instruction, actionType: before.steps[0].actionType, targetText: before.steps[0].targetText, url: "https://example.com:000443/?q=a", assetId: null }] }
  });
  assert.equal(valid.response.status, 200, JSON.stringify(valid.payload));
  const after = (await jsonRequest(path)).payload;
  assert.equal(after.steps[0].url, "https://example.com/?q=a");
});

test("PATCHの一括snapshotでtitle/description/追加・削除・並べ替え・画像mappingを原子的に反映する", async () => {
  const { workspaceId, actorId } = await bootstrap();
  const staged = await stageClaim(workspaceId);
  const claimed = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body: claimBody(staged) });
  assert.equal(claimed.response.status, 200, JSON.stringify(claimed.payload));
  const path = `/api/workspaces/${workspaceId}/manuals/${claimed.payload.manualId}`;
  const before = (await jsonRequest(path)).payload;
  const original = before.steps[0];
  const direct = await new CloudManualRepository(d1).updateDraftWithSteps(actorId, workspaceId, claimed.payload.manualId, before.draft.title, before.draft.description, [{ id: original.id, type: original.type, title: original.title, instruction: original.instruction, actionType: original.actionType, targetText: original.targetText, url: original.url, assetId: original.assetId }], before.draft.updatedAt, before.draft.updatedAt);
  assert.ok(Date.parse(direct.updatedAt) > Date.parse(before.draft.updatedAt));
  const directBefore = (await jsonRequest(path)).payload;
  const added = { type: "note", title: "追加", instruction: "確認する", actionType: null, targetText: null, url: null, assetId: original.assetId };

  const edited = await jsonRequest(`${path}/draft`, {
    method: "PATCH",
    body: {
      title: "編集済み手順", description: "説明も更新", expectedUpdatedAt: directBefore.draft.updatedAt,
      steps: [{ ...added }, { id: original.id, type: original.type, title: original.title, instruction: original.instruction, actionType: original.actionType, targetText: original.targetText, url: original.url, assetId: original.assetId }]
    }
  });
  assert.equal(edited.response.status, 200, JSON.stringify(edited.payload));
  const after = (await jsonRequest(path)).payload;
  assert.equal(after.manual.title, "編集済み手順");
  assert.equal(after.draft.description, "説明も更新");
  assert.deepEqual(after.steps.map((step) => step.title), ["追加", "画像を見る"]);
  assert.equal(after.steps[0].assetId, original.assetId);

  const deleted = await jsonRequest(`${path}/draft`, {
    method: "PATCH",
    body: {
      title: "編集済み手順", description: "説明も更新", expectedUpdatedAt: after.draft.updatedAt,
      steps: [{ id: after.steps[0].id, type: after.steps[0].type, title: after.steps[0].title, instruction: after.steps[0].instruction, actionType: after.steps[0].actionType, targetText: after.steps[0].targetText, url: after.steps[0].url, assetId: after.steps[0].assetId }]
    }
  });
  assert.equal(deleted.response.status, 200, JSON.stringify(deleted.payload));
  const final = (await jsonRequest(path)).payload;
  assert.deepEqual(final.steps.map((step) => step.title), ["追加"]);
  assert.equal(count("manual_steps", " WHERE deleted_at IS NOT NULL"), 1);
});

test("new claims stop before staging if the account changes after workspace confirmation", async () => {
  const { workspaceId: confirmed, actorId } = await bootstrap();
  const other = "second-claim-owner";
  const switched = await jsonRequest("/api/onboarding/bootstrap", {
    method: "POST", subject: other, body: { operationId: "second-workspace-0001" }
  });
  assert.equal(switched.response.status, 200);
  assert.notEqual(switched.payload.workspaceId, confirmed);
  const post = (subject, body) => jsonRequest("/api/onboarding/claim-intents", { method: "POST", subject, body });
  const operation = { operationId: OWNER_OPERATION, assetCount: 1 };
  const legacy = await post(other, operation);
  assert.equal(one("SELECT count(*) AS n FROM claim_intents WHERE workspace_id = ?", switched.payload.workspaceId).n, 0,
    "an old tab without explicit confirmation must not create an intent for the new session");
  assert.equal(legacy.response.status, 400);
  assert.equal(legacy.payload.code, "CLAIM_WORKSPACE_INVALID");
  const bound = { ...operation, expectedWorkspaceId: confirmed };
  const mismatch = await post(other, bound);
  assert.equal(mismatch.response.status, 403);
  assert.equal(mismatch.payload.code, "ACCESS_FORBIDDEN");
  assert.equal(count("claim_intents"), 0);
  const accepted = await post(OWNER_SUBJECT, bound);
  assert.equal(accepted.response.status, 201);
  const intent = one("SELECT actor_application_id, workspace_id FROM claim_intents WHERE id = ?", accepted.payload.claimIntentId);
  assert.equal(intent.actor_application_id, actorId);
  assert.equal(intent.workspace_id, confirmed);
  assert.equal((await post(other, bound)).response.status, 403);
  const changed = await post(OWNER_SUBJECT, { ...bound, expectedWorkspaceId: switched.payload.workspaceId });
  assert.equal(changed.response.status, 403);
  assert.equal(changed.payload.claimIntentId, undefined);
  assert.deepEqual((await post(OWNER_SUBJECT, bound)).payload, accepted.payload);
  const finalize = await request(`/api/onboarding/claims/${accepted.payload.claimIntentId}`, {
    method: "POST", subject: other, body: { operationId: OWNER_OPERATION, manual: {}, assets: [] }
  });
  const image = await request(`/api/onboarding/claim-intents/${accepted.payload.claimIntentId}/assets/0`, {
    method: "PUT", subject: other, body: ONE_PIXEL_PNG, headers: {
      "content-type": "image/png", "content-length": String(ONE_PIXEL_PNG.length),
      "x-claim-operation-id": OWNER_OPERATION, "x-asset-sha256": await digest(ONE_PIXEL_PNG),
      "x-asset-byte-length": String(ONE_PIXEL_PNG.length)
    }
  });
  for (const input of [image, finalize]) {
    const response = await handleCloudManualRoute(input, env);
    assert.equal(response.status, 404);
    assert.equal((await response.json()).code, "CLAIM_INTENT_NOT_FOUND");
    assert.equal(input.bodyUsed, false, "a different session must be rejected before reading the payload");
  }
  assert.equal(count("claim_intents"), 1);
  assert.equal(count("manuals"), 0);
  assert.equal(count("claim_assets"), 0);
  assert.equal(r2.putCount, 0);
});

test("new claims require a strict workspace UUID and the active personal creator, not any owner", async () => {
  const { workspaceId } = await bootstrap();
  const post = (expectedWorkspaceId, subject = OWNER_SUBJECT) => jsonRequest("/api/onboarding/claim-intents", {
    method: "POST", subject, body: { operationId: "pin-new-claim-workspace", assetCount: 0, expectedWorkspaceId }
  });
  for (const invalid of [undefined, null, "", "bad", " " + workspaceId, [workspaceId], { workspaceId }, 1]) {
    const denied = await post(invalid);
    assert.equal(denied.response.status, 400);
    assert.equal(denied.payload.code, "CLAIM_WORKSPACE_INVALID");
  }
  const team = await jsonRequest("/api/workspaces", { method: "POST", body: { name: "合成チーム", slug: "pin-team" } });
  assert.equal(team.response.status, 201);
  addEditorMember(workspaceId, "secondary-claim-owner", "owner");
  addEditorMember(workspaceId, "secondary-claim-editor");
  for (const [expected, subject] of [[team.payload.workspaceId], [crypto.randomUUID()],
    [workspaceId, "secondary-claim-owner"], [workspaceId, "secondary-claim-editor"]]) {
    const denied = await post(expected, subject);
    assert.equal(denied.response.status, 403);
    assert.equal(denied.payload.code, "ACCESS_FORBIDDEN");
  }
  assert.equal(count("claim_intents"), 0);
  assert.equal(r2.putCount, 0);
  const created = await post(workspaceId.toUpperCase());
  assert.equal(created.response.status, 201);
  assert.deepEqual((await post(workspaceId)).payload, created.payload);
  assert.equal(count("claim_intents"), 1);
});

test("a competing claim insert checks the resolved workspace before returning the winning intent", async () => {
  const { workspaceId, actorId } = await bootstrap();
  const repository = new CloudManualRepository(d1);
  const create = () => repository.createClaimIntent(actorId, "pin-claim-race-0001", 0, NOW, 900_000, workspaceId);
  const intent = await create();
  let reads = 0;
  // The first lookup misses. SQLite then enforces the existing unique key.
  repository.getClaimIntentByOperation = async () => ++reads === 1 ? null : { ...intent, workspaceId: crypto.randomUUID() };
  await assert.rejects(create(), (error) => error.code === "forbidden");
  assert.equal(reads, 2);
  assert.equal(count("claim_intents"), 1);
});

test("a pre-editor D1 schema never falls back to unpinned claim creation", async () => {
  const legacy = new DatabaseSync(":memory:");
  try {
    for (const name of migrationNames.slice(0, 4)) legacy.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), "utf8"));
    env.DB = new LocalD1(legacy);
    const boot = await jsonRequest("/api/onboarding/bootstrap", { method: "POST", body: { operationId: OWNER_OPERATION } });
    assert.equal(boot.response.status, 200);
    const result = await jsonRequest("/api/onboarding/claim-intents", {
      method: "POST", body: { operationId: OWNER_OPERATION, assetCount: 0, expectedWorkspaceId: boot.payload.workspaceId }
    });
    assert.equal(result.response.status, 503);
    assert.equal(result.payload.code, "D1_UNAVAILABLE");
    assert.equal(legacy.prepare("SELECT count(*) AS n FROM claim_intents").get().n, 0);
    assert.equal(r2.putCount, 0);
  } finally {
    env.DB = d1;
    legacy.close();
  }
});

test("同一operationのintent重複は同じintentを返し、assetCount変更は拒否する", async () => {
  const { workspaceId } = await bootstrap();
  const first = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId: "same-operation-00001", assetCount: 0 } });
  assert.equal(first.response.status, 201);
  const concurrent = await Promise.all([
    jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId: "same-operation-race01", assetCount: 0 } }),
    jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId: "same-operation-race01", assetCount: 0 } })
  ]);
  assert.deepEqual(concurrent.map((result) => result.response.status), [201, 201]);
  assert.equal(concurrent[0].payload.claimIntentId, concurrent[1].payload.claimIntentId);
  const replay = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId: "same-operation-00001", assetCount: 0 } });
  assert.equal(replay.response.status, 201);
  assert.equal(replay.payload.claimIntentId, first.payload.claimIntentId);
  const conflict = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId: "same-operation-00001", assetCount: 1 } });
  assert.equal(conflict.response.status, 409, `${JSON.stringify(conflict.payload)} d1=${d1.lastError?.message ?? "none"}`);
  assert.equal(count("claim_intents"), 2);
});

test("assetはcontent-length、digest、slot、metadataの不一致で拒否され、R2/D1副作用を作らない", async () => {
  const { workspaceId } = await bootstrap();
  const intent = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId: "asset-negative-0001", assetCount: 1 } });
  assert.equal(intent.response.status, 201);
  const bytes = ONE_PIXEL_PNG;
  const sha256 = await digest(bytes);
  const base = {
    method: "PUT", body: bytes,
    headers: { "content-type": "image/png", "content-length": "3", "x-claim-operation-id": "asset-negative-0001", "x-asset-sha256": sha256, "x-asset-byte-length": "3" }
  };
  const wrongLength = await jsonRequest(`/api/onboarding/claim-intents/${intent.payload.claimIntentId}/assets/0`, { ...base, headers: { ...base.headers, "content-length": "2" } });
  assert.equal(wrongLength.response.status, 400);
  const wrongDigest = await jsonRequest(`/api/onboarding/claim-intents/${intent.payload.claimIntentId}/assets/0`, { ...base, headers: { ...base.headers, "x-asset-sha256": "0".repeat(64) } });
  assert.equal(wrongDigest.response.status, 400);
  const wrongType = await jsonRequest(`/api/onboarding/claim-intents/${intent.payload.claimIntentId}/assets/0`, { ...base, headers: { ...base.headers, "content-type": "application/octet-stream" } });
  assert.equal(wrongType.response.status, 415);
  const wrongSlot = await jsonRequest(`/api/onboarding/claim-intents/${intent.payload.claimIntentId}/assets/1`, base);
  assert.equal(wrongSlot.response.status, 400);
  assert.equal(r2.putCount, 0);
  assert.equal(count("claim_assets"), 0);
});

test("claim finalizeのD1途中失敗は全rollbackし、再送はmanualを重複作成しない", async () => {
  const { workspaceId } = await bootstrap();
  const staged = await stageClaim(workspaceId);
  d1.failAt = 1;
  const failed = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body: claimBody(staged) });
  assert.equal(failed.response.status, 503, JSON.stringify(failed.payload));
  assert.equal(count("manuals"), 0);
  assert.equal(count("manual_revisions"), 0);
  assert.equal(count("assets"), 0);
  assert.equal(one("SELECT status FROM claim_intents WHERE id = ?", staged.claimIntentId).status, "pending");
  d1.failAt = -1;
  const retry = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body: claimBody(staged) });
  assert.equal(retry.response.status, 200, JSON.stringify(retry.payload));
  const replay = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body: claimBody(staged) });
  assert.equal(replay.response.status, 200);
  assert.equal(replay.payload.manualId, retry.payload.manualId);
  assert.equal(count("manuals"), 1);
  assert.equal(count("manual_revisions"), 1);
  const altered = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body: claimBody(staged, { title: "別内容" }) });
  assert.equal(altered.response.status, 409);
  assert.equal(count("manuals"), 1);
});

test("R2 put後の応答不達はorphanを残さず、同じslotの再送で一度だけstagedになる", async () => {
  const { workspaceId } = await bootstrap();
  const intentResponse = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId: "r2-response-loss-0001", assetCount: 1 } });
  assert.equal(intentResponse.response.status, 201);
  const bytes = ONE_PIXEL_PNG;
  r2.failAfterPut = true;
  const lost = await uploadIntentAsset(intentResponse.payload, "r2-response-loss-0001", 0, bytes);
  assert.equal(lost.response.status, 200, JSON.stringify(lost.payload));
  assert.equal(count("claim_assets"), 1);
  assert.equal(r2.objects.size, 1);
  r2.failAfterPut = false;
  const retry = await uploadIntentAsset(intentResponse.payload, "r2-response-loss-0001", 0, bytes);
  assert.equal(retry.response.status, 200, JSON.stringify(retry.payload));
  assert.equal(count("claim_assets"), 1);
  assert.equal(r2.objects.size, 1);

  const unknownIntent = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId: "r2-unknown-result-0001", assetCount: 1 } });
  assert.equal(unknownIntent.response.status, 201);
  r2.failAfterPut = true;
  r2.failHead = true;
  const unknown = await uploadIntentAsset(unknownIntent.payload, "r2-unknown-result-0001", 0, bytes);
  assert.equal(unknown.response.status, 503, JSON.stringify(unknown.payload));
  assert.equal(count("claim_assets"), 2);
  assert.equal(one("SELECT status FROM claim_assets WHERE claim_intent_id = ?", unknownIntent.payload.claimIntentId).status, "reserved");
  assert.equal(r2.objects.size, 2);
  r2.failAfterPut = false;
  r2.failHead = false;
  const recovered = await uploadIntentAsset(unknownIntent.payload, "r2-unknown-result-0001", 0, bytes);
  assert.equal(recovered.response.status, 200, JSON.stringify(recovered.payload));
  assert.equal(one("SELECT status FROM claim_assets WHERE claim_intent_id = ?", unknownIntent.payload.claimIntentId).status, "staged");
  assert.equal(count("claim_assets"), 2);
  assert.equal(r2.objects.size, 2);
});

test("同じslotの異なる画像が予約行の競合結果を再利用せず409になる", async () => {
  const { workspaceId } = await bootstrap();
  const intent = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId: "asset-reservation-race-01", assetCount: 1 } });
  assert.equal(intent.response.status, 201, JSON.stringify(intent.payload));
  const differentBytes = ONE_PIXEL_PNG.slice();
  differentBytes[differentBytes.length - 1] ^= 1;
  const reservationRaceD1 = new AssetReservationRaceD1(d1);
  reservationRaceD1.intentId = intent.payload.claimIntentId;
  const originalDb = env.DB;
  env.DB = reservationRaceD1;
  let results;
  try {
    results = await Promise.all([
      uploadIntentAsset(intent.payload, "asset-reservation-race-01", 0, ONE_PIXEL_PNG),
      uploadIntentAsset(intent.payload, "asset-reservation-race-01", 0, differentBytes)
    ]);
  } finally {
    env.DB = originalDb;
  }
  assert.equal(reservationRaceD1.assetReads, 2);
  assert.deepEqual(results.map((result) => result.response.status).sort(), [200, 409]);
  const conflict = results.find((result) => result.response.status === 409);
  assert.equal(conflict?.payload.code, "ASSET_RETRY_CONFLICT", JSON.stringify(results));
  assert.equal(r2.putCount, 1);
  assert.equal(count("claim_assets"), 1);
  assert.equal(one("SELECT status FROM claim_assets WHERE claim_intent_id = ?", intent.payload.claimIntentId).status, "staged");
});

test("予約行の競合再利用はR2 HEAD結果不明を成功扱いしない", async () => {
  const { workspaceId } = await bootstrap();
  const intent = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId: "asset-reservation-head-01", assetCount: 1 } });
  assert.equal(intent.response.status, 201, JSON.stringify(intent.payload));
  const reservationRaceD1 = new AssetReservationRaceD1(d1, () => { r2.failHead = true; });
  reservationRaceD1.intentId = intent.payload.claimIntentId;
  const originalDb = env.DB;
  env.DB = reservationRaceD1;
  let results;
  try {
    results = await Promise.all([
      uploadIntentAsset(intent.payload, "asset-reservation-head-01", 0, ONE_PIXEL_PNG),
      uploadIntentAsset(intent.payload, "asset-reservation-head-01", 0, ONE_PIXEL_PNG)
    ]);
  } finally {
    env.DB = originalDb;
  }
  assert.equal(reservationRaceD1.assetReads, 2);
  assert.deepEqual(results.map((result) => result.response.status).sort(), [200, 503]);
  const unknown = results.find((result) => result.response.status === 503);
  assert.equal(unknown?.payload.code, "ASSET_STAGING_RESULT_UNKNOWN", JSON.stringify(results));
  assert.equal(r2.putCount, 1);
  assert.equal(count("claim_assets"), 1);
  assert.equal(one("SELECT status FROM claim_assets WHERE claim_intent_id = ?", intent.payload.claimIntentId).status, "staged");
});

test("予約行の競合再利用はR2 HEADの固定metadata不一致を409にする", async () => {
  const { workspaceId } = await bootstrap();
  const intent = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId: "asset-reservation-head-02", assetCount: 1 } });
  assert.equal(intent.response.status, 201, JSON.stringify(intent.payload));
  const reservationRaceD1 = new AssetReservationRaceD1(d1, () => {
    const object = r2.objects.values().next().value;
    object.customMetadata.checksum_sha256 = "0".repeat(64);
  });
  reservationRaceD1.intentId = intent.payload.claimIntentId;
  const originalDb = env.DB;
  env.DB = reservationRaceD1;
  let results;
  try {
    results = await Promise.all([
      uploadIntentAsset(intent.payload, "asset-reservation-head-02", 0, ONE_PIXEL_PNG),
      uploadIntentAsset(intent.payload, "asset-reservation-head-02", 0, ONE_PIXEL_PNG)
    ]);
  } finally {
    env.DB = originalDb;
  }
  assert.equal(reservationRaceD1.assetReads, 2);
  assert.deepEqual(results.map((result) => result.response.status).sort(), [200, 409]);
  const mismatch = results.find((result) => result.response.status === 409);
  assert.equal(mismatch?.payload.code, "ASSET_RECONCILIATION_REQUIRED", JSON.stringify(results));
  assert.equal(r2.putCount, 1);
  assert.equal(count("claim_assets"), 1);
  assert.equal(one("SELECT status FROM claim_assets WHERE claim_intent_id = ?", intent.payload.claimIntentId).status, "staged");
});

test("completed claimの期限切れ後も同一payloadの再送は同じmanualを返し、別payloadは拒否する", async () => {
  const { workspaceId } = await bootstrap();
  const staged = await stageClaim(workspaceId, { operationId: "completed-expiry-0001" });
  const path = `/api/onboarding/claims/${staged.claimIntentId}`;
  const body = claimBody(staged);
  const first = await jsonRequest(path, { method: "POST", body });
  assert.equal(first.response.status, 200);
  database.prepare("UPDATE claim_intents SET expires_at = ? WHERE id = ?").run("2020-01-01T00:00:00.000Z", staged.claimIntentId);
  const replay = await jsonRequest(path, { method: "POST", body });
  assert.equal(replay.response.status, 200);
  assert.equal(replay.payload.manualId, first.payload.manualId);
  const altered = await jsonRequest(path, { method: "POST", body: claimBody(staged, { title: "期限後の別内容" }) });
  assert.equal(altered.response.status, 409);
  assert.equal(count("manuals"), 1);
  assert.equal(count("assets"), 1);
});

test("並行slot uploadは合計100MiBを超えず、R2 orphanとD1予約超過を作らない", async () => {
  const { workspaceId } = await bootstrap();
  const assetCount = 11;
  const intent = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId: "parallel-total-limit-01", assetCount } });
  assert.equal(intent.response.status, 201);
  const bytes = new Uint8Array(10 * 1024 * 1024);
  bytes.set(ONE_PIXEL_PNG);
  const results = await Promise.all(Array.from({ length: assetCount }, (_, slot) => uploadIntentAsset(intent.payload, "parallel-total-limit-01", slot, bytes)));
  const successes = results.filter((result) => result.response.status === 200);
  const overLimit = results.filter((result) => result.response.status === 413);
  assert.equal(successes.length, 10, results.map((result) => `${result.response.status}:${JSON.stringify(result.payload)}`).join("\n"));
  assert.equal(overLimit.length, 1, `${results.map((result) => `${result.response.status}:${JSON.stringify(result.payload)}`).join("\n")} claimAssets=${count("claim_assets")} r2Objects=${r2.objects.size}`);
  assert.equal(count("claim_assets"), 10);
  assert.equal(r2.objects.size, 10);
  assert.equal(all("SELECT byte_length FROM claim_assets WHERE claim_intent_id = ?", intent.payload.claimIntentId).reduce((total, row) => total + row.byte_length, 0), 100 * 1024 * 1024);
});

test("200stepsのclaimと再保存を受け入れ、順序と全stepを維持する", async () => {
  const { workspaceId } = await bootstrap();
  const staged = await stageClaim(workspaceId, { operationId: "steps-boundary-0001", assetCount: 0 });
  const steps = Array.from({ length: 200 }, (_, index) => ({
    type: index % 2 === 0 ? "action" : "note",
    title: `手順${index}`,
    instruction: index === 0 ? "" : `確認${index}`,
    actionType: index % 2 === 0 ? "click" : null,
    targetText: null,
    url: null,
    assetSlot: null
  }));
  const claimed = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body: claimBody(staged, { title: "200件", description: "", steps }) });
  assert.equal(claimed.response.status, 200, JSON.stringify(claimed.payload));
  const path = `/api/workspaces/${workspaceId}/manuals/${claimed.payload.manualId}`;
  const detail = await jsonRequest(path);
  assert.equal(detail.response.status, 200);
  assert.equal(detail.payload.steps.length, 200);
  assert.deepEqual(detail.payload.steps.map((step) => step.title), steps.map((step) => step.title));
  const reordered = [...detail.payload.steps].reverse().map((step) => ({ id: step.id, type: step.type, title: step.title, instruction: step.instruction, actionType: step.actionType, targetText: step.targetText, url: step.url, assetId: null }));
  reordered[0] = { type: "note", title: "新規空step", instruction: "", actionType: null, targetText: null, url: null, assetId: null };
  const saved = await jsonRequest(`${path}/draft`, { method: "PATCH", body: { title: "200件再保存", description: "再保存", expectedUpdatedAt: detail.payload.draft.updatedAt, steps: reordered } });
  assert.equal(saved.response.status, 200, JSON.stringify(saved.payload));
  const after = await jsonRequest(path);
  assert.equal(after.payload.steps.length, 200);
  assert.equal(after.payload.steps[0].title, "新規空step");
  assert.equal(after.payload.steps[199].title, "手順0");
});

test("100assetsを全slotで参照でき、viewer・他workspace・別manual asset越境は拒否する", async () => {
  const { workspaceId, actorId } = await bootstrap();
  const stagedIntent = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId: "assets-boundary-0001", assetCount: 100 } });
  assert.equal(stagedIntent.response.status, 201);
  const uploadResults = await Promise.all(Array.from({ length: 100 }, (_, slot) => uploadIntentAsset(stagedIntent.payload, "assets-boundary-0001", slot, ONE_PIXEL_PNG)));
  assert.equal(uploadResults.filter((result) => result.response.status === 200).length, 100);
  const sha256 = await digest(ONE_PIXEL_PNG);
  const steps = Array.from({ length: 100 }, (_, slot) => ({ type: "action", title: `画像${slot}`, instruction: "確認", actionType: "click", targetText: null, url: null, assetSlot: slot }));
  const claimed = await jsonRequest(`/api/onboarding/claims/${stagedIntent.payload.claimIntentId}`, {
    method: "POST",
    body: { operationId: "assets-boundary-0001", manual: { title: "100画像", description: "全slot", steps }, assets: Array.from({ length: 100 }, (_, assetSlot) => ({ assetSlot, sha256 })) }
  });
  assert.equal(claimed.response.status, 200, JSON.stringify(claimed.payload));
  const detailPath = `/api/workspaces/${workspaceId}/manuals/${claimed.payload.manualId}`;
  const detail = await jsonRequest(detailPath);
  assert.equal(detail.payload.steps.length, 100);
  assert.equal(new Set(detail.payload.steps.map((step) => step.assetId)).size, 100);

  const otherStaged = await stageClaim(workspaceId, { operationId: "assets-boundary-other-0001", assetCount: 0 });
  const otherClaim = await jsonRequest(`/api/onboarding/claims/${otherStaged.claimIntentId}`, { method: "POST", body: claimBody(otherStaged, { title: "別manual", description: "空", steps: [] }) });
  assert.equal(otherClaim.response.status, 200, JSON.stringify(otherClaim.payload));
  const otherPath = `/api/workspaces/${workspaceId}/manuals/${otherClaim.payload.manualId}`;
  const otherDetail = await jsonRequest(otherPath);
  const crossAsset = await jsonRequest(`${otherPath}/draft`, {
    method: "PATCH",
    body: { title: "別manual", description: "空", expectedUpdatedAt: otherDetail.payload.draft.updatedAt, steps: [{ type: "action", title: "越境", instruction: "拒否", actionType: "click", targetText: null, url: null, assetId: detail.payload.steps[0].assetId }] }
  });
  assert.equal(crossAsset.response.status, 409, `${JSON.stringify(crossAsset.payload)} d1=${d1.lastError?.message ?? "none"}`);
  assert.equal((await jsonRequest(otherPath)).payload.steps.length, 0);

  const viewerSubject = "cloud-viewer";
  const viewerId = "viewer-application-0000000000000000000000000001";
  database.prepare("INSERT INTO identities(application_id, issuer, subject, status, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, ?)").run(viewerId, ISSUER, viewerSubject, NOW, NOW);
  database.prepare("INSERT INTO workspace_members(workspace_id, application_id, role, status, joined_at, updated_at) VALUES (?, ?, 'viewer', 'active', ?, ?)").run(workspaceId, viewerId, NOW, NOW);
  const viewerDetail = await jsonRequest(detailPath, { subject: viewerSubject });
  assert.equal(viewerDetail.response.status, 200);
  assert.equal(viewerDetail.payload.permissions.canEdit, false);
  const viewerPatch = await jsonRequest(`${detailPath}/draft`, { subject: viewerSubject, method: "PATCH", body: { title: "viewer", description: "拒否", expectedUpdatedAt: detail.payload.draft.updatedAt, steps: [] } });
  assert.equal(viewerPatch.response.status, 403);

  const foreignWorkspace = "00000000-0000-4000-8000-000000000099";
  const foreignList = await jsonRequest(`/api/workspaces/${foreignWorkspace}/manuals`);
  assert.equal(foreignList.response.status, 403);
  assert.equal(one("SELECT application_id FROM workspace_members WHERE workspace_id = ? AND application_id = ?", workspaceId, actorId).application_id, actorId);
});

test("owner限定・same-origin・service token・inactive identityの拒否は副作用0", async () => {
  const { workspaceId } = await bootstrap();
  const before = count("claim_intents");
  const noOrigin = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", origin: null, body: { expectedWorkspaceId: workspaceId, operationId: "negative-origin-0001", assetCount: 0 } });
  assert.equal(noOrigin.response.status, 403);
  const otherOrigin = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", origin: "https://other.example.invalid", body: { expectedWorkspaceId: workspaceId, operationId: "negative-origin-0002", assetCount: 0 } });
  assert.equal(otherOrigin.response.status, 403);
  const service = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", claims: { sub: "", common_name: "runner.example" }, body: { expectedWorkspaceId: workspaceId, operationId: "negative-origin-0003", assetCount: 0 } });
  assert.equal(service.response.status, 403);
  const unknown = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", subject: "unknown-actor", body: { expectedWorkspaceId: workspaceId, operationId: "negative-origin-0004", assetCount: 0 } });
  assert.equal(unknown.response.status, 403);
  const ownerId = one("SELECT application_id AS id FROM identities WHERE subject = ?", OWNER_SUBJECT).id;
  const backupOwnerId = "backup-owner-application-0000000000000000000000000001";
  database.prepare("INSERT INTO identities(application_id, issuer, subject, status, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, ?)").run(backupOwnerId, ISSUER, "backup-owner", NOW, NOW);
  database.prepare("INSERT INTO workspace_members(workspace_id, application_id, role, status, joined_at, updated_at) SELECT workspace_id, ?, 'owner', 'active', ?, ? FROM workspace_members WHERE application_id = ? AND role = 'owner' LIMIT 1").run(backupOwnerId, NOW, NOW, ownerId);
  database.prepare("UPDATE identities SET status = 'disabled' WHERE application_id = ?").run(ownerId);
  const inactive = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId: "negative-origin-0005", assetCount: 0 } });
  assert.equal(inactive.response.status, 403);
  assert.equal(count("claim_intents"), before);
});

test("D1直接mutationはtenant/workspace/manual/asset境界を拒否する", async () => {
  const { workspaceId } = await bootstrap();
  const staged = await stageClaim(workspaceId);
  const claimed = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body: claimBody(staged) });
  assert.equal(claimed.response.status, 200);
  const manual = one("SELECT id, current_draft_revision_id AS revision_id FROM manuals WHERE id = ?", claimed.payload.manualId);
  const asset = one("SELECT id FROM assets LIMIT 1");
  assert.throws(() => database.prepare("INSERT INTO manual_steps (id, workspace_id, revision_id, position, type, title, instruction, asset_id, created_at, updated_at) VALUES (?, ?, ?, ?, 'action', ?, ?, ?, ?, ?)").run(crypto.randomUUID(), "00000000-0000-4000-8000-000000000000", manual.revision_id, 1, "越境", "拒否", asset.id, NOW, NOW), /workspace|mismatch|FOREIGN KEY/i);
  assert.throws(() => database.prepare("UPDATE claim_assets SET workspace_id = ? WHERE claim_intent_id = ?").run("00000000-0000-4000-8000-000000000000", staged.claimIntentId), /immutable|constraint/i);
  assert.equal(one("SELECT workspace_id FROM manuals WHERE id = ?", claimed.payload.manualId).workspace_id, workspaceId);
});

test("PATCHのCAS miss、archived、batch SQL失敗は変更前snapshotを保つ", async () => {
  const { workspaceId } = await bootstrap();
  const staged = await stageClaim(workspaceId);
  const claimed = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body: claimBody(staged) });
  const path = `/api/workspaces/${workspaceId}/manuals/${claimed.payload.manualId}`;
  const before = (await jsonRequest(path)).payload;
  const step = before.steps[0];
  const body = { title: "CAS", description: "CAS", expectedUpdatedAt: "2020-01-01T00:00:00.000Z", steps: [{ id: step.id, type: step.type, title: step.title, instruction: step.instruction, actionType: step.actionType, targetText: step.targetText, url: step.url, assetId: step.assetId }] };
  const cas = await jsonRequest(`${path}/draft`, { method: "PATCH", body });
  assert.equal(cas.response.status, 409, `${JSON.stringify(cas.payload)} d1=${d1.lastError?.message ?? "none"}`);
  const unchanged = (await jsonRequest(path)).payload;
  assert.equal(unchanged.manual.title, before.manual.title);
  d1.failAt = 1;
  const failed = await jsonRequest(`${path}/draft`, { method: "PATCH", body: { ...body, expectedUpdatedAt: unchanged.draft.updatedAt } });
  assert.equal(failed.response.status, 503, JSON.stringify(failed.payload));
  const afterFailure = (await jsonRequest(path)).payload;
  assert.equal(afterFailure.manual.title, before.manual.title);
  database.prepare("UPDATE manuals SET archived_at = ?, status = 'archived' WHERE id = ?").run(NOW, claimed.payload.manualId);
  d1.failAt = -1;
  const archived = await jsonRequest(`${path}/draft`, { method: "PATCH", body: { ...body, expectedUpdatedAt: afterFailure.draft.updatedAt } });
  assert.equal(archived.response.status, 404);
});

test("PATCH batch直前のrole取消はdraft metadataとstep配列へ副作用を残さない", async () => {
  const { workspaceId, actorId } = await bootstrap();
  const staged = await stageClaim(workspaceId, { operationId: "patch-role-race-0001" });
  const claimed = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body: claimBody(staged) });
  assert.equal(claimed.response.status, 200);
  const path = `/api/workspaces/${workspaceId}/manuals/${claimed.payload.manualId}`;
  const before = (await jsonRequest(path)).payload;
  const step = before.steps[0];
  const backupOwnerId = "backup-owner-application-0000000000000000000000000002";
  database.prepare("INSERT INTO identities(application_id, issuer, subject, status, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, ?)").run(backupOwnerId, ISSUER, "backup-owner-race", NOW, NOW);
  database.prepare("INSERT INTO workspace_members(workspace_id, application_id, role, status, joined_at, updated_at) SELECT workspace_id, ?, 'owner', 'active', ?, ? FROM workspace_members WHERE application_id = ? AND role = 'owner' LIMIT 1").run(backupOwnerId, NOW, NOW, actorId);
  d1.beforeBatch = () => database.prepare("UPDATE workspace_members SET role = 'viewer' WHERE workspace_id = ? AND application_id = ?").run(workspaceId, actorId);
  const raced = await jsonRequest(`${path}/draft`, {
    method: "PATCH",
    body: {
      title: "role取消競合", description: "保存されない", expectedUpdatedAt: before.draft.updatedAt,
      steps: [{ id: step.id, type: step.type, title: "保存されないstep", instruction: step.instruction, actionType: step.actionType, targetText: step.targetText, url: step.url, assetId: step.assetId }]
    }
  });
  assert.ok([403, 409].includes(raced.response.status), JSON.stringify(raced.payload));
  d1.beforeBatch = null;
  const after = (await jsonRequest(path)).payload;
  assert.equal(after.manual.title, before.manual.title);
  assert.equal(after.steps[0].title, before.steps[0].title);
  assert.equal(one("SELECT role FROM workspace_members WHERE workspace_id = ? AND application_id = ?", workspaceId, actorId).role, "viewer");
});

test("PATCH batch直前のidentity無効化はmetadataとstep配列へ副作用を残さない", async () => {
  const { workspaceId, actorId } = await bootstrap();
  const staged = await stageClaim(workspaceId, { operationId: "patch-identity-race-0001" });
  const claimed = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body: claimBody(staged) });
  const path = `/api/workspaces/${workspaceId}/manuals/${claimed.payload.manualId}`;
  const before = (await jsonRequest(path)).payload;
  const step = before.steps[0];
  d1.beforeBatch = () => database.prepare("UPDATE identities SET status = 'disabled' WHERE application_id = ?").run(actorId);
  const raced = await jsonRequest(`${path}/draft`, { method: "PATCH", body: { title: "保存されない", description: "保存されない", expectedUpdatedAt: before.draft.updatedAt, steps: [{ id: step.id, type: step.type, title: "保存されない", instruction: step.instruction, actionType: step.actionType, targetText: step.targetText, url: step.url, assetId: step.assetId }] } });
  assert.ok([403, 409].includes(raced.response.status), JSON.stringify(raced.payload));
  d1.beforeBatch = null;
  assert.equal(one("SELECT title FROM manuals WHERE id = ?", claimed.payload.manualId).title, before.manual.title);
  assert.equal(one("SELECT title FROM manual_steps WHERE id = ?", step.id).title, before.steps[0].title);
});

test("PATCH batch直前のworkspace停止はmetadataとstep配列へ副作用を残さずclaim statusも隠す", async () => {
  const { workspaceId, actorId } = await bootstrap();
  const staged = await stageClaim(workspaceId, { operationId: "patch-workspace-race-0001" });
  const claimed = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body: claimBody(staged) });
  const path = `/api/workspaces/${workspaceId}/manuals/${claimed.payload.manualId}`;
  const before = (await jsonRequest(path)).payload;
  const step = before.steps[0];
  d1.beforeBatch = () => database.prepare("UPDATE workspaces SET status = 'suspended' WHERE id = ?").run(workspaceId);
  const raced = await jsonRequest(`${path}/draft`, { method: "PATCH", body: { title: "保存されない", description: "保存されない", expectedUpdatedAt: before.draft.updatedAt, steps: [{ id: step.id, type: step.type, title: "保存されない", instruction: step.instruction, actionType: step.actionType, targetText: step.targetText, url: step.url, assetId: step.assetId }] } });
  assert.ok([403, 409].includes(raced.response.status), JSON.stringify(raced.payload));
  d1.beforeBatch = null;
  const status = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}?operationId=patch-workspace-race-0001`);
  assert.equal(status.response.status, 404);
  assert.equal(one("SELECT title FROM manuals WHERE id = ?", claimed.payload.manualId).title, before.manual.title);
  assert.equal(one("SELECT title FROM manual_steps WHERE id = ?", step.id).title, before.steps[0].title);
  database.prepare("UPDATE workspaces SET status = 'active' WHERE id = ?").run(workspaceId);
  database.prepare("UPDATE identities SET status = 'active' WHERE application_id = ?").run(actorId);
});
test("/manuals rejects service tokens before workspace resolution", async () => {
  const result = await jsonRequest("/manuals", { claims: { sub: "", common_name: "health-check" } });
  assert.equal(result.response.status, 403);
});

test("/manuals requires an active identity, workspace, and owner membership", async () => {
  const { workspaceId, actorId } = await bootstrap();
  const page = await worker.fetch(await request("/manuals"), env, {});
  assert.equal(page.status, 200);

  const backupOwnerId = crypto.randomUUID();
  database.prepare("INSERT INTO identities(application_id, issuer, subject, status, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, ?)").run(backupOwnerId, ISSUER, "backup-owner", NOW, NOW);
  database.prepare("INSERT INTO workspace_members(workspace_id, application_id, role, status, joined_at, updated_at) VALUES (?, ?, 'owner', 'active', ?, ?)").run(workspaceId, backupOwnerId, NOW, NOW);

  database.prepare("UPDATE identities SET status = 'disabled' WHERE application_id = ?").run(actorId);
  assert.equal((await worker.fetch(await request("/manuals"), env, {})).status, 403);
  database.prepare("UPDATE identities SET status = 'active' WHERE application_id = ?").run(actorId);

  database.prepare("UPDATE workspaces SET status = 'suspended' WHERE id = ?").run(workspaceId);
  assert.equal((await worker.fetch(await request("/manuals"), env, {})).status, 403);
  database.prepare("UPDATE workspaces SET status = 'active' WHERE id = ?").run(workspaceId);

  database.prepare("DELETE FROM workspace_members WHERE workspace_id = ? AND application_id = ?").run(workspaceId, actorId);
  assert.equal((await worker.fetch(await request("/manuals"), env, {})).status, 403);
});

test("a completed claim retry still checks membership after consuming a delayed body", async () => {
  const { workspaceId, actorId } = await bootstrap();
  const staged = await stageClaim(workspaceId, { operationId: "revoke-during-replay-001" });
  const path = `/api/onboarding/claims/${staged.claimIntentId}`;
  const options = { method: "POST", body: claimBody(staged) };
  assert.equal((await jsonRequest(path, options)).response.status, 200);
  addEditorMember(workspaceId, "replay-backup-owner", "owner");
  const replay = await request(path, options);
  const getReader = replay.body.getReader.bind(replay.body);
  replay.body.getReader = () => {
    database.prepare("DELETE FROM workspace_members WHERE workspace_id = ? AND application_id = ?").run(workspaceId, actorId);
    return getReader();
  };
  const response = await handleCloudManualRoute(replay, env);
  assert.equal(replay.bodyUsed, true);
  assert.equal(response.status, 404);
  assert.equal((await response.json()).code, "CLAIM_INTENT_NOT_FOUND");
  assert.equal(count("manuals"), 1);
});

test("claim retries require an active owner membership", async () => {
  const { workspaceId, actorId } = await bootstrap();
  const staged = await stageClaim(workspaceId, { operationId: "owner-revoke-retry-0001" });
  assert.equal(staged.staged.response.status, 200, JSON.stringify(staged.staged.payload));

  const backupOwnerId = crypto.randomUUID();
  database.prepare("INSERT INTO identities(application_id, issuer, subject, status, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, ?)").run(backupOwnerId, ISSUER, "backup-owner-retry", NOW, NOW);
  database.prepare("INSERT INTO workspace_members(workspace_id, application_id, role, status, joined_at, updated_at) VALUES (?, ?, 'owner', 'active', ?, ?)").run(workspaceId, backupOwnerId, NOW, NOW);
  database.prepare("DELETE FROM workspace_members WHERE workspace_id = ? AND application_id = ?").run(workspaceId, actorId);

  const retry = await jsonRequest("/api/onboarding/claim-intents", {
    method: "POST", body: { operationId: staged.operationId, assetCount: staged.assetCount, expectedWorkspaceId: workspaceId }
  });
  assert.equal(retry.response.status, 403);
  assert.equal(retry.payload.claimIntentId, undefined);
  const status = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}?operationId=${staged.operationId}`);
  assert.equal(status.response.status, 404);
  const retryUpload = await uploadIntentAsset(staged, staged.operationId, 0, staged.bytes);
  assert.equal(retryUpload.response.status, 404);
  const retryFinalize = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body: claimBody(staged) });
  assert.equal(retryFinalize.response.status, 404);
});

async function editorFixture() {
  const { workspaceId, actorId } = await bootstrap();
  const staged = await stageClaim(workspaceId);
  const claimed = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body: claimBody(staged) });
  assert.equal(claimed.response.status, 200, JSON.stringify(claimed.payload));
  const manualId = claimed.payload.manualId;
  const path = `/api/workspaces/${workspaceId}/manuals/${manualId}`;
  const detail = (await jsonRequest(path)).payload;
  return { workspaceId, actorId, manualId, path, detail, cloudRef: claimed.payload.cloudRef };
}
async function editorRequest(path, options = {}) {
  const response = await handleCloudManualRoute(await request(path, options), env);
  assert.ok(response, path);
  const payload = response.headers.get("content-type")?.includes("json") ? await response.json() : null;
  return { response, payload };
}
async function editUpload(fixture, operationId = "edited-image-operation-0001", options = {}) {
  const bytes = options.bytes ?? ONE_PIXEL_PNG;
  return editorRequest(`${fixture.path}/draft/assets/${operationId}`, {
    method: "PUT", body: bytes, ...options,
    headers: { "content-type": "image/png", "content-length": String(bytes.length), "x-asset-byte-length": String(bytes.length), "x-asset-sha256": await digest(bytes), "x-draft-revision-id": fixture.detail.draft.id, "x-draft-updated-at": fixture.detail.draft.updatedAt, ...options.headers }
  });
}
function patchPayload(detail, assetId = detail.steps[0].assetId) {
  return { title: detail.draft.title, description: detail.draft.description, expectedUpdatedAt: detail.draft.updatedAt,
    steps: detail.steps.map(({ assetUrl, position, updatedAt, ...step }) => ({ ...step, assetId })) };
}
function addEditorMember(workspaceId, subject, role = "editor") {
  const id = crypto.randomUUID();
  database.prepare("INSERT INTO identities(application_id, issuer, subject, status, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, ?)").run(id, ISSUER, subject, NOW, NOW);
  database.prepare("INSERT INTO workspace_members(workspace_id, application_id, role, status, joined_at, updated_at) VALUES (?, ?, ?, 'active', ?, ?)").run(workspaceId, id, role, NOW, NOW);
  return id;
}

test("edited image upload is immutable, actor/revision scoped, retryable and leaves old image until draft CAS", async () => {
  const fixture = await editorFixture();
  const originalAsset = fixture.detail.steps[0].assetId;
  r2.failPut = true;
  const failed = await editUpload(fixture);
  assert.equal(failed.response.status, 503);
  assert.equal(one("SELECT asset_id FROM manual_steps WHERE id = ?", fixture.detail.steps[0].id).asset_id, originalAsset);
  assert.equal(count("manual_edit_assets"), 1);
  r2.failPut = false; r2.failAfterPut = true;
  const uploaded = await editUpload(fixture);
  assert.equal(uploaded.response.status, 200, JSON.stringify(uploaded.payload));
  const calls = r2.putCount;
  r2.failAfterPut = false;
  const retry = await editUpload(fixture);
  assert.equal(retry.payload.assetId, uploaded.payload.assetId);
  assert.equal(r2.putCount, calls);
  assert.equal(count("manual_edit_assets"), 1);
  const attached = await editorRequest(`${fixture.path}/draft`, { method: "PATCH", body: patchPayload(fixture.detail, uploaded.payload.assetId) });
  assert.equal(attached.response.status, 200, JSON.stringify(attached.payload));
  assert.equal(one("SELECT asset_id FROM manual_steps WHERE id = ?", fixture.detail.steps[0].id).asset_id, uploaded.payload.assetId);
  const stale = await editUpload(fixture, "edited-image-operation-0002");
  assert.equal(stale.response.status, 409);
  assert.equal(count("manual_edit_assets"), 1);
  assert.equal((await editUpload(fixture)).response.status, 200, "same immutable upload receipt can be reconciled after the draft advances");
});

test("edited image rejects tampered bytes, metadata containers, wrong revision, viewer and other tenant", async () => {
  const fixture = await editorFixture();
  addEditorMember(fixture.workspaceId, "image-viewer", "viewer");
  assert.equal((await editUpload(fixture, "edited-image-rejected-01", { subject: "image-viewer" })).response.status, 403);
  assert.equal((await editUpload(fixture, "edited-image-rejected-02", { origin: "https://other.invalid" })).response.status, 403);
  assert.equal((await editUpload(fixture, "edited-image-rejected-03", { headers: { "x-draft-revision-id": crypto.randomUUID() } })).response.status, 409);
  assert.equal((await editUpload(fixture, "edited-image-rejected-04", { headers: { "x-asset-sha256": "0".repeat(64) } })).response.status, 400);
  assert.equal((await editUpload(fixture, "edited-image-rejected-05", { bytes: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'), headers: { "content-type": "image/svg+xml" } })).response.status, 415);
  assert.equal((await editUpload(fixture, "edited-image-rejected-06", { bytes: new Uint8Array([...ONE_PIXEL_PNG, 42]) })).response.status, 415);
  assert.equal((await editUpload({ ...fixture, path: fixture.path.replace(fixture.workspaceId, crypto.randomUUID()) }, "edited-image-rejected-07")).response.status, 404);
  assert.equal(count("manual_edit_assets"), 0);
  const uploaded = await editUpload(fixture);
  assert.equal(uploaded.response.status, 200);
  const conflict = await editUpload(fixture, "edited-image-operation-0001", { headers: { "x-draft-updated-at": NOW } });
  assert.equal(conflict.response.status, 409);
  const editorId = addEditorMember(fixture.workspaceId, "other-image-editor");
  const other = await editorRequest(`${fixture.path}/draft`, { method: "PATCH", subject: "other-image-editor", body: patchPayload(fixture.detail, uploaded.payload.assetId) });
  assert.equal(other.response.status, 409, "another actor cannot adopt an unattached upload");
  database.prepare("UPDATE identities SET status = 'disabled' WHERE application_id = ?").run(editorId);
  const directRow = one("SELECT * FROM manual_edit_assets LIMIT 1");
  assert.throws(() => database.prepare("UPDATE manual_edit_assets SET manual_id = ? WHERE id = ?").run(crypto.randomUUID(), directRow.id), /immutable/);
});

test("simultaneous edited image upload retries reserve one immutable object", async () => {
  const fixture = await editorFixture();
  const results = await Promise.all([editUpload(fixture), editUpload(fixture), editUpload(fixture)]);
  assert.ok(results.every((result) => result.response.status === 200), JSON.stringify(results.map((r) => r.payload)));
  assert.equal(new Set(results.map((result) => result.payload.assetId)).size, 1);
  assert.equal(count("manual_edit_assets"), 1);
});

test("repeat local saves update one existing manual and reconcile response loss without duplicates", async () => {
  const fixture = await editorFixture();
  assert.equal(fixture.cloudRef.manualId, fixture.manualId);
  const target = { workspaceId: fixture.workspaceId, manualId: fixture.manualId, revisionId: fixture.detail.draft.id, expectedUpdatedAt: fixture.detail.draft.updatedAt };
  const operationId = "same-manual-update-operation-0001";
  const mismatched = await editorRequest("/api/onboarding/claim-intents", {
    method: "POST", body: { operationId, assetCount: 1, target, expectedWorkspaceId: crypto.randomUUID() }
  });
  assert.equal(mismatched.response.status, 403);
  assert.equal(mismatched.payload.code, "ACCESS_FORBIDDEN");
  const intent = await editorRequest("/api/onboarding/claim-intents", { method: "POST", body: { operationId, assetCount: 1, target } });
  assert.equal(intent.response.status, 201, JSON.stringify(intent.payload));
  const pinned = await editorRequest("/api/onboarding/claim-intents", {
    method: "POST", body: { operationId, assetCount: 1, target, expectedWorkspaceId: target.workspaceId }
  });
  assert.deepEqual(pinned.payload, intent.payload);
  assert.equal((await uploadIntentAsset(intent.payload, operationId, 0, ONE_PIXEL_PNG)).response.status, 200);
  const body = claimBody({ operationId, assetCount: 1, sha256: await digest(ONE_PIXEL_PNG) }, { title: "同じ手順書の更新" });
  const concurrent = await Promise.all([editorRequest(`/api/onboarding/claims/${intent.payload.claimIntentId}`, { method: "POST", body }), editorRequest(`/api/onboarding/claims/${intent.payload.claimIntentId}`, { method: "POST", body })]);
  const response = concurrent[0];
  assert.equal(response.response.status, 200, JSON.stringify(response.payload));
  assert.equal(concurrent[1].response.status, 200, JSON.stringify(concurrent[1].payload));
  assert.deepEqual(concurrent[1].payload, response.payload);
  assert.equal(response.payload.manualId, fixture.manualId);
  assert.equal(count("manuals"), 1);
  assert.notEqual(response.payload.cloudRef.updatedAt, fixture.cloudRef.updatedAt);
  const retry = await editorRequest(`/api/onboarding/claims/${intent.payload.claimIntentId}`, { method: "POST", body });
  assert.deepEqual(retry.payload, response.payload);
  const receipt = await editorRequest(`/api/onboarding/claims/${intent.payload.claimIntentId}?operationId=${operationId}`);
  assert.deepEqual(receipt.payload.cloudRef, response.payload.cloudRef);
  assert.equal((await editorRequest(`/api/onboarding/claims/${intent.payload.claimIntentId}`, { method: "POST", body: { ...body, manual: { ...body.manual, title: "改ざん" } } })).response.status, 409);
  assert.equal((await editorRequest("/api/onboarding/claim-intents", { method: "POST", body: { operationId, assetCount: 1, target: { ...target, expectedUpdatedAt: response.payload.cloudRef.updatedAt } } })).response.status, 409);
});

test("repeat local save CAS conflicts and injected failures keep all prior text/images, while editor role can update", async () => {
  const fixture = await editorFixture();
  addEditorMember(fixture.workspaceId, "repeat-editor");
  const target = { workspaceId: fixture.workspaceId, manualId: fixture.manualId, revisionId: fixture.detail.draft.id, expectedUpdatedAt: fixture.detail.draft.updatedAt };
  const operationId = "same-manual-editor-update-0001";
  const intent = await editorRequest("/api/onboarding/claim-intents", { method: "POST", subject: "repeat-editor", body: { operationId, assetCount: 0, target } });
  assert.equal(intent.response.status, 201, JSON.stringify(intent.payload));
  const body = claimBody({ operationId, assetCount: 0 }, { title: "共同編集" });
  const before = all("SELECT * FROM manual_steps");
  for (let failedStatement = 0; failedStatement < 6; failedStatement++) {
    d1.failAt = failedStatement;
    const failed = await editorRequest(`/api/onboarding/claims/${intent.payload.claimIntentId}`, { method: "POST", subject: "repeat-editor", body });
    assert.equal(failed.response.status, 503);
    assert.deepEqual(all("SELECT * FROM manual_steps"), before);
    assert.equal(one("SELECT status FROM claim_intents WHERE id = ?", intent.payload.claimIntentId).status, "pending");
  }
  d1.failAt = -1;
  await editorRequest(`${fixture.path}/draft`, { method: "PATCH", body: { ...patchPayload(fixture.detail), title: "先行編集" } });
  const raced = await editorRequest(`/api/onboarding/claims/${intent.payload.claimIntentId}`, { method: "POST", subject: "repeat-editor", body });
  assert.equal(raced.response.status, 409);
  assert.equal(one("SELECT title FROM manuals WHERE id = ?", fixture.manualId).title, "先行編集");
  assert.equal(count("manuals"), 1);
});

test("workspace branding is admin-only, tenant scoped, CAS protected and frozen into explicit saves", async () => {
  const fixture = await editorFixture();
  const path = `/api/workspaces/${fixture.workspaceId}/branding`;
  const initial = await editorRequest(path);
  assert.equal(initial.payload.branding.versionId, null);
  addEditorMember(fixture.workspaceId, "branding-editor");
  addEditorMember(fixture.workspaceId, "branding-admin", "admin");
  const body = { themeColor: "#FFFF00", logoId: null, expectedVersionId: null };
  assert.equal((await editorRequest(path, { method: "PATCH", subject: "branding-editor", body })).response.status, 403);
  assert.equal((await editorRequest(path, { method: "PATCH", body: { ...body, themeColor: "url(https://other.invalid)" } })).response.status, 400);
  const brand = await editorRequest(path, { method: "PATCH", subject: "branding-admin", body });
  assert.equal(brand.response.status, 200, JSON.stringify(brand.payload));
  assert.equal(brand.payload.branding.themeColor, "#ffff00");
  assert.equal(brand.payload.branding.foregroundColor, "#000000");
  assert.equal((await editorRequest(path, { method: "PATCH", body })).response.status, 409);
  const detail = (await editorRequest(fixture.path)).payload;
  assert.equal(detail.branding.versionId, null, "team settings do not silently mutate saved manual snapshots");
  assert.equal((await editorRequest(`${fixture.path}/draft`, { method: "PATCH", body: patchPayload(detail) })).response.status, 200);
  assert.equal((await editorRequest(fixture.path)).payload.branding.versionId, brand.payload.branding.versionId);
  const original = brand.payload.branding.versionId;
  const changed = await editorRequest(path, { method: "PATCH", body: { ...body, themeColor: "#000000", expectedVersionId: original } });
  assert.equal(changed.payload.branding.foregroundColor, "#ffffff");
  assert.equal((await editorRequest(fixture.path)).payload.branding.versionId, original);
  assert.throws(() => database.prepare("UPDATE workspace_branding_versions SET theme_color = '#ffffff' WHERE id = ?").run(original), /immutable/);
  assert.throws(() => database.prepare("UPDATE manual_revisions SET branding_version_id = ? WHERE id = ?").run(crypto.randomUUID(), detail.draft.id), /scope/);
});

test("brand logos are immutable, bounded, private and cannot be smuggled as external URLs or manual images", async () => {
  const fixture = await editorFixture();
  const path = `/api/workspaces/${fixture.workspaceId}/branding`;
  const headers = { "content-type": "image/png", "content-length": String(ONE_PIXEL_PNG.length), "x-asset-byte-length": String(ONE_PIXEL_PNG.length), "x-asset-sha256": await digest(ONE_PIXEL_PNG) };
  const uploadPath = `${path}/logos/brand-logo-operation-0001`;
  const uploaded = await editorRequest(uploadPath, { method: "PUT", body: ONE_PIXEL_PNG, headers });
  assert.equal(uploaded.response.status, 200, JSON.stringify(uploaded.payload));
  assert.equal((await editorRequest(uploadPath, { method: "PUT", body: ONE_PIXEL_PNG, headers })).payload.logoId, uploaded.payload.logoId);
  assert.equal(count("workspace_brand_logos"), 1);
  assert.equal((await editorRequest(uploaded.payload.logoUrl)).response.status, 200);
  assert.equal((await editorRequest(path, { method: "PATCH", body: { themeColor: "#123456", logoId: uploaded.payload.logoId, expectedVersionId: null } })).response.status, 200);
  assert.equal((await editorRequest(path, { method: "PATCH", body: { themeColor: "#123456", logoId: "https://evil.invalid/logo.svg", expectedVersionId: null } })).response.status, 400);
  assert.equal((await editorRequest(`${fixture.path}/draft`, { method: "PATCH", body: patchPayload(fixture.detail, uploaded.payload.logoId) })).response.status, 409);
  assert.equal((await editorRequest(`${path}/logos/brand-logo-operation-0002`, { method: "PUT", body: ONE_PIXEL_PNG, headers: { ...headers, "content-length": String(1024 * 1024 + 1) } })).response.status, 413);
});

test("new editor contracts reject cross-tenant targets and direct storage mutations at the actual authorization boundary", async () => {
  const fixture = await editorFixture();
  const second = await jsonRequest("/api/onboarding/bootstrap", { method: "POST", subject: "other-tenant-owner", body: { operationId: "other-tenant-bootstrap-0001" } });
  assert.equal(second.response.status, 200);
  const otherWorkspace = second.payload.workspaceId;
  const otherActor = one("SELECT application_id AS id FROM identities WHERE subject = 'other-tenant-owner'").id;
  const target = { workspaceId: fixture.workspaceId, manualId: fixture.manualId, revisionId: fixture.detail.draft.id, expectedUpdatedAt: fixture.detail.draft.updatedAt };
  assert.equal((await editorRequest("/api/onboarding/claim-intents", { method: "POST", subject: "other-tenant-owner", body: { operationId: "forbidden-target-operation", assetCount: 0, target } })).response.status, 403);
  assert.equal((await editorRequest(`/api/workspaces/${fixture.workspaceId}/branding`, { subject: "other-tenant-owner" })).response.status, 403);
  const uploaded = await editUpload(fixture);
  assert.equal(uploaded.response.status, 200);
  assert.equal((await editUpload(fixture, "another-actor-upload-0001", { subject: "other-tenant-owner" })).response.status, 404);
  const edit = one("SELECT * FROM manual_edit_assets LIMIT 1");
  const insert = "INSERT INTO manual_edit_assets(id,workspace_id,manual_id,revision_id,actor_application_id,operation_id,expected_updated_at,object_key,content_type,byte_length,width,height,sha256,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'reserved',?)";
  assert.throws(() => database.prepare(insert).run(fixture.detail.steps[0].assetId, fixture.workspaceId, fixture.manualId, fixture.detail.draft.id, fixture.actorId, "direct-image-relabeling", fixture.detail.draft.updatedAt, "rejected/relabel", "image/png", 68, 1, 1, edit.sha256, NOW), /new identity/);
  assert.throws(() => database.prepare("UPDATE assets SET object_key = 'forged/object' WHERE id = ?").run(uploaded.payload.assetId), /immutable/);
  assert.throws(() => database.prepare(insert).run(crypto.randomUUID(), otherWorkspace, fixture.manualId, fixture.detail.draft.id, otherActor, "direct-tenant-tampering", fixture.detail.draft.updatedAt, "rejected/asset", "image/png", 68, 1, 1, edit.sha256, NOW), /scope mismatch/);
  assert.throws(() => database.prepare("INSERT INTO claim_intents(id,actor_application_id,workspace_id,operation_id,asset_count,expires_at,status,created_at,updated_at,target_manual_id,target_revision_id,expected_updated_at) VALUES (?,?,?,?,0,?,'pending',?,?,?,?,?)")
    .run(crypto.randomUUID(), otherActor, otherWorkspace, "direct-claim-tampering", new Date(Date.now() + 60000).toISOString(), NOW, NOW, fixture.manualId, fixture.detail.draft.id, fixture.detail.draft.updatedAt), /authorized workspace draft/);
  const admin = addEditorMember(fixture.workspaceId, "temporary-brand-admin", "admin");
  d1.beforeBatch = () => { database.prepare("UPDATE workspace_members SET role = 'viewer' WHERE application_id = ?").run(admin); d1.beforeBatch = null; };
  const raced = await editorRequest(`/api/workspaces/${fixture.workspaceId}/branding`, { method: "PATCH", subject: "temporary-brand-admin", body: { themeColor: "#123456", logoId: null, expectedVersionId: null } });
  assert.equal(raced.response.status, 403);
  assert.equal(count("workspace_branding_versions"), 0);
  assert.equal(count("workspace_branding"), 0);
});

const safeOverlay = (overrides = {}) => ({ id: "shape-1", type: "rectangle", x: .1, y: .2, width: .3, height: .2, color: "#A14EBA", strokeWidth: 3, ...overrides });
test("claim and PATCH persist editable annotations, preserve omitted old-client layers and bind retries to overlay content", async () => {
  const { workspaceId } = await bootstrap();
  const staged = await stageClaim(workspaceId);
  const body = claimBody(staged);
  body.manual.steps[0].annotations = [safeOverlay()];
  const claimed = await editorRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body });
  assert.equal(claimed.response.status, 200, JSON.stringify(claimed.payload));
  const path = `/api/workspaces/${workspaceId}/manuals/${claimed.payload.manualId}`;
  const detail = (await editorRequest(path)).payload;
  assert.deepEqual(detail.steps[0].annotations, [safeOverlay({ color: "#a14eba" })]);
  assert.equal("masking" in detail.steps[0], false);
  const stored = one("SELECT annotation, masking FROM manual_steps WHERE id = ?", detail.steps[0].id);
  assert.deepEqual(JSON.parse(stored.annotation), detail.steps[0].annotations);
  assert.equal(stored.masking, "{}");
  const tampered = structuredClone(body); tampered.manual.steps[0].annotations[0].x = .15;
  assert.equal((await editorRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body: tampered })).response.status, 409);
  const oldClient = patchPayload(detail);
  delete oldClient.steps[0].annotations;
  assert.equal((await editorRequest(`${path}/draft`, { method: "PATCH", body: oldClient })).response.status, 200);
  const afterLegacy = (await editorRequest(path)).payload;
  assert.deepEqual(afterLegacy.steps[0].annotations, detail.steps[0].annotations);
  const edited = patchPayload(afterLegacy);
  edited.steps[0].annotations = [safeOverlay({ type: "ellipse", color: "#087f7a", x: .2 })];
  assert.equal((await editorRequest(`${path}/draft`, { method: "PATCH", body: edited })).response.status, 200);
  assert.deepEqual((await editorRequest(path)).payload.steps[0].annotations, edited.steps[0].annotations);
});

test("annotation API and D1 reject unsafe shapes, fields, unmask layers and over-limit data without changing the draft", async () => {
  const fixture = await editorFixture();
  const original = one("SELECT annotation, masking FROM manual_steps WHERE id = ?", fixture.detail.steps[0].id);
  const badValues = [
    [safeOverlay({ color: "url(https://evil.invalid)" })], [safeOverlay({ color: "var(--color)" })],
    [safeOverlay({ x: "0.1" })], [safeOverlay({ x: .9 })], [safeOverlay({ width: 0 })],
    [safeOverlay({ type: "image", src: "https://evil.invalid" })], [safeOverlay({ sourceDataUrl: "data:image/png;base64,AQ==" })],
    [safeOverlay(), safeOverlay()], [safeOverlay({ id: "x".repeat(129) })],
    [safeOverlay({ type: "text", text: "x".repeat(501), fontSize: 24 })],
    Array.from({ length: 101 }, (_, index) => safeOverlay({ id: String(index) }))
  ];
  for (const value of badValues) {
    const body = patchPayload(fixture.detail); body.steps[0].annotations = value;
    const response = await editorRequest(`${fixture.path}/draft`, { method: "PATCH", body });
    assert.equal(response.response.status, 400, JSON.stringify(response.payload));
    assert.equal(response.payload.code, "ANNOTATIONS_INVALID");
    assert.deepEqual(one("SELECT annotation, masking FROM manual_steps WHERE id = ?", fixture.detail.steps[0].id), original);
  }
  for (const value of badValues.slice(0, 8)) assert.throws(() => database.prepare("UPDATE manual_steps SET annotation = ? WHERE id = ?").run(JSON.stringify(value), fixture.detail.steps[0].id), /annotation/);
  assert.throws(() => database.prepare("UPDATE manual_steps SET masking = ? WHERE id = ?").run(JSON.stringify([{ x: 0, y: 0, width: 1, height: 1 }]), fixture.detail.steps[0].id), /annotation format/);
  const noImage = patchPayload(fixture.detail, null); noImage.steps[0].annotations = [safeOverlay()];
  assert.equal((await editorRequest(`${fixture.path}/draft`, { method: "PATCH", body: noImage })).response.status, 400);
});

async function claimLogo(intent, operationId, options = {}) {
  const bytes = options.bytes ?? ONE_PIXEL_PNG;
  return editorRequest(`/api/onboarding/claim-intents/${intent.claimIntentId}/branding/logo`, {
    method: "PUT", body: bytes, ...options,
    headers: { "content-type": "image/png", "content-length": String(bytes.length), "x-asset-byte-length": String(bytes.length), "x-asset-sha256": await digest(bytes), "x-claim-operation-id": operationId, ...options.headers }
  });
}
async function manualBrandIntent(fixture, operationId, subject = OWNER_SUBJECT) {
  const result = await editorRequest("/api/onboarding/claim-intents", { method: "POST", subject, body: { operationId, assetCount: 0, target: { workspaceId: fixture.workspaceId, manualId: fixture.manualId, revisionId: fixture.detail.draft.id, expectedUpdatedAt: fixture.detail.draft.updatedAt } } });
  assert.equal(result.response.status, 201, JSON.stringify(result.payload));
  return result.payload;
}

test("local branding claims pin an immutable manual snapshot, reconcile logo/finalize retries and never change team defaults", async () => {
  const fixture = await editorFixture();
  const staged = await stageClaim(fixture.workspaceId, { operationId: "manual-local-branding-0001" });
  const upload = () => claimLogo(staged, staged.operationId);
  r2.failPut = true;
  assert.equal((await upload()).response.status, 503);
  assert.equal(count("workspace_branding"), 0);
  r2.failPut = false; r2.failAfterPut = true;
  const logos = await Promise.all([upload(), upload()]);
  r2.failAfterPut = false;
  assert.ok(logos.every((r) => r.response.status === 200), JSON.stringify(logos.map((r) => r.payload)));
  assert.equal(logos[0].payload.logoId, logos[1].payload.logoId);
  const putCount = r2.putCount;
  assert.equal((await upload()).payload.logoId, logos[0].payload.logoId);
  assert.equal(r2.putCount, putCount);
  const body = claimBody(staged);
  body.manual.branding = { themeColor: "#A14EBA", logoId: logos[0].payload.logoId };
  const path = `/api/onboarding/claims/${staged.claimIntentId}`;
  d1.failAt = 2;
  assert.equal((await editorRequest(path, { method: "POST", body })).response.status, 503);
  d1.failAt = -1;
  assert.equal(count("manuals"), 1);
  assert.equal(count("workspace_branding_versions"), 1, "an unattached immutable snapshot can be safely retried");
  const changed = structuredClone(body); changed.manual.branding.themeColor = "#123456";
  assert.equal((await editorRequest(path, { method: "POST", body: changed })).response.status, 409);
  const omitted = structuredClone(body); delete omitted.manual.branding;
  assert.equal((await editorRequest(path, { method: "POST", body: omitted })).response.status, 409);
  const completed = await Promise.all([editorRequest(path, { method: "POST", body }), editorRequest(path, { method: "POST", body })]);
  assert.ok(completed.every((r) => r.response.status === 200), JSON.stringify(completed.map((r) => r.payload)));
  assert.deepEqual(completed[0].payload, completed[1].payload);
  const manualPath = `/api/workspaces/${fixture.workspaceId}/manuals/${completed[0].payload.manualId}`;
  let detail = (await editorRequest(manualPath)).payload;
  assert.equal(detail.branding.themeColor, "#a14eba");
  assert.equal(detail.branding.logoId, logos[0].payload.logoId);
  assert.equal((await editorRequest(detail.branding.logoUrl)).response.status, 200);
  assert.equal(count("workspace_branding"), 0, "manual branding never updates the workspace pointer");
  assert.equal((await editorRequest(fixture.path)).payload.branding.versionId, null, "other manuals retain their saved appearance");
  const brandId = detail.branding.versionId;
  assert.equal((await editorRequest(`${manualPath}/draft`, { method: "PATCH", body: patchPayload(detail) })).response.status, 200);
  detail = (await editorRequest(manualPath)).payload;
  assert.equal(detail.branding.versionId, brandId, "ordinary cloud edits preserve the explicit local branding snapshot");
  assert.throws(() => database.prepare("INSERT INTO workspace_branding(workspace_id,version_id) VALUES (?,?)").run(fixture.workspaceId, brandId), /scope mismatch/);
  assert.throws(() => database.prepare("UPDATE manual_revisions SET branding_version_id = ? WHERE id = ?").run(brandId, fixture.detail.draft.id), /scope mismatch/);
  assert.equal((await editorRequest(path, { method: "POST", body: changed })).response.status, 409);
});

test("claim-scoped branding permits an editor's own manual update but rejects actor, tenant, role and unrelated logo substitution", async () => {
  const fixture = await editorFixture();
  const editorId = addEditorMember(fixture.workspaceId, "manual-brand-editor");
  addEditorMember(fixture.workspaceId, "manual-brand-viewer", "viewer");
  const op = "manual-editor-branding-0001";
  const intent = await manualBrandIntent(fixture, op, "manual-brand-editor");
  assert.equal((await claimLogo(intent, op, { subject: "manual-brand-viewer" })).response.status, 404);
  assert.equal((await claimLogo(intent, op)).response.status, 404, "the workspace owner cannot upload through another actor's claim");
  await jsonRequest("/api/onboarding/bootstrap", { method: "POST", subject: "brand-other-tenant", body: { operationId: "brand-other-bootstrap-0001" } });
  assert.equal((await claimLogo(intent, op, { subject: "brand-other-tenant" })).response.status, 404);
  assert.equal((await claimLogo(intent, op, { subject: "manual-brand-editor", origin: "https://other.invalid" })).response.status, 403);
  assert.equal((await claimLogo(intent, op, { subject: "manual-brand-editor", headers: { "x-claim-operation-id": "wrong-operation-branding" } })).response.status, 409);
  const logo = await claimLogo(intent, op, { subject: "manual-brand-editor" });
  assert.equal(logo.response.status, 200, JSON.stringify(logo.payload));
  const otherIntent = await manualBrandIntent(fixture, "manual-other-branding-0001", "manual-brand-editor");
  const body = claimBody({ operationId: "manual-other-branding-0001", assetCount: 0 });
  body.manual.branding = { themeColor: "#abcdef", logoId: logo.payload.logoId };
  assert.equal((await editorRequest(`/api/onboarding/claims/${otherIntent.claimIntentId}`, { method: "POST", subject: "manual-brand-editor", body })).response.status, 400);
  body.operationId = op;
  const path = `/api/onboarding/claims/${intent.claimIntentId}`;
  const completed = await editorRequest(path, { method: "POST", subject: "manual-brand-editor", body });
  assert.equal(completed.response.status, 200, JSON.stringify(completed.payload));
  assert.equal(completed.payload.manualId, fixture.manualId);
  assert.equal(count("workspace_branding"), 0);
  const detail = (await editorRequest(fixture.path)).payload;
  assert.equal(detail.branding.logoId, logo.payload.logoId);
  const teamChange = await editorRequest(`/api/workspaces/${fixture.workspaceId}/branding`, { method: "PATCH", body: { themeColor: "#abcdef", logoId: logo.payload.logoId, expectedVersionId: null } });
  assert.equal(teamChange.response.status, 400, "a manual-only logo cannot silently become a team default");
  database.prepare("UPDATE workspace_members SET role = 'viewer' WHERE application_id = ?").run(editorId);
  assert.equal((await editorRequest(path, { method: "POST", subject: "manual-brand-editor", body })).response.status, 404);
});

test("manual branding rejects unsafe raster and payloads, and stale CAS or revoked permission keeps the old snapshot", async () => {
  const fixture = await editorFixture();
  const op = "manual-safe-branding-0001";
  const intent = await manualBrandIntent(fixture, op);
  const rejected = [
    { bytes: new TextEncoder().encode("<svg/>") , headers: { "content-type": "image/svg+xml" }, status: 415 },
    { bytes: new Uint8Array([...ONE_PIXEL_PNG, 42]), status: 415 },
    { headers: { "content-length": String(1024 * 1024 + 1) }, status: 413 },
    { headers: { "x-asset-sha256": "0".repeat(64) }, status: 400 }
  ];
  for (const { status, ...options } of rejected) assert.equal((await claimLogo(intent, op, options)).response.status, status);
  assert.equal(count("workspace_brand_logos"), 0);
  const body = claimBody({ operationId: op, assetCount: 0 });
  for (const branding of [{ themeColor: "var(--accent)", logoId: null }, { themeColor: "#123456", logoId: "https://other.invalid/logo.png" }, { themeColor: "#123456", logoId: null, logoDataUrl: "data:image/svg+xml,test" }]) {
    assert.equal((await editorRequest(`/api/onboarding/claims/${intent.claimIntentId}`, { method: "POST", body: { ...body, manual: { ...body.manual, branding } } })).response.status, 400);
  }
  const logo = await claimLogo(intent, op);
  body.manual.branding = { themeColor: "#123456", logoId: logo.payload.logoId };
  await editorRequest(`${fixture.path}/draft`, { method: "PATCH", body: { ...patchPayload(fixture.detail), title: "先行編集" } });
  const stale = await editorRequest(`/api/onboarding/claims/${intent.claimIntentId}`, { method: "POST", body });
  assert.ok([403, 409].includes(stale.response.status), JSON.stringify(stale.payload));
  assert.equal((await editorRequest(fixture.path)).payload.branding.versionId, null);
  assert.equal(count("workspace_branding_versions"), 0);
  assert.equal((await claimLogo(intent, op)).response.status, 409);
  const current = (await editorRequest(fixture.path)).payload;
  const editorId = addEditorMember(fixture.workspaceId, "brand-revoked-editor");
  const next = await manualBrandIntent({ ...fixture, detail: current }, "brand-revoke-operation-01", "brand-revoked-editor");
  const nextBody = claimBody({ operationId: "brand-revoke-operation-01", assetCount: 0 }); nextBody.manual.branding = { themeColor: "#fedcba", logoId: null };
  d1.beforeBatch = () => { database.prepare("UPDATE workspace_members SET role = 'viewer' WHERE application_id = ?").run(editorId); d1.beforeBatch = null; };
  assert.equal((await editorRequest(`/api/onboarding/claims/${next.claimIntentId}`, { method: "POST", subject: "brand-revoked-editor", body: nextBody })).response.status, 409);
  assert.equal((await editorRequest(fixture.path)).payload.branding.versionId, null);
  assert.equal(count("workspace_branding"), 0);
});

test("saved edited image A can be restored after B while stale never-attached uploads and other manuals remain rejected", async () => {
  const fixture = await editorFixture();
  const uploadA = await editUpload(fixture, "undo-image-upload-A-0001");
  const unused = await editUpload(fixture, "undo-image-never-used-01");
  assert.equal(uploadA.response.status, 200); assert.equal(unused.response.status, 200);
  assert.equal(one("SELECT first_attached_at FROM manual_edit_assets WHERE id = ?", uploadA.payload.assetId).first_attached_at, null);
  assert.throws(() => database.prepare("UPDATE manual_edit_assets SET first_attached_at = ? WHERE id = ?").run(NOW, unused.payload.assetId), /attachment provenance/);
  const saveA = await editorRequest(`${fixture.path}/draft`, { method: "PATCH", body: patchPayload(fixture.detail, uploadA.payload.assetId) });
  assert.equal(saveA.response.status, 200, JSON.stringify(saveA.payload));
  const attachedAt = one("SELECT first_attached_at FROM manual_edit_assets WHERE id = ?", uploadA.payload.assetId).first_attached_at;
  assert.equal(typeof attachedAt, "string");
  fixture.detail = (await editorRequest(fixture.path)).payload;
  const uploadB = await editUpload(fixture, "undo-image-upload-B-0001");
  assert.equal(uploadB.response.status, 200);
  assert.equal((await editorRequest(`${fixture.path}/draft`, { method: "PATCH", body: patchPayload(fixture.detail, uploadB.payload.assetId) })).response.status, 200);
  fixture.detail = (await editorRequest(fixture.path)).payload;
  assert.equal(fixture.detail.steps[0].assetId, uploadB.payload.assetId);
  assert.equal((await editorRequest(`${fixture.path}/draft`, { method: "PATCH", body: patchPayload(fixture.detail, unused.payload.assetId) })).response.status, 409, "ready but never attached at an older version is not provenance");
  assert.equal(one("SELECT first_attached_at FROM manual_edit_assets WHERE id = ?", unused.payload.assetId).first_attached_at, null);
  const editor = addEditorMember(fixture.workspaceId, "undo-collaborator");
  const restored = await editorRequest(`${fixture.path}/draft`, { method: "PATCH", subject: "undo-collaborator", body: patchPayload(fixture.detail, uploadA.payload.assetId) });
  assert.equal(restored.response.status, 200, JSON.stringify(restored.payload));
  fixture.detail = (await editorRequest(fixture.path)).payload;
  assert.equal(fixture.detail.steps[0].assetId, uploadA.payload.assetId);
  assert.equal(one("SELECT first_attached_at FROM manual_edit_assets WHERE id = ?", uploadA.payload.assetId).first_attached_at, attachedAt);
  assert.throws(() => database.prepare("UPDATE manual_edit_assets SET first_attached_at = NULL WHERE id = ?").run(uploadA.payload.assetId), /attachment provenance/);
  assert.throws(() => database.prepare("UPDATE manual_edit_assets SET first_attached_at = ? WHERE id = ?").run(NOW, uploadA.payload.assetId), /attachment provenance/);
  database.prepare("UPDATE workspace_members SET role = 'viewer' WHERE application_id = ?").run(editor);
  assert.equal((await editorRequest(`${fixture.path}/draft`, { method: "PATCH", subject: "undo-collaborator", body: patchPayload(fixture.detail, uploadB.payload.assetId) })).response.status, 403);
  const second = await stageClaim(fixture.workspaceId, { operationId: "undo-other-manual-0001" });
  const claimed = await editorRequest(`/api/onboarding/claims/${second.claimIntentId}`, { method: "POST", body: claimBody(second) });
  assert.equal(claimed.response.status, 200);
  const otherPath = `/api/workspaces/${fixture.workspaceId}/manuals/${claimed.payload.manualId}`;
  const otherDetail = (await editorRequest(otherPath)).payload;
  assert.equal((await editorRequest(`${otherPath}/draft`, { method: "PATCH", body: patchPayload(otherDetail, uploadA.payload.assetId) })).response.status, 409, "previous attachment never grants another manual access");
  assert.throws(() => database.prepare("UPDATE manual_steps SET asset_id = ? WHERE id = ?").run(uploadA.payload.assetId, otherDetail.steps[0].id), /manual mismatch/);
  assert.equal((await jsonRequest("/api/onboarding/bootstrap", { method: "POST", subject: "undo-other-tenant", body: { operationId: "undo-other-tenant-bootstrap" } })).response.status, 200);
  assert.equal((await editorRequest(`${fixture.path}/draft`, { method: "PATCH", subject: "undo-other-tenant", body: patchPayload(fixture.detail, uploadA.payload.assetId) })).response.status, 404);
});

test("failed draft saves never establish reusable attachment provenance", async () => {
  const fixture = await editorFixture();
  const upload = await editUpload(fixture, "never-attached-rollback-01");
  assert.equal(upload.response.status, 200);
  d1.failAt = 4;
  assert.equal((await editorRequest(`${fixture.path}/draft`, { method: "PATCH", body: patchPayload(fixture.detail, upload.payload.assetId) })).response.status, 503);
  d1.failAt = -1;
  assert.equal(one("SELECT first_attached_at FROM manual_edit_assets WHERE id = ?", upload.payload.assetId).first_attached_at, null);
  assert.equal((await editorRequest(`${fixture.path}/draft`, { method: "PATCH", body: patchPayload(fixture.detail) })).response.status, 200);
  fixture.detail = (await editorRequest(fixture.path)).payload;
  assert.equal((await editorRequest(`${fixture.path}/draft`, { method: "PATCH", body: patchPayload(fixture.detail, upload.payload.assetId) })).response.status, 409);
});

test("authenticated expired status is terminal and fences delayed finalization using an earlier server time", async () => {
  const { workspaceId, actorId } = await bootstrap();
  const operationId = "expiry-terminal-operation-01";
  const created = await editorRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId, assetCount: 0 } });
  assert.equal(created.response.status, 201);
  const id = created.payload.claimIntentId;
  const repository = new CloudManualRepository(d1);
  const beforeExpiry = await repository.getClaimIntent(actorId, id);
  const startedAt = new Date(Date.now() - 60_000).toISOString();
  database.prepare("UPDATE claim_intents SET expires_at = ? WHERE id = ?").run(new Date(Date.now() - 1).toISOString(), id);
  const wrongOperation = await editorRequest(`/api/onboarding/claims/${id}?operationId=incorrect-operation-0001`);
  assert.equal(wrongOperation.response.status, 409);
  assert.equal(one("SELECT status FROM claim_intents WHERE id = ?", id).status, "pending", "wrong operation cannot terminalize another claim");
  assert.equal((await jsonRequest("/api/onboarding/bootstrap", { method: "POST", subject: "expired-other-actor", body: { operationId: "expiry-other-actor-bootstrap" } })).response.status, 200);
  assert.equal((await editorRequest(`/api/onboarding/claims/${id}?operationId=${operationId}`, { subject: "expired-other-actor" })).response.status, 404);
  assert.equal(one("SELECT status FROM claim_intents WHERE id = ?", id).status, "pending");
  let releaseFinalize;
  d1.tail = new Promise((resolve) => { releaseFinalize = resolve; });
  const delayedFinalize = repository.finalizeClaim(actorId, beforeExpiry, "a".repeat(64), "期限前に開始した保存", "", [], [], startedAt);
  const status = await editorRequest(`/api/onboarding/claims/${id}?operationId=${operationId}`);
  releaseFinalize();
  assert.equal(status.response.status, 200);
  assert.deepEqual(status.payload, { status: "expired", claimIntentId: id, operationId, workspaceId, expiresAt: one("SELECT expires_at FROM claim_intents WHERE id = ?", id).expires_at });
  assert.equal(one("SELECT status FROM claim_intents WHERE id = ?", id).status, "expired");
  await assert.rejects(delayedFinalize, (error) => error.code === "conflict");
  assert.equal(count("manuals"), 0, "delayed finalize creates no manual after expired was returned");
  assert.throws(() => database.prepare("UPDATE claim_intents SET status = 'pending' WHERE id = ?").run(id), /expired claim is terminal/);
  assert.throws(() => database.prepare("UPDATE claim_intents SET status = 'completed' WHERE id = ?").run(id), /expired claim is terminal/);
  assert.equal((await editorRequest(`/api/onboarding/claims/${id}?operationId=${operationId}`)).payload.status, "expired");
  addEditorMember(workspaceId, "expiry-backup-owner", "owner");
  database.prepare("DELETE FROM workspace_members WHERE workspace_id = ? AND application_id = ?").run(workspaceId, actorId);
  assert.equal((await editorRequest(`/api/onboarding/claims/${id}?operationId=${operationId}`)).response.status, 404, "revoked permissions hide even a terminal receipt");
});

test("expired update claims fence in-flight old-time CAS and revoked expiry writes remain pending", async () => {
  const fixture = await editorFixture();
  const repository = new CloudManualRepository(d1);
  const operationId = "expired-update-operation-01";
  const created = await editorRequest("/api/onboarding/claim-intents", { method: "POST", body: { operationId, assetCount: 0, target: { workspaceId: fixture.workspaceId, manualId: fixture.manualId, revisionId: fixture.detail.draft.id, expectedUpdatedAt: fixture.detail.draft.updatedAt } } });
  assert.equal(created.response.status, 201);
  const id = created.payload.claimIntentId;
  const oldIntent = await repository.getClaimIntent(fixture.actorId, id);
  database.prepare("UPDATE claim_intents SET expires_at = ? WHERE id = ?").run(new Date(Date.now() - 1).toISOString(), id);
  let releaseFinalize; d1.tail = new Promise((resolve) => { releaseFinalize = resolve; });
  const delayed = repository.finalizeClaim(fixture.actorId, oldIntent, "a".repeat(64), "遅延した旧保存", "", [], [], new Date(Date.now() - 60_000).toISOString());
  const expired = await editorRequest(`/api/onboarding/claims/${id}?operationId=${operationId}`);
  releaseFinalize();
  assert.equal(expired.payload.status, "expired");
  await assert.rejects(delayed, (error) => error.code === "conflict");
  assert.deepEqual((await editorRequest(fixture.path)).payload, fixture.detail, "terminal expiry protects the current draft from a delayed old write");
  const revokeOperation = "revoked-expiry-operation-01";
  const second = await editorRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: fixture.workspaceId, operationId: revokeOperation, assetCount: 0 } });
  assert.equal(second.response.status, 201);
  database.prepare("UPDATE claim_intents SET expires_at = ? WHERE id = ?").run(new Date(Date.now() - 1).toISOString(), second.payload.claimIntentId);
  addEditorMember(fixture.workspaceId, "expiry-race-backup-owner", "owner");
  const prepare = d1.prepare.bind(d1);
  d1.prepare = (sql) => {
    if (/UPDATE claim_intents SET status = 'expired'/.test(sql)) database.prepare("DELETE FROM workspace_members WHERE workspace_id = ? AND application_id = ?").run(fixture.workspaceId, fixture.actorId);
    return prepare(sql);
  };
  const revoked = await editorRequest(`/api/onboarding/claims/${second.payload.claimIntentId}?operationId=${revokeOperation}`);
  assert.equal(revoked.response.status, 404);
  assert.equal(one("SELECT status FROM claim_intents WHERE id = ?", second.payload.claimIntentId).status, "pending", "authorization is rechecked inside the terminal state mutation");
});

async function bundledSampleAssets() {
  const { MANUAL_SAMPLE_DETAIL, MANUAL_SAMPLE_IMAGE_PATHS } = await import("../apps/worker/src/manual-sample-assets.ts");
  const images = new Map(await Promise.all(Object.values(MANUAL_SAMPLE_IMAGE_PATHS).map(async (path) => [path, new Uint8Array(await readFile(new URL(`../apps/worker/brand-assets${path}`, import.meta.url)))])));
  env.ASSETS = { async fetch(request) {
    assert.equal(request.method, "GET");
    assert.equal(request.headers.has("Cf-Access-Jwt-Assertion"), false, "caller credentials never reach the static assets binding");
    const bytes = images.get(new URL(request.url).pathname);
    return bytes ? new Response(bytes, { headers: { "content-type": "image/png" } }) : new Response(null, { status: 404 });
  } };
  return { fixture: MANUAL_SAMPLE_DETAIL, images };
}

async function seedSample(workspaceId, options = {}) {
  return jsonRequest(`/api/workspaces/${workspaceId}/sample-manual`, { method: "POST", ...options });
}

test("sample seed persists six fixture steps and three workspace assets, proxies bytes and remains editable after rename", async () => {
  const { workspaceId } = await bootstrap();
  const { fixture, images } = await bundledSampleAssets();
  assert.equal(count("manuals"), 0, "registration does not seed automatically");
  const result = await seedSample(workspaceId);
  assert.equal(result.response.status, 200, JSON.stringify(result.payload));
  assert.equal(result.payload.status, "seeded");
  assert.equal(count("manuals"), 1);
  assert.equal(count("assets"), 3);
  assert.equal(count("manual_steps"), 6);
  const path = `/api/workspaces/${workspaceId}/manuals/${result.payload.manualId}`;
  let detail = (await jsonRequest(path)).payload;
  assert.equal(detail.manual.isSample, true);
  assert.equal(detail.draft.title, fixture.manual.title);
  assert.equal(detail.draft.description, fixture.draft.description);
  assert.deepEqual(detail.steps.map(({ title, instruction }) => ({ title, instruction })), fixture.steps.map(({ title, instruction }) => ({ title, instruction })));
  assert.equal(detail.permissions.canEdit, true);
  assert.equal(new Set(detail.steps.map(step => step.assetId)).size, 3);
  for (const [index, step] of detail.steps.entries()) {
    const imageName = fixture.steps[index].assetUrl.split("/").at(-1);
    const bytes = images.get(`/assets/manual-sample/${imageName}`);
    assert.equal(step.assetUrl, `/api/workspaces/${workspaceId}/assets/${step.assetId}`);
    const asset = one("SELECT * FROM assets WHERE id = ?", step.assetId);
    assert.ok(asset.object_key.startsWith(`${workspaceId}/manuals/`));
    assert.equal(asset.object_key.includes("/manuals/sample/"), false);
    assert.equal(asset.checksum_sha256, await digest(bytes));
    assert.equal(asset.bucket, "MANUAL_ASSETS");
    assert.deepEqual(r2.objects.get(asset.object_key).body, bytes);
    assert.equal(r2.objects.get(asset.object_key).customMetadata.checksum_sha256, asset.checksum_sha256);
    const proxied = await jsonRequest(step.assetUrl, { parse: false });
    assert.equal(proxied.response.status, 200);
    assert.deepEqual(new Uint8Array(await proxied.response.arrayBuffer()), bytes);
  }
  const body = patchPayload(detail);
  body.title = "名前を変えた手順書";
  body.steps[0].instruction = "説明を編集しました。";
  const saved = await jsonRequest(`${path}/draft`, { method: "PATCH", body });
  assert.equal(saved.response.status, 200, JSON.stringify(saved.payload));
  detail = (await jsonRequest(path)).payload;
  assert.equal(detail.manual.isSample, true);
  assert.equal(detail.draft.title, body.title);
  assert.equal(detail.steps[0].instruction, body.steps[0].instruction);
  const list = await jsonRequest(`/api/workspaces/${workspaceId}/manuals`);
  assert.equal(list.payload.manuals[0].isSample, true);
  assert.equal(list.payload.manuals[0].title, body.title);
  const second = await seedSample(workspaceId, { body: {} });
  assert.deepEqual(second.payload, { status: "alreadySeeded", manualId: result.payload.manualId });
  assert.equal(count("manuals"), 1);
  assert.equal(r2.putCount, 3);
});

test("sample seed rejects anonymous, cross-tenant, other personal owner, team membership and team ownership with zero writes", async () => {
  const { workspaceId, actorId } = await bootstrap();
  await bundledSampleAssets();
  const other = await jsonRequest("/api/onboarding/bootstrap", { method: "POST", subject: "sample-other-owner", body: { operationId: "sample-other-bootstrap-operation" } });
  const otherWorkspace = other.payload.workspaceId;
  addEditorMember(workspaceId, "sample-personal-member", "editor");
  const team = await jsonRequest("/api/workspaces", { method: "POST", body: { name: "合成チーム", slug: "sample-synthetic-team" } });
  assert.equal(team.response.status, 201, JSON.stringify(team.payload));
  addEditorMember(team.payload.workspaceId, "sample-team-member", "editor");
  const beforeClaims = count("claim_intents");
  const anonymous = await worker.fetch(new Request(`${BASE_URL}/api/workspaces/${workspaceId}/sample-manual`, { method: "POST", headers: { origin: BASE_URL } }), env, {});
  assert.equal(anonymous.status, 401);
  for (const [target, subject] of [[otherWorkspace, OWNER_SUBJECT], [workspaceId, "sample-personal-member"], [team.payload.workspaceId, "sample-team-member"], [team.payload.workspaceId, OWNER_SUBJECT]]) {
    const result = await seedSample(target, { subject });
    assert.equal(result.response.status, 403, JSON.stringify(result.payload));
    assert.equal(result.payload.code, "ACCESS_FORBIDDEN");
  }
  assert.equal((await seedSample(workspaceId, { origin: "https://other.example.invalid" })).response.status, 403);
  assert.equal((await seedSample(workspaceId, { origin: null })).response.status, 403);
  assert.equal(count("claim_intents"), beforeClaims);
  assert.equal(count("manuals"), 0);
  assert.equal(r2.putCount, 0);
  assert.ok(actorId);
});

test("sample seed rejects payload changes, methods and public use of the reserved operation namespace", async () => {
  const { workspaceId } = await bootstrap();
  await bundledSampleAssets();
  for (const body of [{ title: "任意入力" }, { workspaceId }, [], "null", '{"manual":{}}']) {
    assert.equal((await seedSample(workspaceId, { body })).response.status, 400);
  }
  assert.equal((await jsonRequest(`/api/workspaces/${workspaceId}/sample-manual`)).response.status, 405);
  const reserved = "sample_manual_v1_" + "a".repeat(64);
  const claim = await jsonRequest("/api/onboarding/claim-intents", { method: "POST", body: { expectedWorkspaceId: workspaceId, operationId: reserved, assetCount: 0 } });
  assert.equal(claim.response.status, 400);
  assert.equal(claim.payload.code, "OPERATION_ID_INVALID");
  assert.equal(count("claim_intents"), 0);
  assert.equal(count("manuals"), 0);
});

test("sample seed retries R2 failure and unknown put result without a broken manual or duplicate images", async () => {
  const { workspaceId } = await bootstrap();
  await bundledSampleAssets();
  const put = r2.put.bind(r2);
  let attempt = 0;
  r2.put = async (...args) => { if (++attempt === 2) throw new Error("synthetic second-image failure"); return put(...args); };
  const failed = await seedSample(workspaceId);
  assert.equal(failed.response.status, 503, JSON.stringify(failed.payload));
  assert.equal(count("manuals"), 0);
  assert.equal(count("assets"), 0);
  assert.equal(count("manual_steps"), 0);
  assert.equal(r2.objects.size, 1);
  r2.put = put;
  r2.failAfterPut = true;
  const retried = await seedSample(workspaceId);
  assert.equal(retried.response.status, 200, JSON.stringify(retried.payload));
  assert.equal(count("manuals"), 1);
  assert.equal(count("claim_intents"), 1);
  assert.equal(r2.objects.size, 3);
  assert.equal((await seedSample(workspaceId)).payload.manualId, retried.payload.manualId);
});

test("sample finalize batch rollback and committed response loss reconcile to one manual", async () => {
  const { workspaceId } = await bootstrap();
  await bundledSampleAssets();
  d1.failAt = 4;
  assert.equal((await seedSample(workspaceId)).response.status, 503);
  assert.equal(count("manuals"), 0);
  assert.equal(count("assets"), 0);
  assert.equal(count("claim_intents", " WHERE status = 'pending'"), 1);
  d1.failAt = -1;
  const batch = d1.batch.bind(d1);
  d1.batch = async (statements) => { await batch(statements); throw new Error("synthetic committed response loss"); };
  assert.equal((await seedSample(workspaceId)).response.status, 503);
  assert.equal(count("manuals"), 1);
  d1.batch = batch;
  const retried = await seedSample(workspaceId);
  assert.equal(retried.response.status, 200);
  assert.equal(retried.payload.status, "alreadySeeded");
  assert.equal(count("manuals"), 1);
  assert.equal(count("assets"), 3);
  assert.equal(r2.putCount, 3);
});

test("concurrent sample seed operations share a single claim, manual and immutable asset set", async () => {
  const { workspaceId } = await bootstrap();
  await bundledSampleAssets();
  const results = await Promise.all([seedSample(workspaceId), seedSample(workspaceId), seedSample(workspaceId)]);
  for (const result of results) assert.equal(result.response.status, 200, JSON.stringify(result.payload));
  assert.equal(new Set(results.map(result => result.payload.manualId)).size, 1);
  assert.equal(count("manuals"), 1);
  assert.equal(count("claim_intents"), 1);
  assert.equal(count("assets"), 3);
  assert.equal(r2.objects.size, 3);
});

test("sample seed recovers expired pending intent and permits a fresh sample after archive", async () => {
  const { workspaceId } = await bootstrap();
  await bundledSampleAssets();
  r2.failPut = true;
  assert.equal((await seedSample(workspaceId)).response.status, 503);
  const expiredId = one("SELECT id FROM claim_intents").id;
  database.prepare("UPDATE claim_intents SET expires_at = ? WHERE id = ?").run(NOW, expiredId);
  r2.failPut = false;
  const first = await seedSample(workspaceId);
  assert.equal(first.response.status, 200, JSON.stringify(first.payload));
  assert.equal(one("SELECT status FROM claim_intents WHERE id = ?", expiredId).status, "expired");
  assert.equal(count("manuals"), 1);
  const detail = (await jsonRequest(`/api/workspaces/${workspaceId}/manuals/${first.payload.manualId}`)).payload;
  const archive = await jsonRequest(`/api/workspaces/${workspaceId}/manuals/${first.payload.manualId}/archive`, { method: "POST", body: { expectedUpdatedAt: detail.manual.updatedAt } });
  assert.equal(archive.response.status, 200, JSON.stringify(archive.payload));
  assert.equal(count("manual_archive_events"), 1);
  const next = await seedSample(workspaceId);
  assert.equal(next.response.status, 200, JSON.stringify(next.payload));
  assert.equal(next.payload.status, "seeded");
  assert.notEqual(next.payload.manualId, first.payload.manualId);
  assert.equal(count("manuals", " WHERE archived_at IS NULL"), 1);
  assert.equal(count("manuals"), 2);
  const list = (await jsonRequest(`/api/workspaces/${workspaceId}/manuals`)).payload.manuals;
  assert.deepEqual(list.map(manual => manual.id), [next.payload.manualId]);
  assert.equal(list[0].isSample, true);
  assert.equal((await seedSample(workspaceId)).payload.manualId, next.payload.manualId);
});

test("sample provenance and step assets retain the existing D1 immutability and manual-scope constraints", async () => {
  const { workspaceId } = await bootstrap();
  await bundledSampleAssets();
  const seeded = await seedSample(workspaceId);
  const claim = one("SELECT * FROM claim_intents WHERE manual_id = ?", seeded.payload.manualId);
  assert.throws(() => database.prepare("UPDATE claim_intents SET operation_id = ? WHERE id = ?").run("changed-operation-0001", claim.id), /immutable/);
  assert.throws(() => database.prepare("UPDATE claim_intents SET manual_id = ? WHERE id = ?").run(crypto.randomUUID(), claim.id), /immutable/);
  const staged = await stageClaim(workspaceId);
  const ordinaryBody = claimBody(staged);
  ordinaryBody.manual.title = "備品の貸出を申請する（架空の画面）";
  const ordinary = await jsonRequest(`/api/onboarding/claims/${staged.claimIntentId}`, { method: "POST", body: ordinaryBody });
  assert.equal(ordinary.response.status, 200);
  const step = one("SELECT id FROM manual_steps WHERE revision_id = (SELECT current_draft_revision_id FROM manuals WHERE id = ?)", ordinary.payload.manualId);
  const asset = one("SELECT id FROM assets WHERE id IN (SELECT asset_id FROM claim_assets WHERE claim_intent_id = ?)", claim.id);
  assert.throws(() => database.prepare("UPDATE manual_steps SET asset_id = ? WHERE id = ?").run(asset.id, step.id), /manual mismatch/);
  const list = (await jsonRequest(`/api/workspaces/${workspaceId}/manuals`)).payload.manuals;
  assert.equal(list.find(row => row.id === ordinary.payload.manualId).isSample, false, "same titles never imply provenance");
});

test("ordinary D1 archive preserves revisions/assets, records an immutable audit and hides both list and detail", async () => {
  const { workspaceId } = await bootstrap();
  await bundledSampleAssets();
  const seeded = await seedSample(workspaceId);
  const id = seeded.payload.manualId;
  const path = `/api/workspaces/${workspaceId}/manuals/${id}`;
  const detail = (await jsonRequest(path)).payload;
  const before = one("SELECT * FROM manuals WHERE id = ?", id);
  const revisions = all("SELECT * FROM manual_revisions WHERE manual_id = ?", id);
  const steps = all("SELECT * FROM manual_steps WHERE revision_id = ?", before.current_draft_revision_id);
  const assets = all("SELECT * FROM assets WHERE workspace_id = ?", workspaceId);
  const archived = await jsonRequest(`${path}/archive`, { method: "POST", body: { expectedUpdatedAt: detail.manual.updatedAt } });
  assert.equal(archived.response.status, 200, JSON.stringify(archived.payload));
  assert.deepEqual(archived.payload, { archivedManualId: id });
  const after = one("SELECT * FROM manuals WHERE id = ?", id);
  assert.ok(after.archived_at);
  assert.deepEqual({ ...after }, { ...before, status: "archived", archived_at: after.archived_at });
  assert.deepEqual(all("SELECT * FROM manual_revisions WHERE manual_id = ?", id), revisions);
  assert.deepEqual(all("SELECT * FROM manual_steps WHERE revision_id = ?", before.current_draft_revision_id), steps);
  assert.deepEqual(all("SELECT * FROM assets WHERE workspace_id = ?", workspaceId), assets);
  assert.equal((await jsonRequest(path)).response.status, 404);
  assert.deepEqual((await jsonRequest(`/api/workspaces/${workspaceId}/manuals`)).payload.manuals, []);
  assert.equal((await jsonRequest(`${path}/archive`, { method: "POST", body: { expectedUpdatedAt: detail.manual.updatedAt } })).response.status, 404);
  const audit = one("SELECT * FROM manual_archive_events WHERE manual_id = ?", id);
  assert.equal(audit.workspace_id, workspaceId);
  assert.equal(audit.action, "manual.archived");
  assert.equal(audit.archived_at, after.archived_at);
  assert.throws(() => database.prepare("UPDATE manual_archive_events SET action = action WHERE id = ?").run(audit.id), /append only/);
  assert.throws(() => database.prepare("DELETE FROM manual_archive_events WHERE id = ?").run(audit.id), /append only/);
});

test("ordinary D1 archive enforces method, origin, version, viewer and tenant boundaries without side effects", async () => {
  const { workspaceId } = await bootstrap();
  await bundledSampleAssets();
  const seeded = await seedSample(workspaceId);
  const path = `/api/workspaces/${workspaceId}/manuals/${seeded.payload.manualId}`;
  const detail = (await jsonRequest(path)).payload;
  const before = one("SELECT * FROM manuals WHERE id = ?", seeded.payload.manualId);
  addEditorMember(workspaceId, "sample-archive-viewer", "viewer");
  const other = await jsonRequest("/api/onboarding/bootstrap", { method: "POST", subject: "sample-archive-other", body: { operationId: "sample-archive-other-bootstrap" } });
  const body = { expectedUpdatedAt: detail.manual.updatedAt };
  assert.equal((await jsonRequest(`${path}/archive`)).response.status, 405);
  assert.equal((await jsonRequest(`${path}/archive`, { method: "POST", origin: null, body })).response.status, 403);
  assert.equal((await jsonRequest(`${path}/archive`, { method: "POST", body: {} })).response.status, 400);
  assert.equal((await jsonRequest(`${path}/archive`, { method: "POST", body: { ...body, extra: true } })).response.status, 400);
  const stale = await jsonRequest(`${path}/archive`, { method: "POST", body: { expectedUpdatedAt: NOW } });
  assert.equal(stale.response.status, 409);
  assert.equal(stale.payload.code, "MANUAL_ARCHIVE_CONFLICT");
  assert.equal((await jsonRequest(`${path}/archive`, { method: "POST", subject: "sample-archive-viewer", body })).response.status, 403);
  assert.equal((await jsonRequest(`${path}/archive`, { method: "POST", subject: "sample-archive-other", body })).response.status, 404);
  assert.equal((await jsonRequest(`/api/workspaces/${other.payload.workspaceId}/manuals/${seeded.payload.manualId}/archive`, { method: "POST", subject: "sample-archive-other", body })).response.status, 404);
  assert.deepEqual(one("SELECT * FROM manuals WHERE id = ?", seeded.payload.manualId), before);
  assert.equal(count("manual_archive_events"), 0);
});

test("archive audit rejects INSERT OR REPLACE by either primary id or manual uniqueness", async () => {
  const { workspaceId } = await bootstrap();
  await bundledSampleAssets();
  for (let index = 0; index < 2; index++) {
    const seeded = await seedSample(workspaceId);
    const path = `/api/workspaces/${workspaceId}/manuals/${seeded.payload.manualId}`;
    const detail = (await jsonRequest(path)).payload;
    assert.equal((await jsonRequest(`${path}/archive`, { method: "POST", body: { expectedUpdatedAt: detail.manual.updatedAt } })).response.status, 200);
  }
  const audits = all("SELECT * FROM manual_archive_events ORDER BY rowid");
  assert.equal(audits.length, 2);
  assert.equal(one("PRAGMA recursive_triggers").recursive_triggers, 0, "replacement cannot rely on recursive delete triggers");
  const replace = database.prepare("INSERT OR REPLACE INTO manual_archive_events (id, workspace_id, manual_id, actor_application_id, action, expected_updated_at, archived_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
  for (const [id, source] of [[crypto.randomUUID(), audits[0]], [audits[0].id, audits[1]]]) {
    assert.throws(() => replace.run(id, source.workspace_id, source.manual_id, source.actor_application_id, source.action, source.expected_updated_at, source.archived_at), /append only/);
    assert.deepEqual(all("SELECT * FROM manual_archive_events ORDER BY rowid"), audits);
  }
});

test("archive audit failure rolls back the manual and a role mutation immediately before the batch is rejected", async () => {
  const { workspaceId, actorId } = await bootstrap();
  await bundledSampleAssets();
  const seeded = await seedSample(workspaceId);
  const path = `/api/workspaces/${workspaceId}/manuals/${seeded.payload.manualId}`;
  const detail = (await jsonRequest(path)).payload;
  const body = { expectedUpdatedAt: detail.manual.updatedAt };
  const before = one("SELECT * FROM manuals WHERE id = ?", seeded.payload.manualId);
  d1.failAt = 1;
  assert.equal((await jsonRequest(`${path}/archive`, { method: "POST", body })).response.status, 503);
  assert.deepEqual(one("SELECT * FROM manuals WHERE id = ?", seeded.payload.manualId), before);
  assert.equal(count("manual_archive_events"), 0);
  d1.failAt = -1;
  addEditorMember(workspaceId, "sample-archive-backup-owner", "owner");
  d1.beforeBatch = () => { database.prepare("UPDATE workspace_members SET role = 'viewer' WHERE workspace_id = ? AND application_id = ?").run(workspaceId, actorId); d1.beforeBatch = null; };
  assert.equal((await jsonRequest(`${path}/archive`, { method: "POST", body })).response.status, 409);
  assert.deepEqual(one("SELECT * FROM manuals WHERE id = ?", seeded.payload.manualId), before);
  assert.equal(count("manual_archive_events"), 0);
});

test("archive audit D1 direct mutations reject valid foreign workspace and viewer identities for the actual scope reason", async () => {
  const { workspaceId, actorId } = await bootstrap();
  await bundledSampleAssets();
  const seeded = await seedSample(workspaceId);
  const id = seeded.payload.manualId;
  const detail = (await jsonRequest(`/api/workspaces/${workspaceId}/manuals/${id}`)).payload;
  const viewer = addEditorMember(workspaceId, "archive-audit-viewer", "viewer");
  const other = await jsonRequest("/api/onboarding/bootstrap", { method: "POST", subject: "archive-audit-other", body: { operationId: "archive-audit-other-bootstrap" } });
  const insert = database.prepare("INSERT INTO manual_archive_events(id, workspace_id, manual_id, actor_application_id, action, expected_updated_at, archived_at) VALUES (?, ?, ?, ?, 'manual.archived', ?, ?)");
  assert.throws(() => insert.run(crypto.randomUUID(), workspaceId, id, actorId, detail.manual.updatedAt, NOW), /archive audit scope mismatch/, "an unarchived manual cannot get an archive event");
  database.prepare("UPDATE manuals SET archived_at = ?, status = 'archived' WHERE id = ?").run(NOW, id);
  assert.throws(() => insert.run(crypto.randomUUID(), other.payload.workspaceId, id, actorId, detail.manual.updatedAt, NOW), /archive audit scope mismatch/);
  assert.throws(() => insert.run(crypto.randomUUID(), workspaceId, id, viewer, detail.manual.updatedAt, NOW), /archive audit scope mismatch/);
  assert.equal(count("manual_archive_events"), 0);
});

test("sample finalize rechecks owner authorization after staged images, leaving no manual when membership changes", async () => {
  const { workspaceId, actorId } = await bootstrap();
  await bundledSampleAssets();
  addEditorMember(workspaceId, "sample-finalize-backup-owner", "owner");
  d1.beforeBatch = () => { database.prepare("UPDATE workspace_members SET role = 'viewer' WHERE workspace_id = ? AND application_id = ?").run(workspaceId, actorId); d1.beforeBatch = null; };
  const result = await seedSample(workspaceId);
  assert.equal(result.response.status, 409, "finalize loses its atomic authorization fence");
  assert.equal(result.payload.code, "VERSION_CONFLICT");
  assert.equal((await seedSample(workspaceId)).response.status, 403, "subsequent requests fail the Personal owner check");
  assert.equal(count("manuals"), 0);
  assert.equal(count("assets"), 0);
  assert.equal(count("manual_steps"), 0);
});
