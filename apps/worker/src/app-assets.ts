export const APP_ASSET_VERSION = "sha256-a409858ab901dbf6";
import { WORKSPACE_SHARES_CSS, WORKSPACE_SHARES_JS } from "./workspace-share-assets.ts";
import { WORKSPACE_HOME_CSS, WORKSPACE_HOME_JS } from "./workspace-home-assets.ts";

export const APP_HTML = `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>めっちゃマニュアル</title>
  <link rel="stylesheet" href="/assets/app.css?v=${APP_ASSET_VERSION}">
</head>
<body>
  <a class="skip-link" href="#screen-content">本文へ移動</a>
  <main class="app">
    <div id="app">
    <section id="screen-content" class="boot" role="status" aria-live="polite" aria-busy="true" tabindex="-1">
      <div class="logo-mark" aria-hidden="true"><span>め</span></div>
      <p>ワークスペースを読み込んでいます</p>
    </section>
    </div>
  </main>
  <dialog id="recording-guide" aria-labelledby="recording-guide-title" closedby="any">
    <header>
      <h2 id="recording-guide-title">操作を記録するには</h2>
      <form method="dialog">
        <button type="submit" aria-label="閉じる" autofocus>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
      </form>
    </header>
    <div class="recording-guide-body" role="region" aria-label="記録の手順" tabindex="0">
      <p>パソコン版の Brave または Chrome で、ログインせずに記録できます。</p>
      <p>拡張機能は限定配布です。ZIPがない場合や会社の端末で導入できない場合は、社内の管理者にご相談ください。</p>
      <div class="recording-shortcuts">
        <button type="button" id="recording-installed">導入済みの方は手順2へ</button>
        <button type="button" class="guest-alternative">サンプルの案内に移動</button>
      </div>
      <ol>
        <li>
          <h3>拡張機能を読み込む <small>初回のみ</small></h3>
          <p>受け取ったZIPを展開し、新しいタブのアドレス欄に次のいずれかを入力します。</p>
          <dl>
            <dt>Brave</dt><dd><code>brave://extensions</code></dd>
            <dt>Chrome</dt><dd><code>chrome://extensions</code></dd>
          </dl>
          <p>「デベロッパー モード」をオンにし、「パッケージ化されていない拡張機能を読み込む」で <code>manifest.json</code> が入ったフォルダを選びます。</p>
          <p>Braveでは、デベロッパー モードをオフにすると限定配布版が無効になる場合があります。専用のプロフィールでの利用をおすすめします。</p>
        </li>
        <li>
          <h3 id="recording-site" tabindex="-1">記録したいページを開く</h3>
          <p>拡張機能の管理画面や空の新しいタブでは記録できません。作業するサイトに移動します。</p>
          <p><strong>画像は未加工で端末に残ります。</strong>練習には架空の情報を使ってください。</p>
          <p>ツールバーの「拡張機能」から「めっちゃマニュアル」を開き、画面の種類を選びます。<strong>「記録を開始」</strong>を押したタブだけを記録します。</p>
        </li>
        <li>
          <h3>下書きを編集する</h3>
          <p>操作後に<strong>「終了して編集」</strong>を押すと、端末に保存した下書きが開きます。<br>画像は未加工です。個人情報や機密情報は黒塗りや置換で隠してください。</p>
        </li>
      </ol>
      <p class="recording-guide-note">クラウドへの保存・共有・書き出しには、ログインが必要です。</p>
    </div>
  </dialog>
  <script src="/assets/app.js?v=${APP_ASSET_VERSION}" defer></script>
</body>
</html>`;

export const APP_CSS = `
:root {
  color-scheme: light;
  --bg: #f6f7f9;
  --surface: #ffffff;
  --surface-strong: #f0f3f7;
  --border: #d9dee7;
  --text: #162033;
  --muted: #667085;
  --primary: #0f766e;
  --primary-strong: #115e59;
  --accent: #c2410c;
  --danger: #b42318;
  --shadow: 0 18px 48px rgba(16, 24, 40, 0.12);
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}
.nav-item .nav-scope {
  margin-inline-start:auto;
  font-size:12px;
  line-height:1.5;
  color:inherit;
}
@media(max-width:900px) {
  .sidebar .nav-item:has(.nav-scope) {flex-wrap:wrap;gap:0 6px;padding-block:4px}
  .nav-item .nav-scope {margin-inline-start:0}
}

* {
  box-sizing: border-box;
}
.member-handoff {
  margin:12px 20px 18px;
  padding:12px 16px;
  border-inline-start:3px solid #14796f;
  background:#f0f8f6;
  color:#234644;
  font-size:14px;
  line-height:1.75;
}
.member-handoff strong {display:block;color:#0d4e48}
.member-handoff p {margin:4px 0 0;text-wrap:pretty}

body {
  margin: 0;
  min-height: 100vh;
  background: var(--bg);
  color: var(--text);
  line-height: 1.5;
}

.skip-link {
  position: fixed;
  top: 8px;
  left: 8px;
  z-index: 100;
  min-height: 44px;
  display: flex;
  align-items: center;
  padding: 0 16px;
  border-radius: 8px;
  background: #fff;
  color: var(--primary-strong);
  font-weight: 800;
  box-shadow: var(--shadow);
  transform: translateY(-160%);
}

.skip-link:focus {
  transform: translateY(0);
}

button,
input,
select,
textarea {
  font: inherit;
}

button {
  border: 0;
  cursor: pointer;
}

button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

:where(a, button, input, select, [tabindex]):focus-visible {
  outline: 3px solid #ffffff;
  outline-offset: 2px;
  box-shadow: 0 0 0 5px #1d4ed8;
}

.app {
  min-height: 100vh;
}

.boot {
  min-height: 100vh;
  display: grid;
  place-content: center;
  gap: 16px;
  text-align: center;
  color: var(--muted);
}

.logo-mark {
  width: 58px;
  height: 58px;
  display: grid;
  place-items: center;
  position: relative;
  margin: 0 auto;
  color: #fff;
  background: linear-gradient(135deg, var(--primary), #2563eb);
  border-radius: 14px 14px 18px 14px;
  box-shadow: 0 12px 28px rgba(15, 118, 110, 0.24);
}

.logo-mark::after {
  content: "1";
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  position: absolute;
  right: -7px;
  bottom: -7px;
  border: 2px solid #fff;
  border-radius: 999px;
  background: var(--accent);
  color: #fff;
  font-size: 12px;
  font-weight: 800;
}

.logo-mark span {
  font-size: 30px;
  font-weight: 900;
  line-height: 1;
}

.login-screen {
  min-height: 100vh;
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(360px, 1fr);
  overflow-wrap: anywhere;
}

.login-intro {
  display: grid;
  place-items: center;
  grid-template-columns: minmax(0, 1fr);
  padding: clamp(32px, 4vw, 72px);
  background: radial-gradient(95% 80% at 96% 12%, #d9f2ec, transparent 80%), linear-gradient(145deg, #f1faf6, #eaf5f9);
  border-right: 1px solid var(--border);
  color: #202124;
}

.login-copy { width: min(100%, 540px); min-width: 0; container: welcome / inline-size; }
.login-brand { display: flex; align-items: center; gap: 12px; margin-bottom: clamp(22px, 4vh, 40px); }
.login-brand .logo-mark { width: 40px; height: 40px; flex: none; margin: 0; background: #08645f; }
.login-jump, .recipient-hint { display: none; }
#login-options { scroll-margin-top: 16px; }
#login-options:focus-visible { outline: 3px solid #165ac6; outline-offset: 3px; box-shadow: none; border-radius: 3px; }
.login-brand .logo-mark span { font-size: 23px; }
.login-brand h1 { margin: 0; font-size: 1.25rem; line-height: 1.5; letter-spacing: -.025em; }
.login-intro-title {
  word-break: auto-phrase;
  margin-bottom: 16px; font-size: clamp(1.875rem, 3.3vw, 3rem);
  font-weight: 750; line-height: 1.4; letter-spacing: -.045em; color: #152f37; text-wrap: balance;
}
.login-intro-title span { color: #08645f; }
.login-intro-hint { margin: 0 0 18px; color: #314e54; line-height: 1.8; text-wrap: pretty; word-break: auto-phrase; }
.guest-actions { display: grid; gap: clamp(20px, 4vh, 36px); }
.guest-actions .recording-help { justify-self: start; padding: 12px 18px; min-height: 48px; background: #08645f; line-height: 1.5; }
.guest-actions .recording-help:hover { background: #064e4a; }
.sample-entry {
  display: grid; grid-template-columns: minmax(134px, 34%) minmax(0,1fr); gap: 20px; align-items: center;
  padding: 18px; background: #fff; border: 1px solid #608782; border-radius: 15px;
  text-decoration: none; color: var(--text);
}
.sample-entry:where(:hover,:focus-visible) { border-color: #08645f; }
.sample-entry:hover:not(:focus-visible) { box-shadow: 0 8px 24px #17433912; }
.sample-diagram { display: block; width: 100%; max-width: 174px; }
.sample-copy { display: grid; gap: 6px; }
#sample-topic { font-size: 1.0625rem; line-height: 1.5; letter-spacing: -.02em; }
#sample-topic span {
  display: inline-block; background: #e6f6f2; color: #065f56; border-radius: 5px;
  font-size: .8125rem; font-weight: 700; padding: 2px 7px; vertical-align: 1px;
}
#sample-note { font-size: .9375rem; line-height: 1.65; color: #3c555e; text-wrap: balance; word-break: auto-phrase; }
#sample-link { color: #075f59; display: inline-flex; align-items: center; gap: 8px; font-weight: 700; }
#sample-link svg, .link-recipient svg {
  width: 20px; height: 20px; flex: none; fill: none; stroke: currentColor;
  stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round;
}
@container welcome (max-width: 26rem) {
  .guest-actions { gap: 14px; }
  .guest-actions .recording-help { justify-self: stretch; justify-content: center; }
  .guest-actions .recording-help svg:last-child { margin-left: 0; }
  .sample-entry { grid-template-columns: minmax(0,1fr); padding: 12px 15px; }
  .sample-diagram { display: none; }
  #sample-note { font-size: .875rem; }
}
@media (prefers-reduced-motion: no-preference) {
  .sample-pointer, #sample-link svg { transition: transform 150ms cubic-bezier(.1,.9,.2,1); }
  .sample-entry:is(:hover,:focus-visible) .sample-pointer { transform: translate(-5px, -4px); }
  .sample-entry:is(:hover,:focus-visible) #sample-link svg { transform: translateX(3px); }
}
.recording-help svg, #recording-guide header svg {
  width: 20px; height: 20px; flex: none;
  fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round;
}
.recording-help svg:last-child { width: 16px; margin-left: auto; }
.nav .recording-help { color: #fff; }
.nav .recording-help:hover { background: rgb(255 255 255 / 12%); }

/* Native dialog keeps the current form or manual and keyboard focus intact. */
html:has(#recording-guide[open]) { overflow: hidden; }
#recording-guide {
  width: min(580px, 100% - 24px);
  max-width: none;
  max-height: calc(100dvh - 24px);
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 18px;
  overflow: hidden;
  color: #202124;
  background: #fff;
  box-shadow: 0 18px 60px #14282826;
  overflow-wrap: anywhere;
}
#recording-guide[open] { display: flex; flex-direction: column; }
#recording-guide::backdrop { background: rgb(18 35 38 / 44%); }
#recording-guide header {
  display: flex; justify-content: space-between; align-items: center; gap: 8px;
  padding: 14px 18px 14px 28px; border-bottom: 1px solid var(--border);
}
#recording-guide h2 { margin: 0; font-size: 1.375rem; line-height: 1.4; }
#recording-guide header button {
  display: grid; place-items: center; width: 44px; height: 44px;
  color: var(--muted); border-radius: 9px; background: #fff;
}
#recording-guide header button:hover { color: var(--text); background: #edf5f3; }
.recording-guide-body {
  overflow: auto; overscroll-behavior: contain; padding: 20px 28px 28px;
  color: #425453; font-size: .9375rem; line-height: 1.75;
}
.recording-guide-body:focus-visible { outline: 3px solid #1d4ed8; outline-offset: -3px; box-shadow: none; }
.recording-guide-body p, .recording-guide-body dd { margin: 0; }
.recording-shortcuts { display: flex; gap: 4px 12px; align-items: center; flex-wrap: wrap; margin-top: 10px; }
.guest-alternative {
  display: none; min-height: 44px; padding: 6px; background: transparent; border: 0; color: #075f59;
  font-weight: 600; text-decoration: underline; text-underline-offset: .22em;
}
body:has(.login-screen .sample-entry) .guest-alternative { display: block; }
#recording-installed {
  min-height: 44px; padding: 6px 12px; border: 1px solid #56857f;
  background: #f3faf9; color: #075751; border-radius: 8px; font-weight: 600;
}
#recording-installed:hover { background: #e1f2ef; }
#recording-site { scroll-margin-block: 12px; }
.recording-guide-body ol { display: grid; gap: 20px; padding: 0; list-style: none; margin: 20px 0; counter-reset: guide-step; }
.recording-guide-body li { position: relative; padding-left: 40px; counter-increment: guide-step; }
.recording-guide-body li::before {
  content: counter(guide-step); display: grid; place-items: center; position: absolute; left: 0;
  width: 28px; height: 28px; border-radius: 50%; color: #08645f; background: #e3f5ed; font-weight: 750;
}
.recording-guide-body h3 { margin: 0 0 5px; color: #202124; font-size: 1.0625rem; line-height: 1.65; }
.recording-guide-body small {
  display: inline-block; margin-left: 2px; padding: 1px 6px; border-radius: 5px;
  color: #08645f; background: #e3f5ed; vertical-align: 2px; font-size: .75rem;
}
.recording-guide-body dl {
  display: grid; grid-template-columns: auto 1fr; align-items: center;
  gap: 4px 18px; padding: 10px 14px; margin: 10px 0; border-radius: 9px;
  background: #f4f7f8; color: #253a3a; font-size: .875rem;
}
.recording-guide-body dt { font-weight: 650; }
.recording-guide-body code { user-select: all; font-family: ui-monospace, Consolas, monospace; }
.recording-guide-body strong { color: #08645f; }
.recording-guide-note { border-top: 1px solid var(--border); padding-top: 16px; font-size: .875rem; }

@media (prefers-reduced-motion: no-preference) {
  #recording-guide[open] { animation: guide-open 200ms cubic-bezier(.33,0,.1,1); }
  .recording-help svg:last-child { transition: transform .16s ease; }
  .recording-help:hover svg:last-child { transform: translateX(2px); }
}
@keyframes guide-open { from { transform: translateY(4px); } }

.eyebrow {
  margin: 0 0 12px;
  color: rgba(255, 255, 255, 0.78);
  font-size: 14px;
  font-weight: 700;
}

h1,
h2,
h3,
p {
  margin-top: 0;
}

h1 {
  margin-bottom: 16px;
  font-size: clamp(36px, 6vw, 68px);
  line-height: 1.04;
  letter-spacing: 0;
}

.login-panel {
  display: grid;
  justify-content: center;
  align-content: center;
  grid-template-columns: minmax(0, 360px);
  padding: clamp(28px, 4vw, 52px);
  background: var(--surface);
}
.login-panel .panel-heading { margin-bottom: 18px; }
.login-panel #login-purpose { margin: 0; color: #334e57; text-wrap: balance; word-break: auto-phrase; }
.login-panel #login-heading { margin: 8px 0 0; font-size: .9375rem; }
.login-panel #login-heading[data-error] { color: var(--danger); font-weight: 600; }
.login-panel .secondary-button {
  min-height: 48px; padding-block: 10px; border-color: #738e93; color: #123d41; font-weight: 700;
}
.login-panel .secondary-button:hover { background: #eef8f6; border-color: #08645f; }
.login-panel .field input:not(:focus):not([aria-invalid="true"]) { border-color: #738e93; }
.login-panel :is(a, button, input):focus-visible, .login-intro :is(a, button):focus-visible {
  outline: 3px solid #165ac6; outline-offset: 2px; box-shadow: none;
}
.link-recipient { margin-top: 20px; padding-top: 24px; border-top: 1px solid var(--border); }
.link-recipient h2 { display: flex; gap: 9px; margin: 0 0 8px; align-items: center; font-size: 1rem; color: #124c4b; text-wrap: balance; }
.link-recipient p { margin: 0; line-height: 1.8; color: #425b62; font-size: .9375rem; text-wrap: pretty; word-break: auto-phrase; }

.panel-heading {
  margin-bottom: 28px;
}

.panel-heading h2 {
  margin-bottom: 8px;
  font-size: 26px;
}

.panel-heading p {
  color: var(--muted);
  line-height: 1.7;
}

.form {
  display: grid;
  gap: 16px;
}

.form[hidden] {
  display: none;
}

.field {
  display: grid;
  gap: 8px;
}

.field label {
  font-size: 14px;
  font-weight: 700;
}

.field input,
.field select {
  width: 100%;
  min-height: 46px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #fff;
  color: var(--text);
}

.field input:focus,
.field select:focus {
  outline: 3px solid rgba(15, 118, 110, 0.18);
  border-color: var(--primary);
}

.primary-button,
.secondary-button,
.danger-button {
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 0 16px;
  border-radius: 8px;
  font-weight: 800;
}

.primary-button {
  background: var(--primary);
  color: #fff;
}

.primary-button:hover {
  background: var(--primary-strong);
}

.secondary-button {
  border: 1px solid var(--border);
  background: #fff;
  color: var(--text);
}

.product-auth-buttons {
  display: grid;
  gap: 8px;
  margin-bottom: 16px;
}

.product-auth-buttons .secondary-button {
  width: 100%;
  text-decoration: none;
}

.auth-divider {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
  text-align: center;
}

.danger-button {
  border: 1px solid #fda29b;
  background: #fff;
  color: var(--danger);
}

.compact-button {
  min-height: 44px;
  padding: 0 12px;
  font-size: 13px;
}

.field-error {
  color: var(--danger);
  font-size: 13px;
  font-weight: 700;
}

.error-box,
.notice-box,
.warning-box {
  display: none;
  padding: 12px;
  border-radius: 8px;
  line-height: 1.6;
  font-size: 14px;
}

.error-box {
  border: 1px solid #fda29b;
  background: #fff1f0;
  color: var(--danger);
}

.notice-box {
  border: 1px solid #a7f3d0;
  background: #ecfdf3;
  color: #05603a;
}

.warning-box {
  border: 1px solid #f2c94c;
  background: #fff8db;
  color: #6b4f00;
}

.show {
  display: block;
}

.shell {
  min-height: 100vh;
  display: grid;
  grid-template-columns: 248px minmax(0, 1fr);
}

.sidebar {
  display: grid;
  grid-template-rows: auto 1fr auto;
  min-height: 100vh;
  padding: 22px;
  border-right: 1px solid var(--border);
  background: #111827;
  color: #fff;
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  font-weight: 900;
}

.brand .logo-mark {
  width: 44px;
  height: 44px;
  margin: 0;
}

.brand .logo-mark span {
  font-size: 22px;
}

.nav {
  display: grid;
  align-content: start;
  gap: 8px;
  margin-top: 28px;
}

.nav-item {
  min-height: 44px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 10px;
  border-radius: 8px;
  color: rgba(255, 255, 255, 0.76);
  text-decoration: none;
}

a.nav-item:hover {
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
}

.nav-item[aria-disabled="true"] {
  justify-content: space-between;
  cursor: not-allowed;
}

.nav-status {
  padding: 2px 6px;
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
}

.nav-item.active {
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
}

.user-box {
  display: grid;
  gap: 10px;
  color: rgba(255, 255, 255, 0.72);
  font-size: 13px;
  overflow-wrap: anywhere;
}

.main {
  min-width: 0;
  padding: 28px;
}

.topbar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 24px;
}

.topbar h1 {
  margin-bottom: 6px;
  font-size: 28px;
}

.topbar p {
  margin-bottom: 0;
  color: var(--muted);
}

.dashboard-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  gap: 20px;
}

.section,
.workspace-form {
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.section {
  overflow: hidden;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px;
  border-bottom: 1px solid var(--border);
}

.section-header h3 {
  margin-bottom: 0;
  font-size: 17px;
}

.section-header h2 {
  margin-bottom: 0;
  font-size: 17px;
}

.workspace-selector {
  padding: 18px 20px 4px;
}

.table-scroll {
  overflow-x: auto;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
}

.table th,
.table td {
  padding: 14px 20px;
  border-bottom: 1px solid var(--border);
  text-align: left;
  vertical-align: top;
}

.table th {
  color: var(--muted);
  font-size: 14px;
  font-weight: 800;
}

.table tr:last-child td {
  border-bottom: 0;
}

.workspace-name {
  font-weight: 800;
  overflow-wrap: anywhere;
}

.badge {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  background: var(--surface-strong);
  color: #344054;
  font-size: 12px;
  font-weight: 800;
}

.empty {
  padding: 36px 20px;
  color: var(--muted);
  text-align: center;
}

.workspace-form {
  padding: 20px;
}

.workspace-form h2 {
  margin-bottom: 8px;
}

.workspace-form p {
  color: var(--muted);
  line-height: 1.7;
}

.muted {
  color: var(--muted);
}

.join-code-section > .warning-box,
.join-code-section > .notice-box,
.join-code-section > .error-box,
.join-code-section > button,
.join-code-section > .muted {
  margin: 18px 20px;
}

#workspace-join-code {
  display: block;
  max-width: 100%;
  overflow-wrap: anywhere;
  padding: 8px;
  user-select: all;
  white-space: normal;
}

.context-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0 0;
}

.members-section {
  grid-column: 1 / -1;
}

.members-section > p,
.members-section > button,
.permission-note {
  margin: 18px 20px;
}

.member-header-actions,
.member-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.inline-select {
  min-height: 44px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #fff;
  color: var(--text);
}

.members-section {min-width:0}
.members-section .table-scroll {container: member-list / inline-size}
.members-section .table :is(th,td):is(:nth-child(2),:nth-child(3)) {width:1%;white-space:nowrap}
.members-section .workspace-name {overflow-wrap:anywhere}
.members-section .table td:first-child {width:21%;min-width:136px}
.members-section .table .badge {white-space:nowrap}
.member-actions :is(select,button) {white-space:nowrap}
.member-add-form .primary-button {white-space:nowrap}
.member-handoff p {overflow-wrap:anywhere}
@container member-list (max-width:860px) {
  .members-section .table,.members-section .table tbody {display:block}
  .members-section .table thead {
    position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;white-space:nowrap;
  }
  .members-section .table tbody tr {
    display:grid;grid-template-columns:minmax(0,1fr) max-content max-content;align-items:center;
    gap:10px 12px;padding:16px 20px;border-top:1px solid var(--border);
  }
  .members-section .table tbody tr td:nth-child(n) {
    display:block;width:auto;min-width:0;padding:0;border:0;
  }
  .members-section .table tbody tr td:first-child {display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 8px}
  .members-section .table td:first-child .workspace-name {font-size:16px;min-width:0}
  .members-section .table td:last-child {grid-column:1/-1}
  .member-actions .inline-select {font-size:16px}
}
@container member-list (max-width:505px) {
  .members-section .table tbody tr {grid-template-columns:max-content minmax(0,1fr);gap:8px;padding:16px}
  .members-section .table tbody tr td:first-child {display:flex;grid-column:1/-1}
  .member-actions {display:grid;grid-template-columns:minmax(0,1fr) minmax(126px,1.1fr);gap:8px}
  .member-actions .inline-select,.member-actions .compact-button {min-width:0;width:100%;padding-inline:6px}
  .member-actions>span {grid-column:1/-1}
}
@container member-list (max-width:268px) {
  .member-actions {grid-template-columns:minmax(0,1fr)}
  .member-actions :is(.compact-button,.inline-select) {white-space:normal}
}

.member-add-form {
  display: grid;
  gap: 8px;
  padding: 20px;
  border-top: 1px solid var(--border);
}

.member-add-form h3,
.member-add-form p {
  margin-bottom: 0;
}

.member-add-grid {
  display: grid;
  grid-template-columns: minmax(220px, 1fr) minmax(140px, 220px) auto;
  align-items: end;
  gap: 12px;
}


.nav-button {
  width: 100%;
  justify-content: flex-start;
  background: transparent;
  text-align: left;
}

.manual-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(300px, 380px);
  gap: 20px;
}

.manual-layout > .section,
.manual-layout > .workspace-form {
  min-width: 0;
}

.manual-list {
  display: grid;
  gap: 10px;
  padding: 16px;
}

.manual-list-item {
  width: 100%;
  min-height: 64px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #fff;
  color: var(--text);
  text-align: left;
}

.manual-list-item:hover {
  border-color: var(--primary);
  background: #f0fdfa;
}

.manual-list-item-title {
  display: block;
  margin-bottom: 4px;
  font-weight: 800;
  overflow-wrap: anywhere;
}

.manual-form,
.manual-detail-form,
.manual-step-form {
  display: grid;
  gap: 14px;
}

.manual-form,
.manual-detail-form {
  padding: 20px;
}

.manual-form textarea,
.manual-detail-form textarea,
.manual-step-form textarea {
  min-height: 112px;
  resize: vertical;
}

.manual-detail-grid {
  display: grid;
  gap: 20px;
}

.manual-step-list {
  display: grid;
  gap: 14px;
  padding: 16px;
}

.manual-step-card {
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #fff;
  overflow: hidden;
}

.manual-step-card-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border);
  background: var(--surface-strong);
}

.manual-step-card-header h3 {
  margin-bottom: 0;
  font-size: 16px;
  overflow-wrap: anywhere;
}

.manual-step-form,
.manual-step-view {
  padding: 16px;
}

.manual-step-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.manual-step-actions,
.manual-page-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.manual-step-view dl {
  display: grid;
  grid-template-columns: minmax(110px, auto) minmax(0, 1fr);
  gap: 8px 14px;
  margin: 0;
}

.manual-step-view dt {
  color: var(--muted);
  font-weight: 800;
}

.manual-step-view dd {
  margin: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.manual-back-button {
  margin-bottom: 14px;
}

.manual-warning {
  margin: 16px 20px;
}

.manual-reading-preview {
  width: min(640px, calc(100% - 40px));
  max-width: 640px;
  max-height: calc(100vh - 40px);
  margin: auto;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow);
}

.manual-reading-preview::backdrop {
  background: rgba(22, 32, 51, 0.58);
}

.manual-reading-preview-panel {
  width: 100%;
  max-height: calc(100vh - 40px);
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  overflow: hidden;
}

.manual-reading-preview-panel > * {
  min-width: 0;
}

.manual-reading-preview-header,
.manual-reading-preview-footer {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px;
}

.manual-reading-preview-header {
  border-bottom: 1px solid var(--border);
  background: var(--surface-strong);
}

.manual-reading-preview-header .eyebrow {
  color: var(--text);
}

.manual-reading-preview-header h2 {
  margin-bottom: 4px;
  overflow-wrap: anywhere;
}

.manual-reading-preview-content {
  overflow: auto;
  padding: 20px;
}

.manual-reading-preview-content h3,
.manual-reading-preview-content p {
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.manual-reading-preview-description {
  margin-bottom: 20px;
  color: var(--muted);
}

.manual-reading-preview-steps {
  display: grid;
  gap: 12px;
}

.manual-reading-preview-step {
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #fff;
}

.manual-reading-preview-step h3 {
  margin-bottom: 8px;
  font-size: 16px;
}

.manual-reading-preview-step dl {
  display: grid;
  grid-template-columns: minmax(90px, auto) minmax(0, 1fr);
  gap: 6px 12px;
  margin: 0;
}

.manual-reading-preview-step dt {
  color: var(--muted);
  font-weight: 800;
}

.manual-reading-preview-step dd {
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.manual-reading-preview-footer {
  justify-content: flex-end;
  border-top: 1px solid var(--border);
}

@media (max-width: 900px) {
  .manual-layout,
  .manual-step-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 900px) {
  .login-screen,
  .shell,
  .dashboard-grid {
    grid-template-columns: 1fr;
  }

  .login-intro,
  .login-panel,
  .main {
    padding: 24px;
  }

  .login-intro {
    border-right: 0;
    border-bottom: 1px solid var(--border);
  }
  .login-screen { background: #fff; grid-template-rows: auto 1fr; }
  .login-brand { margin-bottom: 16px; flex-wrap: wrap; }
  .login-jump {
    margin-left: auto; display: inline-flex; min-height: 44px; gap: 4px; align-items: center; justify-content: center;
    color: #075f59; font-size: .9375rem; font-weight: 700; text-decoration: none;
  }
  .login-jump:hover { text-decoration: underline; text-underline-offset: .22em; }
  .login-jump svg { width: 17px; height: 17px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; }
  @container welcome (max-width: 16rem) { .login-jump { margin-left: 0; } }
  .login-intro-hint { margin-bottom: 16px; }
  .login-panel { align-content: start; grid-template-columns: minmax(0, 540px); }
  .login-title-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; justify-content: space-between; }
  .recipient-hint { display: block; margin-bottom: 8px; color: #075f59; font-size: .875rem; line-height: 1.6; }

  .sidebar {
    min-height: auto;
    grid-template-rows: auto;
    gap: 18px;
  }

  .nav {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin-top: 0;
  }

  .topbar {
    display: grid;
  }

  .member-add-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 520px) {
  .login-intro,
  .login-panel,
  .main,
  .sidebar {
    padding: 16px;
  }

  .nav {
    grid-template-columns: 1fr;
  }

  .login-brand { gap: 9px; margin-bottom: 10px; }
  .login-brand .logo-mark { width: 34px; height: 34px; }
  .login-brand h1 { font-size: 1.0625rem; }
  .login-intro-title { margin-bottom: 10px; font-size: clamp(1.5rem, 7.2vw, 1.875rem); }
  .login-intro-hint { font-size: .875rem; }
  .login-panel .panel-heading { margin-bottom: 12px; }
  .login-panel .panel-heading p, .login-panel #login-heading, .link-recipient p { font-size: .875rem; line-height: 1.65; }
  .link-recipient { margin-top: 4px; padding-top: 16px; }
  @media (max-height: 630px) {
    .login-intro, .login-panel { padding-block: 10px; }
    .login-intro-hint { line-height: 1.6; margin-bottom: 12px; }
    .login-brand { margin-bottom: 6px; }
    .guest-actions { gap: 10px; }
    .sample-entry { padding-block: 9px; }
    .sample-copy { gap: 4px; }
    .login-panel .panel-heading { margin-bottom: 8px; }
    .login-panel .panel-heading h2 { font-size: 1.375rem; margin-bottom: 4px; }
    .login-panel #login-heading { margin-top: 4px; line-height: 1.5; }
  }
  #recording-guide header { padding: 8px 10px 8px 16px; }
  #recording-guide h2 { font-size: 1.125rem; }
  .recording-guide-body { padding: 14px 16px 20px; font-size: .875rem; }
  .recording-guide-body li { padding-left: 0; }
  .recording-guide-body h3 { font-size: 1rem; padding-left: 34px; }
  .recording-guide-body li::before { width: 25px; height: 25px; }
  .recording-guide-body dl { padding: 8px 10px; gap: 4px 10px; }

  .topbar,
  .section-header {
    align-items: stretch;
  }

  .topbar > button {width:100%}
  .members-section .section-header {flex-wrap:wrap;align-items:center}
  .members-section .section-header > div:first-child {min-width:0;overflow-wrap:anywhere}
  .member-header-actions {flex:1 0 auto;justify-content:space-between}
  .member-header-actions > button {white-space:nowrap}

  .table th,
  .table td {
    padding: 12px;
  }

  .manual-reading-preview {
    width: calc(100% - 20px);
    max-height: calc(100vh - 20px);
  }

  .manual-reading-preview-panel {
    max-height: calc(100vh - 20px);
  }

  .manual-reading-preview-header,
  .manual-reading-preview-content,
  .manual-reading-preview-footer {
    padding: 14px;
  }
}

@media (forced-colors: active) {
  .logo-mark,
  .badge,
  .recording-guide-body li::before,
  #recording-guide header button,
  .recording-help,
  .nav-item.active {
    border: 1px solid CanvasText;
  }
}
/* Shared product identity: calm surfaces and predictable, readable controls. */
:root{--bg:#f4f7f8;--surface-strong:#eef4f5;--border:#d7e2e5;--text:#183039;--muted:#526671;--primary:#087f7a;--primary-strong:#075e5b;--shadow:0 8px 28px #1830390c}
.logo-mark{background:#087f7a;box-shadow:none;border-radius:10px}.logo-mark::after{display:none}.panel-heading h2{font-size:26px;line-height:1.5;letter-spacing:-.025em}.primary-button,.secondary-button{border-radius:8px}.boot{line-height:1.75;padding:32px 24px;min-width:0}.boot>*{min-width:0}.boot>.primary-button{width:100%;max-width:320px;justify-self:center}.boot h1{font-size:clamp(26px,4vw,34px);line-height:1.45}.boot p{max-width:52ch}.topbar h1{letter-spacing:-.025em}.member-actions button,.member-header-actions button{min-height:44px}


@media(max-width:900px){.sidebar{gap:12px;padding:16px}.sidebar .brand .logo-mark{width:32px;height:32px}.sidebar .brand{font-size:14px;gap:10px}.sidebar .brand .logo-mark span{font-size:19px}.sidebar .nav{grid-template-columns:repeat(2,minmax(0,1fr));gap:4px}.sidebar .nav-item{font-size:13px;min-height:44px;padding:0 8px}.sidebar .user-box{display:flex;align-items:center;gap:12px;font-size:12px}.sidebar .user-box>span{flex:1;min-width:0}.sidebar .user-box>button{flex:none;min-height:44px;padding:8px 12px;font-size:12px}}

${WORKSPACE_SHARES_CSS}
${WORKSPACE_HOME_CSS}
`;

export const APP_JS = `
${WORKSPACE_SHARES_JS}
${WORKSPACE_HOME_JS}
let inventoryAnchorHandled = false;
let recordingAnchorHandled = false;
const app = document.getElementById("app");
const recordingGuide = document.getElementById("recording-guide");

function sampleEntry() {
  // The diagram is decorative. No sample assets or manual data are loaded until navigation.
  return '<a class="sample-entry" href="/manuals/sample" aria-labelledby="sample-link" aria-describedby="sample-topic sample-note">' +
    '<svg class="sample-diagram" viewBox="0 0 174 118" aria-hidden="true" focusable="false">' +
      '<rect x="1" y="1" width="172" height="116" rx="10" fill="#fff" stroke="#a7c9c6"/>' +
      '<circle cx="20" cy="21" r="11" fill="#076762"/><text x="20" y="26" font-size="14" font-weight="700" fill="white" text-anchor="middle">2</text>' +
      '<path d="M42 21h83M16 96h65m10 0h20" stroke="#b2cccb" stroke-width="6" stroke-linecap="round"/>' +
      '<rect x="16" y="43" width="103" height="33" rx="5" fill="#087771"/>' +
      '<text x="67" y="65" text-anchor="middle" font-size="15" fill="#fff" font-weight="700">新しく申請</text>' +
      '<rect class="sample-target" x="11" y="38" width="113" height="43" rx="9" fill="none" stroke="#08645f" stroke-width="2"/>' +
      '<path class="sample-pointer" d="m106 66 30 14-12 4 7 13-6 3-7-13-8 9Z" fill="#132e36" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/>' +
    '</svg>' +
    '<span class="sample-copy">' +
      '<strong id="sample-topic">備品の貸出申請 <span>全6手順</span></strong>' +
      '<span id="sample-note">拡張機能なしで編集を試せます。<wbr>変更は保存されません。</span>' +
      '<span id="sample-link">サンプルを見る<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M3 10h14m-6-6 6 6-6 6"/></svg></span>' +
    '</span></a>';
}

function recordingGuideButton(placement = "home") {
  const inNavigation = placement === "navigation";
  const className = inNavigation ? "nav-item nav-button recording-help" : "primary-button recording-help";
  return '<button type="button" class="' + className + '" aria-haspopup="dialog" aria-controls="recording-guide" aria-label="操作を記録するには"' +
    (placement === "login" ? ' aria-describedby="recording-purpose"' : '') + '>' +
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/></svg>' +
    (inNavigation ? '操作を記録' : '操作を記録するには') +
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>';
}

// The login page and both sidebars share a single, local help dialog. Opening
// it never probes for an extension, requests access or starts a recording.
app.addEventListener("click", (event) => {
  if (!event.target.closest('button[aria-controls="recording-guide"]') || recordingGuide.open) return;
  recordingGuide.showModal();
  recordingGuide.querySelector(".recording-guide-body").scrollTop = 0;
});
recordingGuide.querySelector(".guest-alternative")?.addEventListener("click", () => {
  const sample = document.querySelector(".login-screen .sample-entry");
  if (!sample) return;
  recordingGuide.close();
  sample.focus();
  sample.scrollIntoView({ block: "nearest" });
});
document.getElementById("recording-installed")?.addEventListener("click", () => {
  const target = document.getElementById("recording-site");
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "start" });
});

let currentSession = null;
let configuredAuthProviders = null;
let productAuthSessionSeen = false;
let loginRenderSequence = 0;
let sessionGeneration = 0;
let sessionReloadSequence = 0;
let currentWorkspaceSelection = null;
let uncertainWorkspaceCreation = null;
let workspaceCreationInFlight = null;
let workspaceMembersState = null;
let workspaceMemberRequestSequence = 0;
let pendingWorkspaceMemberMutation = null;
let workspaceJoinCodeState = { status: "idle", joinCode: "", expiresAt: "", message: "" };

let currentScreen = "workspace";
let manualsState = { workspaceId: "", status: "idle", items: [], message: "", messageKind: "notice" };
const manualCreateReconciliationByWorkspace = new Map();
let manualDetailState = { workspaceId: "", manualId: "", status: "idle", value: null, message: "", messageKind: "notice" };
let manualRequestSequence = 0;
let manualMutationInFlight = false;
let manualReadingPreview = null;

function isAccessModeSession(session = currentSession) {
  return session?.authMode === "access";
}

function usesD1ManualSurface(session = currentSession) {
  return session?.authMode === "product" || session?.authMode === "access";
}

function sessionLoginLabel(session) {
  return session?.authMode === "product" ? "アカウント" : session?.user?.email || "メールアドレス未設定";
}

function manualMigrationInProgress(session = currentSession) {
  return session?.manuals?.status === "migration";
}
function memberMigrationInProgress(session = currentSession) {
  return session?.members?.status === "migration";
}
const manualStatusLabels = {
  draft: "下書き",
  reviewing: "確認中",
  published: "公開済み",
  stale: "要更新",
  archived: "アーカイブ"
};
const manualStepTypeLabels = {
  action: "操作",
  note: "補足",
  decision: "判断",
  warning: "注意"
};
const manualActionTypeLabels = {
  click: "クリック",
  input: "入力",
  select: "選択",
  navigate: "移動",
  wait: "待機",
  other: "その他"
};

function manualStatusLabel(status) {
  return Object.hasOwn(manualStatusLabels, status) ? manualStatusLabels[status] : "状態不明";
}

function manualStepTypeLabel(type) {
  return Object.hasOwn(manualStepTypeLabels, type) ? manualStepTypeLabels[type] : "種類不明";
}

function resetManualUiState() {
  closeManualReadingPreview(false);
  currentScreen = "workspace";
  manualsState = { workspaceId: "", status: "idle", items: [], message: "", messageKind: "notice" };
  manualCreateReconciliationByWorkspace.clear();
  manualDetailState = { workspaceId: "", manualId: "", status: "idle", value: null, message: "", messageKind: "notice" };
  manualRequestSequence += 1;
  manualMutationInFlight = false;
}

let pendingWorkspaceJoinCodeIssuance = null;
let workspaceJoinCodeExpiryTimer = null;
let terminalAuthenticationVersion = null;
const currentWorkspaceStorageKey = "meccha-manual-current-workspace";
const uncertainWorkspaceStorageKey = "meccha-manual-uncertain-workspace";
const authenticationChannel = typeof BroadcastChannel === "function"
  ? new BroadcastChannel("meccha-manual-authentication")
  : null;
const authenticationVersionKey = "meccha-manual-authentication-version";
const workspaceIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function replaceCurrentSession(nextSession) {
  if (workspaceMembersState && (memberMigrationInProgress(nextSession) || currentSession?.authMode !== nextSession?.authMode)) {
    workspaceMembersState = null;
    workspaceMemberRequestSequence += 1;
  }
  if (currentSession?.user?.id && currentSession.user.id !== nextSession?.user?.id) {
    currentWorkspaceSelection = null;
    uncertainWorkspaceCreation = null;
    workspaceCreationInFlight = null;
    workspaceMembersState = null;
    workspaceMemberRequestSequence += 1;
    resetManualUiState();
    pendingWorkspaceMemberMutation = null;
    pendingWorkspaceJoinCodeIssuance = null;
    if (workspaceJoinCodeExpiryTimer !== null) clearTimeout(workspaceJoinCodeExpiryTimer);
    workspaceJoinCodeExpiryTimer = null;
    workspaceJoinCodeState = { status: "idle", joinCode: "", expiresAt: "", message: "" };
    try {
      sessionStorage.removeItem(currentWorkspaceStorageKey);
      sessionStorage.removeItem(uncertainWorkspaceStorageKey);
    } catch {
      // 認可はサーバーと最新一覧で行うため、削除不能でも権限境界には使わない。
    }
  }
  currentSession = nextSession;
  sessionGeneration += 1;
}

function restoreUncertainWorkspaceCreation(userId) {
  if (uncertainWorkspaceCreation?.userId === userId) return;
  try {
    const stored = JSON.parse(sessionStorage.getItem(uncertainWorkspaceStorageKey) || "null");
    if (stored?.userId === userId && typeof stored.slug === "string" && /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(stored.slug)) {
      uncertainWorkspaceCreation = { userId, name: "", slug: stored.slug };
      return;
    }
    sessionStorage.removeItem(uncertainWorkspaceStorageKey);
  } catch {
    // 保存内容を読めない場合も認可へ利用せず、現在タブのメモリだけを使う。
  }
}

function saveUncertainWorkspaceCreation(value) {
  uncertainWorkspaceCreation = value;
  try {
    sessionStorage.setItem(uncertainWorkspaceStorageKey, JSON.stringify({
      userId: value.userId,
      slug: value.slug
    }));
  } catch {
    // ワークスペース名は保存せず、保存不能時は現在ページ内だけを安全側でロックする。
  }
}

function clearUncertainWorkspaceCreation() {
  uncertainWorkspaceCreation = null;
  try {
    sessionStorage.removeItem(uncertainWorkspaceStorageKey);
  } catch {
    // 認証主体と最新一覧の照合を優先する。
  }
}

function announceAuthenticationChange(reason = "") {
  if (!reason) terminalAuthenticationVersion = null;
  const message = { type: "authentication-changed" };
  try {
    message.version = readAuthenticationVersion();
  } catch {
    // 認証世代を読めなくても、現在タブの状態破棄と兄弟タブ通知は続ける。
  }
  if (reason) message.reason = reason;
  authenticationChannel?.postMessage(message);
}

function readAuthenticationVersion() {
  try {
    let version = localStorage.getItem(authenticationVersionKey);
    if (!version) {
      version = crypto.randomUUID();
    }
    localStorage.setItem(authenticationVersionKey, version);
    return version;
  } catch {
    throw new AppRequestError(
      "このブラウザでは安全にログイン状態を変更できません。最新版のChromeでお試しください。",
      0,
      "AUTH_COORDINATION_UNAVAILABLE"
    );
  }
}

function advanceAuthenticationVersion() {
  try {
    const version = crypto.randomUUID();
    localStorage.setItem(authenticationVersionKey, version);
    return version;
  } catch {
    throw new AppRequestError(
      "このブラウザでは安全にログイン状態を変更できません。最新版のChromeでお試しください。",
      0,
      "AUTH_COORDINATION_UNAVAILABLE"
    );
  }
}

function announceTerminalAuthenticationChange(reason = "reauthentication-required") {
  try {
    terminalAuthenticationVersion = advanceAuthenticationVersion();
  } catch {
    // 元の認証失敗を維持し、世代更新不能を別の例外として見せない。
    terminalAuthenticationVersion = null;
  } finally {
    announceAuthenticationChange(reason);
  }
}

function announceAccessReauthentication(expectedVersion = null) {
  try {
    const currentVersion = readAuthenticationVersion();
    if (terminalAuthenticationVersion === currentVersion) return;
    if (expectedVersion && currentVersion !== expectedVersion) return;
  } catch {
    // 認証世代を読めない場合も、元の401を再認証要求として扱う。
  }
  announceTerminalAuthenticationChange();
}

async function withAuthenticationLock(operation) {
  if (!navigator.locks?.request) {
    throw new AppRequestError(
      "このブラウザでは安全にログイン状態を変更できません。最新版のChromeでお試しください。",
      0,
      "AUTH_LOCK_UNAVAILABLE"
    );
  }
  return navigator.locks.request("meccha-manual-authentication", { mode: "exclusive" }, operation);
}

async function loginWithAuthenticationLock(options) {
  return withAuthenticationLock(async () => {
    readAuthenticationVersion();
    const result = await requestJson("/api/auth/login", options, false);
    advanceAuthenticationVersion();
    announceAuthenticationChange();
    return result;
  });
}

function isReadRequest(options) {
  return !options.method || String(options.method).toUpperCase() === "GET";
}

function reconcileAuthenticationVersion(expectedVersion, options) {
  const currentVersion = readAuthenticationVersion();
  if (currentVersion === expectedVersion) return expectedVersion;
  if (isReadRequest(options)) return currentVersion;
  throw new AppRequestError(
    "ログイン状態が別のタブで変更されたため、この操作は実行しませんでした。画面を確認して、もう一度お試しください。",
    409,
    "AUTHENTICATION_CHANGED"
  );
}

async function retryAfterRefreshWithAuthenticationLock(expectedVersion, path, options, requestAccessMode) {
  return withAuthenticationLock(async () => {
    expectedVersion = reconcileAuthenticationVersion(expectedVersion, options);

    try {
      return await requestJsonOnce(path, options, requestAccessMode);
    } catch (error) {
      if (error.code !== "SESSION_REFRESH_REQUIRED") throw error;
    }

    expectedVersion = reconcileAuthenticationVersion(expectedVersion, options);
    try {
      await requestJson("/api/auth/refresh", { method: "POST", body: "{}" }, false);
    } catch (error) {
      if (isTerminalSessionError(error)) {
        if (isAccessReauthenticationError(error)) announceAccessReauthentication(expectedVersion);
        else announceTerminalAuthenticationChange("");
      }
      throw error;
    }
    reconcileAuthenticationVersion(expectedVersion, options);
    return requestJsonOnce(path, options, requestAccessMode);
  });
}

async function logoutWithAuthenticationLock(expectedVersion, requestAccessMode) {
  return withAuthenticationLock(async () => {
    if (readAuthenticationVersion() !== expectedVersion) return false;
    if (!requestAccessMode) advanceAuthenticationVersion();
    try {
      const logoutSent = await requestJsonOnce("/api/auth/logout", { method: "POST", body: "{}" }, requestAccessMode);
      announceAuthenticationChange(requestAccessMode ? "reauthentication-required" : "");
      return logoutSent;
    } catch (error) {
      if (requestAccessMode || error.code === "LOGOUT_REVOKE_FAILED") {
        announceAuthenticationChange(requestAccessMode ? "reauthentication-required" : "");
      }
      throw error;
    }
  });
}

function renderAuthenticationReload() {
  app.innerHTML =
    '<section id="screen-content" class="boot" tabindex="-1" role="status" aria-live="polite">' +
      '<div class="logo-mark" aria-hidden="true"><span>め</span></div>' +
      '<p>ログイン状態を更新しています</p>' +
    '</section>';
}

authenticationChannel?.addEventListener("message", (event) => {
  if (event.data?.type !== "authentication-changed") return;
  const incomingVersion = typeof event.data.version === "string" ? event.data.version : null;
  let terminalVersion = incomingVersion || "";
  let incomingVersionComparable = false;
  if (incomingVersion) {
    try {
      if (readAuthenticationVersion() !== incomingVersion) return;
      incomingVersionComparable = true;
    } catch {
      // 世代を比較できない場合は、通知された認証変更を安全側で処理する。
    }
  } else if (event.data.reason === "reauthentication-required") {
    try {
      // versionなし通知でも、受信側で保持する既存versionを終端の基準にする。
      terminalVersion = readAuthenticationVersion();
    } catch {
      // storageを読めない間は既存versionを特定できないため、sentinelで保護状態を維持する。
      terminalVersion = "";
    }
  }
  if (
    event.data.reason !== "reauthentication-required" &&
    terminalAuthenticationVersion !== null &&
    (!incomingVersion || !incomingVersionComparable || terminalAuthenticationVersion === incomingVersion)
  ) return;
  terminalAuthenticationVersion = event.data.reason === "reauthentication-required"
    ? terminalVersion
    : null;
  // 次のsessionを取得するまでは同一ユーザーの再ログインか判定できない。
  // 表示と進行中応答だけを無効化し、ユーザー固有の選択・結果不明ロックは
  // replaceCurrentSessionで主体変更を確認できた場合にだけ破棄する。
  sessionGeneration += 1;
  sessionReloadSequence += 1;
  workspaceMemberRequestSequence += 1;
  manualRequestSequence += 1;
  if (pendingWorkspaceMemberMutation) pendingWorkspaceMemberMutation.authReconciled = false;
  if (pendingWorkspaceJoinCodeIssuance) pendingWorkspaceJoinCodeIssuance.authReconciled = false;
  if (event.data.reason === "reauthentication-required") {
    replaceCurrentSession(null);
    renderAccessReauthentication();
    return;
  }
  renderAuthenticationReload();
  loadSession({ focusId: "workspace-heading" });
});

class AppRequestError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = "AppRequestError";
    this.status = status;
    this.code = code;
  }
}

const workspaceStatusLabels = {
  active: "利用中",
  suspended: "停止中",
  deleted: "削除済み"
};

const workspaceRoleLabels = {
  owner: "管理責任者",
  admin: "管理者",
  editor: "編集者",
  viewer: "閲覧者"
};

const memberJoinRoles = ["viewer", "editor", "admin"];
function memberAddLabel(role) {
  return memberJoinRoles.includes(role) ? workspaceRoleLabels[role] + "として追加" : "メンバーを追加";
}

const workspaceMemberStatusLabels = {
  active: "利用中",
  invited: "招待中",
  removed: "停止済み"
};

function resolveCurrentWorkspace(session) {
  const activeWorkspaces = (session.workspaces || []).filter((workspace) => workspace.status === "active");
  if (!session.user?.id || activeWorkspaces.length === 0) {
    currentWorkspaceSelection = null;
    try {
      sessionStorage.removeItem(currentWorkspaceStorageKey);
    } catch {
      // 保存領域が使えなくても選択は認可に利用しない。
    }
    return null;
  }

  let storedSelection = null;
  try {
    storedSelection = JSON.parse(sessionStorage.getItem(currentWorkspaceStorageKey) || "null");
  } catch {
    storedSelection = null;
  }
  const memoryId = currentWorkspaceSelection?.userId === session.user.id
    ? currentWorkspaceSelection.workspaceId
    : null;
  const storedId = storedSelection?.userId === session.user.id ? storedSelection.workspaceId : null;
  const selected = activeWorkspaces.find((workspace) => workspace.id === memoryId) ||
    activeWorkspaces.find((workspace) => workspace.id === storedId) || activeWorkspaces[0];
  currentWorkspaceSelection = { userId: session.user.id, workspaceId: selected.id };
  try {
    sessionStorage.setItem(currentWorkspaceStorageKey, JSON.stringify({
      userId: session.user.id,
      workspaceId: selected.id
    }));
  } catch {
    // 選択はタブ内メモリでも維持できるため、保存不能を画面全体の失敗にしない。
  }
  return selected;
}

function selectedActiveWorkspace() {
  const workspaceId = currentWorkspaceSelection?.workspaceId;
  if (!workspaceId) return null;
  return (currentSession?.workspaces || []).find(
    (workspace) => workspace.id === workspaceId && workspace.status === "active"
  ) || null;
}

// A member refresh replaces the entire shell. Read the latest form before
// each render so a delayed response cannot undo intervening edits.
function renderPreservingWorkspaceDraft(notice = "", kind = "notice", focusId = null) {
  const draft = document.getElementById("workspace-form")?.elements;
  renderShell(currentSession, notice, kind, focusId);
  const next = document.getElementById("workspace-form")?.elements;
  if (draft?.name && draft?.slug && next?.name && next?.slug) {
    next.name.value = draft.name.value;
    next.slug.value = draft.slug.value;
  }
}

function selectCurrentWorkspace(event) {
  const workspaceId = event.currentTarget.value;
  const selected = (currentSession?.workspaces || []).find(
    (workspace) => workspace.id === workspaceId && workspace.status === "active"
  );
  if (!selected || !currentSession?.user?.id) return;
  currentWorkspaceSelection = { userId: currentSession.user.id, workspaceId: selected.id };
  workspaceMembersState = null;
  workspaceMemberRequestSequence += 1;
  const pendingManualCreate = manualCreateReconciliationByWorkspace.get(selected.id);
  manualsState = {
    workspaceId: selected.id,
    status: "idle",
    items: [],
    message: pendingManualCreate?.message || "",
    messageKind: pendingManualCreate?.messageKind || "notice"
  };
  manualDetailState = { workspaceId: selected.id, manualId: "", status: "idle", value: null, message: "", messageKind: "notice" };
  manualRequestSequence += 1;
  try {
    sessionStorage.setItem(currentWorkspaceStorageKey, JSON.stringify({
      userId: currentSession.user.id,
      workspaceId: selected.id
    }));
  } catch {
    // タブ内メモリで現在画面と再描画後の選択を維持する。
  }
  const home = usesD1ManualSurface() && !manualMigrationInProgress();
  renderPreservingWorkspaceDraft(home ? "管理対象を「" + selected.name + "」（" + selected.slug + "）に変更しました。"
    : "現在のワークスペースを「" + selected.name + "」に変更しました。");
  if (home) document.getElementById("workspace-overview")?.classList?.add("selection-updated");
  document.getElementById("current-workspace")?.focus();
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function setBox(id, message, kind, shouldFocus = true) {
  const box = document.getElementById(id);
  if (!box) return;
  box.textContent = message || "";
  box.className = kind === "notice" ? "notice-box show" : "error-box show";
  box.setAttribute("role", kind === "notice" ? "status" : "alert");
  box.setAttribute("aria-live", kind === "notice" ? "polite" : "assertive");
  box.setAttribute("aria-atomic", "true");
  if (kind !== "notice" && shouldFocus) box.focus();
}

function clearBox(id) {
  const box = document.getElementById(id);
  if (!box) return;
  box.textContent = "";
  box.className = box.className.includes("notice") ? "notice-box" : "error-box";
}

async function requestJsonOnce(path, options = {}, requestAccessMode = isAccessModeSession()) {
  let response;
  try {
    response = await fetch(path, {
      ...options,
      headers: {
        "content-type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
        ...(options.headers || {})
      }
    });
  } catch {
    throw new AppRequestError(
      "サーバーに接続できませんでした。通信環境を確認して、もう一度お試しください。",
      0,
      "NETWORK_ERROR"
    );
  }

  if (response.status === 401 && requestAccessMode) {
    throw new AppRequestError(
      "認証状態を確認できませんでした。ログインし直してください。",
      401,
      "ACCESS_JWT_INVALID"
    );
  }

  const responseMediaType = (response.headers.get("content-type") || "")
    .split(";", 1)[0]
    .trim()
    .toLowerCase();
  if (responseMediaType !== "application/json") {
    throw new AppRequestError(
      "サーバーから正しい応答を受け取れませんでした。時間をおいて、もう一度お試しください。",
      response.status,
      "INVALID_RESPONSE"
    );
  }

  let text;
  try {
    text = await response.text();
  } catch {
    throw new AppRequestError(
      "サーバーから正しい応答を受け取れませんでした。時間をおいて、もう一度お試しください。",
      response.status,
      "INVALID_RESPONSE"
    );
  }
  let payload = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    throw new AppRequestError(
      "サーバーから正しい応答を受け取れませんでした。時間をおいて、もう一度お試しください。",
      response.status,
      "INVALID_RESPONSE"
    );
  }
  if (!response.ok) {
    throw new AppRequestError(
      payload.message || "処理に失敗しました。",
      response.status,
      payload.code || "REQUEST_FAILED"
    );
  }
  return payload;
}

async function requestJson(path, options = {}, allowSessionRefresh = true, requestAccessMode = isAccessModeSession()) {
  let expectedVersion = null;
  let coordinationError = null;
  if (allowSessionRefresh) {
    try {
      expectedVersion = readAuthenticationVersion();
    } catch (error) {
      coordinationError = error;
    }
  }

  try {
    return await requestJsonOnce(path, options, requestAccessMode);
  } catch (error) {
    if (isAccessReauthenticationError(error)) {
      if (requestAccessMode) announceAccessReauthentication(expectedVersion);
      throw error;
    }
    if (!allowSessionRefresh || error.code !== "SESSION_REFRESH_REQUIRED") throw error;
    if (coordinationError) throw coordinationError;
    return retryAfterRefreshWithAuthenticationLock(expectedVersion, path, options, requestAccessMode).catch((error) => {
      if (isAccessReauthenticationError(error) && requestAccessMode) announceAccessReauthentication(expectedVersion);
      throw error;
    });
  }
}

const terminalSessionCodes = new Set([
  "SESSION_REQUIRED",
  "SESSION_INVALID",
  "SESSION_EXPIRED",
  "SESSION_REFRESH_INVALID",
  "ACCESS_JWT_REQUIRED",
  "ACCESS_JWT_INVALID"
]);

function isTerminalSessionError(error) {
  return error.status === 401 && terminalSessionCodes.has(error.code);
}

function isTerminalAccessAuthorizationError(error) {
  return error.status === 403 && error.code === "ACCESS_ACTOR_FORBIDDEN";
}

function isAccessReauthenticationError(error) {
  return error.status === 401 && ["ACCESS_JWT_REQUIRED", "ACCESS_JWT_INVALID"].includes(error.code);
}

function validateLoginForm(form) {
  const email = form.elements.email;
  const password = form.elements.password;
  if (!email.value.trim()) return "メールアドレスを入力してください。";
  if (email.validity.typeMismatch) {
    return "メールアドレスの形式を確認してください。";
  }
  if (!password.value) return "パスワードを入力してください。";
  return "";
}

function clearLoginFieldError(field) {
  field.removeAttribute("aria-invalid");
  field.removeAttribute("aria-describedby");
}

function clearWorkspaceFieldError(field) {
  field?.removeAttribute?.("aria-invalid");
  const describedBy = field?.getAttribute?.("aria-describedby") || field?.["aria-describedby"] || "";
  const remaining = describedBy.split(/\\s+/).filter((id) => id && id !== "workspace-message").join(" ");
  if (remaining) field.setAttribute?.("aria-describedby", remaining);
  else field?.removeAttribute?.("aria-describedby");
}

function clearWorkspaceLimitMessage(message) {
  const box = document.getElementById("workspace-message");
  if (box?.textContent === message) clearBox("workspace-message");
}

function setWorkspaceLimitError(field, message) {
  clearWorkspaceFieldError(document.getElementById("workspace-name"));
  clearWorkspaceFieldError(document.getElementById("workspace-slug"));
  field.setAttribute?.("aria-invalid", "true");
  const describedBy = field.getAttribute?.("aria-describedby") || field["aria-describedby"] || "";
  field.setAttribute?.(
    "aria-describedby",
    [describedBy, "workspace-message"].filter(Boolean).join(" ")
  );
  setBox("workspace-message", message, "error", false);
}

function workspaceNameLength(value) {
  return Array.from(value).length;
}

function limitWorkspaceNameCodePoints(field) {
  const rawValue = String(field?.value || "");
  const normalizedValue = rawValue.trim();
  const codePoints = Array.from(normalizedValue);
  if (codePoints.length <= 64) return false;
  const leadingWhitespace = rawValue.match(/^\\s*/u)?.[0] || "";
  const trailingWhitespace = rawValue.match(/\\s*$/u)?.[0] || "";
  field.value = leadingWhitespace + codePoints.slice(0, 64).join("") + trailingWhitespace;
  setWorkspaceLimitError(field, "ワークスペース名は64文字以内で入力してください。");
  return true;
}

function limitWorkspaceSlugLength(field) {
  const rawValue = String(field?.value || "");
  const normalizedValue = rawValue.trim();
  if (normalizedValue.length <= 63) return false;
  const leadingWhitespace = rawValue.match(/^\\s*/u)?.[0] || "";
  const trailingWhitespace = rawValue.match(/\\s*$/u)?.[0] || "";
  field.value = leadingWhitespace + normalizedValue.slice(0, 63) + trailingWhitespace;
  setWorkspaceLimitError(field, "URL用IDは63文字以内で入力してください。");
  return true;
}

function validateWorkspaceForm(form) {
  const name = String(form.elements.name?.value || "").trim();
  const slug = String(form.elements.slug?.value || "").trim().toLowerCase();
  if (!name || workspaceNameLength(name) > 64) {
    return { field: form.elements.name, message: "ワークスペース名は1〜64文字で入力してください。" };
  }
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(slug)) {
    return { field: form.elements.slug, message: "URL用IDは半角英数字とハイフンで3〜63文字にしてください。" };
  }
  return null;
}

function updateWorkspaceFieldErrors(form, validationError) {
  clearWorkspaceFieldError(form.elements.name);
  clearWorkspaceFieldError(form.elements.slug);
  if (!validationError) return;
  validationError.field?.setAttribute?.("aria-invalid", "true");
  const describedBy = validationError.field?.getAttribute?.("aria-describedby") || validationError.field?.["aria-describedby"] || "";
  validationError.field?.setAttribute?.(
    "aria-describedby",
    [describedBy, "workspace-message"].filter(Boolean).join(" ")
  );
}

function updateLoginFieldErrors(form, validationMessage) {
  const email = form.elements.email;
  const password = form.elements.password;
  clearLoginFieldError(email);
  clearLoginFieldError(password);
  if (!validationMessage) return;

  const invalidField = validationMessage.includes("メールアドレス") ? email : password;
  invalidField.setAttribute("aria-invalid", "true");
  invalidField.setAttribute("aria-describedby", "login-message");
}

function renderProductAuthLinks(providers, showDivider = false) {
  if (!providers) return "";
  const requestedReturn = new URLSearchParams(window.location.search).get("return");
  const returnPath = encodeURIComponent(requestedReturn || window.location.pathname || "/");
  const links = [];
  if (providers.google === true) links.push('<a class="secondary-button" href="/api/auth/google/start?return=' + returnPath + '">Googleでログイン</a>');
  if (providers.chatgpt === true) links.push('<a class="secondary-button" href="/api/auth/chatgpt/start?return=' + returnPath + '">ChatGPTでログイン</a>');
  return links.join("") + (showDivider && links.length ? '<p class="auth-divider">または</p>' : "");
}

function passwordAuthInstruction(providerLinks) {
  return providerLinks ? "ログイン方法を選んでください。" : "登録済みのメールアドレスとパスワードを入力してください。";
}

function productAuthInstruction(providers) {
  const labels = [];
  if (providers?.google === true) labels.push("Google");
  if (providers?.chatgpt === true) labels.push("ChatGPT");
  if (labels.length === 2) return labels[0] + "または" + labels[1] + "でログインしてください。";
  if (labels.length === 1) return labels[0] + "でログインしてください。";
  return providers ? "現在利用できるログイン方法がありません。管理者にお問い合わせください。" : "ログイン方法を読み込んでいます。";
}

function renderLogin(message = "") {
  const currentLoginRender = ++loginRenderSequence;
  const providerConfigPending = configuredAuthProviders === null && !productAuthSessionSeen;
  const productOnlyLogin = productAuthSessionSeen || configuredAuthProviders?.password === false || providerConfigPending;
  const initialProviderLinks = configuredAuthProviders?.providers
    ? renderProductAuthLinks(configuredAuthProviders.providers, !productOnlyLogin)
    : "";
  app.innerHTML =
    '<section id="screen-content" class="login-screen" aria-labelledby="service-title" tabindex="-1">' +
      '<div class="login-intro">' +
        '<div class="login-copy">' +
          '<div class="login-brand"><div class="logo-mark" aria-hidden="true"><span>め</span></div><h1 id="service-title">めっちゃマニュアル</h1>' +
            '<a id="login-jump" class="login-jump" href="#login-options" aria-label="ログイン欄に移動">ログイン<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M10 2v15m-6-6 6 6 6-6"/></svg></a>' +
          '</div>' +
          '<p class="login-intro-title">いつもの操作を、<br><span>画像付きの手順書</span>に。</p>' +
          '<p id="recording-purpose" class="login-intro-hint">PC用の拡張機能（限定配布）で記録・編集。<br>ログインは不要で、下書きは端末に残ります。</p>' +
          '<div class="guest-actions">' + recordingGuideButton("login") + sampleEntry() + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="login-panel">' +
        '<div class="panel-heading">' +
          '<div class="login-title-row"><h2 id="login-options" tabindex="-1">ログイン</h2><span class="recipient-hint">共有リンクの閲覧には不要です</span></div>' +
          '<p id="login-purpose">クラウドで手順書を編集・保存・共有・書き出しできます。</p>' +
          '<p id="login-heading" tabindex="-1" role="status" aria-atomic="true">' + (productOnlyLogin ? productAuthInstruction(configuredAuthProviders?.providers) : passwordAuthInstruction(initialProviderLinks)) + '</p>' +
        '</div>' +
        '<div id="product-auth-buttons" class="product-auth-buttons" aria-live="polite">' + initialProviderLinks + '</div>' +
        '<div id="login-message" class="error-box' + (message ? ' show' : '') + '" role="alert" aria-live="assertive" aria-atomic="true" tabindex="-1">' + escapeHtml(message) + '</div>' +
        '<form id="login-form" class="form" novalidate' + (productOnlyLogin ? ' hidden aria-hidden="true"' : '') + '>' +
          '<div class="field">' +
            '<label for="email">メールアドレス</label>' +
            '<input id="email" name="email" type="email" autocomplete="email" maxlength="254" required>' +
          '</div>' +
          '<div class="field">' +
            '<label for="password">パスワード</label>' +
            '<input id="password" name="password" type="password" autocomplete="current-password" required>' +
          '</div>' +
          '<button class="primary-button" type="submit">ログイン</button>' +
        '</form>' +
        '<section class="link-recipient" aria-labelledby="recipient-title">' +
          '<h2 id="recipient-title"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 15 6-6m-4-2 3-3a4.95 4.95 0 1 1 7 7l-3 3M6 10l-3 3a4.95 4.95 0 1 0 7 7l3-3"/></svg>共有リンクを受け取った方へ</h2>' +
          '<p>閲覧にログインは不要です。届いたリンクを開き、共有元から受け取ったパスコードを入力してください。</p>' +
        '</section>' +
      '</div>' +
    '</section>';

  document.getElementById("login-jump").addEventListener("click", (event) => {
    event.preventDefault();
    const heading = document.getElementById("login-options");
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start" });
  });
  document.getElementById("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    clearBox("login-message");
    const button = event.currentTarget.querySelector("button");
    const validationMessage = validateLoginForm(event.currentTarget);
    updateLoginFieldErrors(event.currentTarget, validationMessage);
    if (validationMessage) {
      setBox("login-message", validationMessage, "error");
      return;
    }
    button.disabled = true;
    button.textContent = "ログイン中";
    event.currentTarget.setAttribute("aria-busy", "true");
    try {
      const form = new FormData(event.currentTarget);
      await loginWithAuthenticationLock({
        method: "POST",
        body: JSON.stringify({
          email: form.get("email"),
          password: form.get("password")
        })
      });
      await loadSession({ focusId: "workspace-heading" });
    } catch (error) {
      setBox("login-message", error.message, "error");
    } finally {
      button.disabled = false;
      button.textContent = "ログイン";
      event.currentTarget.removeAttribute("aria-busy");
    }
  });
  let providerRequestSequence = 0;
  let providerLoadFailed = false;
  const returningFromEditor = new URLSearchParams(window.location.search).get("return") === "/onboarding/continue";
  const canFocusLogin = () => {
    // A late provider response must not pull focus away from the guest guide.
    // On stacked layouts a focus jump also scrolls the entire guest entry away.
    if (document.activeElement && document.activeElement !== document.body) return false;
    return providerLoadFailed || returningFromEditor || !window.matchMedia?.("(max-width: 900px)").matches;
  };
  const renderProviderLoadFailure = () => {
    const buttons = document.getElementById("product-auth-buttons");
    if (!buttons) return;
    buttons.innerHTML = '<button id="product-auth-retry" class="secondary-button" type="button" aria-describedby="login-heading">ログイン方法をもう一度読み込む</button>';
    const heading = document.getElementById("login-heading");
    heading.setAttribute("data-error", "");
    heading.textContent = "ログイン方法を読み込めませんでした。";
    const retry = document.getElementById("product-auth-retry");
    if (canFocusLogin()) retry.focus();
    providerLoadFailed = true;
    retry.addEventListener("click", () => {
      retry.disabled = true;
      heading.removeAttribute("data-error");
      heading.textContent = "ログイン方法を読み込んでいます。";
      void loadProviderConfig();
    });
  };
  const loadProviderConfig = async () => {
    const requestSequence = ++providerRequestSequence;
    try {
      const response = await fetch("/api/auth/providers", { credentials: "same-origin", cache: "no-store" });
      const payload = response.ok ? await response.json() : null;
      if (currentLoginRender !== loginRenderSequence || requestSequence !== providerRequestSequence) return;
      const providers = payload?.providers;
      const buttons = document.getElementById("product-auth-buttons");
      const heading = document.getElementById("login-heading");
      if (!buttons) return;
      if (!providers || typeof payload?.password !== "boolean") {
        renderProviderLoadFailure();
        return;
      }
      configuredAuthProviders = payload;
      const links = renderProductAuthLinks(providers, payload.password === true);
      buttons.innerHTML = links;
      const focusLogin = canFocusLogin();
      const retrying = providerLoadFailed;
      providerLoadFailed = false;
      if (payload.password === false) {
        productAuthSessionSeen = true;
        const form = document.getElementById("login-form");
        if (form) { form.hidden = true; form.setAttribute("aria-hidden", "true"); }
        if (heading) heading.textContent = productAuthInstruction(providers);
        if (focusLogin) (buttons.querySelector("a") || (retrying ? heading : null))?.focus();
      } else {
        const form = document.getElementById("login-form");
        const wasHidden = form?.hidden !== false;
        if (form) { form.hidden = false; form.removeAttribute("aria-hidden"); }
        if (heading) heading.textContent = passwordAuthInstruction(links);
        if ((wasHidden || retrying) && focusLogin) document.getElementById("email")?.focus?.();
      }
    } catch {
      if (currentLoginRender !== loginRenderSequence || requestSequence !== providerRequestSequence) return;
      renderProviderLoadFailure();
    }
  };
  setTimeout(() => { void loadProviderConfig(); }, 0);
  for (const field of [document.getElementById("email"), document.getElementById("password")]) {
    field.addEventListener("input", () => clearLoginFieldError(field));
  }
  if (message) {
    document.getElementById("login-message").focus();
  } else if (!productOnlyLogin && canFocusLogin()) {
    document.getElementById("email").focus();
  }
}

function renderAccessReauthentication() {
  app.innerHTML =
    '<section id="screen-content" class="boot access-reauthentication" role="alert" aria-live="assertive" tabindex="-1">' +
      '<div class="logo-mark" aria-hidden="true"><span>め</span></div>' +
      '<h1>再認証が必要です</h1>' +
      '<p>認証状態を確認できませんでした。ログインし直してから、もう一度お試しください。</p>' +
      '<a class="primary-button" href="/">ログインし直す</a>' +
    '</section>';
  document.getElementById("screen-content")?.focus();
}

function renderAccessLogoutComplete() {
  app.innerHTML =
    '<section id="screen-content" class="boot access-reauthentication" role="status" aria-live="polite" tabindex="-1">' +
      '<div class="logo-mark" aria-hidden="true"><span>め</span></div>' +
      '<h1>ログアウトしました</h1>' +
      '<p>もう一度利用するには、Cloudflare Accessで認証してください。</p>' +
      '<a class="primary-button" href="/">ログインし直す</a>' +
    '</section>';
  document.getElementById("screen-content")?.focus();
}

function renderAccessLogoutFailure(message) {
  renderLoadFailure("ログアウトを完了できませんでした", message, { requestAccessMode: true });
}

function renderLoadFailure(title, message, retryOptions = {}) {
  app.innerHTML =
    '<section id="screen-content" class="boot" role="alert" aria-live="assertive" tabindex="-1">' +
      '<div class="logo-mark" aria-hidden="true"><span>め</span></div>' +
      '<h1>' + escapeHtml(title) + '</h1>' +
      '<p>' + escapeHtml(message) + '</p>' +
      '<button id="retry-button" class="primary-button" type="button">もう一度読み込む</button>' +
    '</section>';
  const retryButton = document.getElementById("retry-button");
  retryButton.addEventListener("click", async () => {
    retryButton.disabled = true;
    retryButton.textContent = "読み込み中";
    retryButton.setAttribute("aria-busy", "true");
    await loadSession({ ...retryOptions, focusId: "workspace-heading" });
  });
  retryButton.focus();
}

function prepareWorkspaceMembersState(session, currentWorkspace) {
  if (!session.user?.id || !currentWorkspace) {
    workspaceMembersState = null;
    return false;
  }
  if (
    workspaceMembersState?.userId === session.user.id &&
    workspaceMembersState.workspaceId === currentWorkspace.id
  ) {
    return false;
  }
  workspaceMembersState = {
    userId: session.user.id,
    workspaceId: currentWorkspace.id,
    status: "idle",
    currentUserRole: null,
    members: [],
    message: "",
    addDraftRole: "",
    addDraftJoinCode: "",
    addJoinCodeError: ""
  };
  return true;
}

function validWorkspaceMembersPayload(payload, workspaceId) {
  const validRoles = new Set(["owner", "admin", "editor", "viewer"]);
  const validStatuses = new Set(["active", "invited", "removed"]);
  return payload?.workspaceId === workspaceId &&
    validRoles.has(payload.currentUserRole) &&
    Array.isArray(payload.members) &&
    payload.members.length <= 1000 &&
    new Set(payload.members.map((member) => member?.userId)).size === payload.members.length &&
    payload.members.every((member) =>
      member && workspaceIdPattern.test(member.userId) &&
      typeof member.displayName === "string" && member.displayName.trim() &&
      validRoles.has(member.role) && validStatuses.has(member.status) &&
      (member.joinedAt === null || (typeof member.joinedAt === "string" && !Number.isNaN(Date.parse(member.joinedAt))))
    );
}

function memberMessageHtml(state) {
  if (!state?.message) return '<div id="members-message" class="error-box" role="status" aria-live="polite" tabindex="-1"></div>';
  const className = state.messageKind === "error" ? "error-box show" :
    state.messageKind === "warning" ? "warning-box show" : "notice-box show";
  const role = state.messageKind === "error" ? "alert" : "status";
  return '<div id="members-message" class="' + className + '" role="' + role + '" aria-live="' + (state.messageKind === "error" ? "assertive" : "polite") + '" aria-atomic="true" tabindex="-1">' + escapeHtml(state.message) + '</div>';
}

function clearExpiredWorkspaceJoinCode() {
  if (!workspaceJoinCodeState.joinCode || !workspaceJoinCodeState.expiresAt) return false;
  if (Date.parse(workspaceJoinCodeState.expiresAt) > Date.now()) return false;
  workspaceJoinCodeState = {
    status: "expired",
    joinCode: "",
    expiresAt: "",
    message: "参加コードの有効期限が切れました。新しいコードを発行してください。"
  };
  if (workspaceJoinCodeExpiryTimer !== null) clearTimeout(workspaceJoinCodeExpiryTimer);
  workspaceJoinCodeExpiryTimer = null;
  return true;
}

function scheduleWorkspaceJoinCodeExpiry() {
  if (workspaceJoinCodeExpiryTimer !== null) clearTimeout(workspaceJoinCodeExpiryTimer);
  workspaceJoinCodeExpiryTimer = null;
  if (!workspaceJoinCodeState.joinCode || !workspaceJoinCodeState.expiresAt) return;
  const delay = Math.max(0, Date.parse(workspaceJoinCodeState.expiresAt) - Date.now());
  workspaceJoinCodeExpiryTimer = setTimeout(() => {
    workspaceJoinCodeExpiryTimer = null;
    if (clearExpiredWorkspaceJoinCode()) renderShell(currentSession, "", "notice", "join-code-message");
  }, delay);
}

function renderWorkspaceJoinCodeIssuer() {
  clearExpiredWorkspaceJoinCode();
  const state = workspaceJoinCodeState;
  const issuing = state.status === "issuing";
  const code = state.joinCode
    ? '<div class="notice-box show" role="status"><p><strong>参加コード</strong></p><p><code id="workspace-join-code">' + escapeHtml(state.joinCode) + '</code></p><p class="muted">有効期限：' + escapeHtml(new Date(state.expiresAt).toLocaleString("ja-JP")) + '</p><button id="copy-join-code-button" class="secondary-button compact-button" type="button">コードをコピー</button></div>'
    : '';
  const message = state.message
    ? '<div id="join-code-message" class="' + (state.status === "error" ? 'error-box show' : state.status === "expired" ? 'warning-box show' : 'notice-box show') + '" role="' + (state.status === "error" ? 'alert' : 'status') + '" aria-live="' + (state.status === "error" ? 'assertive' : 'polite') + '" aria-atomic="true" tabindex="-1">' + escapeHtml(state.message) + '</div>'
    : '<div id="join-code-message" class="notice-box" role="status" tabindex="-1"></div>';
  return '<section class="section join-code-section" aria-labelledby="join-code-heading" aria-describedby="join-code-warning"' + (issuing ? ' aria-busy="true"' : '') + '>' +
    '<div class="section-header"><div><h2 id="join-code-heading">自分の参加コード</h2><p class="muted">ワークスペースへ参加するときに発行します。コードは10分間・1回だけ有効です。</p></div></div>' +
    '<div id="join-code-warning" class="warning-box show"><strong>参加コードは秘密情報です。</strong>コードを受け取った管理者は、その管理者が管理する任意のワークスペースへ、あなたを選択した権限で1回追加できます。参加先を確認し、信頼できる管理者1人へ安全な1対1の方法で渡してください。グループチャットや共有チャンネルには送らないでください。</div>' +
    message + code +
    '<button id="issue-join-code-button" class="secondary-button" type="button"' + (issuing ? ' disabled' : '') + '>' + (issuing ? '発行中' : state.joinCode ? '新しいコードを発行' : '参加コードを発行') + '</button>' +
    (state.joinCode ? '<p class="muted">新しく発行すると、現在のコードは無効になります。</p>' : '') +
  '</section>';
}

function workspaceMemberRows(state) {
  const canManage = state.currentUserRole === "owner" || state.currentUserRole === "admin";
  const saving = state.status === "saving";
  const handoff = canManage && usesD1ManualSurface() && !manualMigrationInProgress() ? ' aria-describedby="member-handoff-note"' : '';
  return state.members.map((member) => {
    const stopControl = member.userId === currentSession?.user?.id
      ? '<span class="muted">自分自身の利用停止はできません</span>'
      : '<button id="member-stop-' + escapeHtml(member.userId) + '" class="danger-button compact-button" type="button"' + handoff + (saving ? ' disabled' : '') + '><span class="visually-hidden">' + escapeHtml(member.displayName) + 'さんの</span>利用を停止</button>';
    const roleControl = canManage && member.role !== "owner" && member.status === "active"
      ? '<div class="member-actions">' +
          '<label class="visually-hidden" for="member-role-' + escapeHtml(member.userId) + '">' + escapeHtml(member.displayName) + 'さんの権限</label>' +
          '<select id="member-role-' + escapeHtml(member.userId) + '" class="inline-select" aria-describedby="member-role-help"' + (saving ? ' disabled' : '') + '>' +
            ['admin', 'editor', 'viewer'].map((role) =>
              '<option value="' + role + '"' + (member.role === role ? ' selected' : '') + '>' + escapeHtml(workspaceRoleLabels[role]) + '</option>'
            ).join('') +
          '</select>' +
          '<button id="member-save-' + escapeHtml(member.userId) + '" class="secondary-button compact-button" type="button"' + handoff + (saving ? ' disabled' : '') + '><span class="visually-hidden">' + escapeHtml(member.displayName) + 'さんの</span>権限を保存</button>' +
          stopControl +
          (state.currentUserRole === "owner" && member.userId !== currentSession?.user?.id
            ? '<button id="member-transfer-' + escapeHtml(member.userId) + '" class="secondary-button compact-button" type="button"' + handoff + (saving ? ' disabled' : '') + '><span class="visually-hidden">' + escapeHtml(member.displayName) + 'さんへ</span>管理責任者に移管</button>' : '') +
        '</div>'
      : '<span class="muted">' + (member.role === "owner" ? (state.currentUserRole === "owner" ? '移管先のメンバー行から「管理責任者に移管」を選択してください' : '管理責任者本人が移管できます') : '変更できません') + '</span>';
    return '<tr role="row">' +
      '<td role="cell"><div class="workspace-name">' + escapeHtml(member.displayName) + '</div>' +
        (member.userId === currentSession?.user?.id ? '<span class="muted">あなた</span>' : '') + '</td>' +
      '<td role="cell"><span class="badge">' + escapeHtml(workspaceRoleLabels[member.role] || "権限不明") + '</span></td>' +
      '<td role="cell"><span class="badge">' + escapeHtml(workspaceMemberStatusLabels[member.status] || "状態不明") + '</span></td>' +
      '<td role="cell">' + roleControl + '</td>' +
    '</tr>';
  }).join('');
}

function renderWorkspaceMembers(currentWorkspace) {
  if (memberMigrationInProgress()) {
    return '<section class="section members-section" aria-labelledby="members-heading">' +
      '<div class="section-header"><h2 id="members-heading" tabindex="-1">メンバー管理</h2></div>' +
      '<div class="warning-box show" role="status" aria-live="polite">メンバー管理は移行中のため、現在は利用できません。</div>' +
    '</section>';
  }
  if (!currentWorkspace || !workspaceMembersState) {
    return '<section class="section members-section" aria-labelledby="members-heading">' +
      '<div class="section-header"><h2 id="members-heading" tabindex="-1">メンバー管理</h2></div>' +
      '<div class="empty">利用中のワークスペースを選択するとメンバーを確認できます。</div>' +
    '</section>';
  }
  const state = workspaceMembersState;
  if (state.status === "idle") {
    return '<section class="section members-section members-idle" aria-labelledby="members-heading">' +
      '<div class="section-header"><div><h2 id="members-heading" tabindex="-1">メンバー管理</h2><p class="muted">' + workspaceMemberTarget(currentWorkspace) + '</p></div></div>' +
      (usesD1ManualSurface() ? '' : '<p>所属メンバーと権限を確認します。</p>') +
      '<button id="members-reload-button" class="secondary-button" type="button">メンバー一覧を表示</button>' +
    '</section>';
  }
  if (state.status === "loading") {
    return '<section class="section members-section" aria-labelledby="members-heading" aria-busy="true">' +
      '<div class="section-header"><h2 id="members-heading" tabindex="-1">メンバー管理</h2></div>' +
      '<div id="members-loading-status" class="empty" role="status" aria-live="polite" aria-atomic="true" tabindex="-1">メンバーを読み込んでいます。</div>' +
    '</section>';
  }
  if (state.status === "error") {
    return '<section class="section members-section" aria-labelledby="members-heading">' +
      '<div class="section-header"><h2 id="members-heading" tabindex="-1">メンバー管理</h2></div>' +
      memberMessageHtml(state) +
      '<button id="members-reload-button" class="secondary-button" type="button">もう一度読み込む</button>' +
    '</section>';
  }
  const canManage = state.currentUserRole === "owner" || state.currentUserRole === "admin";
  const saving = state.status === "saving";
  const rows = workspaceMemberRows(state);
  const addDraftJoinCode = escapeHtml(state.addDraftJoinCode || "");
  const addJoinCodeError = state.addJoinCodeError || "";
  const roleHelp = '<p id="member-role-help" class="muted permission-note">管理者：メンバー管理と設定ができます。編集者：手順書を作成・編集できます。閲覧者：手順書の閲覧だけができます。</p>';
  const handoff = canManage && usesD1ManualSurface() && !manualMigrationInProgress()
    ? '<div class="member-handoff"><strong>担当者を変更する前に</strong>' +
      '<p id="member-handoff-note">引き継ぐリンクの控え番号を後任に渡し、不要な共有を停止して、停止の完了を確認してください。権限を戻すと、停止していないリンクが再び使える場合があります。</p>' +
      '<p>担当交代後も受講者が開けるか確認してください。発行者の権限変更で開けなくなった場合は、配布元に再発行を依頼します。</p>' +
      '<p>発行時の題名や番号で見分けられないときは、リンクを発行した人か管理できる人に停止を依頼してください。</p>' +
      '<button type="button" class="secondary-button" id="member-shares">配布リンクを確認・停止</button>' +
      (state.currentUserRole === "owner" ? '<p>移管後も、元の管理責任者は管理者として残ります。退任時は新しい管理責任者に利用停止を依頼してください。</p>' : '') +
      '</div>'
    : '';
  return '<section class="section members-section" aria-labelledby="members-heading"' + (saving ? ' aria-busy="true"' : '') + '>' +
    '<div class="section-header"><div><h2 id="members-heading" tabindex="-1">メンバー管理</h2><p class="muted">' + workspaceMemberTarget(currentWorkspace) + '</p></div>' +
      '<div class="member-header-actions"><span class="badge">' + state.members.length + '件</span><button id="members-reload-button" class="secondary-button compact-button" type="button"' + (saving ? ' disabled' : '') + '>一覧を更新</button></div></div>' +
    memberMessageHtml(state) +
    (canManage ? roleHelp + handoff : '') +
    (state.members.length
      ? '<div class="table-scroll" role="region" tabindex="0" aria-label="ワークスペースメンバー一覧"><table class="table" role="table"><caption class="visually-hidden">ワークスペースメンバー一覧</caption><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">名前</th><th role="columnheader" scope="col">権限</th><th role="columnheader" scope="col">状態</th><th role="columnheader" scope="col">操作</th></tr></thead><tbody role="rowgroup">' + rows + '</tbody></table></div>'
      : '<div class="empty">メンバーがいません。</div>') +
    (canManage
      ? '<form id="member-add-form" class="member-add-form" novalidate>' +
          '<h3>参加コードでメンバーを追加</h3>' +
          '<p class="muted">追加する本人が発行した10分間有効の参加コードを入力してください。コードは成功時に1回だけ使用されます。</p>' +
          (usesD1ManualSurface() && !manualMigrationInProgress() ? '<p id="member-add-access" class="muted">閲覧者も、ここに保存した原稿を読めます。確定した版だけを渡す場合は、手順書の「共有設定」を使ってください。</p>' : '') +
          '<div class="member-add-grid">' +
            '<div class="field"><label for="member-join-code">参加コード</label><input id="member-join-code" name="memberJoinCode" type="text" autocomplete="off" spellcheck="false" data-max-normalized-length="47" required value="' + addDraftJoinCode + '"' + (addJoinCodeError ? ' aria-invalid="true" aria-describedby="member-join-code-error"' : '') + (saving ? ' disabled' : '') + '><span id="member-join-code-error" class="field-error" role="alert" aria-live="assertive" aria-atomic="true"' + (addJoinCodeError ? '' : ' hidden') + '>' + escapeHtml(addJoinCodeError) + '</span></div>' +
            '<div class="field"><label for="member-role">権限</label><select id="member-role" name="memberRole" required autocomplete="off" aria-describedby="member-role-help' + (usesD1ManualSurface() && !manualMigrationInProgress() ? ' member-add-access' : '') + '"' + (saving ? ' disabled' : '') + '>' +
              '<option value="" disabled' + (!memberJoinRoles.includes(state.addDraftRole) ? ' selected' : '') + '>権限を選択</option>' +
              memberJoinRoles.map(role => '<option value="' + role + '"' + (role === state.addDraftRole ? ' selected' : '') + '>' + workspaceRoleLabels[role] + '</option>').join('') +
            '</select></div>' +
            '<button id="member-add-submit" class="primary-button" type="submit"' + (saving ? ' disabled' : '') + '>' + (saving ? '保存中' : memberAddLabel(state.addDraftRole)) + '</button>' +
          '</div>' +
        '</form>'
      : '<p class="muted permission-note">現在の権限は「' + escapeHtml(workspaceRoleLabels[state.currentUserRole]) + '」です。メンバーの変更は管理責任者または管理者へ依頼してください。</p>') +
  '</section>';
}

async function loadWorkspaceMembers(workspaceId, options = {}) {
  const userId = currentSession?.user?.id;
  if (!userId || currentWorkspaceSelection?.workspaceId !== workspaceId) return;
  const requestGeneration = sessionGeneration;
  const requestSequence = ++workspaceMemberRequestSequence;
  // Keep unsubmitted fields together only for the same account and workspace.
  const sameScope = workspaceMembersState?.userId === userId && workspaceMembersState.workspaceId === workspaceId;
  const fields = sameScope ? {
    addDraftRole: workspaceMembersState.addDraftRole || "",
    addDraftJoinCode: workspaceMembersState.addDraftJoinCode || "",
    addJoinCodeError: workspaceMembersState.addJoinCodeError || ""
  } : {};
  workspaceMembersState = {
    userId,
    workspaceId,
    status: "loading",
    currentUserRole: sameScope && !options.refreshRole ? workspaceMembersState.currentUserRole : null,
    members: sameScope && !options.refreshRole ? workspaceMembersState.members : [],
    message: "",
    ...fields
  };
  if (!options.alreadyRendered) renderPreservingWorkspaceDraft("", "notice", options.refreshRole ? "reload-button" : "members-loading-status");
  try {
    const payload = await requestJson("/api/workspaces/" + encodeURIComponent(workspaceId) + "/members");
    if (
      requestGeneration !== sessionGeneration || requestSequence !== workspaceMemberRequestSequence ||
      currentSession?.user?.id !== userId || currentWorkspaceSelection?.workspaceId !== workspaceId
    ) return;
    if (!validWorkspaceMembersPayload(payload, workspaceId)) {
      throw new AppRequestError("メンバー一覧を確認できませんでした。時間をおいて、もう一度お試しください。", 502, "WORKSPACE_MEMBERS_RESPONSE_INVALID");
    }
    workspaceMembersState = {
      userId,
      workspaceId,
      status: "loaded",
      currentUserRole: payload.currentUserRole,
      members: payload.members,
      message: options.message || "",
      messageKind: options.messageKind || "notice",
      ...(payload.currentUserRole === "owner" || payload.currentUserRole === "admin" ? fields : {})
    };
    if (
      pendingWorkspaceMemberMutation?.userId === userId &&
      pendingWorkspaceMemberMutation.workspaceId === workspaceId
    ) {
      pendingWorkspaceMemberMutation = null;
    }
    renderPreservingWorkspaceDraft(options.notice || "", "notice", options.focusId || null);
  } catch (error) {
    if (requestGeneration !== sessionGeneration || requestSequence !== workspaceMemberRequestSequence ||
        currentSession?.user?.id !== userId || currentWorkspaceSelection?.workspaceId !== workspaceId) return;
    if (isAccessReauthenticationError(error)) {
      replaceCurrentSession(null);
      renderAccessReauthentication();
      return;
    }
    if (isTerminalSessionError(error)) {
      await loadSession();
      return;
    }
    if (isTerminalAccessAuthorizationError(error)) {
      await loadSession();
      return;
    }
    const preserveKnownRole = error.status === 0 || error.status === 429 || error.status >= 500;
    workspaceMembersState = {
      userId,
      workspaceId,
      status: "error",
      currentUserRole: preserveKnownRole ? workspaceMembersState?.currentUserRole || null : null,
      members: [],
      message: error.status === 404
        ? "ワークスペースへの所属を確認できませんでした。一覧を更新してください。"
        : error.message,
      messageKind: "error",
      ...(preserveKnownRole ? fields : {})
    };
    renderPreservingWorkspaceDraft("", "notice", "members-message");
  }
}

async function addWorkspaceMember(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const workspaceId = workspaceMembersState?.workspaceId;
  if (form.isConnected === false || workspaceMembersState?.status !== "loaded" ||
      currentSession?.user?.id !== workspaceMembersState.userId || currentWorkspaceSelection?.workspaceId !== workspaceId ||
      !["owner", "admin"].includes(workspaceMembersState.currentUserRole)) return;
  const joinCodeField = form.elements.memberJoinCode;
  const roleField = form.elements.memberRole;
  const role = memberJoinRoles.includes(roleField?.value) ? roleField.value : "";
  workspaceMembersState.addDraftRole = role;
  const joinCode = String(joinCodeField?.value || "").trim();
  workspaceMembersState.addDraftJoinCode = String(joinCodeField?.value || "");
  if (!/^mmj_[A-Za-z0-9_-]{43}$/.test(joinCode)) {
    workspaceMembersState.addJoinCodeError = "参加コードの形式を確認してください。";
    workspaceMembersState.message = "入力内容を確認してください。";
    workspaceMembersState.messageKind = "error";
    renderShell(currentSession, "", "notice", "member-join-code");
    return;
  }
  workspaceMembersState.addJoinCodeError = "";
  if (!role) {
    roleField?.setCustomValidity?.("追加するメンバーの権限を選んでください。");
    roleField?.focus?.();
    roleField?.reportValidity?.();
    return;
  }
  if (role === "admin" && !confirm("管理者はメンバーの追加・権限変更・利用停止を行えます。この権限で追加しますか？")) return;
  // A join code is a bearer secret. Remove it from the DOM/state before any
  // network result, including ambiguous or failed redemption.
  workspaceMembersState.addDraftJoinCode = "";
  workspaceMembersState.addDraftRole = "";
  await changeWorkspaceMember(
    workspaceId,
    "/api/workspaces/" + encodeURIComponent(workspaceId) + "/members",
    { method: "POST", body: JSON.stringify({ joinCode, role }) },
    "メンバーを追加しました。"
  );
}

function clearWorkspaceMemberJoinCodeError(field) {
  if (!workspaceMembersState) return;
  workspaceMembersState.addDraftJoinCode = String(field?.value || "");
  workspaceMembersState.addJoinCodeError = "";
  field?.removeAttribute?.("aria-invalid");
  field?.removeAttribute?.("aria-describedby");
  const error = document.getElementById("member-join-code-error");
  if (error) {
    error.textContent = "";
    error.hidden = true;
  }
}

function limitWorkspaceMemberJoinCodeLength(field) {
  const rawValue = String(field?.value || "");
  const normalizedValue = rawValue.trim();
  if (normalizedValue.length <= 47) return false;
  const leadingWhitespace = rawValue.match(/^\\s*/u)?.[0] || "";
  const trailingWhitespace = rawValue.match(/\\s*$/u)?.[0] || "";
  field.value = leadingWhitespace + normalizedValue.slice(0, 47) + trailingWhitespace;
  if (workspaceMembersState) {
    workspaceMembersState.addDraftJoinCode = field.value;
    workspaceMembersState.addJoinCodeError = "参加コードは47文字以内で入力してください。";
  }
  field.setAttribute?.("aria-invalid", "true");
  field.setAttribute?.("aria-describedby", "member-join-code-error");
  const error = document.getElementById("member-join-code-error");
  if (error) {
    error.textContent = "参加コードは47文字以内で入力してください。";
    error.hidden = false;
    error.setAttribute?.("role", "alert");
    error.setAttribute?.("aria-live", "assertive");
    error.setAttribute?.("aria-atomic", "true");
  }
  return true;
}

async function finalizeWorkspaceJoinCodeIssuance(issuance) {
  if (
    pendingWorkspaceJoinCodeIssuance !== issuance ||
    issuance.authReconciled !== true ||
    currentSession?.user?.id !== issuance.userId
  ) {
    if (pendingWorkspaceJoinCodeIssuance !== issuance) issuance.payload = null;
    return;
  }
  pendingWorkspaceJoinCodeIssuance = null;
  if (issuance.error) {
    if (isTerminalSessionError(issuance.error)) {
      workspaceJoinCodeState = { status: "idle", joinCode: "", expiresAt: "", message: "" };
      await loadSession();
      return;
    }
    workspaceJoinCodeState = { status: "error", joinCode: "", expiresAt: "", message: issuance.error.message };
    renderShell(currentSession, "", "notice", "join-code-message");
    return;
  }
  const payload = issuance.payload;
  issuance.payload = null;
  if (
    !payload || typeof payload.joinCode !== "string" || !/^mmj_[A-Za-z0-9_-]{43}$/.test(payload.joinCode) ||
    typeof payload.expiresAt !== "string" || Number.isNaN(Date.parse(payload.expiresAt))
  ) {
    workspaceJoinCodeState = {
      status: "error",
      joinCode: "",
      expiresAt: "",
      message: "参加コードを確認できませんでした。もう一度発行すると、以前のコードは無効になります。"
    };
    renderShell(currentSession, "", "notice", "join-code-message");
    return;
  }
  workspaceJoinCodeState = {
    status: "ready",
    joinCode: payload.joinCode,
    expiresAt: payload.expiresAt,
    message: "参加コードを発行しました。参加したいワークスペースの信頼できる管理者へ、1対1で渡してください。"
  };
  scheduleWorkspaceJoinCodeExpiry();
  renderShell(currentSession, "", "notice", "join-code-message");
}

async function issueWorkspaceJoinCode() {
  if (workspaceJoinCodeState.status === "issuing") return;
  if (
    workspaceJoinCodeState.joinCode &&
    !confirm("新しい参加コードを発行すると、現在のコードはすぐに無効になります。新しく発行しますか？")
  ) return;
  const userId = currentSession?.user?.id;
  if (!userId) return;
  const issuance = { userId, settled: false, authReconciled: true, payload: null, error: null };
  pendingWorkspaceJoinCodeIssuance = issuance;
  if (workspaceJoinCodeExpiryTimer !== null) clearTimeout(workspaceJoinCodeExpiryTimer);
  workspaceJoinCodeExpiryTimer = null;
  workspaceJoinCodeState = { status: "issuing", joinCode: "", expiresAt: "", message: "参加コードを発行しています。" };
  renderShell(currentSession, "", "notice", "join-code-message");
  try {
    issuance.payload = await requestJson("/api/member-join-code", { method: "POST", body: "{}" });
  } catch (error) {
    issuance.error = error;
  }
  issuance.settled = true;
  await finalizeWorkspaceJoinCodeIssuance(issuance);
}

async function copyWorkspaceJoinCode() {
  if (clearExpiredWorkspaceJoinCode()) {
    renderShell(currentSession, "", "notice", "join-code-message");
    return;
  }
  const joinCode = workspaceJoinCodeState.joinCode;
  if (!joinCode) return;
  try {
    await navigator.clipboard.writeText(joinCode);
    workspaceJoinCodeState.message = "参加コードをコピーしました。";
    renderShell(currentSession, "", "notice", "join-code-message");
  } catch {
    workspaceJoinCodeState.message = "コピーできませんでした。表示中のコードを選択してコピーしてください。";
    workspaceJoinCodeState.status = "error";
    renderShell(currentSession, "", "notice", "join-code-message");
  }
}

async function updateWorkspaceMemberFromUi(userId, stop) {
  const workspaceId = workspaceMembersState?.workspaceId;
  const member = workspaceMembersState?.members.find((item) => item.userId === userId);
  if (!workspaceId || !member || member.role === "owner" || member.status !== "active") return;
  if (stop && member.userId === currentSession?.user?.id) {
    workspaceMembersState.message = "自分自身の利用は停止できません。管理責任者または別の管理者へ依頼してください。";
    workspaceMembersState.messageKind = "error";
    renderShell(currentSession, "", "notice", "members-message");
    return;
  }
  const roleField = document.getElementById("member-role-" + userId);
  const role = stop ? member.role : roleField?.value;
  if (stop && !confirm("「" + member.displayName + "」さんの利用を停止します。停止後は一覧から表示されなくなります。よろしいですか？")) return;
  if (!stop && member.role !== "admin" && role === "admin" && !confirm("「" + member.displayName + "」さんを管理者に変更します。管理者はメンバーの追加・権限変更・利用停止を行えます。よろしいですか？")) return;
  await changeWorkspaceMember(
    workspaceId,
    "/api/workspaces/" + encodeURIComponent(workspaceId) + "/members/" + encodeURIComponent(userId),
    { method: "PATCH", body: JSON.stringify({ role, status: stop ? "removed" : "active" }) },
    stop ? "メンバーの利用を停止しました。" : "メンバーの権限を変更しました。"
  );
}

async function transferWorkspaceOwnershipFromUi(userId) {
  const state = workspaceMembersState;
  const member = state?.members.find((item) => item.userId === userId);
  if (!state?.workspaceId || state.status === "saving" || state.currentUserRole !== "owner"
    || !member || member.status !== "active" || member.role === "owner"
    || member.userId === currentSession?.user?.id) return;
  if (!confirm("「" + member.displayName + "」さんに管理責任者を移管します。対象が管理責任者になり、自分は管理者になります。移管後は自分で再移管できません。Personal Workspaceは移管できません。よろしいですか？")) return;
  await changeWorkspaceMember(
    state.workspaceId,
    "/api/workspaces/" + encodeURIComponent(state.workspaceId) + "/owner-transfer",
    { method: "POST", body: JSON.stringify({ targetUserId: userId }) },
    "管理責任者を移管しました。あなたの権限は管理者になりました。"
  );
}

async function reconcilePendingWorkspaceMemberMutation(mutation) {
  if (
    pendingWorkspaceMemberMutation !== mutation ||
    mutation.authReconciled !== true ||
    mutation.reconciling === true ||
    currentSession?.user?.id !== mutation.userId ||
    !(currentSession.workspaces || []).some((workspace) =>
      workspace.id === mutation.workspaceId && workspace.status === "active"
    )
  ) return;
  mutation.reconciling = true;
  currentWorkspaceSelection = { userId: mutation.userId, workspaceId: mutation.workspaceId };
  try {
    await loadWorkspaceMembers(mutation.workspaceId, {
      message: "認証状態が更新されたため、変更結果を最新の一覧で確認しました。",
      messageKind: "warning",
      focusId: "members-message"
    });
  } finally {
    mutation.reconciling = false;
  }
}

async function changeWorkspaceMember(workspaceId, path, requestOptions, successMessage) {
  const userId = currentSession?.user?.id;
  const requestGeneration = sessionGeneration;
  const previous = workspaceMembersState;
  if (!workspaceId || !userId || previous?.status === "saving") return;
  const mutation = { userId, workspaceId, settled: false, authReconciled: true, reconciling: false };
  pendingWorkspaceMemberMutation = mutation;
  workspaceMembersState = { ...previous, status: "saving", message: "保存しています。", messageKind: "notice" };
  renderShell(currentSession, "", "notice", "members-message");
  try {
    await requestJson(path, requestOptions);
    mutation.settled = true;
    if (pendingWorkspaceMemberMutation !== mutation) return;
    if (requestGeneration !== sessionGeneration || currentSession?.user?.id !== userId) {
      await reconcilePendingWorkspaceMemberMutation(mutation);
      return;
    }
    await loadWorkspaceMembers(workspaceId, { message: successMessage, focusId: "members-message" });
  } catch (error) {
    mutation.settled = true;
    if (pendingWorkspaceMemberMutation !== mutation) return;
    if (requestGeneration !== sessionGeneration) {
      await reconcilePendingWorkspaceMemberMutation(mutation);
      return;
    }
    if (isTerminalSessionError(error)) {
      await loadSession();
      return;
    }
    if (isTerminalAccessAuthorizationError(error)) {
      await loadSession();
      return;
    }
    if (
      error.code === "OWNER_TRANSFER_UNAVAILABLE" ||
      error.code === "OWNER_TRANSFER_CONFLICT" ||
      error.code === "MEMBER_CHANGE_RESULT_UNKNOWN" ||
      error.code === "NETWORK_ERROR" ||
      error.code === "INVALID_RESPONSE"
    ) {
      await loadWorkspaceMembers(workspaceId, {
        message: "変更結果を一覧で確認してください。",
        messageKind: "warning",
        focusId: "members-message"
      });
      return;
    }
    const accessRejected = error.status === 403 || error.status === 404;
    workspaceMembersState = accessRejected
      ? {
          ...previous,
          status: "error",
          currentUserRole: null,
          members: [],
          addDraftRole: "",
          addDraftJoinCode: "",
          addJoinCodeError: "",
          message: error.message,
          messageKind: "error"
        }
      : {
          ...previous,
          status: "loaded",
          message: error.message,
          messageKind: "error"
        };
    pendingWorkspaceMemberMutation = null;
    renderShell(currentSession, "", "notice", "members-message");
  }
}



function manualDetailFormKey(form) {
  if (!form) return "";
  if (form.id === "manual-draft-form") return "draft";
  if (form.id === "manual-step-add-form") return "new-step";
  if (form.classList.contains("manual-step-form") && form.dataset.stepId) return "step:" + form.dataset.stepId;
  return "";
}

function manualDetailBaselineValue(key, name) {
  const detail = manualDetailState.value;
  if (!detail) return "";
  if (key === "draft") {
    if (name === "title") return String(detail.draft?.title || "");
    if (name === "description") return String(detail.draft?.description || "");
    return "";
  }
  if (key === "new-step") {
    if (name === "type") return "action";
    if (name === "actionType") return "click";
    return "";
  }
  if (!key.startsWith("step:")) return "";
  const step = (detail.steps || []).find((item) => item.id === key.slice(5));
  if (!step) return "";
  const values = {
    type: step.type,
    title: step.title,
    actionType: step.actionType,
    targetText: step.targetText,
    instruction: step.instruction,
    url: step.url
  };
  return String(values[name] ?? "");
}

function captureManualDetailDrafts(excludedKeys = []) {
  const excluded = new Set(excludedKeys);
  const drafts = {};
  const forms = document.querySelectorAll("#manual-draft-form, #manual-step-add-form, .manual-step-form");
  for (const form of forms) {
    const key = manualDetailFormKey(form);
    if (!key || excluded.has(key)) continue;
    const changed = {};
    for (const field of form.querySelectorAll("input[name], select[name], textarea[name]")) {
      const value = String(field.value ?? "");
      if (value !== manualDetailBaselineValue(key, field.name)) changed[field.name] = value;
    }
    if (Object.keys(changed).length > 0) {
      drafts[key] = {
        values: changed,
        stepUpdatedAt: key.startsWith("step:") ? String(form.dataset.stepUpdatedAt || "") : "",
        draftUpdatedAt: key === "draft" ? String(form.dataset.draftUpdatedAt || "") : ""
      };
    }
  }
  return drafts;
}

function findManualDetailForm(key) {
  if (key === "draft") return document.getElementById("manual-draft-form");
  if (key === "new-step") return document.getElementById("manual-step-add-form");
  if (!key.startsWith("step:")) return null;
  const stepId = key.slice(5);
  return [...document.querySelectorAll(".manual-step-form")].find((form) => form.dataset.stepId === stepId) || null;
}

function restoreManualDetailDrafts(drafts) {
  if (!drafts || typeof drafts !== "object") return;
  for (const [key, draft] of Object.entries(drafts)) {
    const form = findManualDetailForm(key);
    if (!form) continue;
    const values = draft && typeof draft === "object" && "values" in draft ? draft.values : draft;
    const stepUpdatedAt = draft && typeof draft === "object" && "stepUpdatedAt" in draft
      ? String(draft.stepUpdatedAt || "")
      : "";
    const draftUpdatedAt = draft && typeof draft === "object" && "draftUpdatedAt" in draft
      ? String(draft.draftUpdatedAt || "")
      : "";
    if (key.startsWith("step:") && stepUpdatedAt) form.dataset.stepUpdatedAt = stepUpdatedAt;
    if (key === "draft" && draftUpdatedAt) form.dataset.draftUpdatedAt = draftUpdatedAt;
    for (const [name, value] of Object.entries(values || {})) {
      const field = form.elements.namedItem(name);
      if (field && typeof field.value !== "undefined") field.value = value;
    }
  }
}

function setManualMutationBusyState(isBusy, messageId = "", message = "") {
  manualMutationInFlight = isBusy;
  const screen = document.getElementById("screen-content");
  if (isBusy) screen?.setAttribute("aria-busy", "true");
  else screen?.removeAttribute("aria-busy");
  const forms = document.querySelectorAll("#manual-create-form, #manual-draft-form, #manual-step-add-form, .manual-step-form");
  for (const form of forms) {
    for (const control of form.querySelectorAll("button, input, select, textarea")) {
      if (isBusy) {
        if (!control.hasAttribute("data-manual-disabled-before")) {
          control.setAttribute("data-manual-disabled-before", control.disabled ? "true" : "false");
        }
        control.disabled = true;
      } else if (control.hasAttribute("data-manual-disabled-before")) {
        control.disabled = control.getAttribute("data-manual-disabled-before") === "true";
        control.removeAttribute("data-manual-disabled-before");
      }
    }
  }
  for (const control of document.querySelectorAll("#manual-publish-button, #manual-create-draft-button, #manual-archive-button, #manual-restore-button, #manual-reading-preview-button")) {
    if (isBusy) {
      if (!control.hasAttribute("data-manual-disabled-before")) {
        control.setAttribute("data-manual-disabled-before", control.disabled ? "true" : "false");
      }
      control.disabled = true;
    } else if (control.hasAttribute("data-manual-disabled-before")) {
      control.disabled = control.getAttribute("data-manual-disabled-before") === "true";
      control.removeAttribute("data-manual-disabled-before");
    }
  }
  if (!isBusy) {
    for (const control of document.querySelectorAll('[data-manual-busy-rendered="true"]')) {
      control.disabled = false;
      control.removeAttribute("data-manual-busy-rendered");
    }
  }
  if (messageId && message) setBox(messageId, message, "notice", false);
}

function manualCanEdit(currentWorkspace) {
  if (!currentWorkspace || workspaceMembersState?.workspaceId !== currentWorkspace.id) return false;
  return ["owner", "admin", "editor"].includes(workspaceMembersState.currentUserRole);
}

function manualSidebarHtml(session, activeScreen) {
  const home = activeScreen === "workspace" && usesD1ManualSurface(session) && !manualMigrationInProgress(session);
  const memberNavigation = memberMigrationInProgress(session)
    ? '<span class="nav-item" aria-disabled="true"><span>メンバー管理</span><span class="nav-status">移行中</span></span>'
    : '<button id="members-nav-button" class="nav-item nav-button" type="button">メンバー管理</button>';
  const manualNavigation = manualMigrationInProgress(session)
    ? '<span class="nav-item" aria-disabled="true"><span>手順書</span><span class="nav-status">移行中</span></span>'
    : usesD1ManualSurface(session)
      ? '<a id="manual-nav-link" class="nav-item' + (activeScreen !== "workspace" ? ' active' : '') + '" href="/manuals"' + (activeScreen !== "workspace" ? ' aria-current="page"' : '') + '>手順書<span class="nav-scope">自分の保存先</span></a>'
      : '<button id="manual-nav-button" class="nav-item nav-button' + (activeScreen !== "workspace" ? ' active' : '') + '" type="button"' + (activeScreen !== "workspace" ? ' aria-current="page"' : '') + '>手順書</button>';
  return '<aside class="sidebar" aria-label="アプリメニュー">' +
    '<div class="brand"><div class="logo-mark" aria-hidden="true"><span>め</span></div><span>めっちゃマニュアル</span></div>' +
    '<nav class="nav" aria-label="主要メニュー">' +
      '<button id="workspace-nav-button" class="nav-item nav-button' + (activeScreen === "workspace" ? ' active' : '') + '" type="button"' + (activeScreen === "workspace" ? ' aria-current="page"' : '') + '>ワークスペース</button>' +
      memberNavigation +
      manualNavigation +
      (home ? '' : recordingGuideButton("navigation")) +
    '</nav>' +
    '<div class="user-box">' +
      '<span>ログイン中：' + escapeHtml(sessionLoginLabel(session)) + '</span>' +
      '<button id="logout-button" class="secondary-button" type="button">ログアウト</button>' +
    '</div>' +
  '</aside>';
}

function wireManualNavigation(currentWorkspace) {
  if (app.querySelector?.(".work-home")) {
    for (const [id, icon] of [["workspace-nav-button","home"],["members-nav-button","members"],["manual-nav-link","manual"]]) {
      document.getElementById(id)?.insertAdjacentHTML?.("afterbegin", homeIcon(icon));
    }
  }
  document.getElementById("workspace-nav-button")?.addEventListener("click", () => {
    if (currentScreen !== "workspace") {
      currentScreen = "workspace";
      renderShell(currentSession, "", "notice", "workspace-heading");
    }
    const heading = document.getElementById("workspace-heading");
    heading?.focus();
    heading?.scrollIntoView?.({ block: "start" });
  });
  document.getElementById("members-nav-button")?.addEventListener("click", () => {
    if (currentScreen !== "workspace") {
      currentScreen = "workspace";
      renderShell(currentSession, "", "notice", "members-heading");
    }
    const heading = document.getElementById("members-heading");
    heading?.focus();
    heading?.scrollIntoView?.({ block: "start" });
  });
  document.getElementById("manual-nav-button")?.addEventListener("click", () => openManualList(currentWorkspace));
}

function openManualList(currentWorkspace, message = "", messageKind = "notice", scope = "active") {
  if (manualMigrationInProgress()) {
    currentScreen = "workspace";
    renderShell(currentSession, "手順書機能は移行中のため、現在利用できません。", "warning", "shell-message");
    return;
  }
  if (!currentWorkspace) {
    currentScreen = "workspace";
    renderShell(currentSession, "利用中のワークスペースを選択してください。", "error", "shell-message");
    return;
  }
  if ((manualsState.scope || "active") !== scope) {
    ++manualRequestSequence;
    manualsState = { workspaceId: currentWorkspace.id, scope, status: "idle", items: [], message: "", messageKind: "notice" };
  }
  currentScreen = "manuals";
  manualDetailState = { workspaceId: currentWorkspace.id, manualId: "", status: "idle", value: null, message: "", messageKind: "notice" };
  if (message) {
    manualsState = { ...manualsState, workspaceId: currentWorkspace.id, message, messageKind };
  }
  renderShell(currentSession, "", "notice", "manuals-heading");
  if (workspaceMembersState?.status === "idle") {
    loadWorkspaceMembers(currentWorkspace.id, { alreadyRendered: true });
  }
  if (manualsState.workspaceId !== currentWorkspace.id || manualsState.status === "idle") {
    loadManuals(currentWorkspace.id);
  }
}

function wireManualCodePointLimit(field) {
  const maxLength = Number(field?.dataset?.codePointMax || 0);
  if (!Number.isSafeInteger(maxLength) || maxLength < 1) return;
  let composing = false;
  let acceptedValue = String(field.value || "");
  let acceptedSelectionStart = typeof field.selectionStart === "number" ? field.selectionStart : acceptedValue.length;
  let acceptedSelectionEnd = typeof field.selectionEnd === "number" ? field.selectionEnd : acceptedSelectionStart;

  const rememberAccepted = () => {
    const value = String(field.value || "");
    if (Array.from(value).length > maxLength) return false;
    acceptedValue = value;
    acceptedSelectionStart = typeof field.selectionStart === "number" ? field.selectionStart : value.length;
    acceptedSelectionEnd = typeof field.selectionEnd === "number" ? field.selectionEnd : acceptedSelectionStart;
    return true;
  };
  const rejectOverflow = () => {
    if (rememberAccepted()) return false;
    field.value = acceptedValue;
    if (typeof field.setSelectionRange === "function") {
      field.setSelectionRange(acceptedSelectionStart, acceptedSelectionEnd);
    }
    return true;
  };

  field.addEventListener("beforeinput", () => {
    if (!composing) rememberAccepted();
  });
  field.addEventListener("compositionstart", () => {
    rememberAccepted();
    composing = true;
  });
  field.addEventListener("compositionend", () => {
    composing = false;
    rejectOverflow();
  });
  field.addEventListener("input", () => {
    if (!composing) rejectOverflow();
  });
  rejectOverflow();
}

function manualMessageHtml(state, id) {
  const kind = state.messageKind || "notice";
  const className = state.message
    ? kind === "error" ? "error-box show" : kind === "warning" ? "warning-box show" : "notice-box show"
    : "notice-box";
  return '<div id="' + id + '" class="' + className + '" role="' + (kind === "error" ? 'alert' : 'status') + '" aria-live="' + (kind === "error" ? 'assertive' : 'polite') + '" aria-atomic="true" tabindex="-1">' + escapeHtml(state.message || "") + '</div>';
}

function manualListHtml(currentWorkspace) {
  const state = manualsState;
  const isArchivedList = state.scope === "archived";
  const canEdit = !isArchivedList && manualCanEdit(currentWorkspace);
  const roleKnown = workspaceMembersState?.workspaceId === currentWorkspace.id && Boolean(workspaceMembersState.currentUserRole);
  let body = "";
  if (state.status === "idle" || state.status === "loading") {
    body = '<div class="empty" role="status" aria-live="polite" aria-busy="true">手順書を読み込んでいます…</div>';
  } else if (state.status === "error") {
    body = '<div class="empty"><p>手順書一覧を読み込めませんでした。</p><button id="manuals-retry-button" class="secondary-button" type="button">手順書一覧をもう一度読み込む</button></div>';
  } else if (state.items.length === 0 && isArchivedList) {
    body = '<div class="empty" role="status">アーカイブ済みの手順書はありません。</div>';
  } else if (state.items.length === 0) {
    body = '<div class="empty" role="status"><strong>ワークスペースに保存された手順書はありません。</strong><br>' + (canEdit ? 'フォームから最初の手順書を作成できます。<p><button id="manuals-create-button" class="primary-button" type="button">手順書を作る</button></p>' : '編集者以上の権限を持つメンバーが作成できます。') + '<p><a href="/manuals/sample">サンプルを見る</a></p></div>';
  } else {
    body = '<div class="manual-list" role="list">' + state.items.map((manual) =>
      '<div role="listitem"><button class="manual-list-item" type="button" data-manual-id="' + escapeHtml(manual.id) + '">' +
        '<span><span class="manual-list-item-title">' + escapeHtml(manual.title) + '</span><span class="muted">最終更新：' + escapeHtml(new Date(manual.updatedAt).toLocaleString("ja-JP")) + '</span></span>' +
        '<span class="badge">' + escapeHtml(manualStatusLabel(manual.status)) + '</span>' +
      '</button></div>'
    ).join("") + '</div>';
  }
  const createPanel = isArchivedList ? "" : canEdit
    ? '<form id="manual-create-form" class="workspace-form manual-form" novalidate>' +
        '<h2>新しい手順書</h2><p>タイトルだけで作成できます。説明は後から変更できます。</p>' +
        '<div class="field"><label for="manual-create-title">タイトル</label><input id="manual-create-title" name="title" data-code-point-max="64" required></div>' +
        '<div class="field"><label for="manual-create-description">説明</label><textarea id="manual-create-description" name="description" data-code-point-max="10000"></textarea></div>' +
        '<button class="primary-button" type="submit"' + (manualMutationInFlight ? ' disabled data-manual-busy-rendered="true"' : '') + '>' + (manualMutationInFlight ? '作成中' : '手順書を作成') + '</button>' +
      '</form>'
    : '<section class="workspace-form" aria-labelledby="manual-permission-heading"><h2 id="manual-permission-heading">作成権限</h2><p>' + (roleKnown ? '現在の権限では手順書を作成・編集できません。閲覧はできます。' : 'メンバー権限を確認しています。') + '</p></section>';
  return '<div class="manual-layout">' +
    '<section class="section" aria-labelledby="manual-list-heading">' +
      '<div class="section-header"><h2 id="manual-list-heading">' + (isArchivedList ? 'アーカイブ済み' : '手順書一覧') + '</h2><span class="badge">' + (state.status === "loaded" ? state.items.length : "-") + '件</span></div>' +
      '<button id="manual-scope-button" class="secondary-button" type="button">' + (isArchivedList ? '通常の手順書一覧へ' : 'アーカイブ済み') + '</button>' +
      body +
    '</section>' + createPanel +
  '</div>';
}

function stepTypeOptions(value) {
  return Object.entries(manualStepTypeLabels).map(([key, label]) => '<option value="' + key + '"' + (value === key ? ' selected' : '') + '>' + label + '</option>').join("");
}

function actionTypeOptions(value) {
  return '<option value="">操作なし</option>' + Object.entries(manualActionTypeLabels).map(([key, label]) => '<option value="' + key + '"' + (value === key ? ' selected' : '') + '>' + label + '</option>').join("");
}

function manualStepHtml(step, index, count, canEdit) {
  const heading = '手順 ' + (index + 1) + '：' + step.title;
  const header = '<div class="manual-step-card-header"><h3 id="step-heading-' + escapeHtml(step.id) + '">' + escapeHtml(heading) + '</h3><span class="badge">' + escapeHtml(manualStepTypeLabel(step.type)) + '</span></div>';
  if (!canEdit) {
    return '<article class="manual-step-card" aria-labelledby="step-heading-' + escapeHtml(step.id) + '">' + header +
      '<div class="manual-step-view"><dl>' +
        '<dt>手順文</dt><dd>' + escapeHtml(step.instruction || "未入力") + '</dd>' +
        '<dt>操作対象</dt><dd>' + escapeHtml(step.targetText || "-") + '</dd>' +
        '<dt>URL</dt><dd>' + escapeHtml(step.url || "-") + '</dd>' +
      '</dl></div></article>';
  }
  return '<article class="manual-step-card" aria-labelledby="step-heading-' + escapeHtml(step.id) + '">' + header +
    '<form class="manual-step-form" data-step-id="' + escapeHtml(step.id) + '" data-step-updated-at="' + escapeHtml(step.updatedAt) + '">' +
      '<div class="manual-step-grid">' +
        '<div class="field"><label for="step-type-' + escapeHtml(step.id) + '">種類</label><select id="step-type-' + escapeHtml(step.id) + '" name="type">' + stepTypeOptions(step.type) + '</select></div>' +
        '<div class="field"><label for="step-action-' + escapeHtml(step.id) + '">操作</label><select id="step-action-' + escapeHtml(step.id) + '" name="actionType">' + actionTypeOptions(step.actionType) + '</select></div>' +
      '</div>' +
      '<div class="field"><label for="step-title-' + escapeHtml(step.id) + '">見出し</label><input id="step-title-' + escapeHtml(step.id) + '" name="title" data-code-point-max="128" required value="' + escapeHtml(step.title) + '"></div>' +
      '<div class="field"><label for="step-target-' + escapeHtml(step.id) + '">操作対象</label><input id="step-target-' + escapeHtml(step.id) + '" name="targetText" data-code-point-max="256" value="' + escapeHtml(step.targetText || "") + '"></div>' +
      '<div class="field"><label for="step-instruction-' + escapeHtml(step.id) + '">手順文</label><textarea id="step-instruction-' + escapeHtml(step.id) + '" name="instruction" data-code-point-max="4000">' + escapeHtml(step.instruction || "") + '</textarea><span class="muted">保存済みの手順文は、操作対象を変えても自動で上書きしません。</span></div>' +
      '<div class="field"><label for="step-url-' + escapeHtml(step.id) + '">URL</label><input id="step-url-' + escapeHtml(step.id) + '" name="url" data-code-point-max="2048" inputmode="url" value="' + escapeHtml(step.url || "") + '"></div>' +
      '<div class="manual-step-actions">' +
        '<button class="secondary-button" type="submit"' + (manualMutationInFlight ? ' disabled data-manual-busy-rendered="true"' : '') + '>手順を保存</button>' +
        '<button class="secondary-button compact-button manual-step-up" type="button" data-step-id="' + escapeHtml(step.id) + '"' + (index === 0 ? ' disabled' : manualMutationInFlight ? ' disabled data-manual-busy-rendered="true"' : '') + '><span class="visually-hidden">' + escapeHtml(step.title) + 'を</span>上へ</button>' +
        '<button class="secondary-button compact-button manual-step-down" type="button" data-step-id="' + escapeHtml(step.id) + '"' + (index === count - 1 ? ' disabled' : manualMutationInFlight ? ' disabled data-manual-busy-rendered="true"' : '') + '><span class="visually-hidden">' + escapeHtml(step.title) + 'を</span>下へ</button>' +
        '<button class="danger-button compact-button manual-step-delete" type="button" data-step-id="' + escapeHtml(step.id) + '" data-step-title="' + escapeHtml(step.title) + '"' + (manualMutationInFlight ? ' disabled data-manual-busy-rendered="true"' : '') + '>手順を削除</button>' +
      '</div>' +
    '</form></article>';
}

function manualRevisionState(value) {
  const revisionState = value?.draft?.state;
  if (revisionState === "draft" || revisionState === "published") return revisionState;
  return value?.manual?.currentPublishedRevisionId ? "published" : "";
}

function manualRevisionReadOnlyLabel(value) {
  const revisionState = manualRevisionState(value);
  if (revisionState === "draft") return "下書き（閲覧専用）";
  if (revisionState === "published") return "公開版（閲覧専用）";
  return "保存済み内容（閲覧専用）";
}

function closeManualReadingPreview(restoreFocus = true) {
  const preview = manualReadingPreview;
  if (!preview) return;
  manualReadingPreview = null;
  if (preview.element.open) preview.element.close();
  preview.element.remove();
  if (restoreFocus && preview.opener?.isConnected) preview.opener.focus();
}

function openManualReadingPreview() {
  const value = manualDetailState.value;
  const opener = document.getElementById("manual-reading-preview-button");
  if (!value || !opener) return;
  closeManualReadingPreview(false);
  const revisionState = manualRevisionState(value);
  const title = value.draft?.title || value.manual?.title || "手順書";
  const description = value.draft?.description || "";
  const steps = Array.isArray(value.steps) ? value.steps : [];
  const stepsHtml = steps.length
    ? steps.map((step, index) => '<article class="manual-reading-preview-step"><h3>' + escapeHtml((index + 1) + ". " + (step.title || "手順")) + '</h3><dl><dt>種類</dt><dd>' + escapeHtml(manualStepTypeLabel(step.type)) + '</dd><dt>手順</dt><dd>' + escapeHtml(step.instruction || "手順文なし") + '</dd><dt>操作対象</dt><dd>' + escapeHtml(step.targetText || "-") + '</dd>' + (step.url ? '<dt>URL</dt><dd>' + escapeHtml(step.url) + '</dd>' : '') + '</dl></article>').join("")
    : '<p role="status">この手順書には手順がありません。</p>';
  const overlay = document.createElement("dialog");
  overlay.className = "manual-reading-preview";
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "manual-reading-preview-title");
  overlay.innerHTML = '<div class="manual-reading-preview-panel">' +
    '<header class="manual-reading-preview-header"><div><p class="eyebrow">保存済みの内容</p><h2 id="manual-reading-preview-title">' + escapeHtml(title) + '</h2><span class="badge">' + escapeHtml(revisionState === "draft" ? "下書き" : revisionState === "published" ? "公開版" : "保存済み") + '</span></div><button id="manual-reading-preview-close" class="secondary-button" type="button">閉じる</button></header>' +
    '<div class="manual-reading-preview-content"><p class="manual-reading-preview-description">' + escapeHtml(description || "説明はありません。") + '</p><div class="manual-reading-preview-steps">' + stepsHtml + '</div></div>' +
    '<footer class="manual-reading-preview-footer"><button id="manual-reading-preview-close-footer" class="primary-button" type="button">' + (value.permissions?.canEdit ? "編集画面へ戻る" : "手順書へ戻る") + '</button></footer>' +
    '</div>';
  app.appendChild(overlay);
  const close = () => closeManualReadingPreview(true);
  manualReadingPreview = { element: overlay, opener };
  overlay.querySelector("#manual-reading-preview-close")?.addEventListener("click", close);
  overlay.querySelector("#manual-reading-preview-close-footer")?.addEventListener("click", close);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });
  overlay.addEventListener("close", () => {
    if (manualReadingPreview?.element === overlay) close();
  });
  overlay.showModal();
  overlay.querySelector("#manual-reading-preview-close")?.focus();
}

function manualDetailHtml(currentWorkspace) {
  const state = manualDetailState;
  if (state.status === "idle" || state.status === "loading") {
    return '<section class="section"><div class="empty" role="status" aria-live="polite" aria-busy="true">手順書を読み込んでいます。</div></section>';
  }
  if (state.status === "error" || !state.value) {
    return '<section class="section"><div class="empty"><p>手順書を読み込めませんでした。</p><button id="manual-detail-retry-button" class="secondary-button" type="button">手順書をもう一度読み込む</button></div></section>';
  }
  const value = state.value;
  const isArchived = value.manual.status === "archived";
  const canEdit = Boolean(value.permissions?.canEdit) && !isArchived;
  const draft = value.draft;
  const hasEditableDraft = draft?.state === "draft";
  const steps = value.steps || [];
  const metadata = draft
    ? canEdit && hasEditableDraft
      ? '<form id="manual-draft-form" class="manual-detail-form" data-draft-updated-at="' + escapeHtml(draft.updatedAt) + '" novalidate>' +
          '<div class="field"><label for="manual-draft-title">タイトル</label><input id="manual-draft-title" name="title" data-code-point-max="64" required value="' + escapeHtml(draft.title) + '"></div>' +
          '<div class="field"><label for="manual-draft-description">説明</label><textarea id="manual-draft-description" name="description" data-code-point-max="10000">' + escapeHtml(draft.description || "") + '</textarea></div>' +
          '<button class="primary-button" type="submit"' + (manualMutationInFlight ? ' disabled data-manual-busy-rendered="true"' : '') + '>基本情報を保存</button>' +
        '</form>'
      : '<div class="manual-step-view"><dl><dt>説明</dt><dd>' + escapeHtml(draft.description || "未入力") + '</dd><dt>状態</dt><dd>' + escapeHtml(manualRevisionReadOnlyLabel(value)) + '</dd></dl>' +
          (canEdit && draft.state === "published" ? '<button id="manual-create-draft-button" class="primary-button" type="button"' + (manualMutationInFlight ? ' disabled data-manual-busy-rendered="true"' : '') + '>編集用下書きを作成</button>' : '') +
        '</div>'
    : '<div class="empty"><strong>編集できる下書きがありません。</strong><br>' +
        (canEdit && value.manual.currentPublishedRevisionId
          ? '<button id="manual-create-draft-button" class="primary-button" type="button"' + (manualMutationInFlight ? ' disabled data-manual-busy-rendered="true"' : '') + '>編集用下書きを作成</button>'
          : '公開済みの内容は閲覧できます。') +
      '</div>';
  const publicationActions = canEdit && hasEditableDraft
    ? '<section class="workspace-form" aria-labelledby="manual-publication-heading"><h2 id="manual-publication-heading">公開</h2>' +
        '<p>現在の下書きを変更できない公開版にします。公開前に機密情報とマスキングを確認してください。</p>' +
        '<label><input id="manual-sensitive-review-confirmation" type="checkbox"> 機密情報が含まれず、必要なマスキングが完了していることを確認しました</label>' +
        '<button id="manual-publish-button" class="primary-button" type="button"' + (manualMutationInFlight ? ' disabled data-manual-busy-rendered="true"' : '') + '>この内容を公開</button>' +
      '</section>'
    : '';
  const archiveActions = isArchived && value.permissions?.canEdit
    ? '<section class="workspace-form" aria-labelledby="manual-restore-heading"><h2 id="manual-restore-heading">アーカイブからの復元</h2>' +
        '<p>アーカイブ前の状態へ戻します。失効していない期限内の共有リンクは再び有効になります。</p>' +
        '<button id="manual-restore-button" class="primary-button" type="button"' + (manualMutationInFlight ? ' disabled data-manual-busy-rendered="true"' : '') + '>アーカイブから復元</button>' +
      '</section>'
    : canEdit
    ? '<section class="workspace-form" aria-labelledby="manual-archive-heading"><h2 id="manual-archive-heading">アーカイブ</h2>' +
        '<p>手順書を一覧から非表示にします。下書き・公開版・手順は削除せず保持します。</p>' +
        '<button id="manual-archive-button" class="danger-button" type="button"' + (manualMutationInFlight ? ' disabled data-manual-busy-rendered="true"' : '') + '>手順書をアーカイブ</button>' +
      '</section>'
    : '';
  const stepsHtml = steps.length
    ? '<div class="manual-step-list">' + steps.map((step, index) => manualStepHtml(step, index, steps.length, canEdit && hasEditableDraft)).join("") + '</div>'
    : '<div class="empty" role="status">この手順書には手順がありません。</div>';
  const addForm = canEdit && hasEditableDraft
    ? '<form id="manual-step-add-form" class="workspace-form manual-form" novalidate>' +
        '<h2>手順を追加</h2><p>操作対象の名前だけを入力してください。氏名やパスワードなどは入力しないでください。</p>' +
        '<div class="manual-step-grid"><div class="field"><label for="new-step-type">種類</label><select id="new-step-type" name="type">' + stepTypeOptions("action") + '</select></div><div class="field"><label for="new-step-action">操作</label><select id="new-step-action" name="actionType">' + actionTypeOptions("click") + '</select></div></div>' +
        '<div class="field"><label for="new-step-title">見出し</label><input id="new-step-title" name="title" data-code-point-max="128" required></div>' +
        '<div class="field"><label for="new-step-target">操作対象</label><input id="new-step-target" name="targetText" data-code-point-max="256" placeholder="例：保存ボタン"></div>' +
        '<div class="field"><label for="new-step-instruction">手順文（任意）</label><textarea id="new-step-instruction" name="instruction" data-code-point-max="4000"></textarea><span class="muted">空欄の場合は操作対象からローカルで候補を作成します。外部AIは使用しません。</span></div>' +
        '<div class="field"><label for="new-step-url">URL（任意）</label><input id="new-step-url" name="url" data-code-point-max="2048" inputmode="url"></div>' +
        '<button class="primary-button" type="submit"' + (steps.length >= 200 ? ' disabled' : manualMutationInFlight ? ' disabled data-manual-busy-rendered="true"' : '') + '>' + (steps.length >= 200 ? '手順は200件までです' : '手順を追加') + '</button>' +
      '</form>'
    : '<section class="workspace-form"><h2>編集権限</h2><p>' + (canEdit ? '編集できる下書きがありません。' : '現在の権限では閲覧のみ利用できます。') + '</p></section>';
  return '<div class="manual-detail-grid">' +
    '<section class="section" aria-labelledby="manual-metadata-heading"><div class="section-header"><div><h2 id="manual-metadata-heading">基本情報</h2><p class="muted">状態：' + escapeHtml(manualStatusLabel(value.manual.status)) + '</p></div><button id="manual-reading-preview-button" class="secondary-button" type="button"' + (manualMutationInFlight ? ' disabled data-manual-busy-rendered="true"' : '') + '>保存済み内容を確認</button></div>' + metadata + '</section>' +
    '<div class="manual-layout"><section class="section" aria-labelledby="manual-steps-heading"><div class="section-header"><h2 id="manual-steps-heading">手順</h2><span class="badge">' + steps.length + '件</span></div>' + stepsHtml + '</section>' + addForm + publicationActions + archiveActions + '</div>' +
  '</div>';
}

function renderManualShell(session, notice = "", noticeKind = "notice", focusId = null) {
  closeManualReadingPreview(false);
  const currentWorkspace = resolveCurrentWorkspace(session);
  prepareWorkspaceMembersState(session, currentWorkspace);
  if (!currentWorkspace) {
    currentScreen = "workspace";
    renderShell(session, "利用中のワークスペースを選択してください。", "error", "shell-message");
    return;
  }
  const isDetail = currentScreen === "manual-detail";
  const heading = isDetail && manualDetailState.value?.manual?.title ? manualDetailState.value.manual.title : "手順書";
  const subheading = isDetail
    ? manualDetailState.scope === "archived" ? "アーカイブ済みの内容を確認し、復元できます。" : "下書きと手順を編集します。"
    : manualsState.scope === "archived" ? "アーカイブ済みの手順書を確認します。" : "ワークスペース内の手順書を確認・作成します。";
  const state = isDetail ? manualDetailState : manualsState;
  if (notice) {
    state.message = notice;
    state.messageKind = noticeKind;
  }
  app.innerHTML = '<section class="shell">' + manualSidebarHtml(session, isDetail ? "manual-detail" : "manuals") +
    '<div id="screen-content" class="main" tabindex="-1">' +
      '<header class="topbar"><div>' +
        (isDetail ? '<button id="manual-back-button" class="secondary-button compact-button manual-back-button" type="button">手順書一覧へ戻る</button>' : '') +
        '<h1 id="' + (isDetail ? 'manual-detail-heading' : 'manuals-heading') + '" tabindex="-1">' + escapeHtml(heading) + '</h1><p>' + escapeHtml(subheading) + '</p>' +
        '<div class="context-summary"><span class="badge">' + escapeHtml(currentWorkspace.name) + '</span>' +
          (workspaceMembersState?.currentUserRole ? '<span class="badge">' + escapeHtml(workspaceRoleLabels[workspaceMembersState.currentUserRole]) + '</span>' : '') + '</div>' +
      '</div><div class="manual-page-actions"><button id="manual-reload-button" class="secondary-button" type="button">再読み込み</button></div></header>' +
      manualMessageHtml(state, isDetail ? "manual-detail-message" : "manuals-message") +
      (isDetail ? manualDetailHtml(currentWorkspace) : manualListHtml(currentWorkspace)) +
    '</div></section>';
  document.getElementById("logout-button")?.addEventListener("click", logout);
  wireManualNavigation(currentWorkspace);
  document.getElementById("manual-back-button")?.addEventListener("click", () => openManualList(currentWorkspace, "", "notice", manualDetailState.scope || "active"));
  document.getElementById("manual-scope-button")?.addEventListener("click", () => openManualList(currentWorkspace, "", "notice", manualsState.scope === "archived" ? "active" : "archived"));
  document.getElementById("manual-reload-button")?.addEventListener("click", () => {
    if (isDetail) loadManualDetail(currentWorkspace.id, manualDetailState.manualId, { focusId: "manual-detail-message" });
    else loadManuals(currentWorkspace.id, { focusId: "manuals-message" });
  });
  document.getElementById("manuals-retry-button")?.addEventListener("click", () => loadManuals(currentWorkspace.id));
  document.getElementById("manuals-create-button")?.addEventListener("click", () => {
    const title = document.getElementById("manual-create-title");
    title?.focus();
    title?.scrollIntoView({ block: "center" });
  });
  document.getElementById("manual-detail-retry-button")?.addEventListener("click", () => loadManualDetail(currentWorkspace.id, manualDetailState.manualId));
  document.getElementById("manual-reading-preview-button")?.addEventListener("click", () => {
    if (!manualMutationInFlight) openManualReadingPreview();
  });
  for (const button of document.querySelectorAll("[data-manual-id]")) {
    button.addEventListener("click", () => openManualDetail(currentWorkspace.id, button.dataset.manualId, manualsState.scope || "active"));
  }
  document.getElementById("manual-create-form")?.addEventListener("submit", createManualFromUi);
  document.getElementById("manual-draft-form")?.addEventListener("submit", updateManualDraftFromUi);
  document.getElementById("manual-publish-button")?.addEventListener("click", publishManualFromUi);
  document.getElementById("manual-archive-button")?.addEventListener("click", archiveManualFromUi);
  document.getElementById("manual-restore-button")?.addEventListener("click", restoreManualFromUi);
  document.getElementById("manual-create-draft-button")?.addEventListener("click", createManualDraftFromUi);
  document.getElementById("manual-step-add-form")?.addEventListener("submit", addManualStepFromUi);
  for (const form of document.querySelectorAll(".manual-step-form")) form.addEventListener("submit", updateManualStepFromUi);
  for (const button of document.querySelectorAll(".manual-step-delete")) button.addEventListener("click", deleteManualStepFromUi);
  for (const button of document.querySelectorAll(".manual-step-up, .manual-step-down")) button.addEventListener("click", reorderManualStepFromUi);
  for (const field of document.querySelectorAll("[data-code-point-max]")) wireManualCodePointLimit(field);
  if (focusId) document.getElementById(focusId)?.focus();
  else document.getElementById(isDetail ? "manual-detail-heading" : "manuals-heading")?.focus();
}

async function loadManuals(workspaceId, options = {}) {
  const scope = manualsState.scope || "active";
  const requestGeneration = sessionGeneration;
  const requestUserId = currentSession?.user?.id;
  const sequence = ++manualRequestSequence;
  const pendingManualCreate = (scope === "active" ? manualCreateReconciliationByWorkspace.get(workspaceId) : undefined);
  const carriedMessage = options.message ?? pendingManualCreate?.message ?? (
    manualsState.workspaceId === workspaceId && manualsState.status === "idle"
      ? manualsState.message
      : ""
  );
  const carriedMessageKind = options.messageKind ?? pendingManualCreate?.messageKind ?? (
    manualsState.workspaceId === workspaceId && manualsState.status === "idle"
      ? manualsState.messageKind
      : "notice"
  );
  manualsState = {
    workspaceId, scope,
    status: "loading",
    items: manualsState.workspaceId === workspaceId ? manualsState.items : [],
    message: carriedMessage,
    messageKind: carriedMessageKind
  };
  renderShell(currentSession, "", "notice", options.focusId || null);
  try {
    const payload = await requestJson("/api/workspaces/" + encodeURIComponent(workspaceId) + "/manuals" + (scope === "archived" ? "/archived" : ""));
    if (
      requestGeneration !== sessionGeneration || requestUserId !== currentSession?.user?.id ||
      sequence !== manualRequestSequence || currentWorkspaceSelection?.workspaceId !== workspaceId
    ) return;
    if (!Array.isArray(payload.manuals)) throw new AppRequestError("手順書一覧を確認できませんでした。", 502, "MANUALS_RESPONSE_INVALID");
    const currentPendingManualCreate = (scope === "active" ? manualCreateReconciliationByWorkspace.get(workspaceId) : undefined);
    if (currentPendingManualCreate && currentPendingManualCreate !== pendingManualCreate) {
      manualsState = {
        workspaceId, scope,
        status: "idle",
        items: payload.manuals,
        message: currentPendingManualCreate.message,
        messageKind: currentPendingManualCreate.messageKind
      };
      if (currentScreen === "manuals") {
        renderShell(currentSession, "", "notice", options.focusId || null);
        await loadManuals(workspaceId, {
          message: currentPendingManualCreate.message,
          messageKind: currentPendingManualCreate.messageKind,
          focusId: options.focusId || "manuals-message"
        });
      }
      return;
    }
    manualsState = { workspaceId, scope, status: "loaded", items: payload.manuals, message: carriedMessage, messageKind: carriedMessageKind };
    if (scope === "active" && manualCreateReconciliationByWorkspace.get(workspaceId) === pendingManualCreate) {
      manualCreateReconciliationByWorkspace.delete(workspaceId);
    }
    renderShell(currentSession, "", "notice", options.focusId || null);
  } catch (error) {
    if (
      requestGeneration !== sessionGeneration || requestUserId !== currentSession?.user?.id ||
      sequence !== manualRequestSequence
    ) return;
    if (isTerminalSessionError(error) || isTerminalAccessAuthorizationError(error)) return loadSession();
    manualsState = { workspaceId, scope, status: "error", items: [], message: error.message, messageKind: "error" };
    renderShell(currentSession, "", "notice", "manuals-message");
  }
}

function openManualDetail(workspaceId, manualId, scope = "active") {
  currentScreen = "manual-detail";
  manualDetailState = { workspaceId, manualId, scope, status: "loading", value: null, message: "", messageKind: "notice" };
  renderShell(currentSession, "", "notice", "manual-detail-heading");
  loadManualDetail(workspaceId, manualId);
}

async function loadManualDetail(workspaceId, manualId, options = {}) {
  const scope = manualDetailState.scope || "active";
  const requestGeneration = sessionGeneration;
  const requestUserId = currentSession?.user?.id;
  const sequence = ++manualRequestSequence;
  manualDetailState = { ...manualDetailState, workspaceId, manualId, status: "loading", message: "", messageKind: "notice" };
  if (!options.preserveDomUntilLoaded) renderShell(currentSession, "", "notice", options.focusId || null);
  try {
    const payload = await requestJson("/api/workspaces/" + encodeURIComponent(workspaceId) + "/manuals/" + (scope === "archived" ? "archived/" : "") + encodeURIComponent(manualId));
    if (
      requestGeneration !== sessionGeneration || requestUserId !== currentSession?.user?.id ||
      sequence !== manualRequestSequence || currentWorkspaceSelection?.workspaceId !== workspaceId
    ) {
      if (options.finishMutation) {
        setManualMutationBusyState(false);
        loadSession({ focusId: "workspace-heading" });
      }
      return;
    }
    if (options.finishMutation) manualMutationInFlight = false;
    manualDetailState = { workspaceId, manualId, scope, status: "loaded", value: payload, message: options.message || "", messageKind: options.messageKind || "notice" };
    renderShell(currentSession, "", "notice", options.focusId || null);
    restoreManualDetailDrafts(options.restoreDrafts);
  } catch (error) {
    if (
      requestGeneration !== sessionGeneration || requestUserId !== currentSession?.user?.id ||
      sequence !== manualRequestSequence
    ) {
      if (options.finishMutation) {
        setManualMutationBusyState(false);
        loadSession({ focusId: "workspace-heading" });
      }
      return;
    }
    if (isTerminalSessionError(error)) {
      setManualMutationBusyState(false);
      return loadSession();
    }
    if (isTerminalAccessAuthorizationError(error)) {
      setManualMutationBusyState(false);
      return loadSession();
    }
    if (isManualPermissionRevocation(error)) {
      setManualMutationBusyState(false);
      if (workspaceMembersState?.workspaceId === workspaceId) {
        workspaceMembersState = {
          ...workspaceMembersState,
          status: "loading",
          currentUserRole: null,
          members: [],
          message: error.message,
          messageKind: "error"
        };
      }
      const currentDetail =
        currentScreen === "manual-detail" &&
        currentWorkspaceSelection?.workspaceId === workspaceId &&
        manualDetailState.workspaceId === workspaceId &&
        manualDetailState.manualId === manualId;
      if (currentDetail) {
        if (manualDetailState.value) {
          manualDetailState = {
            ...manualDetailState,
            status: "loaded",
            value: {
              ...manualDetailState.value,
              permissions: { ...(manualDetailState.value.permissions || {}), canEdit: false }
            },
            message: error.message,
            messageKind: "error"
          };
        } else {
          manualDetailState = {
            workspaceId,
            manualId,
            status: "error",
            value: null,
            message: error.message,
            messageKind: "error"
          };
        }
        renderShell(currentSession, "", "notice", "manual-detail-message");
        await loadWorkspaceMembers(workspaceId, {
          message: error.message,
          messageKind: "error",
          focusId: "manual-detail-message",
          alreadyRendered: true
        });
      } else if (currentWorkspaceSelection?.workspaceId === workspaceId) {
        const focusId = currentScreen === "manuals" ? "manuals-message" : "shell-message";
        renderShell(currentSession, error.message, "error", focusId);
        await loadWorkspaceMembers(workspaceId, {
          message: error.message,
          messageKind: "error",
          focusId,
          alreadyRendered: true
        });
      }
      return;
    }
    if (
      options.preserveDomOnError && currentScreen === "manual-detail" &&
      manualDetailState.workspaceId === workspaceId && manualDetailState.manualId === manualId && manualDetailState.value
    ) {
      manualDetailState = { ...manualDetailState, status: "loaded", message: error.message, messageKind: "error" };
      setManualMutationBusyState(false);
      setBox("manual-detail-message", error.message, "error");
      return;
    }
    if (options.finishMutation) manualMutationInFlight = false;
    manualDetailState = { workspaceId, manualId, scope, status: "error", value: null, message: error.message, messageKind: "error" };
    renderShell(currentSession, "", "notice", "manual-detail-message");
  }
}

function manualMutationUnknown(error) {
  return error.code === "NETWORK_ERROR" || error.code === "INVALID_RESPONSE" || String(error.code || "").endsWith("_RESULT_UNKNOWN");
}

async function createManualFromUi(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const workspaceId = currentWorkspaceSelection?.workspaceId;
  const requestGeneration = sessionGeneration;
  const requestUserId = currentSession?.user?.id;
  const title = String(form.elements.title.value || "").trim();
  const description = String(form.elements.description.value || "");
  if (!workspaceId) {
    const message = "利用中のワークスペースを選択してください。";
    manualsState = { ...manualsState, message, messageKind: "error" };
    setBox("manuals-message", message, "error");
    return;
  }
  if (!title || Array.from(title).length > 64 || Array.from(description).length > 10000) {
    const message = "タイトルは1〜64文字、説明は10,000文字以内で入力してください。";
    manualsState = { ...manualsState, message, messageKind: "error" };
    setBox("manuals-message", message, "error");
    const invalidField = !title || Array.from(title).length > 64 ? form.elements.title : form.elements.description;
    invalidField.setAttribute("aria-invalid", "true");
    invalidField.focus();
    return;
  }
  form.elements.title.removeAttribute("aria-invalid");
  form.elements.description.removeAttribute("aria-invalid");
  setManualMutationBusyState(true, "manuals-message", "手順書を作成しています。");
  try {
    const payload = await requestJson("/api/workspaces/" + encodeURIComponent(workspaceId) + "/manuals", { method: "POST", body: JSON.stringify({ title, description, folderId: null }) });
    if (requestGeneration !== sessionGeneration || requestUserId !== currentSession?.user?.id) {
      setManualMutationBusyState(false);
      await loadSession({ focusId: "workspace-heading" });
      return;
    }
    manualCreateReconciliationByWorkspace.delete(workspaceId);
    if (manualsState.workspaceId === workspaceId) {
      manualsState = { ...manualsState, workspaceId, status: "idle", message: "", messageKind: "notice" };
    }
    if (currentWorkspaceSelection?.workspaceId !== workspaceId || currentScreen !== "manuals") {
      setManualMutationBusyState(false);
      return;
    }
    setManualMutationBusyState(false);
    openManualDetail(workspaceId, payload.manualId);
  } catch (error) {
    if (requestGeneration !== sessionGeneration || requestUserId !== currentSession?.user?.id) {
      setManualMutationBusyState(false);
      await loadSession({ focusId: "workspace-heading" });
      return;
    }
    if (isTerminalSessionError(error)) {
      setManualMutationBusyState(false);
      return loadSession();
    }
    if (isTerminalAccessAuthorizationError(error)) {
      setManualMutationBusyState(false);
      return loadSession();
    }
    const resultUnknown = manualMutationUnknown(error);
    if (resultUnknown) {
      const warning = {
        message: "作成結果を一覧で確認してください。重ねて作成しないでください。",
        messageKind: "warning"
      };
      manualCreateReconciliationByWorkspace.set(workspaceId, warning);
      if (manualsState.workspaceId === workspaceId) {
        manualsState = { ...manualsState, status: "idle", ...warning };
      }
    }
    if (currentWorkspaceSelection?.workspaceId !== workspaceId || currentScreen !== "manuals") {
      setManualMutationBusyState(false);
      return;
    }
    if (error.status === 403 || error.status === 404) {
      manualsState = { ...manualsState, message: error.message, messageKind: "error" };
      if (workspaceMembersState?.workspaceId === workspaceId) {
        workspaceMembersState = {
          ...workspaceMembersState,
          status: "loading",
          currentUserRole: null,
          members: [],
          message: error.message,
          messageKind: "error"
        };
      }
      setManualMutationBusyState(false);
      renderShell(currentSession, "", "notice", "manuals-message");
      await loadWorkspaceMembers(workspaceId, {
        message: error.message,
        messageKind: "error",
        focusId: "manuals-message",
        alreadyRendered: true
      });
      return;
    }
    if (resultUnknown) {
      setManualMutationBusyState(false);
      await loadManuals(workspaceId, { message: "作成結果を一覧で確認してください。重ねて作成しないでください。", messageKind: "warning", focusId: "manuals-message" });
      return;
    }
    manualsState = { ...manualsState, message: error.message, messageKind: "error" };
    setManualMutationBusyState(false);
    setBox("manuals-message", error.message, "error");
  }
}

function isCurrentManualDetailContext(workspaceId, manualId) {
  return currentScreen === "manual-detail" &&
    currentWorkspaceSelection?.workspaceId === workspaceId &&
    manualDetailState.workspaceId === workspaceId &&
    manualDetailState.manualId === manualId;
}

function isManualPermissionRevocation(error) {
  return error?.code === "MANUAL_EDIT_FORBIDDEN" || error?.code === "MANUALS_NOT_FOUND";
}

async function runDetailMutation(operation, successMessage, options = {}) {
  const workspaceId = manualDetailState.workspaceId;
  const manualId = manualDetailState.manualId;
  const requestGeneration = sessionGeneration;
  const requestUserId = currentSession?.user?.id;
  const retainedDrafts = captureManualDetailDrafts(options.excludeDraftKeys || []);
  setManualMutationBusyState(true, "manual-detail-message", "保存しています。");
  try {
    await operation(workspaceId, manualId);
    if (requestGeneration !== sessionGeneration || requestUserId !== currentSession?.user?.id) {
      setManualMutationBusyState(false);
      await loadSession({ focusId: "workspace-heading" });
      return;
    }
    if (options.invalidateManuals && manualsState.workspaceId === workspaceId) {
      manualsState = { ...manualsState, status: "idle" };
    }
    if (!isCurrentManualDetailContext(workspaceId, manualId)) {
      setManualMutationBusyState(false);
      return;
    }
    if (options.returnToListOnSuccess) {
      setManualMutationBusyState(false);
      openManualList(selectedActiveWorkspace(), successMessage, "notice");
      return;
    }
    await loadManualDetail(workspaceId, manualId, {
      message: successMessage,
      messageKind: "notice",
      focusId: "manual-detail-message",
      preserveDomUntilLoaded: true,
      preserveDomOnError: true,
      finishMutation: true,
      restoreDrafts: retainedDrafts
    });
  } catch (error) {
    if (requestGeneration !== sessionGeneration || requestUserId !== currentSession?.user?.id) {
      setManualMutationBusyState(false);
      await loadSession({ focusId: "workspace-heading" });
      return;
    }
    if (isTerminalSessionError(error)) {
      setManualMutationBusyState(false);
      return loadSession();
    }
    if (isTerminalAccessAuthorizationError(error)) {
      setManualMutationBusyState(false);
      return loadSession();
    }
    if (isManualPermissionRevocation(error)) {
      setManualMutationBusyState(false);
      if (workspaceMembersState?.workspaceId === workspaceId) {
        workspaceMembersState = {
          ...workspaceMembersState,
          status: "loading",
          currentUserRole: null,
          members: [],
          message: error.message,
          messageKind: "error"
        };
      }
      const activeManualId =
        currentScreen === "manual-detail" &&
        currentWorkspaceSelection?.workspaceId === workspaceId &&
        manualDetailState.workspaceId === workspaceId
          ? manualDetailState.manualId
          : "";
      if (activeManualId && manualDetailState.value) {
        const safeValue = {
          ...manualDetailState.value,
          permissions: { ...(manualDetailState.value.permissions || {}), canEdit: false }
        };
        manualDetailState = { ...manualDetailState, status: "loaded", value: safeValue, message: error.message, messageKind: "error" };
      } else if (currentScreen === "manuals" && currentWorkspaceSelection?.workspaceId === workspaceId) {
        manualsState = { ...manualsState, message: error.message, messageKind: "error" };
      }
      const focusId = activeManualId
        ? "manual-detail-message"
        : currentScreen === "manuals"
          ? "manuals-message"
          : null;
      renderShell(currentSession, "", "notice", focusId);
      await loadWorkspaceMembers(workspaceId, {
        message: error.message,
        messageKind: "error",
        focusId,
        alreadyRendered: true
      });
      if (activeManualId && isCurrentManualDetailContext(workspaceId, activeManualId)) {
        await loadManualDetail(workspaceId, activeManualId, { message: error.message, messageKind: "error", focusId: "manual-detail-message" });
      }
      return;
    }
    if (error.status === 404) {
      if (!isCurrentManualDetailContext(workspaceId, manualId)) {
        setManualMutationBusyState(false);
        return;
      }
      await loadManualDetail(workspaceId, manualId, {
        message: error.message,
        messageKind: "error",
        focusId: "manual-detail-message",
        preserveDomUntilLoaded: true,
        preserveDomOnError: true,
        finishMutation: true,
        restoreDrafts: retainedDrafts
      });
      return;
    }
    const resultUnknown = manualMutationUnknown(error);
    if (resultUnknown && options.invalidateManuals && manualsState.workspaceId === workspaceId) {
      manualsState = { ...manualsState, status: "idle" };
    }
    if (!isCurrentManualDetailContext(workspaceId, manualId)) {
      setManualMutationBusyState(false);
      return;
    }
    if (resultUnknown) {
      if (options.resultUnknownToList) {
        setManualMutationBusyState(false);
        openManualList(selectedActiveWorkspace(), options.resultUnknownMessage || "アーカイブ結果を一覧で確認してください。重ねて操作しないでください。", "warning");
        return;
      }
      await loadManualDetail(workspaceId, manualId, {
        message: "処理結果を詳細で確認してください。重ねて操作しないでください。",
        messageKind: "warning",
        focusId: "manual-detail-message",
        preserveDomUntilLoaded: true,
        preserveDomOnError: true,
        finishMutation: true,
        restoreDrafts: retainedDrafts
      });
      return;
    }
    manualDetailState = { ...manualDetailState, status: "loaded", message: error.message, messageKind: "error" };
    setManualMutationBusyState(false);
    setBox("manual-detail-message", error.message, "error");
  }
}

function updateManualDraftFromUi(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const title = String(form.elements.title.value || "").trim();
  const description = String(form.elements.description.value || "");
  const expectedUpdatedAt = String(form.dataset.draftUpdatedAt || "");
  if (!title || Array.from(title).length > 64 || Array.from(description).length > 10000) {
    const message = "タイトルは1〜64文字、説明は10,000文字以内で入力してください。";
    manualDetailState = { ...manualDetailState, status: "loaded", message, messageKind: "error" };
    setBox("manual-detail-message", message, "error");
    const invalidField = !title || Array.from(title).length > 64 ? form.elements.title : form.elements.description;
    invalidField.setAttribute("aria-invalid", "true");
    invalidField.focus();
    return;
  }
  if (!expectedUpdatedAt) {
    const message = "基本情報を再読み込みしてから保存してください。";
    manualDetailState = { ...manualDetailState, status: "loaded", message, messageKind: "error" };
    setBox("manual-detail-message", message, "error");
    return;
  }
  form.elements.title.removeAttribute("aria-invalid");
  form.elements.description.removeAttribute("aria-invalid");
  return runDetailMutation((workspaceId, manualId) => requestJson("/api/workspaces/" + encodeURIComponent(workspaceId) + "/manuals/" + encodeURIComponent(manualId) + "/draft", { method: "PATCH", body: JSON.stringify({ title, description, expectedUpdatedAt }) }), "基本情報を保存しました。", { excludeDraftKeys: ["draft"], invalidateManuals: true });
}

function publishManualFromUi() {
  const unsaved = captureManualDetailDrafts();
  if (Object.keys(unsaved).length > 0) {
    const message = "未保存の変更があります。すべて保存するか入力を元に戻してから公開してください。";
    manualDetailState = { ...manualDetailState, message, messageKind: "error" };
    setBox("manual-detail-message", message, "error");
    return;
  }
  const confirmedSensitiveDataReview = document.getElementById("manual-sensitive-review-confirmation")?.checked === true;
  if (!confirmedSensitiveDataReview) {
    const message = "機密情報とマスキングの確認にチェックしてください。";
    manualDetailState = { ...manualDetailState, message, messageKind: "error" };
    setBox("manual-detail-message", message, "error");
    return;
  }
  if (!window.confirm("確認済みの現在の下書きを公開しますか？ 公開版は後から直接変更できません。")) return;
  const expectedDraftRevisionId = manualDetailState.value?.draft?.id;
  const expectedContentVersion = manualDetailState.value?.draft?.contentVersion;
  if (!expectedDraftRevisionId || !expectedContentVersion) return;
  return runDetailMutation(
    (workspaceId, manualId) => requestJson("/api/workspaces/" + encodeURIComponent(workspaceId) + "/manuals/" + encodeURIComponent(manualId) + "/publish", { method: "POST", body: JSON.stringify({ expectedDraftRevisionId, expectedContentVersion, confirmedSensitiveDataReview }) }),
    "手順書を公開しました。",
    { invalidateManuals: true }
  );
}

function archiveManualFromUi() {
  const unsaved = captureManualDetailDrafts();
  if (Object.keys(unsaved).length > 0) {
    const message = "未保存の変更があります。すべて保存するか入力を元に戻してからアーカイブしてください。";
    manualDetailState = { ...manualDetailState, message, messageKind: "error" };
    setBox("manual-detail-message", message, "error");
    return;
  }
  const expectedUpdatedAt = manualDetailState.value?.manual?.updatedAt;
  if (!expectedUpdatedAt) return;
  if (!window.confirm("この手順書をアーカイブしますか？ 一覧から非表示になりますが、下書き・公開版・手順は削除されません。")) return;
  return runDetailMutation(
    (workspaceId, manualId) => requestJson("/api/workspaces/" + encodeURIComponent(workspaceId) + "/manuals/" + encodeURIComponent(manualId) + "/archive", { method: "POST", body: JSON.stringify({ expectedUpdatedAt }) }),
    "手順書をアーカイブしました。",
    { invalidateManuals: true, returnToListOnSuccess: true, resultUnknownToList: true }
  );
}

function restoreManualFromUi() {
  const expectedUpdatedAt = manualDetailState.value?.manual?.updatedAt;
  if (!expectedUpdatedAt) return;
  if (!window.confirm("この手順書をアーカイブから復元しますか？ アーカイブ前の状態に戻り、失効していない期限内の共有リンクは再び有効になります。")) return;
  return runDetailMutation(
    (workspaceId, manualId) => requestJson("/api/workspaces/" + encodeURIComponent(workspaceId) + "/manuals/" + encodeURIComponent(manualId) + "/restore", { method: "POST", body: JSON.stringify({ expectedUpdatedAt }) }),
    "手順書をアーカイブから復元しました。",
    { invalidateManuals: true, returnToListOnSuccess: true, resultUnknownToList: true, resultUnknownMessage: "復元結果を通常の一覧で確認してください。重ねて操作しないでください。" }
  );
}

function createManualDraftFromUi() {
  const expectedPublishedRevisionId = manualDetailState.value?.manual?.currentPublishedRevisionId;
  if (!expectedPublishedRevisionId) return;
  return runDetailMutation(
    (workspaceId, manualId) => requestJson("/api/workspaces/" + encodeURIComponent(workspaceId) + "/manuals/" + encodeURIComponent(manualId) + "/draft", { method: "POST", body: JSON.stringify({ expectedPublishedRevisionId }) }),
    "編集用の下書きを作成しました。",
    { invalidateManuals: true }
  );
}

function stepPayloadFromForm(form, isNew) {
  const type = form.elements.type.value;
  const isAction = type === "action";
  const payload = {
    type,
    title: String(form.elements.title.value || "").trim(),
    actionType: isAction ? form.elements.actionType.value || null : null,
    targetText: isAction ? String(form.elements.targetText.value || "").trim() || null : null,
    url: String(form.elements.url.value || "").trim() || null
  };
  const instruction = String(form.elements.instruction.value || "");
  if (!isNew || instruction) payload.instruction = instruction;
  if (!isNew) payload.expectedUpdatedAt = String(form.dataset.stepUpdatedAt || "");
  return payload;
}

function addManualStepFromUi(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const payload = stepPayloadFromForm(form, true);
  return runDetailMutation((workspaceId, manualId) => requestJson("/api/workspaces/" + encodeURIComponent(workspaceId) + "/manuals/" + encodeURIComponent(manualId) + "/steps", { method: "POST", body: JSON.stringify(payload) }), "手順を追加しました。", { excludeDraftKeys: ["new-step"] });
}

function updateManualStepFromUi(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const stepId = form.dataset.stepId;
  const payload = stepPayloadFromForm(form, false);
  return runDetailMutation((workspaceId, manualId) => requestJson("/api/workspaces/" + encodeURIComponent(workspaceId) + "/manuals/" + encodeURIComponent(manualId) + "/steps/" + encodeURIComponent(stepId), { method: "PATCH", body: JSON.stringify(payload) }), "手順を保存しました。", { excludeDraftKeys: ["step:" + stepId] });
}

function deleteManualStepFromUi(event) {
  const button = event.currentTarget;
  const stepId = button.dataset.stepId;
  const title = button.dataset.stepTitle || "この手順";
  if (!window.confirm("「" + title + "」を削除しますか？")) return;
  return runDetailMutation((workspaceId, manualId) => requestJson("/api/workspaces/" + encodeURIComponent(workspaceId) + "/manuals/" + encodeURIComponent(manualId) + "/steps/" + encodeURIComponent(stepId), { method: "DELETE" }), "手順を削除しました。", { excludeDraftKeys: ["step:" + stepId] });
}

function reorderManualStepFromUi(event) {
  const button = event.currentTarget;
  const stepId = button.dataset.stepId;
  const steps = [...(manualDetailState.value?.steps || [])];
  const index = steps.findIndex((step) => step.id === stepId);
  const direction = button.classList.contains("manual-step-up") ? -1 : 1;
  const targetIndex = index + direction;
  if (index < 0 || targetIndex < 0 || targetIndex >= steps.length) return;
  [steps[index], steps[targetIndex]] = [steps[targetIndex], steps[index]];
  return runDetailMutation((workspaceId, manualId) => requestJson("/api/workspaces/" + encodeURIComponent(workspaceId) + "/manuals/" + encodeURIComponent(manualId) + "/steps/reorder", { method: "POST", body: JSON.stringify({ orderedStepIds: steps.map((step) => step.id) }) }), "手順の順番を変更しました。");
}

function renderShell(session, notice = "", noticeKind = "notice", focusId = null) {
  if (currentScreen === "manuals" || currentScreen === "manual-detail") {
    renderManualShell(session, notice, noticeKind, focusId);
    return;
  }
  const workspaces = session.workspaces || [];
  restoreUncertainWorkspaceCreation(session.user?.id);
  const currentWorkspace = resolveCurrentWorkspace(session);
  prepareWorkspaceMembersState(session, currentWorkspace);
  const currentRole = currentWorkspace && workspaceMembersState &&
    workspaceMembersState.workspaceId === currentWorkspace.id
    ? workspaceMembersState.currentUserRole
    : null;
  const creationUncertain = uncertainWorkspaceCreation?.userId === session.user?.id;
  const creationInFlight = workspaceCreationInFlight?.userId === session.user?.id;
  const manualMigration = manualMigrationInProgress(session);
  const memberMigration = memberMigrationInProgress(session);
  const home = usesD1ManualSurface(session) && !manualMigration;
  const manage = home && currentWorkspace;
  const selectionLabel = home ? "確認するワークスペース" : "現在のワークスペース";
  const effectiveNotice = notice || (manualMigration ? "手順書機能は移行中のため、現在利用できません。" : "");
  const effectiveNoticeKind = notice ? noticeKind : (manualMigration ? "warning" : "notice");
  const rows = workspaces.map((workspace) =>
    (manage && workspace.id === currentWorkspace.id ? '<tr aria-current="true">' : '<tr>') +
      '<td><div class="workspace-name">' + escapeHtml(workspace.name) + '</div><div class="muted">' + escapeHtml(workspace.slug) + '</div></td>' +
      '<td><span class="badge">' + (manage && workspace.id === currentWorkspace.id ? "選択中" : escapeHtml(workspaceStatusLabels[workspace.status] || "状態不明")) + '</span></td>' +
      '<td>' + escapeHtml(workspace.created_at ? workspace.created_at.slice(0, 10) : "") + '</td>' +
    '</tr>'
  ).join("");
  const shellMessageClass = effectiveNotice
    ? effectiveNoticeKind === "error"
      ? "error-box show"
      : (creationUncertain || effectiveNoticeKind === "warning")
        ? "warning-box show"
        : "notice-box show"
    : "notice-box";
  const shellMessageRole = effectiveNoticeKind === "error" ? "alert" : "status";
  const shellMessageLive = effectiveNoticeKind === "error" ? "assertive" : "polite";

  app.innerHTML =
    '<section class="shell' + (home ? ' work-home' : '') + '">' +
      manualSidebarHtml(session, "workspace") +
      '<div id="screen-content" class="main" tabindex="-1">' +
        '<header class="topbar">' +
          '<div><h1 id="workspace-heading" tabindex="-1">ワークスペース</h1>' +
            (home ? '' : '<p>所属しているワークスペースだけが表示されます。</p>' +
              workspaceContext(currentWorkspace, currentRole, false)) +
          '</div>' +
          '<button id="reload-button" class="secondary-button" type="button">一覧を更新</button>' +
        '</header>' +
        '<div id="shell-message" class="' + shellMessageClass + '" role="' + shellMessageRole + '" aria-live="' + shellMessageLive + '" aria-atomic="true" tabindex="-1">' + escapeHtml(effectiveNotice) + '</div>' +
        '<div class="dashboard-grid">' +
          (home ? draftEntry(workspaces.length === 0) : '') +
          '<section id="workspace-overview" class="section" aria-labelledby="workspace-list-heading">' +
            '<div class="section-header"><h2 id="workspace-list-heading">' +
              (home ? 'メンバーと配布リンク' : '所属ワークスペース') +
              '</h2><span class="badge">' + (home ? '所属 ' : '') + workspaces.length + '件</span></div>' +
            (workspaces.length > 0
              ? (manage ? '<div class="workspace-tools">' : '') +
                '<div class="workspace-selector field">' +
                  '<label for="current-workspace">' + selectionLabel + '</label>' +
                  '<select id="current-workspace"' + (currentWorkspace ? '' : ' disabled') + '>' +
                    workspaces.map((workspace) =>
                      '<option value="' + escapeHtml(workspace.id) + '"' +
                        (workspace.id === currentWorkspace?.id ? ' selected' : '') +
                        (workspace.status !== 'active' ? ' disabled' : '') + '>' +
                        escapeHtml((manage ? workspace.slug + '　' + workspace.name : workspace.name + '（' + workspace.slug + '）') +
                          (workspace.status === 'active' ? '' : '（停止中）')) +
                      '</option>'
                    ).join('') +
                  '</select>' +
                  (manage ? '<p class="muted">ここで選んでも原稿の保存先は変わりません。</p>' + workspaceContext(currentWorkspace, currentRole, true)
                    : currentWorkspace
                      ? '<p class="muted">現在選択中：' + escapeHtml(currentWorkspace.name) + '</p>'
                      : '<p class="muted">利用中のワークスペースがありません。管理者に確認してください。</p>') +
                '</div>' +
                (manage
                  ? '<div class="share-entry">' +
                      '<div><strong>配布リンク</strong>' + workspaceIdentity(currentWorkspace) + '</div>' +
                      '<button type="button" id="workspace-shares" class="secondary-button" aria-describedby="workspace-target">配布リンクを確認・停止</button>' +
                      '<div><p>送付先は配布時の記録で確認してください。</p>' +
                        '<p>権限を変えてもリンクは停止されません。交代前に不要なリンクを停止してください。</p></div>' +
                    '</div></div><details class="home-directory"><summary>所属一覧と作成日を確認</summary>'
                  : '') +
                '<div class="table-scroll" role="region" tabindex="0" aria-label="所属ワークスペース一覧">' +
                  '<table class="table"><caption class="visually-hidden">所属ワークスペース一覧</caption><thead><tr><th scope="col">名前</th><th scope="col">状態</th><th scope="col">作成日</th></tr></thead><tbody>' + rows + '</tbody></table>' +
                '</div>' + (manage ? '</details>' : '')
              : '<div class="empty" role="status"><strong>まだ所属しているワークスペースはありません。</strong><br>' +
                (home ? 'メンバーと一緒に使う場合は新しく作成するか、参加コードを発行します。' : '最初のワークスペースを作成してください。手順書はワークスペース内に保存されます。') + '</div>') +
          '</section>' +
          (manage ? renderWorkspaceMembers(currentWorkspace) : '') +
          (creationInFlight
            ? '<section class="workspace-form" aria-labelledby="workspace-creating-title" aria-busy="true">' +
                '<h2 id="workspace-creating-title">ワークスペースを作成中</h2>' +
                '<p>URL用ID「' + escapeHtml(workspaceCreationInFlight.slug) + '」を作成しています。完了するまでお待ちください。</p>' +
                '<p class="notice-box show" role="status" aria-live="polite">重複を防ぐため、新しい作成は一時停止しています。</p>' +
              '</section>'
            : creationUncertain
              ? '<section class="workspace-form" aria-labelledby="workspace-uncertain-title">' +
                '<h2 id="workspace-uncertain-title">作成結果を確認中</h2>' +
                '<p>URL用ID「' + escapeHtml(uncertainWorkspaceCreation.slug) + '」の処理結果をまだ確認できません。</p>' +
                '<p class="warning-box show">重複を防ぐため、新しい作成は停止しています。「一覧を更新」を押し、一覧で結果を確認してください。</p>' +
              '</section>'
            : '<form id="workspace-form" class="workspace-form" novalidate>' +
                '<h2>ワークスペース作成</h2>' +
                '<p>作成したユーザーが管理責任者になります。</p>' +
                '<div id="workspace-message" class="error-box" role="alert" aria-live="assertive" tabindex="-1"></div>' +
                '<div class="field">' +
                  '<label for="workspace-name">名前</label>' +
                  '<input id="workspace-name" name="name" data-max-code-points="64" required placeholder="例：営業部">' +
                '</div>' +
                '<div class="field">' +
                  '<label for="workspace-slug">URL用ID</label>' +
                  '<input id="workspace-slug" name="slug" data-max-normalized-length="63" inputmode="url" autocapitalize="none" required pattern="[a-z0-9][a-z0-9-]{1,61}[a-z0-9]" aria-describedby="workspace-slug-help" placeholder="例：sales-team">' +
                  '<span id="workspace-slug-help" class="muted">半角英数字とハイフンを使い、3〜63文字で入力してください。</span>' +
                '</div>' +
                '<button class="' + (manage ? 'secondary-button' : 'primary-button') + '" type="submit">ワークスペースを作成</button>' +
              '</form>') +
          (memberMigration
            ? '<section class="section join-code-section" aria-labelledby="join-code-heading"><div class="section-header"><div><h2 id="join-code-heading">自分の参加コード</h2></div></div><div class="warning-box show" role="status" aria-live="polite">参加コードの発行はメンバー管理の移行が完了するまで利用できません。</div></section>'
            : renderWorkspaceJoinCodeIssuer()) +
          (manage ? '' : renderWorkspaceMembers(currentWorkspace)) +
        '</div>' +
      '</div>' +
    '</section>';

  document.getElementById("logout-button").addEventListener("click", logout);
  wireManualNavigation(currentWorkspace);
  document.getElementById("reload-button").addEventListener("click", reloadWorkspaces);
  document.getElementById("workspace-form")?.addEventListener("submit", createWorkspace);
  const workspaceNameField = document.getElementById("workspace-name");
  let workspaceNameComposing = false;
  const enforceWorkspaceNameLimit = () => {
    clearWorkspaceFieldError(workspaceNameField);
    if (!limitWorkspaceNameCodePoints(workspaceNameField)) {
      clearWorkspaceLimitMessage("ワークスペース名は64文字以内で入力してください。");
    }
  };
  workspaceNameField?.addEventListener("compositionstart", () => { workspaceNameComposing = true; });
  workspaceNameField?.addEventListener("compositionend", () => {
    workspaceNameComposing = false;
    enforceWorkspaceNameLimit();
  });
  workspaceNameField?.addEventListener("input", () => {
    if (!workspaceNameComposing) enforceWorkspaceNameLimit();
  });
  const workspaceSlugField = document.getElementById("workspace-slug");
  workspaceSlugField?.addEventListener("input", () => {
    clearWorkspaceFieldError(workspaceSlugField);
    if (!limitWorkspaceSlugLength(workspaceSlugField)) {
      clearWorkspaceLimitMessage("URL用IDは63文字以内で入力してください。");
    }
  });
  document.getElementById("current-workspace")?.addEventListener("change", selectCurrentWorkspace);
  for (const id of ["workspace-shares", "member-shares"]) {
    const trigger = document.getElementById(id);
    if (currentWorkspace && trigger) {
      labelShareTrigger(trigger, currentWorkspace.id);
      trigger.addEventListener("click", () => openWorkspaceShares(currentWorkspace, trigger));
    }
  }
  // The library points at the workspace selector. Following a link never
  // loads the inventory or chooses a workspace on somebody's behalf.
  if (!inventoryAnchorHandled && window.location?.hash === "#workspace-shares") {
    inventoryAnchorHandled = true;
    if (!focusId && !effectiveNotice) document.getElementById("workspace-shares")?.focus();
  }
  if (home && !recordingAnchorHandled && window.location?.hash === "#recording-guide") {
    recordingAnchorHandled = true;
    if (!effectiveNotice && !focusId && !recordingGuide?.open) {
      const guide = app.querySelector?.(".draft-entry .recording-help");
      guide?.focus();
      guide?.click();
    }
  }
  document.getElementById("members-reload-button")?.addEventListener("click", () => {
    if (currentWorkspace?.id) loadWorkspaceMembers(currentWorkspace.id, { focusId: "members-reload-button" });
  });
  document.getElementById("member-add-form")?.addEventListener("submit", addWorkspaceMember);
  document.getElementById("member-role")?.addEventListener("change", (event) => {
    const field = event.currentTarget;
    if (field.isConnected === false || workspaceMembersState?.status !== "loaded") return;
    field.setCustomValidity?.("");
    workspaceMembersState.addDraftRole = memberJoinRoles.includes(field.value) ? field.value : "";
    const submit = document.getElementById("member-add-submit");
    if (submit) submit.textContent = memberAddLabel(workspaceMembersState.addDraftRole);
  });
  document.getElementById("member-join-code")?.addEventListener("input", (event) => {
    if (event.currentTarget.isConnected === false || workspaceMembersState?.status !== "loaded") return;
    clearWorkspaceMemberJoinCodeError(event.currentTarget);
    limitWorkspaceMemberJoinCodeLength(event.currentTarget);
  });
  document.getElementById("issue-join-code-button")?.addEventListener("click", issueWorkspaceJoinCode);
  document.getElementById("copy-join-code-button")?.addEventListener("click", copyWorkspaceJoinCode);
  for (const member of workspaceMembersState?.members || []) {
    document.getElementById("member-save-" + member.userId)?.addEventListener("click", () => updateWorkspaceMemberFromUi(member.userId, false));
    document.getElementById("member-transfer-" + member.userId)?.addEventListener("click", () => transferWorkspaceOwnershipFromUi(member.userId));
    document.getElementById("member-stop-" + member.userId)?.addEventListener("click", () => updateWorkspaceMemberFromUi(member.userId, true));
  }
  // An unrelated migration notice stays visible without sending a person
  // correcting the member form back to the top of the workspace.
  const target = focusId && document.getElementById(focusId);
  if (!notice && target && focusId.startsWith("member")) target.focus();
  else if (effectiveNotice) document.getElementById("shell-message").focus();
  else if (target) target.focus();
}

async function reloadWorkspaces(event) {
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = "更新中";
  button.setAttribute("aria-busy", "true");
  try {
    await loadSession({ preserveShell: true });
  } finally {
    if (document.getElementById("reload-button") === button) {
      button.disabled = false;
      button.textContent = "一覧を更新";
      button.removeAttribute("aria-busy");
    }
  }
}

async function loadSession(options = {}) {
  const requestSessionGeneration = sessionGeneration;
  const requestReloadSequence = ++sessionReloadSequence;
  try {
    const session = await requestJson("/api/session", {}, true, options.requestAccessMode ?? isAccessModeSession());
    if (requestSessionGeneration !== sessionGeneration || requestReloadSequence !== sessionReloadSequence) return;
    if (session.authMode === "product") productAuthSessionSeen = true;
    const sessionChanged = !session.user?.id || currentSession?.user?.id !== session.user?.id ||
      currentSession.authMode !== session.authMode;
    if (sessionChanged) {
      replaceCurrentSession(session);
    } else {
      refreshWorkspaceSession(session);
    }
    const pendingJoinCodeIssuance = pendingWorkspaceJoinCodeIssuance?.userId === session.user?.id
      ? pendingWorkspaceJoinCodeIssuance
      : null;
    if (pendingJoinCodeIssuance) pendingJoinCodeIssuance.authReconciled = true;
    const pendingMemberReconciliation = pendingWorkspaceMemberMutation?.userId === session.user?.id &&
      (session.workspaces || []).some((workspace) =>
        workspace.id === pendingWorkspaceMemberMutation.workspaceId && workspace.status === "active"
      )
      ? pendingWorkspaceMemberMutation
      : null;
    if (pendingMemberReconciliation) {
      pendingWorkspaceMemberMutation.authReconciled = true;
      currentWorkspaceSelection = {
        userId: session.user.id,
        workspaceId: pendingMemberReconciliation.workspaceId
      };
    } else if (pendingWorkspaceMemberMutation?.userId === session.user?.id) {
      pendingWorkspaceMemberMutation = null;
    }
    restoreUncertainWorkspaceCreation(session.user?.id);
    let notice = "";
    if (uncertainWorkspaceCreation?.userId === session.user?.id) {
      const created = (session.workspaces || []).find(
        (workspace) => workspace.slug === uncertainWorkspaceCreation.slug
      );
      if (created) {
        if (
          workspaceCreationInFlight?.userId === session.user?.id &&
          workspaceCreationInFlight.slug === created.slug
        ) {
          workspaceCreationInFlight.confirmed = true;
          workspaceCreationInFlight = null;
        }
        clearUncertainWorkspaceCreation();
        notice = "作成済みのワークスペースを一覧で確認できました。";
      } else {
        notice = "作成結果をまだ一覧で確認できません。時間をおいて、もう一度一覧を更新してください。";
      }
    }
    if (!notice && options.preserveShell) notice = "一覧を更新しました。";
    const members = workspaceMembersState;
    const refreshRole = options.preserveShell && !sessionChanged && usesD1ManualSurface(session) && !memberMigrationInProgress(session) &&
      !pendingMemberReconciliation && members?.userId === session.user?.id && ["loaded", "error", "loading"].includes(members?.status) &&
      session.workspaces?.some(w => w.id === members.workspaceId && w.status === "active") &&
      currentWorkspaceSelection?.workspaceId === members.workspaceId;
    if (refreshRole) {
      await loadWorkspaceMembers(members.workspaceId, { refreshRole: true, notice, focusId: "reload-button" });
      if (currentSession !== session || requestReloadSequence !== sessionReloadSequence ||
          currentWorkspaceSelection?.workspaceId !== members.workspaceId) return;
    } else if (options.preserveShell && !sessionChanged) {
      renderPreservingWorkspaceDraft(notice, "notice", options.focusId || null);
    } else {
      renderShell(currentSession, notice, "notice", options.focusId || null);
    }
    if (pendingJoinCodeIssuance?.settled) await finalizeWorkspaceJoinCodeIssuance(pendingJoinCodeIssuance);
    if (pendingMemberReconciliation?.settled) await reconcilePendingWorkspaceMemberMutation(pendingMemberReconciliation);
    if (options.preserveShell) document.getElementById("reload-button")?.focus();
  } catch (error) {
    if (requestSessionGeneration !== sessionGeneration || requestReloadSequence !== sessionReloadSequence) return;
    if (isTerminalAccessAuthorizationError(error)) {
      replaceCurrentSession(null);
      renderLoadFailure("ワークスペースを表示できません", "このアカウントでは利用できません。管理者に確認してください。");
      return;
    }
    if (options.preserveShell && currentSession && !isTerminalSessionError(error)) {
      const message = error.code === "WORKSPACES_LIMIT_EXCEEDED"
        ? "所属ワークスペースが多いため一覧を更新できませんでした。表示中の一覧は更新前です。管理者に整理を依頼してください。"
        : error.status === 403
          ? "一覧を更新する権限を確認できませんでした。表示中の一覧は更新前です。もう一度ログインするか、管理者に確認してください。"
          : "一覧を更新できませんでした。表示中の一覧は更新前です。通信環境を確認して、もう一度お試しください。";
      if (error.status === 403 && currentWorkspaceSelection?.workspaceId) {
        workspaceMemberRequestSequence += 1;
        pendingWorkspaceMemberMutation = null;
        workspaceMembersState = {
          userId: currentSession.user?.id,
          workspaceId: currentWorkspaceSelection.workspaceId,
          status: "error",
          currentUserRole: null,
          members: [],
          message: "現在の権限を確認できませんでした。もう一度ログインするか、管理者に確認してください。",
          messageKind: "error",
          addDraftRole: "",
          addDraftJoinCode: "",
          addJoinCodeError: ""
        };
      }
      renderPreservingWorkspaceDraft(message, error.status === 403 ? "error" : "warning");
      return;
    }
    if (isAccessReauthenticationError(error)) {
      replaceCurrentSession(null);
      renderAccessReauthentication();
      return;
    }
    if (isTerminalSessionError(error)) {
      replaceCurrentSession(null);
      let message = "";
      if (error.code === "SESSION_INVALID") {
        message = "ログイン状態を確認できません。もう一度ログインしてください。";
      } else if (error.code !== "SESSION_REQUIRED") {
        message = "セッションの有効期限が切れました。もう一度ログインしてください。";
      }
      renderLogin(message);
      return;
    }
    if (error.status === 0) {
      if (["AUTH_LOCK_UNAVAILABLE", "AUTH_COORDINATION_UNAVAILABLE"].includes(error.code)) {
        renderLoadFailure("このブラウザでは安全に続行できません", error.message);
        return;
      }
      renderLoadFailure("サーバーに接続できません", error.message);
      return;
    }
    if (error.status === 403) {
      renderLoadFailure("ワークスペースを表示できません", "表示する権限を確認できませんでした。もう一度ログインするか、管理者に確認してください。");
      return;
    }
    renderLoadFailure("サービスを読み込めません", error.message);
  }
}

async function createWorkspace(event) {
  event.preventDefault();
  if (uncertainWorkspaceCreation?.userId === currentSession?.user?.id) return;
  if (workspaceCreationInFlight?.userId === currentSession?.user?.id) return;
  if (event.currentTarget.getAttribute?.("aria-busy") === "true" || event.currentTarget["aria-busy"] === "true") return;
  clearBox("workspace-message");
  const validationError = validateWorkspaceForm(event.currentTarget);
  updateWorkspaceFieldErrors(event.currentTarget, validationError);
  if (validationError) {
    setBox("workspace-message", validationError.message, "error");
    validationError.field?.focus?.();
    return;
  }
  const button = event.currentTarget.querySelector("button");
  button.disabled = true;
  button.textContent = "作成中";
  event.currentTarget.setAttribute("aria-busy", "true");
  const requestSessionGeneration = sessionGeneration;
  const requestUserId = currentSession?.user?.id;
  const submittedWorkspace = {
    userId: requestUserId,
    name: event.currentTarget.elements.name.value.trim(),
    slug: event.currentTarget.elements.slug.value.trim().toLowerCase(),
    confirmed: false
  };
  workspaceCreationInFlight = submittedWorkspace;
  saveUncertainWorkspaceCreation(submittedWorkspace);
  let workspaceCreated = false;
  let requestWorkspaceSequence = ++sessionReloadSequence;
  try {
    const creationResult = await requestJson("/api/workspaces", {
      method: "POST",
      body: JSON.stringify({
        name: submittedWorkspace.name,
        slug: submittedWorkspace.slug
      })
    });
    if (!creationResult || typeof creationResult.workspaceId !== "string" || !workspaceIdPattern.test(creationResult.workspaceId)) {
      throw new AppRequestError(
        "作成処理の結果を確認できませんでした。重ねて作成せず、一覧を更新して確認してください。",
        502,
        "WORKSPACE_CREATE_RESULT_UNKNOWN"
      );
    }
    workspaceCreated = true;
    if (requestSessionGeneration !== sessionGeneration) {
      if (workspaceCreationInFlight === submittedWorkspace) workspaceCreationInFlight = null;
      if (currentSession?.user?.id === requestUserId) loadSession();
      return;
    }
    requestWorkspaceSequence = ++sessionReloadSequence;
    const session = await requestJson("/api/session");
    if (requestSessionGeneration !== sessionGeneration || requestWorkspaceSequence !== sessionReloadSequence) {
      if (workspaceCreationInFlight === submittedWorkspace) workspaceCreationInFlight = null;
      if (currentSession?.user?.id === requestUserId) loadSession();
      return;
    }
    if (session.user?.id !== requestUserId) {
      replaceCurrentSession(session);
      renderShell(currentSession);
      return;
    }
    refreshWorkspaceSession(session);
    if (workspaceCreationInFlight === submittedWorkspace) workspaceCreationInFlight = null;
    const created = (session.workspaces || []).some((workspace) => workspace.slug === submittedWorkspace.slug);
    if (
      created &&
      uncertainWorkspaceCreation?.userId === submittedWorkspace.userId &&
      uncertainWorkspaceCreation.slug === submittedWorkspace.slug
    ) {
      clearUncertainWorkspaceCreation();
    }
    renderShell(
      currentSession,
      created
        ? "ワークスペースを作成しました。"
        : "ワークスペースは作成されました。重ねて作成せず、一覧を更新して確認してください。",
      created ? "notice" : "warning"
    );
  } catch (error) {
    if (submittedWorkspace.confirmed) {
      if (
        uncertainWorkspaceCreation?.userId === submittedWorkspace.userId &&
        uncertainWorkspaceCreation.slug === submittedWorkspace.slug
      ) {
        clearUncertainWorkspaceCreation();
      }
      return;
    }
    const resultUnknown = !workspaceCreated && (
      error.code === "WORKSPACE_CREATE_RESULT_UNKNOWN" ||
      error.code === "NETWORK_ERROR" ||
      error.code === "INVALID_RESPONSE" ||
      (error.status >= 500 && ![
        "WORKSPACE_CREATE_FAILED",
        "WORKSPACE_CREATE_SERVICE_UNAVAILABLE"
      ].includes(error.code))
    );
    if (resultUnknown) {
      if (currentSession?.user?.id === requestUserId) {
        saveUncertainWorkspaceCreation(submittedWorkspace);
        if (workspaceCreationInFlight === submittedWorkspace) workspaceCreationInFlight = null;
        if (requestSessionGeneration !== sessionGeneration) {
          loadSession();
          return;
        }
        renderShell(
          currentSession,
          "作成処理の結果を確認できませんでした。重ねて作成せず、一覧を更新して確認してください。"
        );
      }
      return;
    }
    if (!workspaceCreated && uncertainWorkspaceCreation?.userId === requestUserId && uncertainWorkspaceCreation.slug === submittedWorkspace.slug) {
      clearUncertainWorkspaceCreation();
    }
    if (isTerminalAccessAuthorizationError(error)) {
      if (workspaceCreationInFlight === submittedWorkspace) workspaceCreationInFlight = null;
      replaceCurrentSession(null);
      renderLoadFailure("ワークスペースを表示できません", "このアカウントでは利用できません。管理者に確認してください。");
      return;
    }
    if (error.status === 401) {
      if (workspaceCreationInFlight === submittedWorkspace) workspaceCreationInFlight = null;
      await loadSession();
      return;
    }
    if (requestSessionGeneration !== sessionGeneration) {
      if (workspaceCreationInFlight === submittedWorkspace) workspaceCreationInFlight = null;
      if (currentSession?.user?.id === requestUserId) renderShell(currentSession, error.message, "warning");
      return;
    }
    if (requestWorkspaceSequence !== sessionReloadSequence) {
      if (workspaceCreationInFlight === submittedWorkspace) workspaceCreationInFlight = null;
      if (currentSession?.user?.id === requestUserId) renderShell(currentSession, error.message, "warning");
      return;
    }
    if (workspaceCreated) {
      if (workspaceCreationInFlight === submittedWorkspace) workspaceCreationInFlight = null;
      renderShell(
        currentSession,
        "ワークスペースは作成されましたが、最新の一覧を取得できませんでした。「一覧を更新」をお試しください。",
        "warning"
      );
      return;
    }
    if (workspaceCreationInFlight === submittedWorkspace) workspaceCreationInFlight = null;
    setBox("workspace-message", error.message, "error");
  } finally {
    if (workspaceCreationInFlight === submittedWorkspace) workspaceCreationInFlight = null;
    button.disabled = false;
    button.textContent = "ワークスペースを作成";
    event.currentTarget.removeAttribute?.("aria-busy");
  }
}

async function logout() {
  const requestAccessMode = isAccessModeSession();
  clearBox("shell-message");
  const button = document.getElementById("logout-button");
  button.disabled = true;
  button.textContent = "ログアウト中";
  button.setAttribute("aria-busy", "true");
  ++sessionGeneration;
  replaceCurrentSession(null);
  if (requestAccessMode) renderAuthenticationReload();
  else renderLogin();
  const logoutStateGeneration = sessionGeneration;
  try {
    let requestAuthenticationVersion;
    if (requestAccessMode) {
      // Accessのフェンスと通知はlock待機より先に行う。兄弟タブが保護shellを表示し続けないようにし、
      // lock取得後の再照合・成功・結果不明の通知まで、このlogout固有のversionを保持する。
      try {
        requestAuthenticationVersion = advanceAuthenticationVersion();
      } catch (error) {
        // versionを保存できない場合も、versionなしの通知を送って兄弟タブを安全側へ倒す。
        announceAuthenticationChange("reauthentication-required");
        throw error;
      }
      announceAuthenticationChange("reauthentication-required");
    } else {
      requestAuthenticationVersion = readAuthenticationVersion();
    }
    const logoutSent = await logoutWithAuthenticationLock(requestAuthenticationVersion, requestAccessMode);
    if (!logoutSent) {
      renderAuthenticationReload();
      await loadSession({ requestAccessMode });
      return;
    }
    if (logoutSent.redirectUrl) {
      window.location.assign(logoutSent.redirectUrl);
      return;
    }
    if (logoutStateGeneration !== sessionGeneration) return;
    // Product logout already rendered the login screen before waiting for the
    // revoke response. Keep that DOM so a user can finish provider loading or
    // enter a password while the response is in flight.
    if (requestAccessMode) renderAccessLogoutComplete();
  } catch (error) {
    if (logoutStateGeneration !== sessionGeneration) return;
    if (isAccessReauthenticationError(error)) {
      renderAccessReauthentication();
      return;
    }
    if (requestAccessMode) {
      const message = error.code === "NETWORK_ERROR"
        ? "サーバーに接続できず、ログアウトを完了できませんでした。通信環境を確認して、もう一度お試しください。"
        : error.message || "サーバーの応答を確認できず、ログアウトを完了できませんでした。時間をおいて、もう一度お試しください。";
      renderAccessLogoutFailure(message);
      return;
    }
    if (["AUTH_LOCK_UNAVAILABLE", "AUTH_COORDINATION_UNAVAILABLE"].includes(error.code)) {
      renderLogin(error.message);
      return;
    }
    if (error.code !== "LOGOUT_REVOKE_FAILED") {
      const message = error.code === "NETWORK_ERROR"
        ? "サーバーに接続できず、ログアウトを完了できませんでした。通信環境を確認して、もう一度お試しください。"
        : "サーバーの応答を確認できず、ログアウトを完了できませんでした。時間をおいて、もう一度お試しください。";
      renderLogin(message);
      return;
    }
    renderLogin(error.message);
  } finally {
    const activeButton = document.getElementById("logout-button");
    if (activeButton) {
      activeButton.disabled = false;
      activeButton.textContent = "ログアウト";
      activeButton.removeAttribute("aria-busy");
    }
  }
}

async function startApp() {
  const params = new URLSearchParams(window.location.search);
  if (window.location.pathname !== "/" || params.get("auth") !== "complete") return loadSession();
  // OAuth callback has already changed the shared HttpOnly cookie. Use the
  // password-login fence before resuming any workspace/claim/output screen.
  renderAuthenticationReload();
  try {
    try {
      await withAuthenticationLock(async () => advanceAuthenticationVersion());
    } finally {
      // Even unavailable coordination must invalidate sibling tabs' old UI.
      announceAuthenticationChange();
    }
    const returnPath = params.get("return");
    window.location.replace(["/", "/manuals", "/onboarding/continue"].includes(returnPath) ? returnPath : "/");
  } catch (error) {
    renderLogin(error.message);
  }
}

startApp();
`;
