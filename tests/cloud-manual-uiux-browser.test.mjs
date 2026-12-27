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
      if(width<=1100)await page.getByRole("button",{name:width<=760?"編集":"画像・編集",exact:true}).click();
      await page.getByRole("button",{name:"取り消す",exact:true}).click();assert.equal(await active().getAttribute("data-step-key"),"step-17");assert.equal(await page.locator(".manual-step-nav li").count(),20);
      await page.getByRole("button",{name:"変更を保存",exact:true}).click();await page.waitForFunction(()=>document.querySelector(".cloud-save-state")?.textContent==="クラウドに保存済み");
      assert.equal(await active().getAttribute("data-step-key"),"step-17");assert.equal(await active().getByRole("textbox",{name:/の説明/}).inputValue(),"17番の説明を修正しました");
      await page.waitForFunction(()=>document.querySelector(".cloud-step-image")?.naturalWidth>0);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      if(width===1024){const pane=await page.locator(".manual-step-center").boundingBox();assert.ok(pane.y+pane.height>=height-1,"Tablet editing uses the full remaining viewport");}
      await page.screenshot({path:`.artifacts/uiux-20261001/screens/cloud-${width}-step17.png`,fullPage:true});
      await page.getByRole("button",{name:"画像を拡大して確認",exact:true}).click();
      await page.locator(".cloud-image-inspection img").waitFor();
      await page.getByRole("button",{name:"原寸表示",exact:true}).click();
      assert.equal(await page.locator(".cloud-inspection-stage").getAttribute("data-fit"),"false");
      await page.waitForFunction(()=>document.querySelector(".cloud-image-inspection img")?.naturalWidth===1200);
      assert.ok(await page.locator(".cloud-image-inspection img").evaluate(image=>Math.abs(image.getBoundingClientRect().width-image.naturalWidth)<1),"narrow views retain actual readable image pixels");
      await page.screenshot({path:`.artifacts/uiux-20261001/screens/cloud-${width}-image-inspection.png`});
      await page.keyboard.press("Escape");
      assert.equal(await page.getByRole("button",{name:"画像を拡大して確認",exact:true}).evaluate(node=>node===document.activeElement),true);

      const share=page.getByRole("button",{name:"共有",exact:true});await share.focus();await page.keyboard.press("Enter");await page.getByLabel("パスコード（12〜128文字）").waitFor();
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
        draft.updatedAt = "v2";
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
    await text.press("Control+s");
    await reached.promise;
    assert.equal(await page.locator(".cloud-save-state").getAttribute("data-state"), "saving");
    assert.equal(await button("共有").isDisabled(), true);
    await text.press("Control+s");
    assert.equal(writes, 1, "保存確認中に同じ操作を再送しない");
    held.resolve();
    await page.locator('.cloud-save-state[data-state="saved"]').waitFor();
    assert.equal(await current(), "step-2");
    await button("手順書一覧").click();
    await page.keyboard.press("Escape");
    assert.equal(await button("手順書一覧").evaluate(node => node === document.activeElement), true);
    await button("共有").click();
    assert.match(await page.locator(".share-summary").innerText(), /3 手順.*画像 3 枚/u);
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
  } finally { held.resolve(); await browser.close(); }
});

test("published-only manuals can print after both access checks, but a changed or missing revision blocks printing", {timeout: 60_000}, async () => {
  const origin = "https://manual.test";
  const api = "/api/workspaces/workspace-preview/manuals";
  const manual = {id: "guide", title: "公開済みの手順書", currentDraftRevisionId: null, currentPublishedRevisionId: "published"};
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
