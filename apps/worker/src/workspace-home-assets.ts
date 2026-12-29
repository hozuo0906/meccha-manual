// Personal drafts and the selected membership have different scopes.
// These styles only apply to the authenticated D1 home, never to a guest or manual.
export const WORKSPACE_HOME_CSS = `
.work-home {
  --primary:#076b66;--primary-strong:#065652;--muted:#486069;--border:#d5e3e5;
  --shadow:0 4px 16px #18303905;--gutter:clamp(16px,2vw,24px);
  background:#f6f9fa;line-height:1.6;overflow-wrap:anywhere
}
.work-home .sidebar {background:#102d34;border:none;padding:24px 18px;min-width:0}
.work-home .brand {gap:10px;padding-inline:4px;letter-spacing:.01em}
.work-home .brand .logo-mark {width:36px;height:36px;flex:none;border:1px solid #62b8b1;border-radius:11px;background:#08756e}
.work-home .nav {gap:6px}
.work-home .nav-item {font-size:15px;color:#d8e7e9;min-height:48px;padding:8px 14px;gap:12px}
.work-home .nav-item:hover {background:#244149;color:#fff}
.work-home .nav-item.active {background:#255159;color:white;font-weight:650;box-shadow:inset 3px 0 #70d8c2}
.work-home .nav-item[aria-disabled=true] {color:#ccdddd;justify-content:flex-start}
.home-icon {width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round;flex:none}
.work-home .nav-scope {color:#bdd5d9}
.work-home .user-box {padding:16px 4px 0;border-top:1px solid #38545a;color:#d1e4e7}
.work-home .user-box button {color:#ecf8f7;background:none;border-color:#6c9195}
.work-home .user-box button:hover {background:#244149}
.work-home .main {width:100%;max-width:1216px;margin:0 auto;padding:24px clamp(18px,3vw,48px) 48px}
.work-home .topbar {display:flex;align-items:center;gap:12px;margin-bottom:18px;flex-wrap:wrap}
.work-home .topbar h1 {margin:0;font-size:clamp(22px,2.15vw,28px)}
.work-home :is(button,select,input,.draft-action) {min-height:44px}
.work-home :is(input,select) {max-width:100%;min-width:0;border-color:#668581;color:#163139}
.work-home :is(input,select):disabled {color:#485b5e;background:#f3f6f7}
.work-home .secondary-button {border-color:#668581;color:#184449;font-weight:600}
.work-home .secondary-button:hover {background:#eef8f8;border-color:#226969}
.work-home :is(.primary-button,.secondary-button):disabled {color:#536469;background:#edf2f4;border-color:#c4d1d4}
.work-home :is(.primary-button,.secondary-button,.draft-action):focus-visible,
.work-home :is(a,summary,button,input,select,[tabindex]):focus-visible {outline:3px solid #195de4;outline-offset:3px;box-shadow:0 0 0 3px white}
.work-home .sidebar :is(a,button):focus-visible {outline-color:white;box-shadow:0 0 0 3px #091f28}
.work-home #shell-message.show {margin:0 0 16px}
.work-home .dashboard-grid {grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;gap:18px}
.work-home .dashboard-grid > * {min-width:0;border-radius:14px}
.work-home .dashboard-grid :is(h2,h3) {line-height:1.45}
.work-home .dashboard-grid h2 {font-size:18px}
.work-home .dashboard-grid .section-header {gap:10px;flex-wrap:wrap;padding:16px var(--gutter)}
.work-home .section-header p {margin:4px 0 0;font-size:14px}
.draft-entry {
  grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:20px;
  padding:var(--gutter);border:1px solid #b9ded8;background:linear-gradient(116deg,#e6f6f5,#f0f9f4);color:#164344
}
.work-home .draft-entry h2 {font-size:clamp(19px,1.7vw,22px);letter-spacing:-.015em;margin:0}
.draft-entry p {margin:6px 0 0;font-size:14px;color:#365959;text-wrap:pretty}
.draft-actions {display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;flex-shrink:0}
.draft-actions :is(button,a) {display:inline-flex;align-items:center;gap:8px;justify-content:center;padding:10px 14px;min-height:46px;font-weight:650;font-size:15px;text-decoration:none}
.draft-actions .recording-help svg:last-child {margin:0}
.draft-action {background:white;border:1px solid #668581;border-radius:8px;color:#0d514e}
.draft-action:hover {background:#f0fbfa;border-color:#075d5b}
.work-home #workspace-overview {grid-column:1/-1;container:workspace-card / inline-size}
.work-home .workspace-tools {display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}
.work-home .workspace-selector {margin:0;padding:18px var(--gutter);display:grid;gap:6px;grid-template-columns:minmax(0,1fr)}
.work-home .workspace-selector label {font-size:15px}
.work-home .workspace-selector p {font-size:14px;margin:0}
.work-home #current-workspace {width:100%;text-overflow:ellipsis;background-color:#fff}
.work-home .context-summary {margin:0;display:grid;gap:6px;color:#415c63;font-size:14px}
.work-home .selected-name {display:flex;gap:2px 8px;align-items:baseline;flex-wrap:wrap;min-width:0;color:#184d51;font-size:15px}
.work-home .selected-name bdi {min-width:0;overflow-wrap:anywhere}
.work-home .share-entry > div {max-width:100%;min-width:0}
.work-home .share-entry > div:last-child p {margin:0;font-size:13px}
.work-home .share-entry > div:last-child p+p {margin-top:4px}
.work-home #workspace-target .workspace-key {font-weight:650;font-size:14px}
.work-home .workspace-key {font-family:ui-monospace,monospace;color:#385763;font-size:13px;letter-spacing:0}
.work-home .share-entry {display:grid;gap:12px;justify-items:start;margin:0;padding:18px var(--gutter);background:none;border:none;border-radius:0;position:relative}
.work-home .share-entry::before {content:"";position:absolute;inset:18px auto 18px 0;border-left:1px solid var(--border)}
.work-home .share-entry strong {font-size:15px;color:var(--text)}
.work-home .share-entry p {text-wrap:pretty;margin-top:6px;line-height:1.65}
.work-home .share-entry button {gap:8px}
.work-home .home-directory {border-top:1px solid var(--border)}
.work-home .home-directory summary {
  cursor:pointer;min-height:46px;padding:12px var(--gutter);line-height:1.6;font-size:14px;color:#135c5b;
  font-weight:600;list-style-position:inside
}
.work-home .home-directory summary:hover {background:#f2f8f8}
.work-home :is(.home-directory summary,.table-scroll):focus-visible {outline-offset:-4px}
.work-home .home-directory .table-scroll {max-height:22rem;overflow:auto}
.work-home tr[aria-current=true] {background:#eff8f6}
.work-home .home-directory td:nth-child(n+2) {white-space:nowrap}
.work-home .home-directory td:first-child {width:56%;overflow-wrap:anywhere}
.work-home .members-section {scroll-margin-block:18px}
.work-home .members-section.members-idle {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 18px;padding:16px var(--gutter)}
.work-home .members-idle > * {margin:0}
.work-home .members-idle .section-header {padding:0;border:0;min-width:0}
.work-home .workspace-form {padding:var(--gutter)}
.work-home .workspace-form :is(p,.muted),.work-home .join-code-section {font-size:14px}
.work-home .workspace-form .field {margin:0 0 16px}
.work-home .workspace-form input {font-size:16px}
.work-home .workspace-form [type=submit] {min-height:44px}
.work-home .join-code-section .warning-box {background:#fcf8ea;color:#614710;border-color:#e6d9b6}
.work-home .join-code-section button {max-width:calc(100% - 40px)}
@container workspace-card (max-width:680px) {
  .work-home .workspace-tools {grid-template-columns:minmax(0,1fr)}
  .work-home .share-entry {padding-top:14px}
  .work-home .share-entry::before {inset:0 var(--gutter) auto;border:none;border-top:1px solid var(--border)}
}
@container workspace-card (max-width:435px) {
  .work-home .home-directory :is(th,td) {font-size:13px;padding:12px 8px}
  .work-home .home-directory td:first-child {width:auto}
  .work-home .home-directory .badge {padding-inline:5px}
  .work-home .share-entry button {width:100%;justify-content:center}
}
@media(min-width:901px) {
  .work-home .sidebar {position:sticky;top:0;height:100dvh;min-height:0;align-self:start;overflow:auto}
}
@media(max-width:1150px) {
  .work-home .draft-entry {flex-direction:column;align-items:flex-start;gap:14px}
}
@media(max-width:985px) {
  .work-home .dashboard-grid {grid-template-columns:minmax(0,1fr)}
}
@media(max-width:900px) {
  .work-home {display:block}
  .work-home .sidebar {grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto auto;align-items:center;padding:10px 16px 6px;gap:6px 12px}
  .work-home .brand {padding:0}
  .work-home .user-box {grid-column:2;grid-row:1;border:none;padding:0;min-width:0;max-width:46vw}
  .work-home .nav {grid-column:1/-1;display:flex;gap:4px;flex-wrap:wrap}
  .work-home .nav-item {flex:1 1 auto;justify-content:center;padding:5px 10px;gap:8px;width:auto;font-size:14px;min-height:44px}
  .work-home .nav-item.active {box-shadow:inset 0 -3px #70d8c2}
  .work-home .nav-scope {margin-left:0}
  .work-home .main {padding:18px var(--gutter) 36px}
}
@media(max-width:635px) {
  .work-home .sidebar {padding:6px 12px;gap:4px 6px}
  .work-home .sidebar .brand {font-size:13px;gap:6px}
  .work-home .sidebar .brand .logo-mark {width:28px;height:28px}
  .work-home .sidebar .user-box > span {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .work-home .sidebar .user-box > button {padding-inline:9px}
  .work-home .nav {gap:3px}
  .work-home .nav-item,.work-home .nav-item:has(.nav-scope) {padding:4px 6px;gap:0 4px;font-size:13px;line-height:1.35}
  .work-home .nav-item .home-icon {display:none}
  .work-home .nav-item .nav-scope {font-size:11px}
  .work-home .dashboard-grid {gap:14px}
  .work-home .topbar {margin-bottom:12px;display:flex;flex-direction:row;gap:8px}
  .work-home .topbar > button {width:auto;font-size:14px;padding-inline:12px}
  .work-home .draft-actions {width:100%;gap:10px}
  .draft-actions :is(button,a) {flex:1 1 auto}
  .work-home .dashboard-grid h2 {font-size:17px}
  .work-home .draft-entry h2 {font-size:19px}
  .work-home .members-idle button {width:100%;justify-content:center}
  .work-home .workspace-form [type=submit] {width:100%;justify-content:center}
}
@media(max-width:480px) {
  .work-home .nav .nav-item:has(.nav-scope) {display:grid;justify-items:center;line-height:1.2;align-content:center}
  .work-home .sidebar .nav-item {font-size:12px}
  .work-home .draft-actions :is(button,a) {width:100%;font-size:15px}
}
@media(max-width:900px) and (max-height:450px) {
  .work-home .main {padding-block-start:8px}
  .work-home .topbar {margin-bottom:8px}
  .work-home .draft-entry {gap:10px;padding:10px 14px}
  .work-home .draft-entry h2 {font-size:18px}
  .work-home .draft-entry p {font-size:13px;line-height:1.45;margin-top:2px}
  .work-home .draft-entry br {display:none}
  .work-home .draft-actions {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;width:100%}
  .work-home .draft-actions :is(a,button) {font-size:14px;padding:8px;gap:6px}
  .work-home .draft-actions .recording-help svg:last-child {display:none}
}
@media(max-width:445px) and (max-height:450px) {
  .work-home .draft-actions :is(a,button) {font-size:13px;padding-inline:4px}
  .work-home .draft-actions svg {display:none}
}
@media(prefers-reduced-motion:no-preference) {
  .work-home :is(.nav-item,.draft-action,.secondary-button,.primary-button) {transition:background-color 150ms ease-out,border-color 150ms ease-out}
  .work-home .home-directory[open] .table-scroll,.work-home .selection-updated {animation:workspace-appear 150ms cubic-bezier(.33,0,.1,1)}
  @keyframes workspace-appear {from{transform:translateY(4px)}to{transform:translateY(0)}}
}
@media(forced-colors:active) {
  .work-home .nav-item.active,.work-home .draft-entry,.work-home .draft-action {border:1px solid CanvasText}
  .work-home .nav-item.active {text-decoration:underline}
}
`;

export const WORKSPACE_HOME_JS = `
function homeIcon(icon) {
  const paths = {
    home: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
    members: "M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2 M9 3a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7 M16 4a3.5 3.5 0 0 1 0 6.7 M18 14a5 5 0 0 1 3 4.5V20",
    manual: "M4 6a3 3 0 0 1 3-3h13v18H7a3 3 0 0 1-3-3z M4 18a3 3 0 0 1 3-3h13 M9 7h7 M9 11h4",
    link: "M9 15l6-6 M6 12l-1.5 1.5a4.25 4.25 0 0 0 6 6L14 16 M10 8l3.5-3.5a4.25 4.25 0 0 1 6 6L18 12"
  };
  return '<svg class="home-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="' + paths[icon] + '"/></svg>';
}

function draftEntry(firstTime) {
  const guide = firstTime
    ? '初回保存時に個人ワークスペースを準備します。'
    : '拡張機能で記録し、個人ワークスペースに保存します。';
  const action = firstTime
    ? '<a class="draft-action" href="/manuals/sample">' + homeIcon("manual") + 'サンプルで試す</a>'
    : '<a class="draft-action" href="/manuals">' + homeIcon("manual") + '保存した原稿を開く</a>';
  return '<section class="draft-entry" aria-labelledby="draft-entry-heading">' +
    '<div><h2 id="draft-entry-heading">手順書を作る・開く</h2>' +
      '<p>' + guide + '<br>保存先のメンバーも原稿を閲覧できます。</p></div>' +
    '<div class="draft-actions">' + recordingGuideButton() + action +
    '</div></section>';
}

function workspaceIdentity(workspace) {
  return '<div id="workspace-target" class="selected-name"><bdi>' + escapeHtml(workspace.name) +
    '</bdi><bdi class="workspace-key" dir="ltr">' + escapeHtml(workspace.slug) + '</bdi></div>';
}

function workspaceContext(workspace, role, home) {
  const error = workspaceMembersState?.status === "error";
  const label = !role && workspaceMembersState?.status === "loading" ? "権限を確認中…" : role ? (error ? "前回確認した権限：" : "現在の権限：") + workspaceRoleLabels[role]
    : error ? "現在の権限：確認できません" : "現在の権限：メンバー一覧で確認";
  const selected = home
    ? ''
    : '<span class="badge">' + (workspace ? '選択中：' + escapeHtml(workspace.name) : 'ワークスペース未選択') + '</span>';
  return '<div class="context-summary" role="group" aria-label="現在の利用状況">' + selected +
    (workspace ? '<span' + (home ? '' : ' class="badge"') + '>' + escapeHtml(label) + '</span>' : '') + '</div>';
}

function workspaceMemberTarget(workspace) {
  return '現在のワークスペース：' + escapeHtml(workspace.name) +
    (usesD1ManualSurface() ? ' <bdi dir="ltr" class="workspace-key">' + escapeHtml(workspace.slug) + '</bdi>' : '');
}
`;
