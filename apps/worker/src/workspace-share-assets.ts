// Both the draft and the workspace inventory must distinguish the link
// selected for revocation from a later issue on the same manual.
export const SHARE_STOP_RESULT_JS = `
function stopResult(selectedId, current) {
  if (!selectedId || !current?.shareLinkId) return "unknown";
  if (current.shareLinkId !== selectedId) return current.revokedAt ? "unknown" : "other";
  if (current.revokedAt == null) return "open";
  return typeof current.revokedAt === "string" && Number.isFinite(Date.parse(current.revokedAt)) ? "stopped" : "unknown";
}
`;

export const WORKSPACE_SHARES_CSS = `
.share-entry {
  display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;
  margin:14px 0;padding:14px 16px;background:#eff8f6;border-radius:12px;border:1px solid #c5e5de
}
.share-entry strong {color:#114b47}
.share-entry p {font-size:14px;margin:3px 0 0;color:#405a60}
.share-entry button,.member-handoff button {min-height:44px}
.member-handoff button {margin-top:8px}
.share-inventory {
  width:min(740px,calc(100% - 28px));height:min(780px,calc(100vh - 40px));
  height:min(780px,calc(100dvh - 40px));max-width:100%;max-height:100%;padding:0;margin:auto;
  color:#162c35;background:white;border:0;border-radius:18px;box-shadow:0 24px 64px #062f4330;
  font-size:15px;line-height:1.6;overflow:hidden;overflow-wrap:anywhere
}
.share-inventory::backdrop {background:rgb(13 38 48 / .45)}
body:has(.share-inventory[open]) {overflow:hidden}
.share-inventory[open] {display:flex;flex-direction:column}
.share-inventory :is(h2,h3,p,ol,dl,dd) {margin:0}
.share-inventory h2 {font-size:20px;line-height:1.4}
.share-inventory h3 {font-size:17px;line-height:1.55;text-wrap:pretty}
.share-inventory :is(button,input) {
  border:1px solid #668581;background:white;color:#115f5a;font:inherit;font-weight:650;
  border-radius:9px;min-height:44px;padding:8px 14px;line-height:1.45
}
.share-inventory button {cursor:pointer}
.share-inventory button:hover {background:#f0f8f7}
.share-inventory :is(button,input,a,[tabindex]):focus-visible {outline:3px solid #2365aa;outline-offset:2px}
.share-inventory button.strong {color:white;background:#076863;border-color:#076863}
.share-inventory button.strong:hover {background:#03534e}
.share-inventory button.stop {color:#a12622;border-color:#b67874}
.share-inventory button.stop:hover {background:#fff3f1}
.share-inventory button.confirm {color:white;background:#a42722;border-color:#a42722}
.share-inventory button.confirm:hover {background:#8f221e}
.share-inventory :is(input,button):disabled {cursor:default;color:#536469;background:#eff2f1;border-color:#d1d9d8}
.share-inventory input {min-width:0;width:100%;font-size:16px;font-weight:400;color:#192f35}
.share-inventory .inventory-header {display:flex;align-items:center;justify-content:space-between;padding:16px 24px;gap:12px;border-bottom:1px solid #dfe9e7}
.share-inventory .inventory-header button {flex-shrink:0}
.share-inventory .inventory-body {padding:18px 24px 24px;overflow-y:auto;overscroll-behavior:contain;scroll-padding:12px}
.share-inventory .inventory-target:not([hidden]) {
  display:flex;align-items:baseline;gap:2px 10px;flex-wrap:wrap;flex:none;
  background:#eef7f6;padding:9px 24px;color:#124844;
  max-height:23dvh;overflow:auto;line-height:1.45;border-bottom:1px solid #cce0df
}
.share-inventory .inventory-target strong {min-width:0;max-width:100%;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;unicode-bidi:isolate}
.share-inventory .inventory-target span {min-width:0;color:#254854;font:600 14px/1.45 ui-monospace,monospace}
.share-inventory .inventory-help {color:#4b6268;font-size:14px;margin:4px 0 14px}
.share-inventory label {font-size:14px;font-weight:650}
.share-inventory .inventory-tools {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;margin-top:4px}
.share-inventory .inventory-status {padding:14px 0 0;font-size:14px;color:#415e65}
.share-inventory .inventory-status:empty {display:none}
.share-inventory .inventory-status:is(.error,.success) {padding:12px 15px;border-radius:10px;margin:12px 0 4px;font-weight:600}
.share-inventory .inventory-status.error {background:#fff4e3;color:#793b08}
.share-inventory .inventory-status.success {background:#def5ed;color:#074e42}
.share-inventory ol {list-style:none;padding:0}
.share-inventory .inventory-item {padding:18px 0;border-bottom:1px solid #dbE6e4;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:14px;align-items:center}
.share-inventory .inventory-meta {font-size:14px;display:flex;flex-wrap:wrap;column-gap:16px;color:#445d65;margin:7px 0 0}
.share-inventory .inventory-original {font-size:14px;margin-top:5px;color:#405b61}
.share-inventory .inventory-id {margin-top:5px;font-size:13px;font-variant-numeric:tabular-nums;color:#50666a}
.share-inventory .inventory-id span {user-select:all;font-family:ui-monospace,monospace;letter-spacing:.01em}
.share-inventory .inventory-id span {display:inline-block;max-width:100%;overflow-wrap:anywhere}
.share-inventory .inventory-id b {color:#122f35;font-weight:750;background:#e4eff1}
.share-inventory .inventory-help {text-wrap:pretty}
.share-inventory .inventory-options {display:grid;gap:8px;justify-items:stretch}
.share-inventory .inventory-options button {font-size:14px;font-weight:600}
.share-inventory .inventory-suffix {display:none}
.share-inventory .inventory-options .copy {color:#075d57;border-color:#56857f}
.share-inventory .inventory-copy-result:not(:empty) {
  grid-column:1/-1;font-size:14px;padding:9px 12px;border-radius:8px;background:#e8f7f0;color:#084944
}
.share-inventory .inventory-copy-result[data-error] {background:#fff5dc;color:#663b08}
.share-inventory .inventory-options .copy[aria-disabled=true] {color:#536469;background:#eff2f1;cursor:progress}
.share-inventory .inventory-stopped-title {margin-top:16px}
.share-inventory .inventory-help span {display:block;margin-top:4px;color:#224f52}
@media(max-width:560px),(max-height:460px) {
  .share-inventory .inventory-options {display:flex;align-items:stretch;gap:10px;flex-wrap:wrap}
  .share-inventory .inventory-options button {padding:6px 10px;display:grid;gap:1px;justify-items:center;align-content:center}
  .share-inventory .inventory-suffix {display:block;font:500 12px/1.35 ui-monospace,monospace;font-variant-numeric:tabular-nums}
}
@media(max-width:380px) {
  .share-inventory .inventory-options button {flex:1 1 auto}
}
.share-inventory .inventory-body > div:has(.inventory-verify) > h3 {margin-top:10px}
@media(min-width:561px) and (min-height:461px) {
  .share-inventory:has(form[hidden]) {width:min(600px,calc(100% - 32px));height:fit-content;max-height:calc(100dvh - 40px)}
  .share-inventory:not(:has(form[hidden])) {height:fit-content;max-height:min(780px,calc(100dvh - 40px));min-height:330px}
}
.share-inventory .inventory-type {font-weight:650;display:block;color:#02675e;font-size:13px}
.share-inventory .inventory-type.expired {color:#834209}
.share-inventory .inventory-action {display:flex;align-items:center;justify-content:flex-end;gap:12px;flex-wrap:wrap;margin-top:18px}
.share-inventory .inventory-verify {margin-top:18px;padding:18px;border:1px solid #d1e1df;border-radius:12px;background:#f7faf9}
.share-inventory .inventory-verify h3 {margin:3px 0 6px}
.share-inventory .inventory-caution {margin-top:15px}
.share-inventory .inventory-tip {color:#455c65;font-size:14px;margin-top:16px}
.share-inventory .inventory-empty {margin-top:14px;border:1px dashed #b3cbc6;padding:16px;border-radius:10px}
@media(max-width:560px),(max-height:460px){
  .share-inventory {height:100dvh;width:100%;border-radius:0}
  .share-inventory .inventory-header {padding:8px 16px}
  .share-inventory .inventory-body {padding:12px 16px calc(20px + env(safe-area-inset-bottom))}
  .share-inventory .inventory-target:not([hidden]) {padding:6px 16px;gap:2px 8px;font-size:14px}
  .share-inventory .inventory-target span {font-size:13px}
  .share-inventory .inventory-item {grid-template-columns:minmax(0,1fr);gap:10px}
  .share-inventory .inventory-item button {justify-self:start}
  .share-inventory .inventory-verify {padding:12px}
  .share-inventory .inventory-meta {display:grid;gap:3px}
}
@media(prefers-reduced-motion:no-preference){
  .share-inventory[open],.share-inventory .inventory-verify {animation:inventory-appear 150ms ease-out}
  @keyframes inventory-appear {from{transform:translateY(6px)}to{transform:translateY(0)}}
  .share-inventory button {transition:background-color 150ms ease-out}
}
@media(forced-colors:active){.share-inventory,.share-inventory .inventory-status {border:1px solid CanvasText}}
`;

export const WORKSPACE_SHARES_JS = `
${SHARE_STOP_RESULT_JS}
// Keep no titles, queries, URLs or credentials between dialog openings.
// Carry only outstanding checks across a same-user list refresh. Login,
// logout and account changes still start with an empty map.
const pendingShareChecks = new WeakMap();
function refreshWorkspaceSession(session) {
  const previous = currentSession;
  if (memberMigrationInProgress(session)) {
    workspaceMembersState = null;
    workspaceMemberRequestSequence += 1;
  }
  currentSession = session;
  const checks = pendingShareChecks.get(previous);
  if (!checks || !session.user?.id || previous.user?.id !== session.user.id ||
      previous.authMode !== session.authMode || !usesD1ManualSurface(session) || manualMigrationInProgress(session)) return;
  for (const [id, receipt] of checks) {
    if (receipt.actor !== session.user.id || !session.workspaces?.some(w => w.id === id && w.status === "active")) checks.delete(id);
  }
  if (checks.size) pendingShareChecks.set(session, checks);
}
function labelShareTrigger(button, id) {
  const pending = pendingShareChecks.get(currentSession)?.get(id);
  if (!button.dataset) return;
  if (!button.dataset.originalLabel) button.dataset.originalLabel = button.textContent;
  button.textContent = pending && pending.actor === currentSession?.user?.id
    ? "配布リンクの停止状況を確認" : button.dataset.originalLabel;
}
function openWorkspaceShares(workspace, opener) {
  const actor = currentSession?.user?.id;
  const selected = () => actor && currentSession?.user?.id === actor &&
    currentWorkspaceSelection?.workspaceId === workspace.id && usesD1ManualSurface() &&
    !manualMigrationInProgress();
  if (!selected() || document.getElementById("share-inventory")) return;
  const checks = pendingShareChecks.get(currentSession) || new Map();
  pendingShareChecks.set(currentSession, checks);
  const previous = checks.get(workspace.id);
  if (previous?.actor !== actor) checks.delete(workspace.id);
  const updateOpener = () => {
    if (!selected() || !opener.isConnected) return;
    for (const id of ["workspace-shares", "member-shares"]) {
      const entry = document.getElementById(id);
      if (!entry) continue;
      labelShareTrigger(entry, workspace.id);
    }
  };
  const make = (tag, text, name) => {
    const element = document.createElement(tag);
    if (name) element.className = name;
    if (text) element.textContent = text;
    return element;
  };
  const action = (label, name, run) => {
    const button = make("button", label, name);
    button.type = "button";
    button.addEventListener("click", run);
    return button;
  };
  const dialog = make("dialog", "", "share-inventory");
  dialog.id = "share-inventory";
  dialog.setAttribute("aria-labelledby", "inventory-heading");
  const header = make("div", "", "inventory-header");
  const title = make("h2", "配布リンクの管理");
  title.id = "inventory-heading";
  const close = action("閉じる", "", () => dialog.close());
  header.append(title, close);
  const body = make("div", "", "inventory-body");
  const target = make("div", "", "inventory-target");
  target.id = "inventory-workspace";
  dialog.setAttribute("aria-describedby", target.id);
  function identifyWorkspace() {
    const name = make("strong", workspace.name);
    name.title = workspace.name;
    target.replaceChildren(name, make("span", workspace.slug));
    target.hidden = false;
  }
  identifyWorkspace();
  const help = make("p", "このワークスペースで、まだ停止していないリンクを確認します。", "inventory-help");
  const form = make("form");
  const label = make("label", "発行時の題名・現在の題名・控え番号");
  label.htmlFor = "inventory-query";
  const input = make("input");
  input.id = label.htmlFor;
  input.type = "search";
  input.autocomplete = "off";
  input.maxLength = 200;
  input.placeholder = "例　予約の確定";
  const search = make("button", "検索", "strong");
  search.type = "submit";
  const tools = make("div", "", "inventory-tools");
  tools.append(input, search);
  form.append(label, tools);
  const status = make("p", "", "inventory-status");
  status.setAttribute("role", "status");
  status.tabIndex = -1;
  const results = make("div");
  body.append(help, form, status, results);
  dialog.append(header, target, body);
  app.append(dialog);

  let page = null, serial = 0, selectedLink = null, pending = false;
  let copying = false, copySequence = 0;
  function clearCopyResults() {
    for (const note of results.querySelectorAll(".inventory-copy-result")) {
      note.textContent = "";
      note.removeAttribute("data-error");
    }
  }
  dialog.addEventListener("copy", () => {
    // A native copy may finish before writeText for a different row settles.
    // Ignore both stale success text and the fallback text selection.
    copySequence++;
    clearCopyResults();
  });
  let receipt = checks.get(workspace.id) || null, suspended = false;
  function checked() {
    if (receipt && checks.get(workspace.id) === receipt) checks.delete(workspace.id);
    updateOpener();
  }
  const alive = id => !suspended && dialog.open && dialog.isConnected && selected() && (!id || id === serial);
  const path = "/api/workspaces/" + encodeURIComponent(workspace.id);
  const send = (url, method, data, checkId) => requestJson(url, {
    method, cache: "no-store", headers: { "X-Expected-User-Id": actor, ...(checkId ? { "X-Share-Check-Id": checkId } : {}) },
    ...(data ? { body: JSON.stringify(data) } : {})
  }, false);
  const stamp = value => {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toLocaleString("ja-JP", {
      timeZone: "Asia/Tokyo", year: "numeric", month: "numeric", day: "numeric",
      hour: "2-digit", minute: "2-digit"
    }) : "日時を確認できません";
  };
  function tell(text, tone = "", focus = false) {
    status.className = "inventory-status " + tone;
    status.textContent = text;
    if (focus) status.focus({ preventScroll: true });
  }
  function inaccessible(error) {
    if (error?.status !== 401 && error?.status !== 403) return false;
    page = null;
    selectedLink = null;
    checked();
    receipt = null;
    results.replaceChildren();
    input.value = "";
    form.hidden = true;
    help.hidden = true;
    target.hidden = true;
    target.replaceChildren();
    tell(error.status === 401 || error.code === "SHARE_SESSION_CHANGED"
      ? "ログイン状態が変わりました。画面を更新し、アカウントを確認してください。"
      : "配布リンクを確認する権限がありません。画面を更新するか、所属先の管理者に確認してください。", "error", true);
    return true;
  }
  function reference(label, value) {
    const text = make("p", label + "　", "inventory-id");
    const code = make("span");
    code.append(value.slice(0, -8), make("b", value.slice(-8)));
    text.append(code);
    return text;
  }
  let expiryTimer;
  function updateDeadlines() {
    clearTimeout(expiryTimer);
    if (!alive()) return;
    let wait = Infinity;
    const now = Date.now();
    for (const tag of results.querySelectorAll("[data-inventory-deadline]")) {
      const remaining = Date.parse(tag.dataset.inventoryDeadline) - now;
      const valid = remaining > 0;
      if (valid) wait = Math.min(wait, remaining);
      tag.classList.toggle("expired", !valid);
      tag.textContent = (valid ? "期限内" : Number.isFinite(remaining) ? "期限切れ" : "期限不明") + "・未停止　発行時の題名";
    }
    if (Number.isFinite(wait)) expiryTimer = setTimeout(updateDeadlines, Math.min(wait + 10, 2147483647));
  }
  function showDetails(entry) {
    const box = make("div");
    const tag = make("span", "", "inventory-type");
    tag.dataset.inventoryDeadline = entry.expiresAt;
    box.append(tag);
    box.append(make("h3", entry.issuedTitle || "名称未設定"));
    if (entry.currentTitle !== entry.issuedTitle) {
      box.append(make("p", "現在の原稿　" + (entry.currentTitle || "名称未設定"), "inventory-original"));
    }
    const meta = make("p", "", "inventory-meta");
    meta.append(make("span", "発行　" + stamp(entry.createdAt)), make("span", "期限　" + stamp(entry.expiresAt)));
    box.append(meta, reference("控え番号", entry.shareLinkId));
    return box;
  }
  function controls(...buttons) {
    const block = make("div", "", "inventory-action");
    block.append(...buttons);
    return block;
  }
  function handover(entry, row, stopButton) {
    const options = make("div", "", "inventory-options");
    const feedback = make("p", "", "inventory-copy-result");
    feedback.setAttribute("role", "status");
    const identifier = entry.shareLinkId;
    const current = () => alive() && row.isConnected && page?.items.includes(entry) &&
      !selectedLink && !pending && !document.hidden;
    const copy = action("控え番号をコピー", "copy", async () => {
      if (!current() || copying) return;
      copying = true;
      const attempt = ++copySequence;
      clearCopyResults();
      for (const button of results.querySelectorAll("button.copy")) button.setAttribute("aria-disabled", "true");
      try {
        await navigator.clipboard.writeText(identifier);
        if (attempt !== copySequence || !current()) return;
        updateDeadlines();
        const expires = Date.parse(entry.expiresAt);
        feedback.textContent = "控え番号だけをコピーしました。" + (expires > Date.now()
          ? "" : Number.isFinite(expires) ? "閲覧期限は切れています。照合用にお使いください。" : "閲覧期限を確認してください。");
      } catch {
        if (attempt !== copySequence || !current()) return;
        window.getSelection()?.selectAllChildren(row.querySelector(".inventory-id span"));
        feedback.dataset.error = "";
        feedback.textContent = "コピーできませんでした。控え番号を選び、手動でコピーしてください。";
      } finally {
        copying = false;
        for (const button of results.querySelectorAll("button.copy")) button.removeAttribute("aria-disabled");
      }
      feedback.scrollIntoView({ block: "nearest" });
    });
    copy.setAttribute("aria-label", "控え番号をコピー　" + entry.issuedTitle + "　末尾 " + identifier.slice(-8));
    for (const button of [copy, stopButton]) {
      const suffix = make("span", "末尾 " + identifier.slice(-8), "inventory-suffix");
      suffix.setAttribute("aria-hidden", "true");
      button.append(suffix);
    }
    options.append(copy, stopButton);
    if (copying) copy.setAttribute("aria-disabled", "true");
    row.append(options, feedback);
  }
  function showPage(focus = false, backTo = null) {
    const { items, scope, query, history, next } = page;
    form.hidden = false;
    help.hidden = false;
    selectedLink = null;
    help.textContent = (scope === "mine" ? "自分が発行した未停止のリンクのみ。" : "全員が発行した未停止のリンク。") +
      "期限切れを含みます。日時は日本時間です。";
    help.append(make("span", "引き継ぎには控え番号を渡します。閲覧用のリンクは再表示できません。発行者の権限が変わると期限内でも開けない場合があります。"));
    input.value = query;
    const offset = history.length * 20;
    const count = !next && !history.length ? items.length + "件" :
      items.length === 1 ? (offset + 1) + "件目" :
      items.length ? (offset + 1) + "〜" + (offset + items.length) + "件目" : "0件";
    tell(count + (query ? "　「" + query + "」の検索結果" : "　発行が新しい順"), "", focus);
    const list = make("ol");
    list.start = offset + 1;
    let previous;
    for (const entry of items) {
      const row = make("li", "", "inventory-item");
      const button = action("停止の確認", "stop", () => verify(entry));
      button.setAttribute("aria-label", "停止の確認　" + entry.issuedTitle + "　控え番号末尾 " + entry.shareLinkId.slice(-8));
      if (backTo === entry) previous = button;
      row.append(showDetails(entry));
      handover(entry, row, button);
      list.append(row);
    }
    results.replaceChildren(list);
    updateDeadlines();
    if (!items.length) results.append(make("p", query
      ? "見つかりませんでした。ワークスペースを確認するか、題名を短くして検索してください。"
      : "表示できる未停止のリンクはありません。", "inventory-empty"));
    const buttons = [];
    if (query) buttons.push(action("検索を解除", "", () => load("", [])));
    if (history.length) buttons.push(action("前の20件", "", () => load(query, history.slice(0, -1))));
    if (next) buttons.push(action("次の20件", "strong", () => load(query, history.concat(next))));
    if (buttons.length) results.append(controls(...buttons));
    results.append(make("p", "アーカイブした原稿は一覧に含まれません。", "inventory-tip"));
    if (previous) previous.focus();
  }
  async function load(query, history, focus = true) {
    if (!alive() || pending) return;
    const id = ++serial;
    const previousScope = page?.scope;
    page = null;
    selectedLink = null;
    receipt = null;
    results.replaceChildren();
    form.hidden = false;
    input.value = query;
    body.scrollTop = 0;
    tell("配布リンクを確認しています…");
    try {
      const data = await send(path + "/share-links/search", "POST", { query, after: history.at(-1) });
      if (!alive(id)) return;
      if (data?.workspaceId !== workspace.id || !["mine","workspace"].includes(data.scope) ||
          !Array.isArray(data.items) || data.items.length > 20 || data.items.some(item =>
            typeof item?.shareLinkId !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(item.shareLinkId))) throw new Error("Invalid page");
      // A slow response must not replace an in-progress query.
      if (input.value !== query) return;
      // Another manager may have stopped the last item, or the operator's
      // role may have changed. A cursor page cannot establish an empty list.
      if (history.length && (!data.items.length || previousScope !== data.scope)) {
        return load(query, [], focus);
      }
      page = { ...data, history, query };
      showPage(focus && document.activeElement !== input);
    } catch (error) {
      if (!alive(id) || inaccessible(error)) return;
      tell("一覧を読み込めませんでした。検索し直してください。", "error", true);
    }
  }
  function verify(entry) {
    if (!alive() || !page?.items.includes(entry) || selectedLink) return;
    selectedLink = entry;
    form.hidden = true;
    help.hidden = true;
    body.scrollTop = 0;
    tell("");
    const question = make("h3", "この配布リンクを停止しますか？");
    question.tabIndex = -1;
    const card = make("div", "", "inventory-verify");
    card.append(showDetails(entry));
    const cancel = action("一覧に戻る", "", () => {
      help.hidden = false;
      showPage(false, entry);
    });
    results.replaceChildren(question, card, make("p",
      "停止後は元に戻せません。保存されたPDFや印刷物は回収できません。題名が同じ場合は控え番号を照合してください。", "inventory-caution"),
      controls(cancel, action("このリンクを停止", "confirm", () => stop(entry, true))));
    updateDeadlines();
    question.focus({ preventScroll: true });
  }
  async function stop(entry, revoke) {
    if (!alive() || pending || entry !== selectedLink) return;
    const id = ++serial;
    pending = true;
    const endpoint = path + "/manuals/" + encodeURIComponent(entry.manualId) + "/share-links";
    results.replaceChildren();
    tell(revoke ? "選択したリンクを停止しています…" : "停止状況を確認しています…", "", true);
    let outcome = "unknown";
    let replacementId;
    try {
      if (revoke) {
        const sent = send(endpoint, "DELETE", { shareLinkId: entry.shareLinkId });
        receipt = {
          actor, manualId: entry.manualId, shareLinkId: entry.shareLinkId,
          settled: sent.then(() => undefined, () => undefined)
        };
        checks.set(workspace.id, receipt);
        updateOpener();
        await sent;
      } else {
        // A quick reopen must not race the original DELETE with an early GET.
        await receipt.settled;
      }
      if (!alive(id)) return;
      const latest = await send(endpoint, "GET", null, entry.shareLinkId);
      if (!alive(id)) return;
      // A resumed request gets here only after the server has checked
      // the same user and active workspace again.
      if (target.hidden) identifyWorkspace();
      outcome = stopResult(entry.shareLinkId, latest?.share);
      if (outcome === "other") replacementId = latest.share.shareLinkId;
    } catch (error) {
      if (!alive(id) || inaccessible(error)) return;
    } finally {
      pending = false;
      if (suspended) resumeCheck();
    }
    body.scrollTop = 0;
    const message = {
      stopped: "選択した配布リンクの停止を確認しました。修正版が必要な場合は、作成者に新しいリンクの発行を依頼してください。",
      other: "同じ手順書に別のリンクが発行されています。新しいリンクは停止していません。",
      open: "選択したリンクは未停止です。一覧を更新し、内容を確認してから停止してください。",
      unknown: "停止状況を確認できません。再送せず、まず状況を確認してください。"
    };
    if (outcome !== "unknown") checked();
    tell(message[outcome], outcome === "stopped" ? "success" : "error", true);
    if (target.hidden) {
      results.append(controls(action("停止状況を確認", "strong", () => stop(entry, false))));
      return;
    }
    const back = replacementId ? "条件を外して一覧へ" : outcome === "unknown" ? "確認を終えて一覧へ" : "一覧を更新";
    const actions = [action(back, "", () => {
      checked();
      help.hidden = false;
      load(replacementId ? "" : page.query, []);
    })];
    if (replacementId) actions.unshift(action("別のリンクを確認", "strong", () => {
      help.hidden = false;
      load(replacementId, []);
    }));
    if (outcome === "unknown") {
      actions.unshift(action("停止状況を確認", "strong", () => stop(entry, false)));
    }
    if (outcome === "stopped" && entry.issuedTitle) {
      results.append(make("h3", "発行時の題名　" + entry.issuedTitle, "inventory-stopped-title"));
    }
    results.append(reference("選択した控え番号", entry.shareLinkId), controls(...actions));
  }
  input.addEventListener("input", () => {
    if (form.hidden) return;
    serial++;
    page = null;
    results.replaceChildren();
    tell("検索を押して結果を表示してください。");
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    load(input.value.trim(), []);
  });
  let disposed = false;
  const leave = () => {
    if (disposed) return;
    disposed = true;
    clearTimeout(expiryTimer);
    if (dialog.open) dialog.close();
    serial++;
    page = null;
    selectedLink = null;
    receipt = null;
    input.value = "";
    dialog.remove();
    watch.disconnect();
    document.removeEventListener("visibilitychange", hidden);
    window.removeEventListener("pagehide", leave);
    if (opener.isConnected && !document.hidden) opener.focus({ preventScroll: true });
  };
  function resumeCheck() {
    if (document.hidden || pending || !suspended || disposed) return;
    if (!selected() || !dialog.open || !dialog.isConnected || !receipt) return leave();
    suspended = false;
    selectedLink = receipt;
    stop(receipt, false);
  }
  const hidden = () => {
    if (!document.hidden) return resumeCheck();
    if (!receipt) return leave();
    // Discard all title, workspace and search displays. Keep only the
    // operation identifiers in memory until a checked read is possible.
    suspended = true;
    serial++;
    page = { query: "" };
    selectedLink = null;
    input.value = "";
    target.replaceChildren();
    target.hidden = true;
    results.replaceChildren();
    tell("停止状況を確認します。");
  };
  const watch = new MutationObserver(() => { if (!dialog.isConnected) leave(); });
  watch.observe(app, { childList: true });
  document.addEventListener("visibilitychange", hidden);
  window.addEventListener("pagehide", leave);
  dialog.addEventListener("close", leave, { once: true });
  dialog.showModal();
  if (receipt) {
    page = { query: "" };
    selectedLink = receipt;
    form.hidden = help.hidden = target.hidden = true;
    target.replaceChildren();
    stop(receipt, false);
    return;
  }
  if (window.matchMedia("(pointer: fine)").matches) input.focus();
  else close.focus();
  load("", [], false);
}
`;
