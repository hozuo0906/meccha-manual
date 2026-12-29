import { handleCloudManualRoute } from "../apps/worker/src/cloud-manual-router.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { generateKeyPairSync } from "node:crypto";
import { readFile } from "node:fs/promises";
import { exportJWK, SignJWT } from "jose";
import { randomSecret, validateSecret } from "../apps/worker/src/share-link-crypto.ts";
import { derivePasscodeHash, sha256Hex, validatePasscode } from "../apps/worker/src/share-link-crypto.ts";
import { handleShareLinkRoute } from "../apps/worker/src/share-link-router.ts";
import worker from "../apps/worker/src/index.ts";

const migrationNames = [
  "0001_d1_identity_workspace.sql",
  "0002_d1_personal_workspace.sql",
  "0003_d1_onboarding_bootstrap.sql",
  "0004_d1_cloud_manual_claim.sql",
  "0005_d1_share_links.sql",
  "0006_d1_manual_editor_branding.sql", "0007_d1_retained_save_recovery.sql", "0008_product_auth_sessions.sql", "0009_d1_owner_transfer.sql"
];
const NOW = "2026-09-26T00:00:00.000Z";
const HTTP_BASE_URL = "https://meccha-manual-staging.meccha-iiyatsu.com";
const HTTP_ISSUER = "https://access.example.invalid";
const HTTP_AUDIENCE = "share-test";
const HTTP_JWKS_URL = `${HTTP_ISSUER}/.well-known/jwks.json`;
const HTTP_WORKSPACE = "11111111-1111-4111-8111-111111111111";
const HTTP_MANUAL = "22222222-2222-4222-8222-222222222222";
const HTTP_DRAFT = "33333333-3333-4333-8333-333333333333";
const HTTP_PUBLISHED = "44444444-4444-4444-8444-444444444444";
const HTTP_OWNER = "55555555-5555-4555-8555-555555555555";
const HTTP_ADMIN = "77777777-7777-4777-8777-777777777777";
const HTTP_OTHER_OWNER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaac";
// Sort after any other v4 UUID, including a reissue with the same timestamp.
const HTTP_LINK = "ffffffff-ffff-4fff-bfff-ffffffffffff";
const HTTP_ASSET = "88888888-8888-4888-8888-888888888888";
const HTTP_CLAIM_INTENT = "99999999-9999-4999-8999-999999999999";
const HTTP_CLAIM_ASSET = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const { privateKey: httpPrivateKey, publicKey: httpPublicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const httpPublicJwk = { ...await exportJWK(httpPublicKey), kid: "share-test", alg: "RS256", use: "sig" };

class HttpStatement {
  constructor(database, sql, values = [], beforeRun = null) { this.database = database; this.sql = sql; this.values = values; this.beforeRun = beforeRun; }
  bind(...values) { return new HttpStatement(this.database, this.sql, values, this.beforeRun); }
  async run() { this.beforeRun?.(); if (/^\s*SELECT changes\(\) AS direct_changes\s*$/iu.test(this.sql)) return { success: true, results: [this.database.prepare(this.sql).get(...this.values)] }; const beforeTotalChanges = Number(this.database.prepare("SELECT total_changes() AS total_changes").get().total_changes); const result = this.database.prepare(this.sql).run(...this.values); const afterTotalChanges = Number(this.database.prepare("SELECT total_changes() AS total_changes").get().total_changes); return { success: true, meta: { changes: afterTotalChanges - beforeTotalChanges, last_row_id: Number(result.lastInsertRowid) } }; }
  async first() { return this.database.prepare(this.sql).get(...this.values) ?? null; }
  async all() { return { success: true, results: this.database.prepare(this.sql).all(...this.values) }; }
}

class HttpD1 {
  constructor(database) { this.database = database; this.failAt = -1; this.beforeBatch = null; this.beforeMutation = null; }
  prepare(sql) { return new HttpStatement(this.database, sql, [], () => { if (/^UPDATE share_links\b/u.test(sql.trim())) this.beforeMutation?.(); }); }
  async batch(statements) {
    this.beforeBatch?.();
    this.database.exec("BEGIN IMMEDIATE");
    try { const results = []; let operationIndex = 0; for (const statement of statements) { const isDirectChanges = /^\s*SELECT changes\(\) AS direct_changes\s*$/iu.test(statement.sql); if (!isDirectChanges && operationIndex++ === this.failAt) throw new Error("injected batch failure"); results.push(await statement.run()); } this.database.exec("COMMIT"); return results; }
    catch (error) { this.database.exec("ROLLBACK"); throw error; }
  }
}

async function httpFixture() {
  const raw = new DatabaseSync(":memory:");
  for (const name of migrationNames) raw.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), "utf8"));
  raw.exec(`
    INSERT INTO identities(application_id, issuer, subject, status, created_at, updated_at) VALUES ('${HTTP_OWNER}', '${HTTP_ISSUER}', 'http-owner', 'active', '${NOW}', '${NOW}');
    INSERT INTO profiles(application_id, display_name, locale, timezone, created_at, updated_at) VALUES ('${HTTP_OWNER}', 'Owner', 'ja-JP', 'Asia/Tokyo', '${NOW}', '${NOW}');
    INSERT INTO workspaces(id, name, slug, status, created_by, created_at, updated_at, workspace_kind) VALUES ('${HTTP_WORKSPACE}', 'Workspace', 'share-workspace', 'active', '${HTTP_OWNER}', '${NOW}', '${NOW}', 'personal');
    INSERT INTO workspace_members(workspace_id, application_id, role, status, joined_at, updated_at) VALUES ('${HTTP_WORKSPACE}', '${HTTP_OWNER}', 'owner', 'active', '${NOW}', '${NOW}');
    INSERT INTO identities(application_id, issuer, subject, status, created_at, updated_at) VALUES ('${HTTP_ADMIN}', '${HTTP_ISSUER}', 'http-admin', 'active', '${NOW}', '${NOW}');
    INSERT INTO profiles(application_id, display_name, locale, timezone, created_at, updated_at) VALUES ('${HTTP_ADMIN}', 'Admin', 'ja-JP', 'Asia/Tokyo', '${NOW}', '${NOW}');
    INSERT INTO workspace_members(workspace_id, application_id, role, status, joined_at, updated_at) VALUES ('${HTTP_WORKSPACE}', '${HTTP_ADMIN}', 'admin', 'active', '${NOW}', '${NOW}');
    INSERT INTO identities(application_id, issuer, subject, status, created_at, updated_at) VALUES ('${HTTP_OTHER_OWNER}', '${HTTP_ISSUER}', 'http-other-owner', 'active', '${NOW}', '${NOW}');
    INSERT INTO profiles(application_id, display_name, locale, timezone, created_at, updated_at) VALUES ('${HTTP_OTHER_OWNER}', 'Other Owner', 'ja-JP', 'Asia/Tokyo', '${NOW}', '${NOW}');
    INSERT INTO workspace_members(workspace_id, application_id, role, status, joined_at, updated_at) VALUES ('${HTTP_WORKSPACE}', '${HTTP_OTHER_OWNER}', 'owner', 'active', '${NOW}', '${NOW}');
    INSERT INTO manuals(id, workspace_id, title, status, current_draft_revision_id, created_by, created_at, updated_at) VALUES ('${HTTP_MANUAL}', '${HTTP_WORKSPACE}', '共有手順書', 'draft', '${HTTP_DRAFT}', '${HTTP_OWNER}', '${NOW}', '${NOW}');
    INSERT INTO manual_revisions(id, workspace_id, manual_id, revision_no, state, title, description, content_version, created_at, updated_at) VALUES ('${HTTP_DRAFT}', '${HTTP_WORKSPACE}', '${HTTP_MANUAL}', 1, 'draft', '共有手順書', '説明', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '${NOW}', '${NOW}');
    INSERT INTO manual_revisions(id, workspace_id, manual_id, revision_no, state, title, description, content_version, created_at, updated_at) VALUES ('${HTTP_PUBLISHED}', '${HTTP_WORKSPACE}', '${HTTP_MANUAL}', 2, 'superseded', '公開snapshot', '公開説明', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', '${NOW}', '${NOW}');
    INSERT INTO claim_intents(id, actor_application_id, workspace_id, operation_id, asset_count, expires_at, status, manual_id, created_at, completed_at, updated_at) VALUES ('${HTTP_CLAIM_INTENT}', '${HTTP_OWNER}', '${HTTP_WORKSPACE}', 'http-claim-operation-0001', 1, '2026-10-01T00:00:00.000Z', 'completed', '${HTTP_MANUAL}', '${NOW}', '${NOW}', '${NOW}');
    INSERT INTO assets(id, workspace_id, bucket, object_key, kind, content_type, byte_length, checksum_sha256, created_at, updated_at) VALUES ('${HTTP_ASSET}', '${HTTP_WORKSPACE}', 'MANUAL_ASSETS', 'manual/${HTTP_ASSET}', 'manual_image', 'image/png', 1, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '${NOW}', '${NOW}');
    INSERT INTO claim_assets(id, claim_intent_id, asset_slot, workspace_id, operation_id, object_key, content_type, byte_length, sha256, status, asset_id, created_at, updated_at) VALUES ('${HTTP_CLAIM_ASSET}', '${HTTP_CLAIM_INTENT}', 0, '${HTTP_WORKSPACE}', 'http-claim-operation-0001', 'manual/${HTTP_ASSET}', 'image/png', 1, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'completed', '${HTTP_ASSET}', '${NOW}', '${NOW}');
    INSERT INTO manual_steps(id, workspace_id, revision_id, position, type, title, instruction, action_type, asset_id, created_at, updated_at) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab', '${HTTP_WORKSPACE}', '${HTTP_PUBLISHED}', 0, 'action', '画像', '画像を確認します。', 'click', '${HTTP_ASSET}', '${NOW}', '${NOW}');
    UPDATE manual_revisions SET state = 'published' WHERE id = '${HTTP_PUBLISHED}';
    UPDATE manuals SET status = 'published', current_published_revision_id = '${HTTP_PUBLISHED}' WHERE id = '${HTTP_MANUAL}';
  `);
  const token = randomSecret(32); const tokenHash = await sha256Hex(token); const salt = randomSecret(16); const passcode = "correct-passcode"; const passcodeHash = await derivePasscodeHash(passcode, salt); const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  raw.prepare("INSERT INTO share_links (id, workspace_id, manual_id, published_revision_id, source_draft_revision_id, source_content_version, token_hash, passcode_salt, passcode_hash, permission, expires_at, created_by, operation_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'read_only', ?, ?, ?, ?, ?)").run(HTTP_LINK, HTTP_WORKSPACE, HTTP_MANUAL, HTTP_PUBLISHED, HTTP_DRAFT, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", tokenHash, salt, passcodeHash, expiresAt, HTTP_OWNER, "http-share-operation-0001", NOW, NOW);
  return { raw, token, passcode, expiresAt };
}

async function accessToken(subject = "http-owner") {
  const issued = Math.floor(Date.now() / 1000);
  return new SignJWT({ type: "app", sub: subject }).setProtectedHeader({ alg: "RS256", kid: httpPublicJwk.kid }).setIssuer(HTTP_ISSUER).setAudience(HTTP_AUDIENCE).setIssuedAt(issued).setExpirationTime(issued + 300).sign(httpPrivateKey);
}

async function database({ mutateShareScope = false, mutateGrantExpiry = false } = {}) {
  const db = new DatabaseSync(":memory:");
  for (const name of migrationNames) {
    let sql = await readFile(new URL(`../migrations/${name}`, import.meta.url), "utf8");
    if (mutateShareScope && name === "0005_d1_share_links.sql") sql = sql.replace("AND wm.role IN ('owner','admin','editor')", "AND 1 = 1");
    if (mutateGrantExpiry && name === "0005_d1_share_links.sql") sql = sql.replace(/CREATE TRIGGER share_grant_expiry_immutable[\s\S]*?END;\r?\n/u, "");
    db.exec(sql);
  }
  db.exec(`
    INSERT INTO identities(application_id, issuer, subject, status, created_at, updated_at) VALUES ('owner', 'issuer', 'owner', 'active', '${NOW}', '${NOW}');
    INSERT INTO profiles(application_id, display_name, locale, timezone, created_at, updated_at) VALUES ('owner', 'Owner', 'ja-JP', 'Asia/Tokyo', '${NOW}', '${NOW}');
    INSERT INTO workspaces(id, name, slug, status, created_by, created_at, updated_at, workspace_kind) VALUES ('workspace', 'Workspace', 'workspace', 'active', 'owner', '${NOW}', '${NOW}', 'personal');
    INSERT INTO workspace_members(workspace_id, application_id, role, status, joined_at, updated_at) VALUES ('workspace', 'owner', 'owner', 'active', '${NOW}', '${NOW}');
    INSERT INTO manuals(id, workspace_id, title, status, current_draft_revision_id, created_by, created_at, updated_at) VALUES ('manual', 'workspace', 'Manual', 'draft', 'draft', 'owner', '${NOW}', '${NOW}');
    INSERT INTO manual_revisions(id, workspace_id, manual_id, revision_no, state, title, description, content_version, created_at, updated_at) VALUES ('draft', 'workspace', 'manual', 1, 'draft', 'Manual', 'Description', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '${NOW}', '${NOW}');
  `);
  return db;
}

test("製品session cookieが自然消去されたshare管理routeはAccess設定不足へfallbackせずログインへ戻す", async () => {
  const fixture = await httpFixture();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => { assert.equal(String(url), HTTP_JWKS_URL); return Response.json({ keys: [httpPublicJwk] }); };
  const productEnv = {
    APP_ENV: "staging",
    APP_BASE_URL: HTTP_BASE_URL,
    ACCESS_ISSUER: HTTP_ISSUER,
    ACCESS_AUDIENCE: HTTP_AUDIENCE,
    ACCESS_JWKS_URL: HTTP_JWKS_URL,
    GOOGLE_OIDC_CLIENT_ID: "synthetic-google-client",
    GOOGLE_OIDC_CLIENT_SECRET: "synthetic-secret",
    DB: new HttpD1(fixture.raw),
    MANUAL_ASSETS: {}
  };
  const providerEnvs = [
    productEnv,
    { ...productEnv, GOOGLE_OIDC_CLIENT_ID: undefined, GOOGLE_OIDC_CLIENT_SECRET: undefined, OPENAI_SIWC_CLIENT_ID: "synthetic-chatgpt-client", OPENAI_SIWC_CLIENT_SECRET: "synthetic-secret", OPENAI_SIWC_ENABLED: "true" }
  ];
  const makeRequest = (headers = {}) => new Request(`${HTTP_BASE_URL}/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}/share-links`, { method: "GET", headers: { origin: HTTP_BASE_URL, ...headers } });
  try {
    for (const providerEnv of providerEnvs) {
      const noAccessEnv = { ...providerEnv, ACCESS_ISSUER: undefined, ACCESS_AUDIENCE: undefined, ACCESS_JWKS_URL: undefined };
      const response = await handleShareLinkRoute(makeRequest(), noAccessEnv);
      assert.equal(response?.status, 401);
      assert.equal((await response?.json()).code, "SESSION_REQUIRED");
    }

    let response = await handleShareLinkRoute(makeRequest({ cookie: "__Host-mm_product=invalid-product-token" }), productEnv);
    assert.equal(response?.status, 401);
    assert.equal((await response?.json()).code, "SESSION_REQUIRED");

    response = await handleShareLinkRoute(makeRequest(), { ...productEnv, DB: undefined });
    assert.equal(response?.status, 503);
    assert.equal((await response?.json()).code, "SHARE_MIGRATION_IN_PROGRESS");

    response = await handleShareLinkRoute(makeRequest({ "Cf-Access-Jwt-Assertion": "invalid.jwt" }), productEnv);
    assert.equal(response?.status, 401);
    assert.equal((await response?.json()).code, "ACCESS_JWT_INVALID");

    response = await handleShareLinkRoute(makeRequest({ "Cf-Access-Jwt-Assertion": await accessToken() }), productEnv);
    assert.equal(response?.status, 200);

    const issued = Math.floor(Date.now() / 1000);
    const serviceToken = await new SignJWT({ type: "app", sub: "", common_name: "runner.example" })
      .setProtectedHeader({ alg: "RS256", kid: httpPublicJwk.kid })
      .setIssuer(HTTP_ISSUER).setAudience(HTTP_AUDIENCE).setIssuedAt(issued).setExpirationTime(issued + 300).sign(httpPrivateKey);
    response = await handleShareLinkRoute(makeRequest({ "Cf-Access-Jwt-Assertion": serviceToken }), productEnv);
    assert.equal(response?.status, 403);
    assert.equal((await response?.json()).code, "ACCESS_ACTOR_FORBIDDEN");
  } finally {
    globalThis.fetch = originalFetch;
    fixture.raw.close();
  }
});

function addViewerShareFixture(db) {
  db.prepare("INSERT INTO manual_revisions(id, workspace_id, manual_id, revision_no, state, title, description, content_version, created_at, updated_at) VALUES ('published', 'workspace', 'manual', 2, 'published', 'Manual', 'Description', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', ?, ?)").run(NOW, NOW);
  db.prepare("UPDATE manuals SET status = 'published', current_published_revision_id = 'published' WHERE id = 'manual'").run();
  db.prepare("INSERT INTO identities(application_id, issuer, subject, status, created_at, updated_at) VALUES ('viewer', 'issuer', 'viewer', 'active', ?, ?)").run(NOW, NOW);
  db.prepare("INSERT INTO profiles(application_id, display_name, locale, timezone, created_at, updated_at) VALUES ('viewer', 'Viewer', 'ja-JP', 'Asia/Tokyo', ?, ?)").run(NOW, NOW);
  db.prepare("INSERT INTO workspace_members(workspace_id, application_id, role, status, joined_at, updated_at) VALUES ('workspace', 'viewer', 'viewer', 'active', ?, ?)").run(NOW, NOW);
}

function insertPublished(db, { linkId = "link", revisionId = "published", tokenHash = "a".repeat(64), sourceVersion = "a".repeat(32), expiresAt = "2026-10-01T00:00:00.000Z" } = {}) {
  db.exec(`INSERT INTO manual_revisions(id, workspace_id, manual_id, revision_no, state, title, description, content_version, created_at, updated_at) VALUES ('${revisionId}', 'workspace', 'manual', 2, 'published', 'Manual', 'Description', 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', '${NOW}', '${NOW}');`);
  db.exec(`UPDATE manuals SET status = 'published', current_published_revision_id = '${revisionId}' WHERE id = 'manual';`);
  db.prepare(`INSERT INTO share_links (id, workspace_id, manual_id, published_revision_id, source_draft_revision_id, source_content_version, token_hash, passcode_salt, passcode_hash, permission, expires_at, created_by, operation_id, created_at, updated_at) VALUES (?, 'workspace', 'manual', ?, 'draft', ?, ?, ?, ?, 'read_only', ?, 'owner', 'operation-00000001', ?, ?)`).run(linkId, revisionId, sourceVersion, tokenHash, "salt-salt-salt-salt-s", "h".repeat(64), expiresAt, NOW, NOW);
}

test("共有secretはcanonicalな256bit base64urlだけを受け付ける", () => {
  const secret = randomSecret(32);
  assert.equal(secret.length, 43);
  assert.equal(validateSecret(secret, 32), secret);
  assert.throws(() => validateSecret(`${secret}A`, 32));
  assert.throws(() => validateSecret(`${secret.slice(0, -1)}_`, 32));
  assert.equal(validatePasscode("あいうえおかきくけこさし"), "あいうえおかきくけこさし");
  assert.throws(() => validatePasscode(`valid-passcode\u0080`), /passcode invalid/u);
  assert.throws(() => validatePasscode("valid-passcode\u001f"), /passcode invalid/u);
});

test("公開snapshotは内容変更・step追加・revoke取消・期限延長を拒否し、state supersededだけを許可する", async () => {
  const db = await database();
  insertPublished(db);
  assert.throws(() => db.prepare("UPDATE manual_revisions SET title = 'changed' WHERE id = 'published'").run(), /published revision is immutable/u);
  assert.throws(() => db.prepare("INSERT INTO manual_steps (id, workspace_id, revision_id, position, type, title, instruction, created_at, updated_at) VALUES ('step', 'workspace', 'published', 0, 'action', 'Step', 'Instruction', ?, ?)").run(NOW, NOW), /published step is immutable/u);
  db.prepare("INSERT INTO share_grants (id, share_link_id, token_hash, grant_hash, workspace_id, manual_id, published_revision_id, expires_at, created_at, updated_at) VALUES ('grant', 'link', ?, ?, 'workspace', 'manual', 'published', ?, ?, ?)").run("a".repeat(64), "b".repeat(64), "2026-09-26T00:10:00.000Z", NOW, NOW);
  assert.throws(() => db.prepare("UPDATE share_grants SET expires_at = '2026-09-26T00:11:00.000Z' WHERE id = 'grant'").run(), /grant expiry cannot be extended/u);
  db.prepare("UPDATE share_grants SET revoked_at = ? WHERE id = 'grant'").run(NOW);
  assert.throws(() => db.prepare("UPDATE share_grants SET revoked_at = NULL WHERE id = 'grant'").run(), /grant revoke cannot be undone/u);
  db.prepare("UPDATE manual_revisions SET state = 'superseded' WHERE id = 'published'").run();
  assert.throws(() => db.prepare("UPDATE share_links SET expires_at = '2027-01-01T00:00:00.000Z' WHERE id = 'link'").run(), /expiry cannot be extended/u);
  db.prepare("UPDATE share_links SET revoked_at = ? WHERE id = 'link'").run(NOW);
  assert.throws(() => db.prepare("INSERT INTO share_grants (id, share_link_id, token_hash, grant_hash, workspace_id, manual_id, published_revision_id, expires_at, created_at, updated_at) VALUES ('grant-2', 'link', ?, ?, 'workspace', 'manual', 'published', ?, ?, ?)").run("a".repeat(64), "c".repeat(64), "2026-09-26T00:10:00.000Z", NOW, NOW), /grant scope or expiry mismatch/u);
  assert.throws(() => db.prepare("UPDATE share_links SET revoked_at = NULL WHERE id = 'link'").run(), /revoke cannot be undone/u);
});

test("共有linkはmanual単位で1本に固定し、source draft CASを外れた発行を拒否する", async () => {
  const db = await database();
  insertPublished(db);
  assert.throws(() => db.prepare(`INSERT INTO share_links (id, workspace_id, manual_id, published_revision_id, source_draft_revision_id, source_content_version, token_hash, passcode_salt, passcode_hash, permission, expires_at, created_by, operation_id, created_at, updated_at) VALUES ('link-2', 'workspace', 'manual', 'published', 'draft', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '${"b".repeat(64)}', 'salt-salt-salt-salt-s', '${"h".repeat(64)}', 'read_only', '2026-10-01T00:00:00.000Z', 'owner', 'operation-00000002', ?, ? )`).run(NOW, NOW), /UNIQUE|constraint/u);
  db.prepare("UPDATE manual_revisions SET content_version = ? WHERE id = 'draft'").run("c".repeat(32));
  assert.throws(() => db.prepare(`INSERT INTO share_links (id, workspace_id, manual_id, published_revision_id, source_draft_revision_id, source_content_version, token_hash, passcode_salt, passcode_hash, permission, expires_at, created_by, operation_id, created_at, updated_at) VALUES ('link-3', 'workspace', 'manual', 'published', 'draft', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '${"c".repeat(64)}', 'salt-salt-salt-salt-s', '${"h".repeat(64)}', 'read_only', '2026-10-01T00:00:00.000Z', 'owner', 'operation-00000003', ?, ? )`).run(NOW, NOW), /share link scope mismatch/u);
});

test("share scope triggerのrole guard除去をmutation testが検出できる", async () => {
  const guarded = await database();
  addViewerShareFixture(guarded);
  const values = ["link-viewer", "workspace", "manual", "published", "draft", "a".repeat(32), "d".repeat(64), "salt-salt-salt-salt-s", "h".repeat(64), "2026-10-01T00:00:00.000Z", "viewer", "operation-viewer-0001", NOW, NOW];
  const insert = "INSERT INTO share_links (id, workspace_id, manual_id, published_revision_id, source_draft_revision_id, source_content_version, token_hash, passcode_salt, passcode_hash, permission, expires_at, created_by, operation_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'read_only', ?, ?, ?, ?, ?)";
  assert.throws(() => guarded.prepare(insert).run(...values), /share link scope mismatch/u);
  guarded.close();
  const mutated = await database({ mutateShareScope: true });
  addViewerShareFixture(mutated);
  assert.doesNotThrow(() => mutated.prepare(insert).run(...values));
  mutated.close();
});

test("share grant expiry guardを除去したmutationは期限延長を通して検出される", async () => {
  const guarded = await database();
  insertPublished(guarded);
  const grantInsert = "INSERT INTO share_grants (id, share_link_id, token_hash, grant_hash, workspace_id, manual_id, published_revision_id, expires_at, created_at, updated_at) VALUES ('grant', 'link', ?, ?, 'workspace', 'manual', 'published', ?, ?, ?)";
  guarded.prepare(grantInsert).run("a".repeat(64), "e".repeat(64), "2026-09-26T00:10:00.000Z", NOW, NOW);
  assert.throws(() => guarded.prepare("UPDATE share_grants SET expires_at = '2026-09-26T00:11:00.000Z' WHERE id = 'grant'").run(), /grant expiry cannot be extended/u);
  guarded.close();
  const mutated = await database({ mutateGrantExpiry: true });
  insertPublished(mutated);
  mutated.prepare(grantInsert).run("a".repeat(64), "e".repeat(64), "2026-09-26T00:10:00.000Z", NOW, NOW);
  assert.doesNotThrow(() => mutated.prepare("UPDATE share_grants SET expires_at = '2026-09-26T00:11:00.000Z' WHERE id = 'grant'").run());
  mutated.close();
});

// An inventory covers issued snapshots in a selected workspace, including
// manuals that cannot be reached from the personal library's first 200 rows.
function addIssuedManual(raw, index, workspace = HTTP_WORKSPACE, by = HTTP_OWNER) {
  const key = kind => `c000000${kind}-0000-4000-8000-${String(index).padStart(12, "0")}`;
  const [manual, draft, published, link] = [1, 2, 3, 4].map(key);
  raw.prepare(`INSERT INTO manuals(id, workspace_id, title, status, current_draft_revision_id, created_by, created_at, updated_at)
    VALUES (?, ?, '新版 TSM_100%', 'draft', ?, ?, ?, ?)`).run(manual, workspace, draft, by, NOW, NOW);
  const revision = raw.prepare(`INSERT INTO manual_revisions(id, workspace_id, manual_id, revision_no, state, title, description, content_version, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?)`);
  revision.run(draft, workspace, manual, 1, "draft", "新版 TSM_100%", "a".repeat(32), NOW, NOW);
  revision.run(published, workspace, manual, 2, "superseded", "旧版の予約", "b".repeat(32), NOW, NOW);
  raw.prepare("UPDATE manual_revisions SET state = 'published' WHERE id = ?").run(published);
  raw.prepare("UPDATE manuals SET status = 'published', current_published_revision_id = ? WHERE id = ?").run(published, manual);
  raw.prepare(`INSERT INTO share_links(id, workspace_id, manual_id, published_revision_id, source_draft_revision_id, source_content_version, token_hash,
    passcode_salt, passcode_hash, permission, expires_at, created_by, operation_id, created_at, updated_at)
    SELECT ?, ?, ?, ?, ?, source_content_version, ?, passcode_salt, passcode_hash, permission, ?, ?, ?, ?, ? FROM share_links WHERE id = ?`)
    .run(link, workspace, manual, published, draft, index.toString(16).padStart(64, "0"), "2026-09-27T00:00:00.000Z", by, "tsm-issue-intent-" + index, NOW, NOW, HTTP_LINK);
  return { manual, link };
}

test("配布リンクを発行時・現在の題名か控え番号で探し、同時刻・改題・異動・201冊超でも選択先だけを停止できる", async () => {
  const { raw } = await httpFixture();
  const previous = globalThis.fetch;
  globalThis.fetch = async url => { assert.equal(String(url), HTTP_JWKS_URL); return Response.json({ keys: [httpPublicJwk] }); };
  const env = { APP_ENV: "staging", APP_BASE_URL: HTTP_BASE_URL, ACCESS_ISSUER: HTTP_ISSUER, ACCESS_AUDIENCE: HTTP_AUDIENCE,
    ACCESS_JWKS_URL: HTTP_JWKS_URL, DB: new HttpD1(raw) };
  const base = "/api/workspaces/" + HTTP_WORKSPACE;
  const path = base + "/share-links/search";
  const management = base + "/manuals/" + HTTP_MANUAL + "/share-links";
  const other = "d0000000-0000-4000-8000-000000000008";
  const as = async (route, { method = "POST", body = {}, subject = "http-admin", expected = HTTP_ADMIN, origin = HTTP_BASE_URL } = {}) => {
    const headers = new Headers({ origin, "content-type": "application/json" });
    if (subject) headers.set("Cf-Access-Jwt-Assertion", await accessToken(subject));
    if (expected) headers.set("X-Expected-User-Id", expected);
    return handleShareLinkRoute(new Request(HTTP_BASE_URL + route, { method, headers, body: method === "GET" ? undefined : JSON.stringify(body) }), env);
  };
  const list = async body => {
    const res = await as(path, { body });
    assert.equal(res.status, 200, await res.clone().text());
    assert.match(res.headers.get("cache-control"), /no-store/u);
    return res.json();
  };
  try {
    raw.prepare(`INSERT INTO workspaces(id,name,slug,workspace_kind,status,created_by,created_at,updated_at)
      VALUES (?, '別の所属先', 'tsmother', 'standard','active',?,?,?)`).run(other, HTTP_OTHER_OWNER, NOW, NOW);
    raw.prepare(`INSERT INTO workspace_members(workspace_id,application_id,role,status,joined_at,updated_at)
      VALUES (?,?,'owner','active',?,?)`).run(other, HTTP_OTHER_OWNER, NOW, NOW);
    const foreign = addIssuedManual(raw, 301, other, HTTP_OTHER_OWNER);
    const own = addIssuedManual(raw, 201, HTTP_WORKSPACE, HTTP_ADMIN);
    const entries = Array.from({ length: 200 }, (_, i) => addIssuedManual(raw, i + 1));
    const links = [HTTP_LINK, own.link, ...entries.map(e => e.link).reverse()];
    const found = [];
    let after;
    do {
      const page = await list({ after });
      assert.equal(page.workspaceId, HTTP_WORKSPACE);
      assert.equal(page.scope, "workspace");
      assert.ok(page.items.length > 0 && page.items.length <= 20);
      for (const item of page.items) {
        assert.deepEqual(Object.keys(item).sort(), ["createdAt","currentTitle","expiresAt","issuedTitle","manualId","shareLinkId"]);
        found.push(item.shareLinkId);
      }
      assert.ok(found.length <= links.length);
      after = page.next;
    } while (after);
    assert.deepEqual(found, links);
    assert.ok(!found.includes(foreign.link));
    const original = (await list({ query: " 旧版 " })).items[0];
    assert.equal(original.shareLinkId, own.link);
    assert.equal(original.issuedTitle, "旧版の予約");
    assert.equal(original.currentTitle, "新版 TSM_100%");
    for (const query of ["tsm_100%", "%", "新", "_"]) assert.deepEqual((await list({ query })).items[0], original);
    // The full control number always takes precedence over a coincidental
    // copy of that number in another title.
    raw.prepare("UPDATE manual_revisions SET title = ? WHERE manual_id = ? AND state = 'draft'")
      .run("予約の控え " + own.link, entries[0].manual);
    assert.deepEqual((await list({ query: own.link.toUpperCase() })).items, [original]);
    raw.prepare("UPDATE manuals SET status = 'archived', archived_at = ? WHERE id = ?").run(NOW, entries[0].manual);
    assert.deepEqual((await list({ query: entries[0].link })).items, []);
    const archivedPath = base + "/manuals/" + entries[0].manual + "/share-links";
    assert.equal((await as(archivedPath, { method: "GET" })).status, 403);
    assert.equal((await as(archivedPath, { method: "DELETE", body: { shareLinkId: entries[0].link } })).status, 403);
    assert.equal(raw.prepare("SELECT revoked_at FROM share_links WHERE id = ?").get(entries[0].link).revoked_at, null);
    assert.deepEqual((await list({ query: "不一致" })).items, []);
    assert.equal((await as(path.replace(HTTP_WORKSPACE, other))).status, 403);
    assert.equal((await as(path, { method: "GET" })).status, 405);
    assert.equal((await as(path, { origin: "https://other.invalid" })).status, 403);
    assert.equal((await as(path, { subject: "" })).status, 401);
    for (const body of [{ token: "x" }, { query: 1 }, { query: "a".repeat(201) }, { query: "\n" }, { after: null },
      { after: { createdAt: NOW, shareLinkId: "wrong" } }, { after: { createdAt: "wrong", shareLinkId: HTTP_LINK } }]) {
      assert.equal((await as(path, { body })).status, 400);
    }
    for (const expected of ["", HTTP_OWNER]) assert.equal((await as(path, { expected })).status, 403);
    for (const method of ["GET","POST","DELETE"]) {
      assert.equal((await as(management, { method, body: { shareLinkId: HTTP_LINK }, expected: HTTP_OWNER })).status, 403);
    }
    const meta = (await (await as(management, { method: "GET" })).json()).share;
    assert.equal(meta.issuedTitle, "公開snapshot");
    assert.equal(meta.createdAt, NOW);
    const change = raw.prepare("UPDATE workspace_members SET role = ? WHERE workspace_id = ? AND application_id = ?");
    change.run("viewer", HTTP_WORKSPACE, HTTP_OWNER);
    assert.deepEqual((await list({ query: HTTP_LINK })).items.map(s => s.shareLinkId), [HTTP_LINK]);
    change.run("editor", HTTP_WORKSPACE, HTTP_ADMIN);
    const mine = await list({});
    assert.equal(mine.scope, "mine");
    assert.deepEqual(mine.items, [original]);
    assert.equal((await (await as(management, { method: "GET" })).json()).share, null);
    assert.equal((await as(management, { method: "DELETE", body: { shareLinkId: HTTP_LINK } })).status, 409);
    const ownPath = base + "/manuals/" + own.manual + "/share-links";
    const stopped = await as(ownPath, { method: "DELETE", body: { shareLinkId: own.link } });
    assert.deepEqual(await stopped.json(), { revoked: true, shareLinkId: own.link });
    assert.deepEqual((await list({})).items, []);
    change.run("viewer", HTTP_WORKSPACE, HTTP_ADMIN);
    assert.equal((await as(path)).status, 403);
    change.run("admin", HTTP_WORKSPACE, HTTP_ADMIN);
    assert.deepEqual((await list({ query: own.link })).items, []);
    raw.prepare("UPDATE workspace_members SET status = 'removed' WHERE workspace_id = ? AND application_id = ?").run(HTTP_WORKSPACE, HTTP_ADMIN);
    assert.equal((await as(path)).status, 403);
  } finally { globalThis.fetch = previous; raw.close(); }
});

test("HTTP共有viewerはresolve→contentを通し、draft編集後もsnapshotを維持し、停止後はgrantを拒否する", async () => {
  const fixture = await httpFixture();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => { assert.equal(String(url), HTTP_JWKS_URL); return Response.json({ keys: [httpPublicJwk] }); };
  const env = { APP_ENV: "staging", APP_BASE_URL: HTTP_BASE_URL, ACCESS_ISSUER: HTTP_ISSUER, ACCESS_AUDIENCE: HTTP_AUDIENCE, ACCESS_JWKS_URL: HTTP_JWKS_URL, DB: new HttpD1(fixture.raw), MANUAL_ASSETS: { get: async (key) => key === `manual/${HTTP_ASSET}` ? { body: new Uint8Array([137]), size: 1 } : null }, SHARE_AUTH_RATE_LIMITER: { limit: async () => ({ success: true }) } };
  const appEnv = { ...env, ASSETS: { fetch: async (assetRequest) => {
    const path = new URL(assetRequest.url).pathname;
    const filename = path === "/assets/meccha-manual-logo-mark.png" ? "meccha-manual-logo-mark.png" : path === "/assets/meccha-manual-mascot-me-clear-eyes.png" ? "meccha-manual-mascot-me-clear-eyes.png" : null;
    if (!filename) return new Response("Not Found", { status: 404 });
    return new Response(await readFile(new URL(`../apps/worker/brand-assets/assets/${filename}`, import.meta.url)), { headers: { "content-type": "image/png" } });
  } } };
  const appRequest = async (path, { method = "GET", body, headers = {} } = {}) => {
    const requestHeaders = new Headers({ origin: HTTP_BASE_URL, ...headers });
    if (body !== undefined) { requestHeaders.set("content-type", "application/json"); body = JSON.stringify(body); }
    return worker.fetch(new Request(`${HTTP_BASE_URL}${path}`, { method, headers: requestHeaders, body }), appEnv, {});
  };
  const request = async (path, { method = "GET", body, token, grant, authenticated = false, subject = "http-owner", receipt, expected } = {}) => {
    const headers = new Headers({ origin: HTTP_BASE_URL });
    if (receipt) headers.set("X-Share-Check-Id", receipt);
    if (expected) headers.set("X-Expected-User-Id", expected);
    if (token) headers.set("x-share-token", token);
    if (grant) headers.set("x-share-grant", grant);
    if (authenticated) headers.set("Cf-Access-Jwt-Assertion", await accessToken(subject));
    if (body !== undefined) { headers.set("content-type", "application/json"); body = JSON.stringify(body); }
    return handleShareLinkRoute(new Request(`${HTTP_BASE_URL}${path}`, { method, headers, body }), env);
  };
  try {
    const viewer = await request("/s/");
    assert.equal(viewer?.status, 200);
    assert.match(await viewer.text(), /id="share-viewer"/u);
    const viewerScript = await request("/s/assets/share.js");
    assert.equal(viewerScript.status, 200);
    const readerSource = await viewerScript.text();
    assert.match(readerSource, /function attachPractice\(/u);
    assert.doesNotThrow(() => new Function(readerSource), "配布時の閲覧・練習用コードをまとめて構文検査する");
    const viewerCss = await request("/s/assets/share.css");
    assert.match(await viewerCss.text(), /#share-auth\[hidden\].*display:none/u);
    const legacyCookieAppEnv = {
      ...appEnv,
      SUPABASE_URL: "https://supabase.example.test",
      SUPABASE_ANON_KEY: "synthetic-anon-key"
    };
    const legacyViewer = await worker.fetch(new Request(`${HTTP_BASE_URL}/s/`, {
      headers: { cookie: "__Host-mm_access=legacy-access; __Host-mm_refresh=legacy-refresh" }
    }), legacyCookieAppEnv, {});
    assert.equal(legacyViewer.status, 200, "public share viewer remains available with a legacy cookie");
    assert.match(await legacyViewer.text(), /id="share-viewer"/u);
    const legacyViewerCss = await worker.fetch(new Request(`${HTTP_BASE_URL}/s/assets/share.css`, {
      headers: { cookie: "__Host-mm_access=legacy-access" }
    }), legacyCookieAppEnv, {});
    assert.equal(legacyViewerCss.status, 200, "public share assets remain available with a legacy cookie");
    const legacyPublicRequest = async (path, { method = "GET", body, token, grant } = {}) => {
      const headers = new Headers({ origin: HTTP_BASE_URL, cookie: "__Host-mm_access=legacy-access; __Host-mm_refresh=legacy-refresh" });
      if (token) headers.set("x-share-token", token);
      if (grant) headers.set("x-share-grant", grant);
      if (body !== undefined) {
        headers.set("content-type", "application/json");
        body = JSON.stringify(body);
      }
      return worker.fetch(new Request(`${HTTP_BASE_URL}${path}`, { method, headers, body }), legacyCookieAppEnv, {});
    };
    const legacyResolve = await legacyPublicRequest("/s/api/resolve", { method: "POST", body: { passcode: fixture.passcode }, token: fixture.token });
    assert.equal(legacyResolve.status, 200, "public share resolve remains available with a legacy cookie");
    const legacyGrant = (await legacyResolve.json()).grant;
    const legacyContent = await legacyPublicRequest("/s/api/content", { method: "POST", grant: legacyGrant });
    assert.equal(legacyContent.status, 200, "public share content remains available with a legacy cookie");
    const legacyAsset = await legacyPublicRequest(`/s/api/assets/${HTTP_ASSET}`, { grant: legacyGrant });
    assert.equal(legacyAsset.status, 200, "public share assets API remains available with a legacy cookie");
    for (const path of ["/s/assets/brand/logo.png", "/s/assets/brand/mascot.png"]) {
      const brand = await appRequest(path);
      assert.equal(brand.status, 200);
      assert.equal(brand.headers.get("content-type"), "image/png");
      assert.ok((await brand.arrayBuffer()).byteLength > 0);
    }
    assert.equal((await appRequest("/s/assets/brand/unknown.png")).status, 404);
    const resolve = await request("/s/api/resolve", { method: "POST", body: { passcode: fixture.passcode }, token: fixture.token });
    assert.equal(resolve?.status, 200);
    const resolved = await resolve.json();
    assert.match(resolved.grant, /^[A-Za-z0-9_-]{43}$/u);
    const wrong = await request("/s/api/resolve", { method: "POST", body: { passcode: "wrong-passcode" }, token: fixture.token });
    const unknown = await request("/s/api/resolve", { method: "POST", body: { passcode: fixture.passcode }, token: randomSecret(32) });
    assert.equal(wrong?.status, 401);
    assert.equal(unknown?.status, 401);
    assert.deepEqual(await wrong.json(), await unknown.json());
    const savedLimiter = env.SHARE_AUTH_RATE_LIMITER;
    env.SHARE_AUTH_RATE_LIMITER = undefined;
    assert.equal((await request("/s/api/resolve", { method: "POST", body: { passcode: fixture.passcode }, token: fixture.token }))?.status, 503);
    env.SHARE_AUTH_RATE_LIMITER = { limit: async () => ({ success: false }) };
    assert.equal((await request("/s/api/resolve", { method: "POST", body: { passcode: fixture.passcode }, token: fixture.token }))?.status, 429);
    env.SHARE_AUTH_RATE_LIMITER = savedLimiter;
    const content = await request("/s/api/content", { method: "POST", grant: resolved.grant });
    assert.equal(content?.status, 200);
    const payload = await content.json();
    assert.equal(payload.title, "公開snapshot");
    assert.equal(payload.steps[0].assetId, HTTP_ASSET);
    const asset = await request(`/s/api/assets/${HTTP_ASSET}`, { grant: resolved.grant });
    assert.equal(asset?.status, 200);
    assert.deepEqual([...new Uint8Array(await asset.arrayBuffer())], [137]);
    assert.equal((await appRequest(`/s/api/assets/${HTTP_ASSET}`)).status, 401);
    assert.equal((await request("/s/api/assets/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaad", { grant: resolved.grant }))?.status, 404);
    assert.equal((await request("/api/workspaces/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/manuals/cccccccc-cccc-4ccc-8ccc-cccccccccccc/share-links", { authenticated: true, subject: "http-admin" }))?.status, 403);
    fixture.raw.prepare("UPDATE manual_revisions SET title = '編集中の下書き' WHERE id = ?").run(HTTP_DRAFT);
    const contentAfterDraftEdit = await request("/s/api/content", { method: "POST", grant: resolved.grant });
    assert.equal((await contentAfterDraftEdit.json()).title, "公開snapshot");
    fixture.raw.prepare("UPDATE workspace_members SET role = 'viewer' WHERE workspace_id = ? AND application_id = ?").run(HTTP_WORKSPACE, HTTP_OWNER);
    const membershipDenied = await request("/s/api/content", { method: "POST", grant: resolved.grant });
    assert.equal(membershipDenied?.status, 401);
    assert.equal((await request(`/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}/share-links`, { authenticated: true }))?.status, 403);
    assert.equal((await request(`/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}/share-links`, { method: "DELETE", body: { shareLinkId: HTTP_LINK }, authenticated: true }))?.status, 403);
    const adminMetadata = await request(`/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}/share-links`, { authenticated: true, subject: "http-admin" });
    assert.equal(adminMetadata?.status, 200);
    assert.equal((await adminMetadata.json()).share.shareLinkId, HTTP_LINK);
    env.DB.beforeMutation = () => {
      fixture.raw.prepare("UPDATE workspace_members SET role = 'viewer' WHERE workspace_id = ? AND application_id = ?").run(HTTP_WORKSPACE, HTTP_ADMIN);
      env.DB.beforeMutation = null;
    };
    const revokePermissionRaced = await request(`/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}/share-links`, { method: "DELETE", body: { shareLinkId: HTTP_LINK }, authenticated: true, subject: "http-admin" });
    assert.equal(revokePermissionRaced?.status, 403, await revokePermissionRaced?.clone().text());
    assert.equal(fixture.raw.prepare("SELECT revoked_at FROM share_links WHERE id = ?").get(HTTP_LINK).revoked_at, null);
    fixture.raw.prepare("UPDATE workspace_members SET role = 'admin' WHERE workspace_id = ? AND application_id = ?").run(HTTP_WORKSPACE, HTTP_ADMIN);
    const stopped = await request(`/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}/share-links`, { method: "DELETE", body: { shareLinkId: HTTP_LINK }, authenticated: true, subject: "http-admin" });
    assert.equal(stopped?.status, 200, await stopped?.clone().text());
    const denied = await request("/s/api/content", { method: "POST", grant: resolved.grant });
    assert.equal(denied?.status, 401);
    assert.equal((await denied.json()).code, "SHARE_UNAVAILABLE");
    assert.equal((await request("/s/api/unknown")).status, 404);
    const reissueToken = randomSecret(32);
    const reissueExpiry = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    const missingExpiry = await request(`/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}/share-links`, { method: "POST", authenticated: true, subject: "http-admin", body: { confirmed: true, operationId: "http-share-operation-expiry", token: randomSecret(32), passcode: "reissue-passcode", expectedDraftRevisionId: HTTP_DRAFT, expectedContentVersion: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" } });
    assert.equal(missingExpiry?.status, 400);
    env.DB.beforeBatch = () => fixture.raw.prepare("UPDATE manual_revisions SET content_version = ? WHERE id = ?").run("cccccccccccccccccccccccccccccccc", HTTP_DRAFT);
    const raced = await request(`/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}/share-links`, { method: "POST", authenticated: true, subject: "http-admin", body: { confirmed: true, operationId: "http-share-operation-race", token: reissueToken, passcode: "reissue-passcode", expiresAt: reissueExpiry, expectedDraftRevisionId: HTTP_DRAFT, expectedContentVersion: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" } });
    assert.equal(raced?.status, 409);
    assert.equal(Number(fixture.raw.prepare("SELECT count(*) AS n FROM manual_revisions").get().n), 2);
    assert.equal(Number(fixture.raw.prepare("SELECT count(*) AS n FROM share_links").get().n), 1);
    env.DB.beforeBatch = null;
    fixture.raw.prepare("UPDATE manual_revisions SET content_version = ? WHERE id = ?").run("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", HTTP_DRAFT);
    env.DB.beforeBatch = () => fixture.raw.prepare("UPDATE workspace_members SET status = 'invited' WHERE workspace_id = ? AND application_id = ?").run(HTTP_WORKSPACE, HTTP_ADMIN);
    const permissionRaced = await request(`/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}/share-links`, { method: "POST", authenticated: true, subject: "http-admin", body: { confirmed: true, operationId: "http-share-operation-permission-race", token: randomSecret(32), passcode: "reissue-passcode", expiresAt: reissueExpiry, expectedDraftRevisionId: HTTP_DRAFT, expectedContentVersion: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" } });
    assert.equal(permissionRaced?.status, 409);
    assert.equal(Number(fixture.raw.prepare("SELECT count(*) AS n FROM manual_revisions").get().n), 2);
    fixture.raw.prepare("UPDATE workspace_members SET status = 'active' WHERE workspace_id = ? AND application_id = ?").run(HTTP_WORKSPACE, HTTP_ADMIN);
    env.DB.beforeBatch = null;
    const created = await request(`/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}/share-links`, { method: "POST", authenticated: true, subject: "http-admin", body: { confirmed: true, operationId: "http-share-operation-0002", token: reissueToken, passcode: "reissue-passcode", expiresAt: reissueExpiry, expectedDraftRevisionId: HTTP_DRAFT, expectedContentVersion: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" } });
    assert.equal(created?.status, 200, await created?.clone().text());
    const currentId = (await created.json()).shareLinkId;
    assert.ok(currentId && currentId !== HTTP_LINK);
    // Two issuances in the same millisecond still have exactly one unrevoked link.
    fixture.raw.prepare("UPDATE share_links SET created_at = (SELECT created_at FROM share_links WHERE id = ?) WHERE id = ?").run(currentId, HTTP_LINK);
    const activeMetadata = async () => {
      const response = await request(`/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}/share-links`, { authenticated:true, subject:"http-admin" });
      assert.equal(response.status, 200);
      return (await response.json()).share;
    };
    assert.equal((await activeMetadata()).shareLinkId, currentId);
    const verify = (receipt, expected = HTTP_ADMIN, subject = "http-admin") =>
      request(`/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}/share-links`,
        { authenticated: true, subject, receipt, expected });
    assert.equal((await verify(HTTP_LINK, null)).status, 403);
    assert.equal((await verify(HTTP_LINK, HTTP_MANUAL)).status, 403);
    assert.equal((await verify("invalid")).status, 400);
    assert.equal((await (await verify(HTTP_LINK)).json()).share.shareLinkId, currentId,
      "同じ原稿に新しい未停止の番号があればそれを優先する");
    const retry = await request(`/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}/share-links`, { method: "POST", authenticated: true, subject: "http-admin", body: { confirmed: true, operationId: "http-share-operation-0002", token: reissueToken, passcode: "reissue-passcode", expiresAt: reissueExpiry, expectedDraftRevisionId: HTTP_DRAFT, expectedContentVersion: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" } });
    assert.equal(retry?.status, 200);
    assert.equal((await retry.json()).reused, true);
    const altered = await request(`/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}/share-links`, { method: "POST", authenticated: true, subject: "http-admin", body: { confirmed: true, operationId: "http-share-operation-0002", token: randomSecret(32), passcode: "reissue-passcode", expiresAt: reissueExpiry, expectedDraftRevisionId: HTTP_DRAFT, expectedContentVersion: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" } });
    assert.equal(altered?.status, 409);
    const reissued = await request("/s/api/resolve", { method: "POST", body: { passcode: "reissue-passcode" }, token: reissueToken });
    assert.equal(reissued?.status, 200, await reissued?.clone().text());
    const reissuedPayload = await reissued.json();
    const oldRevoke = await request(`/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}/share-links`, { method: "DELETE", body: { shareLinkId: HTTP_LINK }, authenticated: true, subject: "http-admin" });
    assert.equal(oldRevoke?.status, 200);
    assert.equal((await oldRevoke.json()).revoked, false);
    assert.equal((await request("/s/api/content", { method: "POST", grant: reissuedPayload.grant }))?.status, 200);
    fixture.raw.prepare("UPDATE share_grants SET expires_at = ? WHERE grant_hash = (SELECT grant_hash FROM share_grants ORDER BY created_at DESC LIMIT 1)").run(new Date(Date.now() - 1000).toISOString());
    assert.equal((await request("/s/api/content", { method: "POST", grant: reissuedPayload.grant }))?.status, 401);
    fixture.raw.prepare("UPDATE share_links SET expires_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), currentId);
    assert.equal((await activeMetadata()).shareLinkId, currentId, "期限を過ぎた未停止のリンクを停止できる");
    assert.equal((await request("/s/api/resolve", { method: "POST", body: { passcode: "reissue-passcode" }, token: reissueToken }))?.status, 401);
    env.DB.failAt = 2;
    const failedToken = randomSecret(32);
    const failed = await request(`/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}/share-links`, { method: "POST", authenticated: true, subject: "http-admin", body: { confirmed: true, operationId: "http-share-operation-0003", token: failedToken, passcode: "failed-passcode", expiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(), expectedDraftRevisionId: HTTP_DRAFT, expectedContentVersion: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" } });
    assert.equal(failed?.status, 409);
    assert.equal(Number(fixture.raw.prepare("SELECT count(*) AS n FROM manual_revisions").get().n), 3);
    assert.equal(Number(fixture.raw.prepare("SELECT count(*) AS n FROM share_links").get().n), 2);
    fixture.raw.prepare("UPDATE share_links SET revoked_at = ? WHERE id = ?").run(new Date().toISOString(), currentId);
    for (const receipt of [HTTP_LINK, currentId]) {
      const checked = (await (await verify(receipt)).json()).share;
      assert.equal(checked.shareLinkId, receipt, "同時に別の番号が停止されても指定した控えを確認できる");
      assert.ok(checked.revokedAt);
    }
    assert.deepEqual(await (await verify(HTTP_MANUAL)).json(), { share: null });
    fixture.raw.prepare("UPDATE workspace_members SET role = 'viewer' WHERE application_id = ?").run(HTTP_ADMIN);
    assert.equal((await verify(HTTP_LINK)).status, 403);
  } finally { globalThis.fetch = originalFetch; fixture.raw.close(); }
});

test("published branding copies the saved version, pins its private logo and never follows later team changes", async () => {
  const fixture = await httpFixture();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ keys: [httpPublicJwk] });
  const database = new HttpD1(fixture.raw);
  const logoId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const otherLogoId = "ffffffff-ffff-4fff-8fff-ffffffffffff";
  const versionId = "12121212-1212-4212-8212-121212121212";
  const laterVersionId = "13131313-1313-4313-8313-131313131313";
  const env = { APP_ENV: "staging", APP_BASE_URL: HTTP_BASE_URL, ACCESS_ISSUER: HTTP_ISSUER, ACCESS_AUDIENCE: HTTP_AUDIENCE, ACCESS_JWKS_URL: HTTP_JWKS_URL, DB: database,
    MANUAL_ASSETS: { get: async (key) => ({ body: new Uint8Array([137, key.endsWith(logoId) ? 1 : 2]) }) }, SHARE_AUTH_RATE_LIMITER: { limit: async () => ({ success: true }) } };
  async function send(path, { method = "GET", body, authenticated = false, grant, token } = {}) {
    const headers = new Headers({ origin: HTTP_BASE_URL });
    if (authenticated) headers.set("Cf-Access-Jwt-Assertion", await accessToken());
    if (grant) headers.set("x-share-grant", grant);
    if (token) headers.set("x-share-token", token);
    if (body !== undefined) { headers.set("content-type", "application/json"); body = JSON.stringify(body); }
    return handleShareLinkRoute(new Request(`${HTTP_BASE_URL}${path}`, { method, headers, body }), env);
  }
  try {
    for (const logo of [logoId, otherLogoId]) fixture.raw.prepare("INSERT INTO workspace_brand_logos(id,workspace_id,actor_application_id,operation_id,object_key,content_type,byte_length,width,height,sha256,status,created_at) VALUES (?,?,?,? ,?,'image/png',2,1,1,?,'reserved',?)")
      .run(logo, HTTP_WORKSPACE, HTTP_OWNER, `brand-test-${logo}`, `logo/${logo}`, "a".repeat(64), NOW);
    fixture.raw.prepare("UPDATE workspace_brand_logos SET status = 'ready' WHERE workspace_id = ?").run(HTTP_WORKSPACE);
    fixture.raw.prepare("INSERT INTO workspace_branding_versions(id,workspace_id,theme_color,foreground_color,logo_id,created_by,created_at) VALUES (?,?,'#ffff00','#000000',?,?,?)")
      .run(versionId, HTTP_WORKSPACE, logoId, HTTP_OWNER, NOW);
    fixture.raw.prepare("INSERT INTO workspace_branding(workspace_id,version_id) VALUES (?,?)").run(HTTP_WORKSPACE, versionId);
    fixture.raw.prepare("UPDATE manual_revisions SET branding_version_id = ? WHERE id = ?").run(versionId, HTTP_DRAFT);
    const path = `/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}/share-links`;
    assert.equal((await send(path, { method: "DELETE", authenticated: true, body: { shareLinkId: HTTP_LINK } })).status, 200);
    const token = randomSecret(32); const passcode = "brand-share-passcode";
    const created = await send(path, { method: "POST", authenticated: true, body: { confirmed: true, operationId: "branding-share-operation-0001", token, passcode, expiresAt: new Date(Date.now() + 86400000).toISOString(), expectedDraftRevisionId: HTTP_DRAFT, expectedContentVersion: "a".repeat(32) } });
    assert.equal(created.status, 200, await created.clone().text());
    const resolved = await send("/s/api/resolve", { method: "POST", token, body: { passcode } });
    const grant = (await resolved.json()).grant;
    const content = await send("/s/api/content", { method: "POST", grant });
    const payload = await content.json();
    assert.equal(payload.branding.versionId, versionId);
    assert.equal(payload.branding.logoUrl, `/s/api/logos/${logoId}`);
    assert.equal((await send(payload.branding.logoUrl, { grant })).status, 200);
    assert.equal((await send(`/s/api/logos/${otherLogoId}`, { grant })).status, 404, "another logo in the same workspace is not shared");
    assert.equal((await send(payload.branding.logoUrl)).status, 401);
    fixture.raw.prepare("INSERT INTO workspace_branding_versions(id,workspace_id,theme_color,foreground_color,logo_id,created_by,created_at) VALUES (?,?,'#000000','#ffffff',?,?,?)")
      .run(laterVersionId, HTTP_WORKSPACE, otherLogoId, HTTP_OWNER, NOW);
    fixture.raw.prepare("UPDATE workspace_branding SET version_id = ? WHERE workspace_id = ?").run(laterVersionId, HTTP_WORKSPACE);
    fixture.raw.prepare("UPDATE manual_revisions SET branding_version_id = ? WHERE id = ?").run(laterVersionId, HTTP_DRAFT);
    const after = await (await send("/s/api/content", { method: "POST", grant })).json();
    assert.deepEqual(after.branding, payload.branding);
    const published = fixture.raw.prepare("SELECT current_published_revision_id AS id FROM manuals WHERE id = ?").get(HTTP_MANUAL);
    assert.throws(() => fixture.raw.prepare("UPDATE manual_revisions SET branding_version_id = ? WHERE id = ?").run(laterVersionId, published.id), /scope/);
    const currentLink = fixture.raw.prepare("SELECT id FROM share_links WHERE revoked_at IS NULL").get();
    assert.equal((await send(path, { method: "DELETE", authenticated: true, body: { shareLinkId: currentLink.id } })).status, 200);
    assert.equal((await send(payload.branding.logoUrl, { grant })).status, 401, "revoking the share also revokes the logo");
  } finally { globalThis.fetch = originalFetch; fixture.raw.close(); }
});

test("local manual branding, edited safe base and editable annotations publish together as an immutable snapshot", async () => {
  const fixture = await httpFixture(); const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ keys: [httpPublicJwk] });
  const objects = new Map();
  const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));
  const r2 = {
    async put(key, bytes, options) { if (!objects.has(key)) objects.set(key, { bytes: bytes.slice(), size: bytes.length, httpMetadata: options.httpMetadata, customMetadata: options.customMetadata }); return {}; },
    async head(key) { return objects.get(key) ?? null; },
    async get(key) { const object = objects.get(key); return object ? { ...object, body: new Response(object.bytes).body } : null; }
  };
  const env = { APP_ENV: "staging", APP_BASE_URL: HTTP_BASE_URL, ACCESS_ISSUER: HTTP_ISSUER, ACCESS_AUDIENCE: HTTP_AUDIENCE, ACCESS_JWKS_URL: HTTP_JWKS_URL, DB: new HttpD1(fixture.raw), MANUAL_ASSETS: r2, SHARE_AUTH_RATE_LIMITER: { limit: async () => ({ success: true }) } };
  async function send(path, { method = "GET", body, headers = {}, authenticated = true } = {}) {
    const requestHeaders = new Headers({ origin: HTTP_BASE_URL, ...headers });
    if (authenticated) requestHeaders.set("Cf-Access-Jwt-Assertion", await accessToken());
    if (body !== undefined && !(body instanceof Uint8Array)) { requestHeaders.set("content-type", "application/json"); body = JSON.stringify(body); }
    const request = new Request(`${HTTP_BASE_URL}${path}`, { method, headers: requestHeaders, body });
    return path.startsWith("/s/") || path.endsWith("/share-links") ? handleShareLinkRoute(request, env) : handleCloudManualRoute(request, env);
  }
  try {
    const path = `/api/workspaces/${HTTP_WORKSPACE}/manuals/${HTTP_MANUAL}`;
    const operationId = "local-brand-then-publish-0001";
    const intentResponse = await send("/api/onboarding/claim-intents", { method: "POST", body: { operationId, assetCount: 0, target: { workspaceId: HTTP_WORKSPACE, manualId: HTTP_MANUAL, revisionId: HTTP_DRAFT, expectedUpdatedAt: NOW } } });
    assert.equal(intentResponse.status, 201, await intentResponse.clone().text());
    const intent = await intentResponse.json();
    const logoResponse = await send(`/api/onboarding/claim-intents/${intent.claimIntentId}/branding/logo`, { method: "PUT", body: png, headers: { "content-type": "image/png", "content-length": String(png.length), "x-asset-byte-length": String(png.length), "x-asset-sha256": await sha256Hex(png), "x-claim-operation-id": operationId } });
    assert.equal(logoResponse.status, 200, await logoResponse.clone().text());
    const logo = await logoResponse.json();
    const claimed = await send(`/api/onboarding/claims/${intent.claimIntentId}`, { method: "POST", body: { operationId, assets: [], manual: { title: "ローカル書式を維持", description: "", steps: [], branding: { themeColor: "#a14eba", logoId: logo.logoId } } } });
    assert.equal(claimed.status, 200, await claimed.clone().text());
    const branded = await (await send(path)).json();
    assert.equal(branded.branding.themeColor, "#a14eba");
    const baseUpdatedAt = branded.draft.updatedAt;
    const uploadedResponse = await send(`${path}/draft/assets/edited-annotation-operation-0001`, { method: "PUT", body: png, headers: { "content-type": "image/png", "content-length": String(png.length), "x-asset-byte-length": String(png.length), "x-asset-sha256": await sha256Hex(png), "x-draft-revision-id": HTTP_DRAFT, "x-draft-updated-at": baseUpdatedAt } });
    assert.equal(uploadedResponse.status, 200, await uploadedResponse.clone().text());
    const uploaded = await uploadedResponse.json();
    const annotations = [{ id: "editable-arrow", type: "arrow", x1: .1, y1: .1, x2: .8, y2: .8, color: "#a14eba", strokeWidth: 4 }];
    const steps = [{ id: null, type: "action", title: "安全な画像を確認", instruction: "矢印の位置を確認", actionType: null, targetText: null, url: null, assetId: uploaded.assetId, annotations }];
    assert.equal((await send(`${path}/draft`, { method: "PATCH", body: { title: "注釈付き手順書", description: "", expectedUpdatedAt: baseUpdatedAt, steps } })).status, 200);
    const detail = await (await send(path)).json();
    assert.deepEqual(detail.steps[0].annotations, annotations);
    assert.equal((await send(`${path}/share-links`, { method: "DELETE", body: { shareLinkId: HTTP_LINK } })).status, 200);
    const token = randomSecret(32); const passcode = "annotation-share-passcode";
    const shared = await send(`${path}/share-links`, { method: "POST", body: { confirmed: true, operationId: "annotation-share-operation-0001", token, passcode, expiresAt: new Date(Date.now() + 86400000).toISOString(), expectedDraftRevisionId: HTTP_DRAFT, expectedContentVersion: detail.draft.contentVersion } });
    assert.equal(shared.status, 200, await shared.clone().text());
    const resolved = await send("/s/api/resolve", { method: "POST", authenticated: false, headers: { "x-share-token": token }, body: { passcode } });
    const grant = (await resolved.json()).grant;
    const sharedContent = async () => (await send("/s/api/content", { method: "POST", authenticated: false, headers: { "x-share-grant": grant } })).json();
    const content = await sharedContent();
    assert.equal(content.branding.versionId, branded.branding.versionId);
    assert.equal(content.branding.themeColor, "#a14eba");
    assert.equal(content.branding.logoId, logo.logoId);
    const sharedLogo = await send(content.branding.logoUrl, { authenticated: false, headers: { "x-share-grant": grant } });
    assert.equal(sharedLogo.status, 200);
    assert.deepEqual(new Uint8Array(await sharedLogo.arrayBuffer()), png);
    assert.deepEqual(content.steps[0].annotations, annotations);
    assert.equal(content.steps[0].assetId, uploaded.assetId);
    const image = await send(`/s/api/assets/${uploaded.assetId}`, { authenticated: false, headers: { "x-share-grant": grant } });
    assert.equal(image.status, 200, await image.clone().text());
    assert.deepEqual(new Uint8Array(await image.arrayBuffer()), png);
    const changed = { ...steps[0], id: detail.steps[0].id, annotations: [{ ...annotations[0], x2: .6 }] };
    assert.equal((await send(`${path}/draft`, { method: "PATCH", body: { title: detail.draft.title, description: "", expectedUpdatedAt: detail.draft.updatedAt, steps: [changed] } })).status, 200);
    assert.deepEqual((await sharedContent()).steps[0].annotations, annotations);
    assert.deepEqual((await sharedContent()).branding, content.branding);
    assert.equal((await (await send(path)).json()).branding.versionId, branded.branding.versionId);
    const snapshot = fixture.raw.prepare("SELECT published_revision_id AS id FROM share_links WHERE revoked_at IS NULL").get();
    assert.throws(() => fixture.raw.prepare("UPDATE manual_steps SET annotation = '[]' WHERE revision_id = ?").run(snapshot.id), /immutable/);
  } finally { globalThis.fetch = originalFetch; fixture.raw.close(); }
});
