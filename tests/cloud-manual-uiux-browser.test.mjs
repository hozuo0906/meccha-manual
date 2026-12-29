import { EDITOR_TOOLS_JS } from "../apps/worker/src/editor-tools-assets.ts";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import test from "node:test";
import { chromium } from "./support/test-browser.mjs";
import { CLOUD_MANUAL_CSS, CLOUD_MANUAL_JS, renderCloudManualsPage } from "../apps/worker/src/cloud-manual-assets.ts";

test("20-step cloud editing preserves step 17 through reorder, undo, save and keyboard share dismissal at three widths and 200%-equivalent reflow", {timeout:120_000}, async () => {
  let version=1;
  const state={manual:{id:"manual-preview",title:"顧客情報を更新する"},draft:{id:"draft-preview",title:"顧客情報を更新する",description:"合成データ",updatedAt:"v1",contentVersion:"a".repeat(32)},steps:Array.from({length:20},(_,index)=>({id:"step-"+(index+1),position:index+1,type:"action",title:["顧客一覧を開く","詳細を確認する","情報を入力する","変更内容を確認する","保存する"][index%5],instruction:"内容を確認して保存します",assetId:"image-1",assetUrl:"/image.svg",actionType:"click",targetText:null,url:null})),permissions:{canEdit:true}};
  const image='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="660"><rect width="1200" height="660" fill="#ffffff"/><rect width="1200" height="64" fill="#eaf2f4"/><text x="32" y="42" font-size="26" fill="#193039">サンプル顧客管理</text><text x="40" y="126" font-size="32" fill="#193039">顧客情報を確認</text><rect x="180" y="180" width="970" height="68" fill="#f6fafb" stroke="#cbdadc"/><text x="40" y="224" font-size="26" fill="#526671">氏名</text><text x="200" y="224" font-size="26" fill="#193039">山田 花子</text><rect x="920" y="534" width="224" height="72" fill="#087f7a"/><text x="970" y="580" font-size="27" fill="white">保存する</text></svg>';
  const server=createServer(async(request,response)=>{
    const path=new URL(request.url,"http://localhost").pathname;
    const send=(body,type="application/json")=>{response.setHeader("content-type",type);response.end(type==="application/json"?JSON.stringify(body):body)};
    if(path==="/manuals")return send(renderCloudManualsPage({workspaceId:"workspace-preview"}),"text/html;charset=utf-8");
    if(path==="/assets/cloud-manual.css")return send(CLOUD_MANUAL_CSS,"text/css");
    if(path==="/assets/editor-tools.js")return send(EDITOR_TOOLS_JS,"application/javascript");
    if(path==="/assets/cloud-manual.js")return send(CLOUD_MANUAL_JS,"application/javascript");
    if(path==="/image.svg")return send(image,"image/svg+xml");
    if(path.endsWith("/share-links"))return send({share:null});
    if(path==="/api/workspaces/workspace-preview/manuals")return send({manuals:[state.manual]});
    if(path==="/api/workspaces/workspace-preview/manuals/manual-preview")return send(state);
    if(path.endsWith("/draft")&&request.method==="PATCH") { let text="";for await(const chunk of request)text+=chunk; const next=JSON.parse(text);state.draft={...state.draft,title:next.title,description:next.description,updatedAt:"v"+(++version)};state.manual.title=next.title;state.steps=next.steps.map((step,index)=>({...step,position:index+1,assetUrl:step.assetId?"/image.svg":null}));return send({status:"saved",updatedAt:state.draft.updatedAt}); }
    response.writeHead(404).end();
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  let browser;
  try {
    browser=await chromium.launch({channel:"chromium",headless:true});
    await mkdir(".artifacts/uiux-20261001/screens",{recursive:true});
    // 683x450 CSS px exercises the layout viewport of a 1366x900 window at
    // 200% zoom. This is reflow-equivalent coverage, not actual browser zoom.
    for(const [width,height] of [[1366,900],[1024,768],[390,844],[683,450]]) {
      const page=await browser.newPage({viewport:{width,height},reducedMotion:"reduce"}); const errors=[];page.on("pageerror",e=>errors.push(e.message));
      await page.goto("http://127.0.0.1:"+server.address().port+"/manuals");await page.getByRole("button",{name:"顧客情報を更新する",exact:true}).click();
      if(width<=760)await page.locator(".manual-mobile-actions").getByRole("button",{name:"手順",exact:true}).click();
      await page.locator('[data-step-key="step-17"]').first().click();
      assert.equal(await page.locator(".cloud-step").count(),1);
      const active=()=>page.locator(".cloud-step");assert.equal(await active().getAttribute("data-step-key"),"step-17");
      if(width===1366) {
        await page.locator('.manual-step-nav [data-step-key="step-17"]').focus();
        await page.keyboard.press("ArrowUp");assert.equal(await active().getAttribute("data-step-key"),"step-16");
        await page.keyboard.press("ArrowDown");assert.equal(await active().getAttribute("data-step-key"),"step-17");
        assert.equal(await page.evaluate(()=>document.activeElement?.dataset.stepKey),"step-17");
        await page.screenshot({path:".artifacts/uiux-20261001/screens/cloud-keyboard-step-navigation.png",fullPage:true});
      }
      await active().getByRole("textbox",{name:/の説明/}).fill("17番の説明を修正しました");
      await active().getByRole("button",{name:"上へ",exact:true}).click();assert.equal(await active().getAttribute("data-step-key"),"step-17");
      await active().getByRole("button",{name:"この手順を削除"}).click();assert.notEqual(await active().getAttribute("data-step-key"),"step-17");
      if(width<=1100)await page.getByRole("button",{name:width<=760?"編集":"編集と出力",exact:true}).click();
      await page.getByRole("button",{name:"取り消す",exact:true}).click();assert.equal(await active().getAttribute("data-step-key"),"step-17");assert.equal(await page.locator(".manual-step-nav li").count(),20);
      await page.getByRole("button",{name:"変更を保存",exact:true}).click();await page.waitForFunction(()=>document.querySelector(".cloud-save-state")?.textContent==="クラウドに保存済み");
      assert.equal(await active().getAttribute("data-step-key"),"step-17");assert.equal(await active().getByRole("textbox",{name:/の説明/}).inputValue(),"17番の説明を修正しました");
      await page.waitForFunction(()=>document.querySelector(".cloud-step-image")?.naturalWidth>0);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      if(width===1024){const pane=await page.locator(".manual-step-center").boundingBox();assert.ok(pane.y+pane.height>=height-1,"Tablet editing uses the full remaining viewport");}
      await page.screenshot({path:`.artifacts/uiux-20261001/screens/cloud-${width}-step17.png`,fullPage:true});
      await page.getByRole("button",{name:"画像を拡大して確認",exact:true}).click();
      await page.locator(".cloud-image-inspection img").waitFor();
      const dialog = page.locator(".cloud-image-inspection[open]");
      const onControl = label => dialog.getByRole("button",{name:label,exact:true}).evaluate(el=>el===document.activeElement);
      assert.ok(await onControl("閉じる"));
      await page.keyboard.press("Tab");
      assert.ok(await onControl("全体表示"),"Tab wraps within the fit view");
      await page.keyboard.press("Shift+Tab");
      assert.ok(await onControl("閉じる"));
      await page.getByRole("button",{name:"原寸表示",exact:true}).click();
      await page.keyboard.press("Tab");
      assert.ok(await onControl("閉じる"));
      await page.keyboard.press("Tab");
      const stageFocused = () => dialog.locator(".cloud-inspection-stage").evaluate(el=>el===document.activeElement);
      assert.ok(await stageFocused(),"the original image remains keyboard scrollable");
      await page.keyboard.press("Tab");
      assert.ok(await onControl("全体表示"));
      await page.keyboard.press("Shift+Tab");
      assert.ok(await stageFocused());
      assert.equal(await page.locator(".cloud-inspection-stage").getAttribute("data-fit"),"false");
      await page.waitForFunction(()=>document.querySelector(".cloud-image-inspection img")?.naturalWidth===1200);
      assert.ok(await page.locator(".cloud-image-inspection img").evaluate(image=>Math.abs(image.getBoundingClientRect().width-image.naturalWidth)<1),"narrow views retain actual readable image pixels");
      await page.screenshot({path:`.artifacts/uiux-20261001/screens/cloud-${width}-image-inspection.png`});
      await page.keyboard.press("Escape");
      assert.equal(await page.getByRole("button",{name:"画像を拡大して確認",exact:true}).evaluate(node=>node===document.activeElement),true);

      const share=page.getByRole("button",{name:"共有",exact:true});await share.focus();await page.keyboard.press("Enter");await page.getByLabel("パスコード（必須・12〜128文字）",{exact:true}).waitFor();
      assert.equal(await page.locator(".manual-share-drawer").getByRole("button",{name:"閉じる",exact:true}).evaluate(node=>document.activeElement===node),true);
      await page.keyboard.press("Tab");
      assert.equal(await page.locator(".manual-share-drawer").evaluate(node=>node.contains(document.activeElement)),true,"Tab moves into the share controls");
      await page.screenshot({path:`.artifacts/uiux-20261001/screens/cloud-${width}-share.png`,fullPage:true});
      await page.keyboard.press("Escape");assert.equal(await share.evaluate(node=>document.activeElement===node),true);assert.equal(await active().getAttribute("data-step-key"),"step-17");
      assert.equal(await page.locator(".manual-share-drawer").isVisible(),false);
      await page.screenshot({path:`.artifacts/uiux-20261001/screens/cloud-${width}-keyboard-focus-restored.png`,fullPage:true});
      await writeFile(`.artifacts/uiux-20261001/screens/cloud-${width}-operations.json`,JSON.stringify({
        candidateCommit:process.env.GITHUB_SHA||null,fixture:"synthetic-cloud-editor-mock-API",viewport:{width,height},
        reflow:width===683?{equivalentZoomPercent:200,referenceViewport:{width:1366,height:900},actualBrowserZoomTested:false}:null,
        operations:[...(width===1366?["ArrowUp-to-step16","ArrowDown-to-step17"]:[]),"edit-step17","move-up","delete","undo","save","Enter-opens-share","Tab-enters-share-form","Escape-closes-share"],
        selectedStep:await active().getAttribute("data-step-key"),stepCount:await page.locator(".manual-step-nav li").count(),
        saveState:await page.locator(".cloud-save-state").textContent(),focusReturnedToShare:await share.evaluate(node=>document.activeElement===node),
        horizontalOverflow:await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),reducedMotion:await page.evaluate(()=>matchMedia("(prefers-reduced-motion: reduce)").matches),
        screenshots:[`cloud-${width}-step17.png`,`cloud-${width}-share.png`,`cloud-${width}-keyboard-focus-restored.png`]
      },null,2)+"\n");
      // Retain the original pointer dismissal regression alongside keyboard coverage.
      await share.click();
      await page.locator(".manual-share-drawer").getByRole("button",{name:"閉じる",exact:true}).click();
      assert.equal(await share.evaluate(node=>document.activeElement===node),true);assert.equal(await active().getAttribute("data-step-key"),"step-17");
      assert.deepEqual(errors,[]);await page.close();
    }
  } finally {await browser?.close();server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));}
});

test("cloud library, step navigation, edit history, delayed save and complete print use the same selected step", {timeout: 90_000}, async () => {
  const origin = "https://manual.test";
  const api = "/api/workspaces/workspace-preview/manuals";
  const manual = {id: "guide", title: "TSM 予約日を変更する"};
  const draft = {id: "draft", title: manual.title, description: "参照用の合成画面です。", updatedAt: "v1", contentVersion: "a".repeat(32)};
  const steps = ["予定表を開く", "日付を選ぶ", "重複を確認する"].map((title, index) => ({
    id: "step-" + (index + 1), position: index + 1, title, type: "action",
    instruction: ["　予定表を開く ", "操作 2", "重複を確認する\r\n同じ時間帯を確認。\r\n担当者も確認。"][index],
    actionType: null, targetText: null, url: null,
    assetId: "img-" + (index + 1), assetUrl: "/image-" + (index + 1) + ".svg"
  }));
  const held = Promise.withResolvers(), reached = Promise.withResolvers();
  const slowImage = Promise.withResolvers();
  const browser = await chromium.launch({channel:"chromium", headless:true});
  try {
    let writes = 0, failImage = false;
    const page = await browser.newPage({viewport:{width:1366,height:900}, locale:"ja-JP", reducedMotion:"reduce"});
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/*", async route => {
      const request = route.request();
      const {pathname, origin: requestOrigin} = new URL(request.url());
      if (requestOrigin !== origin) return route.abort();
      const send = (body, contentType = "application/json", status = 200) => route.fulfill({
        status, contentType, body:contentType === "application/json" ? JSON.stringify(body) : body
      });
      if (pathname === "/manuals") return send(renderCloudManualsPage({workspaceId:"workspace-preview"}), "text/html");
      if (pathname === "/assets/cloud-manual.css") return send(CLOUD_MANUAL_CSS, "text/css");
      if (pathname === "/assets/cloud-manual.js") return send(CLOUD_MANUAL_JS, "application/javascript");
      if (pathname === "/assets/editor-tools.js") return send(EDITOR_TOOLS_JS, "application/javascript");
      if (pathname.startsWith("/image-")) {
        if (failImage && pathname === "/image-2.svg") return send({}, "application/json", 503);
        if (pathname === "/image-2.svg" && new URL(request.url()).searchParams.has("revision")) await slowImage.promise;
        return send('<svg xmlns="http://www.w3.org/2000/svg" width="500" height="260"><rect width="500" height="260" fill="#eff9f7"/></svg>', "image/svg+xml");
      }
      if (pathname === api) return send({manuals:[manual, {id:"unrelated", title:"別の手順書"}]});
      if (pathname === api + "/guide") return send({manual, draft, steps, permissions:{canEdit:true}});
      if (pathname === api + "/guide/share-links") {
        if (writes === 1) { reached.resolve(); await held.promise; }
        return send({share:null});
      }
      if (pathname === api + "/guide/draft" && request.method() === "PATCH") {
        writes++;
        const payload = request.postDataJSON();
        steps[1].instruction = payload.steps[1].instruction;
        // A distinct URL also exercises waiting for the image when the first
        // response would otherwise be available in the document image cache.
        steps[1].assetUrl = "/image-2.svg?revision=" + (writes + 1);
        steps[1].title = payload.steps[1].title;
        draft.updatedAt = "v" + (writes + 1);
        return send({updatedAt:draft.updatedAt});
      }
      return send({}, "application/json", 404);
    });
    await page.goto(origin + "/manuals");
    const button = name => page.getByRole("button", {name,exact:true});
    const search = page.getByRole("searchbox");
    await search.fill("検索結果なし");
    await button("検索をクリア").click();
    assert.equal(await search.evaluate(node => node === document.activeElement), true);
    await search.fill("ｔｓｍ　予約");
    assert.equal(await page.locator(".cloud-list-button").count(), 1, "全角英字と空白区切りで手順書を絞り込める");
    await button(manual.title).click();
    await button("次の手順").click();
    const current = () => page.locator(".cloud-step").getAttribute("data-step-key");
    assert.equal(await current(), "step-2");
    await page.keyboard.press("Enter");
    assert.equal(await current(), "step-3");
    assert.equal(await button("次の手順").isDisabled(), true);
    assert.equal(await button("前の手順").evaluate(node => node === document.activeElement), true);
    await page.keyboard.press("Enter");
    assert.equal(await current(), "step-2");
    await button("上へ").click();
    assert.equal(await current(), "step-2");
    assert.equal(await button("下へ").evaluate(node => node === document.activeElement), true);
    await page.keyboard.press("Enter");
    assert.equal(await current(), "step-2");
    assert.equal(await page.locator(".manual-step-position").innerText(), "2 / 3");
    await page.locator(".manual-step-nav [aria-current=step]").press("Alt+ArrowUp");
    assert.equal(await page.locator(".manual-step-position").innerText(), "1 / 3");
    await page.keyboard.press("Control+z");
    assert.equal(await page.locator(".manual-step-position").innerText(), "2 / 3");
    assert.equal(await page.locator(".manual-step-nav [aria-current=step]").evaluate(node => node === document.activeElement), true);
    const text = page.getByLabel("手順 2の説明", {exact:true});
    await text.fill("変更後の予約日を確認します。");
    assert.equal(await button("取り消す").isEnabled(), true);
    await button("取り消す").click();
    assert.equal(await text.inputValue(), "操作 2");
    await button("やり直す").click();
    assert.equal(await text.inputValue(), "変更後の予約日を確認します。");
    await page.setViewportSize({width:1366,height:540});
    await page.locator(".cloud-step-image:visible").waitFor();
    const position = () => text.evaluate(el => {
      const pane = el.closest(".manual-step-center");
      return [pane.getBoundingClientRect().top, pane.scrollTop, el.getBoundingClientRect().top].map(Math.round);
    });
    await text.focus();
    await text.evaluate(el => {
      el.setSelectionRange(1, 3);
      el.closest(".manual-step-center").scrollTop = 180;
    });
    const placed = await position();
    assert.ok(placed[1] > 40);
    await text.press("Control+s");
    await reached.promise;
    assert.deepEqual(await position(), placed, "確認中も本文の位置と高さを維持する");
    assert.equal(await page.locator(".cloud-save-state").getAttribute("data-state"), "saving");
    assert.equal(await button("共有").isDisabled(), true);
    await text.press("Control+s");
    assert.equal(writes, 1, "保存確認中に同じ操作を再送しない");
    await text.evaluate(el => el.setSelectionRange(4, 7, "backward"));
    const refreshing = page.waitForRequest(origin + "/image-2.svg?revision=2");
    held.resolve();
    await refreshing;
    await page.locator('.cloud-save-state[data-state="saved"]').waitFor();
    assert.equal(await current(), "step-2");
    const selection = () => text.evaluate(el => [document.activeElement === el, el.selectionStart, el.selectionEnd, el.selectionDirection]);
    assert.deepEqual(await selection(), [true, 4, 7, "backward"], "確認直前の選択範囲と向きを残す");
    assert.deepEqual(await position(), placed, "画像を再取得する間も本文の位置を保つ");
    const heading = page.getByLabel("手順 2のタイトル", {exact:true});
    await heading.focus();
    await heading.evaluate(el => {
      // Move to a different selection and scroll before the next frame.
      // An earlier request to reveal the caret must not undo that action.
      el.value = "　日付を選ぶ  ";
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: el.value }));
      el.setSelectionRange(1, 3, "backward");
      el.closest(".manual-step-center").scrollTop = 180;
    });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.deepEqual(await position(), placed, "入力直後に別の範囲を選びスクロールした位置を保つ");
    const again = page.waitForRequest(origin + "/image-2.svg?revision=3");
    await heading.press("Control+s");
    await again;
    await page.locator('.cloud-save-state[data-state="saved"]').waitFor();
    assert.equal(writes, 2);
    const selectedHeading = () => heading.evaluate(el => [el === document.activeElement, el.value.slice(el.selectionStart, el.selectionEnd), el.selectionDirection]);
    assert.deepEqual(await selectedHeading(), [true, "日付", "backward"], "見出しの先頭の空白を除いた後も、選択した文字を変えない");
    assert.deepEqual(await position(), placed, "画像の読み込み中に再保存しても高さを保つ");
    slowImage.resolve();
    await page.locator(".cloud-step-image:visible").waitFor();
    assert.deepEqual(await position(), placed, "画像を再表示しても同じ位置に戻る");
    assert.deepEqual(await selectedHeading(), [true, "日付", "backward"]);
    await page.setViewportSize({width:1366,height:900});
    await button("手順書一覧").click();
    await page.keyboard.press("Escape");
    assert.equal(await button("手順書一覧").evaluate(node => node === document.activeElement), true);
    await button("共有").click();
    const shareSummary = page.locator(".share-summary");
    assert.match(await shareSummary.innerText(), /3手順\s+画像3枚/u);
    assert.equal(await shareSummary.locator(".source-readers").innerText(), "メンバーも原稿を閲覧可");
    await page.keyboard.press("Shift+Tab");
    assert.equal(await button("共有リンクを作成").evaluate(node => node === document.activeElement), true);
    await page.keyboard.press("Escape");
    failImage = true;
    await button("PDF・印刷プレビュー").click();
    await page.locator(".manual-print-toolbar .cloud-image-error").waitFor();
    assert.equal(await button("PDF / 印刷").isDisabled(), true);
    await page.emulateMedia({media:"print"});
    assert.equal(await page.locator(".manual-print-document").isHidden(), true, "失敗した画像を省略して印刷しない");
    await page.emulateMedia({media:"screen"});
    await page.keyboard.press("Escape");
    failImage = false;
    await button("PDF・印刷プレビュー").click();
    await page.locator('.manual-print-preview[data-print-ready="true"]').waitFor();
    assert.equal(await page.locator(".manual-print-step img").count(), 3);
    const printed = page.locator(".manual-print-step");
    assert.match(await printed.first().locator("h2").innerText(), /予定表を開く/u);
    assert.equal(await printed.first().locator("p").count(), 0, "初回保存時に同じ操作文を二度印刷しない");
    assert.equal(await printed.nth(1).locator("p").innerText(), "変更後の予約日を確認します。");
    assert.equal(await printed.last().locator("p").textContent(), "同じ時間帯を確認。\n担当者も確認。");
    await page.keyboard.press("Escape");
    assert.equal(await current(), "step-2");
    for (const width of [1024, 761, 390, 320]) {
      await page.setViewportSize({width,height:720});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      assert.ok(await page.locator(".manual-toolbar").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      if (width <= 760) {
        await page.locator(".manual-mobile-actions").getByRole("button", {name:"手順",exact:true}).click();
        await page.keyboard.press("Shift+Tab");
        assert.equal(await button("手順を追加").evaluate(node => document.activeElement === node), true);
        await page.keyboard.press("Escape");
        await button("次の手順").click();
        await button("前の手順").click();
      }
      assert.equal(await current(), "step-2");
    }
    assert.deepEqual(errors, []);
  } finally { held.resolve(); slowImage.resolve(); await browser.close(); }
});

test("TSM 原稿の読者表示は編集中の手順を保ち、画像の注釈、遅延、再試行と権限切れを扱う", {timeout:60_000}, async () => {
  const origin = "https://manual.test";
  const prefix = "/api/workspaces/training";
  const api = prefix + "/manuals";
  const assetUrl = prefix + "/assets/demo";
  const manual = {id:"tsm", title:"予約の照合"};
  const draft = {id:"draft", title:manual.title, description:"練習用です。", updatedAt:"v1"};
  const area = x => ({id:"rect"+Math.round(100*x),type:"rectangle", color:"#dc2626", strokeWidth:4, x, y:.3, width:.09, height:.1});
  const steps = ["更新する","最後の確認","再更新しない"].map((title,index) => ({
    id:"s"+index, position:index+1, type:"action", title,
    instruction:index === 1 ? title + "を行います。" : title,
    annotations:index ? [area(.3),area(.7)] : [area(.1),area(.7),{...area(.44),y:.54,height:.13},{...area(.04),y:.77,width:.91}],
    assetId:index === 2 ? null : "demo", assetUrl:index === 2 ? null : assetUrl
  }));
  const image = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="340">' +
    '<rect width="800" height="340" fill="white"/><rect x="320" y="200" width="140" height="30" fill="#111827"/></svg>';
  const browser = await chromium.launch({channel:"chromium",headless:true});
  let delay, revoke;
  try {
    const page = await browser.newPage({viewport:{width:1366,height:800},locale:"ja-JP",reducedMotion:"reduce"});
    page.setDefaultTimeout(6000);
    const errors = [], reads = [], writes = [];
    let status = 200;
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url()), path = url.pathname;
      if (request.method() !== "GET" || url.origin !== origin) {
        writes.push(request.method());
        return route.abort();
      }
      if (path === "/manuals") return route.fulfill({contentType:"text/html",body:renderCloudManualsPage({workspaceId:"training"})});
      if (path === "/assets/cloud-manual.css") return route.fulfill({contentType:"text/css",body:CLOUD_MANUAL_CSS});
      if (path === "/assets/cloud-manual.js") return route.fulfill({contentType:"application/javascript",body:CLOUD_MANUAL_JS});
      if (path === "/assets/editor-tools.js") return route.fulfill({contentType:"application/javascript",body:EDITOR_TOOLS_JS});
      if (path === api) return route.fulfill({json:{manuals:[manual]}});
      if (path === api + "/tsm" && revoke) {
        revoke.ready.resolve();
        await revoke.release.promise;
        return route.fulfill({json:{manual,steps:[],permissions:{canEdit:false}}});
      }
      if (path === api + "/tsm") return route.fulfill({json:{manual,draft,steps,permissions:{canEdit:true}}});
      if (path === api + "/tsm/share-links") return route.fulfill({json:{share:null}});
      if (path === assetUrl) {
        reads.push(request.resourceType());
        const gate = delay;
        if (gate) {
          gate.ready.resolve();
          await gate.release.promise;
          await route.fulfill({status:403,body:""}).catch(() => {});
          gate.done.resolve();
          return;
        }
        return route.fulfill({status,contentType:"image/svg+xml",body:status === 200 ? image : ""});
      }
      return route.fulfill({status:404});
    });
    await page.goto(origin + "/manuals");
    await page.locator("#cloud-list button").first().click();
    await page.locator(".cloud-step-image:visible").waitFor();
    const launch = page.locator(".manual-step-center .draft-open");
    const modal = page.getByRole("dialog",{name:"原稿の読者表示"});
    const field = page.locator(".manual-instruction textarea");
    const photo = modal.locator(".draft-reader-media > img");
    const button = name => modal.getByRole("button",{name,exact:true});
    const values = () => field.evaluate(e => [e.value,e.selectionStart,e.selectionEnd,e.selectionDirection,e.scrollTop]);
    const text = "更新は一度だけ。\n\n" + "通知がなくても再更新せず照合します。\n".repeat(35);
    await field.fill(text.slice(0,-1));
    // Finish the edit and select earlier lines in the same frame. A later
    // caret reveal must not move the reader button out from under a pointer.
    const point = await field.evaluate(e => {
      e.setRangeText("\n", e.value.length, e.value.length, "end");
      e.dispatchEvent(new InputEvent("input", { bubbles:true, inputType:"insertLineBreak" }));
      e.setSelectionRange(4,15,"backward");
      e.scrollTop = 16;
      const open = e.closest(".cloud-step").querySelector(".draft-open");
      open.scrollIntoView({ block:"center", behavior:"instant" });
      const rect = open.getBoundingClientRect();
      const xy = [rect.left + rect.width/2, rect.top + rect.height/2];
      return { xy, hit:open.contains(document.elementFromPoint(...xy)) };
    });
    assert.ok(point.hit, "選択直後に読者表示を押せる");
    const afterLayout = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await afterLayout();
    assert.ok(await launch.evaluate((el, xy) => el.contains(document.elementFromPoint(...xy)), point.xy),
      "説明を選択してから、押そうとしていた読者表示の位置が変わらない");
    const before = await values();
    assert.deepEqual(before.slice(0,4), [text,4,15,"backward"], "表示の調整中も選択と向きを保つ");
    // Source equality alone cannot detect a second, byte-identical encoding.
    const finishCount = await page.evaluateHandle(() => {
      const proto = HTMLCanvasElement.prototype;
      const { toBlob, toDataURL } = proto;
      let calls = 0;
      proto.toBlob = function(...args) { calls++; return toBlob.apply(this, args); };
      proto.toDataURL = function(...args) { calls++; return toDataURL.apply(this, args); };
      return () => { Object.assign(proto, { toBlob, toDataURL }); return calls; };
    });
    await page.mouse.click(...point.xy);
    await modal.waitFor();
    let conversions;
    try {
      await photo.or(button("画像を再読み込み")).waitFor();
    } catch (error) {
      // On a timeout, distinguish an unfinished load from an invisible frame
      // without printing image URLs, the draft text or the response body.
      const state = await page.evaluate(() => {
        const reader = document.querySelector(".draft-reader[open]");
        const frame = reader?.querySelector(".draft-reader-media");
        const img = frame?.querySelector(":scope > img");
        const retry = !!frame?.querySelector(".cloud-image-retry");
        const loading = !img && !retry && !!frame?.querySelector(":scope > p[role=status]");
        return {
          open:!!reader, frame:!!frame, loading, retry, ready:img?.complete,
          size:img && [img.naturalWidth, img.clientWidth, img.clientHeight]
        };
      });
      throw new Error("読者表示の最初の画像を待機中 " + JSON.stringify(state), {cause:error});
    } finally {
      conversions = await finishCount.evaluate(stop => stop());
      await finishCount.dispose();
    }
    assert.equal(conversions, 0, "合成済みの画像をもう一度エンコードしない");
    assert.ok(await photo.isVisible(), "再試行せずに編集画面の画像を表示する");
    assert.ok(await photo.evaluate(img => {
      const source = document.querySelector(".cloud-step-image:not([hidden])");
      return source?.currentSrc.startsWith("data:image/png;base64,") && img.currentSrc === source.currentSrc;
    }), "同じ手順の合成済みPNGは再変換せずに表示する");
    assert.deepEqual(reads,["image"],"reuse the already annotated current step");
    assert.match(await modal.locator(".draft-reader-status").innerText(),/未保存/);
    assert.equal(await modal.locator(".draft-reader-copy h2").innerText(),"更新は一度だけ。");
    assert.equal(await modal.locator(".draft-reader-copy p").textContent(),text.split("\n").slice(2).join("\n"));
    assert.ok(await button("前の手順").isDisabled());
    await page.keyboard.press("Shift+Tab");
    assert.ok(await button("次の手順").evaluate(e=>e===document.activeElement));
    await page.keyboard.press("Tab");
    assert.ok(await button("編集に戻る").evaluate(e=>e===document.activeElement));
    await page.keyboard.press("Control+z");
    await page.keyboard.press("Control+s");
    assert.equal(await modal.locator("article").evaluate(e=>getComputedStyle(e).animationName),"none");
    const inspect = () => photo.evaluate(async e => {
      const decoder = new ImageDecoder({type:"image/png",data:Uint8Array.from(atob(e.src.split(",")[1]), c=>c.charCodeAt(0))});
      const {image} = await decoder.decode({frameIndex:0});
      try {
        const pixel = async (x,y) => {
          const rgba = new Uint8Array(4);
          await image.copyTo(rgba,{format:"RGBA",rect:{x,y,width:1,height:1}});
          return [...rgba];
        };
        return [await pixel(98,102),await pixel(256,102),await pixel(370,214)];
      } finally { image.close(); decoder.close(); }
    });
    const checkPixels = async i => {
      const pixels = await inspect();
      assert.ok(pixels[i][0] > 185 && pixels[i][1] < 85, "only the active annotation is red");
      assert.ok(pixels[1-i].every(n => n >= 254));
      assert.ok(pixels[2][3] === 255 && pixels[2].every((v,k)=>Math.abs([17,24,39,255][k]-v)<=1), "redaction persists");
    };
    await checkPixels(0);
    const zoom = modal.locator("dialog.draft-inspection[open]");
    const detail = zoom.locator(".cloud-inspection-stage > canvas");
    const target = i => modal.locator('[data-spot-index="' + i + '"]');
    await target(0).click();
    await zoom.getByRole("combobox",{name:"拡大する注目箇所"}).selectOption("2");
    await zoom.locator('[data-detail="3"]').waitFor();
    const mask = await detail.evaluate(async canvas => {
      const blob = await new Promise(resolve => canvas.toBlob(resolve));
      const decoder = new ImageDecoder({type:blob.type,data:await blob.arrayBuffer()});
      const {image} = await decoder.decode({frameIndex:0});
      try {
        const rgba = new Uint8Array(4);
        // The source rectangle at (370,214) is inside this crop, whose origin is (293,133).
        await image.copyTo(rgba,{format:"RGBA",rect:{x:77,y:81,width:1,height:1}});
        return [...rgba];
      } finally { image.close(); decoder.close(); }
    });
    assert.ok(mask.every((n,i)=>Math.abs([17,24,39,255][i]-n)<=1) && mask[3]===255, "the magnified region uses the redacted pixels");
    assert.deepEqual(reads,["image"],"detail and location never fetch another image");
    await page.keyboard.press("Escape");
    await target(2).waitFor();
    assert.ok(await target(2).evaluate(node=>node===document.activeElement));
    const stage = zoom.locator(".cloud-inspection-stage");
    const jump = modal.locator(".draft-line button");
    const mode = name => zoom.getByRole("button",{name,exact:true});
    await page.setViewportSize({width:320,height:568});
    await button("次の箇所 4/4").click();
    const wideLabel = modal.getByText("注目箇所 4 / 4",{exact:true});
    await wideLabel.waitFor();
    await jump.click();
    await zoom.waitFor();
    assert.equal(await mode("全体表示").getAttribute("aria-pressed"),"true","do not change a broad marker into the first narrow one");
    assert.equal(await stage.getAttribute("aria-label"),"画像全体");
    await mode("閉じる").press("Shift+Tab");
    assert.ok(await zoom.locator("select").evaluate(el=>el===document.activeElement),"Tab order includes the mark list");
    await page.keyboard.press("Tab");
    assert.ok(await mode("閉じる").evaluate(el=>el===document.activeElement));
    await mode("閉じる").click();
    await page.waitForFunction(()=>document.activeElement?.matches(".draft-line button"));
    await wideLabel.waitFor();
    await page.setViewportSize({width:1366,height:800});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.ok(await jump.evaluate(node => document.activeElement === node && node.getClientRects().length > 0));
    await button("注目箇所1へ").click();
    await target(0).waitFor();
    delay = {ready:Promise.withResolvers(),release:Promise.withResolvers(),done:Promise.withResolvers()};
    await page.keyboard.press("ArrowRight");
    await delay.ready.promise;
    await button("次の手順").click();
    delay.release.resolve();
    await delay.done.promise;
    delay = null;
    assert.equal(await modal.locator(".draft-reader-media").count(),0);
    assert.equal(await button("次の手順").isDisabled(),true);
    assert.equal(await modal.locator(".draft-reader-copy h2").innerText(),"再更新しない");
    assert.equal(await modal.locator(".draft-reader-copy p").count(),0);
    status = 503;
    await page.setViewportSize({width:320,height:568});
    await button("前の手順").click();
    await button("画像を再読み込み").waitFor();
    assert.equal(await photo.count(),0,"do not fall back to the first step's picture after an error");
    status = 200;
    await button("画像を再読み込み").click();
    await photo.waitFor();
    await checkPixels(1);
    assert.equal(await modal.locator(".draft-reader-copy p").innerText(),"最後の確認を行います。");
    await page.setViewportSize({width:280,height:568});
    const fits = await modal.evaluate(dialog => {
      dialog.style.letterSpacing = ".12em";
      dialog.style.wordSpacing = ".16em";
      const valid = [dialog,...dialog.querySelectorAll("header,footer,.draft-reader-page,button:enabled")].every(element =>
        !element.getClientRects().length || element.scrollWidth <= element.clientWidth + 1);
      dialog.style.letterSpacing = "";
      dialog.style.wordSpacing = "";
      return valid;
    });
    assert.ok(fits,"注意文と戻るボタンは、文字間隔を広げた画面の内側に収まる");
    await page.setViewportSize({width:320,height:568});
    await button("次の箇所 2/2").click();
    await button("注目箇所1へ").waitFor();
    await modal.getByRole("img",{name:"注目箇所 2 / 2の拡大図"}).waitFor();
    await jump.click();
    await zoom.locator('[data-detail="2"]').waitFor();
    assert.equal(await detail.evaluate(node=>getComputedStyle(node).animationName), "none");
    assert.equal(await stage.getAttribute("aria-label"),"注目箇所 2 / 2 の拡大表示");
    await mode("注目 1").click();
    await zoom.locator('[data-detail="1"]').waitFor();
    await mode("原寸表示").click();
    assert.equal(await detail.count(),0);
    assert.equal(await zoom.locator(".cloud-inspection-stage").getAttribute("data-fit"),"false");
    assert.match(await stage.getAttribute("aria-label"),/原寸.*矢印キー/);
    await mode("注目 2").click();
    await page.setViewportSize({width:1366,height:800});
    await zoom.locator(".draft-overview canvas").waitFor();
    assert.equal(await mode("注目 2").getAttribute("aria-pressed"),"true");
    await mode("注目 2").press("Tab");
    assert.ok(await mode("閉じる").evaluate(el=>el===document.activeElement),"the last mark wraps to the reader's close button");
    await mode("閉じる").click();
    await page.waitForFunction(()=>document.activeElement?.dataset.spotIndex==="1");
    await page.setViewportSize({width:320,height:568});
    await modal.locator(".draft-spots:not([data-pair])").waitFor();
    await target(1).click();
    await zoom.evaluate(dialog => {
      const next = document.querySelector(".draft-line button");
      dialog.close();
      next.click();
    });
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await mode("注目 2").getAttribute("aria-pressed"),"true","a previous close does not clear a reopened image");
    await mode("全体表示").click();
    await zoom.locator(".cloud-inspection-stage img").waitFor();
    assert.equal(await stage.getAttribute("aria-label"),"画像全体");
    await page.keyboard.press("Escape");
    await zoom.waitFor({state:"hidden"});
    await button("画像を拡大して確認").click();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Escape");
    await modal.locator("dialog").waitFor({state:"hidden"});
    assert.equal(await modal.locator("footer span").textContent(),"2 / 3");
    await button("手順1の編集に戻る").click();
    assert.ok(await launch.evaluate(e => e === document.activeElement));
    await page.setViewportSize({width:1366,height:800});
    assert.deepEqual((await values()).slice(0,4),before.slice(0,4));
    await launch.click();
    await page.keyboard.press("Escape");
    assert.deepEqual(await values(),before);
    assert.equal(await page.locator(".manual-step-nav [aria-current=step]").getAttribute("data-step-key"),"s0");
    assert.equal(await page.locator("[data-history=undo]").isDisabled(),false);
    await page.setViewportSize({width:390,height:844});
    await field.focus();
    await afterLayout();
    await page.setViewportSize({width:390,height:320});
    await afterLayout();
    assert.ok(await field.evaluate(el => {
      const pane = el.closest(".manual-step-center").getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      return el === document.activeElement && rect.top >= Math.max(0,pane.top) &&
        rect.bottom <= Math.min(innerHeight,pane.bottom);
    }), "画面を縮めたときは選択した説明欄が操作列に隠れない");
    assert.deepEqual((await values()).slice(0,4), before.slice(0,4));
    await page.setViewportSize({width:1366,height:800});
    await launch.click();
    status = 403;
    await button("次の手順").click();
    await page.getByRole("button",{name:"画面を更新する"}).waitFor();
    assert.equal(await page.locator(".draft-reader,.manual-editor,.cloud-step-image").count(),0);
    assert.match(await page.locator("#cloud-message").textContent(),/未保存の変更は残っていません/);
    status = 200;
    await page.reload();
    await page.locator("#cloud-list button").first().click();
    await page.locator(".cloud-step-image:visible").waitFor();
    revoke = {ready:Promise.withResolvers(),release:Promise.withResolvers()};
    await page.getByRole("button",{name:"最新の内容を読み込む",exact:true}).click();
    await revoke.ready.promise;
    await field.fill("読込中の追加入力");
    assert.equal(await launch.isDisabled(),true);
    revoke.release.resolve();
    await page.getByRole("button",{name:"画面を更新する"}).waitFor();
    assert.match(await page.locator("#cloud-message").textContent(),/編集権限が変わった/);
    assert.equal(await page.locator(".draft-open,.manual-editor,.cloud-step-image").count(),0);
    assert.deepEqual(writes,[]);
    assert.deepEqual(errors,[]);
  } finally {
    delay?.release.resolve();
    revoke?.release.resolve();
    await browser.close();
  }
});

test("TSM 原稿の説明を修正すると、自動見出しだけが手順一覧・保存・印刷に追従する", {timeout: 60_000}, async () => {
  const origin = "https://manual.test", api = "/api/workspaces/training/manuals";
  const manual = {id:"tsm", title:"TSMで明日の仮予約を確定する"};
  const draft = {id:"draft", title:manual.title, description:"研修用", updatedAt:"v1", contentVersion:"a".repeat(32)};
  const steps = Array.from({ length: 8 }, (_, index) => {
    const title = index === 6 ? "予約を更新します。" : index === 7 ? "最後の確認" : "操作 " + (index + 1);
    return {id:"s" + index, position:index + 1, type:"action", title,
      instruction:index === 7 ? "通知と確定を照合します。" : title + "\r\n確認してください。",
      actionType:null, targetText:null, url:null, annotations:[]};
  });
  const browser = await chromium.launch({ channel:"chromium", headless:true });
  try {
    const page = await browser.newPage({viewport:{width:1366,height:800}, locale:"ja-JP", reducedMotion:"reduce"});
    page.setDefaultTimeout(7000);
    const writes = [], errors = [];
    let hold = null, conflict = false;
    async function delay(stage) {
      if (hold?.stage !== stage) return;
      hold.reached.resolve();
      await hold.release.promise;
    }
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      const path = url.pathname;
      if (path === "/manuals") return route.fulfill({contentType:"text/html",body:renderCloudManualsPage({workspaceId:"training"})});
      if (path === "/assets/cloud-manual.css") return route.fulfill({contentType:"text/css",body:CLOUD_MANUAL_CSS});
      if (path === "/assets/cloud-manual.js") return route.fulfill({contentType:"application/javascript",body:CLOUD_MANUAL_JS});
      if (path === "/assets/editor-tools.js") return route.fulfill({contentType:"application/javascript",body:EDITOR_TOOLS_JS});
      if (path === api) return route.fulfill({json:{manuals:[manual]}});
      if (path === api + "/tsm") await delay("confirm");
      if (path === api + "/tsm") return route.fulfill({json:{manual,draft,steps,permissions:{canEdit:true}}});
      if (path === api + "/tsm/share-links") return route.fulfill({json:{share:null}});
      if (path === api + "/tsm/draft" && request.method() === "PATCH") {
        if (conflict) return route.fulfill({status:409, json:{code:"CONFLICT"}});
        const payload = request.postDataJSON();
        writes.push(payload);
        steps.splice(0, steps.length, ...payload.steps.map((step, index) => ({
          ...step, id:step.id || "inserted-" + index, position:index + 1
        })));
        draft.updatedAt = "v" + (writes.length + 1);
        await delay("write");
        return route.fulfill({json:{updatedAt:draft.updatedAt}});
      }
      return route.fulfill({status:404});
    });
    await page.goto(origin + "/manuals");
    const button = name => page.getByRole("button", {name,exact:true});
    const open = async () => {
      await button(manual.title).click();
      await page.locator('.manual-step-nav [data-step-key="s6"]').click();
    };
    await open();
    const instruction = page.getByLabel("手順 7の説明", {exact:true});
    const heading = page.getByLabel("手順 7のタイトル", {exact:true});
    const outline = page.locator(".manual-step-nav [aria-current=step] .manual-step-label");
    const first = "「予約を更新」は確認後に一度だけ押します。";
    const corrected = first + "\n通知がなければ再更新しません。";
    assert.match(await heading.getAttribute("aria-description"), /1行目/);
    await instruction.fill(corrected);
    assert.equal(await heading.inputValue(), first);
    assert.equal(await outline.innerText(), first);
    assert.ok(await instruction.evaluate(el => document.activeElement === el && el.selectionStart === el.value.length));
    await button("取り消す").click();
    assert.equal(await heading.inputValue(), "予約を更新します。");
    assert.match(await instruction.inputValue(), /^予約を更新します。/u);
    await button("やり直す").click();
    assert.equal(await heading.inputValue(), first);
    const priorViewport = page.viewportSize();
    await page.setViewportSize({width:320,height:568});
    await heading.focus();
    const titleFits = await heading.evaluate(field => {
      const lineHeight = parseFloat(getComputedStyle(field).lineHeight);
      return field.clientHeight > 1.8 * lineHeight && field.scrollWidth <= field.clientWidth + 1 &&
        field.scrollHeight <= field.clientHeight + 1 && !/[\r\n]/.test(field.value);
    });
    assert.ok(titleFits,"the full single-line title wraps in a narrow editor");
    const beforeEnter = await heading.inputValue();
    await heading.press("Enter");
    assert.equal(await heading.inputValue(),beforeEnter);
    assert.ok(await heading.evaluate(el => el === document.activeElement));
    await heading.fill("予約更新");
    await heading.evaluate(el=>el.setSelectionRange(2,2));
    await page.keyboard.insertText("日程\nの確認と");
    assert.equal(await heading.inputValue(),"予約日程の確認と更新");
    assert.equal(await heading.evaluate(el=>el.selectionStart),"予約日程の確認と".length);
    assert.equal(await outline.innerText(),"予約日程の確認と更新");
    await heading.press("Control+z");
    assert.equal(await heading.inputValue(),"予約更新","the browser can undo a multiline insertion");
    assert.equal(await outline.innerText(),"予約更新");
    assert.deepEqual(await heading.evaluate(el=>[el.selectionStart,el.selectionEnd]),[2,2]);
    await heading.press("Control+y");
    assert.equal(await heading.inputValue(),"予約日程の確認と更新");
    assert.equal(await outline.innerText(),"予約日程の確認と更新");
    assert.deepEqual(await heading.evaluate(el=>[el.selectionStart,el.selectionEnd]),[8,8]);
    // Simulate a paste whose text is present only on the ClipboardEvent.
    // Never read from or write to the machine's clipboard in this test.
    const handled = await heading.evaluate(el => {
      el.setSelectionRange(2,8);
      const data = new DataTransfer();
      data.setData("text/plain","内容を\r\n確認後に");
      data.setData("text/html","<b>別の書式</b>");
      const paste = new ClipboardEvent("paste",{bubbles:true,cancelable:true,clipboardData:data});
      if (!el.dispatchEvent(paste)) return true;
      const before = new InputEvent("beforeinput",{bubbles:true,cancelable:true,inputType:"insertFromPaste",data:null});
      return !el.dispatchEvent(before);
    });
    assert.ok(handled,"handle multiline paste even if beforeinput.data is null");
    assert.equal(await heading.inputValue(),"予約内容を確認後に更新");
    assert.equal(await outline.innerText(),"予約内容を確認後に更新");
    await heading.press("Control+z");
    assert.equal(await heading.inputValue(),"予約日程の確認と更新");
    assert.deepEqual(await heading.evaluate(el=>[el.selectionStart,el.selectionEnd]),[2,8]);
    await heading.press("Control+z");
    assert.equal(await heading.inputValue(),"予約更新","an earlier edit remains undoable");
    await heading.press("Control+y");
    await heading.press("Control+y");
    assert.equal(await heading.inputValue(),"予約内容を確認後に更新");
    assert.equal(await outline.innerText(),"予約内容を確認後に更新");
    assert.deepEqual(await heading.evaluate(el=>[el.selectionStart,el.selectionEnd]),[9,9]);
    await button("編集").click();
    await button("取り消す").click();
    assert.equal(await heading.inputValue(),first);
    await page.setViewportSize(priorViewport);
    await heading.fill("原稿ごとの注意");
    await instruction.fill("確認後に一回だけ押します。\n担当者を確認します。");
    assert.equal(await outline.innerText(), "原稿ごとの注意");
    await button("1行目を見出しに").click();
    assert.equal(await heading.inputValue(), "確認後に一回だけ押します。");
    await button("取り消す").click();
    assert.equal(await heading.inputValue(), "原稿ごとの注意");
    await button("やり直す").click();
    const long = "𠮷".repeat(127) + "野";
    await instruction.fill("　" + long + "様の予約を確認\n一致する予約を開きます。");
    assert.equal(await heading.inputValue(), long, "128文字はサロゲートペアの途中で切らない");
    await instruction.fill(corrected);
    await button("次の手順").click();
    const lastText = page.getByLabel("手順 8の説明", {exact:true});
    const lastTitle = page.getByLabel("手順 8のタイトル", {exact:true});
    await lastText.fill("最後の確認");
    await page.keyboard.insertText("では通知と確定を照合します。");
    assert.equal(await lastTitle.inputValue(), "最後の確認", "説明の入力途中に一致しても自動連動を再開しない");
    await lastText.fill("最後の確認");
    await button("前の手順").click();
    await button("次の手順").click();
    await lastText.fill("最後の確認です。");
    assert.equal(await lastTitle.inputValue(), "最後の確認", "手順を移動しても個別の見出しを維持する");
    await lastText.fill("");
    const inputSession = await page.context().newCDPSession(page);
    const compose = text => inputSession.send("Input.imeSetComposition", {
      text, selectionStart:text.length, selectionEnd:text.length
    });
    try {
      await lastTitle.focus();
      await lastTitle.press("Control+End");
      await compose("がめん");
      assert.equal(await outline.innerText(),"最後の確認","変換中の見出しを目次に出さない");
      await compose("");
      assert.equal(await lastTitle.inputValue(),"最後の確認");
      await compose("がめん");
      await inputSession.send("Input.insertText",{text:"画面"});
      assert.equal(await outline.innerText(),"最後の確認画面");
      assert.equal(await lastText.inputValue(),"","独自の見出しの確定で説明は変えない");
      await lastTitle.press("Backspace");
      await lastTitle.press("Backspace");
      assert.equal(await outline.innerText(),"最後の確認");
      await lastText.focus();
      await compose("さいごのかくにん");
      await compose("最後の確認");
      await inputSession.send("Input.insertText", {text:"最後の確認"});
      await compose("ではつうち");
      await compose("");
      assert.equal(await lastText.inputValue(), "最後の確認", "未確定の続きが取り消される");
      await page.keyboard.insertText("では通知と確定を照合します。");
      assert.equal(await lastTitle.inputValue(), "最後の確認");
      await button("前の手順").click();
      await instruction.focus();
      await instruction.evaluate(el => el.setSelectionRange(0,0));
      await compose("仮入力");
      assert.equal(await instruction.inputValue(), "仮入力" + corrected);
      await page.setViewportSize({ width: 390, height: 420 });
      await page.waitForFunction(() => {
        const el = document.activeElement;
        if (!el.matches(".manual-instruction textarea")) return false;
        const box = el.getBoundingClientRect(), pane = el.closest(".manual-step-center").getBoundingClientRect();
        return box.top >= pane.top + 5 && box.bottom <= pane.bottom - 5;
      });
      assert.equal(await instruction.inputValue(), "仮入力" + corrected);
      assert.equal(await heading.inputValue(), first, "変換中の文を自動見出しに出さない");
      await compose("");
      await page.setViewportSize({ width: 1366, height: 800 });
      assert.equal(await instruction.inputValue(), corrected);
      assert.equal(await heading.inputValue(), first);
      await button("次の手順").click();
    } finally { await inputSession.detach(); }
    assert.equal(await outline.innerText(), "最後の確認", "保存済みの独自見出しは上書きしない");
    await button("変更を保存").click();
    await page.locator('.cloud-save-state[data-state="saved"]').waitFor();
    assert.ok(await button("変更を保存").evaluate(el => el === document.activeElement && !el.disabled && !el.hasAttribute("aria-disabled")),
      "ボタンで保存して再表示されたら、同じ操作からキーで続きを選べる");
    assert.equal(writes.length, 1);
    assert.equal(writes[0].steps[6].title, first);
    assert.equal(writes[0].steps[6].instruction, corrected);
    assert.equal(writes[0].steps[7].title, "最後の確認");
    assert.equal(writes[0].steps[7].instruction, "最後の確認では通知と確定を照合します。");
    assert.deepEqual(Object.keys(writes[0].steps[6]).sort(), Object.keys(steps[0]).filter(k => k !== "position").sort());
    await page.reload(); await open();
    assert.equal(await heading.inputValue(), first);
    const search = page.locator(".manual-step-nav input[type=search]");
    await search.fill("予約を更新します");
    assert.equal(await page.locator(".manual-step-nav li:visible").count(), 0);
    await search.fill("一度だけ");
    assert.equal(await page.locator(".manual-step-nav li:visible").count(), 1);
    await search.clear();
    await button("PDF・印刷プレビュー").click();
    await page.locator('.manual-print-preview[data-print-ready="true"]').waitFor();
    const print = page.locator(".manual-print-step").nth(6);
    assert.ok((await print.locator("h2").textContent()).includes(first));
    assert.equal(await print.locator("p").textContent(), "通知がなければ再更新しません。");
    await page.keyboard.press("Escape");
    for (const width of [320,390,568,760,761,1024]) {
      await page.setViewportSize({width,height:568});
      assert.ok(await page.locator(".manual-instruction-row, .manual-heading-editor").evaluateAll(nodes =>
        nodes.length === 2 && nodes.every(n => n.scrollWidth <= n.clientWidth + 1)));
    }
    await page.setViewportSize({ width:1366, height:800 });
    const composition = await page.context().newCDPSession(page);
    const convert = text => composition.send("Input.imeSetComposition", {
      text, selectionStart:text.length, selectionEnd:text.length
    });
    try {
      // A save replaces the form after both the write and the follow-up read.
      // The in-progress composition must survive either response.
      for (const [stage, field] of [["write", instruction], ["confirm", heading]]) {
        const before = await field.inputValue();
        await field.fill(before + "追記");
        const frozen = before + "追記";
        const titleBefore = await heading.inputValue();
        const count = writes.length;
        hold = { stage, reached:Promise.withResolvers(), release:Promise.withResolvers() };
        await button("変更を保存").click();
        await hold.reached.promise;
        const saving = button("変更を保存");
        assert.ok(await page.locator(".manual-step-center .draft-open").isDisabled(),stage + " 中は読者表示を開かない");
        assert.ok(await saving.evaluate(el => el === document.activeElement && el.getAttribute("aria-disabled") === "true"),
          "書き込み中と確認中はフォーカスを残して再送を防ぐ");
        await page.keyboard.press("Enter");
        await field.focus();
        await field.evaluate(el => el.setSelectionRange(0, 0));
        await convert("へんかん");
        hold.release.resolve();
        await page.locator('.cloud-save-state:not([data-state="saving"])').waitFor();
        assert.ok(await field.evaluate(el => el === document.activeElement), stage + " 中の変換フォーカス");
        assert.equal(await field.inputValue(), "へんかん" + frozen);
        assert.equal(await outline.innerText(), titleBefore);
        assert.equal(writes.length, count + 1);
        assert.equal(writes.at(-1).steps[6].title, titleBefore);
        if (stage === "confirm") {
          await convert("");
          assert.equal(await heading.inputValue(), frozen);
        } else {
          await composition.send("Input.insertText", { text:"変換" });
          assert.equal(await instruction.inputValue(), "変換" + frozen);
          assert.equal(await heading.inputValue(), "変換" + titleBefore);
        }
        hold = null;
      }
      await button("変更を保存").press("Enter");
      await page.locator('.cloud-save-state[data-state="saved"]').waitFor();
      assert.ok(await button("変更を保存").evaluate(el => el === document.activeElement));
      await page.keyboard.press("Tab");
      assert.ok(await button("共有").evaluate(el => el === document.activeElement));
      assert.equal(writes.at(-1).steps[6].title, "変換" + first + "追記");
      assert.equal(writes.at(-1).steps[6].instruction, "変換" + corrected + "追記");
      // New steps receive an id while this form is still mounted.
      // Keep inserting after the selected row, even during reconciliation.
      for (const [stage, index] of [["write", 7], ["confirm", 8]]) {
        if (stage === "write") await button("手順を追加").click();
        const inserted = page.getByLabel("手順 " + (index + 1) + "の説明", {exact:true});
        const short = "挿入 " + index;
        await inserted.fill(short);
        const key = await page.locator(".manual-step-nav [aria-current=step]").getAttribute("data-step-key");
        assert.match(key, /^local-/);
        hold = { stage, reached:Promise.withResolvers(), release:Promise.withResolvers() };
        await button("変更を保存").click();
        await hold.reached.promise;
        await inserted.focus();
        await inserted.evaluate(el => el.setSelectionRange(0, 0));
        await convert("みかくてい");
        hold.release.resolve();
        await page.locator('.cloud-save-state:not([data-state="saving"])').waitFor();
        assert.equal(await inserted.inputValue(), "みかくてい" + short);
        await composition.send("Input.insertText", { text:"確認 " });
        assert.equal(await inserted.inputValue(), "確認 " + short);
        assert.equal(await page.locator(".manual-step-nav [aria-current=step]").getAttribute("data-step-key"), key);
        hold = null;
        await button("手順を追加").click();
        assert.equal(await page.locator(".manual-step-nav [aria-current=step]").evaluate(row =>
          [...row.closest("ol,ul").querySelectorAll("[data-step-key]")].indexOf(row)), index + 1,
          "保存したばかりの手順の直後へ挿入");
      }
      await page.getByLabel("手順 10の説明", {exact:true}).fill("最終確認");
      await button("変更を保存").click();
      await page.locator('.cloud-save-state[data-state="saved"]').waitFor();
      assert.deepEqual(writes.at(-1).steps.slice(7,10).map(step => step.instruction), ["確認 挿入 7","確認 挿入 8","最終確認"]);
      assert.deepEqual(writes.at(-1).steps.slice(7,9).map(step => step.id), ["inserted-7","inserted-8"]);
      assert.equal(writes.at(-1).steps[10].id, "s7");
    } finally {
      hold?.release.resolve();
      await composition.detach();
    }
    const original = page.getByLabel("手順 10の説明", {exact:true});
    // Keep enough text to scroll even when the compact layout fits the original 15 lines.
    const remaining = "翌日の仮予約が確定になったことを確認します。".repeat(32);
    await page.setViewportSize({width:390,height:680});
    await original.fill("見直し中。" + remaining);
    await original.press("Control+End");
    await page.waitForFunction(() => {
      const field = document.querySelector(".manual-instruction textarea");
      return field.scrollHeight > field.clientHeight && field.scrollTop > 0 &&
        field.scrollTop + field.clientHeight >= field.scrollHeight - 1 && field.selectionStart === field.value.length;
    });
    await original.evaluate(el => new Promise(resolve => {
      el.addEventListener("scroll", resolve, {once:true});
      el.scrollTop = 0;
    }));
    // A fast return to the first line can coalesce both scroll events.
    // Run the same End handler and a layout change before either one fires.
    const immediate = await original.evaluate(el => {
      el.dispatchEvent(new KeyboardEvent("keyup", { key:"End", ctrlKey:true, bubbles:true }));
      const atEnd = el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      el.scrollTop = 0;
      window.dispatchEvent(new Event("resize"));
      return [atEnd, el.scrollTop];
    });
    assert.deepEqual(immediate, [true, 0], "スクロール通知の前に読み返しても入力位置へ戻さない");
    const savedLength = (await original.inputValue()).length;
    await original.press("Control+s");
    await page.locator('.cloud-save-state[data-state="saved"]').waitFor();
    assert.equal(writes.at(-1).steps[9].instruction, "見直し中。" + remaining);
    assert.equal(await original.evaluate(el => el.scrollTop), 0, "保存直後も文頭を読める");
    await page.setViewportSize({width:390,height:420});
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.deepEqual(await original.evaluate(el => [el === document.activeElement, el.scrollTop, el.selectionStart, el.selectionEnd]),
      [true, 0, savedLength, savedLength], "文頭の読み返し中は保存成功と高さ変更をまたいでも末尾に戻さない");
    await original.press("Control+End");
    assert.ok(await original.evaluate(el => el.scrollTop > 0 &&
      el.scrollTop + el.clientHeight >= el.scrollHeight - 1), "読み返し後は Ctrl+End で末尾に戻れる");
    await page.keyboard.insertText("追記");
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.ok(await original.evaluate(el => el.value.endsWith("追記") &&
      el.scrollTop + el.clientHeight >= el.scrollHeight - 1), "続けて入力する位置も見える");
    // Typing at the existing caret should reveal it even without Ctrl+End.
    await original.evaluate(el => new Promise(resolve => {
      el.addEventListener("scroll", resolve, {once:true});
      el.scrollTop = 0;
    }));
    await page.keyboard.insertText("補足");
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.ok(await original.evaluate(el => el.value.endsWith("追記補足") &&
      el.scrollTop + el.clientHeight >= el.scrollHeight - parseFloat(getComputedStyle(el).lineHeight)),
      "読み返しの直後に追記すると入力行が見える");
    // The toolbar and the outline can take focus without changing
    // which step the author is reading. Keep a nonzero scroll offset.
    await page.setViewportSize({width:1366,height:660});
    await original.fill(remaining.repeat(2));
    await original.press("Control+End");
    const scrollState = () => page.locator(".manual-instruction textarea").evaluate(el =>
      [el.selectionStart, el.selectionEnd, el.selectionDirection, el.scrollTop]);
    const readMiddle = async () => {
      await original.evaluate(el => {
        el.setSelectionRange(172, 193, "backward");
        el.scrollTop = 96;
      });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const view = await scrollState();
      assert.deepEqual(view, [172, 193, "backward", 96]);
      return view;
    };
    const review = await readMiddle();
    const currentRow = page.locator(".manual-step-nav [aria-current=step]");
    const beforeMove = await currentRow.getAttribute("data-step-key");
    const positions = [];
    for (const key of ["Alt+ArrowUp", "Alt+ArrowDown"]) {
      await currentRow.press(key);
      assert.equal(await currentRow.getAttribute("data-step-key"), beforeMove);
      assert.ok(await currentRow.evaluate(el => el === document.activeElement));
      positions.push(await scrollState());
    }
    await readMiddle();
    await button("変更を保存").click();
    await page.locator('.cloud-save-state[data-state="saved"]').waitFor();
    assert.ok(await button("変更を保存").evaluate(el => el === document.activeElement));
    await page.setViewportSize({width:1366,height:560});
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    positions.push(await scrollState());
    assert.deepEqual(positions, [review, review, review], "目次の上下移動と保存ボタンでも、同じ手順の読み返しと選択を保つ");
    await page.setViewportSize({width:390,height:420});
    await original.fill(remaining);
    await original.press("Control+End");
    conflict = true;
    await original.press("Control+s");
    await page.locator("#cloud-message.error").filter({hasText:"別の編集結果"}).waitFor();
    const notice = page.locator("#cloud-message.error");
    const actionsRow = page.locator(".cloud-step-actions");
    for (const [height, lines, wide] of [[420, 0], [420, 3], [341, 0], [240, 0], [420, 3, true], [341, 0, true]]) {
      // Allow for a scrollbar and wider Japanese glyphs without changing the text.
      if (wide) await actionsRow.evaluate(row => {
        row.style.marginInlineEnd = "16px";
        for (const child of row.querySelectorAll("button, span")) child.style.letterSpacing = "2px";
      });
      // Different system fonts wrap the same Japanese warning onto two or three lines.
      await notice.evaluate((el, lines) => {
        if (lines) el.style.minHeight = "74px";
        else el.style.removeProperty("min-height");
      }, lines);
      await page.setViewportSize({width:390,height});
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.ok(await original.evaluate(el => {
        const box = el.getBoundingClientRect();
        const pane = el.closest(".manual-step-center").getBoundingClientRect();
        const message = document.getElementById("cloud-message").getBoundingClientRect();
        return el === document.activeElement && message.height >= 24 && message.top >= 0 &&
          box.top >= Math.max(message.bottom, pane.top) + 5 && box.bottom <= Math.min(innerHeight, pane.bottom) - 5 &&
          box.height >= 48 && el.selectionStart === el.value.length && el.scrollTop + el.clientHeight >= el.scrollHeight - 1 &&
          [box.top + 4, box.bottom - 4].every(y => document.elementFromPoint(box.left + 12, y) === el);
      }), "保存競合の案内と説明の入力位置が同時に見える 高さ " + height);
      assert.equal(await original.inputValue(), remaining);
      const layout = await actionsRow.evaluate(row => {
        const pane = row.closest(".manual-step-center").getBoundingClientRect();
        const bar = row.getBoundingClientRect();
        const buttons = [...row.querySelectorAll("button")];
        return {
          width:bar.width, height:bar.height, below:pane.bottom - bar.bottom,
          above:row.closest(".cloud-step").querySelector(".manual-instruction textarea").getBoundingClientRect().top - pane.top,
          buttons:buttons.map(button => {
            const { left, top, width, height } = button.getBoundingClientRect();
            return { width, height, top, visible:button.contains(document.elementFromPoint(left + width / 2, top + height - 3)) };
          })
        };
      });
      assert.ok(layout.below >= 5 && layout.buttons.length === 3 &&
        layout.buttons.every(b => b.visible && b.width >= 44 && b.height >= 44 && b.top === layout.buttons[0].top),
        "保存競合時も操作列を表示 " + JSON.stringify({height, lines, wide, layout}));
    }
    await actionsRow.evaluate(row => {
      row.style.removeProperty("margin-inline-end");
      for (const child of row.querySelectorAll("button, span")) child.style.removeProperty("letter-spacing");
    });
    await page.setViewportSize({width:390,height:844});
    await page.waitForFunction(() => {
      const save = document.querySelector("[data-manual-save]");
      const box = save.getBoundingClientRect();
      return save.contains(document.elementFromPoint(box.left + 10, box.top + 10));
    });
    assert.equal(await original.inputValue(), remaining, "入力欄が広がっても未保存の原稿を保持");
    assert.equal(await page.locator(".cloud-save-state").getAttribute("data-state"), "dirty", "競合した原稿を保存扱いにしない");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("published-only manuals can print after both access checks, but a changed or missing revision blocks printing", {timeout: 60_000}, async () => {
  const origin = "https://manual.test";
  const api = "/api/workspaces/workspace-preview/manuals";
  const manual = {id: "guide", title: "【第2版】公開済みの手順書", currentDraftRevisionId: null, currentPublishedRevisionId: "published"};
  const draft = {id: "published", state: "published", title: manual.title, updatedAt: "v1", contentVersion: "a".repeat(32)};
  const saved = {manual, draft, permissions:{canEdit:false}, steps:[{id:"step", position:1, type:"action", title:"予約を開く", instruction:"日付を確認します。"}]};
  const browser = await chromium.launch({channel:"chromium", headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1366,height:900}, locale:"ja-JP", reducedMotion:"reduce"});
    page.setDefaultTimeout(7000);
    let latest = saved, reads = 0;
    await page.addInitScript(() => { window.prints = 0; window.print = () => { window.prints++; }; });
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || route.request().method() !== "GET") return route.abort();
      if (url.pathname === "/manuals") return route.fulfill({contentType:"text/html", body:renderCloudManualsPage({workspaceId:"workspace-preview"})});
      if (url.pathname === "/assets/cloud-manual.css") return route.fulfill({contentType:"text/css", body:CLOUD_MANUAL_CSS});
      if (url.pathname === "/assets/cloud-manual.js") return route.fulfill({contentType:"application/javascript", body:CLOUD_MANUAL_JS});
      if (url.pathname === "/assets/editor-tools.js") return route.fulfill({contentType:"application/javascript", body:EDITOR_TOOLS_JS});
      if (url.pathname === api) return route.fulfill({json:{manuals:[manual]}});
      if (url.pathname === api + "/guide/share-links") return route.fulfill({json:{share:null}});
      if (url.pathname === api + "/guide") {
        reads++;
        return route.fulfill(latest ? {json:latest} : {status:403, json:{}});
      }
      return route.abort();
    });
    const button = name => page.getByRole("button", {name,exact:true});
    const print = button("PDF / 印刷");
    const openPreview = async () => {
      latest = saved;
      await button(manual.title).click();
      await button("PDF・印刷プレビュー").click();
      await page.locator('.manual-print-preview[data-print-ready="true"], .manual-print-toolbar .cloud-image-error').waitFor();
      assert.equal(await print.isEnabled(), true, await page.locator(".manual-print-toolbar [role=status]").innerText());
    };
    await page.goto(origin + "/manuals");
    await openPreview();
    assert.equal(await page.locator(".manual-print-document h1").innerText(), manual.title);
    const running = page.locator(".manual-running-title");
    assert.equal(await running.isVisible(), false);
    assert.equal(await running.getAttribute("aria-hidden"), "true");
    assert.equal(await running.getAttribute("data-heading"), "公開版　/　" + manual.title);
    await page.emulateMedia({ media:"print" });
    for (const node of await page.locator(".manual-running-title, .manual-print-document h1, .manual-print-step h2, .manual-print-step p").all()) {
      assert.match(await node.evaluate(el => getComputedStyle(el).fontFamily), /^"?BIZ UDPGothic/u, "use the Japanese print font for headings and instructions");
    }
    assert.ok(await running.evaluate(node => {
      const style = getComputedStyle(node);
      return style.position === "fixed" && style.display === "block" &&
        getComputedStyle(node, "::before").content.includes("第2版") &&
        node.getBoundingClientRect().bottom <= document.querySelector(".manual-print-document header").getBoundingClientRect().top;
    }));
    await page.emulateMedia({ media:"screen" });
    await print.click();
    await page.waitForFunction(() => window.prints === 1);
    assert.equal(reads, 3, "手順書を開く時、プレビュー表示前、印刷直前に読み直す");
    await page.keyboard.press("Escape");
    await button("手順書一覧").click();
    for (const changed of [
      {manual:{...manual, currentPublishedRevisionId:"other"}},
      {manual:{...manual, currentPublishedRevisionId:null}},
      {manual:{...manual, currentDraftRevisionId:"new-draft"}},
      {manual:{...manual, currentDraftRevisionId:undefined}},
      {manual:{id:manual.id, title:manual.title}},
      {draft:{...draft, state:"draft"}},
      {draft:{...draft, contentVersion:"b".repeat(32)}}
    ]) {
      await openPreview();
      latest = {...saved, ...changed};
      await print.click();
      await page.getByText(/保存した版を確認できません/u).waitFor();
      assert.equal(await print.isDisabled(), true);
      assert.equal(await page.locator(".manual-print-document").isHidden(), true);
      await page.emulateMedia({ media:"print" });
      assert.ok(await running.isHidden(), "保存版を確認できなければヘッダーも印刷しない");
      await page.emulateMedia({ media:"screen" });
      await button("一覧に戻る").click();
    }
    await openPreview();
    latest = null;
    await print.click();
    await page.getByText(/認証または閲覧権限を確認できない/u).waitFor();
    assert.equal(await page.locator(".manual-print-preview").count(), 0);
    assert.equal(await page.evaluate(() => window.prints), 1);
  } finally { await browser.close(); }
});

test("manual switcher keeps the displayed document and confines focus until a verified switch", {timeout: 60_000}, async t => {
  const origin = "https://manual.test", workspaceId = "workspace-preview";
  const api = "/api/workspaces/" + workspaceId + "/manuals";
  const manualA = {id:"alpha", title:"受付の手引き", workspaceId, currentDraftRevisionId:"draft-alpha"};
  const manualB = {id:"beta", title:"会計の手引き", workspaceId, currentDraftRevisionId:"draft-beta"};
  const detail = manual => ({
    manual, permissions:{canEdit:true},
    draft:{id:manual.currentDraftRevisionId, title:manual.title, description:"", updatedAt:"v1", contentVersion:"a".repeat(32), state:"draft"},
    steps:[{id:"step-" + manual.id, position:1, type:"action", title:"説明", instruction:"内容を確認します。", assetId:null}]
  });
  const browser = await chromium.launch({channel:"chromium",headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1366,height:768}, reducedMotion:"reduce"});
    page.setDefaultTimeout(6000);
    const errors = [], reads = [];
    let responseB = () => ({json:detail(manualB)});
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", async route => {
      const request = route.request(), {origin:host, pathname} = new URL(request.url());
      if (host !== origin || request.method() !== "GET") { errors.push(pathname); return route.abort(); }
      if (pathname === "/manuals") return route.fulfill({contentType:"text/html", body:renderCloudManualsPage({workspaceId})});
      if (pathname === "/assets/cloud-manual.css") return route.fulfill({contentType:"text/css", body:CLOUD_MANUAL_CSS});
      if (pathname === "/assets/cloud-manual.js") return route.fulfill({contentType:"application/javascript", body:CLOUD_MANUAL_JS});
      if (pathname === "/assets/editor-tools.js") return route.fulfill({contentType:"application/javascript", body:EDITOR_TOOLS_JS});
      if (pathname === api) return route.fulfill({json:{manuals:[manualA, manualB]}});
      if (pathname.endsWith("/share-links")) return route.fulfill({json:{share:null}});
      if (pathname === api + "/alpha" || pathname === api + "/beta") {
        reads.push(pathname.split("/").at(-1));
        return route.fulfill(pathname.endsWith("/beta") ? await responseB() : {json:detail(manualA)});
      }
      return route.fulfill({status:404, body:""});
    });
    const button = name => page.getByRole("button", {name,exact:true});
    const back = button("手順書一覧"), library = page.locator("#manual-library");
    const title = page.getByLabel("タイトル", {exact:true}), message = page.locator("#cloud-message");
    const focused = item => item.evaluate(node => document.activeElement === node);
    async function start() {
      await page.goto(origin + "/manuals");
      await button(manualA.title).click();
      await back.waitFor();
      await back.click();
      reads.length = 0;
    }
    for (const [failure, reply, explanation] of [
      ["500", {status:500,json:{message:"読み込みに失敗しました"}}, "読み込みに失敗しました"],
      ["wrong ID", {json:detail(manualA)}, "保存先の手順書を確認できませんでした"],
      ["wrong workspace", {json:detail({...manualB,workspaceId:"other"})}, "保存先の手順書を確認できませんでした"]
    ]) await t.test("manual switcher rejects " + failure + " without changing the reload or export target", async () => {
      await start();
      responseB = () => reply;
      await button(manualB.title).click();
      await message.filter({hasText:explanation}).waitFor();
      assert.equal(await button(manualA.title).getAttribute("aria-current"), "true");
      responseB = () => ({json:detail(manualB)});
      await button("一覧を閉じる").click();
      assert.equal(await title.inputValue(), manualA.title);
      if (failure === "500") {
        await button("最新の内容を読み込む").click();
        await message.filter({hasText:"手順書を表示しています"}).waitFor({state:"attached"});
        assert.deepEqual(reads, ["beta","alpha"]);
      }
      const [exported] = await Promise.all([
        page.waitForEvent("download"),
        button("Wordで書き出す").click()
      ]);
      await message.filter({hasText:"書き出しました"}).waitFor();
      assert.deepEqual(reads, failure === "500" ? ["beta","alpha","alpha"] : ["beta","alpha"]);
      assert.equal(exported.suggestedFilename(), manualA.title + ".docx");
      assert.equal(await title.inputValue(), manualA.title);
    });
    await t.test("manual switcher traps Tab and restores focus after rotating, closing and switching", async () => {
      await page.setViewportSize({width:390,height:844});
      await start();
      const first = page.getByRole("combobox", {name:"手順書の並び順"});
      const last = button(manualB.title);
      const search = page.getByRole("searchbox", {name:"手順書を検索"});
      assert.equal(await focused(search), true);
      for (const [width,height] of [[390,844],[683,450],[1366,768],[390,844]]) {
        await page.setViewportSize({width,height});
        await last.press("Tab");
        assert.equal(await focused(first), true, "Tab loops inside the open list at " + width);
        await page.keyboard.press("Shift+Tab");
        assert.equal(await focused(last), true);
        assert.equal(await page.locator("#cloud-detail").evaluate(node => node.inert), true);
        assert.equal(await library.getAttribute("aria-modal"), "true");
        assert.equal(await library.getAttribute("role"), "dialog");
        if (width === 1366) {
          await page.mouse.click(width - 30, height / 2);
          await page.keyboard.press("Escape");
          assert.equal(await library.isVisible(), false, "Escape still closes the list after clicking outside it");
          assert.equal(await focused(back), true);
          await back.click();
          await page.mouse.click(width - 30, height / 2);
          await page.keyboard.press("Tab");
          assert.equal(await focused(first), true);
        }
      }
      await search.fill("該当なし");
      await button("検索をクリア").press("Tab");
      assert.equal(await focused(first), true);
      await button("検索をクリア").click();
      await page.keyboard.press("Escape");
      assert.equal(await focused(back), true);
      assert.equal(await back.getAttribute("aria-expanded"), "false");
      await back.click();
      await button("一覧を閉じる").click();
      assert.equal(await focused(back), true);
      await back.click();
      await last.click();
      await library.waitFor({state:"hidden"});
      assert.equal(await focused(back), true);
      assert.equal(await title.inputValue(), manualB.title);
      assert.equal(await page.locator("#cloud-detail").evaluate(node => node.inert), false);
      assert.equal(await library.getAttribute("role"), null);
      assert.equal(await library.getAttribute("aria-modal"), null);
    });
    await t.test("manual switcher ignores a late success after closing but still clears protected content on access loss", async () => {
      for (const denied of [false, true]) {
        await start();
        const reached = Promise.withResolvers(), release = Promise.withResolvers();
        responseB = async () => {
          reached.resolve();
          await release.promise;
          return denied ? {status:403,json:{}} : {json:detail(manualB)};
        };
        try {
          await button(manualB.title).click();
          await reached.promise;
          await button("一覧を閉じる").click();
          const received = page.waitForResponse(origin + api + "/beta");
          release.resolve();
          await (await received).finished();
          if (denied) {
            await message.filter({hasText:"認証または権限を確認できません"}).waitFor();
            assert.equal(await page.locator(".manual-editor").count(), 0);
            assert.equal(await library.isVisible(), true);
            assert.equal(await library.getAttribute("aria-modal"), null);
          } else {
            await back.click();
            assert.equal(await button(manualA.title).getAttribute("aria-current"), "true");
            await page.keyboard.press("Escape");
            assert.equal(await title.inputValue(), manualA.title);
          }
        } finally { release.resolve(); }
      }
    });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("manual library order, local step search and narrow panels retain unsaved work without requests", {timeout: 60_000}, async () => {
  const origin = "https://manual.test", workspaceId = "workspace-preview";
  const api = "/api/workspaces/" + workspaceId + "/manuals";
  const manual = {id:"newer", title:"手引き 10", updatedAt:"2026-10-12T04:05:00Z"};
  const other = {id:"older", title:"手引き 2", updatedAt:"2026-10-12T03:30:00Z"};
  const steps = Array.from({length:20}, (_, i) => ({
    id:"step-" + (i + 1), position:i + 1, title:i === 16 ? "研修のボードを指定" : "手引き " + (i + 1),
    instruction:i === 16 ? "受付でTSMを確認" : "説明", type:"action"
  }));
  const browser = await chromium.launch({channel:"chromium",headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1366,height:768}, locale:"ja-JP", timezoneId:"Asia/Tokyo"});
    page.setDefaultTimeout(7000);
    const requests = [], errors = [], downloads = [];
    page.on("download", download => downloads.push(download.suggestedFilename()));
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => {
      const request = route.request(), url = new URL(request.url());
      requests.push(request.method() + " " + url.pathname);
      if (url.origin !== origin || request.method() !== "GET") return route.abort();
      const send = (body, contentType) => route.fulfill({contentType:contentType || "application/json",body:contentType ? body : JSON.stringify(body)});
      if (url.pathname === "/manuals") return send(renderCloudManualsPage({
        workspaceId:request.isNavigationRequest() ? workspaceId : "different-workspace"
      }), "text/html");
      if (url.pathname === "/manuals/sample") return send(renderCloudManualsPage({mode:"sample"}), "text/html");
      if (url.pathname.startsWith("/manuals/sample/images/")) return send('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="480"/>',"image/svg+xml");
      if (["/assets/cloud-manual.css","/assets/manual-sample.css"].includes(url.pathname)) return send(CLOUD_MANUAL_CSS,"text/css");
      if (["/assets/cloud-manual.js","/assets/manual-sample.js"].includes(url.pathname)) return send(CLOUD_MANUAL_JS,"application/javascript");
      if (url.pathname === "/assets/editor-tools.js") return send(EDITOR_TOOLS_JS,"application/javascript");
      if (url.pathname === api) return send({manuals:[other, manual]});
      if (url.pathname === api + "/newer") return send({manual,draft:{id:"draft",title:manual.title,description:""},steps,permissions:{canEdit:true}});
      if (url.pathname === api + "/newer/share-links") return send({share:null});
      return route.fulfill({status:404,body:""});
    });
    await page.goto(origin + "/manuals");
    const button = name => page.getByRole("button", {name, exact:true});
    const order = page.getByRole("combobox", {name:"手順書の並び順"});
    const names = () => page.locator(".cloud-list-button strong").allTextContents();
    await button(manual.title).waitFor();
    assert.deepEqual(await names(), [manual.title, other.title]);
    assert.match(await button(manual.title).innerText(), /13:05/);
    await order.selectOption({label:"タイトル順"});
    assert.deepEqual(await names(), [other.title, manual.title]);
    await order.selectOption({label:"更新が古い順"});
    assert.deepEqual(await names(), [other.title, manual.title]);
    const librarySearch = page.getByRole("searchbox", {name:"手順書を検索"});
    await librarySearch.fill("手引き");
    await librarySearch.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    assert.equal(await button(manual.title).evaluate(node => node === document.activeElement), true);
    await page.keyboard.press("Enter");
    const active = () => page.locator(".cloud-step").getAttribute("data-step-key");
    await page.locator(".cloud-step").waitFor();
    const requestCount = requests.length;
    const search = page.getByRole("searchbox", {name:"手順を探す"});
    await page.keyboard.press("Control+Shift+f");
    assert.equal(await search.evaluate(node => node === document.activeElement), true);
    await search.fill("ぼーど　ｔｓｍ");
    const visible = page.locator(".manual-step-nav li:visible button");
    assert.deepEqual(await visible.evaluateAll(nodes => nodes.map(node => node.dataset.stepKey)), ["step-17"]);
    await search.dispatchEvent("keydown", {key:"Enter", isComposing:true});
    assert.equal(await active(),"step-1");
    await search.press("Enter");
    assert.equal(await active(),"step-17");
    assert.equal(await visible.count(),20);
    assert.equal(await page.locator(".manual-step-nav [aria-current=step]").getAttribute("data-step-key"),"step-17");
    const tabStops = () => visible.evaluateAll(nodes => nodes.filter(node => node.tabIndex === 0).map(node => node.dataset.stepKey));
    assert.deepEqual(await tabStops(), ["step-17"]);
    for (const key of ["ArrowUp", "ArrowDown"]) {
      await search.press(key);
      assert.equal(await page.evaluate(() => document.activeElement.dataset.stepKey), "step-17");
      assert.deepEqual(await tabStops(), ["step-17"]);
    }
    await search.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.dataset.stepKey), "step-17");
    await page.keyboard.press("Tab");
    assert.equal(await page.locator("[data-step-add]:focus").count(), 1);
    await page.keyboard.press("Shift+Tab");
    assert.equal(await page.evaluate(() => document.activeElement.dataset.stepKey), "step-17");
    await page.setViewportSize({width:390,height:844});
    await button("手順").and(page.locator(":focus")).waitFor();
    assert.equal(await button("手順").locator(".mobile-step-count").innerText(), "17 / 20");
    await page.keyboard.press("Enter");
    await search.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.dataset.stepKey), "step-17");
    await page.setViewportSize({width:1366,height:768});
    await page.locator(".manual-panel-backdrop").waitFor({state:"hidden"});
    assert.ok(await page.locator(".manual-step-nav [aria-current=step]").evaluate(node => {
      const r = node.getBoundingClientRect(), list = node.closest("ol").getBoundingClientRect();
      return document.activeElement === node && r.top >= list.top - 1 && r.bottom <= list.bottom + 1;
    }), "expanding the step panel restores the selected, visible row");
    const progress = page.locator(".manual-step-progress > span");
    await page.waitForFunction(() => {
      const bar = document.querySelector(".manual-step-progress > span");
      return Math.abs(bar.getBoundingClientRect().width / bar.parentElement.clientWidth - 17/20) < 0.01;
    });
    await search.fill("手引き 1");
    await search.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    assert.equal(await page.evaluate(() => document.activeElement.dataset.stepKey), "step-10");
    assert.deepEqual(await tabStops(), ["step-10"]);
    await page.keyboard.press("Home");
    assert.deepEqual(await tabStops(), ["step-1"]);
    await page.keyboard.press("End");
    assert.deepEqual(await tabStops(), ["step-19"]);
    await page.keyboard.press("Tab");
    assert.equal(await page.locator("[data-step-add]:focus").count(), 1);
    await page.keyboard.press("Shift+Tab");
    assert.equal(await page.evaluate(() => document.activeElement.dataset.stepKey), "step-19");
    assert.equal(await active(),"step-17", "候補を調べるだけでは編集中の手順を変えない");
    await button("手順の検索をクリア").click();
    assert.equal(await search.evaluate(node => node === document.activeElement), true);
    assert.deepEqual(await tabStops(), ["step-17"]);
    const instruction = page.getByLabel("手順 17の説明",{exact:true});
    await instruction.fill("修正後の備品名を確認");
    await search.fill("修正後の備品");
    assert.deepEqual(await visible.evaluateAll(nodes => nodes.map(node => node.dataset.stepKey)), ["step-17"]);
    await search.press("Escape");
    await button("手順書一覧").click();
    assert.match(await button(manual.title).innerText(), /未保存/);
    await page.keyboard.press("Escape");
    for (const width of [390,320,683]) {
      await page.setViewportSize({width, height:width === 683 ? 450 : 568});
      await page.emulateMedia({reducedMotion:"reduce",forcedColors:width === 320 ? "active" : "none"});
      await button("手順").click();
      await search.fill("該当なし");
      assert.equal(await visible.count(),0);
      assert.equal(await page.getByText("一致する手順がありません。").isVisible(),true);
      await search.press("Escape");
      assert.equal(await visible.count(),20);
      assert.equal(await search.inputValue(),"");
      await search.fill("手順 ０３");
      await search.press("Enter");
      assert.equal(await active(),"step-3");
      assert.equal(await search.isVisible(),false);
      assert.equal(await button("手順").evaluate(node => node === document.activeElement),true);
      await page.keyboard.press("Control+Shift+f");
      await search.fill("#１７");
      await search.press("ArrowDown");
      assert.equal(await visible.first().evaluate(node => node === document.activeElement),true);
      await page.keyboard.press("Enter");
      assert.equal(await instruction.inputValue(),"修正後の備品名を確認");
      assert.equal(await page.locator(".cloud-save-state").getAttribute("data-state"),"dirty");
      assert.equal(await progress.evaluate(node => getComputedStyle(node).transitionDuration),"0s");
      assert.equal(await button("手順").locator(".mobile-step-count").innerText(), "17 / 20");
      assert.match(await button("手順").getAttribute("aria-description"), /全20手順のうち手順17を表示中/u);
      const note = page.locator(".manual-description");
      await note.locator("summary").click();
      const field = note.locator("textarea");
      const closeNote = note.getByRole("button", { name:"手順書全体の説明を閉じる" });
      assert.equal(await note.getByLabel("手順書全体の説明", {exact:true}).count(), 1);
      assert.ok(await closeNote.isVisible());
      assert.ok(await note.locator("label").evaluate(el => el.control === el.closest("details").querySelector("textarea")));
      await field.fill("現場での注意書き");
      await field.press("Tab");
      assert.ok(await field.isHidden(), "説明から次の操作に移ったら本文を覆わない");
      await page.keyboard.press("Tab");
      assert.ok(await page.locator(".manual-heading-editor textarea").evaluate(el => {
        const r = el.getBoundingClientRect();
        return document.activeElement === el && el === document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      }), "手順の見出しがキーボード操作中に隠れない");
      await note.locator("summary").click();
      assert.equal(await field.inputValue(), "現場での注意書き");
      await field.press("Escape");
      assert.ok(await note.locator("summary").evaluate(el => el === document.activeElement));
      await note.locator("summary").press("Enter");
      await field.focus();
      await field.evaluate(el => {
        el.setSelectionRange(2, 5, "backward");
        el.dispatchEvent(new KeyboardEvent("keydown", {key:"Escape",isComposing:true,bubbles:true}));
      });
      assert.ok(await field.isVisible(), "日本語入力の変換取消で全体の説明を閉じない");
      if (width === 320) {
        for (const [w, h] of [[568,320],[320,240],[320,568]]) {
          await page.setViewportSize({width:w, height:h});
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          assert.ok(await note.evaluate(el => {
            const control = el.querySelector("textarea"), close = el.querySelector("button");
            const areas = [control,close,el.querySelector("label")];
            return document.activeElement === control && control.selectionStart === 2 && control.selectionEnd === 5 &&
              control.selectionDirection === "backward" && close.offsetWidth >= 44 && close.offsetHeight >= 44 &&
              areas.every(node => {
                const rect = node.getBoundingClientRect();
                return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight &&
                  node.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
              });
          }), "全体の説明で向きを変えても選択、見出し、入力欄、閉じるボタンが見える " + w + "×" + h);
        }
      }
      await closeNote.click();
      assert.ok(await field.isHidden());
      assert.ok(await note.locator("summary").evaluate(el => el === document.activeElement));
      assert.equal(await instruction.inputValue(), "修正後の備品名を確認");
      assert.equal(await field.inputValue(), "現場での注意書き");
      if (width === 320) {
        const orderJump = button("並べ替え");
        for (const [w,h] of [[568,320],[320,480],[320,240]]) {
          await page.setViewportSize({width:w,height:h});
          await instruction.focus();
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          assert.ok(await orderJump.isVisible(), "低い画面では下部から並べ替えへ移動できる");
          assert.ok(await page.locator(".manual-mobile-actions button:visible").evaluateAll(nodes => nodes.length === 5 &&
            nodes.every(node => {
              const r = node.getBoundingClientRect();
              return r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth &&
                r.top >= 0 && r.bottom <= innerHeight && node.clientWidth >= node.scrollWidth - 1 &&
                node.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
            })));
          if (w === 568) await instruction.evaluate(el => el.setSelectionRange(2, 5, "backward"));
          await orderJump.click();
          assert.ok(await button("上へ").evaluate(node => {
            const box = node.getBoundingClientRect();
            return node === document.activeElement && node.contains(document.elementFromPoint(box.x + 5, box.bottom - 4));
          }));
          const caption = page.locator(".manual-order-caption");
          assert.ok(await caption.evaluate(el => {
            const root = el.closest(".manual-step-center");
            const view = root.getBoundingClientRect(), rect = el.getBoundingClientRect();
            const heading = root.querySelector(".manual-heading-editor textarea").value;
            return rect.height >= 36 && rect.top >= view.top && rect.bottom <= view.bottom &&
              rect.left >= 0 && rect.right <= innerWidth && el.querySelector("span").textContent === "手順 17" &&
              !!heading && el.querySelector("bdi").textContent === heading &&
              document.activeElement.getAttribute("aria-describedby") === el.id;
          }), "画面の高さにかかわらず並べ替えの対象が分かる");
          if (w === 568) {
            const before = await button("上へ").boundingBox();
            const heading = await caption.locator("bdi").textContent();
            for (const [label, number] of [["上へ", 16], ["下へ", 17]]) {
              await button(label).click();
              assert.equal(await active(), "step-17");
              assert.equal(await caption.locator("span").textContent(), "手順 " + number);
              assert.equal(await caption.locator("bdi").textContent(), heading);
              assert.equal(await button("手順").locator(".mobile-step-count").innerText(), number + " / 20");
              const after = await button("上へ").boundingBox();
              assert.ok(Math.abs(after.y - before.y) <= 1 && Math.abs(after.x - before.x) <= 1,
                "同じ手順を続けて移動してもボタンの位置を保つ");
              assert.deepEqual(await page.getByLabel("手順 " + number + "の説明", { exact:true }).evaluate(el => [el.selectionStart, el.selectionEnd, el.selectionDirection]),
                [2, 5, "backward"], "同じ説明に戻ったときに編集を続けられる");
            }
            await button("上へ").focus();
          }
          await page.keyboard.press("Shift+Tab");
          assert.ok(await caption.isHidden());
          assert.ok(await instruction.evaluate(el => el === document.activeElement));
          assert.equal(await instruction.inputValue(), "修正後の備品名を確認");
          assert.equal(await active(), "step-17", "案内で移動しても手順は入れ替えない");
          if (w === 568) assert.deepEqual(await instruction.evaluate(el => [el.selectionStart, el.selectionEnd, el.selectionDirection]),
            [2, 5, "backward"]);
          await page.keyboard.press("Tab");
          assert.ok(await button("上へ").evaluate(el => el === document.activeElement));
          assert.ok(await caption.isVisible(), "Tabで直接移動した場合も対象を表示する");
          await page.keyboard.press("Shift+Tab");
        }
        await orderJump.focus();
        await page.setViewportSize({width,height:568});
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await orderJump.isVisible(), false);
        assert.ok(await button("上へ").evaluate(el => el === document.activeElement));
      }
      const output = button("出力");
      const expectedTools = width === 683 ? 5 : 4;
      assert.equal(await button("並べ替え").isVisible(), expectedTools === 5);
      assert.ok(await page.locator(".manual-mobile-actions button:visible").evaluateAll((nodes, total) => nodes.length === total && nodes.every(node => {
        const box = node.getBoundingClientRect();
        return box.width >= 44 && box.height >= 44 && box.right <= innerWidth && node.scrollWidth <= node.clientWidth + 1;
      }), expectedTools));
      await output.click();
      for (const name of ["PDF・印刷プレビュー","Wordで書き出す","PowerPointで書き出す"]) assert.equal(await button(name).isVisible(), true);
      assert.equal(await button("黒塗り").isVisible(), false);
      assert.equal(await page.locator(".manual-print-preview").count(), 0);
      await page.keyboard.press("Escape");
      assert.equal(await output.evaluate(node => node === document.activeElement), true);
      await button("編集").click();
      const tools = page.locator(".manual-context-tools");
      assert.equal(await button("黒塗り").isVisible(),true);
      assert.equal(await button("手順書をアーカイブ").isEnabled(), true);
      assert.ok(await tools.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
      await tools.evaluate(node => { node.scrollTop = node.scrollHeight; });
      assert.ok(await tools.locator(".manual-panel-close").evaluate(node => {
        const box = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
      }));
      await page.keyboard.press("Escape");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
    await button("出力").click();
    await page.setViewportSize({width:820,height:620});
    await page.locator(".manual-context-tools").waitFor({state:"hidden"});
    assert.equal(await button("編集と出力").evaluate(node => node === document.activeElement),true);
    await page.setViewportSize({width:390,height:844});
    await button("出力").click();
    await button("PDF・印刷プレビュー").click();
    assert.match(await page.locator("#cloud-message").textContent(),/変更を保存してから/);
    assert.equal(await page.locator(".manual-print-preview").count(),0);
    assert.equal(await button("変更を保存（PDF・印刷の準備）").evaluate(node => node === document.activeElement),true);
    assert.equal(await page.locator(".manual-context-tools[data-output-only=true]").isVisible(), true);
    assert.equal(requests.length, requestCount, "検索と表示順の変更は読み込み済みの手順だけを使う");
    await button("Wordで書き出す").click();
    await page.locator("#cloud-message").filter({hasText:"ログイン中のアカウントが変わったため"}).waitFor();
    assert.deepEqual(requests.slice(requestCount), ["GET /manuals"], "別の保存先では出力前の確認で停止する");
    assert.equal(await page.locator(".manual-editor").count(),0);
    assert.deepEqual(downloads, []);
    await page.goto(origin + "/manuals/sample");
    assert.equal(await page.locator(".library-scope, #manual-save-audience").count(), 0);
    await page.keyboard.press("Control+Shift+f");
    await search.fill("５");
    await search.press("Enter");
    assert.equal(await active(), "sample-step-5");
    assert.equal(await button("保存について").getAttribute("aria-describedby"), null);
    await button("保存について").click();
    assert.match(await page.locator("#cloud-message").textContent(), /サンプルの編集内容は保存・引き継ぎされません/);
    await button("操作案内").click();
    assert.equal(await page.locator(".sample-limits").evaluate(node => node.open), false);
    assert.equal(await button("PowerPointで書き出す").count(), 0);
    await page.locator(".sample-limits summary").click();
    assert.equal(await button("手順書をアーカイブ").count(), 0);
    assert.equal(await button("PowerPointで書き出す").isDisabled(), true);
    assert.equal(requests.slice(requestCount).some(url => url.includes("/api/") || url.includes("/assets/editor-tools.js")), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("saving for PDF is explicit, returns to the confirmed manual and never starts output", {timeout:90_000}, async () => {
  const origin = "https://manual.test", workspaceId = "office-preview";
  const list = "/api/workspaces/" + workspaceId + "/manuals", path = list + "/guide";
  const manual = {id:"guide", title:"備品の貸出を申請する", workspaceId, currentDraftRevisionId:"revision"};
  const draft = {id:"revision", title:manual.title, description:"", updatedAt:"v1", contentVersion:"a".repeat(32), state:"draft"};
  const steps = [1,2].map(position => ({id:"step-" + position, position, title:"確認 " + position, instruction:"確認します。", type:"action"}));
  const browser = await chromium.launch({channel:"chromium",headless:true});
  try {
    const page = await browser.newPage({locale:"ja-JP", reducedMotion:"reduce"});
    page.setDefaultTimeout(7000);
    const errors = [], writes = [];
    let canEdit = true, failure = 0, hold = null, wrongVersion = false;
    page.on("pageerror", error => errors.push(error.message));
    page.on("download", () => errors.push("unexpected download"));
    await page.addInitScript(() => { window.prints = 0; window.print = () => window.prints++; });
    await page.route("**/*", async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin !== origin) { errors.push("unexpected origin"); return route.abort(); }
      if (request.method() !== "GET") {
        if (request.method() !== "PATCH" || url.pathname !== path + "/draft") {
          errors.push("unexpected write"); return route.abort();
        }
        const body = request.postDataJSON();
        writes.push(body);
        if (hold) { hold.reached.resolve(); await hold.release.promise; }
        if (failure) return route.fulfill({status:failure, json:{}});
        steps[1].instruction = body.steps[1].instruction;
        draft.updatedAt = "v" + (writes.length + 1);
        return route.fulfill({json:{updatedAt:draft.updatedAt}});
      }
      if (url.pathname === "/manuals") return route.fulfill({contentType:"text/html",body:renderCloudManualsPage({workspaceId})});
      if (url.pathname === "/assets/cloud-manual.css") return route.fulfill({contentType:"text/css",body:CLOUD_MANUAL_CSS});
      if (url.pathname === "/assets/cloud-manual.js") return route.fulfill({contentType:"application/javascript",body:CLOUD_MANUAL_JS});
      if (url.pathname === "/assets/editor-tools.js") return route.fulfill({contentType:"application/javascript",body:EDITOR_TOOLS_JS});
      if (url.pathname === list) return route.fulfill({json:{manuals:[manual]}});
      if (url.pathname === path) return route.fulfill({json:{manual, draft:wrongVersion ? {...draft, updatedAt:"another-version"} : draft, steps, permissions:{canEdit}}});
      if (url.pathname === path + "/share-links") return route.fulfill({json:{share:null}});
      return route.fulfill({status:404,body:""});
    });
    const button = name => page.getByRole("button", {name, exact:true});
    const print = button("PDF・印刷プレビュー"), save = button("変更を保存（PDF・印刷の準備）");
    const instruction = page.getByLabel("手順 2の説明", {exact:true});
    const focused = item => item.evaluate(node => node === document.activeElement);
    const status = page.locator(".cloud-save-state");
    const openOutput = async width => {
      if (width <= 1100) await button(width <= 760 || !canEdit ? "出力" : "編集と出力").click();
    };
    await page.setViewportSize({width:1366,height:760});
    await page.goto(origin + "/manuals");
    await button(manual.title).click();
    await button("次の手順").click();
    assert.equal(await page.locator("[data-save-for-print]").isVisible(), false);
    const checkSharing = async disabled => {
      const triggers = page.locator(".manual-toolbar,.manual-mobile-actions")
        .getByRole("button", { name: "共有", exact: true, includeHidden: true });
      assert.deepEqual(await triggers.evaluateAll(buttons => buttons.map(button => button.disabled)), [disabled, disabled]);
      assert.equal(await page.locator(".sample-edit,.sample-limits").count(), 0);
    };
    for (const [width,height] of [[1366,760],[1024,768],[761,560],[844,390],[390,844],[320,568],[683,450]]) {
      const count = writes.length, version = draft.updatedAt;
      await page.setViewportSize({width,height});
      await page.emulateMedia({forcedColors:width === 320 ? "active" : "none"});
      await instruction.fill("変更した内容 " + width);
      await openOutput(width);
      assert.match(await print.innerText(), /要保存/);
      assert.match(await print.getAttribute("aria-description"), /変更をクラウドに保存/);
      assert.equal(await save.isVisible(), true);
      assert.ok(await save.evaluate(node => {
        const rect = node.getBoundingClientRect();
        return rect.height >= 44 && rect.width >= 44 && node.scrollWidth <= node.clientWidth + 1;
      }));
      assert.equal(writes.length, count, "opening output is not a save request");
      await print.focus();
      await page.keyboard.down("Enter");
      await page.keyboard.down("Enter");
      await page.keyboard.up("Enter");
      assert.equal(await focused(save), true, "an unsaved PDF action focuses the explicit save at " + width);
      assert.ok(await save.evaluate(node => {
        const r = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), "save is reachable without a second trip through the output panel at " + width);
      assert.equal(writes.length, count, "a held Enter on PDF must not save changes");
      assert.equal(await page.locator(".manual-print-preview").count(), 0);
      if (width === 390) {
        failure = 409;
        const failedSaveBox = await save.boundingBox();
        await save.click();
        const conflict = page.locator(".office-panel-result").filter({hasText:"別の編集結果"});
        await conflict.waitFor();
        assert.match(await conflict.innerText(), /このタブ.*別のタブ.*同じ手順書/);
        assert.equal(await page.locator("#cloud-message").textContent(), await conflict.textContent());
        assert.ok(await conflict.evaluate((node, box) => [0.25, 0.75].every(offset =>
          node.contains(document.elementFromPoint(box.x + box.width * offset, box.y + box.height / 2))), failedSaveBox),
        "conflict guidance occupies the old save target instead of putting an Office export under a second tap");
        await print.click();
        assert.equal(await focused(save), true);
        assert.equal(await conflict.isVisible(), true);
        assert.equal(await page.locator("#cloud-message").textContent(), await conflict.textContent());
        assert.equal(writes.length, count + 1, "a conflict cannot trigger a second write through the PDF action");
        assert.equal(writes.at(-1).expectedUpdatedAt, version, "keep the original concurrency check");
        assert.equal(await status.getAttribute("data-state"), "dirty");
        assert.equal(await page.locator(".manual-instruction textarea").inputValue(), "変更した内容 390");
        assert.equal(await save.isEnabled(), true);
        assert.equal(await page.locator(".manual-print-preview").count(), 0);
        failure = 0;
      }
      await save.scrollIntoViewIfNeeded();
      const saveBox = await save.boundingBox();
      hold = {reached:Promise.withResolvers(), release:Promise.withResolvers()};
      try {
        const before = writes.length;
        await save.press("Enter");
        await hold.reached.promise;
        assert.equal(await status.getAttribute("data-state"), "saving");
        await checkSharing(true);
        assert.equal(await save.isDisabled(), true);
        if (width === 390) {
          await print.click();
          assert.equal(await save.isVisible(), true, "PDF does not dismiss output during an explicit save");
          assert.equal(await page.locator(".manual-print-preview").count(), 0);
        }
        await save.dispatchEvent("click");
        assert.equal(writes.length, before + 1);
        assert.equal(writes.at(-1).expectedUpdatedAt, version);
        assert.equal(writes.at(-1).steps[1].instruction, "変更した内容 " + width);
      } finally { hold.release.resolve(); hold = null; }
      await page.locator('.cloud-save-state[data-state=saved]').waitFor();
      assert.equal(writes.length, count + (width === 390 ? 2 : 1));
      await checkSharing(false);
      assert.equal(await focused(print), true, "successful save returns to the PDF action at " + width);
      assert.equal(await print.evaluate(node => {
        const rect = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
      }), true, "the focused PDF button is not obscured by the sticky toolbar");
      assert.doesNotMatch(await print.innerText(), /要保存/);
      assert.equal(await save.count(), 0);
      const confirmed = page.locator(".manual-print-confirmed");
      assert.equal(await confirmed.isVisible(), true);
      if (width >= 1024) assert.equal(await confirmed.evaluate((node, box) =>
        node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)), saveBox),
      true, "a second click at the same position does not trigger an Office download");
      assert.equal(await page.locator(".cloud-step").getAttribute("data-step-key"), "step-2");
      assert.equal(await page.locator(".manual-print-preview").count(), 0);
      assert.equal(await page.evaluate(() => window.prints), 0);
      if (width === 683) {
        await print.press("Enter");
        await page.locator('.manual-print-preview[data-print-ready="true"]').waitFor();
        assert.match(await page.locator(".manual-print-document").innerText(), /変更した内容 683/);
        assert.equal(await page.evaluate(() => window.prints), 0);
        await page.keyboard.press("Escape");
      } else if (width <= 1100) await page.keyboard.press("Escape");
    }
    await page.setViewportSize({width:390,height:844});
    await instruction.fill("閉じてからも手順を維持");
    await openOutput(390);
    hold = {reached:Promise.withResolvers(), release:Promise.withResolvers()};
    try {
      await save.click();
      await hold.reached.promise;
      await page.keyboard.press("Escape");
      await page.locator(".manual-context-tools").waitFor({state:"hidden"});
    } finally { hold.release.resolve(); hold = null; }
    await page.locator('.cloud-save-state[data-state=saved]').waitFor();
    assert.equal(await page.locator(".manual-context-tools").isVisible(), false, "no late reopen after dismissal");
    assert.equal(await instruction.inputValue(), "閉じてからも手順を維持");
    await instruction.fill("保存した版が確認できない場合も残す");
    await openOutput(390);
    wrongVersion = true;
    await save.click();
    const unconfirmed = page.locator(".office-panel-result").filter({hasText:"保存結果と最新内容を確認できません"});
    await unconfirmed.waitFor();
    const attempts = writes.length;
    await print.click();
    assert.equal(await focused(save), true);
    assert.equal(await page.locator("#cloud-message").textContent(), await unconfirmed.textContent());
    assert.equal(writes.length, attempts, "PDF does not retry an unconfirmed save");
    assert.equal(await status.getAttribute("data-state"), "dirty");
    assert.equal(await page.locator(".manual-print-confirmed").isVisible(), false);
    assert.equal(await page.locator(".manual-instruction textarea").inputValue(), "保存した版が確認できない場合も残す");
    assert.equal(await page.locator(".manual-print-preview").count(), 0);
    wrongVersion = false;
    failure = 403;
    await save.click();
    await page.locator("#cloud-message").filter({hasText:"認証または権限を確認できません"}).waitFor();
    assert.equal(await page.locator(".manual-editor,.manual-print-preview").count(), 0);
    failure = 0;
    canEdit = false;
    await page.reload();
    await button(manual.title).click();
    await openOutput(390);
    assert.equal(await print.isEnabled(), true);
    assert.equal(await page.locator("[data-save-for-print]").count(), 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
