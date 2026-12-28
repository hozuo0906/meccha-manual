export const ONBOARDING_CSS = `:root{color-scheme:light;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#163536;background:#edf8f8}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px 0;background:linear-gradient(145deg,#eaf8fb,#f8fbfc 48%,#e9f8f0)}main{width:min(700px,calc(100% - 32px));padding:clamp(24px,5vw,40px);background:rgba(255,255,255,.96);border:1px solid #fff;border-radius:24px;box-shadow:0 18px 44px #1635361f}.brand{display:flex;align-items:center;gap:10px;margin-bottom:28px;color:#075e5b;font-weight:800}.brand img{width:40px;height:40px;object-fit:contain;border-radius:10px}.eyebrow{margin:0 0 8px;color:#087f7a;font-size:.75rem;font-weight:800;letter-spacing:.08em}h1{margin:0 0 12px;color:#163536;font-size:clamp(1.6rem,4vw,2.15rem);line-height:1.2;letter-spacing:-.02em}p{line-height:1.65}.intro{margin:0 0 24px;color:#476263}.prep{display:flex;align-items:center;gap:16px;margin:0 0 24px;padding:16px;border:1px solid #bdebf1;border-radius:16px;background:#f1fbfc}.prep img{width:72px;height:72px;flex:0 0 72px;object-fit:contain}.prep p{margin:0;color:#075e5b;font-weight:800;line-height:1.5}.flow{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:0 0 24px;padding:0;list-style:none}.step{display:flex;align-items:center;gap:8px;min-height:48px;padding:10px 12px;border-radius:12px;background:#f5f8f8;color:#476263;font-size:.88rem;font-weight:700}.step-number{display:grid;place-items:center;width:24px;height:24px;flex:0 0 24px;border-radius:50%;background:#dceeed;color:#075e5b;font-size:.8rem}.boundary{margin:0 0 20px;color:#476263;font-size:.9rem}.notice{margin:0 0 20px;padding:14px 16px;border-radius:12px;background:#e9f8f0;border:1px solid #a7e3c2;color:#205b48;line-height:1.55}.success{background:#e9f8f0;border-color:#a7e3c2;color:#146b42}.error{background:#fff1ee;border-color:#f4b4a8;color:#a53c2b}.actions{display:flex;flex-direction:column;align-items:flex-start;gap:10px}.action-note{margin:0;color:#607273;font-size:.82rem}.status-label{display:block;margin-bottom:6px;color:#476263;font-size:.76rem;font-weight:800}button{width:min(100%,280px);min-height:48px;padding:12px 18px;border:0;border-radius:12px;background:#087f7a;color:#fff;font-weight:800;cursor:pointer;transition:transform 120ms ease-out,background-color 120ms ease-out}button:hover{background:#075e5b}button:active{transform:scale(.98)}button:disabled{opacity:.55;cursor:not-allowed}button.terminal-state,button.terminal-state:hover{opacity:1;background:#f2f6f7;color:#476263;border:1px solid #789099;font-weight:600;cursor:default}button.terminal-state:active{transform:none}:focus-visible{outline:3px solid #fff;outline-offset:2px;box-shadow:0 0 0 5px #1d4ed8}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}@media(max-width:560px){body{padding:12px 0}main{width:min(100% - 20px,700px);padding:24px 20px;border-radius:20px}.brand{margin-bottom:24px}.prep{align-items:flex-start}.flow{grid-template-columns:1fr;gap:8px}.step{min-height:44px}.actions button{width:100%}}@media(prefers-reduced-motion:reduce){*,*::before,*::after{scroll-behavior:auto!important;transition:none!important;animation:none!important}button:active{transform:none}}
/* Quiet setup state, matching the editor rather than a second landing page. */
body{background:#f2f6f7;color:#183039}main{border:1px solid #d7e2e5;border-top:4px solid #087f7a;border-radius:12px;box-shadow:0 8px 32px #18303909}.brand{margin-bottom:32px;font-size:14px}.brand img{width:36px;height:36px}.eyebrow{font-size:13px;letter-spacing:.04em}h1{font-size:clamp(26px,4vw,34px);line-height:1.4}.intro{font-size:16px;line-height:1.75}.prep{background:transparent;padding:0;border:0;gap:14px}.prep img{width:48px;height:48px;flex-basis:48px}.prep p{font-size:14px;font-weight:600}.flow{gap:8px}.step{background:#f3f7f7;border-radius:8px;font-size:14px;line-height:1.5;padding:12px}.step-number{border-radius:7px;font-variant-numeric:tabular-nums}.boundary{font-size:14px;line-height:1.75}.notice{border-radius:8px;font-size:15px;line-height:1.75}.status-label{font-size:13px}.action-note{font-size:13px;line-height:1.65}button{font:600 16px/1.5 system-ui;border-radius:8px}.actions{gap:12px}.actions>div{width:100%}.actions .notice{margin-bottom:0}@media(max-width:560px){main{border-radius:10px;padding:24px 20px}.brand{margin-bottom:24px}.flow{grid-template-columns:1fr}.step{min-height:44px}.prep{margin-bottom:20px}}

.recovery-guide{padding:20px 0 4px;border-top:1px solid #d7e2e5;line-height:1.75}.recovery-guide h2{font-size:18px;margin:0 0 12px}.recovery-guide ol{margin:0;padding-left:24px;display:grid;gap:12px;font-size:14px;color:#476263}

.save-summary {width:100%;scroll-margin-block:14px;padding:clamp(14px,3vw,22px);border:1px solid #bccfcd;border-radius:12px;background:white;line-height:1.55}
.save-summary h2 {font-size:18px;margin:0 0 14px;scroll-margin:16px}
.save-summary p {margin:0;overflow-wrap:anywhere;line-break:strict}
.save-summary :focus-visible {outline:3px solid #125eae;outline-offset:4px;border-radius:5px}
.save-record {display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;gap:4px 12px}
#save-title {font-size:18px;font-weight:700}
#save-workspace,#save-destination-note {grid-column:1/-1;margin-top:4px}
#save-workspace {color:#084e4b;font-weight:700}
#save-destination-note {color:#704700;background:#fff6dd;padding:8px 12px;border-radius:7px}
#save-destination-note:empty {display:none}
.save-summary #save-counts,.save-purpose {font-size:14px;color:#425b60}
.save-purpose {display:flex;column-gap:20px;row-gap:4px;flex-wrap:wrap;margin:8px 0 14px}
.save-access {display:flex;align-items:start;gap:10px;color:#1a514c;font-size:14px;line-height:1.7;background:#eaf7f1;padding:12px 14px;border-radius:8px}
.save-access svg {width:20px;flex:none;margin-top:2px}
.save-access strong {display:block;color:#133e3b;font-size:15px}
.save-summary-actions {display:flex;gap:12px;margin-top:18px}
.save-summary-actions #save-confirm {width:auto;flex:1;min-width:0;background:#08645f}
.save-summary-actions #save-confirm:hover {background:#044d48}
.save-summary-actions #save-cancel {width:auto;min-width:100px}
.save-summary[data-destination="unnamed"] #save-confirm {color:#714600;background:#fff;border:1px solid #a66e1b}
.save-summary[data-destination="unnamed"] #save-confirm:hover {background:#fff4d7}
.save-summary[data-destination="unnamed"] #save-cancel {color:#fff;background:#08645f;border-color:#08645f}
.save-summary[data-destination="unnamed"] #save-cancel:hover {background:#044d48}
.save-summary[data-destination="unnamed"] #save-destination-note {border-inline-start:3px solid #aa7118;text-wrap:pretty}
#onboarding:has(.save-summary:not([hidden])) :is(.prep,.flow,.boundary,.status-label,#bootstrap,.action-note) {display:none}
#onboarding:has(.save-summary:not([hidden])) .brand {margin-bottom:14px}
#onboarding:has(.save-summary:not([hidden])) .intro {margin-bottom:12px}
#onboarding:has(.save-summary:not([hidden])) .notice {background:transparent;border:0;padding:0;color:#435c60}
#onboarding:has(#status.cancelled) :is(.intro,.prep,.flow,.boundary,.status-label,#bootstrap,.action-note) {display:none}
#onboarding:has(#status.cancelled) .brand {margin-bottom:16px}
#status.cancelled {background:#f2f6f7;border-color:#d7e2e5;color:#243f47;padding:16px;text-wrap:pretty}
#status.cancelled:focus-visible {outline:3px solid #125eae;outline-offset:4px}
@media(max-width:520px){
  .save-record {grid-template-columns:minmax(0,1fr)}
  #save-title {font-size:17px}
  .save-access {padding:10px 12px}
  .save-access svg {display:none}
  .save-summary-actions {flex-wrap:wrap;gap:8px}
  .save-summary-actions #save-confirm {flex-basis:153px;padding-inline:8px}
  .save-summary-actions #save-cancel {min-width:76px;flex:1 0 76px;padding-inline:8px}
}
@media(prefers-reduced-motion:no-preference){
  .save-summary:not([hidden]) {animation:save-in 180ms ease-out}
}
@media(forced-colors:active){.save-access,#save-destination-note {border:1px solid CanvasText}}
[hidden]{display:none!important}

.notice.warning{background:#fff8e8;border-color:#ddc48c;color:#6b4f00}.onboarding-retry{background:#fff;color:#183039;border:1px solid #789099}.onboarding-retry:hover{background:#edf4f4}
#onboarding[data-result-only] :is(.prep,.flow,.boundary){display:none}
#onboarding[data-completed] :is(.prep,.intro,.boundary,.flow,.status-label,.action-note){display:none}
#onboarding[data-completed] .actions{padding-top:10px;gap:20px}
#onboarding[data-completed] button{width:min(100%,340px)}
@media(prefers-reduced-motion:no-preference){#onboarding[data-completed] .actions{animation:save-in .2s ease-out}}
@keyframes save-in{from{opacity:.6;transform:translateY(4px)}to{opacity:1;transform:none}}
`;

export const ONBOARDING_JS = `(() => {
  const root = document.querySelector("#onboarding");
  const status = document.querySelector("#status");
  const button = document.querySelector("#bootstrap");
  const operationKey = "meccha-manual:onboarding-operation";
  const STORAGE_VERSION = 2;
  const configured = root?.dataset.bootstrapEnabled === "true";
  const LOGIN_RETURN_KEY = "meccha-manual:product-login-return";
  let initialHash = location.hash;
  if (!location.hash) {
    try {
      const savedLogin = JSON.parse(sessionStorage.getItem(LOGIN_RETURN_KEY) || "null");
      if (savedLogin && typeof savedLogin.hash === "string" && savedLogin.hash.startsWith("#") && savedLogin.hash.length <= 4096 && Number.isFinite(savedLogin.createdAt) && Date.now() - savedLogin.createdAt < 15 * 60 * 1000) {
        history.replaceState(null, "", location.pathname + location.search + savedLogin.hash);
        initialHash = location.hash;
        sessionStorage.removeItem(LOGIN_RETURN_KEY);
      }
    } catch {}
  }
  function redirectToProductLogin() {
    try { sessionStorage.setItem(LOGIN_RETURN_KEY, JSON.stringify({ hash: initialHash || location.hash, createdAt: Date.now() })); } catch {}
    const login = new URL("/", location.origin);
    login.searchParams.set("return", "/onboarding/continue");
    location.assign(login.toString());
  }
  const fragmentParams = new URLSearchParams(location.hash.slice(1));
  const fragmentValues = fragmentParams.getAll("handoff");
  const launchValues = fragmentParams.getAll("launchId");
  const extensionValues = fragmentParams.getAll("extensionId");
  const operationValues = fragmentParams.getAll("operationId");
  const claimIntentValues = fragmentParams.getAll("claimIntentId");
  const fingerprintValues = fragmentParams.getAll("draftFingerprint");
  const actionValues = fragmentParams.getAll("action");
  const officeFormatValues = fragmentParams.getAll("officeFormat");
  const requestedActionValues = fragmentParams.getAll("requestedAction");
  const requestedOfficeFormatValues = fragmentParams.getAll("requestedOfficeFormat");
  const resultValues = fragmentParams.getAll("resultOnly");
  const protocols = fragmentParams.getAll("claimProtocol");
  const fragmentProtocol = protocols.length === 0 ? undefined : protocols.length === 1 && protocols[0] === "2" ? 2 : null;
  // Older installed extensions still use v1. Never retry a v2 message with the old schema.
  function claimSchema(entry) {
    return entry?.claimProtocol === 2 ? "meccha-manual/cloud-claim-v2" : "meccha-manual/cloud-claim-v1";
  }
  const fragmentResultOnly = resultValues.length === 1 && resultValues[0] === "1";
  const hasFragment = location.hash.length > 0;
  const fragmentHandoff = !hasFragment ? undefined : fragmentValues.length === 1 ? fragmentValues[0] : null;
  const fragmentLaunchId = !hasFragment ? undefined : launchValues.length === 1 ? launchValues[0] : null;
  const fragmentExtensionId = !hasFragment ? undefined : extensionValues.length === 1 ? extensionValues[0] : null;
  const fragmentAction = !hasFragment ? undefined : actionValues.length === 1 ? actionValues[0] : actionValues.length === 0 ? "save" : null;
  const fragmentOfficeFormat = !hasFragment ? undefined : officeFormatValues.length === 1 ? officeFormatValues[0] : officeFormatValues.length === 0 ? undefined : null;
  const fragmentRequestedAction = requestedActionValues.length === 0 ? fragmentAction : requestedActionValues.length === 1 ? requestedActionValues[0] : null;
  const fragmentRequestedOfficeFormat = requestedOfficeFormatValues.length === 0 ? fragmentOfficeFormat : requestedOfficeFormatValues.length === 1 ? requestedOfficeFormatValues[0] : null;
  history.replaceState(null, "", location.pathname + location.search);
  let hashNavigationPending = false;
  function navigationChanged() { return hashNavigationPending || Boolean(location.hash); }
  function message(text, kind = "") { status.textContent = text; status.className = ("notice " + kind).trim(); }
  if (fragmentRequestedAction === "office" && validOfficeFormat(fragmentRequestedOfficeFormat)) {
    document.querySelector("h1")?.replaceChildren((fragmentRequestedOfficeFormat === "docx" ? "Word" : "PowerPoint") + " ファイルの作成");
    document.querySelector(".intro")?.replaceChildren("ログイン後に内容とワークスペース（手順書を保存する場所です）を確認します。手順書を保存すると、拡張機能がこの端末でファイルを作成します。");
    document.querySelector(".action-note")?.replaceChildren("作成したファイルはブラウザのダウンロード一覧で確認できます。");
    document.querySelector(".eyebrow")?.replaceChildren("Office出力");
  } else if (fragmentAction === "export_pdf" && fragmentRequestedAction === "export_pdf") {
    document.querySelector("h1")?.replaceChildren("PDFに保存する準備");
    document.querySelector(".intro")?.replaceChildren("ログインと内容の確認後、手順書をワークスペースに保存して印刷プレビューを開きます。");
    document.querySelector(".eyebrow")?.replaceChildren("PDF出力");
    document.querySelector(".action-note")?.replaceChildren("プレビューで「PDF / 印刷」を押し、印刷画面の送信先で「PDFに保存」を選んでください。");
  }
  function randomId() { const bytes = new Uint8Array(32); crypto.getRandomValues(bytes); let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte); return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", ""); }
  function validHandoff(value) { return /^[A-Za-z0-9_-]{43}$/.test(value || ""); }
  function validLaunchId(value) { return validHandoff(value); }
  function validExtensionId(value) { return /^[a-p]{32}$/.test(value || ""); }
  const HANDOFF_TTL_MS = 15 * 60 * 1000;
  function isFresh(value, now = Date.now()) { const createdAt = Date.parse(value?.createdAt || ""); return Number.isFinite(createdAt) && now - createdAt >= 0 && now - createdAt <= HANDOFF_TTL_MS; }
  function validOperationId(value) { return /^[A-Za-z0-9_-]{43}$/.test(value || ""); }
  function validClaimIntentId(value) { return /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value || ""); }
  function validDraftFingerprint(value) { return /^[a-f0-9]{64}$/.test(value || ""); }
  function validOfficeFormat(value) { return value === "docx" || value === "pptx"; }
  function validOutputAction(value) { return value === "save" || value === "share" || value === "office" || value === "export_pdf"; }
  function validOutputIntent(action, officeFormat) { return validOutputAction(action) && (action === "office" ? validOfficeFormat(officeFormat) : officeFormat === undefined); }
  function validPdfIntent(action, requested, launchId, extensionId, format, requestedFormat) {
    if (action !== "export_pdf" && requested !== "export_pdf") return true;
    return action === "export_pdf" && requested === action && validLaunchId(launchId) && validExtensionId(extensionId) && format === undefined && requestedFormat === undefined;
  }
  function needsLaunch(context) { return context.resultOnly === true || context.outputAction === "office" || context.outputAction === "export_pdf"; }
  function hasRecoveryIdentity(value) { return (value?.claimStatus === "finalize-pending" || value?.claimStatus === "completion-pending" || value?.claimStatus === "completed") && validOperationId(value.operationId) && validClaimIntentId(value.claimIntentId) && validDraftFingerprint(value.draftFingerprint); }
  function hasTerminalExpiry(value) { return value?.claimStatus === "expired" && validOperationId(value.operationId) && validClaimIntentId(value.claimIntentId) && validDraftFingerprint(value.draftFingerprint); }
  function recoveryFresh(value, now = Date.now()) { const expiresAt = Date.parse(value?.recoveryExpiresAt || ""); return Number.isFinite(expiresAt) && expiresAt > now; }
  function operationFresh(value, now = Date.now()) { return value?.recoveryExpiresAt !== undefined ? recoveryFresh(value, now) : isFresh(value, now); }
  function validCreatedAt(value) { return Number.isFinite(Date.parse(value || "")); }
  function isLegacyRecord(value) { return value && typeof value === "object" && !Array.isArray(value) && value.version === undefined && validHandoff(value.handoffId) && validOperationId(value.operationId) && validCreatedAt(value.createdAt); }
  function metadataFor(state) { return state.entries.find((entry) => entry.handoffId === state.activeHandoffId) || null; }
  function readSaved(now = Date.now()) {
    let raw;
    try { raw = sessionStorage.getItem(operationKey); } catch { return { ok: false, state: null, needsWrite: false }; }
    if (raw === null) return { ok: true, state: null, needsWrite: false };
    let value;
    try { value = JSON.parse(raw); } catch { return { ok: false, state: null, needsWrite: false }; }
    if (isLegacyRecord(value)) {
      const expired = !isFresh(value, now);
      const state = { version: STORAGE_VERSION, activeHandoffId: expired ? null : value.handoffId, entries: [{ handoffId: value.handoffId, operationId: value.operationId, outputAction: "save", createdAt: value.createdAt, state: expired ? "expired" : "active" }] };
      return { ok: true, state, needsWrite: true };
    }
    if (!value || typeof value !== "object" || Array.isArray(value) || value.version !== STORAGE_VERSION || !Array.isArray(value.entries) || value.entries.length === 0 || !(value.activeHandoffId === null || validHandoff(value.activeHandoffId))) return { ok: false, state: null, needsWrite: false };
    const handoffs = new Set();
    const operations = new Set();
    for (const entry of value.entries) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry) || !validHandoff(entry.handoffId) || !validOperationId(entry.operationId) || !validCreatedAt(entry.createdAt) || (entry.state !== "active" && entry.state !== "expired" && entry.state !== "recovery" && entry.state !== "recovery-probe") || handoffs.has(entry.handoffId) || operations.has(entry.operationId)) return { ok: false, state: null, needsWrite: false };
      if (entry.extensionId !== undefined && !validExtensionId(entry.extensionId)) return { ok: false, state: null, needsWrite: false };
      if (entry.claimProtocol !== undefined && (entry.claimProtocol !== 2 || !validExtensionId(entry.extensionId))) return { ok: false, state: null, needsWrite: false };
      if (entry.launchId !== undefined && !validLaunchId(entry.launchId)) return { ok: false, state: null, needsWrite: false };
      handoffs.add(entry.handoffId);
      operations.add(entry.operationId);
    }
    if (value.activeHandoffId === null && value.entries.some((entry) => entry.state === "active")) return { ok: false, state: null, needsWrite: false };
    const state = { version: STORAGE_VERSION, activeHandoffId: value.activeHandoffId, entries: value.entries.map((entry) => ({ ...entry, outputAction: entry.outputAction || "save" })) };
    const mirror = metadataFor(state);
    if (value.activeHandoffId !== null && !mirror) return { ok: false, state: null, needsWrite: false };
    let needsWrite = value.entries.some((entry) => entry.outputAction === undefined);
    for (const entry of state.entries) {
      if (!validPdfIntent(entry.outputAction, entry.requestedAction, entry.launchId, entry.extensionId, entry.officeFormat, entry.requestedOfficeFormat)) return { ok: false, state: null, needsWrite: false };
      if (entry.resultOnly !== undefined && (entry.resultOnly !== true || !validLaunchId(entry.launchId) || !validExtensionId(entry.extensionId) ||
          !(hasRecoveryIdentity(entry) || hasTerminalExpiry(entry)) || entry.outputAction !== entry.requestedAction ||
          entry.officeFormat !== entry.requestedOfficeFormat)) return { ok: false, state: null, needsWrite: false };
      if (entry.requestedAction !== undefined && !validOutputAction(entry.requestedAction)) return { ok: false, state: null, needsWrite: false };
      if (!validOutputIntent(entry.outputAction, entry.officeFormat)) return { ok: false, state: null, needsWrite: false };
      if (entry.requestedAction !== undefined && !validOutputIntent(entry.requestedAction, entry.requestedOfficeFormat)) return { ok: false, state: null, needsWrite: false };
      if (entry.state === "active" && !operationFresh(entry, now)) { entry.state = hasRecoveryIdentity(entry) ? "recovery" : "expired"; needsWrite = true; }
    }
    return { ok: true, state, needsWrite };
  }
  function persistState(state) { try { sessionStorage.setItem(operationKey, JSON.stringify(state)); return true; } catch { return false; } }
  let capturedContext;
  let capturedContextInitialized = false;
  function handleHashChange(event) {
    let eventHash = "";
    try { eventHash = new URL(event?.newURL || "").hash; } catch { return; }
    if (!eventHash || eventHash !== location.hash) return;
    hashNavigationPending = true;
    button.disabled = true;
    location.reload();
  }
  window.addEventListener("hashchange", handleHashChange);
  function initializeCapturedContext() {
    if (capturedContextInitialized) {
      const saved = readSaved();
      if (saved.ok && saved.needsWrite && saved.state && !persistState(saved.state)) return null;
      const latest = saved.ok ? saved.state?.entries.find((entry) => entry.handoffId === capturedContext?.handoffId && entry.operationId === capturedContext?.operationId) : null;
      if (latest) capturedContext = latest;
      return capturedContext;
    }
    capturedContextInitialized = true;
    if (!validPdfIntent(fragmentAction, fragmentRequestedAction, fragmentLaunchId, fragmentExtensionId, fragmentOfficeFormat, fragmentRequestedOfficeFormat)) return null;
    if (fragmentProtocol === null || (fragmentProtocol === 2 && !validExtensionId(fragmentExtensionId))) return null;
    if (resultValues.length && (!fragmentResultOnly || !validLaunchId(fragmentLaunchId) || !validExtensionId(fragmentExtensionId) ||
        operationValues.length !== 1 || claimIntentValues.length !== 1 || fingerprintValues.length !== 1 ||
        requestedActionValues.length || requestedOfficeFormatValues.length)) return null;
    if (fragmentAction === "export_pdf" && Array.from(fragmentParams.keys()).some(key => !["handoff", "claimProtocol", "launchId", "extensionId", "operationId", "claimIntentId", "draftFingerprint", "action", "requestedAction", "resultOnly"].includes(key))) return null;
    if (!hasFragment || !validHandoff(fragmentHandoff) || !validOutputIntent(fragmentRequestedAction, fragmentRequestedOfficeFormat) || (launchValues.length > 0 && (launchValues.length !== 1 || !validLaunchId(fragmentLaunchId))) || (extensionValues.length > 0 && !validExtensionId(fragmentExtensionId)) || (actionValues.length > 1 || (actionValues.length === 1 && !validOutputIntent(fragmentAction, fragmentOfficeFormat))) || (officeFormatValues.length > 1 || (officeFormatValues.length === 1 && !validOfficeFormat(fragmentOfficeFormat))) || (requestedOfficeFormatValues.length > 1 || (requestedOfficeFormatValues.length === 1 && !validOfficeFormat(fragmentRequestedOfficeFormat))) || (operationValues.length > 0 && (operationValues.length !== 1 || !validOperationId(operationValues[0]))) || (claimIntentValues.length > 0 && (claimIntentValues.length !== 1 || !validClaimIntentId(claimIntentValues[0]))) || (fingerprintValues.length > 0 && (fingerprintValues.length !== 1 || !validDraftFingerprint(fingerprintValues[0])))) return null;
    const saved = readSaved();
    if (!saved.ok) return null;
    let state = saved.state;
    if (saved.needsWrite && (!state || !persistState(state))) return null;
    if (!state) {
      try {
        const now = Date.now();
        const recovery = operationValues.length === 1 && claimIntentValues.length === 1 && fingerprintValues.length === 1;
        const entry = { handoffId: fragmentHandoff, ...(fragmentProtocol === 2 ? { claimProtocol: 2 } : {}), ...(fragmentResultOnly ? { resultOnly: true } : {}), operationId: recovery ? operationValues[0] : randomId(), outputAction: fragmentAction, ...(fragmentAction === "office" ? { officeFormat: fragmentOfficeFormat } : {}), requestedAction: fragmentRequestedAction, ...(fragmentRequestedAction === "office" ? { requestedOfficeFormat: fragmentRequestedOfficeFormat } : {}), createdAt: new Date(now).toISOString(), state: recovery ? "recovery" : "active", ...(validExtensionId(fragmentExtensionId) ? { extensionId: fragmentExtensionId } : {}), ...(validLaunchId(fragmentLaunchId) ? { launchId: fragmentLaunchId } : {}), ...(recovery ? { claimStatus: "finalize-pending", claimIntentId: claimIntentValues[0], draftFingerprint: fingerprintValues[0] } : {}) };
        state = { version: STORAGE_VERSION, activeHandoffId: fragmentHandoff, entries: [entry] };
        if (!persistState(state)) return null;
        capturedContext = entry;
      } catch { capturedContext = null; }
      return capturedContext;
    }
    const existing = state.entries.find((entry) => entry.handoffId === fragmentHandoff);
    if (existing) {
      if (existing.claimProtocol !== fragmentProtocol) return null;
      if (Boolean(existing.resultOnly) !== fragmentResultOnly || (fragmentResultOnly &&
          (existing.launchId !== fragmentLaunchId || existing.extensionId !== fragmentExtensionId || existing.operationId !== operationValues[0] ||
           existing.claimIntentId !== claimIntentValues[0] || existing.draftFingerprint !== fingerprintValues[0]))) return null;
      if (existing.outputAction === "export_pdf" && (existing.launchId !== fragmentLaunchId || existing.extensionId !== fragmentExtensionId)) return null;
      if ((existing.outputAction || "save") !== fragmentAction || (existing.outputAction === "office" && (existing.officeFormat !== fragmentOfficeFormat || fragmentRequestedAction !== "office" || fragmentRequestedOfficeFormat !== fragmentOfficeFormat))) return null;
      if (existing.requestedAction !== fragmentRequestedAction || existing.requestedOfficeFormat !== fragmentRequestedOfficeFormat) {
        existing.requestedAction = fragmentRequestedAction;
        if (fragmentRequestedAction === "office") existing.requestedOfficeFormat = fragmentRequestedOfficeFormat;
        if (!persistState(state)) return null;
      }
      if (hasTerminalExpiry(existing)) { capturedContext = existing; return capturedContext; }
      if (existing.state === "recovery" && hasRecoveryIdentity(existing)) {
        state.activeHandoffId = fragmentHandoff;
        if (!persistState(state)) return null;
        capturedContext = existing;
        return capturedContext;
      }
      if (existing.state !== "active" || !operationFresh(existing)) {
        if (existing.state === "expired" && validExtensionId(fragmentExtensionId)) {
          existing.state = "recovery-probe";
          state.activeHandoffId = fragmentHandoff;
          if (!persistState(state)) return null;
          capturedContext = existing;
          return capturedContext;
        }
        if (state.activeHandoffId !== fragmentHandoff) {
          state.activeHandoffId = fragmentHandoff;
          if (!persistState(state)) return null;
        }
        return null;
      }
      if (state.activeHandoffId !== fragmentHandoff) {
        state.activeHandoffId = fragmentHandoff;
        if (!persistState(state)) return null;
      }
      capturedContext = existing;
      return capturedContext;
    }
    try {
      const now = Date.now();
      const recovery = operationValues.length === 1 && claimIntentValues.length === 1 && fingerprintValues.length === 1;
      const entry = { handoffId: fragmentHandoff, ...(fragmentProtocol === 2 ? { claimProtocol: 2 } : {}), ...(fragmentResultOnly ? { resultOnly: true } : {}), operationId: recovery ? operationValues[0] : randomId(), outputAction: fragmentAction, ...(fragmentAction === "office" ? { officeFormat: fragmentOfficeFormat } : {}), requestedAction: fragmentRequestedAction, ...(fragmentRequestedAction === "office" ? { requestedOfficeFormat: fragmentRequestedOfficeFormat } : {}), createdAt: new Date(now).toISOString(), state: recovery ? "recovery" : "active", ...(validExtensionId(fragmentExtensionId) ? { extensionId: fragmentExtensionId } : {}), ...(validLaunchId(fragmentLaunchId) ? { launchId: fragmentLaunchId } : {}), ...(recovery ? { claimStatus: "finalize-pending", claimIntentId: claimIntentValues[0], draftFingerprint: fingerprintValues[0] } : {}) };
      state.entries.push(entry);
      state.activeHandoffId = fragmentHandoff;
      if (!persistState(state)) return null;
      capturedContext = entry;
    } catch { capturedContext = null; }
    return capturedContext;
  }
  function initializeActiveContext() {
    if (capturedContextInitialized) {
      const saved = readSaved();
      if (saved.ok && saved.needsWrite && saved.state && !persistState(saved.state)) return null;
      const latest = saved.ok ? saved.state?.entries.find((entry) => entry.handoffId === capturedContext?.handoffId && entry.operationId === capturedContext?.operationId) : null;
      if (latest) capturedContext = latest;
      return capturedContext;
    }
    capturedContextInitialized = true;
    const saved = readSaved();
    if (!saved.ok || !saved.state) return null;
    if (saved.needsWrite && !persistState(saved.state)) return null;
    const active = metadataFor(saved.state);
    if (hasTerminalExpiry(active)) { capturedContext = active; return capturedContext; }
    if (active?.state === "expired" && validExtensionId(active.extensionId)) {
      active.state = "recovery-probe";
      if (!persistState(saved.state)) return null;
      capturedContext = active;
      return capturedContext;
    }
    if (!active || (active.state !== "active" && active.state !== "recovery-probe" && !(active.state === "recovery" && hasRecoveryIdentity(active))) || (active.state === "active" && !operationFresh(active))) return null;
    capturedContext = active;
    return capturedContext;
  }
  function expireCapturedContext(context) {
    context.state = context.claimStatus === "expired" ? "expired" : hasRecoveryIdentity(context) ? "recovery" : "expired";
    const saved = readSaved();
    if (!saved.ok || !saved.state) return false;
    const matching = saved.state.entries.find((entry) => entry.handoffId === context.handoffId && entry.operationId === context.operationId);
    if (!matching) return false;
    const nextState = matching.claimStatus === "expired" ? "expired" : hasRecoveryIdentity(matching) ? "recovery" : "expired";
    if (matching.state !== nextState || saved.needsWrite) {
      matching.state = nextState;
      if (!persistState(saved.state)) return false;
    }
    return true;
  }
  function currentOperation() {
    if (navigationChanged()) return null;
    const context = hasFragment ? initializeCapturedContext() : initializeActiveContext();
    if (!context || (context.state !== "active" && context.state !== "recovery-probe" && !(context.state === "recovery" && hasRecoveryIdentity(context)))) return null;
    if (context.state === "recovery-probe") return context;
    if (context.state === "recovery" && hasRecoveryIdentity(context)) return context;
    if (!operationFresh(context)) {
      expireCapturedContext(context);
      return null;
    }
    return context;
  }
  function getHandoff() {
    if (hasFragment) return validHandoff(fragmentHandoff) && currentOperation() ? fragmentHandoff : null;
    const active = currentOperation();
    return active ? active.handoffId : null;
  }
  function operationId() {
    return currentOperation()?.operationId || null;
  }
  if (configured && hasFragment && validHandoff(fragmentHandoff)) initializeCapturedContext();
  function setButton(label, disabled = false) { button.textContent = label; button.disabled = disabled; }
  function saveCloudMetadata(values) {
    try {
      const saved = readSaved();
      if (!saved.ok || !saved.state) return false;
      const active = saved.state.entries.find((entry) => entry.handoffId === values.handoffId && entry.operationId === values.operationId);
      if (!active) return false;
      Object.assign(active, values);
      return persistState(saved.state);
    } catch { return false; }
  }
  function extensionIdFor(context) { return context?.extensionId || null; }
  async function signalPageReady(context) {
    if (!configured || !hasFragment || !validHandoff(fragmentHandoff) || !validLaunchId(fragmentLaunchId) || !validExtensionId(fragmentExtensionId) || !context || context.handoffId !== fragmentHandoff) return false;
    if (!globalThis.chrome?.runtime?.sendMessage) return false;
    let reply;
    try {
      reply = await chrome.runtime.sendMessage(fragmentExtensionId, { schema: claimSchema(context), type: "handoff.page-ready", handoffId: fragmentHandoff, launchId: fragmentLaunchId, action: context.outputAction || "save", ...(context.outputAction === "office" ? { officeFormat: context.officeFormat } : {}) });
    } catch {
      return false;
    }
    if (reply?.ok !== true || !["manual", "ready"].includes(reply.status) || (context.outputAction === "office" && reply.officeFormat !== context.officeFormat) || (context.outputAction !== "office" && reply.officeFormat !== undefined)) return false;
    const saved = readSaved();
    const matching = saved.ok ? saved.state?.entries.find((entry) => entry.handoffId === context.handoffId && entry.operationId === context.operationId) : null;
    if (!matching || !validDraftFingerprint(reply.draftFingerprint) || !validCreatedAt(reply.expiresAt) || !validExtensionId(reply.extensionId)) return false;
    Object.assign(matching, { launchId: fragmentLaunchId, extensionId: reply.extensionId, draftFingerprint: reply.draftFingerprint, expiresAt: reply.expiresAt });
    if (!persistState(saved.state)) return false;
    Object.assign(context, matching);
    return true;
  }
  async function signalAccessReturn(context) {
    if (!configured || hasFragment || !context || !validHandoff(context.handoffId) || !validLaunchId(context.launchId) || !validExtensionId(context.extensionId) || !validOperationId(context.operationId) || !validDraftFingerprint(context.draftFingerprint) || !validCreatedAt(context.expiresAt) || !globalThis.chrome?.runtime?.sendMessage) return false;
    try {
      const reply = await chrome.runtime.sendMessage(context.extensionId, { schema: claimSchema(context), type: "handoff.access-return", handoffId: context.handoffId, launchId: context.launchId, extensionId: context.extensionId, operationId: context.operationId, action: context.outputAction || "save", ...(context.outputAction === "office" ? { officeFormat: context.officeFormat } : {}), draftFingerprint: context.draftFingerprint, expiresAt: context.expiresAt });
      return reply?.ok === true && ["restored", "recovery"].includes(reply.status);
    } catch {
      return false;
    }
  }
  function markRecoveryProbe(context) { if (!context) return null; context.state = "recovery-probe"; capturedContext = context; return context; }
  async function beginExtensionContext(context) {
    if (!context || context.state !== "active") return context;
    const extensionId = extensionIdFor(context);
    if (!extensionId) return context;
    if (needsLaunch(context) && !validLaunchId(context.launchId)) throw new Error("EXTENSION_HANDOFF_REQUIRED");
    if (!globalThis.chrome?.runtime?.sendMessage) throw new Error("EXTENSION_HANDOFF_REQUIRED");
    let reply;
    try {
      reply = await chrome.runtime.sendMessage(extensionId, { schema: claimSchema(context), type: "handoff.begin", handoffId: context.handoffId, action: context.outputAction || "save", ...(context.outputAction === "office" ? { officeFormat: context.officeFormat, launchId: context.launchId } : context.outputAction === "export_pdf" ? { launchId: context.launchId } : {}) });
    } catch { throw new Error("HANDOFF_BEGIN_FAILED"); }
    if (!reply?.ok || !["active", "expired"].includes(reply.status) || !validOperationId(reply.operationId) || !Number.isFinite(Date.parse(reply.expiresAt || ""))) throw new Error(reply?.error || "HANDOFF_BEGIN_FAILED");
    const saved = readSaved();
    if (!saved.ok || !saved.state) throw new Error("CLOUD_STATE_UNAVAILABLE");
    const matching = saved.state.entries.find((entry) => entry.handoffId === context.handoffId);
    if (!matching) throw new Error("EXTENSION_HANDOFF_REQUIRED");
    matching.operationId = reply.operationId;
    matching.recoveryExpiresAt = reply.expiresAt;
    if (reply.status === "expired" || Date.parse(reply.expiresAt) <= Date.now()) {
      matching.state = "expired";
      if (!persistState(saved.state)) throw new Error("CLOUD_STATE_UNAVAILABLE");
      capturedContext = matching;
      return null;
    }
    if (!persistState(saved.state)) throw new Error("CLOUD_STATE_UNAVAILABLE");
    capturedContext = matching;
    return matching;
  }
  const genericErrorGuidance = "保存の準備を続けられませんでした。下書きは拡張機能に残っています。編集画面のタブに戻って、保存・共有を選び直してください。";
  function errorGuidance(code) {
    const guidance = {
      DRAFT_CLAIM_PENDING: "前の保存結果を確認する必要があります。編集画面からもう一度進んでください。下書きはこの端末に残っています。",
      DRAFT_CLOUD_CHANGED: "前の保存が完了しています。新しい編集を保存するには、編集画面からもう一度進んでください。",
      DRAFT_CHANGED: "転送後の新しい編集はこの端末に残っています。前の保存結果を確認してから、編集画面で保存をやり直してください。",
      CLOUD_REFERENCE_INCOMPLETE: "保存先の版を確認できません。同じ手順書を重複作成せず、下書きをこの端末に保持しています。",
      SAVE_DESTINATION_CHANGED: "保存先を確認できませんでした。ログイン中のアカウントと保存先を確認してから、もう一度お試しください。下書きはこの端末に残っています。",
      HANDOFF_EXPIRED_OR_UNKNOWN: "保存の受渡し情報が見つからないか、期限が切れました。下書きはこの端末に残っています。編集画面から保存・共有を選び直してください。",
      HANDOFF_REQUEST_REJECTED: "保存の受渡しを確認できませんでした。下書きはこの端末に残っています。編集画面から保存・共有を選び直してください。",
      CLAIM_TOO_LARGE: "手順書または画像が保存できる容量を超えています。下書きはこの端末に残っています。編集画面で手順や画像を減らして、保存をやり直してください。",
      DRAFT_INVALID: "保存する下書きの内容を確認できませんでした。下書きはこの端末に残っています。編集画面で内容を確認して、保存をやり直してください。",
      DRAFT_FINGERPRINT_REQUIRED: "保存する下書きの版を確認できませんでした。下書きはこの端末に残っています。編集画面から保存・共有を選び直してください。",
      EXTENSION_HANDOFF_REQUIRED: "拡張機能からの受渡し情報を確認できませんでした。下書きはこの端末に残っています。拡張機能の編集画面から保存・共有を選び直してください。",
      EXTENSION_MESSAGE_UNAVAILABLE: "拡張機能と通信できませんでした。下書きはこの端末に残っています。拡張機能が有効か確認して、編集画面から保存をやり直してください。",
      HANDOFF_FAILED: "拡張機能から下書きを受け取れませんでした。下書きはこの端末に残っています。編集画面から保存・共有を選び直してください。",
      HANDOFF_BEGIN_FAILED: "保存の受渡しを開始できませんでした。下書きはこの端末に残っています。編集画面から保存・共有を選び直してください。",
      CLAIM_RESULT_INVALID: "保存結果を確認できませんでした。元の下書きはこの端末に保持しています。同じ操作で保存結果をもう一度確認してください。",
      CLOUD_STATE_UNAVAILABLE: "保存状況を端末に記録できませんでした。元の下書きはこの端末に保持しています。同じ操作で保存結果をもう一度確認してください。",
      CHUNK_SEQUENCE_INVALID: "画像の受渡しを確認できませんでした。下書きと画像はこの端末に残っています。編集画面から保存をやり直してください。",
      OFFICE_RETURN_REJECTED: "編集画面を開けませんでした。下書きはこの端末に残っています。元の編集画面へ戻って、Office出力をもう一度選んでください。"
    };
    return Object.hasOwn(guidance, code) ? guidance[code] : null;
  }
  function displayError(error, fallback = genericErrorGuidance) {
    const text = typeof error?.message === "string" ? error.message : "";
    const guidance = errorGuidance(text);
    if (guidance) return guidance;
    if (/[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+/u.test(text)) return genericErrorGuidance;
    if (!/[ぁ-んァ-ヶ一-龠]/u.test(text)) return fallback;
    return text;
  }
  async function extensionMessage(extensionId, type, context, extra = {}) {
    if (navigationChanged()) throw new Error("CLAIM_RESULT_INVALID");
    if (!validExtensionId(extensionId) || !context?.handoffId || !context?.operationId) throw new Error("EXTENSION_HANDOFF_REQUIRED");
    if (needsLaunch(context) && !validLaunchId(context.launchId)) throw new Error("EXTENSION_HANDOFF_REQUIRED");
    if (!globalThis.chrome?.runtime?.sendMessage) throw new Error("EXTENSION_MESSAGE_UNAVAILABLE");
    const reply = await chrome.runtime.sendMessage(extensionId, { schema: claimSchema(context), type, handoffId: context.handoffId, action: context.outputAction || "save", ...(context.outputAction === "office" ? { officeFormat: context.officeFormat } : {}), ...(needsLaunch(context) ? { launchId: context.launchId } : {}), ...extra });
    if (!reply?.ok) {
      throw new Error(errorGuidance(reply?.error) || genericErrorGuidance);
    }
    return reply;
  }
  async function recoverExtensionContext(context) {
    const extensionId = extensionIdFor(context);
    if (!extensionId || !globalThis.chrome?.runtime?.sendMessage || !context?.handoffId) return context;
    if (needsLaunch(context) && !validLaunchId(context.launchId)) return context;
    let reply;
    try {
      reply = await chrome.runtime.sendMessage(extensionId, { schema: claimSchema(context), type: "handoff.recovery", handoffId: context.handoffId, action: context.outputAction || "save", ...(context.outputAction === "office" ? { officeFormat: context.officeFormat, launchId: context.launchId } : context.outputAction === "export_pdf" ? { launchId: context.launchId } : {}) });
    } catch {
      context.state = "recovery-probe";
      const saved = readSaved();
      const matching = saved.ok ? saved.state?.entries.find((entry) => entry.handoffId === context.handoffId && entry.operationId === context.operationId) : null;
      if (matching) { matching.state = "recovery-probe"; persistState(saved.state); }
      return context;
    }
    if (reply?.error === "RECOVERY_NOT_FOUND") {
      if (context.state !== "recovery-probe" && operationFresh(context)) return context;
      const saved = readSaved();
      if (!saved.ok || !saved.state) return context;
      const matching = saved.state.entries.find((entry) => entry.handoffId === context.handoffId && entry.operationId === context.operationId);
      if (!matching) return context;
      if (!operationFresh(matching)) {
        matching.state = hasRecoveryIdentity(matching) ? "recovery" : "expired";
        if (!persistState(saved.state)) return context;
        capturedContext = matching;
        return matching.state === "expired" ? null : matching;
      }
      matching.state = "active";
      if (!persistState(saved.state)) return context;
      capturedContext = matching;
      return matching;
    }
    const validRecoveryStatus = ["finalize-pending", "completion-pending", "completed", "expired"].includes(reply?.status);
    if (!reply?.ok || !validRecoveryStatus || !validOperationId(reply.operationId) || !validClaimIntentId(reply.claimIntentId) || !validDraftFingerprint(reply.draftFingerprint) || !Number.isFinite(Date.parse(reply.expiresAt || ""))) {
      if (context.state === "recovery-probe") {
        context.state = "recovery-probe";
        const saved = readSaved();
        const matching = saved.ok ? saved.state?.entries.find((entry) => entry.handoffId === context.handoffId && entry.operationId === context.operationId) : null;
        if (matching) { matching.state = "recovery-probe"; persistState(saved.state); }
        return context;
      }
      context.state = "recovery-probe";
      const saved = readSaved();
      const matching = saved.ok ? saved.state?.entries.find((entry) => entry.handoffId === context.handoffId && entry.operationId === context.operationId) : null;
      if (matching) { matching.state = "recovery-probe"; persistState(saved.state); }
      return context;
    }
    const saved = readSaved();
    if (!saved.ok || !saved.state) return markRecoveryProbe(context);
    const matching = saved.state.entries.find((entry) => entry.handoffId === context.handoffId);
    if (!matching) return markRecoveryProbe(context);
    if (hasRecoveryIdentity(matching) && (matching.operationId !== reply.operationId || matching.claimIntentId !== reply.claimIntentId ||
        matching.draftFingerprint !== reply.draftFingerprint || (matching.manualId && reply.manualId && matching.manualId !== reply.manualId))) {
      throw new Error("CLAIM_RESULT_INVALID");
    }
    // The Web tab stores the server's receipt before notifying the extension.
    // If that notification was interrupted, keep recovery read-only.
    const hasReceipt = matching.claimStatus === "completion-pending" || matching.claimStatus === "completed";
    const claimStatus = hasReceipt && reply.status === "finalize-pending" ? "completion-pending" : reply.status;
    const canWrite = claimStatus === "finalize-pending" && Date.parse(reply.expiresAt) > Date.now();
    Object.assign(matching, {
      operationId: reply.operationId, claimIntentId: reply.claimIntentId, draftFingerprint: reply.draftFingerprint,
      claimStatus, state: claimStatus === "expired" ? "expired" : canWrite ? "active" : "recovery",
      recoveryExpiresAt: reply.expiresAt, ...(reply.manualId ? { manualId: reply.manualId } : {})
    });
    if (!persistState(saved.state)) return markRecoveryProbe(context);
    capturedContext = matching;
    return matching;
  }
  function decodeChunk(value) {
    const binary = atob(value || "");
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }
  function metadataForContext(context) {
    if (!context?.handoffId || !context?.operationId) return null;
    const saved = readSaved();
    if (!saved.ok || !saved.state) return null;
    return saved.state.entries.find((entry) => entry.handoffId === context.handoffId && entry.operationId === context.operationId) || null;
  }
  function ensureFinalizeWriteAllowed(context) {
    if (navigationChanged() || context?.resultOnly) throw new Error("CLAIM_RESULT_INVALID");
    if (context?.state === "active" && operationFresh(context)) return;
    expireCapturedContext(context || {});
    throw new Error("保存準備の期限が切れました。元の下書きはこの端末に保持しています。新しい保存は開始していません。");
  }
  function claimManualForWeb(prepared) {
    if (!prepared?.draft || !Array.isArray(prepared.draft.steps) || !Array.isArray(prepared.assets)) throw new Error("DRAFT_INVALID");
    const slots = new Map(prepared.assets.map((asset) => [asset.screenshotId, asset.assetSlot]));
    const steps = prepared.draft.steps.map((step, index) => {
      const assetSlot = step.screenshotId === undefined ? null : slots.get(step.screenshotId);
      if (step.screenshotId !== undefined && !Number.isInteger(assetSlot)) throw new Error("DRAFT_INVALID");
      return {
        type: typeof step.type === "string" ? step.type : "action",
        title: typeof step.title === "string" ? step.title : (Array.from(String(step.instruction || "").trim().split(/\\r?\\n/u)[0].trim()).slice(0, 128).join("") || "操作の説明"),
        instruction: String(step.instruction || ""),
        actionType: step.actionType ?? null,
        targetText: step.targetText ?? null,
        url: step.url ?? null,
        assetSlot,
        annotations: Array.isArray(step.annotations) ? step.annotations : []
      };
    });
    return { title: String(prepared.draft.title || ""), description: String(prepared.draft.description || ""), steps };
  }
  function canRedisplayReceipt(context) {
    if (hasFragment || !context || context.resultOnly || context.claimStatus !== "completed" || !operationFresh(context)) return false;
    if (context.outputAction === "office" || context.requestedAction === "office") {
      if (context.outputAction !== "office" || context.requestedAction !== "office" || context.officeFormat !== context.requestedOfficeFormat ||
          !validExtensionId(context.extensionId) || !validLaunchId(context.launchId)) return false;
    }
    try { confirmedClaimReference(context, context.manualId, context.cloudRef); return true; } catch { return false; }
  }
  function offerManualList(text, kind) {
    message(text, kind);
    setButton("手順書の一覧を開く");
    button.onclick = () => { if (!navigationChanged()) location.href = "/manuals"; };
    return true;
  }
  function showPastReceipt(context) {
    // Completed transfers cannot restore a launch. Never reuse a stale
    // reference to select a manual, request sharing or restart an output.
    root.dataset.completed = "true";
    const heading = operationFresh(context) ? "保存先を確認してください" : "この画面の有効期限が切れました";
    document.title = "保存結果の確認 | めっちゃマニュアル";
    root.querySelector?.(".eyebrow")?.replaceChildren("保存結果の確認");
    root.querySelector?.("h1")?.replaceChildren(heading);
    button.removeEventListener("click", bootstrap);
    const hint = context.outputAction === "office" ? "ファイルはブラウザのダウンロード一覧で確認できます。" : "";
    return offerManualList(hint + "保存に使ったアカウントで手順書の一覧を確認してください。", "warning");
  }
  function showClaimSuccess(context, manualId) {
    const isOffice = (context?.requestedAction || context?.outputAction) === "office";
    const isShare = (context?.requestedAction || context?.outputAction) === "share";
    const purpose = isOffice ? (context.officeFormat === "docx" ? "Word 出力" : "PowerPoint 出力")
      : isShare ? "共有の準備" : context.outputAction === "export_pdf" ? "PDF 出力" : "ワークスペース";
    root.dataset.completed = "true";
    document.title = "保存完了 | めっちゃマニュアル";
    root.querySelector?.(".eyebrow")?.replaceChildren(purpose);
    root.querySelector?.("h1")?.replaceChildren("手順書を保存しました");
    button.removeEventListener("click", bootstrap);
    if (context.outputAction === "export_pdf") {
      return offerManualList("一覧から内容を確認して「PDF・印刷プレビュー」を開いてください。", "success");
    }
    if (isOffice) {
      message("ブラウザのダウンロード一覧にファイルがない場合は「編集画面を開く」を押して、作成結果を確認してください。", "success");
      setButton("編集画面を開く", false);
      button.onclick = async () => {
        if (navigationChanged()) return;
        if (!operationFresh(context)) return showPastReceipt(context);
        button.disabled = true;
        try {
          if (navigationChanged() || !validExtensionId(extensionIdFor(context))) throw new Error("OFFICE_RETURN_REJECTED");
          const reply = await chrome.runtime.sendMessage(extensionIdFor(context), { schema: claimSchema(context), type: "handoff.office-return", handoffId: context.handoffId, launchId: context.launchId, officeFormat: context.officeFormat });
          if (!reply?.ok) throw new Error("OFFICE_RETURN_REJECTED");
          message("編集画面を開きました。Officeファイルの作成結果を確認できます。", "success");
        } catch {
          message("編集画面を開けませんでした。元の編集画面へ戻って、Office出力をもう一度選んでください。", "error");
          button.disabled = false;
        }
      };
      return Boolean(manualId);
    }
    message(isShare ? "この保存操作では共有リンクを発行していません。現在の共有状況や公開範囲は共有設定で確認できます。"
      : "保存した手順書を開いて、続きから編集できます。", "success");
    setButton(isShare ? "共有設定を開く" : "保存した手順書を開く");
    button.onclick = () => {
      if (navigationChanged()) return;
      if (!operationFresh(context)) return showPastReceipt(context);
      if (isShare) { location.href = "/manuals?shareManualId=" + encodeURIComponent(manualId); return; }
      const saved = readSaved();
      const entry = saved.state && metadataFor(saved.state);
      const sameSave = entry && entry.handoffId === context.handoffId && entry.operationId === context.operationId &&
        entry.claimStatus === "completed" && entry.manualId === manualId && entry.cloudRef?.manualId === manualId;
      location.href = sameSave ? "/manuals#saved" : "/manuals";
    };
    return Boolean(manualId);
  }
  function confirmedPdfReference(context, manualId, ref) {
    const entry = metadataForContext(context);
    if (!entry || entry.outputAction !== "export_pdf" || entry.requestedAction !== "export_pdf" ||
        entry.launchId !== context.launchId || entry.extensionId !== context.extensionId) throw new Error("CLOUD_REFERENCE_INCOMPLETE");
    return confirmedClaimReference(entry, manualId, ref);
  }
  function confirmedClaimReference(entry, manualId, ref) {
    if (!hasRecoveryIdentity(entry) ||
        !validClaimIntentId(manualId) || ref?.manualId !== manualId || !validClaimIntentId(ref.workspaceId) ||
        !validClaimIntentId(ref.revisionId) || !/^[a-f0-9]{32}$/.test(ref.contentVersion || "") ||
        !validCreatedAt(ref.updatedAt) || new Date(ref.updatedAt).toISOString() !== ref.updatedAt ||
        (entry.workspaceId && entry.workspaceId !== ref.workspaceId) || (entry.manualId && entry.manualId !== manualId) ||
        (entry.cloudRef && !["workspaceId", "manualId", "revisionId", "updatedAt", "contentVersion"].every(key => entry.cloudRef[key] === ref[key]))) {
      throw new Error("CLOUD_REFERENCE_INCOMPLETE");
    }
    return { workspaceId: ref.workspaceId, manualId, revisionId: ref.revisionId, updatedAt: ref.updatedAt, contentVersion: ref.contentVersion };
  }
  function resumePdf(context, manualId) {
    const saved = readSaved();
    const entry = saved.state && metadataFor(saved.state);
    if (!entry || entry.handoffId !== context.handoffId || entry.operationId !== context.operationId ||
        entry.claimStatus !== "completed" || !operationFresh(entry) || navigationChanged() ||
        typeof entry.pdfImageMap !== "string" || !/^[01]{1,200}$/.test(entry.pdfImageMap)) return showClaimSuccess(context, manualId);
    confirmedPdfReference(context, manualId, entry.cloudRef);
    // Consume this short-lived marker on the next navigation only. A completed
    // claim by itself (including reload or recovery) never opens a preview.
    entry.pdfRequestedAt = Date.now();
    if (!persistState(saved.state)) throw new Error("CLOUD_STATE_UNAVAILABLE");
    setButton("印刷プレビューを準備中…", true);
    message("保存した手順書の印刷プレビューを開きます。", "success");
    location.replace("/manuals#export_pdf");
    return true;
  }
  async function completePending(context, extensionId, manualId, confirmedCloudRef = null) {
    if (navigationChanged()) return false;
    if (typeof manualId !== "string" || !manualId) throw new Error("CLAIM_RESULT_INVALID");
    const pdf = context.outputAction === "export_pdf";
    if (pdf) confirmedCloudRef = confirmedPdfReference(context, manualId, confirmedCloudRef);
    const pendingSaved = saveCloudMetadata({ handoffId: context.handoffId, operationId: context.operationId, claimStatus: "completion-pending", manualId, ...(confirmedCloudRef ? { cloudRef: confirmedCloudRef } : {}) });
    if (!pendingSaved) throw new Error("CLOUD_STATE_UNAVAILABLE");
    const metadata = metadataForContext(context);
    const completed = await extensionMessage(extensionId, "handoff.completed", context, {
      manualId,
      ...(metadata?.cloudRef ? { cloudRef: metadata.cloudRef } : {}),
      ...(metadata?.claimIntentId ? { operationId: context.operationId, claimIntentId: metadata.claimIntentId, draftFingerprint: metadata.draftFingerprint } : {})
    });
    if (!completed?.ok || ((pdf || context.resultOnly) && completed.status !== "completed")) throw new Error("保存完了を拡張機能へ通知できませんでした。元の下書きは保持されています。");
    const completedSaved = saveCloudMetadata({ handoffId: context.handoffId, operationId: context.operationId, claimStatus: "completed", manualId });
    if (!completedSaved) throw new Error("CLOUD_STATE_UNAVAILABLE");
    if (navigationChanged()) return false;
    if (context.resultOnly) return showCheckedResult();
    return pdf ? resumePdf(context, manualId) : showClaimSuccess(context, manualId);
  }
  function showExpiredHandoff() {
    message("保存準備の期限が切れました。元の下書きと新しい編集は、この端末に保持しています。下の手順で編集画面に戻ると、もう一度保存・共有できます。", "error");
    setButton("この保存操作は期限切れです", true); button.className = "terminal-state";
    if(!document.querySelector(".recovery-guide")){
      const guide=document.createElement("section");guide.className="recovery-guide";guide.setAttribute("aria-label","下書きからやり直す方法");
      const title=document.createElement("h2");title.textContent="下書きから保存し直せます";
      const list=document.createElement("ol");
      for(const text of ["手順書を編集していたタブに戻ります。閉じた場合は、拡張機能の「この端末の下書き」から該当の手順書を開きます。","「クラウドに保存」または「共有」を押します。最新の編集内容で、保存の準備をやり直せます。"]){const item=document.createElement("li");item.textContent=text;list.append(item);}
      guide.append(title,list);button.insertAdjacentElement("afterend",guide);
    }
    return true;
  }
  async function reconcileFinalize(context, extensionId, metadata) {
    // A replacement tab has no authenticated receipt. A local completion
    // record is never permission to deliver a file or resend the draft.
    const pendingReceipt = metadata?.claimStatus === "completion-pending";
    if (pendingReceipt && !hasRecoveryIdentity(metadata)) throw new Error("CLAIM_RESULT_INVALID");
    if (!(pendingReceipt || metadata?.claimStatus === "finalize-pending" || metadata?.claimStatus === "expired") || typeof metadata.claimIntentId !== "string") return false;
    const statusUrl = "/api/onboarding/claims/" + encodeURIComponent(metadata.claimIntentId) + "?operationId=" + encodeURIComponent(context.operationId);
    const response = await fetch(statusUrl, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" }
    });
    if (navigationChanged()) return true;
    if (response.status === 401) {
      message("ログイン後に前回の保存状況を確認します。");
      setButton("ログイン画面を開いています…", true);
      redirectToProductLogin();
      return true;
    }
    let result = null;
    try { result = await response.json(); } catch {}
    if (navigationChanged()) return true;
    if (context.resultOnly && metadataForContext(context)?.launchId !== context.launchId) throw new Error("CLAIM_RESULT_INVALID");
    if (response.status === 403 || response.status === 404) throw new Error("前回と同じアカウントでログインしてから、保存結果を確認してください。");
    if (response.ok && (result?.status === "claimed" || result?.status === "completed") && typeof result.manualId === "string") {
      const verifyReceipt = pendingReceipt || context.resultOnly || context.outputAction === "office";
      if (verifyReceipt && result.status !== "completed") throw new Error("CLAIM_RESULT_INVALID");
      const ref = verifyReceipt ? confirmedClaimReference(metadata, result.manualId, result.cloudRef) : result.cloudRef;
      await completePending(context, extensionId, result.manualId, ref);
      return true;
    }
    if (pendingReceipt) throw new Error("CLAIM_RESULT_INVALID");
    if (response.ok && result?.status === "pending") return { status: "pending", claimIntentId: metadata.claimIntentId };
    if (response.ok && result?.status === "expired") {
      if (result.claimIntentId !== metadata.claimIntentId || result.operationId !== context.operationId || !validClaimIntentId(result.workspaceId) || !Number.isFinite(Date.parse(result.expiresAt || ""))) throw new Error("CLAIM_RESULT_INVALID");
      const expired = await extensionMessage(extensionId, "handoff.expired", context, { operationId: context.operationId, claimIntentId: metadata.claimIntentId, draftFingerprint: metadata.draftFingerprint, claimResult: result });
      if (!expired?.ok || expired.status !== "expired") throw new Error("保存結果を拡張機能で確認できませんでした。元の下書きを保持したまま、もう一度確認してください。");
      if (!saveCloudMetadata({ handoffId: context.handoffId, operationId: context.operationId, claimStatus: "expired" })) throw new Error("CLOUD_STATE_UNAVAILABLE");
      expireCapturedContext(context);
      return showExpiredHandoff();
    }
    throw new Error("保存結果を確認できませんでした。元の下書きを保持しています。");
  }
  async function confirmSave(prepared, context, bootstrapPayload, resuming) {
    const summary = document.querySelector("#save-summary");
    const confirm = document.querySelector("#save-confirm");
    const cancel = document.querySelector("#save-cancel");
    document.querySelector("#save-title").textContent = prepared.draft.title || "無題の手順書";
    document.querySelector("#save-counts").textContent = prepared.draft.steps.length + "手順・画像" + prepared.assets.length + "枚";
    const action = context.requestedAction || context.outputAction;
    const format = context.requestedOfficeFormat || context.officeFormat;
    document.querySelector("#save-purpose").textContent = "目的：" + (action === "office" ? "Office出力（" + (format === "docx" ? "Word" : "PowerPoint") + "）" : action === "share" ? "共有のための保存" : action === "export_pdf" ? "PDFに保存（印刷プレビューを開く）" : "保存");
    document.querySelector("#save-mode").textContent = prepared.cloudRef ? "前回保存した手順書を更新" : "新しい手順書として保存";
    document.querySelector("#save-logo").hidden = !prepared.draft.branding?.hasLogo;
    const workspace = document.querySelector("#save-workspace");
    const workspaceName = typeof bootstrapPayload.workspaceName === "string" ? bootstrapPayload.workspaceName : "";
    const matchesDestination = !prepared.cloudRef || prepared.cloudRef.workspaceId === bootstrapPayload.workspaceId;
    workspace.hidden = !workspaceName.trim() || !matchesDestination;
    workspace.textContent = workspace.hidden ? "" : "保存先：" + workspaceName;
    const destinationNote = document.querySelector("#save-destination-note");
    destinationNote.textContent = workspace.hidden
      ? "保存先の名前を表示できません。" + (resuming ? "前回と同じ保存先で再開します。"
        : !matchesDestination ? "更新先は今の個人の保存先と異なります。" : "")
        + "保存先が分からない場合は「やめる」を選んでください。" : "";
    // A recovery never uses a fresh bootstrap name. Keep the way back first
    // in keyboard order when the actual destination cannot be named.
    summary.setAttribute?.("data-destination", workspace.hidden ? "unnamed" : "named");
    confirm.parentElement?.prepend(workspace.hidden ? cancel : confirm);
    confirm.textContent = resuming ? "同じ保存を再開する" : "この内容で保存する";
    document.querySelector("#save-link-note").textContent = (action === "share"
      ? "リンクは保存後に「共有設定」で作成します。" : "保存だけでは共有リンクは作成されません。")
      + (prepared.cloudRef ? "すでに配布したリンクの内容は変わりません。" : "");
    summary.hidden = false;
    setButton("保存内容を確認してください", true);
    message(resuming ? "前回の保存は結果が未確定です。内容を確認して同じ保存を再開できます。"
      : "この確認ではまだ手順書の本文と画像を送信していません。");
    document.querySelector("#save-summary-heading").focus();
    // A phone can still be scrolled to the former prepare button.
    const bounds = summary.getBoundingClientRect?.();
    if (bounds && (bounds.top < 8 || bounds.bottom > innerHeight - 8)) {
      summary.scrollIntoView({ block: bounds.height > innerHeight - 28 ? "start" : "nearest", behavior: "instant" });
    }
    const accepted = await new Promise((resolve) => {
      confirm.onclick = () => resolve(true);
      cancel.onclick = () => resolve(false);
    });
    confirm.onclick = null;
    cancel.onclick = null;
    summary.hidden = true;
    if (!accepted) {
      document.querySelector("h1")?.replaceChildren?.("編集画面に戻れます");
      message(resuming
        ? "保存をやめました。この確認では何も送信していません。下書きは拡張機能に残っています。前回の送信は取り消されません。編集画面のタブで保存状況を確認してください。"
        : "保存をやめました。この確認では何も送信していません。下書きは拡張機能に残っています。編集画面のタブに戻り、保存・共有を選び直せます。", "cancelled");
      setButton("下書きは拡張機能に残っています", true);
    }
    status.focus();
    return accepted;
  }
  async function claimDraft(context, bootstrapPayload) {
    const extensionId = extensionIdFor(context);
    if (!extensionId) {
      message("この保存先の準備画面は古い拡張機能から開かれました。拡張機能を更新して、編集画面からもう一度進んでください。", "error");
      setButton("拡張機能からやり直す", true);
      return false;
    }
    const existing = metadataForContext(context);
    if (existing?.claimStatus === "completed" && existing.manualId) return showClaimSuccess(context, existing.manualId);
    const reconciliation = await reconcileFinalize(context, extensionId, existing);
    if (reconciliation === true) return true;
    if (reconciliation?.status === "pending" && (context.state !== "active" || !operationFresh(context))) throw new Error("同じ保存操作の結果を確認中です。元の下書きは保持したまま、新しい保存は開始していません。");
    const resumeIntentId = reconciliation?.status === "pending" ? reconciliation.claimIntentId : null;
    message("拡張機能から手順書を受け取り、保存の準備をしています。");
    ensureFinalizeWriteAllowed(context);
    const confirmationPrepared = await extensionMessage(extensionId, "handoff.prepare", context);
    if (navigationChanged()) return false;
    claimManualForWeb(confirmationPrepared);
    if (existing?.draftFingerprint && confirmationPrepared.draftFingerprint !== existing.draftFingerprint) throw new Error("下書きが変更されたため保存を停止しました。拡張機能からもう一度進めてください。");
    if (!await confirmSave(confirmationPrepared, context, bootstrapPayload, Boolean(resumeIntentId))) return false;
    const operationId = context.operationId;
    try { ensureFinalizeWriteAllowed(context); } catch (error) {
      if (context.state === "expired") return showExpiredHandoff();
      throw error;
    }
    const prepared = await extensionMessage(extensionId, "handoff.prepare", context);
    ensureFinalizeWriteAllowed(context);
    if (prepared.draftFingerprint !== confirmationPrepared.draftFingerprint) throw new Error("下書きが変更されたため保存を停止しました。拡張機能からもう一度進めてください。");
    // fingerprint一致で確認済み内容を担保し、転送には再準備したsnapshotを使う。
    const manual = claimManualForWeb(prepared);
    // A receipt can change in another tab even when the editor text is identical.
    // Keep the destination and revision the user just confirmed.
    const original = confirmationPrepared.cloudRef;
    if (Boolean(original) !== Boolean(prepared.cloudRef) ||
        (original && !["workspaceId", "manualId", "revisionId", "updatedAt", "contentVersion"].every(key => original[key] === prepared.cloudRef[key])) ||
        (!resumeIntentId && !prepared.cloudRef && !validClaimIntentId(bootstrapPayload.workspaceId))) throw new Error("SAVE_DESTINATION_CHANGED");
    if (context.outputAction === "export_pdf" && (!validDraftFingerprint(prepared.draftFingerprint) || (prepared.cloudRef && bootstrapPayload.workspaceId && prepared.cloudRef.workspaceId !== bootstrapPayload.workspaceId))) throw new Error("CLOUD_REFERENCE_INCOMPLETE");
    const intentResponse = resumeIntentId ? null : await fetch("/api/onboarding/claim-intents", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
      body: JSON.stringify({ operationId, assetCount: prepared.assets.length, ...(prepared.cloudRef ? { target: { workspaceId: prepared.cloudRef.workspaceId, manualId: prepared.cloudRef.manualId, revisionId: prepared.cloudRef.revisionId, expectedUpdatedAt: prepared.cloudRef.updatedAt } } : { expectedWorkspaceId: bootstrapPayload.workspaceId }) })
    });
    let intent = resumeIntentId ? { claimIntentId: resumeIntentId } : null;
    if (intentResponse) { try { intent = await intentResponse.json(); } catch {} }
    if (intentResponse && (intentResponse.status === 401 || intentResponse.status === 403 || intent?.error === "CLAIM_WORKSPACE_INVALID")) throw new Error("SAVE_DESTINATION_CHANGED");
    if (!intent || (intentResponse && (!intentResponse.ok || typeof intent.claimIntentId !== "string"))) throw new Error(intentResponse?.status === 410 ? "保存準備の期限が切れました。拡張機能からもう一度進めてください。" : "保存準備に失敗しました。元の下書きは拡張機能に残っています。");
    if (!resumeIntentId && !saveCloudMetadata({ handoffId: context.handoffId, operationId, claimIntentId: intent.claimIntentId, workspaceId: prepared.cloudRef?.workspaceId || bootstrapPayload.workspaceId || "", claimStatus: "uploading", draftFingerprint: prepared.draftFingerprint })) throw new Error("保存状態を端末に記録できませんでした。元の下書きは保持されています。");
    const staged = [];
    for (const asset of prepared.assets) {
      ensureFinalizeWriteAllowed(context);
      message("画像を安全に加工しています（" + (asset.assetSlot + 1) + "/" + prepared.assets.length + ")。");
      const start = await extensionMessage(extensionId, "handoff.asset.start", context, { assetSlot: asset.assetSlot });
      const chunks = [];
      for (let sequence = 0; sequence < start.totalChunks; sequence += 1) {
        const chunk = await extensionMessage(extensionId, "handoff.asset.chunk", context, { assetSlot: asset.assetSlot, sequence });
        if (chunk.sequence !== sequence || typeof chunk.chunk !== "string") throw new Error("CHUNK_SEQUENCE_INVALID");
        chunks.push(decodeChunk(chunk.chunk));
      }
      ensureFinalizeWriteAllowed(context);
      const body = new Blob(chunks, { type: start.contentType });
      const uploadUrl = "/api/onboarding/claim-intents/" + encodeURIComponent(intent.claimIntentId) + "/assets/" + encodeURIComponent(String(asset.assetSlot));
      const upload = await fetch(uploadUrl, {
        method: "PUT",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          "Content-Type": start.contentType,
          "X-Requested-With": "XMLHttpRequest",
          "X-Claim-Operation-Id": operationId,
          "X-Asset-SHA256": start.sha256,
          "X-Asset-Byte-Length": String(start.byteLength)
        },
        body
      });
      let uploadResult = null; try { uploadResult = await upload.json(); } catch {}
      if (!upload.ok || uploadResult?.status !== "staged") throw new Error(upload.status === 409 ? "同じ保存操作に異なる画像が指定されました。下書きを保持したまま停止しました。" : "画像の保存に失敗しました。下書きは拡張機能に残っています。");
      staged.push({ assetSlot: asset.assetSlot, sha256: start.sha256 });
    }
    if (prepared.draft.branding) {
      let logoId = null;
      if (prepared.draft.branding.hasLogo) {
        ensureFinalizeWriteAllowed(context);
        message("この手順書のロゴを安全に加工しています。");
        const start = await extensionMessage(extensionId, "handoff.logo.start", context);
        const chunks = [];
        for (let sequence = 0; sequence < start.totalChunks; sequence += 1) {
          const chunk = await extensionMessage(extensionId, "handoff.logo.chunk", context, { sequence });
          if (chunk.sequence !== sequence || typeof chunk.chunk !== "string") throw new Error("CHUNK_SEQUENCE_INVALID");
          chunks.push(decodeChunk(chunk.chunk));
        }
        ensureFinalizeWriteAllowed(context);
        const upload = await fetch("/api/onboarding/claim-intents/" + encodeURIComponent(intent.claimIntentId) + "/branding/logo", {
          method: "PUT", credentials: "same-origin", cache: "no-store",
          headers: { "Content-Type": start.contentType, "X-Requested-With": "XMLHttpRequest", "X-Claim-Operation-Id": operationId, "X-Asset-SHA256": start.sha256, "X-Asset-Byte-Length": String(start.byteLength) },
          body: new Blob(chunks, { type: start.contentType })
        });
        let uploaded = null; try { uploaded = await upload.json(); } catch {}
        if (!upload.ok || uploaded?.status !== "ready" || typeof uploaded.logoId !== "string") throw new Error("ロゴの保存に失敗しました。色・ロゴ・下書きは拡張機能に残っています。同じ保存操作で再試行してください。");
        if (context.outputAction === "export_pdf" && !validClaimIntentId(uploaded.logoId)) throw new Error("CLAIM_RESULT_INVALID");
        logoId = uploaded.logoId;
      }
      manual.branding = { themeColor: prepared.draft.branding.themeColor, logoId };
    }
    message("手順書を保存しています。");
    ensureFinalizeWriteAllowed(context);
    const recovery = await extensionMessage(extensionId, "handoff.finalize-pending", context, { operationId, claimIntentId: intent.claimIntentId, draftFingerprint: prepared.draftFingerprint, cloudRef: prepared.cloudRef || null });
    if (!recovery?.ok) throw new Error("保存状態を拡張機能へ記録できませんでした。元の下書きは保持されています。");
    // Only keep a presence map for the expected illustrations, never content,
    // image URLs, or titles. It also covers a lost final response and retry.
    const pdfLayout = context.outputAction === "export_pdf" ? {
      pdfImageMap: manual.steps.map(step => step.assetSlot === null ? "0" : "1").join(""),
      ...(manual.branding ? { pdfLogoId: manual.branding.logoId } : {})
    } : {};
    if (!saveCloudMetadata({ handoffId: context.handoffId, operationId, claimIntentId: intent.claimIntentId, claimStatus: "finalize-pending", draftFingerprint: prepared.draftFingerprint, ...pdfLayout })) throw new Error("保存状態を端末に記録できませんでした。元の下書きは保持されています。");
    // The pending receipt stays recoverable if the next handoff arrived
    // while the extension was recording the result-check identity.
    ensureFinalizeWriteAllowed(context);
    const claimUrl = "/api/onboarding/claims/" + encodeURIComponent(intent.claimIntentId);
    const claimResponse = await fetch(claimUrl, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-Requested-With": "XMLHttpRequest" },
      body: JSON.stringify({ operationId, manual, assets: staged })
    });
    let claim = null; try { claim = await claimResponse.json(); } catch {}
    if (navigationChanged()) return false;
    if (!claimResponse.ok || (claim?.status !== "claimed" && claim?.status !== "completed") || typeof claim.manualId !== "string") {
      throw new Error(claimResponse.status === 409 ? "同じ保存操作の内容が変わったため保存を止めました。元の下書きは拡張機能に残っています。" : "手順書の保存結果を確認できませんでした。同じ操作で再試行してください。");
    }
    if (context.outputAction === "export_pdf" && prepared.cloudRef && (prepared.cloudRef.manualId !== claim.manualId || prepared.cloudRef.revisionId !== claim.cloudRef?.revisionId)) throw new Error("CLOUD_REFERENCE_INCOMPLETE");
    return completePending(context, extensionId, claim.manualId, claim.cloudRef);
  }
  let operationInFlight = false;
  async function runExclusive(task) {
    if (operationInFlight) return;
    operationInFlight = true;
    try { return await task(); } finally { operationInFlight = false; }
  }
  function showCheckedResult() {
    message("前回の保存が完了しています。現在の編集は端末に残っています。編集画面のタブに戻って、保存・共有・書き出しをもう一度選んでください。", "success");
    setButton("確認が完了しました", true);
    return true;
  }
  // A status-only launch never starts a new operation, reads the local
  // draft, resumes an upload, or dispatches an output. A missing binding
  // is an error, not a reason to proceed with an ordinary bootstrap.
  async function checkPreviousResult(context) {
    setButton("前回の結果を確認中…", true);
    message("前回の保存結果を確認しています。");
    try {
      if (!context?.resultOnly || !hasRecoveryIdentity(context)) throw new Error("CLAIM_RESULT_INVALID");
      const extensionId = extensionIdFor(context);
      const reply = await extensionMessage(extensionId, "handoff.recovery", context, { resultOnly: true });
      if (reply.resultOnly !== true || !["operationId", "claimIntentId", "draftFingerprint"].every(key => reply[key] === context[key]) ||
          !["finalize-pending", "completion-pending", "completed", "expired"].includes(reply.status)) throw new Error("CLAIM_RESULT_INVALID");
      if (reply.status === "expired") return showExpiredHandoff();
      const metadata = metadataForContext(context);
      if (!metadata?.resultOnly || metadata.launchId !== context.launchId || navigationChanged()) throw new Error("CLAIM_RESULT_INVALID");
      const result = await reconcileFinalize(context, extensionId, { ...metadata, claimStatus: reply.status === "completed" ? "completion-pending" : reply.status });
      if (result === true) return;
      if (result?.status !== "pending") throw new Error("CLAIM_RESULT_INVALID");
      message("前回の保存結果がまだ確定していません。下書きはこの端末に残っています。少し時間をおいて確認し直してください。");
    } catch (error) {
      message(displayError(error, "前回の保存結果を確認できませんでした。前回と同じアカウントでお試しください。"), "error");
    }
    setButton("前回の保存結果を確認する");
  }
  function bootstrap() { return runExclusive(runBootstrap); }
  async function runBootstrap() {
    let context = currentOperation();
    if (fragmentResultOnly || context?.resultOnly) return checkPreviousResult(context);
    // Clear a previous refusal before waiting for the extension. The visible
    // button should follow runExclusive from the first click, even on retry.
    setButton("確認中…", true);
    message("保存状況を確認しています。");
    try {
      context = await recoverExtensionContext(context);
      if (context?.claimStatus === "expired" && context.state === "expired") return showExpiredHandoff();
      context = await beginExtensionContext(context);
    } catch (error) {
      message(displayError(error, "保存準備を開始できませんでした。元の手順書は保持されています。"), "error");
      setButton("同じ操作で再試行");
      return;
    }
    const id = context?.state === "recovery-probe" ? null : context?.operationId || operationId();
    if (!id) {
      if (context?.state === "recovery-probe") { message("同じ保存操作の結果を確認できませんでした。元の手順書を保持したまま、もう一度確認してください。", "error"); setButton("結果をもう一度確認", false); return; }
      message("保存を続けるための情報を確認できません。拡張機能の編集画面から、もう一度進んでください。", "error"); setButton("保存を続ける", true); return;
    }
    context = currentOperation();
    const existing = metadataForContext(context);
    if (existing?.claimStatus === "finalize-pending" || existing?.claimStatus === "completion-pending" || existing?.claimStatus === "completed" || existing?.claimStatus === "expired") {
      setButton("確認中…", true); message("同じ保存操作の結果を確認しています。元の手順書はこの端末に残っています。");
      try { await claimDraft(context, { workspaceId: existing.workspaceId || "" }); } catch (error) { message(displayError(error, "保存結果を確認できませんでした。元の下書きは保持しています。"), "error"); setButton(existing.claimStatus === "expired" ? "期限切れ（原本保持）" : "同じ操作で再試行", existing.claimStatus === "expired"); }
      return;
    }
    if (navigationChanged()) return;
    setButton("準備中…", true); message("認証済みのWebアプリから保存先を準備しています。準備完了後に保存する内容を確認できます。");
    try {
      const response = await fetch("/api/onboarding/bootstrap", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", Accept: "application/json", "X-Requested-With": "XMLHttpRequest" }, body: JSON.stringify({ operationId: id }) });
      let payload = null; try { payload = await response.json(); } catch {}
      if (navigationChanged()) return;
      if (response.ok && payload?.status === "ready") {
        message("保存先を準備しました。保存する内容を確認します。");
        const readyContext = currentOperation();
        if (!extensionIdFor(readyContext)) { message("保存先の準備が完了しました。手順書本文はまだ保存されていません。元の下書きは拡張機能に残っています。", "success"); setButton("同じ操作を確認する"); return; }
        try { await claimDraft(readyContext, payload); } catch (error) { message(displayError(error, "手順書の保存に失敗しました。元の下書きは拡張機能に残っています。"), "error"); setButton("同じ操作で再試行"); }
        return;
      }
      if (response.status === 401) { message("ログインが必要です。ログイン後に同じ下書きへ戻ります。", "error"); setButton("ログインして続ける"); redirectToProductLogin(); }
      else if (response.status === 403) message("このアカウントでは保存先を準備できません。", "error");
      else if (response.status === 429) message("試行回数の上限に達しました。少し時間をおいて、同じ操作でお試しください。", "error");
      else message("保存先の準備に失敗しました。元の下書きは拡張機能に残っています。同じ操作で再試行できます。", "error");
    } catch { message("応答を確認できませんでした。元の下書きは拡張機能に残っています。同じ操作で再試行してください。", "error"); }
    setButton("同じ操作で再試行");
  }
  function resumeAccessReturn() { return runExclusive(runAccessReturn); }
  async function runAccessReturn() {
    const context = currentOperation();
    if (!context || hasFragment) return runBootstrap();
    setButton("復帰を確認中…", true);
    message(context.state === "recovery" || context.state === "recovery-probe" ? "保存状況を確認しています。元の下書きはこの端末に残っています。" : "保存を再開する準備をしています。元の下書きはこの端末に残っています。");
    const restored = await signalAccessReturn(context);
    if (restored) return;
    if (currentOperation()?.state === "recovery-probe") message("保存状況を確認できませんでした。元の下書きを保持したまま、もう一度お試しください。", "error");
    else message("保存を再開できませんでした。元の下書きを保持したまま、もう一度お試しください。", "error");
    setButton(context.state === "recovery" || context.state === "recovery-probe" ? "保存状況を確認する" : "保存を再開する", false);
  }
  for (const image of document.querySelectorAll?.(".brand img,.prep img") || []) { image.addEventListener("error", () => { image.hidden = true; }); if(image.complete && image.naturalWidth === 0) image.hidden = true; }
  const terminalCapturedContext = hasFragment ? initializeCapturedContext() : initializeActiveContext();
  if (terminalCapturedContext?.resultOnly) {
    root.dataset.resultOnly = "true";
    document.title = "前回の保存結果を確認 | めっちゃマニュアル";
    document.querySelector("h1")?.replaceChildren("前回の保存結果を確認");
    document.querySelector(".intro")?.replaceChildren("前回と同じアカウントで保存結果だけを確認します。");
    document.querySelector(".eyebrow")?.replaceChildren("保存状況の確認");
    document.querySelector(".action-note")?.replaceChildren("確認が終わったら、元の編集画面に戻ってください。");
  }
  if (!configured) { message("保存先の準備画面は現在利用できません。保存や共有は開始していません。編集中の下書きがある場合は、そのタブで作業を続けられます。", "warning"); setButton("保存を開始できません", true);const retry=document.createElement("button");retry.type="button";retry.className="onboarding-retry";retry.textContent="もう一度確認する";retry.addEventListener("click",()=>location.reload());button.insertAdjacentElement("afterend",retry); }
  else if (hasTerminalExpiry(terminalCapturedContext)) showExpiredHandoff();
  else if (!getHandoff()) { message("保存を続けるための情報を確認できません。拡張機能の編集画面から、もう一度進んでください。", "error"); setButton("保存を続ける", true); }
  else {
    const context = currentOperation();
    const recovery = !hasFragment && (context?.state === "recovery" || context?.state === "recovery-probe");
    if (context?.resultOnly) {
      message("今の手順書は送信しません。共有や書き出しも行いません。");
      setButton("前回の保存結果を確認する");
      button.addEventListener("click", bootstrap);
    } else if (canRedisplayReceipt(context)) {
      // A refresh can restore the completed screen, never the output itself.
      showClaimSuccess(context, context.manualId);
    } else if (!hasFragment && context?.claimStatus === "completed") {
      showPastReceipt(context);
    } else if (!hasFragment) {
      message(recovery ? "保存状況を確認するには、ボタンを押してください。元の下書きはこの端末に残っています。" : "保存を再開するには、ボタンを押してください。元の下書きはこの端末に残っています。");
      setButton(recovery ? "保存状況を確認する" : "保存を再開する");
      button.addEventListener("click", resumeAccessReturn);
    } else {
      message("ログイン済みの場合は、保存先の準備を開始できます。準備完了後に保存する内容を確認できます。");
      button.addEventListener("click", bootstrap);
    }
  }
  if (configured && !hasTerminalExpiry(terminalCapturedContext) && validLaunchId(fragmentLaunchId)) {
    signalPageReady(currentOperation()).then((ready) => {
      if (!ready) message("保存先の準備を確認できませんでした。ログイン後、元の画面からもう一度お試しください。", "error");
    });
  }
})();`;

export function renderOnboardingContinuePage({ bootstrapEnabled = false, assetVersion = "" } = {}) {
  const version = assetVersion ? `?v=${encodeURIComponent(assetVersion)}` : "";
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>保存先を準備する | めっちゃマニュアル</title><link rel="stylesheet" href="/assets/onboarding.css${version}"></head><body><main id="onboarding" data-claim-protocol="2" data-bootstrap-enabled="${bootstrapEnabled ? "true" : "false"}"><div class="brand"><img src="/assets/meccha-manual-logo-mark.png" width="40" height="40" alt="めっちゃマニュアル"><span>めっちゃマニュアル</span></div><p class="eyebrow">保存・共有</p><h1>手順書を保存する準備</h1><p class="intro">ログインを確認したあと、手順書をワークスペース（手順書を保存する場所です）に保存します。</p><div class="prep"><img src="/assets/meccha-manual-mascot-me-clear-eyes.png" width="72" height="72" alt="めっちゃマニュアルのキャラクター"><p>ログインを確認してから、保存へ進みます。</p></div><ol class="flow" aria-label="保存までの流れ"><li class="step"><span class="step-number" aria-hidden="true">1</span><span>ログインを確認</span></li><li class="step"><span class="step-number" aria-hidden="true">2</span><span>保存先を準備</span></li><li class="step"><span class="step-number" aria-hidden="true">3</span><span>手順書を保存</span></li></ol><p class="boundary">保存する内容を確認して「この内容で保存する」を押すまで、手順書本文と画像は送信しません。保存先のメンバーも保存した原稿を閲覧できます。共有リンクの作成は別の操作です。</p><div class="actions"><div><span class="status-label">現在の状態</span><p class="notice" id="status" tabindex="-1" role="status" aria-live="polite">ログイン済みの場合は、保存先の準備を開始できます。</p></div><section id="save-summary" class="save-summary" aria-labelledby="save-summary-heading" hidden><h2 id="save-summary-heading" tabindex="-1">保存する内容</h2><div class="save-record"><p id="save-title"></p><p id="save-counts"></p><p id="save-workspace" hidden></p><p id="save-destination-note"></p></div><div class="save-purpose"><p id="save-purpose"></p><p id="save-mode"></p><p id="save-logo" hidden>ロゴも保存します。</p></div><div id="save-access" class="save-access"><svg fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0m0-15a3.5 3.5 0 0 1 0 6.5M18 14a6 6 0 0 1 4 6"/></svg><p><strong>保存先のメンバーも、保存した原稿を閲覧できます。</strong><span id="save-link-note">保存だけでは共有リンクは作成されません。</span></p></div><div class="save-summary-actions"><button id="save-confirm" type="button" aria-describedby="save-title save-counts save-workspace save-destination-note save-mode save-access">この内容で保存する</button><button id="save-cancel" class="onboarding-retry" type="button">やめる</button></div></section><button id="bootstrap" type="button">保存先を準備する</button><p class="action-note">保存後の共有設定は、手順書の画面で行えます。</p></div><p class="sr-only" aria-live="polite"></p></main><script src="/assets/onboarding.js${version}" defer></script></body></html>`;
}
