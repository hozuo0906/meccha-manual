import { readFile } from "node:fs/promises";
import { APP_CSS, APP_HTML, APP_JS } from "../apps/worker/src/app-assets.ts";

const worker = await readFile("apps/worker/src/index.ts", "utf8");
const appSource = await readFile("apps/worker/src/app-assets.ts", "utf8");
const appAssets = [appSource, APP_HTML, APP_CSS, APP_JS].join("\n");

const requiredWorkerSnippets = [
  "import { APP_CSS, APP_HTML, APP_JS } from \"./app-assets.ts\"",
  "POST\" && url.pathname === \"/api/auth/login\"",
  "POST\" && url.pathname === \"/api/auth/refresh\"",
  "POST\" && url.pathname === \"/api/auth/logout\"",
  "GET\" && url.pathname === \"/api/session\"",
  "POST\" && url.pathname === \"/api/workspaces\"",
  "HttpOnly",
  "SameSite=Lax",
  "content-security-policy",
  "/rest/v1/rpc/create_workspace",
  "MAX_JSON_BODY_BYTES",
  "verifySameOriginWrite(request)",
  "/auth/v1/logout?scope=local",
  "LOGOUT_REVOKE_FAILED",
  "ORIGIN_MISMATCH",
  "decodeURIComponent",
  "/v1/integrations/discord/interactions",
  "GITHUB_ISSUE_TOKEN",
  "DISCORD_PUBLIC_KEY",
  "DISCORD_INTERACTION_STORE"
];

const requiredAppSnippets = [
  "class AppRequestError",
  "let sessionGeneration = 0",
  "let sessionReloadSequence = 0",
  "new BroadcastChannel(\"meccha-manual-authentication\")",
  "const authenticationVersionKey = \"meccha-manual-authentication-version\"",
  "function readAuthenticationVersion()",
  "function advanceAuthenticationVersion()",
  "AUTH_COORDINATION_UNAVAILABLE",
  "announceAuthenticationChange()",
  "async function withAuthenticationLock(operation)",
  "AUTH_LOCK_UNAVAILABLE",
  "navigator.locks.request(\"meccha-manual-authentication\", { mode: \"exclusive\" }, operation)",
  "async function loginWithAuthenticationLock(options)",
  "async function retryAfterRefreshWithAuthenticationLock(expectedVersion, path, options, requestAccessMode)",
  "async function logoutWithAuthenticationLock(expectedVersion, requestAccessMode)",
  "readAuthenticationVersion() !== expectedVersion",
  "let requestAuthenticationVersion;",
  "requestAuthenticationVersion = advanceAuthenticationVersion();",
  "requestAuthenticationVersion = readAuthenticationVersion();",
  "const logoutSent = await logoutWithAuthenticationLock(requestAuthenticationVersion, requestAccessMode)",
  "function renderAuthenticationReload()",
  "ログイン状態を更新しています",
  "event.data?.type !== \"authentication-changed\"",
  "reason === \"reauthentication-required\"",
  "function announceAccessReauthentication(expectedVersion = null)",
  "function replaceCurrentSession(nextSession)",
  "const requestSessionGeneration = sessionGeneration",
  "++sessionGeneration",
  "const requestReloadSequence = ++sessionReloadSequence",
  "const requestUserId = currentSession?.user?.id",
  "let requestWorkspaceSequence = ++sessionReloadSequence",
  "requestWorkspaceSequence = ++sessionReloadSequence",
  "requestWorkspaceSequence !== sessionReloadSequence",
  "let workspaceCreated = false",
  "workspaceCreated = true",
  "ワークスペースは作成されましたが、最新の一覧を取得できませんでした。",
  "session.user?.id !== requestUserId",
  "requestReloadSequence !== sessionReloadSequence",
  "currentSession?.user?.id !== session.user?.id",
  "currentSession = session",
  "if (logoutStateGeneration !== sessionGeneration) return",
  "renderLoadFailure",
  "isTerminalSessionError(error)",
  "error.code !== \"LOGOUT_REVOKE_FAILED\"",
  "[\"AUTH_LOCK_UNAVAILABLE\", \"AUTH_COORDINATION_UNAVAILABLE\"].includes(error.code)",
  "ログアウトを完了できませんでした。通信環境を確認して、もう一度お試しください。",
  "activeButton.removeAttribute(\"aria-busy\")",
  "SESSION_REFRESH_REQUIRED",
  "SESSION_INVALID",
  "サービスを読み込めません",
  "ワークスペースを作成",
  "id=\"manual-nav-button\"",
  'aria-haspopup="dialog" aria-controls="recording-guide"',
  '<dialog id="recording-guide" aria-labelledby="recording-guide-title"',
  "brave://extensions",
  "chrome://extensions",
  "記録を開始",
  "終了して編集"
];

const forbiddenSnippets = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "service_role",
  "JWT_SECRET",
  "DATABASE_PASSWORD",
  "workspaceTemplate",
  "Supabase AuthとWorkerセッション"
];

const errors = [];

for (const snippet of requiredWorkerSnippets) {
  if (!worker.includes(snippet)) {
    errors.push(`Missing worker harness snippet: ${snippet}`);
  }
}

for (const snippet of requiredAppSnippets) {
  if (!appAssets.includes(snippet)) {
    errors.push(`Missing app harness snippet: ${snippet}`);
  }
}

for (const snippet of forbiddenSnippets) {
  if (worker.includes(snippet) || appAssets.includes(snippet)) {
    errors.push(`Forbidden secret-related snippet found: ${snippet}`);
  }
}

if (/Test1234|test@example/.test(worker) || /Test1234|test@example/.test(appAssets)) {
  errors.push("Test credentials must not be embedded in the public Worker UI.");
}

// Parse the exact script served to browsers, including the composed
// workspace share controls and the template's resolved escape sequences.
if (!APP_JS.includes("function openWorkspaceShares(")) {
  errors.push("Workspace share controls missing from APP_JS.");
}
try {
  new Function(APP_JS);
} catch (error) {
  errors.push(`APP_JS syntax error: ${error.message}`);
}

if (errors.length > 0) {
  console.error(errors.join("\n"));
  process.exit(1);
}

console.log("Worker harness OK.");
