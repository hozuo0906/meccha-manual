import { EDITOR_TOOLS_JS } from "./editor-tools-assets.ts";
import { READER_INSTRUCTION_JS } from "./manual-print-assets.ts";
import { SHARE_PRACTICE_CSS, SHARE_PRACTICE_JS } from "./share-reader-practice.ts";
import { readStoredManualAnnotations } from "./manual-annotations.ts";
import { ManualBrandingRepository } from "./infra/d1/manual-branding-repository.ts";
import { AccessIdentityError, authenticateApplicationRequest, type ApplicationIdentityRepository } from "./access-identity.ts";
import { D1IdentityRepository } from "./infra/d1/identity-repository.ts";
import { D1RepositoryError } from "./infra/d1/d1-errors.ts";
import { changed, directChanged, directChangesStatement, type D1DatabaseLike } from "./infra/d1/d1-types.ts";
import { inspectAppRuntimeConfig, type AccessBindings, type AppRuntimeBindings, type ProductAuthBindings } from "./server-config.ts";
import { derivePasscodeHash, nowIso, randomSecret, sha256Hex, validatePasscode, validateSecret, verifyPasscode, PASSCODE_MAX_LENGTH, PASSCODE_MIN_LENGTH, SHARE_GRANT_BYTES, SHARE_TOKEN_BYTES } from "./share-link-crypto.ts";
import { configuredProductProviders, getProductSession, hasProductSessionCookie } from "./product-auth.ts";

export interface ShareLinkEnv extends AccessBindings, AppRuntimeBindings, ProductAuthBindings {
  DB?: D1DatabaseLike;
  MANUAL_ASSETS?: R2Bucket;
  SHARE_AUTH_RATE_LIMITER?: RateLimit;
}

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store, private",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'self'; base-uri 'none'; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; img-src 'self' blob:; script-src 'self'; style-src 'self'"
};
const TOKEN_HEADER = "x-share-token";
const GRANT_HEADER = "x-share-grant";
const MAX_BODY_BYTES = 16 * 1024;
const MAX_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_GRANT_MS = 15 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const OPERATION = /^[A-Za-z0-9_-]{16,128}$/u;

class ShareError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}

function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  const merged = new Headers(JSON_HEADERS);
  new Headers(headers).forEach((value, key) => merged.set(key, value));
  return new Response(JSON.stringify(body), { status, headers: merged });
}

function html(body: string): Response {
  return new Response(body, { status: 200, headers: { ...JSON_HEADERS, "content-type": "text/html; charset=utf-8" } });
}

function errorResponse(error: unknown): Response {
  if (error instanceof ShareError) return json({ code: error.code, message: error.message }, error.status);
  if (error instanceof AccessIdentityError) return json({ code: error.code, message: "認証を確認できませんでした。" }, error.status);
  if (error instanceof D1RepositoryError) {
    const status = error.code === "conflict" ? 409 : error.code === "not_found" ? 404 : error.code === "forbidden" || error.code === "actor_forbidden" ? 403 : 503;
    return json({ code: status === 409 ? "SHARE_CONFLICT" : status === 403 ? "ACCESS_FORBIDDEN" : status === 404 ? "SHARE_NOT_FOUND" : "SHARE_UNAVAILABLE", message: "共有設定を完了できませんでした。時間をおいて、もう一度お試しください。" }, status);
  }
  return json({ code: "SHARE_UNAVAILABLE", message: "共有設定を完了できませんでした。時間をおいて、もう一度お試しください。" }, 503);
}

function db(env: ShareLinkEnv): D1DatabaseLike {
  if (!env.DB) throw new ShareError(503, "SHARE_MIGRATION_IN_PROGRESS", "共有機能は移行中のため、現在利用できません。");
  return env.DB;
}

function id(value: unknown, code = "RESOURCE_ID_INVALID"): string {
  if (typeof value !== "string" || !UUID.test(value)) throw new ShareError(400, code, "識別子を確認してください。");
  return value.toLowerCase();
}

function operation(value: unknown): string {
  if (typeof value !== "string" || !OPERATION.test(value)) throw new ShareError(400, "OPERATION_ID_INVALID", "操作IDを確認してください。");
  return value;
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  if ((request.headers.get("content-type") ?? "").split(";", 1)[0]?.trim().toLowerCase() !== "application/json") throw new ShareError(415, "JSON_CONTENT_TYPE_REQUIRED", "Content-Typeはapplication/jsonにしてください。");
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_BODY_BYTES) throw new ShareError(413, "JSON_BODY_TOO_LARGE", "入力が大きすぎます。");
  if (!request.body) throw new ShareError(400, "JSON_BODY_REQUIRED", "JSON本文を指定してください。");
  const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let total = 0;
  try {
    while (true) {
      const next = await reader.read(); if (next.done) break;
      total += next.value.byteLength;
      if (total > MAX_BODY_BYTES) { await reader.cancel("json too large").catch(() => undefined); throw new ShareError(413, "JSON_BODY_TOO_LARGE", "入力が大きすぎます。"); }
      chunks.push(next.value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const text = new TextDecoder().decode(bytes);
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new ShareError(400, "INVALID_JSON", "入力形式を確認してください。"); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ShareError(400, "JSON_OBJECT_REQUIRED", "入力形式を確認してください。");
  return value as Record<string, unknown>;
}

function assertSameOrigin(request: Request, env: ShareLinkEnv): void {
  const origin = request.headers.get("origin");
  const config = inspectAppRuntimeConfig(env).config;
  if (!origin || !config || origin !== config.baseUrl || new URL(request.url).origin !== config.baseUrl) throw new ShareError(403, "ORIGIN_MISMATCH", "同一サイトからの操作だけを受け付けます。");
}

function requireProductOrAccessSession(request: Request, env: ShareLinkEnv): void {
  const providers = configuredProductProviders(env);
  if ((providers.google || providers.chatgpt) && !request.headers.get("Cf-Access-Jwt-Assertion")?.trim()) {
    throw new ShareError(401, "SESSION_REQUIRED", "ログインしてください。");
  }
}

async function actor(request: Request, env: ShareLinkEnv): Promise<{ actorId: string; database: D1DatabaseLike }> {
  const database = db(env);
  const productSession = await getProductSession(request, env);
  if (productSession) return { actorId: productSession.applicationId, database };
  if (hasProductSessionCookie(request)) throw new ShareError(401, "SESSION_REQUIRED", "ログインの有効期限が切れました。ログインをやり直してください。");
  requireProductOrAccessSession(request, env);
  let auth;
  try { auth = await authenticateApplicationRequest(request, env, new D1IdentityRepository(database) as ApplicationIdentityRepository); } catch (error) {
    if (error instanceof AccessIdentityError) throw error;
    throw new ShareError(503, "ACCESS_IDENTITY_UNAVAILABLE", "認証を確認できません。時間をおいて、もう一度お試しください。");
  }
  if (auth.kind !== "application_user") throw new ShareError(403, "ACCESS_FORBIDDEN", "この操作を行う権限がありません。");
  return { actorId: auth.identity.applicationId, database };
}

async function ensureManager(database: D1DatabaseLike, actorId: string, workspaceId: string, manualId: string): Promise<"owner" | "admin" | "editor"> {
  const row = await database.prepare(`SELECT wm.role FROM workspace_members wm JOIN identities i ON i.application_id = wm.application_id JOIN workspaces w ON w.id = wm.workspace_id JOIN manuals m ON m.workspace_id = wm.workspace_id WHERE wm.workspace_id = ?1 AND wm.application_id = ?2 AND wm.status = 'active' AND wm.role IN ('owner','admin','editor') AND i.status = 'active' AND w.status = 'active' AND m.id = ?3 AND m.archived_at IS NULL LIMIT 1`).bind(workspaceId, actorId, manualId).first<{ role: "owner" | "admin" | "editor" }>();
  if (!row) throw new ShareError(403, "ACCESS_FORBIDDEN", "この操作を行う権限がありません。");
  return row.role;
}

function expiry(value: unknown, now: string): string {
  if (value === undefined) throw new ShareError(400, "SHARE_EXPIRY_REQUIRED", "共有期限を指定してください。");
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) throw new ShareError(400, "SHARE_EXPIRY_INVALID", "共有期限を確認してください。");
  const parsed = Date.parse(value);
  const base = Date.parse(now);
  if (parsed <= base || parsed > base + MAX_EXPIRY_MS) throw new ShareError(400, "SHARE_EXPIRY_INVALID", "共有期限は30日以内で指定してください。");
  return new Date(parsed).toISOString();
}

function shareViewerHtml(): string {
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>共有された手順書 | めっちゃマニュアル</title><link rel="stylesheet" href="/s/assets/share.css"></head><body><main id="share-viewer" class="share-shell"><header class="share-brand"><img src="/s/assets/brand/logo.png" alt="めっちゃマニュアル"><div><p class="share-kicker">めっちゃマニュアル</p><h1>共有された手順書</h1></div><img class="share-mascot" src="/s/assets/brand/mascot.png" alt="めっちゃマニュアルのキャラクター"></header><p id="share-message" role="status" aria-live="polite">共有リンクを確認しています。</p><section id="share-auth" hidden><h2>パスコードで手順書を開く</h2><p>共有元から届いたパスコードを入力してください。</p><label for="share-passcode">パスコード</label><input id="share-passcode" aria-describedby="share-auth-error" type="password" minlength="${PASSCODE_MIN_LENGTH}" maxlength="256" autocomplete="off"><p id="share-auth-error" class="share-auth-error" role="alert"></p><button id="share-submit" type="button">手順書を表示する</button></section><article id="share-content" hidden></article></main><script src="/s/assets/editor-tools.js" defer></script><script src="/s/assets/share.js" defer></script></body></html>`;
}

const SHARE_CSS = `
${SHARE_PRACTICE_CSS}
:root {
  color-scheme:light;--ink:#202124;--muted:#506369;--teal:#08645f;--line:#dce5e5;
  --mint:#e6f5ef;--canvas:#f4f7f7;--sticky-top:0px;
  font:16px/1.7 "Yu Gothic UI","Hiragino Sans","Noto Sans JP",system-ui,sans-serif;
  color:var(--ink);background:var(--canvas);
}
* {box-sizing:border-box}
body {margin:0}
/* Modal scroll locking must not change wrapping on a classic scrollbar. */
@media screen { html:has(#share-content:not([hidden])) { scrollbar-gutter:stable } }
#share-auth[hidden],#share-content[hidden],#share-content [hidden] {display:none!important}
button,input {font:inherit;color:inherit}
button,summary {cursor:pointer}
button {
  min-height:44px;padding:8px 16px;background:white;border-radius:9px;border:1px solid #798789;
  font-size:14px;font-weight:650;line-height:1.5;transition:background-color 140ms,border-color 140ms;
}
button:hover:enabled {background:var(--mint);color:var(--teal);border-color:var(--teal)}
button:disabled {opacity:.5;cursor:not-allowed}
:focus-visible {outline:3px solid #1376c9;outline-offset:2px}
.share-shell {max-width:1272px;margin:0 auto;padding:24px 32px 52px;overflow-wrap:anywhere}
.share-brand {display:flex;align-items:center;gap:12px;margin:0 0 24px}
.share-brand img {width:40px;height:40px;object-fit:contain;border-radius:9px}
.share-brand h1 {font-size:15px;line-height:1.6;margin:0}
.share-kicker {font-weight:700;color:var(--teal);font-size:12px;margin:0}
.share-brand .share-mascot {margin-left:auto;width:52px;height:52px}
.share-shell:has(#share-content:not([hidden])) .share-mascot {display:none}
#share-message {color:var(--muted);font-size:15px;max-width:470px;margin:6dvh auto 12px}
#share-message:is([data-kind=reopen],[data-kind=expired],[data-kind=unavailable]) {
  max-width:540px;padding:clamp(20px,4vw,32px);background:#fff;
  border:1px solid var(--line);border-top:4px solid var(--teal);border-radius:14px;
  line-height:1.8;overflow-wrap:anywhere
}
#share-message strong {display:block;font-size:clamp(18px,2.2vw,22px);line-height:1.55;text-wrap:balance;word-break:auto-phrase;color:var(--ink);margin-bottom:10px}
#share-message[data-kind=ready],#share-message[data-kind=hint],.reader-only {
  position:absolute;width:1px;height:1px;overflow:hidden;margin:0;padding:0;clip-path:inset(50%);white-space:nowrap;
}
.reader-access-retry {display:block;margin-top:16px}
#share-auth {
  display:grid;gap:12px;max-width:460px;padding:32px;margin:clamp(28px,10dvh,120px) auto;
  border:1px solid var(--line);border-radius:16px;background:white;box-shadow:0 8px 32px #162e3208;
}
#share-auth h2 {font-size:23px;line-height:1.4;margin:0}
#share-auth p {font-size:14px;color:var(--muted);margin:0}
#share-auth label {font-weight:650;font-size:14px;margin-top:8px}
#share-auth input {min-width:0;width:100%;padding:10px 12px;min-height:46px;border:1px solid #798789;border-radius:8px}
#share-auth input[aria-invalid=true] {border-color:#a5352d}
#share-auth .share-auth-error {color:#a5352d}
#share-auth .share-auth-error:empty {display:none}
#share-auth button,.reader-next:enabled {background:var(--teal);color:white;border-color:var(--teal)}
#share-auth button {margin-top:6px;font-size:16px;min-height:48px}
#share-auth button:hover:enabled,.reader-next:hover:enabled {background:#054d49;color:white}
.reader-layout {display:grid;grid-template-columns:clamp(220px,20vw,260px) minmax(0,1fr);gap:28px;align-items:start}
.reader-outline {display:contents}
.reader-picture-jump {display:none}
.reader-toc {position:sticky;top:16px;max-height:calc(100dvh - 104px);overflow:auto;scroll-padding:8px;overscroll-behavior:contain}
.reader-toc h2 {font-size:15px;margin:8px 8px 10px}
.reader-toc summary {display:none}
/* Keep the focused mobile disclosure until resize hands focus to the outline. */
.reader-toc summary:focus {display:list-item}
.reader-toc ol {list-style:none;margin:0;padding:4px;display:grid;gap:4px}
.reader-toc a {
  display:grid;grid-template-columns:28px minmax(0,1fr);align-items:center;gap:10px;min-height:48px;
  padding:10px;border-radius:9px;font-size:14px;line-height:1.6;color:var(--ink);text-decoration:none;
}
.reader-toc a:hover {background:white}
.reader-toc a:focus-visible {outline-offset:-3px}
.reader-toc-help {margin:0 8px 10px;font-size:13px;color:var(--muted)}
.reader-toc a[aria-current=step] {background:#e0f2eb;color:#074d49;font-weight:700}
.reader-link-title {display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.reader-number {
  display:grid;place-items:center;width:28px;height:28px;border-radius:50%;
  background:white;color:var(--muted);font-size:13px;font-weight:650;font-variant-numeric:tabular-nums;
}
.reader-toc a[aria-current=step] .reader-number,.share-step[data-current=true] .reader-number {background:var(--teal);color:white}
.reader-progress {font-size:13px;color:var(--muted);margin:12px 12px 4px}
.reader-document {
  min-width:0;padding:24px clamp(20px,2.5vw,36px) 36px;background:white;border:1px solid var(--line);
  border-top:4px solid var(--reader-accent,#08645f);border-radius:14px;
}
.reader-document-header {display:grid;grid-template-columns:minmax(0,1fr);gap:10px;align-items:start;margin:0 0 12px}
.reader-document[data-at-heading] {overflow-anchor:none}
.reader-document-header h2 {grid-column:1;font-size:clamp(24px,2.6vw,32px);line-height:1.45;margin:0;letter-spacing:-.025em}
.reader-edition {grid-column:1/-1;display:flex;align-items:baseline;gap:8px;font-size:14px;line-height:1.6;color:var(--muted);margin:0;text-wrap:pretty}
.reader-edition strong {flex:none;padding:2px 8px;border-radius:6px;background:#e2f4ed;color:#09544e;font-size:13px}
@media print {.reader-edition {break-inside:avoid;font-size:10pt}}
.reader-team-logo {grid-column:1/-1;justify-self:start;width:auto;height:auto;max-width:180px;max-height:64px;object-fit:contain;object-position:left}
.reader-description {grid-column:1;white-space:pre-wrap;line-height:1.8;color:var(--muted);margin:0}
.reader-practice-note {
  display:flex;align-items:baseline;flex-wrap:wrap;gap:0 8px;grid-column:1/-1;
  font-size:14px;line-height:1.55;color:#375553;margin:0;padding:7px 12px;
  border-inline-start:3px solid #25847a;background:#eff8f6;border-radius:0 8px 8px 0
}
.reader-practice-note strong {color:#075852;font-weight:650}
@media(max-height:500px) {.reader-practice-note {padding-block:4px;font-size:13px}}
@media print {.reader-practice-note {display:none}}
.reader-navigation .reader-print {white-space:nowrap;color:var(--teal);min-width:44px}
.reader-print-note,.reader-document-header .share-image-error {grid-column:1/-1;margin:0;font-size:13px;color:var(--muted)}
.reader-document-header .share-image-error {color:#a5352d}
.reader-dock {position:sticky;top:var(--sticky-top);z-index:3;background:white}
.reader-preparation {
  display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 10px;
  background:#f1f7f7;border-radius:0 0 8px 8px;line-height:1.5
}
.reader-preparation[data-error] {background:#fff4e8}
.reader-preparation[data-error] .reader-print-note {color:#77370c}
.reader-preparation .reader-find-image {
  flex:none;white-space:nowrap;color:var(--teal);font-size:13px;padding:6px 9px
}
.reader-remaining {color:var(--teal);font-size:13px;font-weight:650;white-space:nowrap;font-variant-numeric:tabular-nums}
@media(max-width:480px),(max-height:500px) {
  .reader-preparation {padding:4px 6px;gap:6px}
  .reader-preparation .reader-print-note,.reader-preparation .reader-remaining {font-size:12px}
  .reader-preparation .reader-find-image {padding-inline:5px}
}
@media print { .reader-dock {display:none} }
.reader-navigation {
  position:relative;background:white;
  display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 0 12px;
}
.reader-current {font-weight:650;font-size:14px;font-variant-numeric:tabular-nums;white-space:nowrap}
.reader-navigation button {min-width:110px}
.reader-navigation .reader-return {
  order:-1;margin-right:auto;min-width:44px;padding-inline:6px;white-space:nowrap;
  background:transparent;color:var(--teal);border-color:transparent
}
.reader-return::after {content:"";display:inline-block;margin:0 2px 0 8px;width:6px;height:6px;border:solid currentColor;border-width:2px 2px 0 0;transform:rotate(-45deg)}
@media(min-width:390px) {.reader-return::before {content:"手順 "}}
@media(forced-colors:active) {
  .reader-navigation .reader-return {border-color:ButtonText}
  .reader-toc a[aria-current=step],.reader-image-dialog button[aria-pressed=true] {outline:2px solid Highlight;outline-offset:-3px}
}
.reader-meter {display:block;position:absolute;bottom:0;left:0;width:100%;height:3px;accent-color:var(--teal);appearance:none;border:none;background:#deebea}
.reader-meter::-webkit-progress-bar {background:#deebea}
.reader-meter::-webkit-progress-value {background:var(--teal);transition:width 160ms}
.share-step {padding:24px 0 30px}
/* Padding the root scrollport would scroll the reader away from a focused sticky control. */
.share-step,.share-step h3,.share-step button {scroll-margin-top:calc(var(--sticky-top) + 86px)}
.share-step+.share-step {border-top:1px solid var(--line)}
.share-step h3 {display:flex;align-items:baseline;gap:12px;font-size:21px;line-height:1.6;margin:0}
@media screen {
  .reader-document-header h2,.share-step h3 span:last-child {text-wrap:balance;line-break:strict;word-break:auto-phrase;overflow-wrap:anywhere}
}
.share-step .reader-number {flex:none;width:32px;height:32px;font-size:15px;background:#eaf2f1;color:var(--teal);transition:background-color 140ms,color 140ms}
.share-step>p {white-space:pre-wrap;margin:12px 0 0;line-height:1.9}
.share-step>p:empty {display:none}
.share-step-image-card {position:relative;border:1px solid var(--line);border-radius:10px;background:white;overflow:hidden;margin-top:18px}
.reader-image-state {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:16px;background:#f5f8f8}
.reader-image-state:has(.share-image-status:not([hidden])) {position:absolute;inset:0;justify-content:center}
.reader-image-state:has(.share-image-status[hidden]):has(.share-image-error[hidden]) {display:none}
.reader-image-state:has(.share-image-error:not([hidden]))~* {display:none}
.share-image-status,.share-image-error,.share-image-empty {margin:0;color:var(--muted);font-size:14px}
.share-image-error {color:#a5352d}
.reader-back-to-reading {
  display:flex;align-items:center;gap:8px;min-height:44px;max-width:100%;margin:12px 0 0;
  border-color:#aed1cc;background:#edf8f5;color:var(--teal);font-size:14px
}
.reader-back-to-reading::before {content:"";flex:none;width:7px;height:7px;border:solid currentColor;border-width:0 0 2px 2px;transform:rotate(45deg)}
@media(prefers-reduced-motion:no-preference) {
  .reader-back-to-reading,.reader-preparation[data-error]:not([hidden]) {animation:reader-reveal 150ms cubic-bezier(.33,0,.1,1)}
}
.reader-image-frame {aspect-ratio:var(--image-ratio,16/9);max-height:600px;display:flex;align-items:center;justify-content:center}
.reader-image-frame img {display:block;width:100%;height:100%;max-height:600px;object-fit:contain;cursor:zoom-in}
.share-step-image-card {display:flex;align-items:center;flex-wrap:wrap}
.reader-image-state,.reader-image-frame {width:100%}
.reader-spots {display:flex;align-items:center;gap:4px;margin-left:6px}
.reader-spots button {border-color:transparent;color:var(--teal);font-size:13px;padding:8px 12px}
.reader-spot {display:flex;align-items:center;gap:8px;background:transparent}
.reader-spot-label {display:flex;align-items:center;gap:8px;line-height:1.5;font-variant-numeric:tabular-nums}
.reader-spot-label::before {content:"";flex:none;width:12px;height:9px;border:2px solid currentColor;border-radius:3px;box-shadow:0 0 0 2px white,0 0 0 3px #87bbb5}
.reader-crop {display:none}
.reader-spots .reader-switch-spot {padding-inline:10px;border:1px solid var(--line);white-space:nowrap}
.reader-image-zoom {display:block;margin:2px 6px 2px auto;font-size:13px;color:var(--teal);border-color:transparent}
.reader-image-zoom {border-color:#91aaa8;font-weight:600}
.reader-spot-label {font-weight:650;color:var(--teal)}
@media (prefers-reduced-motion:no-preference) and (forced-colors:none) {
  .reader-spots button,.reader-image-zoom {transition:background-color 150ms ease-out,border-color 150ms ease-out}
}
@media screen and (min-width:761px) and (min-height:501px) {
  .reader-spots,.reader-image-zoom {order:-1}
  .reader-spots {margin:4px 0 4px 6px;flex-wrap:wrap}
  .reader-spots button:focus-visible,.reader-image-zoom:focus-visible {outline-offset:-3px}
  .share-step-image-card:has(.reader-spots) {background:#f2f9f7}
  .reader-image-frame {background:white}
  .reader-spot-label {flex:none}
}
@media screen and (min-width:981px) and (min-height:501px) {
  .reader-spot {gap:16px}
  .reader-crop {display:block;width:min(21vw,242px,calc(106px * var(--crop-ratio)));aspect-ratio:var(--crop-ratio);background-repeat:no-repeat;border-radius:6px;box-shadow:0 0 0 1px #678d89}
}
@media screen and (min-width:1200px) and (min-height:650px) {
  .reader-crop {width:min(24vw,316px,calc(clamp(126px,18dvh,152px) * var(--crop-ratio)))}
}
@media screen {
  .share-step-image-card:has(.reader-pair) {
    display:grid;grid-template-columns:minmax(244px,36%) minmax(0,1fr);
    grid-template-rows:1fr auto;align-items:stretch;background:#f2f9f7
  }
  .reader-spots.reader-pair {
    grid-area:1/1/3/2;display:grid;grid-template-columns:minmax(0,1fr);
    gap:8px;margin:0;padding:12px;border-right:1px solid var(--line)
  }
  .reader-pair :is(.reader-spot,.reader-switch-spot) {
    display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;
    color:var(--teal);background:white;border:1px solid #b5d0cb;padding:8px 10px
  }
  .reader-pair :is(.reader-spot,.reader-switch-spot):is(:hover,:focus-visible) {background:#e2f3ef;border-color:var(--teal)}
  .reader-pair .reader-spot-label {align-self:flex-start;font-size:14px}
  .reader-pair .reader-crop {display:block;width:min(100%,calc(142px * var(--crop-ratio)))}
  .share-step-image-card:has(.reader-pair) .reader-image-frame {
    grid-area:1/2;position:relative;aspect-ratio:auto;background:white;min-height:0
  }
  .share-step-image-card:has(.reader-pair) .reader-image-frame img {position:absolute;inset:0}
  .share-step-image-card:has(.reader-pair) .reader-image-zoom {grid-area:2/2;margin:8px 12px 12px auto}
}
.reader-zoom-heading {display:flex;gap:6px;align-items:center}
.reader-image-dialog [hidden] {display:none!important}
.reader-zoom-toolbar .reader-zoom-spot {font-variant-numeric:tabular-nums}
@media(max-width:599px),(max-width:760px) and (min-height:501px) {
  .reader-spots {order:-1;width:100%;margin:0;flex-wrap:wrap;gap:0;background:#f2f9f7;border-bottom:1px solid var(--line)}
  .reader-spots .reader-spot {width:100%;flex-direction:column;align-items:stretch;gap:0;padding:0 10px 10px}
  .reader-spot-label {align-self:flex-start;min-height:48px;margin-left:6px;text-wrap:balance;word-break:keep-all}
  .reader-spots .reader-switch-spot {margin:2px 4px 0 auto;min-height:44px;padding-inline:5px;font-variant-numeric:tabular-nums;background:transparent;border:0;text-decoration:underline;text-underline-offset:3px}
  /* Let the number of digits set the space for the switch. The crop
     still occupies the full row. Older engines can wrap the switch. */
  @supports (grid-template-columns:subgrid) {
    .reader-spots {display:grid;grid-template-columns:minmax(0,1fr) auto}
    .reader-spots .reader-spot {display:grid;grid-area:1/1/2/3;grid-template-columns:subgrid}
    .reader-spot-label {grid-column:1}
    .reader-spots .reader-switch-spot {position:relative;grid-area:1/2;align-self:start;margin-left:0}
    .reader-spots .reader-crop {grid-column:1/-1;justify-self:center}
  }
  .reader-spots button:focus-visible {outline-offset:-3px}
  .reader-crop {display:block;align-self:center;width:min(100%,calc(144px * var(--crop-ratio)));aspect-ratio:var(--crop-ratio);background-repeat:no-repeat;border-radius:6px;box-shadow:0 0 0 1px #183f3d1c}
  .reader-spots button {padding-inline:8px}
  .reader-image-dialog .reader-zoom-heading {gap:4px}
  .reader-image-dialog h2 {font-size:16px}
  .reader-image-dialog .reader-zoom-close {padding:6px 10px}
}
@media(max-height:480px) {
  .reader-image-dialog[open] {gap:5px;padding:8px}
  .reader-image-dialog .reader-zoom-hint {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .reader-image-dialog .reader-zoom-toolbar {gap:4px}
  .reader-image-dialog button {padding:6px 8px}
}
.reader-zoom-open {overflow:hidden}
.reader-image-dialog {
  width:min(1200px,calc(100vw - 24px));height:min(900px,calc(100dvh - 24px));max-width:none;max-height:none;
  padding:18px;background:white;border:1px solid #798789;border-radius:14px;color:var(--ink);
}
.reader-image-dialog[open] {display:flex;flex-direction:column;gap:10px;animation:reader-reveal 150ms cubic-bezier(.33,0,.1,1)}
.reader-image-dialog::backdrop {background:#13242ac4}
.reader-image-dialog h2 {font-size:18px;margin:0}
.reader-zoom-toolbar {display:flex;gap:8px;flex-wrap:wrap}
.reader-zoom-close {margin-left:auto}
.reader-zoom-toolbar .reader-zoom-more {min-inline-size:calc(6em + 22px)}
.reader-zoom-toolbar button[aria-pressed=true] {background:var(--mint);border-color:var(--teal)}
.reader-zoom-hint {font-size:14px;margin:0;color:var(--muted)}
.reader-image-stage {flex:1;min-height:0;overflow:auto;background:#edf2f3;overscroll-behavior:contain}
.reader-image-stage[data-zoom=fit] img {cursor:zoom-in}
.reader-image-stage:not([data-zoom=fit]) {cursor:grab;touch-action:pan-x pan-y pinch-zoom}
.reader-image-stage img {max-width:none;max-height:none;height:auto;display:block}
.reader-image-stage {display:flex;align-items:safe center;justify-content:safe center}
.reader-image-stage img {flex:none}
@media(max-width:1024px) {
  .share-shell {padding:20px}
  .reader-layout {grid-template-columns:196px minmax(0,1fr);gap:18px}
  .reader-document {padding:18px 20px 28px}
}
@media(max-width:760px) {
  :root {--sticky-top:48px}
  .share-shell {padding:16px 12px 36px}
  .share-brand {margin-bottom:14px}
  .reader-layout {display:block}
  .reader-outline {display:flex;align-items:center;position:sticky;top:0;z-index:5;background:white;border-radius:10px;margin:0 0 12px}
  .reader-toc {flex:1;position:static;max-height:none;overflow:visible}
  .reader-toc summary {display:list-item;padding:0 14px;min-height:var(--sticky-top);align-content:center;line-height:1.5;font-size:14px;font-weight:650;color:var(--teal)}
  .reader-picture-jump {
    display:flex;align-items:center;gap:8px;margin-right:4px;min-height:44px;padding:6px 10px;
    font-size:14px;color:var(--teal);border-color:transparent;background:var(--mint)
  }
  .reader-picture-jump::after {content:"";width:6px;height:6px;margin:0 2px 3px 0;border:solid;border-width:0 2px 2px 0;transform:rotate(45deg)}
  .reader-picture-jump:focus-visible {outline-offset:-3px}
  @media(prefers-reduced-motion:no-preference) {
    /* Keep the sticky touch target still while the arrow draws attention. */
    .reader-picture-jump:not([hidden])::after {animation:reader-arrow 150ms cubic-bezier(.33,0,.1,1)}
  }
  .reader-toc h2,.reader-toc .reader-progress,.reader-toc-help {display:none}
  .reader-toc ol {
    position:absolute;top:100%;left:0;right:0;background:white;padding:8px;max-height:54dvh;
    overflow:auto;overscroll-behavior:contain;scroll-padding:8px;box-shadow:0 14px 28px #132b3526;border-radius:0 0 12px 12px;
  }
  .reader-toc:not([open]) ol {display:none}
  .reader-toc[open] ol {animation:reader-reveal 150ms cubic-bezier(.33,0,.1,1)}
  .reader-toc a {min-height:46px}
  .reader-document {padding:14px}
  .reader-document-header {gap:8px 12px}
  .reader-document-header h2 {font-size:23px}
  .reader-description {grid-column:1/-1;font-size:15px}
  .reader-print {font-size:13px;padding:8px 10px}
  .reader-current,.reader-navigation button {font-size:13px}
  .reader-navigation button {min-width:0;padding:8px 10px}
  .reader-navigation {gap:6px;padding:6px 0 10px}
  .share-step {padding:18px 0 24px}
  .share-step h3 {font-size:18px;gap:10px}
  .share-step .reader-number {height:28px;width:28px;font-size:14px}
  .reader-image-dialog {padding:12px}
  .reader-zoom-toolbar button {padding:8px 10px;font-size:13px}
  .reader-zoom-hint {font-size:13px}
  #share-auth {padding:24px 20px;margin:28px auto}
  #share-auth h2 {font-size:21px}
}
@media screen and (min-width:600px) and (max-height:500px) {
  .share-shell {padding-top:8px}
  .share-brand {margin-bottom:8px}
  .reader-document {padding:10px 14px 18px}
  .reader-document-header {gap:4px 12px;margin-bottom:4px;align-items:center}
  .reader-document-header h2 {font-size:21px}
  .reader-description {grid-column:1/-1;font-size:14px;line-height:1.6}
  .reader-navigation {padding:4px 0 8px}
  .share-step {padding:14px 0 20px}
  .share-step:has(.share-step-image-card) {
    display:grid;grid-template-columns:minmax(0,4fr) minmax(0,6fr);grid-template-rows:auto 1fr;
    align-items:start;gap:8px 14px;
  }
  .share-step h3 {font-size:17px;gap:8px}
  .share-step .reader-number {width:26px;height:26px;font-size:14px}
  .share-step>p {margin:0;font-size:15px;line-height:1.7}
  .share-step-image-card {grid-column:2;grid-row:1/3;margin-top:0}
  .reader-image-frame {max-height:clamp(100px,calc(100dvh - var(--sticky-top) - 148px),280px)}
  .reader-spots {margin-left:2px;gap:0}
  .reader-spots button,.reader-image-zoom {font-size:13px;padding:6px}
  .reader-image-zoom {margin-right:2px}
}
@media screen and (max-height:450px) and (min-width:480px) {
  .share-shell:has(#share-content:not([hidden])) {padding-block-start:6px}
  .share-shell:has(#share-content:not([hidden])) .share-brand {
    position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);margin:0;
  }
  .reader-outline {margin-bottom:4px}
  .reader-document {padding:8px 12px 16px}
  .reader-document-header {gap:4px;margin-bottom:4px}
  .reader-document-header h2 {font-size:20px}
  .reader-description {grid-column:1/-1;font-size:14px;line-height:1.5}
  .reader-navigation {padding:4px 0 8px}
  .share-step {padding-top:12px}
  .share-step h3 {font-size:17px}
  .share-step>p {margin-top:6px;line-height:1.6}
}
/* Retain the meaning of the first action when other next buttons use icons. */
@container reader-tools (max-width:464px) {
  .reader-navigation .reader-next[data-start]::before {transform:rotate(135deg);margin-bottom:4px}
}
@media screen and (max-width:319px) {
  .reader-spots:has(.reader-switch-spot:not([hidden])) .reader-spot-label {margin-left:0}
  .reader-spots:has(.reader-switch-spot:not([hidden])) .reader-spot-label::before {display:none}
}
@media(max-width:365px) {
  .reader-zoom-toolbar {gap:4px}
  .reader-zoom-toolbar button {padding-inline:6px}
}
@keyframes reader-reveal {from{transform:translateY(4px)}}
@keyframes reader-arrow {from{transform:translateY(-3px) rotate(45deg)}}
@media(prefers-reduced-motion:reduce) {
  *,*::before,*::after {transition:none!important;animation:none!important;scroll-behavior:auto!important}
}
@media(prefers-reduced-motion:reduce) { .reader-meter::-webkit-progress-value {transition:none} }
.reader-print-heading {display:none}
@page shared-manual {
  margin:14mm;
  @bottom-right {content:counter(page) " / " counter(pages);color:#385656;font-size:9pt}
}
@media print {
  body:has(#share-content[data-print-ready=true]:not([hidden])) {page:shared-manual}
  #share-content[data-print-ready=true] .reader-print-heading {
    display:block;position:fixed;top:0;left:0;right:0;border-bottom:1.5pt solid var(--reader-accent,#08645f);
    color:#284d4c;font-size:10pt;line-height:1.6;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;
  }
  .reader-print-heading::before {content:"配布版   /   " attr(data-heading)}
  :root,body {background:white}
  .reader-back-to-reading {display:none!important}
  .share-brand,#share-message,#share-auth,.reader-outline,.reader-toc,.reader-print,.reader-print-note,.reader-find-image,.reader-navigation,.reader-image-zoom,.reader-spots,.reader-image-dialog,.reader-access-retry,.share-image-empty {display:none!important}
  .share-shell,.reader-document {margin:0;padding:0;max-width:none;background:white}
  /* Preserve searchable Japanese names in Chromium PDFs. Some Windows
     fonts map ordinary kanji to CJK radicals with the same glyph. */
  .reader-document {font-family:"BIZ UDPGothic","BIZ UDGothic","MS PGothic","Hiragino Sans","Noto Sans CJK JP",sans-serif}
  /* Reserve a line on every page. A negative fixed offset can move the
     heading to the preceding sheet and omit it from the last one. */
  .reader-document {border:0;border-radius:0;padding-top:9mm;box-decoration-break:clone;print-color-adjust:exact}
  .reader-layout,.reader-document-header {display:block}
  .reader-document-header h2 {font-size:22pt}
  .share-step {break-inside:avoid;page-break-inside:avoid;padding:13pt 0}
  .share-step>p {font-size:11.5pt;line-height:1.65;margin:6pt 0 0}
  .share-step h3 {break-after:avoid;font-size:15pt}
  .share-step .reader-number {background:#eaf2f1!important;color:#16433f!important}
  .share-step-image-card {break-inside:avoid;margin-top:10pt;border:none}
  .reader-image-frame {display:block;aspect-ratio:auto;max-height:none}
  .reader-image-frame img {height:auto;width:100%;max-height:165mm}
  #share-content:not([data-print-ready=true]) .reader-layout {display:none}
  #share-content:not([data-print-ready=true])::after {content:"画像を確認してから、手順書の「PDF / 印刷」を選んでください。"}
}
`;

const SHARE_JS = `(() => {
  ${READER_INSTRUCTION_JS}
  ${SHARE_PRACTICE_JS}
  const message = document.querySelector('#share-message');
  const auth = document.querySelector('#share-auth');
  const passcode = document.querySelector('#share-passcode');
  const submit = document.querySelector('#share-submit');
  const authError = document.querySelector('#share-auth-error');
  function showAuthError(text) {
    authError.textContent = text;
    if (text) { passcode.setAttribute('aria-invalid', 'true'); passcode.focus(); }
    else passcode.removeAttribute('aria-invalid');
  }
  const content = document.querySelector('#share-content');
  let token = location.hash.startsWith('#token=') ? location.hash.slice(7) : '';
  // The URL is only an entry point. Credentials remain in this page's memory.
  history.replaceState(null, '', location.pathname);
  let grant = '', deadline = 0, expiryTimer = null, accessEpoch = 0, authEpoch = 0, accessController = null;
  let renderEpoch = 0, imageController = null, cleanupReader = () => {}, currentIndex = 0, positionKey = '';
  let imagePending = 0, imageFailures = 0, printButton = null;
  const objectUrls = new Set();
  function releaseUrl(url) {
    if (objectUrls.delete(url)) URL.revokeObjectURL(url);
  }
  const setMessage = (value) => { message.textContent = value; message.dataset.kind = value === '共有された手順書を表示しています。' ? 'ready' : value === 'パスコードを入力してください。' ? 'hint' : ''; };
  const validSecret = (value) => /^[A-Za-z0-9_-]{43}$/.test(value);
  const setState = (value) => { content.dataset.accessState = value; };
  async function request(path, init = {}) {
    const headers = { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers || {}) };
    const response = await fetch(path, { ...init, headers, credentials: 'same-origin', cache: 'no-store' });
    let body = null; try { body = await response.json(); } catch {}
    if (!response.ok) { const error = new Error('共有内容を表示できません。'); error.status = response.status; throw error; }
    return body;
  }
  function clearReader() {
    content.hidden = true; renderEpoch++; imageController?.abort(); cleanupReader(); cleanupReader = () => {};
    content.replaceChildren(); objectUrls.forEach(releaseUrl);
    imagePending = 0; imageFailures = 0; printButton = null; delete content.dataset.printReady;
  }
  function endAccess(expired) {
    accessEpoch++; authEpoch++; accessController?.abort(); clearTimeout(expiryTimer); clearReader(); grant = ''; token = ''; passcode.value = ''; auth.hidden = true;
    setState(expired ? 'expired' : 'unavailable');
    const reason = document.createElement('strong');
    reason.textContent = expired ? '閲覧の有効期限が切れました。' : '共有が停止されたか、閲覧権限を確認できません。';
    message.dataset.kind = expired ? 'expired' : 'unavailable';
    message.replaceChildren(reason, expired
      ? '元の共有リンクから開き直してください。開けない場合は共有元に最新版のリンクを確認してください。'
      : '作業を止め、共有元に最新版のリンクを確認してください。');
  }
  function armExpiry(value) {
    const parsed = Date.parse(value);
    if (!Number.isFinite(parsed)) throw new Error('invalid expiry');
    deadline = deadline ? Math.min(deadline, parsed) : parsed;
    clearTimeout(expiryTimer);
    if (deadline <= Date.now()) { endAccess(true); return false; }
    expiryTimer = setTimeout(() => armExpiry(new Date(deadline).toISOString()), Math.min(deadline - Date.now(), 2147483647));
    return true;
  }
  function updatePrint() {
    if (!printButton) return;
    printButton.disabled = imagePending > 0 || imageFailures > 0;
    const launch = content.querySelector('.reader-practice');
    if (launch) launch.disabled = printButton.disabled;
    content.dataset.printReady = String(!printButton.disabled);
    const note = content.querySelector('.reader-print-note');
    if (!note) return;
    const actions = launch ? '練習と印刷' : '印刷';
    const step = imageFailures && content.querySelector('.reader-image-frame img[data-failed="true"]')?.closest('.share-step');
    const jump = content.querySelector('.reader-find-image');
    jump.hidden = !step;
    if (step) jump.textContent = '手順 ' + (Number(step.dataset.index) + 1) + ' の画像へ';
    const strip = note.parentElement;
    strip.hidden = !printButton.disabled;
    strip.toggleAttribute('data-error', imageFailures > 0);
    const remaining = strip.querySelector('.reader-remaining');
    remaining.hidden = imageFailures > 0 || !imagePending;
    if (!remaining.hidden) remaining.textContent = 'あと' + imagePending + '件';
    // Keep the counter out of the live region. Announce status transitions
    // once, rather than interrupting the reader on each individual image.
    const message = imageFailures ? actions + 'は保留中です。' + (step
      ? '手順 ' + (Number(step.dataset.index) + 1) + ' で「画像をもう一度読み込む」を押してください。'
      : '元の共有リンクから開き直してください。')
      : imagePending ? actions + 'の画像を読み込んでいます' : '';
    if (note.textContent !== message) note.textContent = message;
  }
  // All private assets use the same grant. A denied grant invalidates the entire
  // snapshot. An absent object or a transport error affects just that asset.
  function checkAssetResponse(response, epoch) {
    if (epoch !== renderEpoch) return false;
    if (deadline <= Date.now()) { endAccess(true); return false; }
    if (response.status === 401 || response.status === 403) { endAccess(false); return false; }
    if (!response.ok) throw new Error('asset unavailable');
    return true;
  }
  async function loadImage(image, assetId, status, error, retry, zoom, annotations, releaseTransfer) {
    const epoch = renderEpoch, signal = imageController.signal;
    const active = () => epoch === renderEpoch && !signal.aborted;
    let sourceUrl;
    try {
      let blob;
      try {
        const response = await fetch('/s/api/assets/' + encodeURIComponent(assetId), { headers: { Accept: 'image/*', 'X-Share-Grant': grant }, credentials: 'same-origin', cache: 'no-store', signal });
        if (!checkAssetResponse(response, epoch)) return;
        blob = await response.blob();
      } finally {
        // Keep a transfer slot only until the body is available. Decoding
        // still counts toward pending images and the total work limit.
        releaseTransfer();
      }
      if (!active()) return;
      // For annotated images the source is private to this paint. Only
      // attach the composited result to the reader, and release the source.
      const source = annotations.length ? new Image() : image;
      sourceUrl = URL.createObjectURL(blob); objectUrls.add(sourceUrl); source.src = sourceUrl;
      await source.decode(); if (!active()) return;
      if (annotations.length) {
        if (!globalThis.MecchaImageTools) throw new Error('renderer unavailable');
        const canvas = document.createElement('canvas');
        let renderedBlob;
        try {
          MecchaImageTools.drawScreenshot(canvas.getContext('2d'), source, { annotations, masks: [] });
          renderedBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        } finally { canvas.width = canvas.height = 1; }
        if (!active()) return;
        if (!renderedBlob) throw new Error('render failed');
        const rendered = URL.createObjectURL(renderedBlob); objectUrls.add(rendered); image.src = rendered; await image.decode(); if (!active()) return;
      }
      if (deadline <= Date.now()) { endAccess(true); return; }
      status.hidden = true; image.hidden = false; zoom.disabled = false;
    } catch {
      if (!active()) return;
      releaseUrl(image.src); image.removeAttribute('src');
      imageFailures++; image.dataset.failed = 'true'; status.hidden = true;
      error.textContent = '画像を表示できませんでした。';
      error.hidden = false; retry.hidden = false;
    } finally {
      if (annotations.length) releaseUrl(sourceUrl);
      if (active()) { imagePending--; updatePrint(); }
    }
  }
  // Only call this after the final, annotated object URL has decoded. A CSS
  // crop reuses its pixels, without another asset request or canvas per step.
  // Looking around in a rehearsal must not change the selected crop in
  // the document, or vice versa. Both cursors use the same approved frames.
  function spotCursor(targets, index = 0, update) {
    return {
      current: () => targets[index],
      context(width, height, availableWidth, availableHeight) {
        // Include the other checks when they fit without shrinking the text.
        const active = targets[index];
        if (!active || targets.length < 2) return active;
        let x = active.x, y = active.y, right = x + active.width, bottom = y + active.height;
        for (const box of targets) {
          x = Math.min(x, box.x); y = Math.min(y, box.y);
          right = Math.max(right, box.x + box.width); bottom = Math.max(bottom, box.y + box.height);
          if ((right - x) * width + 10 > availableWidth || (bottom - y) * height + 10 > availableHeight) return active;
        }
        return { x, y, width: right - x, height: bottom - y };
      },
      count: () => targets.length > 1 ? ' ' + (index + 1) + ' / ' + targets.length : '',
      nextLabel: () => (index + 1 === targets.length ? '最初の箇所 ' : '次の箇所 ') + ((index + 1) % targets.length + 1) + '/' + targets.length,
      nextAction: () => index + 1 === targets.length ? '最初の箇所へ' : '次の箇所へ',
      multiple: targets.length > 1,
      forPractice: active => spotCursor(targets, active),
      advance() {
        if (deadline <= Date.now()) { endAccess(true); return; }
        index = (index + 1) % targets.length;
        update?.();
      }
    };
  }
  function addSpots(image, annotations, number, openZoom, revealControl) {
    const targets = MecchaImageTools.validPracticeRectangles(annotations);
    if (!targets.length) return null;
    const group = document.createElement('div'); group.className = 'reader-spots';
    const spot = document.createElement('button'); spot.type = 'button'; spot.className = 'reader-spot';
    const label = document.createElement('span'); label.className = 'reader-spot-label';
    const crop = document.createElement('span'); crop.className = 'reader-crop'; crop.setAttribute('aria-hidden', 'true');
    const change = document.createElement('button'); change.type = 'button'; change.className = 'reader-switch-spot';
    change.hidden = targets.length < 2;
    spot.append(label, crop); group.append(spot, change);
    const width = image.naturalWidth, height = image.naturalHeight;
    const boundsFor = target => MecchaImageTools.readerDetailBounds(width, height, target);
    // Two checks can be compared without changing the crop. Keep the same
    // two buttons and their focus when switching between wide and narrow views.
    const pair = targets.length === 2 && width >= height * 1.6 && targets.every(boundsFor)
      ? matchMedia('(min-width:1180px) and (min-height:650px)') : null;
    const otherLabel = document.createElement('span'); otherLabel.className = 'reader-spot-label';
    const otherCrop = crop.cloneNode(false);
    const display = (control, text, preview, target, count) => {
      const bounds = boundsFor(target);
      text.textContent = '注目箇所' + count;
      control.setAttribute('aria-label', '手順 ' + number + ' の' + text.textContent + 'を拡大');
      control.setAttribute('aria-haspopup', 'dialog');
      preview.hidden = !bounds;
      if (!bounds) return;
      const { x, y, w, h } = bounds;
      preview.style.setProperty('--crop-ratio', String(w / h));
      preview.style.backgroundImage = 'url("' + image.src + '")';
      preview.style.backgroundSize = width / w * 100 + '% ' + height / h * 100 + '%';
      preview.style.backgroundPosition = x / Math.max(1, width - w) * 100 + '% ' + y / Math.max(1, height - h) * 100 + '%';
    };
    const show = () => {
      group.classList.toggle('reader-pair', !!pair?.matches);
      if (pair?.matches) {
        if (!change.contains(otherCrop)) change.replaceChildren(otherLabel, otherCrop);
        display(spot, label, crop, targets[0], ' 1 / 2');
        display(change, otherLabel, otherCrop, targets[1], ' 2 / 2');
        return;
      }
      display(spot, label, crop, cursor.current(), cursor.count());
      if (cursor.multiple) {
        change.removeAttribute('aria-haspopup');
        change.textContent = cursor.nextLabel();
        change.setAttribute('aria-label', change.textContent + '（手順 ' + number + '）');
      }
    };
    const cursor = spotCursor(targets, 0, show);
    // The live media query can change before its listener repaints the
    // buttons. Until then their roles and the focus target use the same layout.
    const showingPair = () => group.classList.contains('reader-pair');
    cursor.zoomButton = () => showingPair() && cursor.current() === targets[1] ? change : spot;
    const showTarget = (button, index) => {
      if (showingPair() && cursor.current() !== targets[index]) cursor.advance();
      if (button.isConnected) openZoom(button, 'spot');
    };
    change.addEventListener('click', () => {
      if (showingPair()) return showTarget(change, 1);
      cursor.advance();
      if (change.isConnected) revealControl(change);
    });
    spot.addEventListener('click', () => showTarget(spot, 0));
    pair?.addEventListener('change', () => {
      if (!group.isConnected) return;
      if (deadline <= Date.now()) { endAccess(true); return; }
      const focused = document.activeElement;
      const wasOnCrop = focused === spot || focused === change;
      // One narrow button changes the crop. Both wide buttons magnify.
      // Track the selected crop, not the physical button at that position.
      if (wasOnCrop && showingPair() &&
          cursor.current() !== targets[focused === change ? 1 : 0]) cursor.advance();
      else show();
      if (!wasOnCrop || !group.isConnected) return;
      const next = cursor.zoomButton();
      next.focus({ preventScroll:true });
      requestAnimationFrame(() => {
        if (next.isConnected && document.activeElement === next) revealControl(next);
      });
    }, {signal:imageController.signal});
    show(); image.parentElement.after(group);
    return cursor;
  }
  function render(data) {
    clearReader(); imageController = new AbortController(); const epoch = renderEpoch;
    const steps = Array.isArray(data.steps) ? data.steps : [];
    // Published step IDs identify an immutable snapshot without storing its text or access secrets.
    const firstId = steps[0]?.id || '';
    const nextKey = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(firstId) ? 'meccha.reader.position:' + firstId : '';
    if (positionKey !== nextKey || !positionKey) {
      currentIndex = 0;
      try { const saved = nextKey ? localStorage.getItem(nextKey) : null; if (saved !== null && /^\\d{1,5}$/.test(saved)) currentIndex = Number(saved); } catch {}
    }
    positionKey = nextKey; currentIndex = Math.max(0, Math.min(currentIndex, steps.length - 1));
    const color = /^#[0-9a-f]{6}$/i.test(data.branding?.themeColor || '') ? data.branding.themeColor : '#087f7a'; content.style.setProperty('--reader-accent', color);
    const layout = document.createElement('div'); layout.className = 'reader-layout';
    const toc = document.createElement('details'); toc.className = 'reader-toc'; toc.open = innerWidth > 760;
    const summary = document.createElement('summary'); summary.textContent = '手順一覧';
    toc.setAttribute('aria-label', '手順一覧');
    toc.addEventListener('keydown', event => {
      if (event.key === 'Escape' && innerWidth <= 760 && toc.open) {
        event.preventDefault(); toc.open = false; summary.focus({ preventScroll: true });
      }
    });
    const tocHeading = document.createElement('h2'); tocHeading.textContent = 'この手順書の内容';
    const help = document.createElement('p'); help.className = 'reader-toc-help'; help.id = 'reader-toc-help';
    help.textContent = '↑↓ で選び、Enter で表示';
    const links = document.createElement('ol'); links.setAttribute('aria-describedby', help.id);
    const progress = document.createElement('p'); progress.className = 'reader-progress'; toc.append(summary, tocHeading, help, links, progress);
    const documentBody = document.createElement('div'); documentBody.className = 'reader-document';
    const navigation = document.createElement('nav'); navigation.className = 'reader-navigation'; navigation.setAttribute('aria-label', '手順の前後移動');
    const button = (text, className) => { const element = document.createElement('button'); element.type = 'button'; element.className = className; element.textContent = text; return element; };
    const previous = button('前の手順', 'reader-previous'), next = button('次の手順', 'reader-next');
    const returnToStep = button('', 'reader-return');
    returnToStep.title = 'この手順の先頭に戻る';
    const current = document.createElement('span'); current.className = 'reader-current'; current.setAttribute('role', 'status'); current.setAttribute('aria-live', 'polite');
    returnToStep.append(current);
    navigation.append(returnToStep, previous, next);
    const meter = document.createElement('progress'); meter.className = 'reader-meter';
    meter.max = Math.max(steps.length, 1); meter.setAttribute('aria-label', '手順の進み具合');
    navigation.append(meter);
    const documentHeader = document.createElement('header'); documentHeader.className = 'reader-document-header';
    const dock = document.createElement('div'); dock.className = 'reader-dock'; dock.append(navigation);
    const outline = document.createElement('div'); outline.className = 'reader-outline';
    const pictureJump = button('', 'reader-picture-jump'); pictureJump.hidden = true;
    outline.append(toc, pictureJump);
    const title = document.createElement('h2'); title.textContent = data.title || '手順書'; documentHeader.append(title); documentBody.append(documentHeader, dock); layout.append(outline, documentBody); content.append(layout);
    const edition = document.createElement('p'); edition.className = 'reader-edition';
    const badge = document.createElement('strong'); badge.textContent = '配布版';
    edition.append(badge, 'リンク作成後の変更は反映されません。');
    documentHeader.append(edition);
    const printHeading = document.createElement('div'); printHeading.className = 'reader-print-heading';
    printHeading.setAttribute('aria-hidden', 'true');
    printHeading.dataset.heading = globalThis.MecchaImageTools?.repeatedPrintTitle?.(title.textContent) || '手順書';
    documentBody.prepend(printHeading);
    if (data.branding?.logoId) {
      imagePending++; const logo = document.createElement('img'); logo.className = 'reader-team-logo'; logo.alt = 'チームのロゴ'; logo.hidden = true; documentHeader.prepend(logo);
      fetch('/s/api/logos/' + encodeURIComponent(data.branding.logoId), { headers: { 'X-Share-Grant': grant }, credentials: 'same-origin', cache: 'no-store', signal: imageController.signal }).then(async response => {
        if (!checkAssetResponse(response, epoch)) return;
        const blob = await response.blob(); if (epoch !== renderEpoch) return;
        const url = URL.createObjectURL(blob); objectUrls.add(url); logo.src = url; await logo.decode(); if (epoch === renderEpoch) logo.hidden = false;
      }).catch(() => {
        if (epoch !== renderEpoch) return;
        imageFailures++;
        const warning = document.createElement('p');
        warning.className = 'share-image-error';
        warning.textContent = 'チームのロゴを読み込めませんでした。元の共有リンクから開き直してください。';
        documentHeader.append(warning);
      }).finally(() => { if (epoch === renderEpoch) { imagePending--; updatePrint(); } });
    }
    printButton = button('PDF / 印刷', 'reader-print'); printButton.disabled = true;
    printButton.addEventListener('click', () => { if (deadline <= Date.now()) { endAccess(true); return; } if (!content.hidden && !imagePending && !imageFailures) window.print(); });
    printButton.setAttribute('aria-label', 'PDF / 印刷');
    printButton.title = 'PDF / 印刷';
    navigation.insertBefore(printButton, previous);
    const printNote = document.createElement('p'); printNote.className = 'reader-print-note'; printNote.setAttribute('role', 'status'); const findImage = button('', 'reader-find-image');
    findImage.hidden = true;
    const strip = document.createElement('div'); strip.className = 'reader-preparation'; strip.hidden = true;
    const remaining = document.createElement('span'); remaining.className = 'reader-remaining';
    strip.append(printNote, remaining, findImage); dock.append(strip);
    if (data.description) { const description = document.createElement('p'); description.className = 'reader-description'; description.textContent = data.description; documentHeader.append(description); }
    const dialog = document.createElement('dialog'); dialog.className = 'reader-image-dialog'; dialog.setAttribute('aria-labelledby', 'reader-zoom-title');
    const dialogTitle = document.createElement('h2'); dialogTitle.id = 'reader-zoom-title'; dialogTitle.textContent = '画像を拡大して確認';
    const toolbar = document.createElement('div'); toolbar.className = 'reader-zoom-toolbar';
    const fit = button('全体表示', 'reader-zoom-fit'), enlarge = button('200%', 'reader-zoom-double');
    const actual = button('原寸表示', 'reader-zoom-actual'), close = button('閉じる', 'reader-zoom-close');
    const spotZoom = button('注目箇所', 'reader-zoom-spot'), more = button('次の箇所', 'reader-zoom-more');
    const zoomHeading = document.createElement('div'); zoomHeading.className = 'reader-zoom-heading'; zoomHeading.append(dialogTitle, close);
    toolbar.append(fit, enlarge, actual, spotZoom, more);
    const hint = document.createElement('p'); hint.className = 'reader-zoom-hint'; hint.id = 'reader-zoom-hint';
    const stage = document.createElement('div'); stage.className = 'reader-image-stage'; stage.tabIndex = 0; stage.setAttribute('aria-label', '拡大画像。矢印キーで表示位置を移動');
    stage.setAttribute('role', 'group'); stage.setAttribute('aria-describedby', hint.id);
    const enlargedImage = document.createElement('img'); enlargedImage.className = 'reader-zoom-image'; enlargedImage.alt = '手順の拡大画像'; enlargedImage.draggable = false; stage.append(enlargedImage); dialog.append(zoomHeading, toolbar, hint, stage); document.body.append(dialog);
    let zoomTrigger = null, zoomSource = null, zoomSpots = null, drag = null;
    let zoomView = null;
    const setZoom = (requested, center) => {
      if (!zoomSource || epoch !== renderEpoch) return;
      if (deadline <= Date.now()) { endAccess(true); return; }
      let mode = requested;
      const target = zoomSpots?.current();
      spotZoom.hidden = !target; more.hidden = !zoomSpots?.multiple;
      if (target) spotZoom.textContent = '注目箇所' + zoomSpots.count();
      if (!more.hidden) more.textContent = zoomSpots.nextAction();
      hint.textContent = mode === 'fit' ? '画像の読みたい箇所を押すと拡大します' : 'スクロールや矢印キーで移動できます';

      // Practice opens at a readable scale. Keep the origin on axes where the
      // active mark fits, and reveal the mark on the others before any manual pan.
      const overview = mode === 'context';
      if (overview) mode = zoomSource.naturalWidth > stage.offsetWidth * 2 || zoomSource.naturalHeight > stage.offsetHeight * 2 ? 'actual' : '200';
      stage.dataset.zoom = mode;
      const width = zoomSource.naturalWidth, height = zoomSource.naturalHeight;
      const fitted = Math.min(stage.offsetWidth / width, stage.offsetHeight / height, 1);
      const focused = target ? Math.max(fitted, Math.min(3,
        (stage.offsetWidth - 24) / (target.width * width + 28),
        (stage.offsetHeight - 24) / (target.height * height + 28))) : fitted;
      const ratio = mode === 'actual' ? 1 : mode === '200' ? fitted * 2 : mode === 'spot' ? focused : fitted;
      enlargedImage.style.width = Math.max(1, width * ratio) + 'px';
      enlargedImage.style.height = Math.max(1, height * ratio) + 'px';
      fit.setAttribute('aria-pressed', String(mode === 'fit'));
      enlarge.setAttribute('aria-pressed', String(mode === '200'));
      actual.setAttribute('aria-pressed', String(mode === 'actual'));
      spotZoom.setAttribute('aria-pressed', String(mode === 'spot'));
      if (center && mode !== 'fit') {
        stage.scrollTo(center.x * width * ratio - stage.clientWidth / 2, center.y * height * ratio - stage.clientHeight / 2);
      } else if (target && mode !== 'fit') {
        const area = overview ? zoomSpots.context(width * ratio, height * ratio, stage.clientWidth, stage.clientHeight) : target;
        const offset = (start, length, visible) => {
          if (overview && start + length + 12 <= visible) return 0;
          if (overview && length > visible) return Math.max(0, start - Math.min(12, visible / 4));
          return start + (length - visible) / 2;
        };
        stage.scrollTo(offset(area.x * width * ratio, area.width * width * ratio, stage.clientWidth),
          offset(area.y * height * ratio, area.height * height * ratio, stage.clientHeight));
      } else stage.scrollTo(0, 0);
      zoomView = { requested, center, left: stage.scrollLeft, top: stage.scrollTop, width: stage.clientWidth, height: stage.clientHeight };
    };
    spotZoom.addEventListener('click', () => { if (zoomSpots) setZoom('spot'); });
    more.addEventListener('click', () => { if (zoomSpots) { zoomSpots.advance(); setZoom('spot'); } });
    fit.addEventListener('click', () => setZoom('fit'));
    enlargedImage.addEventListener('click', event => {
      if (!dialog.open || !zoomSource || stage.dataset.zoom !== 'fit' || event.detail !== 1) return;
      const rect = enlargedImage.getBoundingClientRect();
      setZoom(rect.width * 2 < zoomSource.naturalWidth ? 'actual' : '200', {
        x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height
      });
    });
    enlarge.addEventListener('click', () => setZoom('200'));
    actual.addEventListener('click', () => setZoom('actual'));
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
      const move = { ArrowLeft: [-90, 0], ArrowRight: [90, 0], ArrowDown: [0, 90], ArrowUp: [0, -90] }[event.key];
      if (!move) return;
      event.preventDefault();
      stage.scrollBy(...move);
    });
    // Remember only the viewport coordinates of a manual pan. Recompute a
    // fitted or untouched spot view from the source dimensions on rotation.
    stage.addEventListener('scroll', () => {
      if (!zoomView || !dialog.open || zoomView.width !== stage.clientWidth || zoomView.height !== stage.clientHeight) return;
      if (stage.scrollLeft === zoomView.left && stage.scrollTop === zoomView.top) return;
      zoomView.left = stage.scrollLeft; zoomView.top = stage.scrollTop;
      zoomView.center = { x: (stage.scrollLeft + stage.clientWidth / 2) / stage.scrollWidth,
        y: (stage.scrollTop + stage.clientHeight / 2) / stage.scrollHeight };
    }, { passive: true });
    const resizeZoom = () => { if (dialog.open && zoomView) setZoom(zoomView.requested, zoomView.center); };
    addEventListener('resize', resizeZoom, {signal:imageController.signal});
    dialog.addEventListener('close', () => {
      if (dialog.open || epoch !== renderEpoch) return;
      const back = zoomTrigger?.closest('.reader-spots') ? zoomSpots?.zoomButton() : zoomTrigger;
      // Native focus restoration can precede the queued close event.
      // A newer choice made by the reader takes precedence.
      const focused = document.activeElement;
      const restore = focused === document.body || focused === zoomTrigger || focused === back || dialog.contains(focused);
      zoomTrigger = null;
      document.body.classList.remove('reader-zoom-open'); enlargedImage.removeAttribute('src'); zoomSource = null; zoomSpots = null; drag = null; zoomView = null;
      if (restore && !content.hidden && back?.isConnected) {
        back.focus({ preventScroll:true });
        if (back.closest('.reader-spots')) revealControl(back);
      }
    });
    stage.addEventListener('pointerdown', event => { if (stage.dataset.zoom === 'fit' || event.button !== 0 || event.pointerType === 'touch') return; drag = { x: event.clientX, y: event.clientY, left: stage.scrollLeft, top: stage.scrollTop }; stage.setPointerCapture(event.pointerId); event.preventDefault(); stage.focus(); });
    stage.addEventListener('pointermove', event => { if (drag) { stage.scrollLeft = drag.left + drag.x - event.clientX; stage.scrollTop = drag.top + drag.y - event.clientY; } });
    stage.addEventListener('pointerup', () => { drag = null; }); stage.addEventListener('pointercancel', () => { drag = null; }); stage.addEventListener('lostpointercapture', () => { drag = null; });
    const items = [], tocLinks = [], zoomForStep = [];
    // Visiting a failed image is a detour. Keep the existing bookmark
    // until the reader chooses a different step or scrolls on.
    const backToReading = button('', 'reader-back-to-reading');
    let lastIndex = -1, readingIndex = null;
    const leaveDetour = () => { readingIndex = null; backToReading.remove(); };
    const tabStop = link => {
      const old = links.querySelector('a[tabindex="0"]');
      if (old && old !== link) old.tabIndex = -1;
      if (link) link.tabIndex = 0;
    };
    let targetY = null;
    // A title or introduction can fill a small screen. Let readers reach the
    // first heading from the dock before offering to advance past it.
    const needsFirstStep = () => {
      if (currentIndex !== 0 || targetY !== null || !items.length) return false;
      const heading = items[0].querySelector('h3').getBoundingClientRect();
      return heading.top + Math.min(heading.height, 48) > innerHeight - 12;
    };
    // A short screen may show the entire instruction and none of its image.
    // Offer only an already loaded control, independent of the retry shortcut.
    const pictureControl = () => items[currentIndex]?.querySelector('.reader-spot, .reader-image-zoom:enabled');
    const updatePictureJump = () => {
      const control = innerWidth <= 760 && !needsFirstStep() && pictureControl();
      const rect = control && control.getBoundingClientRect();
      // A visible label does not mean the close-up below it is visible too.
      const below = rect && rect.top + Math.min(rect.height, Math.max(44, innerHeight - dock.getBoundingClientRect().bottom - 12)) > innerHeight + .5;
      if (!below && document.activeElement !== pictureJump) {
        if (!pictureJump.hidden) pictureJump.hidden = true;
        return;
      }
      const label = '手順' + (currentIndex + 1) + 'の画像へ';
      if (pictureJump.textContent !== label) pictureJump.textContent = label;
      if (pictureJump.hidden) pictureJump.hidden = false;
    };
    const updateNext = () => {
      const start = needsFirstStep();
      if (start !== next.hasAttribute('data-start')) {
        next.toggleAttribute('data-start', start);
        next.textContent = start ? '手順1へ' : '次の手順';
      }
      next.disabled = !steps.length || (!start && currentIndex === steps.length - 1);
      updatePictureJump();
    };
    const select = index => {
      currentIndex = Math.max(0, Math.min(index, steps.length - 1));
      if (currentIndex === lastIndex) return;
      current.textContent = steps.length ? (currentIndex + 1) + ' / ' + steps.length : '0 / 0';
      returnToStep.disabled = !steps.length;
      returnToStep.setAttribute('aria-label', '手順 ' + current.textContent + '。この手順の先頭に戻る');
      progress.textContent = '全 ' + steps.length + ' 手順';
      meter.value = steps.length ? currentIndex + 1 : 0;
      previous.disabled = !steps.length || currentIndex === 0; updateNext();
      tocLinks[lastIndex]?.removeAttribute('aria-current');
      items[lastIndex]?.removeAttribute('data-current');
      tocLinks[currentIndex]?.setAttribute('aria-current', 'step');
      if (!links.contains(document.activeElement)) tabStop(tocLinks[currentIndex]);
      items[currentIndex]?.setAttribute('data-current', 'true');
      lastIndex = currentIndex;
      try { if (positionKey && steps.length && readingIndex === null) localStorage.setItem(positionKey, String(currentIndex)); } catch {}
    };
    const revealCurrentLink = () => {
      if (!toc.open) return;
      const rail = innerWidth <= 760 ? links : toc;
      const link = links.querySelector('a[tabindex="0"]'); if (!link || !rail.clientHeight) return;
      const row = link.getBoundingClientRect(), viewport = rail.getBoundingClientRect();
      if (row.top < viewport.top + 8) rail.scrollTop += row.top - viewport.top - 8;
      else if (row.bottom > Math.min(viewport.bottom, innerHeight) - 8) rail.scrollTop += row.bottom - Math.min(viewport.bottom, innerHeight) + 8;
    };
    toc.addEventListener('toggle', () => { if (toc.open) revealCurrentLink(); });
    // Browsing the outline must not change the article or its saved position.
    links.addEventListener('focusin', event => {
      const link = event.target.closest('a');
      if (link) { tabStop(link); revealCurrentLink(); }
    });
    links.addEventListener('focusout', event => {
      if (links.contains(event.relatedTarget)) return;
      tabStop(tocLinks[currentIndex]);
      revealCurrentLink();
    });
    links.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing || event.defaultPrevented) return;
      const at = tocLinks.indexOf(event.target);
      if (at < 0) return;
      const to = event.key === 'ArrowDown' ? Math.min(at + 1, tocLinks.length - 1)
        : event.key === 'ArrowUp' ? Math.max(at - 1, 0)
        : event.key === 'Home' ? 0 : event.key === 'End' ? tocLinks.length - 1 : null;
      if (to === null) return;
      event.preventDefault();
      tocLinks[to].focus({ preventScroll: true });
    });
    toc.addEventListener('focusout', event => {
      if (innerWidth <= 760 && event.relatedTarget && !toc.contains(event.relatedTarget)) toc.open = false;
    });
    // The dock scrolls with the page until it sticks to the top.
    const dockInset = () => dock.offsetHeight + (innerWidth <= 760 ? summary.offsetHeight : 0);
    const revealControl = control => {
      // Keep the switch in reach while revealing its newly selected crop.
      const rect = control.getBoundingClientRect();
      const crop = control.matches('.reader-switch-spot') && control.closest('.reader-spots').querySelector('.reader-crop');
      const bottom = crop ? Math.max(rect.bottom, crop.getBoundingClientRect().bottom) : rect.bottom;
      const top = dockInset() + 6;
      if (rect.top >= top && bottom <= innerHeight - 6) return;
      const delta = rect.top < top ? rect.top - top : Math.min(rect.top - top, bottom - innerHeight + 6);
      window.scrollBy({ top: delta, behavior: 'instant' });
      targetY = items[currentIndex]?.contains(control) ? scrollY : null;
      if (crop) updatePictureJump();
    };
    // A short last section can clamp several headings to the same scroll position.
    // Keep the step the reader explicitly chose until they scroll again.
    const alignHeading = (focus = false) => {
      const heading = items[currentIndex]?.querySelector('h3');
      if (heading) {
        // Explicit navigation owns the anchor as earlier images resize.
        // On manual scrolling give it back to the browser.
        documentBody.setAttribute('data-at-heading', '');
        window.scrollTo({top: Math.max(0, scrollY + heading.getBoundingClientRect().top - dockInset() - 20), behavior: 'instant'});
        targetY = scrollY;
        if (focus) heading.focus({ preventScroll: true });
        else if (items[currentIndex].contains(document.activeElement) && document.activeElement.matches('button')) revealControl(document.activeElement);
        updateNext();
      }
      revealCurrentLink();
    };
    const go = (index, focus = false, detour = false) => {
      if (!detour && index !== currentIndex) leaveDetour();
      select(index); if (innerWidth <= 760) toc.open = false;
      alignHeading(focus);
    };
    // After reflow a portrait scroll offset can be several steps past the
    // selected heading in landscape. Re-anchor before scroll tracking runs.
    let width = innerWidth, short = innerHeight <= 500;
    addEventListener('resize', () => {
      if (epoch !== renderEpoch || content.hidden) return;
      if ((width <= 760) !== (innerWidth <= 760)) {
        const hadFocus = toc.contains(document.activeElement) || document.activeElement === pictureJump;
        toc.open = innerWidth > 760;
        if (hadFocus) (toc.open ? tocLinks[currentIndex] : summary)?.focus({ preventScroll: true });
      }
      const reflow = width !== innerWidth || short !== (innerHeight <= 500);
      width = innerWidth; short = innerHeight <= 500;
      if (reflow && (targetY !== null || currentIndex > 0)) alignHeading();
      else revealCurrentLink();
      updateNext();
    }, { signal: imageController.signal });
    const dockSize = new ResizeObserver(() => {
      if (epoch !== renderEpoch || content.hidden) return;
      if (targetY !== null && Math.abs(scrollY - targetY) < 1) alignHeading();
      else updateNext();
    });
    dockSize.observe(dock); dockSize.observe(documentHeader);
    // Reserve each pending slot before enabling print or practice. Work is
    // local to this render and prioritized again whenever a slot is released.
    const queue = [];
    let running = 0, fetching = 0, scheduled = 0;
    const drain = () => {
      if (epoch !== renderEpoch || content.hidden || !queue.length) return;
      if (deadline <= Date.now()) { endAccess(true); return; }
      // Bound simultaneous requests and allow two extra paints to overlap.
      while (queue.length && fetching < 8 && running < 10) {
        // Reserve one of each eight starts for the oldest remaining asset.
        // A slow cover can then load alongside a restored chapter at the end.
        const inOrder = scheduled++ % 8 === 1;
        const closest = queue[0].retry || inOrder ? 0 : queue.reduce((best, job, i) =>
          Math.abs(job.index - currentIndex) < Math.abs(queue[best].index - currentIndex) ? i : best, 0);
        const [job] = queue.splice(closest, 1);
        running++; fetching++;
        void job.load(() => { fetching--; drain(); }).finally(() => { running--; drain(); });
      }
    };
    findImage.addEventListener('click', () => {
      if (epoch !== renderEpoch || content.hidden || dialog.open) return;
      if (deadline <= Date.now()) { endAccess(true); return; }
      const retry = documentBody.querySelector('.share-image-retry:not([hidden])');
      if (!retry) return;
      const index = Number(retry.closest('.share-step').dataset.index);
      if (index !== currentIndex) {
        readingIndex ??= currentIndex;
        if (index === readingIndex) leaveDetour();
        else {
          backToReading.textContent = '読んでいた手順 ' + (readingIndex + 1) + ' に戻る';
          retry.closest('.share-step-image-card').before(backToReading);
        }
      }
      go(index, false, true);
      retry.focus({ preventScroll: true });
      revealControl(retry);
    });
    backToReading.addEventListener('click', () => {
      if (epoch !== renderEpoch || content.hidden || dialog.open || readingIndex === null) return;
      if (deadline <= Date.now()) { endAccess(true); return; }
      go(readingIndex, true);
    });
    pictureJump.addEventListener('blur', updatePictureJump);
    pictureJump.addEventListener('click', () => {
      if (epoch !== renderEpoch || content.hidden || dialog.open) return;
      if (deadline <= Date.now()) { endAccess(true); return; }
      const control = pictureControl();
      if (!control) return;
      toc.open = false;
      control.focus({ preventScroll: true });
      alignHeading();
    });
    returnToStep.addEventListener('click', () => go(currentIndex, true));
    previous.addEventListener('click', () => {
      go(currentIndex - 1, currentIndex === 1);
    });
    next.addEventListener('click', () => {
      if (next.hasAttribute('data-start') || needsFirstStep()) { go(0, true); return; }
      go(currentIndex + 1, currentIndex === steps.length - 2);
    });
    for (const [index, step] of steps.entries()) {
      const item = document.createElement('section'); item.className = 'share-step'; item.setAttribute('aria-labelledby', 'share-step-' + (index + 1)); item.id = 'reader-step-' + (index + 1); item.dataset.index = String(index);
      const number = String(index + 1), caption = step.title || '手順';
      const badge = document.createElement('span'); badge.className = 'reader-number'; badge.textContent = number;
      badge.setAttribute('aria-hidden', 'true');
      const heading = document.createElement('h3'); heading.id = 'share-step-' + number; heading.tabIndex = -1;
      heading.setAttribute('aria-label', '手順 ' + number + '：' + caption);
      const headingText = document.createElement('span'); headingText.textContent = caption;
      heading.append(badge, headingText); item.append(heading); items.push(item);
      const li = document.createElement('li'), link = document.createElement('a');
      const linkTitle = document.createElement('span'); linkTitle.className = 'reader-link-title'; linkTitle.textContent = caption;
      link.href = '#' + item.id; link.title = caption; link.setAttribute('aria-label', '手順 ' + number + '：' + caption);
      link.tabIndex = -1;
      link.append(badge.cloneNode(true), linkTitle);
      link.addEventListener('click', event => { event.preventDefault(); go(index, true); });
      li.append(link); links.append(li); tocLinks.push(link);
      const instruction = readerInstruction(step);
      if (instruction.trim()) {
        const text = document.createElement('p'); text.textContent = instruction; item.append(text);
      }
      if (step.assetId) {
        const card = document.createElement('div'); card.className = 'share-step-image-card';
        const status = document.createElement('p'); status.className = 'share-image-status'; status.textContent = '画像を読み込んでいます…';
        const error = document.createElement('p'); error.className = 'share-image-error'; error.hidden = true;
        const retry = button('画像をもう一度読み込む', 'share-image-retry'); retry.hidden = true;
        const zoom = button('画像全体を拡大', 'reader-image-zoom'); zoom.disabled = true; zoom.setAttribute('aria-label', '手順 ' + (index + 1) + ' の画像全体を拡大');
        zoom.setAttribute('aria-haspopup', 'dialog');
        const frame = document.createElement('div'); frame.className = 'reader-image-frame';
        const image = document.createElement('img'); image.alt = '手順 ' + number + ' の画像';
        image.addEventListener('click', () => zoom.click()); image.loading = 'eager'; frame.append(image);
        let spots = null;
        const openZoom = (trigger, mode, cursor = spots) => {
          if (deadline <= Date.now()) { endAccess(true); return; }
          if (content.hidden || zoom.disabled || dialog.open || epoch !== renderEpoch) return;
          zoomTrigger = trigger; zoomSource = image; zoomSpots = cursor;
          dialogTitle.textContent = '手順 ' + number + ' の画像';
          // Reuse only the already displayed, annotated image. No request for the source asset.
          enlargedImage.src = image.src;
          dialog.showModal(); document.body.classList.add('reader-zoom-open');
          setZoom(mode); close.focus();
        };
        zoom.addEventListener('click', () => openZoom(zoom, 'fit'));
        zoomForStep[index] = (trigger, active) => openZoom(trigger, 'context', spots?.forPractice(active));
        const load = async releaseTransfer => {
          await loadImage(image, step.assetId, status, error, retry, zoom, step.annotations || [], releaseTransfer);
          if (epoch !== renderEpoch) return;
          const keepHeading = index < currentIndex && targetY !== null && Math.abs(scrollY - targetY) < 2;
          const wide = !image.hidden && image.naturalWidth / image.naturalHeight > 16 / 9;
          if (wide) frame.style.setProperty('--image-ratio', String(Math.min(4, image.naturalWidth / image.naturalHeight)));
          if (!image.hidden && !zoom.disabled && step.annotations?.length) {
            spots = addSpots(image, step.annotations, number, openZoom, revealControl);
          }
          if (keepHeading && (wide || spots || image.hidden)) alignHeading();
          if (currentIndex === index) updatePictureJump();
          if (document.activeElement === card && currentIndex === index) {
            const target = !retry.hidden ? retry : item.contains(backToReading) ? backToReading : zoom;
            target.focus({ preventScroll: true });
            revealControl(target);
          }
        };
        retry.addEventListener('keydown', event => {
          if (event.repeat && event.key === 'Enter') event.preventDefault();
        });
        retry.addEventListener('click', () => {
          if (epoch !== renderEpoch || retry.hidden || image.dataset.failed !== 'true') return;
          if (document.activeElement === retry) {
            card.tabIndex = -1;
            card.focus({ preventScroll: true });
          }
          imageFailures--; delete image.dataset.failed;
          imagePending++; status.hidden = false; retry.hidden = error.hidden = true;
          queue.unshift({ index, load, retry: true });
          updatePrint(); drain();
        });
        const imageState = document.createElement('div'); imageState.className = 'reader-image-state'; imageState.append(status, error, retry);
        card.append(imageState, frame, zoom); item.append(card);
        image.hidden = true; imagePending++;
        queue.push({ index, load });
      } else { const empty = document.createElement('p'); empty.className = 'share-image-empty'; empty.textContent = 'この手順には画像がありません。'; item.append(empty); }
      documentBody.append(item);
    }
    let scrollFrame = 0;
    const readingBlocked = () => content.hidden || dialog.open || document.body.classList.contains('reader-practice-open');
    const onScroll = () => {
      if (scrollFrame || readingBlocked()) return;
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = 0; if (epoch !== renderEpoch || readingBlocked()) return;
        if (targetY !== null && Math.abs(scrollY - targetY) < 2) return;
        targetY = null;
        documentBody.removeAttribute('data-at-heading');
        const threshold = dock.getBoundingClientRect().bottom + 24;
        let selected = 0; for (const [i, item] of items.entries()) { if (item.getBoundingClientRect().top <= threshold) selected = i; else break; }
        if (items.length && scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 2) selected = items.length - 1;
        if (selected !== currentIndex) { leaveDetour(); select(selected); revealCurrentLink(); }
        else if (currentIndex === 0) updateNext();
        else updatePictureJump();
      });
    };
    addEventListener('scroll', onScroll, { passive: true });
    const detachPractice = attachPractice(steps, items, navigation, button, zoomForStep, go, () => {
      if (epoch !== renderEpoch || content.hidden || document.visibilityState === 'hidden') return false;
      if (deadline <= Date.now()) { endAccess(true); return false; }
      return !imagePending && !imageFailures;
    });
    const practiceLaunch = navigation.querySelector('.reader-practice');
    if (practiceLaunch) {
      const note = document.createElement('p'); note.className = 'reader-practice-note'; note.id = 'reader-practice-note';
      const lead = document.createElement('strong'); lead.textContent = '画像で練習できます';
      const reset = document.createElement('span'); reset.textContent = 'タブを離れると練習は最初からになります。';
      note.append(lead, reset); documentHeader.append(note);
      practiceLaunch.setAttribute('aria-describedby', practiceLaunch.getAttribute('aria-describedby') + ' ' + note.id);
    }
    cleanupReader = () => {
      if (readingIndex !== null) currentIndex = readingIndex;
      queue.length = 0; dockSize.disconnect(); detachPractice(); removeEventListener('scroll', onScroll);
      cancelAnimationFrame(scrollFrame); if (dialog.open) dialog.close(); dialog.remove(); document.body.classList.remove('reader-zoom-open');
    };
    content.hidden = false; select(currentIndex); updatePrint();
    if (currentIndex > 0) go(currentIndex);
    drain();
  }
  async function revalidate() {
    if (!grant || document.visibilityState === 'hidden') return;
    if (deadline <= Date.now()) { endAccess(true); return; }
    const epoch = ++accessEpoch; accessController?.abort(); accessController = new AbortController(); clearReader(); setState('validating'); setMessage('閲覧権限を確認しています。');
    try {
      const data = await request('/s/api/content', { method: 'POST', headers: { 'X-Share-Grant': grant }, body: '{}', signal: accessController.signal });
      if (epoch !== accessEpoch || document.visibilityState === 'hidden') return;
      if (!armExpiry(data?.expiresAt)) return;
      // Settle the final message height before restoring the selected heading.
      auth.hidden = true; setMessage('共有された手順書を表示しています。'); render(data); setState('ready');
    } catch (failure) {
      if (epoch !== accessEpoch || failure.name === 'AbortError') return;
      if (deadline <= Date.now()) { endAccess(true); return; }
      if (failure.status === 401 || failure.status === 403) { endAccess(false); return; }
      clearReader(); setState('interrupted'); setMessage('通信できず、閲覧権限を確認できません。接続を確認して再試行してください。');
      const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'reader-access-retry'; retry.textContent = '閲覧権限を再確認'; retry.addEventListener('click', revalidate); message.append(retry);
    }
  }
  function suspend() {
    if (!grant) return;
    accessEpoch++; accessController?.abort(); clearReader(); setState('suspended'); setMessage('戻ると閲覧権限を再確認します。');
  }
  function resume() { if (grant && content.dataset.accessState !== 'validating') revalidate(); }
  function start() {
    showAuthError(''); submit.textContent = '手順書を表示する';
    if (!validSecret(token)) {
      token = ''; setState('reopen');
      const reason = document.createElement('strong');
      reason.textContent = '共有リンクを確認できません';
      message.dataset.kind = 'reopen';
      message.replaceChildren(reason, 'メールやチャットに届いた元の共有リンクから開き直してください。見つからなければ、共有元にリンクの再送を依頼してください。');
      return;
    }
    auth.hidden = false; setState('locked'); setMessage('パスコードを入力してください。');
  }
  submit.addEventListener('click', async () => {
      if (!validSecret(token) || submit.disabled) return;
      if (!passcode.value) { showAuthError('パスコードを入力してください。'); return; }
      const attempt = ++authEpoch; submit.disabled = true; submit.textContent = '確認しています…'; showAuthError('');
      try {
        const result = await request('/s/api/resolve', { method: 'POST', headers: { 'X-Share-Token': token }, body: JSON.stringify({ passcode: passcode.value }) });
        if (attempt !== authEpoch) return;
        if (!validSecret(result?.grant)) throw new Error('invalid grant');
        grant = result.grant; passcode.value = ''; token = ''; auth.hidden = true;
        if (!armExpiry(result.expiresAt)) return;
        if (document.visibilityState === 'hidden') { suspend(); return; }
        await revalidate();
      } catch (failure) {
        if (attempt !== authEpoch) return;
        if (grant) { endAccess(false); return; }
        showAuthError(failure.status === 429 ? '試行回数が多いため、時間をおいてください。'
          : !failure.status || failure.status >= 500 ? '接続を確認して、もう一度お試しください。'
          : '共有リンクまたはパスコードを確認してください。');
      } finally { if (attempt === authEpoch) { submit.disabled = false; submit.textContent = '手順書を表示する'; } }
  });
  addEventListener('hashchange', (event) => {
    // A later navigation can supersede this event before it is dispatched.
    if (event.newURL && event.newURL !== location.href) return;
    const incoming = location.hash.startsWith('#token=') ? location.hash.slice(7) : '';
    history.replaceState(null, '', location.pathname);
    // An incomplete link must discard the previous reader and pending attempts too.
    accessEpoch++; authEpoch++; accessController?.abort(); clearTimeout(expiryTimer); clearReader();
    positionKey = ''; currentIndex = 0;
    grant = ''; deadline = 0; token = incoming; passcode.value = ''; auth.hidden = true; submit.disabled = false; start();
  });
  passcode.addEventListener('input', () => showAuthError(''));
  passcode.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing && !submit.disabled) submit.click(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') suspend(); else resume(); });
  addEventListener('pagehide', suspend); addEventListener('pageshow', resume); start();
})();`;

async function rateLimit(request: Request, env: ShareLinkEnv, tokenHash: string): Promise<void> {
  if (!env.SHARE_AUTH_RATE_LIMITER) throw new ShareError(503, "SHARE_RATE_LIMIT_UNAVAILABLE", "共有確認を一時停止しています。");
  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",", 1)[0]?.trim() ?? "unknown";
  const ipHash = await sha256Hex(ip);
  const [ipResult, linkResult] = await Promise.all([
    env.SHARE_AUTH_RATE_LIMITER.limit({ key: `ip:${ipHash}` }),
    env.SHARE_AUTH_RATE_LIMITER.limit({ key: `link:${tokenHash}` })
  ]);
  if (!ipResult.success || !linkResult.success) throw new ShareError(429, "SHARE_RATE_LIMITED", "試行回数が多いため、時間をおいてください。");
}

interface ShareRow { id: string; workspace_id: string; manual_id: string; published_revision_id: string; source_draft_revision_id: string; source_content_version: string; token_hash: string; passcode_salt: string; passcode_hash: string; expires_at: string; revoked_at: string | null; created_by: string; operation_id: string; }
interface GrantRow { id: string; share_link_id: string; token_hash: string; workspace_id: string; manual_id: string; published_revision_id: string; expires_at: string; }

// A workspace switch or a second login in another tab must not silently
// change who performs a confirmed operation. This header is only a precondition.
function checkManagerSession(request: Request, actorId: string, required = false): void {
  const expected = request.headers.get("X-Expected-User-Id");
  if ((required || expected !== null) && expected !== actorId) {
    throw new ShareError(403, "SHARE_SESSION_CHANGED", "ログイン中のアカウントを確認し、一覧を開き直してください。");
  }
}

const SHARE_MANAGERS = `
  SELECT wm.workspace_id, wm.application_id, wm.role
  FROM workspace_members wm
  JOIN identities i ON i.application_id = wm.application_id AND i.status = 'active'
  JOIN workspaces w ON w.id = wm.workspace_id AND w.status = 'active'
  WHERE wm.workspace_id = ?1 AND wm.application_id = ?2
    AND wm.status = 'active' AND wm.role IN ('owner','admin','editor')
`;

function searchBoundary(value: unknown): { createdAt: string; shareLinkId: string } | null {
  if (value === undefined) return null;
  const invalid = new ShareError(400, "SHARE_CURSOR_INVALID", "一覧の先頭からやり直してください。");
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 2) throw invalid;
  const { createdAt, shareLinkId } = value as Record<string, unknown>;
  if (typeof createdAt !== "string" || !Number.isFinite(Date.parse(createdAt)) ||
      new Date(createdAt).toISOString() !== createdAt) throw invalid;
  return { createdAt, shareLinkId: id(shareLinkId, "SHARE_CURSOR_INVALID") };
}

interface ManagedShareRow {
  role: "owner" | "admin" | "editor";
  manual_id: string | null;
  id: string | null;
  issued_title: string;
  current_title: string;
  created_at: string;
  expires_at: string;
}

// Read-only POST keeps the query out of the URL. The left join distinguishes
// a permitted search with no matches from a lost membership in the same read.
async function searchShares(request: Request, env: ShareLinkEnv, workspaceId: string): Promise<Response> {
  assertSameOrigin(request, env);
  const { actorId, database } = await actor(request, env);
  checkManagerSession(request, actorId, true);
  const body = await readJson(request);
  const query = body.query === undefined ? "" : body.query;
  if (Object.keys(body).some(key => key !== "query" && key !== "after") ||
      typeof query !== "string" || Array.from(query).length > 200 || /[\u0000-\u001f\u007f-\u009f]/u.test(query)) {
    throw new ShareError(400, "SHARE_QUERY_INVALID", "題名または控え番号を200文字以内で指定してください。");
  }
  const after = searchBoundary(body.after);
  const limit = 20;
  const page = await database.prepare(`
    WITH manager AS (${SHARE_MANAGERS}), matches AS (
      SELECT s.id, s.manual_id, r.title AS issued_title, d.title AS current_title, s.created_at, s.expires_at
      FROM manager a
      JOIN share_links s ON s.workspace_id = a.workspace_id AND s.revoked_at IS NULL
      JOIN manuals m ON m.id = s.manual_id AND m.workspace_id = s.workspace_id AND m.archived_at IS NULL
      JOIN manual_revisions r ON r.id = s.published_revision_id AND r.workspace_id = s.workspace_id
        AND r.manual_id = s.manual_id AND r.state = 'published'
      JOIN manual_revisions d ON d.id = m.current_draft_revision_id AND d.workspace_id = m.workspace_id
        AND d.manual_id = m.id AND d.state = 'draft'
      WHERE s.workspace_id = ?1 AND (a.role IN ('owner','admin') OR s.created_by = a.application_id)
        AND (?3 = '' OR s.id = lower(?3) OR
          (?7 = 0 AND (instr(lower(r.title), lower(?3)) OR instr(lower(d.title), lower(?3)))))
        AND (?4 IS NULL OR s.created_at < ?4 OR (s.created_at = ?4 AND s.id < ?5))
      ORDER BY s.created_at DESC, s.id DESC LIMIT ?6
    )
    SELECT a.role, p.* FROM manager a LEFT JOIN matches p ON 1 = 1
    ORDER BY p.created_at DESC, p.id DESC
  `).bind(workspaceId, actorId, query.trim(), after?.createdAt ?? null, after?.shareLinkId ?? null, limit + 1, UUID.test(query.trim()) ? 1 : 0).all<ManagedShareRow>();
  const first = page.results[0];
  if (!first) throw new ShareError(403, "ACCESS_FORBIDDEN", "このワークスペースの配布リンクを確認する権限がありません。");
  const items = page.results.slice(0, limit).flatMap(row => row.id && row.manual_id ? [{
    manualId: row.manual_id, shareLinkId: row.id, issuedTitle: row.issued_title, currentTitle: row.current_title,
    createdAt: row.created_at, expiresAt: row.expires_at
  }] : []);
  const last = items.at(-1);
  const next = last && page.results.length > limit ? { createdAt: last.createdAt, shareLinkId: last.shareLinkId } : null;
  return json({ workspaceId, scope: first.role === "editor" ? "mine" : "workspace", items, next });
}

async function createShare(request: Request, env: ShareLinkEnv, workspaceId: string, manualId: string): Promise<Response> {
  assertSameOrigin(request, env);
  const { actorId, database } = await actor(request, env);
  checkManagerSession(request, actorId);
  await ensureManager(database, actorId, workspaceId, manualId);
  const body = await readJson(request);
  if (Object.keys(body).some((key) => !["operationId", "token", "passcode", "expiresAt", "expectedDraftRevisionId", "expectedContentVersion", "confirmed"].includes(key))) throw new ShareError(400, "INPUT_INVALID", "指定できない項目が含まれています。");
  if (body.confirmed !== true) throw new ShareError(400, "SHARE_CONFIRMATION_REQUIRED", "共有する内容を確認してから作成してください。");
  const operationId = operation(body.operationId);
  let token: string; let passcode: string;
  try { token = validateSecret(body.token, SHARE_TOKEN_BYTES); passcode = validatePasscode(body.passcode); } catch { throw new ShareError(400, "SHARE_SECRET_INVALID", "共有情報を確認してください。"); }
  const now = nowIso();
  const expiresAt = expiry(body.expiresAt, now);
  const expectedDraftRevisionId = id(body.expectedDraftRevisionId, "MANUAL_DRAFT_VERSION_INVALID");
  if (typeof body.expectedContentVersion !== "string" || !/^[0-9a-f]{32}$/u.test(body.expectedContentVersion)) throw new ShareError(400, "MANUAL_DRAFT_VERSION_INVALID", "下書きの版を確認してください。");
  const tokenHash = await sha256Hex(token);
  const existing = await database.prepare(`SELECT s.id, s.workspace_id, s.manual_id, s.published_revision_id, s.source_draft_revision_id, s.source_content_version, s.token_hash, s.passcode_salt, s.passcode_hash, s.expires_at, s.revoked_at, s.created_by, s.operation_id FROM share_links s JOIN workspace_members wm ON wm.workspace_id = s.workspace_id AND wm.application_id = ?3 AND wm.status = 'active' AND wm.role IN ('owner','admin','editor') JOIN identities i ON i.application_id = wm.application_id AND i.status = 'active' JOIN workspaces w ON w.id = s.workspace_id AND w.status = 'active' WHERE s.workspace_id = ?1 AND s.manual_id = ?2 AND s.created_by = ?3 AND s.operation_id = ?4 LIMIT 1`).bind(workspaceId, manualId, actorId, operationId).first<ShareRow>();
  if (existing) {
    if (existing.token_hash !== tokenHash || existing.revoked_at || existing.source_draft_revision_id !== expectedDraftRevisionId || existing.source_content_version !== body.expectedContentVersion || existing.expires_at !== expiresAt || !(await verifyPasscode(passcode, existing.passcode_salt, existing.passcode_hash))) throw new ShareError(409, "SHARE_OPERATION_CONFLICT", "同じ共有操作へ別の内容は送信できません。");
    return json({ shareLinkId: existing.id, expiresAt: existing.expires_at, permission: "read_only", viewerPath: "/s/", reused: true });
  }
  const draft = await database.prepare(`SELECT m.current_draft_revision_id AS draft_id, r.title, r.description, r.content_version, r.updated_at, COALESCE((SELECT json_group_array(json_object('id', s.id, 'position', s.position, 'type', s.type, 'title', s.title, 'instruction', s.instruction, 'actionType', s.action_type, 'targetText', s.target_text, 'url', s.url, 'assetId', s.asset_id, 'annotations', json(s.annotation))) FROM (SELECT * FROM manual_steps WHERE revision_id = m.current_draft_revision_id AND workspace_id = m.workspace_id AND deleted_at IS NULL ORDER BY position ASC, id ASC LIMIT 201) s), '[]') AS steps_json FROM manuals m JOIN manual_revisions r ON r.id = m.current_draft_revision_id AND r.manual_id = m.id AND r.workspace_id = m.workspace_id AND r.state = 'draft' JOIN workspace_members wm ON wm.workspace_id = m.workspace_id AND wm.application_id = ?3 AND wm.status = 'active' AND wm.role IN ('owner','admin','editor') JOIN identities i ON i.application_id = wm.application_id AND i.status = 'active' JOIN workspaces w ON w.id = m.workspace_id AND w.status = 'active' WHERE m.id = ?2 AND m.workspace_id = ?1 AND m.archived_at IS NULL LIMIT 1`).bind(workspaceId, manualId, actorId).first<{ draft_id: string; title: string; description: string; content_version: string; updated_at: string; steps_json: string }>();
  if (!draft || draft.draft_id !== expectedDraftRevisionId || draft.content_version !== body.expectedContentVersion) throw new ShareError(409, "MANUAL_DRAFT_CHANGED", "下書きが更新されています。最新の内容を確認してから作成してください。");
  const parsedSteps: Array<Record<string, unknown>> = (JSON.parse(draft.steps_json) as Array<Record<string, unknown>>).map((step) => ({ ...step, annotations: readStoredManualAnnotations(step.annotations) }));
  if (parsedSteps.length > 200) throw new ShareError(409, "MANUAL_SNAPSHOT_INVALID", "共有する手順書を確認できません。");
  const assetIds = [...new Set(parsedSteps.map((step) => typeof step.assetId === "string" ? step.assetId : null).filter((value): value is string => Boolean(value)))];
  if (assetIds.length > 0) {
    const assets = await database.prepare(`SELECT DISTINCT a.id FROM assets a WHERE a.workspace_id = ?2 AND a.bucket = 'MANUAL_ASSETS' AND a.kind = 'manual_image' AND a.id IN (SELECT value FROM json_each(?3)) AND (EXISTS (SELECT 1 FROM claim_assets ca JOIN claim_intents ci ON ci.id = ca.claim_intent_id WHERE ca.asset_id = a.id AND ca.status = 'completed' AND ci.status = 'completed' AND ci.manual_id = ?1 AND ci.workspace_id = ?2) OR EXISTS (SELECT 1 FROM manual_edit_assets ea WHERE ea.id = a.id AND ea.workspace_id = ?2 AND ea.manual_id = ?1 AND ea.status = 'ready'))`).bind(manualId, workspaceId, JSON.stringify(assetIds)).all<{ id: string }>();
    if (new Set(assets.results.map((row) => row.id)).size !== assetIds.length) throw new ShareError(409, "MANUAL_SNAPSHOT_INVALID", "共有する画像を確認できません。");
  }
  const snapshotSteps = parsedSteps.map((step) => ({ ...step, id: crypto.randomUUID() }));
  const revisionId = crypto.randomUUID(); const shareId = crypto.randomUUID(); const salt = randomSecret(16); const passcodeHash = await derivePasscodeHash(passcode, salt); const createdAt = now;
  const statements = [
    database.prepare(`UPDATE manual_revisions SET updated_at = updated_at WHERE id = ?1 AND manual_id = ?2 AND workspace_id = ?3 AND state = 'draft' AND content_version = ?4 AND EXISTS (SELECT 1 FROM manuals m WHERE m.id = ?2 AND m.workspace_id = ?3 AND m.current_draft_revision_id = ?1 AND m.archived_at IS NULL) AND EXISTS (SELECT 1 FROM workspace_members wm JOIN identities i ON i.application_id = wm.application_id JOIN workspaces w ON w.id = wm.workspace_id WHERE wm.workspace_id = ?3 AND wm.application_id = ?5 AND wm.status = 'active' AND wm.role IN ('owner','admin','editor') AND i.status = 'active' AND w.status = 'active')`).bind(expectedDraftRevisionId, manualId, workspaceId, body.expectedContentVersion, actorId),
    database.prepare(`UPDATE manual_revisions SET state = 'superseded', updated_at = ?1 WHERE manual_id = ?2 AND workspace_id = ?3 AND state = 'published' AND NOT EXISTS (SELECT 1 FROM share_links sl WHERE sl.manual_id = ?2 AND sl.revoked_at IS NULL) AND EXISTS (SELECT 1 FROM manual_revisions d WHERE d.id = ?4 AND d.manual_id = ?2 AND d.workspace_id = ?3 AND d.state = 'draft' AND d.content_version = ?5)`).bind(createdAt, manualId, workspaceId, expectedDraftRevisionId, body.expectedContentVersion),
    database.prepare(`INSERT INTO manual_revisions (id, workspace_id, manual_id, revision_no, state, title, description, content_version, created_at, updated_at, branding_version_id) SELECT ?1, ?2, ?3, (SELECT COALESCE(MAX(revision_no), 0) + 1 FROM manual_revisions WHERE manual_id = ?3 AND workspace_id = ?2), 'superseded', ?4, ?5, lower(hex(randomblob(16))), ?6, ?6, (SELECT branding_version_id FROM manual_revisions WHERE id = ?7 AND workspace_id = ?2) WHERE EXISTS (SELECT 1 FROM manual_revisions d WHERE d.id = ?7 AND d.manual_id = ?3 AND d.workspace_id = ?2 AND d.state = 'draft' AND d.content_version = ?8)`).bind(revisionId, workspaceId, manualId, draft.title, draft.description, createdAt, expectedDraftRevisionId, body.expectedContentVersion),
    database.prepare(`INSERT INTO manual_steps (id, workspace_id, revision_id, position, type, title, instruction, action_type, target_text, url, asset_id, annotation, masking, created_at, updated_at) SELECT json_extract(item.value, '$.id'), ?1, ?2, CAST(json_extract(item.value, '$.position') AS INTEGER), json_extract(item.value, '$.type'), json_extract(item.value, '$.title'), json_extract(item.value, '$.instruction'), json_extract(item.value, '$.actionType'), json_extract(item.value, '$.targetText'), json_extract(item.value, '$.url'), json_extract(item.value, '$.assetId'), json_extract(item.value, '$.annotations'), '{}', ?3, ?3 FROM json_each(?4) AS item WHERE EXISTS (SELECT 1 FROM manual_revisions d WHERE d.id = ?5 AND d.manual_id = ?6 AND d.workspace_id = ?1 AND d.state = 'draft' AND d.content_version = ?7)`).bind(workspaceId, revisionId, createdAt, JSON.stringify(snapshotSteps), expectedDraftRevisionId, manualId, body.expectedContentVersion),
    database.prepare(`UPDATE manual_revisions SET state = 'published', updated_at = ?1 WHERE id = ?2 AND manual_id = ?3 AND workspace_id = ?4 AND state = 'superseded'`).bind(createdAt, revisionId, manualId, workspaceId),
    database.prepare(`UPDATE manuals SET status = 'published', current_published_revision_id = ?1, updated_at = ?2 WHERE id = ?3 AND workspace_id = ?4 AND current_draft_revision_id = ?5 AND archived_at IS NULL AND EXISTS (SELECT 1 FROM manual_revisions d WHERE d.id = ?5 AND d.manual_id = ?3 AND d.workspace_id = ?4 AND d.state = 'draft' AND d.content_version = ?6)`).bind(revisionId, createdAt, manualId, workspaceId, expectedDraftRevisionId, body.expectedContentVersion),
    database.prepare(`INSERT INTO share_links (id, workspace_id, manual_id, published_revision_id, source_draft_revision_id, source_content_version, token_hash, passcode_salt, passcode_hash, permission, expires_at, created_by, operation_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'read_only', ?10, ?11, ?12, ?13, ?13)`).bind(shareId, workspaceId, manualId, revisionId, expectedDraftRevisionId, body.expectedContentVersion, tokenHash, salt, passcodeHash, expiresAt, actorId, operationId, createdAt)
  ];
  let results;
  try { results = await database.batch(statements.flatMap((statement) => [statement, directChangesStatement(database)])); } catch (error) { throw new D1RepositoryError("conflict", error instanceof Error ? error.message : "share create failed"); }
  const expectedChanges: Array<number | null> = [1, null, 1, snapshotSteps.length, 1, 1, 1];
  if (results.length === expectedChanges.length * 2 && expectedChanges.every((expected, index) => expected === null || directChanged(results[index * 2 + 1]) === expected)) return json({ shareLinkId: shareId, expiresAt, permission: "read_only", viewerPath: "/s/", reused: false });
  throw new ShareError(409, "SHARE_CONFLICT", "共有操作が競合しました。最新の内容を確認してください。");
}

async function revokeShare(request: Request, env: ShareLinkEnv, workspaceId: string, manualId: string): Promise<Response> {
  assertSameOrigin(request, env);
  const { actorId, database } = await actor(request, env);
  checkManagerSession(request, actorId);
  await ensureManager(database, actorId, workspaceId, manualId);
  const body = await readJson(request);
  if (Object.keys(body).some((key) => key !== "shareLinkId")) throw new ShareError(400, "INPUT_INVALID", "指定できない項目が含まれています。");
  const shareLinkId = id(body.shareLinkId, "SHARE_LINK_ID_INVALID");
  const result = await database.prepare(`UPDATE share_links SET revoked_at = ?1, updated_at = ?1 WHERE id = ?2 AND workspace_id = ?3 AND manual_id = ?4 AND revoked_at IS NULL AND EXISTS (SELECT 1 FROM workspace_members wm JOIN identities i ON i.application_id = wm.application_id JOIN workspaces w ON w.id = wm.workspace_id JOIN manuals m ON m.id = ?4 AND m.workspace_id = ?3 WHERE wm.workspace_id = ?3 AND wm.application_id = ?5 AND wm.status = 'active' AND wm.role IN ('owner','admin','editor') AND i.status = 'active' AND w.status = 'active' AND m.archived_at IS NULL AND (wm.role IN ('owner','admin') OR (wm.role = 'editor' AND share_links.created_by = ?5)))`).bind(nowIso(), shareLinkId, workspaceId, manualId, actorId).run();
  if (changed(result) > 1) throw new ShareError(503, "SHARE_UNAVAILABLE", "共有停止結果を確認できません。");
  if (changed(result) === 0) {
    await ensureManager(database, actorId, workspaceId, manualId);
    const current = await database.prepare("SELECT revoked_at FROM share_links WHERE id = ?1 AND workspace_id = ?2 AND manual_id = ?3 LIMIT 1").bind(shareLinkId, workspaceId, manualId).first<{ revoked_at: string | null }>();
    if (current && current.revoked_at === null) throw new ShareError(409, "SHARE_CONFLICT", "共有リンクの停止状態を確認できませんでした。最新状態を確認してから再試行してください。");
  }
  return json({ revoked: changed(result) === 1, shareLinkId });
}

async function shareMetadata(request: Request, env: ShareLinkEnv, workspaceId: string, manualId: string): Promise<Response> {
  const { actorId, database } = await actor(request, env);
  const checking = request.headers.get("X-Share-Check-Id");
  checkManagerSession(request, actorId, checking !== null);
  const selectedId = checking === null ? null : id(checking, "SHARE_LINK_ID_INVALID");
  // Recheck the membership in the read itself. Only the issuer or an
  // administrator may see the title at issue time, even on revalidation.
  const row = await database.prepare(`
    WITH manager AS (${SHARE_MANAGERS})
    SELECT s.id, s.created_at, s.expires_at, s.revoked_at, s.permission, r.title AS issued_title
    FROM manager a
    JOIN manuals m ON m.workspace_id = a.workspace_id AND m.id = ?3 AND m.archived_at IS NULL
    LEFT JOIN share_links s ON s.workspace_id = m.workspace_id AND s.manual_id = m.id
      AND (s.created_by = a.application_id OR a.role IN ('owner','admin'))
      -- A replacement still in circulation takes priority. Once it too has
      -- been revoked, verify only the requested receipt, not an unrelated one.
      AND (?4 IS NULL OR s.revoked_at IS NULL OR s.id = ?4)
    LEFT JOIN manual_revisions r ON r.id = s.published_revision_id AND r.workspace_id = s.workspace_id
      AND r.manual_id = s.manual_id AND r.state IN ('published','superseded')
    ORDER BY (s.revoked_at IS NULL) DESC, s.created_at DESC, s.id DESC
    LIMIT 1
  `).bind(workspaceId, actorId, manualId, selectedId).first<{
    id: string | null; created_at: string; expires_at: string; revoked_at: string | null; permission: "read_only"; issued_title: string | null;
  }>();
  if (!row) throw new ShareError(403, "ACCESS_FORBIDDEN", "この操作を行う権限がありません。");
  if (!row.id) return json({ share: null });
  return json({ share: { shareLinkId: row.id, issuedTitle: row.issued_title, createdAt: row.created_at,
    expiresAt: row.expires_at, revokedAt: row.revoked_at, permission: row.permission, viewerPath: "/s/" } });
}

async function resolveShare(request: Request, env: ShareLinkEnv): Promise<Response> {
  const database = db(env); const tokenValue = request.headers.get(TOKEN_HEADER);
  let token: string; try { token = validateSecret(tokenValue, SHARE_TOKEN_BYTES); } catch { throw new ShareError(401, "SHARE_UNAVAILABLE", "共有リンクまたはパスコードを確認してください。"); }
  const tokenHash = await sha256Hex(token); await rateLimit(request, env, tokenHash);
  const body = await readJson(request); if (Object.keys(body).some((key) => key !== "passcode")) throw new ShareError(401, "SHARE_UNAVAILABLE", "共有リンクまたはパスコードを確認してください。");
  let passcode: string; try { passcode = validatePasscode(body.passcode); } catch { throw new ShareError(401, "SHARE_UNAVAILABLE", "共有リンクまたはパスコードを確認してください。"); }
  const row = await database.prepare(`SELECT s.id, s.workspace_id, s.manual_id, s.published_revision_id, s.token_hash, s.passcode_salt, s.passcode_hash, s.expires_at, s.revoked_at, s.created_by, s.operation_id FROM share_links s JOIN manuals m ON m.id = s.manual_id AND m.workspace_id = s.workspace_id AND m.archived_at IS NULL JOIN manual_revisions r ON r.id = s.published_revision_id AND r.manual_id = s.manual_id AND r.workspace_id = s.workspace_id AND r.state = 'published' JOIN identities i ON i.application_id = s.created_by AND i.status = 'active' JOIN workspaces w ON w.id = s.workspace_id AND w.status = 'active' JOIN workspace_members wm ON wm.workspace_id = s.workspace_id AND wm.application_id = s.created_by AND wm.status = 'active' AND wm.role IN ('owner','admin','editor') WHERE s.token_hash = ?1 LIMIT 1`).bind(tokenHash).first<ShareRow>();
  if (!row || row.revoked_at || Date.parse(row.expires_at) <= Date.now()) throw new ShareError(401, "SHARE_UNAVAILABLE", "共有リンクまたはパスコードを確認してください。");
  const valid = await verifyPasscode(passcode, row.passcode_salt, row.passcode_hash); if (!valid) throw new ShareError(401, "SHARE_UNAVAILABLE", "共有リンクまたはパスコードを確認してください。");
  const now = nowIso(); const grant = randomSecret(SHARE_GRANT_BYTES); const grantHash = await sha256Hex(grant); const grantExpiresAt = new Date(Math.min(Date.parse(row.expires_at), Date.parse(now) + MAX_GRANT_MS)).toISOString();
  const grantId = crypto.randomUUID(); const result = await database.prepare(`INSERT INTO share_grants (id, share_link_id, token_hash, grant_hash, workspace_id, manual_id, published_revision_id, expires_at, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)`).bind(grantId, row.id, row.token_hash, grantHash, row.workspace_id, row.manual_id, row.published_revision_id, grantExpiresAt, now).run();
  if (changed(result) !== 1) throw new ShareError(503, "SHARE_UNAVAILABLE", "共有確認を完了できませんでした。");
  return json({ grant, expiresAt: grantExpiresAt, permission: "read_only" });
}

async function grantRow(request: Request, env: ShareLinkEnv): Promise<{ database: D1DatabaseLike; grant: GrantRow }> {
  const value = request.headers.get(GRANT_HEADER); let grant: string; try { grant = validateSecret(value, SHARE_GRANT_BYTES); } catch { throw new ShareError(401, "SHARE_UNAVAILABLE", "共有リンクを確認してください。"); }
  const hash = await sha256Hex(grant); const database = db(env); const row = await database.prepare(`SELECT g.id, g.share_link_id, g.token_hash, g.workspace_id, g.manual_id, g.published_revision_id, g.expires_at FROM share_grants g JOIN share_links s ON s.id = g.share_link_id AND s.token_hash = g.token_hash JOIN manuals m ON m.id = g.manual_id AND m.workspace_id = g.workspace_id AND m.archived_at IS NULL JOIN manual_revisions r ON r.id = g.published_revision_id AND r.manual_id = g.manual_id AND r.workspace_id = g.workspace_id AND r.state = 'published' JOIN identities i ON i.application_id = s.created_by AND i.status = 'active' JOIN workspaces w ON w.id = g.workspace_id AND w.status = 'active' JOIN workspace_members wm ON wm.workspace_id = s.workspace_id AND wm.application_id = s.created_by AND wm.status = 'active' AND wm.role IN ('owner','admin','editor') WHERE g.grant_hash = ?1 AND g.revoked_at IS NULL AND g.expires_at > ?2 AND s.revoked_at IS NULL AND s.expires_at > ?2 LIMIT 1`).bind(hash, nowIso()).first<GrantRow>();
  if (!row) throw new ShareError(401, "SHARE_UNAVAILABLE", "共有リンクを確認してください。");
  return { database, grant: row };
}

async function content(request: Request, env: ShareLinkEnv): Promise<Response> {
  const { database, grant } = await grantRow(request, env);
  const row = await database.prepare(`SELECT r.title, r.description, r.branding_version_id, COALESCE((SELECT json_group_array(json_object('id', s.id, 'position', s.position, 'title', s.title, 'instruction', s.instruction, 'assetId', s.asset_id, 'annotations', json(s.annotation))) FROM (SELECT * FROM manual_steps WHERE revision_id = ?1 AND workspace_id = ?2 AND deleted_at IS NULL ORDER BY position ASC, id ASC LIMIT 201) s), '[]') AS steps_json FROM manual_revisions r WHERE r.id = ?1 AND r.manual_id = ?3 AND r.workspace_id = ?2 AND r.state = 'published' LIMIT 1`).bind(grant.published_revision_id, grant.workspace_id, grant.manual_id).first<{ title: string; description: string; branding_version_id: string | null; steps_json: string }>();
  if (!row) throw new ShareError(401, "SHARE_UNAVAILABLE", "共有リンクを確認してください。");
  const branding = await new ManualBrandingRepository(database).read(grant.workspace_id, row.branding_version_id);
  return json({ title: row.title, description: row.description, branding: { ...branding, logoUrl: branding.logoId ? `/s/api/logos/${branding.logoId}` : null }, permission: "read_only", expiresAt: grant.expires_at, steps: JSON.parse(row.steps_json).map((step: Record<string, unknown>) => ({ id: step.id, position: step.position, title: step.title, instruction: step.instruction, assetId: step.assetId, annotations: readStoredManualAnnotations(step.annotations) })) });
}

async function asset(request: Request, env: ShareLinkEnv, assetId: string): Promise<Response> {
  if (request.method !== "GET") throw new ShareError(405, "METHOD_NOT_ALLOWED", "この操作には対応していません。");
  if (!env.MANUAL_ASSETS) throw new ShareError(503, "SHARE_MIGRATION_IN_PROGRESS", "共有機能は移行中です。");
  const { database, grant } = await grantRow(request, env); const validAssetId = id(assetId, "ASSET_ID_INVALID");
  const row = await database.prepare(`SELECT a.object_key, a.content_type FROM assets a JOIN manual_steps s ON s.asset_id = a.id AND s.revision_id = ?1 AND s.workspace_id = ?2 AND s.deleted_at IS NULL WHERE a.id = ?4 AND a.workspace_id = ?2 AND a.bucket = 'MANUAL_ASSETS' AND a.kind = 'manual_image' AND (EXISTS (SELECT 1 FROM claim_assets ca JOIN claim_intents ci ON ci.id = ca.claim_intent_id WHERE ca.asset_id = a.id AND ca.status = 'completed' AND ci.status = 'completed' AND ci.manual_id = ?3 AND ci.workspace_id = ?2) OR EXISTS (SELECT 1 FROM manual_edit_assets ea WHERE ea.id = a.id AND ea.workspace_id = ?2 AND ea.manual_id = ?3 AND ea.status = 'ready')) LIMIT 1`).bind(grant.published_revision_id, grant.workspace_id, grant.manual_id, validAssetId).first<{ object_key: string; content_type: string }>();
  if (!row) throw new ShareError(404, "SHARE_UNAVAILABLE", "共有画像を確認できません。");
  const object = await env.MANUAL_ASSETS.get(row.object_key); if (!object || !("body" in object) || !object.body) throw new ShareError(404, "SHARE_UNAVAILABLE", "共有画像を確認できません。");
  return new Response(object.body, { headers: { ...JSON_HEADERS, "content-type": row.content_type, "content-disposition": "inline" } });
}

async function brandLogo(request: Request, env: ShareLinkEnv, logoId: string): Promise<Response> {
  if (request.method !== "GET") throw new ShareError(405, "METHOD_NOT_ALLOWED", "この操作には対応していません。");
  if (!env.MANUAL_ASSETS) throw new ShareError(503, "SHARE_MIGRATION_IN_PROGRESS", "共有機能は移行中です。");
  const { database, grant } = await grantRow(request, env);
  const row = await database.prepare(`SELECT l.object_key, l.content_type FROM workspace_brand_logos l
    JOIN workspace_branding_versions b ON b.logo_id = l.id AND b.workspace_id = l.workspace_id
    JOIN manual_revisions r ON r.branding_version_id = b.id AND r.workspace_id = b.workspace_id
    WHERE r.id = ?1 AND r.manual_id = ?2 AND r.workspace_id = ?3 AND r.state = 'published' AND l.id = ?4 AND l.status = 'ready' LIMIT 1`)
    .bind(grant.published_revision_id, grant.manual_id, grant.workspace_id, id(logoId, "ASSET_ID_INVALID")).first<{ object_key: string; content_type: string }>();
  if (!row) throw new ShareError(404, "SHARE_UNAVAILABLE", "共有ロゴを確認できません。");
  const object = await env.MANUAL_ASSETS.get(row.object_key);
  if (!object?.body) throw new ShareError(404, "SHARE_UNAVAILABLE", "共有ロゴを確認できません。");
  return new Response(object.body, { headers: { ...JSON_HEADERS, "content-type": row.content_type, "content-disposition": "inline" } });
}

export async function handleShareLinkRoute(request: Request, env: ShareLinkEnv): Promise<Response | null> {
  const url = new URL(request.url); const path = url.pathname;
  if (path === "/s/" && request.method === "GET") return html(shareViewerHtml());
  if (path === "/s/assets/share.css" && request.method === "GET") return new Response(SHARE_CSS, { headers: { ...JSON_HEADERS, "content-type": "text/css; charset=utf-8" } });
  if (path === "/s/assets/share.js" && request.method === "GET") return new Response(SHARE_JS, { headers: { ...JSON_HEADERS, "content-type": "application/javascript; charset=utf-8" } });
  if (path === "/s/assets/editor-tools.js" && request.method === "GET") return new Response(EDITOR_TOOLS_JS, { headers: { ...JSON_HEADERS, "content-type": "application/javascript; charset=utf-8" } });
  const resolve = path === "/s/api/resolve";
  const search = path.match(/^\/api\/workspaces\/([^/]+)\/share-links\/search$/u);
  if (search) {
    try {
      if (request.method !== "POST") throw new ShareError(405, "METHOD_NOT_ALLOWED", "この操作には対応していません。");
      return await searchShares(request, env, id(search[1], "WORKSPACE_ID_INVALID"));
    } catch (error) { return errorResponse(error); }
  }
  if (/^\/s\/api\/logos\/[^/]+$/u.test(path) || resolve || path === "/s/api/content" || /^\/s\/api\/assets\/[^/]+$/u.test(path) || /^\/api\/workspaces\/[^/]+\/manuals\/[^/]+\/share-links$/u.test(path)) {
    try {
      const management = path.match(/^\/api\/workspaces\/([^/]+)\/manuals\/([^/]+)\/share-links$/u);
      if (management) {
        const workspaceId = id(management[1], "WORKSPACE_ID_INVALID"); const manualId = id(management[2], "MANUAL_ID_INVALID");
        if (request.method === "GET") return await shareMetadata(request, env, workspaceId, manualId);
        if (request.method === "POST") return await createShare(request, env, workspaceId, manualId);
        if (request.method === "DELETE") return await revokeShare(request, env, workspaceId, manualId);
        throw new ShareError(405, "METHOD_NOT_ALLOWED", "この操作には対応していません。");
      }
      if (resolve) { if (request.method !== "POST") throw new ShareError(405, "METHOD_NOT_ALLOWED", "この操作には対応していません。"); return await resolveShare(request, env); }
      if (path === "/s/api/content") { if (request.method !== "POST") throw new ShareError(405, "METHOD_NOT_ALLOWED", "この操作には対応していません。"); return await content(request, env); }
      if (path.startsWith("/s/api/logos/")) return await brandLogo(request, env, path.slice("/s/api/logos/".length));
      return await asset(request, env, path.slice("/s/api/assets/".length));
    } catch (error) { return errorResponse(error); }
  }
  if (path.startsWith("/s/")) return json({ code: "NOT_FOUND", message: "ページが見つかりません。" }, 404);
  return null;
}
