import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import test from "node:test";
import { chromium } from "./support/test-browser.mjs";

// UI-state tests use a synthetic capture adapter. Native MV3 recording/privacy
// guarantees remain covered by extension-sidepanel-browser and capture tests.
const root = resolve("apps/extension");
const evidence = resolve(process.env.MECCHA_RECORDING_QUALITY_SCREENSHOTS || "test-results/recording-quality");
const fixture = `
const image = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#f2f6f7"/><rect width="640" height="46" fill="#193039"/><text x="24" y="30" fill="white" font-size="18">サンプル業務画面</text><rect x="28" y="74" width="584" height="240" rx="8" fill="white" stroke="#d7e2e5"/><text x="52" y="114" fill="#183039" font-size="22">申請内容を確認</text><rect x="52" y="140" width="530" height="52" fill="#edf2f3"/><text x="68" y="173" fill="#526671" font-size="18">テスト用の申請情報</text><rect x="420" y="242" width="160" height="46" rx="7" fill="#087f7a"/><text x="478" y="272" fill="white" font-size="18">確認</text></svg>');
const listeners = new Set();
window.fixture = {
 state: {}, drafts: [], images: [], messages: [], statusRequests: 0, delay: 0, failure: null, statusFailure: false, draftsFailure: false, imagesFailure: false, tabsUnavailable: false, noActiveTab: false, editorOpens: 0, openedIds: [],
 setState(phase, count = 0) {
   this.state = {phase, recording: phase === 'recording', sessionId: 'synthetic-session', mode: 'pc',
     events: Array.from({length:count}, (_,i) => ({eventId:'event-'+i, at:i, kind:'click', labelSource:'caption', label:'申請内容を確認する'})),
     stepImageRefs: Array.from({length:count}, (_,i) => ({eventId:'event-'+i, status:'ready', version:1}))};
   this.images = this.state.events.map(event=>({sessionId:'synthetic-session',eventId:event.eventId,id:'image-'+event.eventId,version:1,status:'ready',dataUrl:image}));
 },
 draftReads: 0,
 draftStore: {list: async()=>{fixture.draftReads++;if(fixture.draftsFailure) throw Error('SYNTHETIC_LIST_FAILURE');return fixture.drafts;}},
 imageStore: {list: async()=>{if(fixture.imagesFailure) throw Error('SYNTHETIC_IMAGE_FAILURE');return fixture.images;}}
};
window.chrome = {
 runtime: {
   getURL: path => location.origin + '/' + path,
   onMessage: {addListener: callback=>listeners.add(callback),removeListener: callback=>listeners.delete(callback)},
   sendMessage: async message => {
     if(message.type==='capture:status') {
       fixture.statusRequests++;
       if(fixture.statusFailure) throw Error('SYNTHETIC_OFFLINE');
       return {ok:true,value:structuredClone(fixture.state)};
     }
     fixture.messages.push(message.type);
     if(fixture.delay) await new Promise(resolve=>setTimeout(resolve,fixture.delay));
     if(message.type==='capture:start' && fixture.holdStart) await new Promise(resolve=>{fixture.releaseStart=resolve;});
     if(fixture.failure === message.type || (message.type==='capture:start' && !message.tabId)) {
       if(message.type==='capture:finish') fixture.state.phase='finish_failed';
       return {ok:false,error:fixture.startError || 'SYNTHETIC_DENIAL'};
     }
     if(message.type==='capture:start') {
       fixture.setState('recording');
       fixture.state.mode=message.mode;
       return {ok:true,value:{sessionId:fixture.state.sessionId}};
     }
     if(message.type==='capture:pause') fixture.state.phase='paused';
     if(message.type==='capture:resume') fixture.state.phase='recording';
     if(message.type==='capture:cancel') {
       fixture.cancelSession=message.sessionId;
       if (message.sessionId!==fixture.state.sessionId) return {ok:false,error:"SYNTHETIC_SESSION_CHANGED"};
       fixture.state={};
     }
     if(message.type==='capture:restore') fixture.state={};
     if(message.type==='capture:finish') {
       fixture.finishSession=message.sessionId;
       fixture.drafts=[...(fixture.otherDrafts || []),{id:'synthetic-draft',title:'申請内容を確認する手順書',steps:fixture.state.events||[],screenshots:[{id:'image',dataUrl:image}]}];
       fixture.state=fixture.restoreAfterFinish ? {phase:'restore_pending',restorePending:true,sessionId:'synthetic-draft'} : {phase:null};
       return {ok:true,value:{draftId:fixture.noDraftId ? undefined : 'synthetic-draft',imageCount:fixture.images.length,restorePending:fixture.restoreAfterFinish}};
     }
     if(message.type==='capture:close-panel') return {ok:true,value:{closed:false}};
     return {ok:true,value:{restorePending:false,restored:true}};
   }
 },
 tabs:{query:async()=>fixture.noActiveTab?[]:[{id:1}],create:async({url})=>{
   const draftId = decodeURIComponent(new URL(url).hash.slice(1));
   fixture.beforeOpen?.(draftId);
   if(fixture.tabsUnavailable) throw Error('SYNTHETIC_TAB_DENIAL');
   fixture.editorOpens++;
   fixture.openedIds.push(draftId);
   queueMicrotask(()=>{for(const listener of listeners) listener({type:'editor:ready',draftId,ready:true},{url});});
   return {id:2};
 }},
 windows:{getCurrent:async()=>({id:1})}
};
const scenario = new URLSearchParams(location.search).get('scenario');
if (scenario === 'recording') fixture.setState('recording',18);
if (scenario === 'review') {
  fixture.setState('recording',2);
  fixture.state.events[0].label='申請一覧';
  fixture.state.events[1].label='確認';
  for (const ref of fixture.state.stepImageRefs) ref.status='protected';
  for (const entry of fixture.images) {
    entry.status='protected';
    entry.privacyReview={reviewRequired:true,reasonCodes:['manual_image_review']};
    entry.annotations=[{type:'rectangle',x:420/640,y:242/360,width:160/640,height:46/360}];
  }
}
if (scenario === 'paused') fixture.setState('paused',3);
if (scenario === 'restore') fixture.state = {phase:'restore_pending',restorePending:true};
if (scenario === 'cancel_failed') fixture.state = {phase:'cancel_failed'};
if (scenario === 'offline') fixture.statusFailure = true;
if (scenario === 'drafts') fixture.drafts=[{id:'synthetic-draft',title:'経理部の月次申請内容を確認してから承認担当者へ引き継ぐための詳しい手順書',steps:[{},{}],screenshots:[{id:'image',dataUrl:image}]}];
if (scenario === 'duplicates') {
  fixture.drafts = ['2026-12-18T15:20:00Z', '2026-12-09T15:20:58Z', '2026-12-09T15:20:00Z'].map((updatedAt, i) => ({
    id: 'revision-' + i, title: '予約を確定する', updatedAt, steps: [{}, {}]
  }));
}
`;

async function withBrowser(run) {
  const server = createServer(async (request, response) => {
    try {
      const path = new URL(request.url, "http://localhost").pathname;
      if (path.endsWith("/storage/draft-store.js") || path.endsWith("/storage/capture-live-store.js")) {
        response.setHeader("Content-Type", "text/javascript");
        response.end(path.endsWith("/draft-store.js") ? "export const draftStore = window.fixture.draftStore;" : "export const captureLiveStore = window.fixture.imageStore;");
        return;
      }
      const file = resolve(root, `.${path}`);
      if (!file.startsWith(root + sep)) { response.writeHead(404).end(); return; }
      let bytes = await readFile(file);
      response.setHeader("Content-Type", ({".html":"text/html; charset=utf-8",".js":"text/javascript",".css":"text/css",".png":"image/png"})[extname(file)] || "application/octet-stream");
      if (file.endsWith(".html")) bytes = bytes.toString().replace('<script type="module"', `<script>${fixture}</script><script type="module"`);
      response.end(bytes);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    await mkdir(evidence, {recursive:true});
    browser = await chromium.launch({headless:true});
    await run(browser, `http://127.0.0.1:${server.address().port}`);
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

async function checkLayout(page) {
  const result = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth > innerWidth,
    shortTargets: [...document.querySelectorAll('button, select')].filter(el=>el.getClientRects().length && el.getBoundingClientRect().height < 43.5).map(el=>el.id || el.textContent)
  }));
  assert.equal(result.overflow, false, "narrow view has no horizontal overflow");
  assert.deepEqual(result.shortTargets, [], "visible controls retain 44px targets");
}

for (const surface of ["popup", "sidepanel"]) {
  test(`${surface} explains recording through output and only animates state cues when enabled`, { timeout: 30_000 }, async () => withBrowser(async (browser, base) => {
    const page = await browser.newPage({ viewport: { width: 360, height: 600 }, reducedMotion: "reduce" });
    const flow = page.getByRole("list", { name: "手順書を作る流れ" });
    const state = page.locator(".recording-state");
    const status = page.locator("#status");
    const cue = (locator) => locator.evaluate(el => {
      const style = getComputedStyle(el, "::before");
      return [style.animationName, Number.parseFloat(style.animationDuration), style.animationIterationCount];
    });
    for (const motion of ["reduce", "no-preference"]) {
      await page.emulateMedia({ reducedMotion: motion });
      await page.goto(base + "/" + surface + "/" + surface + ".html");
      await page.waitForSelector("#start:enabled");
      assert.deepEqual(await flow.getByRole("listitem").allInnerTexts(), ["記録", "確認・編集", "出力"]);
      assert.match(await page.locator(".intro-copy").innerText(), /このタブの操作だけ.*端末/);
      assert.equal(await flow.locator("button, a, [tabindex]").count(), 0);
      const mode = page.getByRole("combobox", { name: "記録する画面", exact: true });
      const label = page.locator('label[for="mode"]');
      await page.setViewportSize({ width: 280, height: 600 });
      await page.evaluate(() => { document.documentElement.style.fontSize = "32px"; });
      for (const [value, axis] of [["tabletPortrait", "縦"], ["tabletLandscape", "横"], ["smartphonePortrait", "縦"], ["smartphoneLandscape", "横"], ["pc", ""]]) {
        await page.selectOption("#mode", value);
        assert.equal(await mode.count(), 1, "the visual orientation must not rename the native picker");
        assert.equal(await mode.inputValue(), value);
        assert.equal(await label.innerText(), "記録する画面" + (axis ? "（" + axis + "）" : ""));
        await checkLayout(page);
      }
      await mode.selectOption("tabletLandscape");
      for (const [width, size] of [[220, 18], [240, 16]]) {
        await page.setViewportSize({ width, height: 600 });
        await page.evaluate(size => { document.documentElement.style.fontSize = size + "px"; }, size);
        assert.equal(await label.innerText(), "記録する画面（横）");
        await checkLayout(page);
      }
      await mode.selectOption("pc");
      for (const [width, height, size] of [[320, 360, 16], [280, 320, 16], [280, 480, 20], [280, 600, 24], [320, 480, 16], [360, 600, 16]]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(size => { document.documentElement.style.fontSize = size + "px"; }, size);
        await checkLayout(page);
        assert.ok(await flow.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().bottom <= innerHeight));
        assert.ok(await page.locator("#start").evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
        assert.ok(await page.locator("#privacy").evaluate(warning => {
          const note = warning.getBoundingClientRect(), action = document.querySelector("#start").getBoundingClientRect();
          return warning.textContent.includes("画像は未加工で端末に残ります") && note.top >= 0 && note.bottom <= action.top &&
            action.bottom + 5 <= innerHeight && document.elementFromPoint(note.x + 8, note.y + 8)?.closest("#privacy") === warning;
        }), "raw image warning and start including the focus ring are visible before recording");
      }
      await mode.selectOption("tabletLandscape");
      assert.equal(await label.innerText(), "記録する画面", "at normal size the native value is sufficient");
      await page.setViewportSize({ width: 320, height: 600 });
      await page.evaluate(() => { document.documentElement.style.fontSize = "32px"; });
      assert.equal(await label.innerText(), "記録する画面（横）", "zoom also updates the current selection");
      await page.evaluate(() => { document.documentElement.style.fontSize = "16px"; });
      assert.equal(await label.innerText(), "記録する画面");
      await mode.selectOption("pc");
      await page.evaluate(() => { window.close = () => {}; });
      await page.locator("#start").press("Enter");
      await page.waitForSelector("#finish:enabled");
      assert.ok(await flow.isHidden());
      assert.deepEqual(await cue(state), motion === "reduce" ? ["none", 0, "1"] : ["recording-pulse", .18, "1"]);
      await page.locator("#finish").press("Enter");
      await page.waitForSelector("#openRecording:enabled");
      assert.ok(await flow.isHidden(), "the next action after saving is the editor shortcut");
      assert.deepEqual(await cue(status), motion === "reduce" ? ["none", 0, "1"] : ["saved-check", .16, "1"]);
      assert.equal(await status.evaluate(el => getComputedStyle(el).animationName), "none", "only the check moves");
      assert.equal(await state.evaluate(el => getComputedStyle(el, "::before").display), "none", "one success mark");
      const receiptMotion = await page.locator("#recordReceipt").evaluate(el => {
        const style = getComputedStyle(el);
        return [style.animationName, Number.parseFloat(style.animationDuration)];
      });
      assert.deepEqual(receiptMotion, motion === "reduce" ? ["none", 0] : ["receipt-in", .15]);
      assert.deepEqual(await page.evaluate(() => fixture.openedIds), ["synthetic-draft"]);
    }
  }));

  test(`${surface} retries the failed list choice without opening the last recording or another draft`, { timeout: 30_000 }, async () => withBrowser(async (browser, base) => {
    const page = await browser.newPage({ viewport: { width: 280, height: 360 }, reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const url = `${base}/${surface}/${surface}.html`;
    const listAction = page.locator(surface === "popup" ? "#openDraft" : '#drafts button[data-draft-id="other-3"]');
    const notice = page.locator("#draftOpenError");
    const latest = page.locator("#openRecording");
    await page.goto(url + "?scenario=review");
    await page.evaluate(() => {
      window.close = () => {};
      fixture.otherDrafts = Array.from({ length: 6 }, (_, i) => ({
        id: "other-" + i, title: "経費申請の確認 " + i, steps: [{}], updatedAt: "2026-12-01T00:00:00Z"
      }));
    });
    await page.waitForSelector("#finish:enabled");
    await page.locator("#finish").focus();
    await page.keyboard.down("Enter");
    await page.waitForSelector("#openRecording:enabled:focus");
    async function releaseHeldEnter() {
      await page.keyboard.down("Enter"); // key repeat while the original press is still held
      await page.keyboard.up("Enter");
    }
    await releaseHeldEnter();
    assert.deepEqual(await page.evaluate(() => fixture.openedIds), ["synthetic-draft"]);
    async function selectOther() {
      await page.locator("#jumpDrafts").click();
      if (surface === "popup") {
        await page.locator("#recentDraft").selectOption("other-3");
      } else {
        await page.locator("#draftSearch").fill("経費申請 ３");
        assert.equal(await page.locator("#drafts button:visible").count(), 1);
      }
      await listAction.focus();
    }
    await selectOther();
    await page.evaluate(() => {
      fixture.tabsUnavailable = true;
      fixture.attempted = [];
      fixture.beforeOpen = id => fixture.attempted.push(id);
    });
    await page.keyboard.down("Enter");
    await page.waitForFunction(() => !document.querySelector("#jumpDrafts").disabled &&
      (document.activeElement?.id === "status" || document.querySelector("#draftOpenError:not([hidden])")));
    assert.ok(await listAction.evaluate(button => button === document.activeElement), "retry must stay with the failed choice, not the recent recording");
    await releaseHeldEnter();
    assert.deepEqual(await page.evaluate(() => fixture.attempted), ["other-3"]);
    assert.match(await notice.innerText(), /開けません/);
    assert.equal(await listAction.getAttribute("aria-describedby"), "draftOpenError");
    async function checkRetry() {
      await checkLayout(page);
      assert.ok(await listAction.evaluate(button => document.activeElement === button));
      for (const el of [notice, listAction]) assert.ok(await el.evaluate(node => {
        const rect = node.getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= innerHeight && node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
      }), "the retry and its explanation stay in view");
    }
    await checkRetry();
    await page.setViewportSize({ width: 320, height: 480 });
    await checkRetry();
    for (const [width, height] of [[280, 320], [390, 720], [480, 280], [320, 480]]) {
      await page.setViewportSize({ width, height });
      // Check the first frame after the resize event, without a settling delay.
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())));
      await checkRetry();
    }
    await page.screenshot({ path: resolve(evidence, `${surface}-list-retry.png`) });
    await page.evaluate(() => { fixture.tabsUnavailable = false; });
    await page.keyboard.down("Enter");
    await page.waitForFunction(() => fixture.editorOpens === 2 && !document.querySelector("#openRecording").disabled);
    await releaseHeldEnter();
    assert.deepEqual(await page.evaluate(() => fixture.openedIds), ["synthetic-draft", "other-3"]);
    assert.equal(await notice.isVisible(), false);
    await latest.press("Enter");
    await page.waitForFunction(() => fixture.editorOpens === 3 && !document.querySelector("#openRecording").disabled);
    assert.deepEqual(await page.evaluate(() => fixture.openedIds), ["synthetic-draft", "other-3", "synthetic-draft"]);
    await selectOther();
    await page.evaluate(() => {
      fixture.tabsUnavailable = true;
      fixture.beforeOpen = id => { fixture.drafts = fixture.drafts.filter(item => item.id !== id); };
    });
    await page.keyboard.press("Enter");
    await page.waitForSelector("#draftOpenError:focus");
    assert.match(await notice.innerText(), /一覧にありません/);
    if (surface === "popup") {
      assert.equal(await page.locator("#recentDraft").inputValue(), "");
      assert.ok(await listAction.isDisabled());
    }
    await page.evaluate(() => { fixture.tabsUnavailable = false; fixture.beforeOpen = null; });
    await page.keyboard.press("Enter");
    assert.ok(await latest.isVisible());
    assert.deepEqual(await page.evaluate(() => fixture.openedIds), ["synthetic-draft", "other-3", "synthetic-draft"]);
    assert.equal(await page.evaluate(() => fixture.messages.filter(type => type === "capture:finish").length), 1);

    // Neither a lost receipt nor a failed refresh can turn a list selection
    // into the special recording shortcut. Retry only the cached choice.
    await page.goto(url + "?scenario=review");
    await page.evaluate(() => {
      fixture.noDraftId = true;
      fixture.otherDrafts = Array.from({ length: 4 }, (_, i) => ({ id: "other-" + i, title: "経費申請の確認 " + i }));
    });
    await page.locator("#finish").press("Enter");
    await page.waitForFunction(() => document.querySelector("#status").textContent.includes("確認できません"));
    await selectOther();
    await page.evaluate(() => { fixture.tabsUnavailable = fixture.draftsFailure = true; });
    await page.keyboard.press("Enter");
    await notice.waitFor();
    assert.ok(await listAction.evaluate(node => node === document.activeElement));
    assert.ok(await latest.isHidden());
    await page.evaluate(() => { fixture.tabsUnavailable = fixture.draftsFailure = false; });
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => fixture.editorOpens === 1 && !document.querySelector("#openRecording").disabled);
    assert.deepEqual(await page.evaluate(() => fixture.openedIds), ["other-3"]);
    assert.ok(await latest.isHidden());

    // A fresh view has no "this recording" shortcut and can lose its last row.
    await page.goto(url + "?scenario=drafts");
    await page.locator("#jumpDrafts").click();
    const only = page.locator(surface === "popup" ? "#openDraft" : "#drafts button");
    await page.evaluate(() => { fixture.tabsUnavailable = true; });
    await only.press("Enter");
    await notice.waitFor();
    assert.ok(await only.evaluate(button => button === document.activeElement));
    assert.ok(await latest.isHidden());
    await page.evaluate(() => { fixture.beforeOpen = () => { fixture.drafts = []; }; });
    await page.keyboard.press("Enter");
    await page.waitForSelector("#draftOpenError:focus");
    assert.ok(await page.locator("#draftSection").isHidden());
    assert.ok(await latest.isHidden());
    assert.ok(await page.locator("#start").isEnabled());
    await page.evaluate(() => { fixture.tabsUnavailable = false; fixture.beforeOpen = null; });
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => fixture.editorOpens), 0);
    assert.deepEqual(await page.evaluate(() => fixture.messages), []);
    assert.deepEqual(errors, []);
  }));

  test(`${surface} returns to the acknowledged recording, independent of other drafts and the selected row`, { timeout: 35_000 }, async () => withBrowser(async (browser, base) => {
    const page = await browser.newPage({ viewport: { width: 280, height: 320 }, reducedMotion: "reduce" });
    const url = `${base}/${surface}/${surface}.html`;
    const open = page.locator("#openRecording");
    const start = page.locator("#start");
    const status = page.locator("#status");
    const finish = page.locator("#finish");
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(url + "?scenario=review");
    await page.evaluate(() => {
      // A real action popup can disappear when the editor takes focus. Exercise
      // the path where this view stays mounted, as in a docked side panel.
      window.close = () => {};
      fixture.otherDrafts = Array.from({ length: 6 }, (_, i) => ({
        id: "other-" + i, title: "別の下書き " + i, updatedAt: "2026-12-01T00:00:00Z", steps: [{}]
      }));
      fixture.otherDrafts[0].title = "申請内容を確認する手順書";
      fixture.otherDrafts[0].steps = [{}, {}];
    });
    await finish.press("Enter");
    await page.waitForSelector("#openRecording:enabled:focus");
    assert.equal(await page.evaluate(() => fixture.finishSession), "synthetic-session");
    assert.deepEqual(await page.evaluate(() => fixture.openedIds), ["synthetic-draft"]);
    assert.equal(await open.evaluate(node => getComputedStyle(node).animationName), "none");
    const receipt = page.locator("#recordReceipt");
    assert.ok(await receipt.isVisible());
    assert.equal(await receipt.locator("#receiptTitle").textContent(), "申請内容を確認する手順書");
    assert.equal(await receipt.locator("#receiptSteps").textContent(), "2手順");
    assert.equal(await open.getAttribute("aria-describedby"), "status recordReceipt");
    assert.equal(await receipt.evaluate(node => getComputedStyle(node).animationName), "none");
    assert.match(await page.locator("#jumpDrafts").innerText(), /下書き7件を見る/);
    if (surface === "sidepanel") {
      const marked = page.locator('#drafts [data-current="true"]');
      assert.equal(await marked.count(), 1);
      assert.equal(await marked.getAttribute("data-draft-id"), "synthetic-draft");
      assert.match(await marked.locator("button").getAttribute("aria-label"), /今回の記録/);
      assert.equal(await page.locator('#drafts [data-draft-id=other-0] .draft-current:visible').count(), 0);
    } else {
      const options = await page.locator("#recentDraft option").evaluateAll(list => list.filter(opt => opt.label.includes("今回の記録")).map(opt => opt.value));
      assert.deepEqual(options, ["synthetic-draft"]);
    }
    assert.notEqual(await open.evaluate(node => getComputedStyle(node).backgroundColor),
      await start.evaluate(node => getComputedStyle(node).backgroundColor), "start is now the secondary action");
    for (const [width, height] of [[280,320], [320,384], [360,600], [440,740]]) {
      await page.setViewportSize({ width, height });
      await checkLayout(page);
      assert.ok(await open.evaluate(node => {
        const rect = node.getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= innerHeight && node === document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      }), `reopen remains in view at ${width} × ${height}`);
      await page.screenshot({ path: resolve(evidence, `${surface}-saved-${width}.png`) });
    }
    await page.locator("#jumpDrafts").press("Enter");
    if (surface === "sidepanel") {
      await page.evaluate(() => {
        const original = fixture.drafts.find(draft => draft.id === "synthetic-draft");
        original.updatedAt = "2026-12-02T00:00:00Z";
        original.title = "申請内容を確認する手順書（改訂後）";
        original.steps.push({});
      });
      await page.waitForFunction(() => document.querySelector("#receiptSteps").textContent === "3手順");
      assert.equal(await receipt.locator("#receiptTitle").textContent(), "申請内容を確認する手順書（改訂後）");
      assert.equal(await page.locator("#drafts article:first-child[data-current=true]").getAttribute("data-draft-id"), "synthetic-draft");
      assert.equal(await page.locator("#draftSearch:focus").count(), 1);
      await page.locator("#draftSearch").fill("別の下書き 3");
      assert.equal(await page.locator("#drafts button:visible").count(), 1);
    } else {
      await page.locator("#recentDraft").selectOption("other-3");
    }
    assert.match(await receipt.locator("#receiptTitle").textContent(), /^申請内容を確認する手順書/);
    await page.locator("#backToRecord").press("Enter");
    assert.ok(await page.locator("#mode").evaluate(el => el === document.activeElement && el.getBoundingClientRect().bottom <= innerHeight));
    await page.evaluate(() => { fixture.tabsUnavailable = true; });
    await open.focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.activeElement?.id === "status" && document.activeElement.textContent.includes("開けません"));
    await page.keyboard.press("Tab");
    assert.ok(await open.evaluate(node => node === document.activeElement));
    await page.evaluate(() => {
      fixture.tabsUnavailable = false;
      const open = document.querySelector("#openRecording");
      open.click(); open.click();
    });
    await page.waitForFunction(() => fixture.openedIds.length === 2 && !document.querySelector("#openRecording").disabled);
    assert.deepEqual(await page.evaluate(() => fixture.openedIds), ["synthetic-draft", "synthetic-draft"]);
    assert.equal(await page.evaluate(() => fixture.messages.filter(type => type === "capture:finish").length), 1);
    await start.click();
    await finish.waitFor();
    assert.equal(await open.isVisible(), false);
    assert.equal(await receipt.isVisible(), false);
    assert.equal(await receipt.locator("#receiptTitle").textContent(), "");
    await page.locator("#cancel").click();
    await page.locator("#discardDialog .danger").click();
    await page.waitForSelector("#start:enabled");
    assert.equal(await open.isVisible(), false, "the completed link belongs to one recording");
    assert.equal(await start.textContent(), "記録を開始");
    assert.match(await status.textContent(), /下書きは残っています/);
    await page.goto(url + "?scenario=drafts");
    await page.locator("#jumpDrafts").click();
    assert.equal(await open.isVisible(), false, "a new view cannot identify a recording from draft order");
    assert.equal(await page.locator(surface === "popup" ? "#recentDraft:focus" : "#drafts button:focus").count(), 1);
    assert.match(await page.locator("#jumpDrafts").innerText(), /下書き1件を見る/);
    assert.equal(await receipt.isVisible(), false);
    await page.locator("#backToRecord").press("Enter");
    assert.equal(await page.locator("#mode:focus").count(), 1);
    assert.deepEqual(errors, []);
  }));

  test(`${surface} never guesses an unacknowledged draft and prioritizes restoration`, { timeout: 30_000 }, async () => withBrowser(async (browser, base) => {
    const page = await browser.newPage({ viewport: { width: 320, height: 480 }, reducedMotion: "reduce", forcedColors: "active" });
    const url = `${base}/${surface}/${surface}.html?scenario=review`;
    const open = page.locator("#openRecording");
    await page.goto(url);
    await page.evaluate(() => { fixture.noDraftId = true; });
    await page.locator("#finish").press("Enter");
    await page.waitForFunction(() => document.querySelector("#status").textContent.includes("確認できません"));
    assert.equal(await open.isVisible(), false);
    await page.locator("#jumpDrafts").click();
    assert.equal(await page.evaluate(() => fixture.editorOpens), 0, "a single draft in the list is not proof of identity");
    await page.goto(url);
    await page.evaluate(() => { fixture.tabsUnavailable = fixture.draftsFailure = true; });
    await page.locator("#finish").press("Enter");
    await page.waitForFunction(() => document.querySelector("#status").textContent.includes("編集画面と下書き一覧"));
    await page.setViewportSize({ width: 280, height: 320 });
    await open.waitFor();
    assert.ok(await open.evaluate(node => node.getBoundingClientRect().bottom + 5 <= innerHeight), "leave room for the focus outline");
    await page.screenshot({ path: resolve(evidence, `${surface}-saved-list-failure.png`) });
    await page.evaluate(() => { fixture.tabsUnavailable = false; });
    await open.press("Enter");
    await page.waitForFunction(() => fixture.editorOpens === 1);
    assert.deepEqual(await page.evaluate(() => fixture.openedIds), ["synthetic-draft"]);
    await page.setViewportSize({ width: 320, height: 480 });
    await page.emulateMedia({ reducedMotion: "no-preference", forcedColors: "active" });
    await page.goto(url);
    await page.evaluate(() => { fixture.restoreAfterFinish = true; });
    await page.locator("#finish").press("Enter");
    await page.waitForSelector("#restore:enabled:focus");
    assert.equal(await open.isVisible(), false);
    await page.keyboard.press("Enter");
    await page.waitForSelector("#openRecording:enabled:focus");
    await checkLayout(page);
    assert.equal(await open.evaluate(node => getComputedStyle(node).animationDuration), "0.14s");
    await page.screenshot({ path: resolve(evidence, `${surface}-restored-forced-colors.png`), animations: "disabled" });
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => fixture.editorOpens === 2);
    assert.deepEqual(await page.evaluate(() => fixture.openedIds), ["synthetic-draft", "synthetic-draft"]);
  }));

  test(`${surface} has coherent narrow states, keyboard focus and repeated-action guards`, {timeout:60_000}, async () => withBrowser(async (browser, base) => {
    const page = await browser.newPage({viewport:{width:360,height:720}, reducedMotion:"reduce"});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const url=`${base}/${surface}/${surface}.html`;
    await page.goto(url);
    await page.waitForFunction(()=>!document.querySelector('#start').disabled);
    await checkLayout(page);
    await page.screenshot({path:resolve(evidence,`${surface}-360-ready.png`)});
    if(surface==='sidepanel') assert.equal(await page.locator('#liveProgress').isVisible(),false, 'idle capture diagnostics stay hidden');
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('#mode').evaluate(el=>el===document.activeElement),true);
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('#start').evaluate(el=>el===document.activeElement && getComputedStyle(el).outlineStyle!=='none'),true);
    await page.screenshot({path:resolve(evidence,`${surface}-keyboard-focus.png`)});
    await page.evaluate(()=>{ fixture.delay=550; document.querySelector('#start').click(); document.querySelector('#start').click(); document.querySelector('#start').click(); });
    assert.equal(await page.locator('#start').isDisabled(),true);
    await page.screenshot({path:resolve(evidence,`${surface}-starting.png`)});
    await page.waitForFunction(()=>fixture.state.phase==='recording' && !document.querySelector('#finish').disabled);
    assert.equal(await page.evaluate(()=>fixture.messages.filter(value=>value==='capture:start').length),1);
    if(surface==='sidepanel') assert.equal(await page.locator('#liveImageSummary').isVisible(),false, 'empty live counters stay hidden');
    await page.locator('#pause').click();
    await page.waitForFunction(()=>fixture.state.phase==='paused' && !document.querySelector('#resume').disabled);
    assert.match(await page.locator(surface==='sidepanel'?'#introTitle':'#recordingState').textContent(),/一時停止/);
    await page.locator('#resume').click();
    await page.waitForFunction(()=>fixture.state.phase==='recording' && !document.querySelector('#pause').disabled);
    await page.evaluate(()=>{fixture.delay=0;fixture.failure='capture:finish';});
    await page.locator('#finish').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('確認できません'));
    assert.equal(await page.locator('#finish').isVisible(),true);
    assert.equal(await page.evaluate(()=>fixture.drafts.length),0);
    await page.screenshot({path:resolve(evidence,`${surface}-finish-failed.png`)});
    await page.evaluate(()=>{fixture.failure=null;fixture.tabsUnavailable=true;});
    await page.locator('#finish').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('編集画面を開けません'));
    assert.equal(await page.evaluate(()=>fixture.drafts.length),1);
    assert.equal(await page.locator('#draftSection').isVisible(),true);
    await checkLayout(page);
    assert.equal(await page.locator('#status').evaluate(el=>{const rect=el.getBoundingClientRect();return rect.top>=0 && rect.bottom<=innerHeight;}),true,'saved-draft recovery message is visible without scrolling');
    await page.screenshot({path:resolve(evidence,`${surface}-saved-editor-unavailable.png`)});
    for (const width of [280,360]) {
      await page.setViewportSize({width,height:720});
      const recoveryAction = '#openRecording';
      assert.equal(await page.locator(recoveryAction).first().evaluate(el=>{const rect=el.getBoundingClientRect();return rect.top>=0 && rect.bottom<=innerHeight;}),true,'saved-draft recovery action is visible without scrolling');
      assert.equal(await page.locator(recoveryAction).evaluate(el=>el.previousElementSibling?.id==='status'),true,'the visual recovery priority also matches DOM/tab order');
      await checkLayout(page);
      await page.screenshot({path:resolve(evidence,`${surface}-${width}-saved-editor-recovery.png`)});
    }
    for(const width of [320,280]) {
      await page.setViewportSize({width,height:720});
      await page.goto(`${url}?scenario=drafts`);
      await page.waitForFunction(()=>!document.querySelector('#draftSection').hidden);
      assert.equal(await page.locator("#draftSection img").count(), 0, "a list cannot expose the source pixels of a redacted draft");
      assert.doesNotMatch(await page.locator('#status').textContent(),/状態を確認しています/);
      await checkLayout(page);
      await page.screenshot({path:resolve(evidence,`${surface}-${width}-long-draft.png`)});
    }
    await page.goto(url);
    await page.waitForFunction(()=>!document.querySelector('#start').disabled);
    await page.evaluate(()=>{fixture.noActiveTab=true;});
    await page.locator('#start').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('タブが見つかりません'));
    assert.equal(await page.evaluate(()=>fixture.messages.includes('capture:start')),false,'an invalid tab must not start a recording');
    assert.equal(await page.locator('#start').isDisabled(),false);
    assert.equal(await page.locator('#status').evaluate(el=>{const rect=el.getBoundingClientRect();return rect.top>=0 && rect.bottom<=innerHeight;}),true,'start failure is visible without scrolling');
    await page.screenshot({path:resolve(evidence,`${surface}-no-active-tab.png`)});
    await page.evaluate(()=>{
      fixture.noActiveTab=false;
      fixture.failure='capture:start';
      fixture.urlReads=0;
      chrome.tabs.query=async()=>[{
        id:1,
        get url(){fixture.urlReads++;return 'SYNTHETIC_URL';},
        get pendingUrl(){fixture.urlReads++;return 'SYNTHETIC_PENDING_URL';}
      }];
    });
    await page.locator('#start').click();
    await page.waitForFunction(()=>fixture.messages.includes('capture:start') && !document.querySelector('#start').disabled);
    const guidance = await page.locator('#status').textContent();
    assert.match(guidance,/記録したいサイト.*めっちゃマニュアル.*アイコン/);
    assert.match(guidance,/新しいタブ.*拡張機能の管理画面.*記録できません/);
    assert.doesNotMatch(guidance,/タブが見つかりません|SYNTHETIC|権限がありません/);
    assert.equal(await page.evaluate(()=>fixture.urlReads),0);
    await checkLayout(page);
    assert.equal(await page.locator('#finish').isVisible(),false);
    assert.match(await page.locator(surface==='sidepanel'?'#introTitle':'#recordingState').textContent(),/開始できません/);
    await page.screenshot({path:resolve(evidence,`${surface}-permission-denied.png`)});
    await page.evaluate(hold=>{
      fixture.startError='CAPTURE_STORAGE_UNAVAILABLE';
      fixture.draftsFailure=true;
      fixture.holdStart=hold;
    },surface==='sidepanel');
    await page.locator('#start').press('Enter');
    if (surface==='sidepanel') {
      await page.waitForFunction(()=>fixture.releaseStart);
      await page.evaluate(()=>{fixture.statusFailure=true;});
      await page.waitForFunction(()=>document.querySelector('#introTitle').dataset.phase==='unavailable');
      await page.evaluate(()=>{fixture.holdStart=false;fixture.releaseStart();});
      await page.waitForFunction(()=>!document.querySelector('#start').hasAttribute('aria-busy'));
      assert.equal(await page.evaluate(()=>document.activeElement?.id),'status');
      await page.evaluate(()=>{fixture.statusFailure=false;});
    }
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('保存先') && !document.querySelector('#start').disabled);
    if (surface==='sidepanel') {
      const reads=await page.evaluate(()=>fixture.statusRequests);
      await page.waitForFunction(n=>fixture.statusRequests>n,reads);
    }
    const failedStart=page.locator('#start');
    assert.ok(await failedStart.evaluate(el => {
      const note=document.querySelector('#privacy').getBoundingClientRect(), rect=el.getBoundingClientRect();
      return note.top>=0 && note.bottom<=rect.top && rect.bottom<=innerHeight-5;
    }));
    assert.equal(await failedStart.getAttribute('aria-describedby'),'status privacy privacyNote');
    assert.equal(await failedStart.evaluate(el=>el===document.activeElement),true);
    assert.equal(await page.locator('#finish').isVisible(),false);
    assert.equal(await page.locator('#status').getAttribute('data-tone'),'error');
    assert.match(await page.locator('#status').textContent(),/保存先.*開始できません[\s\S]*空き容量.*もう一度/);
    assert.doesNotMatch(await page.locator('#status').textContent(),/SYNTHETIC|CAPTURE_|管理画面|アイコン/);
    await checkLayout(page);
    await page.evaluate(()=>{fixture.failure=fixture.startError=null;fixture.draftsFailure=false;});
    await page.locator('#start').press('Enter');
    await page.waitForFunction(()=>fixture.state.phase==='recording' && !document.querySelector('#finish').disabled);
    assert.doesNotMatch(await page.locator('#status').textContent(),/保存先|管理画面|タブが見つかりません/);
    assert.equal(await failedStart.getAttribute('aria-describedby'),'privacy privacyNote');
    assert.equal(await page.evaluate(()=>fixture.urlReads),0);
    await page.goto(`${url}?scenario=offline`);
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('確認できません') || document.querySelector('#status').textContent.includes('読み込めません'));
    assert.equal(await page.locator('#start').isDisabled(),true);
    await page.screenshot({path:resolve(evidence,`${surface}-offline.png`)});
    assert.deepEqual(errors,[]);
    await page.close();
  }));
}

for (const surface of ["popup", "sidepanel"]) {
  test(`${surface} distinguishes same-title drafts by date or order on returning`, { timeout: 30_000 }, async () => withBrowser(async (browser, base) => {
    const page = await browser.newPage({ viewport: { width: 280, height: 480 }, reducedMotion: "reduce" });
    await page.goto(`${base}/${surface}/${surface}.html?scenario=duplicates`);
    await page.waitForSelector("#jumpDrafts:enabled:visible");
    await page.evaluate(() => { window.close = () => {}; document.documentElement.style.fontSize = "20px"; });
    assert.ok(await page.locator("#recordReceipt").isHidden());
    await page.locator("#jumpDrafts").press("Enter");
    const labels = surface === "popup"
      ? await page.locator("#recentDraft option").evaluateAll(options => options.map(item => item.label))
      : await page.locator("#drafts button").evaluateAll(buttons => buttons.map(node => node.getAttribute("aria-label")));
    assert.equal(new Set(labels).size, 3);
    for (const value of labels) {
      assert.match(value, /予約を確定する/);
      assert.match(value, /2026\/12\//);
      assert.doesNotMatch(value, /今回の記録|revision-/);
    }
    assert.notEqual(labels[0].match(/2026\/12\/\d+/)[0], labels[1].match(/2026\/12\/\d+/)[0]);
    assert.doesNotMatch(labels[0], /同名/);
    assert.match(labels[1], /同名 1\/2/);
    assert.match(labels[2], /同名 2\/2/);
    if (surface === "popup") {
      const picker = page.locator("#recentDraft");
      await picker.selectOption("revision-1");
      assert.equal(await page.locator("#draftValue").textContent(), labels[1]);
      await page.keyboard.press("Tab");
      assert.ok(await page.locator("#openDraft").evaluate(node => node === document.activeElement));
    } else {
      await page.locator('#drafts [data-draft-id="revision-1"] button').focus();
    }
    await checkLayout(page);
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => fixture.openedIds.length > 0);
    assert.deepEqual(await page.evaluate(() => fixture.openedIds), ["revision-1"]);
    await page.close();
  }));

  test(`${surface} confirms discard, binds it to one session and preserves responsive controls`, { timeout: 30_000 }, async () => withBrowser(async (browser, base) => {
    const page = await browser.newPage({ viewport: { width: 280, height: 560 }, reducedMotion: "reduce" });
    await page.goto(`${base}/${surface}/${surface}.html`);
    await page.waitForFunction(() => !document.querySelector("#start").disabled);
    const modes = await page.locator("#mode option").evaluateAll((options) => options.map((option) => option.value));
    assert.deepEqual(modes, ["pc", "smartphonePortrait", "smartphoneLandscape", "tabletPortrait", "tabletLandscape"]);
    for (const mode of modes) {
      await page.selectOption("#mode", mode);
      assert.equal(await page.locator("#modeNote").isVisible(), mode !== "pc");
      assert.equal(await page.locator(".mode-picker .icon:visible").count(), 1);
      assert.ok(await page.locator("#start").evaluate((button) => button.getBoundingClientRect().bottom <= innerHeight));
      await checkLayout(page);
    }
    await page.screenshot({ path: resolve(evidence, surface + "-tablet-mode.png") });
    await page.locator("#start").click();
    await page.locator("#pause").waitFor();
    assert.equal(await page.evaluate(() => fixture.state.mode), "tabletLandscape");
    assert.equal(await page.locator("#mode").isVisible(), false);
    assert.equal(await page.locator("#modeBadge").innerText(), "タブレット（横）");
    await page.screenshot({ path: resolve(evidence, surface + "-awaiting-steps.png") });
    await page.locator("#cancel").focus();
    await page.keyboard.press("Enter");
    await page.locator("#discardDialog").waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.value), "keep");
    await checkLayout(page);
    await page.screenshot({ path: resolve(evidence, surface + "-discard-confirm.png") });
    await page.keyboard.press("Escape");
    await page.locator("#discardDialog").waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => fixture.messages.includes("capture:cancel")), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), "cancel");
    await page.locator("#cancel").click();
    await page.locator("#discardDialog [value=discard]").click();
    await page.waitForFunction(() => !document.querySelector("#start").disabled && !document.querySelector("#start").hidden);
    assert.equal(await page.evaluate(() => fixture.cancelSession), "synthetic-session");
    assert.equal(await page.evaluate(() => fixture.messages.filter((m) => m === "capture:cancel").length), 1);
    await page.goto(`${base}/${surface}/${surface}.html?scenario=recording`);
    await page.locator("#cancel").click();
    await page.evaluate(() => { fixture.state.sessionId = "new-session"; });
    if (surface === "sidepanel") {
      await page.locator("#discardDialog").waitFor({ state: "hidden" });
      assert.equal(await page.evaluate(() => fixture.messages.includes("capture:cancel")), false);
    } else {
      await page.locator("#discardDialog [value=discard]").click();
      await page.waitForFunction(() => fixture.cancelSession && !document.querySelector("#cancel").disabled);
      assert.equal(await page.evaluate(() => fixture.cancelSession), "synthetic-session");
    }
    assert.equal(await page.evaluate(() => fixture.state.sessionId), "new-session");
    await page.close();
  }));
}

test("sidepanel explains the result of finishing with no steps above the scrolling list", { timeout: 30_000 }, async () => withBrowser(async (browser, base) => {
  const page = await browser.newPage({ viewport: { width: 280, height: 480 }, reducedMotion: "reduce" });
  await page.goto(base + "/sidepanel/sidepanel.html");
  await page.waitForSelector("#start:enabled");
  await page.locator("#start").press("Enter");
  const status = page.locator("#liveCurrentStatus");
  const cover = page.locator("#saveCover");
  await page.waitForSelector("#saveCover:enabled:visible");
  for (const [height, font] of [[320,16], [480,20], [600,24]]) {
    await page.setViewportSize({width:280, height});
    await page.evaluate(font => { document.documentElement.style.fontSize = font + "px"; }, font);
    for (const checked of [false, true]) {
      await cover.setChecked(checked);
      await page.locator("#liveSection").evaluate(el => { el.scrollTop = el.scrollHeight; });
      await checkLayout(page);
      assert.match(await status.textContent(), checked ? /1枚撮影/ : /画像なし/);
      assert.ok(await status.evaluate(el => {
        const box = el.getBoundingClientRect();
        return box.top >= 0 && box.bottom < innerHeight && box.height <= parseFloat(getComputedStyle(el).lineHeight) + 1 &&
          document.elementFromPoint(box.x + 4, box.y + 4) === el;
      }), "the result remains visible on a single line");
    }
  }
  await page.locator("#pause").press("Enter");
  await page.waitForSelector("#resume:enabled:visible");
  assert.ok(await cover.isHidden());
  assert.doesNotMatch(await status.textContent(), /1枚撮影/);
  await page.locator("#resume").press("Enter");
  await page.waitForSelector("#saveCover:visible");
  assert.ok(!(await cover.isChecked()));
  assert.match(await status.textContent(), /画像なし/);
  const notice = page.locator("#status");
  await page.setViewportSize({ width: 280, height: 320 });
  await page.waitForFunction(() => {
    const node = document.querySelector("#status");
    return node.tabIndex === 0 && node.scrollHeight > node.clientHeight;
  });
  await page.locator("#liveSection").focus();
  await page.keyboard.press("Shift+Tab");
  assert.ok(await notice.evaluate(node => node === document.activeElement));
  await page.keyboard.press("End");
  await page.waitForFunction(() => document.querySelector("#status").scrollTop > 0);
  await page.setViewportSize({ width: 420, height: 820 });
  await page.waitForFunction(() => document.querySelector("#status").tabIndex === -1);
  assert.ok(await notice.evaluate(node => node === document.activeElement), "fitting the notice does not move focus");
  await page.close();
}));

test("popup shows the selected draft's full suffix before opening it and through retry", { timeout: 30_000 }, async () => withBrowser(async (browser, base) => {
  const page = await browser.newPage({ viewport: { width: 280, height: 360 }, reducedMotion: "reduce" });
  const picker = page.locator("#recentDraft");
  const open = page.locator("#openDraft");
  const label = page.locator("#draftValue");
  const details = page.locator("#recentDetails");
  const prefix = "経理部の月次申請内容を確認してから承認担当者へ引き継ぐ手順書・";
  const extreme = "A".repeat(1024) + "<img>最終版";
  await page.goto(base + "/popup/popup.html?scenario=review");
  await page.evaluate(([prefix, extreme]) => {
    window.close = () => {};
    fixture.otherDrafts = [prefix + "東京", prefix + "大阪", "経費", "　", extreme].map((title, i) => ({
      id: "copy-" + i, title, updatedAt: i < 3 ? "2026-12-01T12:00:00Z" : "",
      steps: [{ description: "PRIVATE_STEP" }], screenshots: [{ dataUrl: "PRIVATE_PIXEL" }]
    }));
  }, [prefix, extreme]);
  await page.locator("#finish").press("Enter");
  await page.waitForSelector("#openRecording:enabled");
  await page.locator("#jumpDrafts").click();
  async function checkTitle(title) {
    await checkLayout(page);
    assert.equal(await label.count(), 1, "the popup needs a wrapping label for its single-line native picker");
    assert.equal(await label.textContent(), "1手順 · " + title);
    assert.equal(await label.getAttribute("aria-hidden"), "true", "the native option already announces the name");
    assert.ok(await label.evaluate(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const last = [...range.getClientRects()].at(-1);
      const box = el.getBoundingClientRect();
      return last && last.left >= box.left && last.right <= box.right + 1 && last.bottom <= box.bottom &&
        last.top >= 0 && last.bottom <= innerHeight && document.elementFromPoint(last.x + 1, last.y + 1)?.id === "recentDraft";
    }), "the last line must be visible and clickable as part of the native picker");
    assert.equal(await page.locator("#draftSection img").count(), 0);
    assert.doesNotMatch(await page.locator("#draftSection").innerHTML(), /PRIVATE_STEP|PRIVATE_PIXEL/);
  }
  await picker.selectOption("copy-0");
  await checkTitle(prefix + "東京");
  await page.keyboard.press("ArrowDown");
  assert.equal(await picker.inputValue(), "copy-1");
  await checkTitle(prefix + "大阪");
  assert.match(await details.innerText(), /2026.*更新/);
  assert.deepEqual(await page.evaluate(() => fixture.openedIds), ["synthetic-draft"]);
  await page.screenshot({ path: resolve(evidence, "popup-similar-choice.png") });
  await page.evaluate(() => { fixture.tabsUnavailable = true; });
  await open.press("Enter");
  await page.waitForSelector("#openDraft:enabled:focus[aria-describedby=draftOpenError]");
  for (const [width, height] of [[280, 320], [480, 280], [320, 480]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())));
    await checkTitle(prefix + "大阪");
  }
  await page.screenshot({ path: resolve(evidence, "popup-similar-retry.png") });
  await page.evaluate(() => { fixture.tabsUnavailable = false; });
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => fixture.editorOpens === 2);
  assert.deepEqual(await page.evaluate(() => fixture.openedIds), ["synthetic-draft", "copy-1"]);
  await checkTitle(prefix + "大阪");
  await picker.focus();
  await picker.selectOption("copy-2");
  await checkTitle("経費");
  await picker.selectOption("copy-3");
  await checkTitle("無題の下書き");
  assert.ok(await details.isHidden());
  await page.evaluate(() => { document.documentElement.style.fontSize = "20px"; });
  await picker.selectOption("copy-4");
  await checkTitle(extreme);
  await page.locator("#start").focus();
  await page.keyboard.press("Tab");
  assert.ok(await page.locator("#backToRecord").evaluate(el => el === document.activeElement));
  await page.keyboard.press("Tab");
  assert.ok(await picker.evaluate(el => el === document.activeElement));
  await checkTitle(extreme);
  await page.evaluate(() => {
    fixture.tabsUnavailable = true;
    fixture.beforeOpen = id => { fixture.drafts = fixture.drafts.filter(draft => draft.id !== id); };
  });
  await open.press("Enter");
  await page.waitForSelector("#draftOpenError:focus");
  assert.equal(await picker.inputValue(), "");
  assert.equal(await label.textContent(), "下書きを選んでください");
  assert.ok(await open.isDisabled());
  assert.ok(await details.isHidden());
}));

test("sidepanel never redirects a failed choice to the next draft, even on an immediate failure", { timeout: 30_000 }, async () => withBrowser(async (browser, base) => {
  const page = await browser.newPage({ viewport: { width: 280, height: 360 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const chosen = page.locator('#drafts button[data-draft-id="chosen"]');
  const notice = page.locator("#draftOpenError");
  // Short lists lack a search field. Losing focus to the first remaining
  // button can otherwise make the user's next Enter open a different draft.
  for (const count of [2, 3, 4, 7]) {
    await page.goto(base + "/sidepanel/sidepanel.html?scenario=review");
    await page.evaluate(count => {
      fixture.otherDrafts = Array.from({ length: count - 1 }, (_, i) => ({
        id: i ? "other-" + i : "chosen", title: "経費申請の確認 " + i, steps: [{}]
      }));
    }, count);
    await page.locator("#finish").press("Enter");
    await page.waitForSelector("#openRecording:enabled");
    await page.locator("#jumpDrafts").click();
    await chosen.focus();
    await page.evaluate(pause => {
      fixture.tabsUnavailable = true;
      fixture.beforeOpen = id => { fixture.drafts = fixture.drafts.filter(item => item.id !== id); };
      if (pause) {
        const open = chrome.tabs.create;
        chrome.tabs.create = async options => {
          await new Promise(resolve => { fixture.continueOpen = resolve; });
          return open(options);
        };
      }
    }, count === 7);
    await page.keyboard.press("Enter");
    if (count === 7) {
      await page.waitForFunction(() => !!fixture.continueOpen);
      await page.locator("#draftSearch").fill("経費申請 ２");
      await page.evaluate(() => fixture.continueOpen());
    }
    await notice.waitFor();
    assert.match(await notice.innerText(), /一覧にありません/);
    await page.evaluate(() => { fixture.tabsUnavailable = false; fixture.beforeOpen = null; });
    if (count === 7) {
      assert.equal(await page.evaluate(() => document.activeElement.id), "draftSearch");
      assert.equal(await page.locator("#draftSearch").inputValue(), "経費申請 ２");
    } else {
      assert.ok(await notice.evaluate(node => {
        const rect = node.getBoundingClientRect();
        return document.activeElement === node && rect.top >= 0 && rect.bottom <= innerHeight;
      }), "a vanished draft leaves visible, non-actionable feedback");
      await page.keyboard.press("Enter");
    }
    assert.deepEqual(await page.evaluate(() => fixture.openedIds), ["synthetic-draft"]);
  }
  assert.deepEqual(errors, []);
}));

test("sidepanel distinguishes saved raw images from reviewed images and aligns the recorded click", { timeout: 30_000 }, async () => withBrowser(async (browser, base) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 720 }, reducedMotion: "reduce" });
  await page.goto(base + "/sidepanel/sidepanel.html?scenario=review");
  await page.waitForFunction(() => document.querySelector(".is-current img")?.naturalWidth > 0);
  assert.match(await page.locator("#liveCurrentStatus").textContent(), /保存済み.*要確認/);
  assert.equal(await page.locator("#liveImageSummary").textContent(), "画像あり 2/2・要確認 2");
  assert.doesNotMatch(await page.locator("body").innerText(), /保護した領域|安全な画像/);
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0, "motion preferences apply to state and step transitions");
  const firstImage = await page.locator(".step-card img").first().elementHandle();
  for (const [width, height] of [[360,720],[280,560],[320,480]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(() => {
      const list = document.querySelector("#liveSection");
      return list.scrollHeight - list.scrollTop - list.clientHeight < 2;
    });
    await checkLayout(page);
    const bounds = await page.locator(".is-current").evaluate((step) => {
      const image = step.querySelector("img").getBoundingClientRect();
      const marker = step.querySelector(".click-target").getBoundingClientRect();
      const scroller = document.querySelector("#liveSection").getBoundingClientRect();
      return {
        left: (marker.left - image.left) / image.width, top: (marker.top - image.top) / image.height,
        width: marker.width / image.width, height: marker.height / image.height,
        imageVisible: image.top >= scroller.top - 1 && image.bottom <= scroller.bottom + 1,
        footerVisible: document.querySelector("#finish").getBoundingClientRect().bottom <= innerHeight
      };
    });
    assert.equal(bounds.imageVisible, true, "the current screenshot fits the live list");
    assert.equal(bounds.footerVisible, true, "the finish action stays visible");
    for (const [key, expected] of Object.entries({ left: 420/640, top: 242/360, width: 160/640, height: 46/360 })) {
      assert.ok(Math.abs(bounds[key] - expected) < .001, "position of " + key + " tracks the exact image");
    }
    await page.screenshot({ path: resolve(evidence, `sidepanel-${width}-review.png`) });
  }
  await page.evaluate(() => {
    fixture.state.events.push({eventId: "third", at: 3, kind: "input", label: "選択欄"});
    fixture.state.stepImageRefs.push({eventId: "third", status: "queued", version: 1});
  });
  await page.waitForFunction(() => document.querySelector("#liveImageSummary").textContent.includes("準備中 1"));
  assert.equal(await page.locator(".is-current .step-text p").textContent(), "選択欄から項目を選ぶ");
  assert.match(await page.locator("#liveCurrentStep").textContent(), /選択欄から項目を選ぶ/);
  assert.ok(await firstImage.evaluate((image) => image.isConnected), "unchanged screenshots survive a new step");
  assert.equal(await page.evaluate(() => fixture.draftReads), 0, "returning to a recording must not load unrelated draft images");
  await page.close();
}));

test('sidepanel follows the actual inner scroller, preserves reading position and exposes recovery states', {timeout:60_000}, async()=>withBrowser(async(browser,base)=>{
  const page=await browser.newPage({viewport:{width:360,height:720},reducedMotion:'reduce'});
  const url=`${base}/sidepanel/sidepanel.html`;
  await page.goto(`${url}?scenario=recording`);
  await page.waitForFunction(()=>document.querySelectorAll('.step-card').length===18);
  await page.waitForFunction(()=>{const list=document.querySelector('#liveSection');return list.scrollTop>0 && list.scrollHeight-list.scrollTop-list.clientHeight<2;});
  await checkLayout(page);
  assert.doesNotMatch(await page.locator('#liveImageSummary').textContent(),/準備中 0|取得できず 0|要確認 0|説明のみ 0/);
  await page.screenshot({path:resolve(evidence,'sidepanel-360-recording.png')});
  await page.locator('#liveSection').evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));
  await page.waitForFunction(()=>!document.querySelector('#liveLatest').hidden);
  await page.evaluate(()=>fixture.setState('recording',19));
  await page.waitForFunction(()=>document.querySelectorAll('.step-card').length===19);
  assert.ok(await page.locator('#liveSection').evaluate(el=>el.scrollTop<5),'reading older steps must not snap to the newest');
  await page.locator('#liveLatest').click();
  await page.waitForFunction(()=>{const list=document.querySelector('#liveSection');return list.scrollHeight-list.scrollTop-list.clientHeight<2;});
  for (const width of [320,280]) {
    await page.setViewportSize({width,height:560});
    await checkLayout(page);
    await page.screenshot({path:resolve(evidence,`sidepanel-${width}-recording.png`)});
  }
  for(const scenario of ['paused','restore','cancel_failed']) {
    await page.goto(`${url}?scenario=${scenario}`);
    await page.waitForFunction(phase=>document.querySelector('#introTitle').getAttribute('data-phase')===phase,scenario==='restore'?'restore_pending':scenario);
    await checkLayout(page);
    if (scenario !== 'restore') assert.equal(await page.locator('#liveTitle').textContent(),'ここまでの手順');
    if (scenario === 'cancel_failed') assert.doesNotMatch(await page.locator('#liveCurrentStatus').textContent(),/操作を待っています/);
    await page.screenshot({path:resolve(evidence,`sidepanel-${scenario}.png`)});
  }
  assert.equal(await page.locator('#start').isVisible(),false);
  assert.equal(await page.locator('#finish').isVisible(),false);
  assert.equal(await page.locator('#resume').isVisible(),false);
  assert.equal(await page.locator('#cancel').isVisible(),true);
  await writeFile(resolve(evidence,'verification-scope.json'),JSON.stringify({adapter:'synthetic-capture-UI',viewports:[{width:360,height:720},{width:320,height:720},{width:280,height:720},{width:320,height:560},{width:280,height:560}],nativeRecording:'covered separately by extension-sidepanel-browser; this suite does not prove native recording or privacy'},null,2));
  await page.close();
}));

test("sidepanel keeps whole image warnings and a reachable jump while reading older steps", { timeout: 30_000 }, async () => withBrowser(async (browser, base) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 720 }, reducedMotion: "reduce" });
  await page.goto(base + "/sidepanel/sidepanel.html");
  await page.evaluate(() => {
    fixture.setState("recording", 8);
    for (const image of [...fixture.images, ...fixture.state.stepImageRefs]) image.status = "protected";
    for (const image of fixture.images) image.privacyReview = { reviewRequired: true, reasonCodes: ["manual_image_review"] };
  });
  const history = page.locator("#liveSection");
  const latest = page.locator("#liveLatest");
  const summary = page.locator("#liveImageSummary");
  const priority = page.locator("#liveImagePriority");
  await page.waitForFunction(() => document.querySelector("#liveSection").scrollTop > 0);
  await history.focus();
  await history.evaluate(list => list.scrollTop = 0);
  await latest.waitFor();
  const first = page.locator("#liveSteps > :first-child");
  const priorTop = (await first.boundingBox()).y;
  await page.evaluate(() => {
    fixture.state.events.push({ eventId: "pending", kind: "scroll", at: 9 });
    fixture.state.stepImageRefs.push({ eventId: "pending", version: 1, status: "queued" });
  });
  await page.waitForFunction(() => document.querySelector("#latestLabel").textContent === "新着 1件");
  assert.ok(Math.abs((await first.boundingBox()).y - priorTop) < 2);
  assert.equal(await summary.textContent(), "画像あり 8/9・準備中 1・要確認 8");
  assert.equal(await page.locator("#liveProgress").getAttribute("aria-live"), "off");
  assert.ok(await priority.isVisible(), "history needs a compact summary with the review count first");
  assert.equal(await priority.getAttribute("aria-hidden"), "true", "keep one accessible breakdown");

  async function checkPriority(firstLabel) {
    const labels = await priority.evaluate(node => {
      const bounds = node.getBoundingClientRect();
      const visible = [...node.children].filter(item => item.getBoundingClientRect().top < bounds.bottom - 1);
      return visible.map(item => {
        const box = item.getBoundingClientRect();
        return box.right <= bounds.right + 1 && box.bottom <= bounds.bottom + 1 && item.scrollWidth <= item.clientWidth + 1 ? item.textContent : "clipped";
      });
    });
    assert.equal(labels[0], firstLabel);
    assert.ok(!labels.includes("clipped"), "never show half of a label or hide its count");
    assert.ok(await latest.evaluate(button => {
      const box = button.getBoundingClientRect();
      return box.width >= 44 && box.height >= 44 && box.right <= innerWidth && box.bottom <= innerHeight &&
        button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    }));
    assert.equal(await priority.getAttribute("title"), await summary.textContent());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  await checkPriority("要確認 8");
  await page.screenshot({ path: resolve(evidence, "sidepanel-history-review.png") });
  await page.setViewportSize({ width: 320, height: 480 });
  await checkPriority("要確認 8");
  await page.screenshot({ path: resolve(evidence, "sidepanel-history-review-320.png") });
  await page.setViewportSize({ width: 280, height: 420 });
  await page.addStyleTag({ content: ".live-progress { font-family: monospace }" });
  await page.emulateMedia({ forcedColors: "active" });
  await checkPriority("要確認 8");
  const compactTop = (await first.boundingBox()).y;
  await page.evaluate(() => {
    for (let i = 9; i < 200; i++) {
      const eventId = "missing-" + i;
      fixture.state.events.push({ eventId, kind: "click", at: i + 1 });
      fixture.state.stepImageRefs.push({ eventId, version: 1, status: "failed" });
    }
  });
  await page.waitForFunction(() => document.querySelector("#latestLabel").textContent === "新着 192件");
  await checkPriority("取得できず 191");
  assert.equal(await summary.textContent(), "画像あり 8/200・準備中 1・取得できず 191・要確認 8");
  assert.ok(Math.abs((await first.boundingBox()).y - compactTop) < 2);
  assert.ok(await history.evaluate(list => list === document.activeElement));
  await page.screenshot({ path: resolve(evidence, "sidepanel-history-missing.png") });
  await latest.press("Enter");
  await page.waitForFunction(() => document.querySelector("#liveLatest").hidden);
  assert.ok(await priority.isHidden());
  assert.equal(await page.locator("#liveProgress").getAttribute("aria-live"), "polite");
  assert.ok(await history.evaluate(list => list === document.activeElement && list.scrollHeight - list.scrollTop - list.clientHeight < 2));
}));

test("sidepanel respects a scroll on the first frame after following new steps", { timeout: 20_000 }, async () => withBrowser(async (browser, base) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 560 }, reducedMotion: "reduce" });
  await page.goto(base + "/sidepanel/sidepanel.html");
  await page.waitForFunction(() => !document.querySelector("#start").disabled);
  const atBottom = await page.evaluate(() => new Promise((resolveAtBottom) => {
    const list = document.querySelector("#liveSection");
    const observer = new MutationObserver(() => {
      observer.disconnect();
      requestAnimationFrame(() => {
        const atBottom = list.scrollTop > 0 && list.scrollHeight - list.scrollTop - list.clientHeight < 2;
        list.scrollTop = 0;
        resolveAtBottom(atBottom);
      });
    });
    observer.observe(document.querySelector("#liveSteps"), { childList: true });
    fixture.setState("recording", 20);
  }));
  assert.equal(atBottom, true, "the panel followed the new steps before the reader scrolled");
  await page.evaluate(() => fixture.setState("recording", 21));
  await page.waitForFunction(() => document.querySelectorAll(".step-card").length === 21);
  assert.ok(await page.locator("#liveSection").evaluate((list) => list.scrollTop < 5), "no queued follow may override the reader");
  assert.equal(await page.locator("#liveLatest").isVisible(), true);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.locator("#liveLatest").focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => {
    const list = document.querySelector("#liveSection");
    return list === document.activeElement && document.querySelector("#liveLatest").hidden &&
      list.scrollHeight - list.scrollTop - list.clientHeight < 2;
  });
  await page.addStyleTag({ content: ".is-current .step-text { animation-play-state: paused !important }" });
  await page.evaluate(() => fixture.setState("recording", 22));
  await page.waitForFunction(() => document.querySelectorAll(".step-card").length === 22);
  assert.deepEqual(await page.locator(".is-current .step-text").evaluate(text => {
    const style = getComputedStyle(text);
    return [style.animationName, style.opacity];
  }), ["step-appear", "1"], "the new instruction should move at full contrast");
  await page.keyboard.press("Home");
  await page.waitForFunction(() => !document.querySelector("#liveLatest").hidden && document.querySelector("#liveSection").scrollTop < 5);
  await page.close();
}));

async function recordingHarness(surface, initialState = {}, {draftsFail = false, blockedList = false, imagesFail = false, statusFailsAfterStart = false, lostReply, initialDrafts = [], startError, tab = {id:1}} = {}) {
  const vm = await import('node:vm');
  const source = (await readFile(resolve(root, surface, `${surface}.js`), 'utf8')).replace(/^import .*;\r?\n/gm, '');
  const elements = new Map();
  const messages = [];
  let state = initialState;
  let pending;
  let release;
  const makeElement = () => {
    const element = { hidden:false, disabled:false, value:'pc', textContent:'', dataset:{}, children:[], listeners:{},
      style:{setProperty(){}}, classList:{add(){}}, setAttribute(){}, removeAttribute(){},
      addEventListener(type, handler){this.listeners[type]=handler;},
      replaceChildren(...children){this.children=children;}, append(...children){this.children.push(...children);},
      querySelectorAll(){return [];},querySelector(){return null;},
      getBoundingClientRect(){return {top:0,bottom:120,height:120};}
    };
    Object.defineProperty(element,'lastElementChild',{get:()=>element.children.at(-1)||null});
    return element;
  };
  const document = {documentElement:{style:{setProperty(){}}}, querySelector(selector){
    if(!elements.has(selector))elements.set(selector,makeElement());
    return elements.get(selector);
  },createElement:makeElement};
  vm.runInNewContext(source,{
    document, URL, CSS:{escape:value=>value}, ResizeObserver:undefined,
    requestAnimationFrame:callback=>callback(),
    setTimeout:(callback, ms)=>{if (blockedList && ms===4000) queueMicrotask(callback); return 1;},clearTimeout(){},
    window:{innerHeight:720,scrollY:0,addEventListener(){},matchMedia:()=>({matches:true}),scrollTo(){},scrollBy(){},close(){}},
    draftStore:{list:async()=>{if(blockedList)return new Promise(()=>{});if(draftsFail) throw Error('SYNTHETIC_LIST_FAILURE');return initialDrafts;}},captureLiveStore:{list:async()=>{if(imagesFail) throw Error('SYNTHETIC_IMAGE_LIST_FAILURE');return []; }},
    chrome:{
      runtime:{getURL:path=>`chrome-extension://synthetic/${path}`,sendMessage:async message=>{
        messages.push(message.type);
        if(message.type==='capture:status'){if(statusFailsAfterStart && state.phase==='recording') throw Error('SYNTHETIC_STATE_UNAVAILABLE');return {ok:true,value:state};}
        if(pending===message.type) await new Promise(resolve=>{release=resolve;});
        if(message.type==='capture:start' && startError)return {ok:false,error:startError};
        if(message.type==='capture:start'||message.type==='capture:resume')state={phase:'recording',recording:true,sessionId:'synthetic-session'};
        if(message.type==='capture:pause')state={...state,phase:'paused',recording:false};
        if(message.type===lostReply)throw Error('SYNTHETIC_LOST_REPLY');
        if(message.type==='capture:restore')return {ok:false,error:'SYNTHETIC_RESTORE_DENIAL'};
        return {ok:true,value:{}};
      }},
      tabs:{query:async()=>[tab],create:async()=>{throw Error('SYNTHETIC_EDITOR_DENIAL');}}
    }
  });
  await new Promise(resolve=>setImmediate(resolve));
  return {elements,messages,hold(type){pending=type;},release(){pending=null;release?.();},click(id){return elements.get(id).listeners.click();}};
}

for(const surface of ['popup','sidepanel']) {
  test(`unit: ${surface} separates a missing tab, unavailable page and failed resize without disclosing raw errors`,async()=>{
    for (const tab of [{}, {id:-1}]) {
      const view=await recordingHarness(surface,{}, {tab});
      await view.click('#start');
      assert.equal(view.messages.includes('capture:start'),false);
      assert.match(view.elements.get('#status').textContent,/記録するタブが見つかりません/);
    }
    const denied=await recordingHarness(surface,{}, {startError:'SYNTHETIC_RAW_ERROR'});
    await denied.click('#start');
    assert.match(denied.elements.get('#status').textContent,/記録したいサイト.*アイコン/);
    assert.doesNotMatch(denied.elements.get('#status').textContent,/SYNTHETIC|見つかりません/);
    const changed=await recordingHarness(surface,{}, {startError:'CAPTURE_TARGET_CHANGED'});
    await changed.click('#start');
    assert.match(changed.elements.get('#status').textContent,/切り替わりました[\s\S]*もう一度開始/);
    assert.equal(changed.elements.get('#start').disabled,false);
    const resize=await recordingHarness(surface,{}, {startError:'RESPONSIVE_VIEWPORT_UNAVAILABLE'});
    resize.elements.get('#mode').value='smartphonePortrait';
    await resize.click('#start');
    assert.match(resize.elements.get('#status').textContent,/別の向きか「PC」/);
    assert.doesNotMatch(resize.elements.get('#status').textContent,/管理画面|アイコン/);
    assert.equal(resize.elements.get('#mode').disabled,false);
  });
  test(`unit: ${surface} reconciles lost replies with the persisted capture phase`, async()=>{
    for (const [action, phase, next] of [['start',null,'pause'],['pause','recording','resume'],['resume','paused','pause']]) {
      const view=await recordingHarness(surface,{ phase },{lostReply:'capture:'+action});
      await view.click('#'+action);
      assert.equal(view.elements.get('#'+next).hidden,false);
      assert.equal(view.elements.get('#'+next).disabled,false);
      assert.doesNotMatch(view.elements.get('#status').textContent,/できません|停止中…|開始しています|再開中/);
    }
  });
  test(`unit: ${surface} sends one start while repeated controls are pending`,async()=>{
    const view=await recordingHarness(surface);
    view.hold('capture:start');
    const first=view.click('#start');
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(view.elements.get('#start').disabled,true);
    await view.click('#start');
    assert.equal(view.messages.filter(type=>type==='capture:start').length,1);
    view.release();await first;
    assert.equal(view.elements.get('#finish').hidden,false);
    assert.equal(view.elements.get('#finish').disabled,false);
  });
  test(`unit: ${surface} exposes paused resume and blocks new recording in cancel recovery`,async()=>{
    const paused=await recordingHarness(surface,{phase:'paused'});
    assert.equal(paused.elements.get('#resume').hidden,false);
    assert.equal(paused.elements.get('#start').hidden || paused.elements.get('#startSection')?.hidden,true);
    const cancelled=await recordingHarness(surface,{phase:'cancel_failed'});
    assert.equal(cancelled.elements.get('#finish').hidden,true);
    assert.equal(cancelled.elements.get('#resume').hidden,true);
    assert.equal(cancelled.elements.get('#cancel').hidden,false);
  });
  test(`unit: ${surface} retains restoration action after a denied retry`,async()=>{
    const view=await recordingHarness(surface,{phase:'restore_pending',restorePending:true});
    await view.click('#restore');
    assert.match(view.elements.get('#status').textContent,/復元できません/);
    assert.equal(view.elements.get('#restore').hidden,false);
    assert.equal(view.elements.get('#restore').disabled,false);
  });
}

test('unit: popup keeps recording available when the local draft list cannot be read', async()=>{
  const view=await recordingHarness('popup',{}, {draftsFail:true});
  assert.match(view.elements.get('#status').textContent,/下書き一覧を読み込めません/);
  assert.equal(view.elements.get('#start').disabled,false);
  await view.click('#start');
  assert.equal(view.elements.get('#pause').hidden,false);
});


test('unit: a blocked draft list cannot freeze start or mask a definite write failure', async()=>{
  const view=await recordingHarness('sidepanel',{}, {blockedList:true, startError:'CAPTURE_STORAGE_UNAVAILABLE'});
  assert.match(view.elements.get('#status').textContent,/一覧を読み込めません/);
  assert.equal(view.elements.get('#start').disabled,false);
  await view.click('#start');
  assert.match(view.elements.get('#status').textContent,/保存先.*開始できません[\s\S]*もう一度/);
  assert.equal(view.elements.get('#start').disabled,false);
  assert.equal(view.elements.get('#finish').hidden,true);
});

test('unit: sidepanel keeps acknowledged recording state when the saved-draft list fails',async()=>{
  const view=await recordingHarness('sidepanel',{}, {draftsFail:true});
  assert.equal(view.elements.get('#start').disabled,false);
  await view.click('#start');
  assert.equal(view.elements.get('#finish').hidden,false);
  assert.equal(view.elements.get('#pause').hidden,false);
  assert.match(view.elements.get('#introTitle').textContent,/記録中/);
  assert.match(view.elements.get('#status').textContent,/一覧を更新できません/);
  assert.doesNotMatch(view.elements.get('#status').textContent,/記録を開始できません|管理画面|別の向きか「PC」/);
});

test('unit: sidepanel keeps recording controls when the live-image list fails',async()=>{
  const view=await recordingHarness('sidepanel',{}, {imagesFail:true});
  await view.click('#start');
  assert.equal(view.elements.get('#finish').hidden,false);
  assert.equal(view.elements.get('#finish').disabled,false);
  assert.match(view.elements.get('#status').textContent,/画像を読み込めません/);
  assert.doesNotMatch(view.elements.get('#status').textContent,/記録を開始できません|管理画面|別の向きか「PC」/);
});

test('unit: sidepanel distinguishes an unknown post-start status from a rejected start',async()=>{
  const view=await recordingHarness('sidepanel',{}, {statusFailsAfterStart:true});
  await view.click('#start');
  assert.equal(view.elements.get('#start').disabled,true);
  assert.match(view.elements.get('#introTitle').textContent,/状態を確認できません/);
  assert.match(view.elements.get('#status').textContent,/記録の状態を確認できません/);
  assert.doesNotMatch(view.elements.get('#status').textContent,/記録を開始できません|管理画面|別の向きか「PC」/);
});


test('sidepanel separates capture state from local-list read failures and automatically recovers', {timeout:30_000}, async()=>withBrowser(async(browser,base)=>{
  const page=await browser.newPage({viewport:{width:360,height:720},reducedMotion:'reduce'});
  await page.goto(`${base}/sidepanel/sidepanel.html`);
  await page.waitForFunction(()=>!document.querySelector('#start').disabled);
  await page.evaluate(()=>{fixture.draftsFailure=true;});
  await page.locator('#start').click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('一覧を更新できません'));
  assert.equal(await page.locator('#finish').isVisible(),true);
  assert.equal(await page.locator('#finish').isDisabled(),false);
  await page.screenshot({path:resolve(evidence,'sidepanel-recording-draft-list-unavailable.png')});
  await page.evaluate(()=>{fixture.draftsFailure=false;fixture.imagesFailure=true;fixture.setState('recording',2);});
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('画像を読み込めません'));
  assert.equal(await page.locator('#finish').isDisabled(),false);
  assert.doesNotMatch(await page.locator('#liveSteps').textContent(),/保存できませんでした|取得できませんでした/);
  assert.match(await page.locator('#liveImageSummary').textContent(),/読み込めず 2/);
  await page.screenshot({path:resolve(evidence,'sidepanel-recording-image-list-unavailable.png')});
  await page.evaluate(()=>{fixture.imagesFailure=false;});
  await page.waitForFunction(()=>document.querySelectorAll('.step-card img').length===2);
  assert.doesNotMatch(await page.locator('#status').textContent(),/読み込めません/);
  await page.evaluate(()=>{fixture.statusFailure=true;});
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('記録の状態を確認できません'));
  assert.equal(await page.locator('#finish').isDisabled(),true);
  await page.screenshot({path:resolve(evidence,'sidepanel-recording-state-unavailable.png')});
  await page.evaluate(()=>{fixture.statusFailure=false;});
  await page.waitForFunction(()=>!document.querySelector('#finish').disabled);
  assert.match(await page.locator('#introTitle').textContent(),/記録中/);
  await page.close();
}));


test('unit: sidepanel paused and cancel recovery copy never instructs the user to continue recording',async()=>{
  for (const phase of ['paused','cancel_failed']) {
    const view=await recordingHarness('sidepanel',{phase});
    assert.equal(view.elements.get('#liveTitle').textContent,'ここまでの手順');
    assert.equal(view.elements.get('#liveCurrentStatus').textContent,'手順はまだありません');
    assert.doesNotMatch(view.elements.get('#liveDescription').textContent,/操作を続ける|操作すると/);
  }
});


test('unit: sidepanel distinguishes a temporary image-list read error from missing persisted bytes',async()=>{
  const vm=await import('node:vm');
  const source=await readFile(resolve(root,'sidepanel/sidepanel.js'),'utf8');
  const context={failedDisplayImages:new Set(),liveImagesUnavailable:true};
  vm.runInNewContext(source.slice(source.indexOf('function imageStateFor('),source.indexOf('function updateLiveLatestVisibility('))+'\nglobalThis.state=imageStateFor;globalThis.label=imageStatusFor;globalThis.summary=imageSummaryFor;',context);
  const event={eventId:'synthetic-event'};
  const refs=[{eventId:event.eventId,status:'ready',version:1}];
  assert.equal(context.state(event,[],refs).status,'read_failed');
  assert.equal(context.label(event,[],refs),'画像を読み込めませんでした');
  assert.match(context.summary([event],[],refs).full,/読み込めず 1/);
  assert.equal(context.summary([event],[],refs).priority[0],"読み込めず 1");
  context.liveImagesUnavailable=false;
  assert.equal(context.state(event,[],refs).reason,'storage_failed','a successful read with missing persisted bytes retains the original failure boundary');
});


test('unit: sidepanel clears the loading message when a saved draft is ready',async()=>{
  const view=await recordingHarness('sidepanel',{}, {initialDrafts:[{id:'synthetic-draft',title:'保存済みの手順書',steps:[]}]});
  assert.equal(view.elements.get('#draftSection').hidden,false);
  assert.equal(view.elements.get('#status').textContent,'');
});

test('unit: sidepanel failed finish only offers the available retry action in its guidance',async()=>{
  const view=await recordingHarness('sidepanel',{phase:'finish_failed'});
  assert.doesNotMatch(view.elements.get('#liveDescription').textContent,/再開/);
  assert.match(view.elements.get('#liveDescription').textContent,/終了をもう一度/);
});

for (const surface of ["popup", "sidepanel"]) {
  test(`${surface} restores keyboard retry focus after failed start, restore and finish without stealing a moved focus`, {timeout:45_000}, async () => withBrowser(async (browser, base) => {
    const page = await browser.newPage({viewport:{width:360,height:720},reducedMotion:"reduce"});
    const url = `${base}/${surface}/${surface}.html`;
    for (const [scenario,buttonId,message] of [["", "start", "capture:start"], ["restore", "restore", "capture:restore"], ["recording", "finish", "capture:finish"]]) {
      await page.goto(url + (scenario ? "?scenario=" + scenario : ""));
      const button=page.locator("#"+buttonId);await button.waitFor();await page.waitForFunction(id=>!document.querySelector("#"+id).disabled,buttonId);
      await page.evaluate(type=>{fixture.failure=type;fixture.delay=120;},message);
      await button.focus();await page.keyboard.press("Enter");
      await page.waitForFunction(id=>!document.querySelector("#"+id).disabled&&!document.querySelector("#"+id).hasAttribute("aria-busy"),buttonId);
      assert.equal(await button.evaluate(node=>node===document.activeElement),true,"failed action restores the original retry button");
      await page.keyboard.press("Space");
      await page.waitForFunction(type=>fixture.messages.filter(value=>value===type).length===2,message);
      await page.waitForFunction(id=>!document.querySelector("#"+id).disabled,buttonId);
      await page.evaluate(()=>{fixture.delay=1100;});
      await button.focus();await page.keyboard.press("Enter");await page.waitForFunction(id=>document.querySelector("#"+id).disabled,buttonId);
      await page.locator("#status").focus();
      const statusReads=await page.evaluate(()=>fixture.statusRequests);
      if(surface==="sidepanel")await page.waitForFunction(({id,reads})=>fixture.statusRequests>reads&&document.querySelector("#"+id).disabled,{id:buttonId,reads:statusReads});
      await page.waitForFunction(id=>!document.querySelector("#"+id).disabled,buttonId);
      assert.equal(await page.locator("#status").evaluate(node=>node===document.activeElement),true,"an explicitly moved focus is preserved");
    }
    await page.close();
  }));
}
