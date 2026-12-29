import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import test from "node:test";
import { chromium, assertPracticeControl, assertPracticeSlice } from "./support/test-browser.mjs";
import { launchNativeVisibilityPage, waitForNativeVisibility } from "./support/native-visibility-browser.mjs";
import { handleShareLinkRoute } from "../apps/worker/src/share-link-router.ts";

const SHARE_TOKEN = "T".repeat(43);
const SHARE_GRANT = "G".repeat(43);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const BUSINESS_SCREEN_ONE = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540"><rect width="960" height="540" fill="#f3fbfa"/><rect x="42" y="34" width="876" height="72" rx="14" fill="#087f7a"/><text x="72" y="81" fill="white" font-family="sans-serif" font-size="30" font-weight="700">経費申請ポータル</text><rect x="72" y="150" width="816" height="76" rx="10" fill="white" stroke="#b6deda"/><text x="98" y="196" fill="#20282e" font-family="sans-serif" font-size="24">申請一覧を開く</text><rect x="72" y="258" width="390" height="190" rx="10" fill="white" stroke="#b6deda"/><text x="98" y="308" fill="#20282e" font-family="sans-serif" font-size="22" font-weight="700">今月の申請</text><text x="98" y="354" fill="#52666a" font-family="sans-serif" font-size="20">交通費  12,400円</text><text x="98" y="394" fill="#52666a" font-family="sans-serif" font-size="20">備品費   8,900円</text><rect x="500" y="258" width="388" height="190" rx="10" fill="#dff5f1"/><text x="530" y="340" fill="#087f7a" font-family="sans-serif" font-size="26" font-weight="700">新規申請</text></svg>`, "utf8");
const BUSINESS_SCREEN_TWO = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540"><rect width="960" height="540" fill="#fffaf0"/><rect x="42" y="34" width="876" height="72" rx="14" fill="#c86d3b"/><text x="72" y="81" fill="white" font-family="sans-serif" font-size="30" font-weight="700">承認待ち一覧</text><rect x="72" y="150" width="816" height="70" rx="10" fill="white" stroke="#e6c9ad"/><text x="98" y="195" fill="#20282e" font-family="sans-serif" font-size="24">対象月：2026年9月</text><rect x="72" y="252" width="816" height="54" fill="#f7eadf"/><text x="98" y="288" fill="#20282e" font-family="sans-serif" font-size="20" font-weight="700">申請者     金額      状態</text><text x="98" y="350" fill="#52666a" font-family="sans-serif" font-size="20">山田 太郎   12,400円  承認待ち</text><text x="98" y="400" fill="#52666a" font-family="sans-serif" font-size="20">佐藤 花子    8,900円  確認中</text></svg>`, "utf8");

async function sendJson(response, status, body) {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  response.end(JSON.stringify(body));
}

async function readBody(request) {
  let body = "";
  for await (const chunk of request) body += chunk;
  return body ? JSON.parse(body) : null;
}

async function serveStaticWorkerRoute(request, response) {
  const url = new URL(request.url || "/", "http://127.0.0.1");
  if (url.pathname !== "/s/" && !url.pathname.startsWith("/s/assets/")) return false;
  const brandAsset = url.pathname === "/s/assets/brand/logo.png" ? "meccha-manual-logo-mark.png" : url.pathname === "/s/assets/brand/mascot.png" ? "meccha-manual-mascot-me-clear-eyes.png" : null;
  if (brandAsset) { const bytes = await readFile(new URL(`../apps/worker/brand-assets/assets/${brandAsset}`, import.meta.url)); response.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" }); response.end(bytes); return true; }
  const workerResponse = await handleShareLinkRoute(new Request(`http://${request.headers.host}${url.pathname}${url.search}`, { method: request.method }), {});
  if (!workerResponse) return false;
  response.writeHead(workerResponse.status, Object.fromEntries(workerResponse.headers));
  response.end(Buffer.from(await workerResponse.arrayBuffer()));
  return true;
}

async function startViewerServer({ assetStatus = 200, assetStatuses = null, resolvePasscode = null, marks = null, multiImage = false, twentySteps = false, longPractice = false, manyImages = false } = {}) {
  const state = { tokens: [], grants: [], passcodes: [], assetGrants: [], contentGrants: [], assetAttempts: 0, contentStatus: 200, contentDelayMs: 0, expiresAt: "2099-01-01T00:00:00.000Z" };
  const server = createServer(async (request, response) => {
    try {
      if (await serveStaticWorkerRoute(request, response)) return;
      const url = new URL(request.url || "/", "http://127.0.0.1");
      if (url.pathname === "/s/api/resolve" && request.method === "POST") {
        const body = await readBody(request);
        state.tokens.push(request.headers["x-share-token"] || "");
        state.passcodes.push(body?.passcode || "");
        if (resolvePasscode !== null && body?.passcode !== resolvePasscode) return sendJson(response, 401, { code: "SHARE_UNAVAILABLE" });
        return sendJson(response, 200, { grant: SHARE_GRANT, expiresAt: state.expiresAt, permission: "read_only" });
      }
      if (url.pathname === "/s/api/content" && request.method === "POST") {
        state.contentGrants.push(request.headers["x-share-grant"] || "");
        if (state.contentDelayMs) await new Promise(resolve => setTimeout(resolve, state.contentDelayMs));
        if (state.contentStatus !== 200) return sendJson(response, state.contentStatus, { code: "SHARE_UNAVAILABLE" });
        if ((request.headers["x-share-grant"] || "") !== SHARE_GRANT) return sendJson(response, 401, { code: "SHARE_UNAVAILABLE" });
        if (longPractice || manyImages) return sendJson(response, 200, {
          title: "研修の手順", permission: "read_only", expiresAt: state.expiresAt,
          steps: Array.from({ length: 200 }, (_, i) => ({
            id: readerStepId(i), position: i, title: "手順 " + (i + 1), instruction: "状態を確認します。",
            ...(manyImages || i === 199 ? { assetId: manyImages ? "asset-" + (i + 1) : "asset-2", annotations: marks } : {})
          }))
        });
        return sendJson(response, 200, { title: "共有された手順書", description: "ブラウザ確認用", permission: "read_only", expiresAt: state.expiresAt, ...(multiImage?{branding:{themeColor:"#563aa3",logoId:"synthetic-logo"}}:{}), steps: twentySteps ? Array.from({ length: 20 }, (_, index) => ({ id: readerStepId(index), position: index, title: "読者確認 " + (index + 1), instruction: "合成画面の操作を確認してください。", assetId: "asset-1" })) : multiImage ? [{ id: "step-1", position: 0, title: "申請画面を開く", instruction: "　申請画面を開く  ", assetId: "asset-1", annotations: marks ?? [{id:"rectangle",type:"rectangle",x:.05,y:.3,width:.8,height:.1,color:"#a14eba",strokeWidth:4}] }, { id: "step-2", position: 1, title: "承認待ちを確認", instruction: "対象月の状態を確認", assetId: "asset-2" }, { id: "step-3", position: 2, title: "画像なしの確認", instruction: "画像なしの確認\n本文のみで説明します。\n続きの説明も残します。" }] : [{ id: "step-1", position: 0, title: "画像付き手順", instruction: "画像を確認", assetId: "asset-1" }] });
      }
      if(url.pathname==="/s/api/logos/synthetic-logo"){assert.equal(request.headers["x-share-grant"],SHARE_GRANT);response.writeHead(200,{"content-type":"image/png"});return response.end(PNG);}
      if (/^\/s\/api\/assets\/asset-[12]$/.test(url.pathname) && request.method === "GET") {
        state.assetGrants.push(request.headers["x-share-grant"] || "");
        if ((request.headers["x-share-grant"] || "") !== SHARE_GRANT) return sendJson(response, 401, { code: "SHARE_UNAVAILABLE" });
        const status = Array.isArray(assetStatuses) ? assetStatuses[Math.min(state.assetAttempts, assetStatuses.length - 1)] : assetStatus;
        state.assetAttempts += 1;
        if (status !== 200) return sendJson(response, status, { code: "SHARE_UNAVAILABLE" });
        response.writeHead(200, { "content-type": (multiImage || twentySteps) ? "image/svg+xml" : "image/png", "cache-control": "no-store" });
        return response.end((multiImage || twentySteps) ? (url.pathname.endsWith("asset-2") ? BUSINESS_SCREEN_TWO : BUSINESS_SCREEN_ONE) : PNG);
      }
      if (url.pathname === "/other") { response.writeHead(200, { "content-type": "text/html" }); return response.end("<!doctype html><title>別タブ確認</title><p>合成テスト用の別タブ</p>"); }
      response.writeHead(404).end();
    } catch (error) {
      response.writeHead(500).end(String(error));
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { baseUrl: `http://127.0.0.1:${server.address().port}`, server, state };
}

async function launchPage({ hasTouch = false, scrollbars = false } = {}) {
  const channel = process.platform === "win32" ? "chrome" : "chromium";
  const context = await chromium.launchPersistentContext("", { channel, headless: true, hasTouch,
    ...(scrollbars ? { ignoreDefaultArgs: ["--hide-scrollbars"] } : {}), viewport: { width: 1280, height: 900 } });
  return { context, page: await context.newPage() };
}

// Brave can perturb canvas readback by one RGB level per pass. Check the stroke and its
// neighboring background independently, retaining exact opacity through both canvas passes.
function assertEditedRectangle([stroke, background]) {
  for (const [label, pixel, rgb] of [["stroke", stroke, [161, 78, 186]], ["background", background, [243, 251, 250]]]) {
    assert.equal(pixel[3], 255, `shared ${label} must be opaque`);
    assert.ok(rgb.every((channel, i) => Math.abs(pixel[i] - channel) <= 2), `unexpected ${label} at the rectangle edge: ${pixel}`);
  }
}

function sampleRectangle(source) {
  const canvas = source instanceof HTMLCanvasElement ? source : document.createElement("canvas");
  if (canvas !== source) {
    canvas.width = source.naturalWidth;
    canvas.height = source.naturalHeight;
    canvas.getContext("2d").drawImage(source, 0, 0);
  }
  const ctx = canvas.getContext("2d");
  return [48, 56].map(x => [...ctx.getImageData(x, 180, 1, 1).data]);
}

test("share viewer presents readable multi-image steps on desktop and mobile", { timeout: 30_000 }, async () => {
  const { baseUrl, server, state } = await startViewerServer({ multiImage: true });
  let context;
  try {
    const launched = await launchPage(); context = launched.context; const page = launched.page;
    await page.goto(`${baseUrl}/s/#token=${SHARE_TOKEN}`);
    await page.locator("#share-passcode").fill("correct-passcode"); await page.locator("#share-submit").click();
    await page.locator("#share-content").waitFor({ state: "visible" });
    await page.waitForFunction(() => [...document.querySelectorAll("#share-content img")].filter((image) => image.naturalWidth >= 900).length === 2);
    assert.equal(await page.locator("#share-content .share-step").count(), 3);
    assert.equal(await page.getByRole("heading", { name: /手順 1：/ }).count(), 1);
    assert.equal(await page.getByRole("heading", { name: /手順 2：/ }).count(), 1);
    assert.match(await page.locator("#reader-step-1 h3").innerText(), /申請画面を開く/u);
    assert.equal(await page.locator("#reader-step-1 > p").count(), 0, "同一の操作文を見出しと本文で繰り返さない");
    assert.equal(await page.locator("#reader-step-2 > p").innerText(), "対象月の状態を確認");
    assert.equal(await page.locator("#reader-step-3 > p:not(.share-image-empty)").textContent(), "本文のみで説明します。\n続きの説明も残します。");
    assert.equal(await page.getByText("この手順には画像がありません。", { exact: true }).count(), 1);
    assert.equal(await page.locator("img[src='/s/assets/brand/logo.png']").count(), 1);
    assert.equal(await page.locator("img[src='/s/assets/brand/mascot.png']").count(), 1);
    await page.screenshot({ path: ".artifacts/experience-repair/share-viewer-desktop.png", fullPage: true });
    await mkdir(".artifacts/uiux-20261001/screens",{recursive:true});
    for(const width of [1366,1024,390]){await page.setViewportSize({width,height:width===390?844:900});await page.screenshot({path:`.artifacts/uiux-20261001/screens/reader-${width}.png`});}
    await page.waitForFunction(()=>!document.querySelector(".reader-print")?.disabled);
    assert.equal(await page.locator(".reader-team-logo").isVisible(),true);
    assertEditedRectangle(await page.locator(".share-step-image-card img").first().evaluate(sampleRectangle));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => [...document.querySelectorAll("#share-content img")].every((image) => image.getBoundingClientRect().width <= 358));
    await page.screenshot({ path: ".artifacts/experience-repair/share-viewer-mobile.png", fullPage: true });
    await page.setViewportSize({ width:320, height:680 });
    const annotated = page.locator(".share-step-image-card img").first();
    await annotated.click();
    await page.locator(".reader-zoom-actual").click();
    assert.equal(await page.locator(".reader-zoom-image").getAttribute("src"), await annotated.getAttribute("src"));
    assert.equal(await page.locator(".reader-zoom-image").evaluate(node => node.getBoundingClientRect().width), 960);
    assert.ok(await page.locator(".reader-zoom-toolbar").evaluate(node => node.scrollWidth <= node.clientWidth));
    await page.locator(".reader-zoom-close").click();
    await page.waitForFunction(() => document.activeElement === document.querySelector(".reader-image-zoom"));
    await page.evaluate(() => scrollTo(0, 0));
    await page.setViewportSize({ width: 1366, height: 1800 });
    await page.locator(".reader-next").hover();
    assert.equal(await page.locator(".reader-next").evaluate(node => getComputedStyle(node).color), "rgb(255, 255, 255)", "keep the primary label readable on hover");
    await page.locator(".reader-next").click();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.locator(".reader-current").innerText(), "2 / 3", "隣接する短い手順が同じ画面に収まっても、選んだ手順を維持する");
    await page.locator(".reader-next").click();
    assert.equal(await page.locator(".reader-current").innerText(), "3 / 3");
    assert.equal(await page.locator("#share-step-3").evaluate(element => element === document.activeElement), true);
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(".reader-current").innerText(), "3 / 3", "holding Enter must not reverse direction");
    assert.equal(state.assetAttempts, 2);
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise((resolve) => server.close(resolve)); }
});

test("shared highlights keep three digit positions and navigation apart under text spacing", { timeout: 30_000 }, async () => {
  const marks = Array.from({ length:100 }, (_, i) => ({
    id:"box-" + i, type:"rectangle", x:.1 + (i % 10) * .08, y:.1 + Math.floor(i / 10) * .08,
    width:.04, height:.045, color:"#a14eba", strokeWidth:3
  }));
  const { baseUrl, server, state } = await startViewerServer({ multiImage:true, marks });
  let context;
  try {
    const launched = await launchPage({ scrollbars:true }); context = launched.context; const page = launched.page;
    await page.setViewportSize({width:320, height:568});
    await openReader(page, baseUrl);
    const group = page.locator("#reader-step-1 .reader-spots");
    const change = group.locator(".reader-switch-spot");
    await change.evaluate(el => {
      for (let i = 0; i < 98; i++) el.click();
      for (const item of el.closest(".reader-spots").querySelectorAll("*")) {
        item.style.letterSpacing = ".12em";
        item.style.wordSpacing = ".16em";
        item.style.lineHeight = "1.5";
      }
    });
    for (const number of [99, 100, 1]) {
      assert.ok((await group.locator(".reader-spot-label").innerText()).endsWith(number + " / 100"));
      for (const width of [280, 320, 360]) {
        await page.setViewportSize({width, height:568});
        assert.ok(await group.evaluate(el => {
          const rect = node => node.getBoundingClientRect();
          const next = rect(el.querySelector(".reader-switch-spot"));
          const crop = rect(el.querySelector(".reader-crop"));
          const range = document.createRange();
          range.selectNodeContents(el.querySelector(".reader-spot-label"));
          return next.height >= 44 && next.width >= 44 && next.right <= innerWidth &&
            crop.width >= 145 && crop.top >= next.bottom && el.scrollWidth <= el.clientWidth + 1 &&
            [...range.getClientRects()].every(r => r.right <= next.left || r.top >= next.bottom || r.bottom <= next.top);
        }), "注目箇所と移動先の間隔を保つ " + width + "px " + number);
      }
      await change.press("Enter");
    }
    assert.equal(state.assetAttempts, 2);
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});
test("a short viewport starts at step one and prints only the ready edition with its heading", { timeout: 30_000 }, async () => {
  const { baseUrl, server, state } = await startViewerServer({ multiImage: true });
  let context;
  try {
    const launched = await launchPage(); context = launched.context; const page = launched.page;
    await page.setViewportSize({ width: 568, height: 320 });
    const name = "研修用 <確認> 「予約」を編集する";
    await page.route("**/s/api/content", async route => {
      const response = await route.fetch();
      const data = await response.json();
      await route.fulfill({ response, json: { ...data, title: name, description: "予約の更新前に内容を照合します。".repeat(8) } });
    });
    await page.route("**/s/api/assets/asset-2", route => route.fulfill({
      contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="300"><rect width="1000" height="300" fill="teal"/></svg>'
    }));
    await page.goto(`${baseUrl}/s/#token=${SHARE_TOKEN}`);
    const printed = page.locator(".reader-print-heading");
    assert.equal(await printed.count(), 0);
    await page.locator("#share-passcode").fill("correct-passcode");
    await page.locator("#share-submit").click();
    await page.locator("#share-content[data-print-ready=true]").waitFor();
    const next = page.locator(".reader-next");
    const first = page.locator("#share-step-1");
    assert.equal(await printed.isVisible(), false);
    assert.equal(await next.textContent(), "手順1へ");
    await next.focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.activeElement === document.querySelector("#share-step-1"));
    assert.equal(await page.locator(".reader-current").innerText(), "1 / 3");
    assert.equal(await next.textContent(), "次の手順");
    assert.equal(await first.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return rect.top >= document.querySelector(".reader-dock").getBoundingClientRect().bottom && rect.bottom < innerHeight;
    }), true);
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(".reader-current").innerText(), "1 / 3");
    await next.click();
    assert.equal(await page.locator(".reader-current").innerText(), "2 / 3");
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.waitForFunction(() => {
      const frame = document.querySelector("#reader-step-2 .reader-image-frame");
      return Math.abs(frame.clientWidth / frame.clientHeight - 10 / 3) < 0.03;
    });
    await page.emulateMedia({ media: "print" });
    assert.equal(await printed.isVisible(), true);
    for (const node of await page.locator(".reader-print-heading, .reader-document h2, .share-step h3, .share-step p").all()) {
      assert.match(await node.evaluate(el => getComputedStyle(el).fontFamily), /^"?BIZ UDPGothic/u, "use the Japanese print font for headings and instructions");
    }
    assert.equal(await printed.getAttribute("data-heading"), name);
    assert.deepEqual(await printed.evaluate(el => {
      const style = getComputedStyle(el), sheet = getComputedStyle(el.parentElement);
      return [style.position, style.top, sheet.boxDecorationBreak, parseFloat(sheet.paddingTop) > el.offsetHeight];
    }), ["fixed", "0px", "clone", true], "reserve space on every printed page, including the last");
    assert.equal(await next.isVisible(), false);
    assert.equal(state.contentGrants.length, 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});

test("a short screen can reach each loaded picture without advancing or starting practice", { timeout: 30_000 }, async () => {
  const { baseUrl, server, state } = await startViewerServer({ multiImage: true });
  let context;
  try {
    const launched = await launchPage({ hasTouch: true }); context = launched.context; const page = launched.page;
    await page.route("**/s/api/content", async route => {
      const response = await route.fetch();
      const data = await response.json();
      // Keep the image off screen even when a host uses narrow fallback glyphs.
      for (const step of data.steps) step.instruction = Array(20).fill("表示された予約の内容を確認します。").join("\n");
      await route.fulfill({ response, json: data });
    });
    await page.setViewportSize({ width: 320, height: 568 });
    await openReader(page, baseUrl);
    await page.locator("#share-content[data-print-ready=true]").waitFor();
    const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const jump = page.locator(".reader-picture-jump");
    const current = page.locator(".reader-current");
    for (const [number, selector, width, height] of [[1, ".reader-spot", 320, 568], [2, ".reader-image-zoom", 568, 320]]) {
      await page.setViewportSize({ width, height });
      await chooseStep(page, number);
      const target = page.locator("#reader-step-" + number + " " + selector);
      await jump.waitFor({ timeout: 4000 });
      assert.equal(await jump.innerText(), "手順" + number + "の画像へ");
      assert.equal(await jump.evaluate(el => getComputedStyle(el).transform), "none", "motion must not shift the touch target");
      assert.ok(await jump.evaluate(el => {
        const r = el.getBoundingClientRect(), menu = document.querySelector(".reader-toc summary").getBoundingClientRect();
        return r.left >= menu.right && r.width >= 44 && r.height >= 44 && r.right <= innerWidth &&
          el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }));
      assert.ok(await target.evaluate(el => el.getBoundingClientRect().top >= innerHeight));
      if (number === 1) {
        await target.evaluate(el => {
          if (el.getBoundingClientRect().height < 48) throw new Error("expected a close-up with a label");
          scrollBy(0, el.getBoundingClientRect().top - innerHeight + 45);
        });
        await settle();
        assert.ok(await jump.isVisible(), "a cropped close-up still needs a shortcut");
      }
      if (number === 1) await jump.press("Enter");
      else await jump.tap({ timeout: 5000 });
      await jump.waitFor({ state: "hidden", timeout: 4000 });
      await page.setViewportSize({ width: width + 8, height });
      await settle();
      assert.equal(await jump.isVisible(), false, "the revealed control no longer needs a shortcut");
      assert.ok(await target.evaluate(el => {
        const r = el.getBoundingClientRect(), toolbar = document.querySelector(".reader-dock");
        return document.activeElement === el && r.bottom <= innerHeight && r.top >= toolbar.getBoundingClientRect().bottom;
      }), "画像の操作にフォーカスし、固定メニューと重ならない");
      assert.equal(await current.innerText(), number + " / 3");
      assert.equal(await page.locator("dialog[open]").count(), 0);
    }
    await page.locator(".reader-next").click();
    assert.equal(await current.innerText(), "3 / 3");
    assert.equal(await jump.isVisible(), false);
    assert.equal(state.assetAttempts, 2);
    assert.equal(state.contentGrants.length, 1);
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});

test("shared highlights magnify only the painted output, follow the selected frame, and disappear on suspension", { timeout: 30_000 }, async () => {
  const marks = [
    { id: "right", type: "rectangle", x: .885, y: .79, width: .10, height: .12, color: "#bb2255", strokeWidth: 4 },
    { id: "left", type: "rectangle", x: .02, y: .12, width: .16, height: .11, color: "#bb2255", strokeWidth: 4 }
  ];
  const { baseUrl, server, state } = await startViewerServer({ multiImage: true, marks });
  let context;
  try {
    const launched = await launchPage({ scrollbars: true }); context = launched.context; const page = launched.page;
    await page.setViewportSize({ width: 320, height: 680 });
    await page.goto(`${baseUrl}/s/#token=${SHARE_TOKEN}`);
    assert.equal(await page.locator(".reader-spots").count(), 0);
    await page.locator("#share-passcode").fill("correct-passcode");
    await page.locator("#share-submit").click();
    await page.waitForFunction(() => document.querySelector(".reader-print")?.disabled === false);
    assert.equal(await page.locator(".reader-spots").count(), 1, "only steps with usable rectangles");
    const crop = page.locator(".reader-crop"), spot = page.locator(".reader-spot");
    const painted = await page.locator("#reader-step-1 .reader-image-frame img").getAttribute("src");
    assert.ok(painted.startsWith("blob:"));
    assert.ok(await crop.evaluate((node, url) => getComputedStyle(node).backgroundImage.includes(url), painted));
    assert.ok(await crop.evaluate(node => node.clientWidth >= 160 && node.clientHeight >= 70));
    assert.match(await spot.innerText(), /1\s*\/\s*2/u);
    assert.match(await spot.innerText(), /注目箇所/);
    assert.equal(await spot.getAttribute("aria-haspopup"), "dialog");
    assert.equal(await page.locator("#reader-step-1 .reader-image-zoom").innerText(), "画像全体を拡大");
    const pointInView = point => page.locator(".reader-image-stage").evaluate((stage, p) => {
      const bounds = stage.getBoundingClientRect(), image = stage.querySelector("img").getBoundingClientRect();
      const x = image.left + (p.x + p.width / 2) * image.width - bounds.left;
      const y = image.top + (p.y + p.height / 2) * image.height - bounds.top;
      return x > 0 && x < stage.clientWidth && y > 0 && y < stage.clientHeight;
    }, point);
    await spot.focus(); await page.keyboard.press("Enter");
    assert.equal(await page.locator(".reader-zoom-image").getAttribute("src"), painted);
    assert.equal(await page.locator(".reader-image-stage").getAttribute("data-zoom"), "spot");
    assert.equal(await pointInView(marks[0]), true);
    await page.locator(".reader-zoom-fit").click();
    const fitted = await page.locator(".reader-zoom-image").boundingBox();
    await page.mouse.click(fitted.x + .74 * fitted.width, fitted.y + .48 * fitted.height);
    assert.equal(await page.locator(".reader-image-stage").getAttribute("data-zoom"), "actual");
    assert.ok(await page.locator(".reader-image-stage").evaluate(el =>
      Math.abs((el.scrollLeft + el.clientWidth / 2) / el.scrollWidth - .74) < .02));
    assert.equal(await page.locator(".reader-zoom-image").getAttribute("src"), painted);
    await page.locator(".reader-zoom-spot").click();
    for (const mode of ["double", "actual"]) {
      await page.locator(".reader-zoom-" + mode).click();
      assert.equal(await pointInView(marks[0]), true, "200% and actual must not reset to top left");
    }
    await page.locator(".reader-zoom-more").click();
    assert.equal(await pointInView(marks[1]), true);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.ok(await page.locator(".reader-image-stage").evaluate(el => el.clientHeight >= 150));
    assert.equal(await pointInView(marks[1]), true);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement === document.querySelector(".reader-spot"));
    assert.match(await spot.innerText(), /2\s*\/\s*2/u);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "最初の箇所 1/2（手順 1）", exact: true }).click();
    assert.equal(await page.getByRole("button", { name: "次の箇所 2/2（手順 1）", exact: true }).innerText(), "次の箇所 2/2");
    await page.setViewportSize({ width: 320, height: 568 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const change = page.locator(".reader-switch-spot");
    await change.evaluate(el => {
      el.focus({ preventScroll: true });
      window.scrollBy({ top: el.getBoundingClientRect().bottom - innerHeight + 8, behavior: "instant" });
    });
    assert.ok(await crop.evaluate(el => el.getBoundingClientRect().bottom > innerHeight), "切替ボタンだけが見える位置");
    for (const key of ["Enter", "Space"]) {
      await page.keyboard.press(key);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.ok(await change.evaluate(el => {
        const bottom = el.closest(".reader-spots").querySelector(".reader-crop").getBoundingClientRect().bottom;
        const top = document.querySelector(".reader-dock").getBoundingClientRect().bottom;
        return el === document.activeElement && el.getBoundingClientRect().top >= top && bottom <= innerHeight;
      }), "切替後はボタンにフォーカスを残し、固定メニューの下に拡大図まで収める");
    }
    for (const width of [280, 320]) {
      await page.setViewportSize({width, height:568});
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const spaced = await page.evaluate(() => {
        const previous = scrollY;
        scrollTo({ top:document.documentElement.scrollHeight, behavior:"instant" });
        const menu = document.querySelector(".reader-toc summary");
        const label = document.querySelector(".reader-spot-label");
        const dock = document.querySelector(".reader-dock");
        menu.style.lineHeight = "1.5";
        label.style.letterSpacing = ".12em";
        label.style.wordSpacing = ".16em";
        const text = document.createRange();
        text.selectNodeContents(label);
        const last = Math.max(...Array.from(text.getClientRects(), rect => rect.bottom));
        const digits = document.createRange();
        const leaf = label.lastChild;
        const start = leaf.textContent.indexOf("1 / 2");
        digits.setStart(leaf, start);
        digits.setEnd(leaf, leaf.length);
        const result = {
          menu: menu.offsetHeight, gap: dock.getBoundingClientRect().top - menu.getBoundingClientRect().bottom,
          singleRow: digits.getBoundingClientRect().height <= parseFloat(getComputedStyle(label).lineHeight) + 1,
          contained: last <= label.getBoundingClientRect().bottom + 1
        };
        menu.style.lineHeight = label.style.letterSpacing = label.style.wordSpacing = "";
        scrollTo({ top:previous, behavior:"instant" });
        return result;
      });
      assert.ok(spaced.menu >= 44 && Math.abs(spaced.gap) <= 1, "文字間隔を広げても固定操作の間に本文を出さない " + JSON.stringify(spaced));
      assert.ok(spaced.singleRow && spaced.contained, "番号の途中で改行しない " + JSON.stringify(spaced));
    }
    await page.setViewportSize({ width: 844, height: 390 });
    // Width changes re-anchor the current step. Take both positions on the
    // same frame so the reader cannot scroll between the two measurements.
    const landscape = await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
      const heading = document.querySelector("#share-step-1").getBoundingClientRect();
      const frame = document.querySelector("#reader-step-1 .reader-image-frame").getBoundingClientRect();
      resolve({ gap: frame.left - heading.right, offset: Math.abs(heading.top - frame.top) });
    }))));
    assert.ok(landscape.gap >= 0 && landscape.offset <= 4, "keep the instruction alongside the image in landscape " + JSON.stringify(landscape));
    await page.setViewportSize({ width: 390, height: 844 });
    assert.match(await spot.innerText(), /1\s*\/\s*2/u);
    await page.setViewportSize({ width: 1366, height: 830 });
    const pair = page.locator("#reader-step-1 .reader-pair");
    await pair.waitFor();
    const previews = pair.getByRole("button");
    assert.equal(await previews.count(), 2);
    assert.ok(await pair.evaluate((el, url) => {
      const original = el.closest(".share-step-image-card").querySelector(".reader-image-frame img").getBoundingClientRect();
      const frames = [...el.querySelectorAll(".reader-crop")];
      return frames.length === 2 && frames.every(crop => {
        const b = crop.getBoundingClientRect();
        return getComputedStyle(crop).backgroundImage.includes(url) && b.width >= 130 && b.height >= 100 &&
          b.right <= original.left && original.width > 300 && original.height > 100;
      }) && frames[1].getBoundingClientRect().top >= frames[0].getBoundingClientRect().bottom;
    }, painted), "配布版の2か所を上下に並べ、同じ加工済み画像の右側に全体表示を置く");
    // Move to the neighboring preview after native focus restoration but
    // before the queued close event. Enter must open the new choice.
    await previews.nth(0).press("Enter");
    assert.ok(await pointInView(marks[0]));
    const retained = await previews.nth(1).evaluate(next => {
      const dialog = document.querySelector(".reader-image-dialog");
      const done = new Promise(resolve => {
        dialog.addEventListener("close", () => resolve(document.activeElement === next), { once: true });
      });
      dialog.close();
      next.focus({ preventScroll: true });
      return done;
    });
    assert.ok(retained, "the close event must not steal focus from the next preview");
    await page.keyboard.press("Enter");
    assert.ok(await pointInView(marks[1]), "Enter opens the newly focused second preview");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.body.classList.contains("reader-zoom-open"));
    // A dialog can close after the media query has changed but before the
    // new button labels and roles are painted by the change listener.
    await page.waitForFunction(() => !document.body.classList.contains("reader-zoom-open"));
    await previews.nth(1).press("Enter");
    const retainedWhileRotating = await previews.nth(1).evaluate(async second => {
      const dialog = document.querySelector(".reader-image-dialog");
      const prototype = MediaQueryList.prototype;
      const original = Object.getOwnPropertyDescriptor(prototype, "matches");
      const closed = new Promise(resolve => dialog.addEventListener("close", resolve, { once: true }));
      try {
        Object.defineProperty(prototype, "matches", {
          configurable: true,
          get() { return this.media.includes("1180px") ? false : original.get.call(this); }
        });
        dialog.close();
        await closed;
        return document.activeElement === second;
      } finally {
        Object.defineProperty(prototype, "matches", original);
      }
    });
    assert.ok(retainedWhileRotating, "the second preview remains focused until the narrow layout is rendered");
    for (const index of [1, 0, 1]) {
      const button = previews.nth(index);
      await button.press("Enter");
      assert.equal(await pointInView(marks[index]), true);
      assert.equal(await page.locator(".reader-zoom-more").innerText(), index ? "最初の箇所へ" : "次の箇所へ");
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => document.activeElement?.closest(".reader-pair") !== null);
      assert.ok(await button.evaluate(el => document.activeElement === el));
    }
    await page.setViewportSize({width:390, height:844});
    await pair.waitFor({ state:"detached" });
    assert.match(await spot.innerText(), /2\s*\/\s*2/u);
    assert.equal(await change.getAttribute("aria-haspopup"), null);
    assert.equal(await change.innerText(), "最初の箇所 1/2");
    const focused = async locator => locator.evaluate(el => {
      const b = el.getBoundingClientRect();
      return el === document.activeElement && b.top >= 0 && b.bottom <= innerHeight &&
        [b.top + 4, b.bottom - 4].every(y => el.contains(document.elementFromPoint(b.left + b.width / 2, y)));
    });
    const settled = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    await settled();
    assert.ok(await focused(spot), "2番目から狭くしても切替ではなく同じ箇所を再度開ける");
    await page.setViewportSize({width:1366, height:830});
    await pair.waitFor();
    await settled();
    assert.ok(await focused(change), "狭い表示で選んだ2番目の拡大図に戻る");
    await page.keyboard.press("Enter");
    assert.equal(await pointInView(marks[1]), true);
    await page.setViewportSize({width:390,height:844});
    await pair.waitFor({state:"detached"});
    await page.keyboard.press("Escape");
    await settled();
    assert.ok(await focused(spot), "拡大中に向きを変えて閉じても同じ箇所に戻る");
    await page.keyboard.press("Enter");
    assert.equal(await pointInView(marks[1]), true);
    await page.setViewportSize({width:1366,height:830});
    await pair.waitFor();
    await page.keyboard.press("Escape");
    await settled();
    assert.ok(await focused(change), "表示形式をまたいでも練習開始や画像全体へフォーカスを移さない");
    // A keyboard user may move focus to a different preview without opening it.
    for (const [key, index] of [["Shift+Tab", 0], ["Tab", 1]]) {
      await page.keyboard.press(key);
      assert.ok(await previews.nth(index).evaluate(el => el === document.activeElement));
      await page.setViewportSize({width:390, height:844});
      await pair.waitFor({state:"detached"});
      await settled();
      assert.ok(await focused(spot));
      await page.keyboard.press("Enter");
      assert.ok(await pointInView(marks[index]), "画面が狭まる直前に選んだほうの箇所を開く");
      await page.keyboard.press("Escape");
      await settled();
      await page.setViewportSize({width:1366, height:830});
      await pair.waitFor();
      await settled();
      assert.ok(await focused(previews.nth(index)));
    }
    assert.equal(state.assetAttempts, 2, "only the two initial grant-authorized images");
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator(".reader-spots").isVisible(), false);
    assert.equal(await page.locator("#reader-step-1 .reader-image-frame img").isVisible(), true);
    await page.emulateMedia({ media: "screen", reducedMotion: "reduce" });
    await spot.click();
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
    assert.equal(await page.locator(".reader-spots, .reader-image-dialog, #share-content img").count(), 0);
    await page.setViewportSize({width:390,height:844});
    await settled();
    await page.setViewportSize({width:1366,height:830});
    await settled();
    assert.equal(await page.locator(".reader-spots, .reader-pair, .reader-crop, #share-content img").count(), 0);
    state.contentStatus = 401;
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await page.waitForFunction(() => document.querySelector("#share-content").dataset.accessState === "unavailable");
    for (const width of [390, 1366]) {
      await page.setViewportSize({width, height:830});
      await settled();
      assert.equal(await page.locator(".reader-spots, .reader-crop, .reader-image-dialog, #share-content img").count(), 0);
    }
    assert.equal(state.assetAttempts, 2, "再確認で停止済みと分かった画像を取り直さない");
    assert.ok(!await page.evaluate(() => document.body.classList.contains("reader-zoom-open")));
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise((resolve) => server.close(resolve)); }
});
test("the outline has one Tab stop, keeps the chosen heading on rotation and leaves the practice controls in reach", { timeout: 35_000 }, async () => {
  const { baseUrl, server } = await startViewerServer({ twentySteps: true, resolvePasscode: "correct-passcode" });
  let context;
  try {
    const launched = await launchPage(); context = launched.context; const page = launched.page;
    await page.setViewportSize({ width: 1024, height: 640 });
    await openReader(page, baseUrl);
    await page.locator(".reader-print:enabled").waitFor();
    const links = page.locator(".reader-toc a");
    const focused = locator => locator.evaluate(node => node === document.activeElement);
    const current = page.locator(".reader-toc a[aria-current=step]");
    const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))));
    assert.equal(await page.locator('.reader-toc a[tabindex="0"]').count(), 1);
    await links.first().focus();
    await page.keyboard.press("End");
    assert.ok(await focused(links.last()));
    assert.ok(await links.last().evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
    assert.match(await current.getAttribute("aria-label"), /手順 1：/);
    await page.keyboard.press("Tab");
    assert.ok(await focused(page.locator(".reader-return")));
    await page.keyboard.press("Shift+Tab");
    assert.ok(await focused(links.first()));
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowUp");
    assert.ok(await focused(links.nth(1)));
    await page.setViewportSize({ width: 390, height: 844 });
    await settle();
    const summary = page.locator(".reader-toc summary");
    assert.ok(await focused(summary));
    await page.setViewportSize({ width: 1024, height: 640 });
    await settle();
    assert.ok(await focused(links.first()));
    await page.keyboard.press("End");
    for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    for (const [width, height] of [[390,844],[844,390],[390,844],[320,568],[1024,640]]) {
      await page.setViewportSize({ width, height });
      await settle();
      const heading = page.locator("#share-step-17");
      assert.equal(await current.getAttribute("href"), "#reader-step-17");
      assert.ok(await focused(heading));
      assert.ok(await heading.evaluate(node => {
        const box = node.getBoundingClientRect();
        return box.top >= document.querySelector(".reader-navigation").getBoundingClientRect().bottom + 8 && box.bottom < innerHeight;
      }), "heading visible at " + width);
    }
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});

test("200 pending images prioritize the chosen step, with status and recovery beside it", { timeout: 45000 }, async () => {
  const marks = [{ id: "field", type: "rectangle", x: .1, y: .2, width: .25, height: .1, color: "#a14eba", strokeWidth: 3 }];
  const { baseUrl, server } = await startViewerServer({ manyImages: true, marks });
  const held = Promise.withResolvers(), first = Promise.withResolvers(), missing = Promise.withResolvers();
  const started = [], wave = Promise.withResolvers();
  let context;
  try {
    const launched = await launchPage(); context = launched.context; const page = launched.page;
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() => {
      const decode = HTMLImageElement.prototype.decode;
      const paint = Promise.withResolvers();
      window.decodes = 0;
      window.allowPaint = paint.resolve;
      HTMLImageElement.prototype.decode = async function () {
        if (this.src.startsWith("blob:")) {
          window.decodes++;
          await paint.promise;
        }
        return decode.call(this);
      };
    });
    await page.route(baseUrl + "/s/api/assets/**", async route => {
      const n = Number(route.request().url().split("asset-").at(-1));
      const retry = started.includes(n);
      started.push(n);
      if (started.length === 8) wave.resolve();
      if (n === 1) await first.promise;
      else if (n === 3 && !retry) {
        await missing.promise;
        return route.fulfill({ status: 503, json: { code: "ASSET_UNAVAILABLE" } });
      } else if (n !== 170 && n !== 9) await held.promise;
      return route.fulfill({ status: 200, contentType: "image/svg+xml", body:
        '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="135"><rect width="240" height="135" fill="white"/></svg>' });
    });
    await openReader(page, baseUrl);
    await wave.promise;
    await chooseStep(page, 170);
    assert.equal(started.length, 8);
    first.resolve();
    await page.waitForFunction(() => window.decodes >= 3, null, { timeout: 7000 });
    assert.deepEqual(started.slice(8), [170, 9], "overlap two transfers, prioritize the chosen step and also advance the oldest image");
    assert.equal(await page.locator(".reader-practice").isDisabled(), true);
    assert.equal(await page.locator(".reader-print").isDisabled(), true);
    await page.evaluate(() => window.allowPaint());
    await page.locator("#reader-step-170 .reader-image-frame img").waitFor();
    const note = page.locator(".reader-print-note");
    const onScreen = el => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    };
    held.resolve();
    await page.locator(".reader-remaining").filter({ hasText: "あと1件" }).waitFor();
    assert.ok(await note.evaluate(onScreen));
    assert.match(await note.innerText(), /読み込んでいます/);
    assert.equal(await page.locator(".reader-practice").isDisabled(), true);
    missing.resolve();
    const jump = page.locator(".reader-find-image");
    await jump.waitFor();
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    assert.ok(await jump.evaluate(onScreen));
    assert.match(await note.innerText(), /手順 3/);
    assert.equal(await page.locator(".reader-current").innerText(), "170 / 200");
    assert.ok(await page.locator("#share-step-170").evaluate(onScreen));
    assert.equal(await page.locator(".reader-print").isDisabled(), true);
    await jump.press("Enter");
    const retry = page.locator("#reader-step-3 .share-image-retry:focus");
    assert.ok(await retry.evaluate(onScreen));
    const bookmark = () => page.evaluate(key => localStorage.getItem(key), "meccha.reader.position:" + readerStepId(0));
    assert.equal(await bookmark(), "169");
    await page.setViewportSize({ width: 480, height: 320 });
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    assert.ok(await retry.evaluate(onScreen));
    await retry.press("Enter");
    await page.locator(".reader-practice:enabled").waitFor();
    await page.locator(".reader-print:enabled").waitFor();
    assert.equal(await note.isVisible(), false);
    assert.equal(await page.locator(".reader-current").innerText(), "3 / 200");
    const back = page.getByRole("button", { name: "読んでいた手順 170 に戻る" });
    assert.ok(await back.evaluate(onScreen));
    assert.equal(await back.evaluate(el => el === document.activeElement), true);
    assert.equal(await bookmark(), "169", "recovering a picture must not overwrite the reading position");
    await back.press("Enter");
    assert.equal(await page.locator("#share-step-170:focus").count(), 1);
    assert.ok(await page.locator("#share-step-170").evaluate(onScreen));
    assert.equal(await page.locator(".reader-current").innerText(), "170 / 200");
    assert.equal(await back.count(), 0);
    assert.equal(started.length, 201);
    assert.equal(new Set(started).size, 200);
  } finally {
    first.resolve(); missing.resolve(); held.resolve();
    await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve));
  }
});

test("the paused toolbar fits 200 steps in one row on a small phone", { timeout: 30000 }, async () => {
  const marks = [{ id: "state", type: "rectangle", x: .05, y: .2, width: .2, height: .1, color: "#a14eba", strokeWidth: 4 }];
  const { baseUrl, server } = await startViewerServer({ multiImage: true, longPractice: true, marks });
  let context;
  try {
    const launched = await launchPage(); context = launched.context; const page = launched.page;
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 320, height: 568 });
    await openReader(page, baseUrl);
    await page.locator(".reader-practice:enabled").click();
    await page.locator(".practice-next").evaluate(el => { for (let i = 0; i < 199; i++) el.click(); });
    await page.locator(".reader-target").waitFor();
    await page.locator(".practice-close").click();
    await page.locator('.reader-practice[data-paused="手順200"]').waitFor();
    assert.match(await page.locator(".reader-current").innerText(), /200 \/ 200/);
    const assertToolbar = async (width, gutter = 0) => {
      await page.setViewportSize({ width, height: 568 });
      const boxes = await page.locator(".reader-navigation button").evaluateAll(nodes =>
        nodes.map(el => ({ ...el.getBoundingClientRect().toJSON(), overflow: el.scrollWidth - el.clientWidth })));
      assert.equal(boxes.length, 5);
      assert.ok(boxes.every(b => b.left >= 0 && b.right <= width - gutter && b.width >= 44 && b.height >= 44 &&
        b.overflow <= 1 && Math.abs(b.y + b.height / 2 - boxes[0].y - boxes[0].height / 2) < 2),
        "one row at " + width + " with " + gutter + "px gutter: " + JSON.stringify(boxes));
    };
    for (const width of [320, 340, 360, 381, 390, 480, 481, 761, 844, 1024, 1025]) await assertToolbar(width);
    // Reproduce a classic scrollbar and wider glyphs even with overlay scrollbars.
    await page.evaluate(() => {
      document.body.style.borderRight = "17px solid transparent";
      document.documentElement.style.fontFamily = "monospace";
      for (const button of document.querySelectorAll(".reader-navigation button")) button.style.letterSpacing = "1px";
    });
    for (const width of [320, 351, 390, 420, 481, 641, 1025]) await assertToolbar(width, 17);
    await page.setViewportSize({ width: 320, height: 568 });
    const back = page.locator(".reader-return");
    assert.match(await back.evaluate(el => getComputedStyle(el, "::after").content), /先頭/);
    assert.match(await back.getAttribute("aria-label"), /この手順の先頭/);
    await back.press("Enter");
    assert.ok(await page.locator("#share-step-200").evaluate(el => el === document.activeElement));
    assert.equal(await page.locator(".reader-practice").getAttribute("data-paused"), "手順200");
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});

test("shared practice is optional, operates on painted pixels only and resets with the grant", { timeout: 35_000 }, async () => {
  const marks = [
    { id: "name", type: "rectangle", x: .05, y: .30, width: .2, height: .1, color: "#a14eba", strokeWidth: 4 },
    { id: "send", type: "rectangle", x: .82, y: .75, width: .16, height: .12, color: "#bb2255", strokeWidth: 4 }
  ];
  const { baseUrl, server, state } = await startViewerServer({ multiImage: true, marks });
  let context;
  try {
    const launched = await launchPage(); context = launched.context; const page = launched.page;
    await page.setViewportSize({ width: 320, height: 680 });
    await page.goto(`${baseUrl}/s/#token=${SHARE_TOKEN}`);
    const launch = page.locator(".reader-practice"), exercise = page.locator(".shared-practice");
    assert.equal(await launch.count(), 0);
    await page.locator("#share-passcode").fill("correct-passcode");
    await page.locator("#share-submit").click();
    await page.waitForFunction(() => document.querySelector(".reader-print")?.disabled === false);
    assert.equal(await launch.count(), 1, "offer practice when the approved images have targets");
    const notice = page.locator("#reader-practice-note");
    const practiceDescription = () => launch.evaluate(el => el.getAttribute("aria-describedby").split(" ").map(id => document.getElementById(id).textContent).join(" "));
    assert.match(await practiceDescription(), /手順1から.*タブを離れると練習は最初から/u);
    assert.match(await notice.innerText(), /タブを離れると練習は最初から/);
    assert.equal(await exercise.count(), 0);
    const before = await page.evaluate(() => [localStorage.length, sessionStorage.length, location.href]);
    const requests = []; page.on("request", request => { if (request.url().startsWith("http")) requests.push(request.resourceType()); });
    const target = exercise.locator(".reader-target"), next = exercise.locator(".practice-next");
    await chooseStep(page, 2);
    const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const article = () => page.locator(".reader-document").evaluate(el => [el.clientWidth, scrollY]);
    await settle();
    const chosen = await article();
    await launch.click();
    await settle();
    assert.deepEqual(await article(), chosen, "scroll locking must not resize the article or move its bookmark");
    await page.keyboard.press("Escape");
    await settle();
    assert.deepEqual(await article(), chosen);
    assert.equal(await page.locator(".reader-current").innerText(), "2 / 3", "closing without any practice keeps the article position");
    await chooseStep(page, 1);
    await launch.click();
    assert.match(await exercise.innerText(), /実際の画面.*変更/);
    assert.match(await exercise.innerText(), /選択肢は開きません/);
    assert.match(await exercise.innerText(), /タブを離れると練習はリセット/);
    assert.equal(await target.count(), 1);
    await target.hover();
    await target.evaluate(node => Promise.all(node.getAnimations().map(a => a.finished)));
    assert.equal(await target.evaluate(node => getComputedStyle(node).backgroundColor), "rgba(0, 0, 0, 0)", "hover must not cover the operation");
    assertEditedRectangle(await exercise.locator(".practice-picture canvas").evaluate(sampleRectangle));
    const tap = await target.boundingBox();
    assert.ok(tap.width >= 44 && tap.height >= 44);
    await target.focus(); await page.keyboard.press("Enter");
    assert.match(await exercise.locator(".practice-count").innerText(), /1\s*\/\s*2/u);
    assert.equal(await target.evaluate(e => e === document.activeElement), true);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement === document.querySelector(".reader-practice"));
    assert.equal(await exercise.count(), 0);
    assert.equal(await launch.innerText(), "練習を再開");
    assert.equal(await launch.getAttribute("data-paused"), "手順1");
    assert.equal(await launch.evaluate(el => getComputedStyle(el, "::after").content), '"手順1"');
    assert.match(await practiceDescription(), /手順1に戻ります。残り1か所.*タブを離れると練習は最初から/u);
    await launch.click();
    assert.match(await exercise.locator(".practice-count").innerText(), /1\s*\/\s*2/u);
    await next.click();
    assert.match(await exercise.innerText(), /承認待ちを確認/);
    assert.equal(await target.count(), 0, "no invented mark for an unannotated image");
    await exercise.locator(".practice-close").click();
    assert.equal(await page.locator(".reader-current").innerText(), "2 / 3");
    assert.match(await practiceDescription(), /手順2に戻ります。残り1か所/u);
    assert.ok(await page.locator("#share-step-2").evaluate(el =>
      el.getBoundingClientRect().top >= document.querySelector(".reader-navigation").getBoundingClientRect().bottom));
    for (const [width, height] of [[1024,640],[390,844],[844,390],[320,680]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => Array.from(document.querySelectorAll(".reader-navigation button")).every(control => {
        const r = control.getBoundingClientRect();
        return r.x >= 0 && r.right <= innerWidth && r.width >= 44 && r.height >= 44 &&
          control.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }));
    }
    await launch.press("Enter");
    assert.match(await exercise.locator(".practice-position").innerText(), /2\s*\/\s*3/);
    assert.match(await exercise.locator(".practice-count").innerText(), /1\s*\/\s*2/);
    await next.click();
    assert.match(await exercise.innerText(), /本文のみで説明/);
    assert.equal(await exercise.locator(".practice-picture").isVisible(), false);
    assert.equal(await next.innerText(), "結果を見る", "a text-only last step has no frame to skip");
    await next.click();
    assert.match(await exercise.innerText(), /まだ押していない/);
    assert.match(await exercise.locator(".practice-pending").innerText(), /次は手順1から[\s\S]*申請画面を開く/);
    assert.equal(await exercise.locator(".practice-read").isVisible(), false);
    assert.equal(await exercise.locator(".practice-review").isVisible(), false);
    assert.deepEqual(await exercise.evaluate(dialog => {
      dialog.querySelector(".practice-close").click();
      return [dialog.isConnected, document.body.classList.contains("reader-practice-open"), document.querySelector(".reader-practice").textContent];
    }), [false, false, "練習を再開"], "finish cleanup before the reader can be reopened");
    assert.equal(await launch.getAttribute("data-paused"), "練習結果");
    await page.waitForFunction(() => document.activeElement === document.querySelector(".reader-practice"));
    await launch.click();
    assert.match(await exercise.innerText(), /まだ押していない/);
    await exercise.locator(".practice-resume").click();
    await assertPracticeControl(exercise.locator(".practice-detail"));
    assert.match(await exercise.locator(".practice-detail").innerText(), /ここを押して進む/);
    await exercise.locator(".practice-detail").click();
    assert.match(await exercise.innerText(), /すべての枠を押しました/);
    assert.match(await exercise.innerText(), /2\s*\/\s*2/u);
    assert.equal(await exercise.locator(".practice-pending").isVisible(), false);
    assert.equal(await exercise.locator(".practice-read").isVisible(), true);
    assert.equal(await exercise.locator(".practice-review").isVisible(), true);
    await exercise.locator(".practice-replay").click();
    assert.match(await exercise.locator(".practice-count").innerText(), /0\s*\/\s*2/u);
    await page.emulateMedia({ media: "print" });
    assert.equal(await exercise.isVisible(), false);
    assert.equal(await notice.isVisible(), false);
    await page.emulateMedia({ media: "screen" });
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length, location.href]), before);
    assert.equal(state.assetAttempts, 2);
    assert.deepEqual(requests, []);
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
    assert.equal(await page.locator(".reader-practice, .shared-practice, canvas, .reader-target").count(), 0);
    assert.equal(await page.evaluate(() => document.body.classList.contains("reader-practice-open")), false);
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await page.waitForFunction(() => document.querySelector(".reader-print")?.disabled === false);
    assert.equal(await launch.innerText(), "操作を練習");
    await launch.click();
    assert.match(await exercise.locator(".practice-count").innerText(), /0\s*\/\s*2/u);
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise((resolve) => server.close(resolve)); }
});
test("shared practice can inspect a wide centered button without advancing and drops the detail on failure or access loss", { timeout: 35_000 }, async () => {
  const marks = [
    { id:"wide", type:"rectangle", x:.2, y:2/3, width:.6, height:.06, color:"#a14eba", strokeWidth:4 },
    { id:"button", type:"rectangle", x:.6, y:.5, width:.1, height:.11, color:"#a14eba", strokeWidth:4 }
  ];
  const { baseUrl, server, state } = await startViewerServer({ multiImage:true, marks });
  let context;
  try {
    const launched = await launchPage({ hasTouch:true }); context = launched.context; const page = launched.page;
    await page.route(baseUrl + "/s/api/assets/asset-1", async route => {
      const response = await route.fetch();
      assert.ok(response.ok());
      await route.fulfill({ response, body:`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="600">
        <rect width="1000" height="600" fill="#fff"/><rect x="200" y="400" width="600" height="36" fill="#086762"/>
        <rect x="435" y="404" width="130" height="28" fill="#175181"/>
        <text x="500" y="425" text-anchor="middle" font-size="17" fill="#fff">申請を確定</text></svg>` });
    });
    await page.route(baseUrl + "/s/api/content", async route => {
      const response = await route.fetch();
      if (!response.ok()) return route.fulfill({ response });
      const payload = await response.json();
      payload.steps[0].title = "「申請を確定」を押します。";
      payload.steps[0].instruction = "「申請を確定」を押します。\n申請内容を確認して進みます。";
      await route.fulfill({ response, json:payload });
    });
    await page.emulateMedia({ reducedMotion:"reduce" });
    await page.setViewportSize({ width:320, height:568 });
    await openReader(page, baseUrl);
    await page.locator(".reader-practice").click();
    const target = page.locator(".reader-target"), detail = page.locator(".practice-detail");
    const view = page.locator(".practice-view-switch");
    const prompt = page.locator(".practice-prompt");
    for (const [width, height] of [[320, 568], [480, 320], [844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      assert.match(await prompt.innerText(), /枠の位置を押す[\s\S]*選択肢は開きません/);
      assert.doesNotMatch(await prompt.innerText(), /欄/);
      assert.match(await target.getAttribute("aria-describedby"), /practice-prompt/);
      assert.match(await detail.innerText(), /左側の拡大図で進む/);
      await assertPracticeSlice(target, "left");
      await assertPracticeControl(detail);
      await assertPracticeControl(view);
      assert.ok(await detail.evaluate(button => {
        const body = button.closest(".practice-body"), bounds = body.getBoundingClientRect();
        const fit = canvas => Math.min(canvas.clientWidth / canvas.width, canvas.clientHeight / canvas.height);
        return fit(button.querySelector("canvas")) >= 1.5 * fit(body.querySelector(".practice-picture canvas")) &&
          body.scrollWidth <= body.clientWidth && body.querySelector(".practice-prompt").getBoundingClientRect().bottom <= bounds.bottom &&
          [button, body.querySelector(".practice-view-switch"), body.querySelector(".reader-target")].every(el => {
            const r = el.getBoundingClientRect();
            return r.height >= 44 && r.width >= 44 && r.top >= bounds.top && r.bottom <= bounds.bottom &&
              el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          });
      }), "visible crop and original location at " + width);
      assert.equal(await view.getAttribute("aria-label"), "中央を見る");
      await view.tap();
      assert.match(await detail.innerText(), /中央の拡大/);
      await assertPracticeSlice(target, "center");
      // Sample a solid part of the synthetic center badge, away from the text.
      const pixel = await detail.locator("canvas").evaluate(c => [...c.getContext("2d").getImageData(35, 42, 1, 1).data]);
      assert.equal(pixel[3], 255);
      assert.ok([23, 81, 129].every((expected, i) => Math.abs(pixel[i] - expected) <= 2));
      await view.press("Enter");
      assert.match(await detail.innerText(), /右側の拡大/);
      await assertPracticeSlice(target, "right");
      await view.press("Space");
      assert.match(await detail.innerText(), /左側の拡大/);
      assert.equal(await page.locator(".practice-progress").evaluate(el => el.value), 0);
    }
    assert.equal(await page.locator(".shared-practice select, .shared-practice input").count(), 0);
    await page.emulateMedia({ media:"print" });
    assert.equal(await detail.isVisible(), false);
    await page.emulateMedia({ media:"screen" });
    await page.evaluate(() => {
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (...args) {
        if (!this.canvas.closest(".practice-detail")) return draw.apply(this, args);
        CanvasRenderingContext2D.prototype.drawImage = draw;
        throw new Error("synthetic detail failure");
      };
    });
    await detail.tap();
    assert.match(await target.getAttribute("aria-label"), /2\s*\/\s*2/);
    assert.equal(await detail.isVisible(), false);
    assert.equal(await detail.locator("canvas").evaluate(canvas => canvas.width), 1);
    assert.doesNotMatch(await prompt.innerText(), /枠の位置/);
    assert.equal(await view.count(), 0);
    assert.equal(await page.locator(".reader-slice").count(), 0);
    await target.press("Enter");
    await page.locator(".practice-prev").click();
    await detail.waitFor();
    await view.tap();
    assert.match(await detail.innerText(), /中央の拡大/);
    assert.equal(state.assetAttempts, 2, "no request for an original image or a field value");
    const retainedCrop = await detail.locator("canvas").elementHandle();
    const retainedSwitch = await view.elementHandle();
    state.contentStatus = 401;
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide", { persisted:true })));
    assert.equal(await page.locator(".shared-practice, .reader-target, canvas").count(), 0);
    await retainedSwitch.evaluate(button => button.click());
    assert.deepEqual(await retainedCrop.evaluate(c => [c.isConnected, c.width, c.height]), [false, 1, 1],
      "a detached view switch cannot restore the discarded pixels");
    await retainedCrop.dispose();
    await retainedSwitch.dispose();
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted:true })));
    await page.waitForFunction(() => document.querySelector("#share-content").dataset.accessState === "unavailable");
    assert.equal(await page.locator(".reader-practice, .shared-practice, .reader-target, canvas").count(), 0);
  } finally {
    await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve));
  }
});

test("shared practice identifies the last skip until every frame in the last step is pressed", { timeout: 30_000 }, async () => {
  const marks = [.05, .54].map((x, i) => ({
    id: "mark-" + i, type: "rectangle", x, y: .3, width: .4, height: .1, color: "#a14eba", strokeWidth: 4
  }));
  const { baseUrl, server } = await startViewerServer({ multiImage: true, marks });
  let context;
  try {
    const launched = await launchPage({ hasTouch: true }); context = launched.context; const page = launched.page;
    await page.route(baseUrl + "/s/api/content", async route => {
      const response = await route.fetch();
      const payload = await response.json();
      await route.fulfill({ response, json: { ...payload, steps: payload.steps.slice(0, 1) } });
    });
    await page.goto(`${baseUrl}/s/#token=${SHARE_TOKEN}`);
    await page.locator("#share-passcode").fill("correct-passcode");
    await page.locator("#share-submit").click();
    await page.locator(".reader-practice").click();
    const next = page.locator(".practice-next");
    assert.equal(await next.innerText(), "飛ばして結果へ");
    await page.locator(".reader-target").press("Enter");
    for (const [width, height] of [[1366, 768], [844, 390], [480, 320], [390, 844], [320, 568]]) {
      await page.setViewportSize({ width, height });
      assert.equal(await next.innerText(), "飛ばして結果へ");
      assert.ok(await next.evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.width >= 44 && r.height >= 44 && r.right <= innerWidth && r.bottom <= innerHeight &&
          el.parentElement.scrollWidth <= el.parentElement.clientWidth &&
          el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), "last skip remains accessible at " + width);
    }
    await next.tap();
    assert.match(await page.locator(".practice-message").innerText(), /1 \/ 2/);
    await page.locator(".practice-resume").press("Enter");
    await page.locator(".practice-detail").tap();
    assert.match(await page.locator(".practice-message").innerText(), /2 \/ 2/);
    assert.ok(await page.locator(".practice-resume").isHidden());
    await page.locator(".practice-read").click();
    assert.ok(await page.locator("#share-step-1").evaluate(el => el === document.activeElement));
    // Check the opening frames as well as the settled layout. Wider glyphs can
    // add a line to the notice and move the button across a subpixel boundary.
    for (const [width, height, spacing] of [[480, 320, "1.4px"], [470, 304, ""], [844, 390, ""]]) {
      await page.setViewportSize({ width, height });
      const clipped = await page.locator(".reader-practice").evaluate((launch, spacing) => {
        launch.click();
        const dialog = document.querySelector(".shared-practice");
        const footer = dialog.querySelector(".practice-footer");
        footer.style.fontFamily = spacing ? "sans-serif" : "";
        const buttons = [...footer.querySelectorAll("button")];
        for (const button of buttons) button.style.letterSpacing = spacing;
        const opening = dialog.getAnimations();
        for (const animation of opening) animation.pause();
        const failures = [];
        for (const ms of [0, 2, 16, 32, 64, 120, 160]) {
          for (const animation of opening) animation.currentTime = ms;
          for (const button of buttons) {
            const r = button.getBoundingClientRect();
            const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            if (r.width < 44 || r.height < 44 || r.x < 0 || r.right > innerWidth || r.bottom > innerHeight - 6 ||
                footer.scrollWidth > footer.clientWidth || !button.contains(hit)) {
              failures.push({ ms, button:button.className, width:r.width, height:r.height, bottomGap:innerHeight - r.bottom });
            }
          }
        }
        for (const animation of opening) animation.finish();
        return failures;
      }, spacing);
      assert.deepEqual(clipped, [], "practice buttons and focus rings stay in view while opening at " + width);
      await page.locator(".practice-close").click();
    }
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
});

async function assertFrameInView(stage, mark, description) {
  const bounds = await stage.evaluate((node, rect) => {
    const b = node.getBoundingClientRect();
    const img = node.querySelector("img").getBoundingClientRect();
    const left = img.left + img.width * rect.x - b.left - node.clientLeft;
    const top = img.top + img.height * rect.y - b.top - node.clientTop;
    return { left, top, right: node.clientWidth - left - img.width * rect.width,
      bottom: node.clientHeight - top - img.height * rect.height };
  }, mark);
  assert.ok(Object.values(bounds).every(value => value >= -1), description + " " + JSON.stringify(bounds));
}

test("initial practice zoom keeps two neighboring checks together without shrinking the text", { timeout: 25_000 }, async () => {
  const marks = [
    { id: "notice", type: "rectangle", x: .49, y: .54, width: .18, height: .09, color: "#006766", strokeWidth: 3 },
    { id: "state", type: "rectangle", x: .8, y: .7, width: .13, height: .1, color: "#006766", strokeWidth: 3 }
  ];
  const { baseUrl, server, state } = await startViewerServer({ multiImage: true, marks });
  let context;
  try {
    const launched = await launchPage(); context = launched.context; const page = launched.page;
    await page.setViewportSize({ width: 390, height: 844 });
    await openReader(page, baseUrl);
    await page.locator(".reader-practice:enabled").click();
    await page.locator(".practice-detail").press("Enter");
    await page.locator(".practice-zoom").click();
    const stage = page.locator(".reader-image-stage");
    await assertFrameInView(stage, marks[1], "a narrow window prioritizes the active mark");
    await page.setViewportSize({ width: 568, height: 320 });
    await page.waitForFunction(() => document.querySelector(".reader-image-stage")?.clientWidth > 450);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await stage.getAttribute("data-zoom"), "actual");
    for (const mark of marks) await assertFrameInView(stage, mark, mark.id);
    assert.match(await page.locator(".reader-zoom-spot").innerText(), /2\s*\/\s*2/);
    await page.keyboard.press("Escape");
    assert.match(await page.locator(".practice-count").innerText(), /1\s*\/\s*2/);
    assert.equal(state.assetAttempts, 2);
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});

test("shared practice ignores a double tap on one detail and supports checking context during practice", { timeout: 25_000 }, async () => {
  const marks = [
    { id: "field", type: "rectangle", x: .05, y: .2, width: .14, height: .1, color: "#a14eba", strokeWidth: 4 },
    { id: "submit", type: "rectangle", x: .80, y: .7, width: .14, height: .1, color: "#a14eba", strokeWidth: 4 }
  ];
  const { baseUrl, server, state } = await startViewerServer({ multiImage: true, marks });
  let context;
  try {
    const launched = await launchPage(); context = launched.context; const page = launched.page;
    await page.clock.install(); state.expiresAt = new Date(Date.now() + 60_000).toISOString();
    await page.setViewportSize({ width: 390, height: 844 });
    await openReader(page, baseUrl);
    await page.locator(".reader-practice").click();
    await page.locator(".practice-detail").dblclick({ delay: 10 });
    assert.match(await page.locator(".practice-count").innerText(), /1\s*\/\s*2/u);
    assert.equal(await page.locator(".practice-position").innerText(), "手順 1 / 3");
    const zoom = page.locator(".practice-zoom");
    await zoom.click();
    assert.equal(await page.locator(".reader-zoom-actual").getAttribute("aria-pressed"), "true", "small screens should start with legible text");
    await assertFrameInView(page.locator(".reader-image-stage"), marks[1], "initial zoom must include the current mark");
    assert.equal(await page.locator(".reader-zoom-image").getAttribute("src"), await page.locator("#reader-step-1 .reader-image-frame img").getAttribute("src"));
    await page.locator(".reader-zoom-actual").click();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement === document.querySelector(".practice-zoom"));
    assert.match(await page.locator(".practice-count").innerText(), /1\s*\/\s*2/u);
    assert.equal(state.assetAttempts, 2);
    await zoom.click();
    await page.setViewportSize({width:1366, height:830});
    await page.locator("#reader-step-1 .reader-pair").waitFor({state:"attached"});
    await page.clock.fastForward(61_000);
    await page.waitForFunction(() => document.querySelector("#share-content").dataset.accessState === "expired");
    assert.equal(await page.locator("#share-content > *, .reader-image-dialog, .shared-practice, canvas").count(), 0);
    assert.equal(await page.evaluate(() => document.body.classList.length), 0);
    for (const width of [390, 1366]) {
      await page.setViewportSize({width, height:830});
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await page.locator(".reader-pair, .reader-crop, .reader-image-dialog, #share-content img, canvas").count(), 0);
    }
    assert.equal(state.assetAttempts, 2);
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});

test("overlapping practice frames ignore a double tap but accept a separate point and replay", { timeout: 30000 }, async () => {
  const marks = [.4, .401].map((x, i) => ({
    id: "mark-" + i, type: "rectangle", x, y: .45, width: .16, height: .1, color: "#a14eba", strokeWidth: 4
  }));
  const { baseUrl, server, state } = await startViewerServer({ multiImage: true, marks });
  let context;
  try {
    const launched = await launchPage(); context = launched.context; const page = launched.page;
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openReader(page, baseUrl);
    await page.locator(".reader-practice").click();
    const target = page.locator(".reader-target");
    const value = () => page.locator(".practice-progress").evaluate(el => el.value);
    const box = await target.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.dblclick(x, y, { delay: 10 });
    assert.equal(await value(), 1, "the second tap can land on a new button at the same point");
    assert.match(await target.getAttribute("aria-label"), /2\s*\/\s*2/);
    await page.mouse.click(x + 14, y);
    assert.equal(await value(), 2);
    await page.evaluate(() => {
      document.querySelector(".practice-next").click();
      document.querySelector(".practice-next").click();
      document.querySelector(".practice-replay").click();
    });
    await page.mouse.click(x + 14, y);
    assert.equal(await value(), 1, "a new rehearsal accepts the previous point immediately");
    await target.press("Enter");
    assert.equal(await value(), 2);
    await page.locator(".practice-next").press("Enter");
    await page.locator(".practice-next").press("Enter");
    const review = page.getByRole("button", { name:"最後の手順を見直す" });
    await review.press("Enter");
    assert.equal(await page.locator(".shared-practice").count(), 0);
    assert.equal(await page.locator("#share-step-3:focus").count(), 1);
    assert.equal(await page.locator(".reader-current").innerText(), "3 / 3");
    assert.equal(await page.locator(".reader-practice").getAttribute("data-paused"), null);
    assert.equal(state.assetAttempts, 2);
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});

test("practice keeps a focused mark inside the scroll area after a height change without skipping the explanation", { timeout: 30_000 }, async () => {
  const marks = [.1, .82].map((y, i) => ({
    id: "check-" + i, type: "rectangle", x: .2, y, width: .12, height: .09, color: "#a14eba", strokeWidth: 4
  }));
  const { baseUrl, server } = await startViewerServer({ multiImage: true, marks });
  let context;
  try {
    const launched = await launchPage(); context = launched.context; const page = launched.page;
    await page.route("**/s/api/content", async route => {
      const response = await route.fetch(), data = await response.json();
      data.steps[0].instruction = "更新の通知と予約名の横の「確定」を順に確認します。".repeat(14);
      await route.fulfill({ response, json: data });
    });
    const resize = async (width, height) => {
      await page.setViewportSize({ width, height });
      await page.evaluate(async () => {
        for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
      });
    };
    await resize(320, 800);
    await openReader(page, baseUrl);
    await page.locator(".reader-practice:enabled").click();
    await resize(320, 480);
    assert.equal(await page.locator(".practice-body").evaluate(el => el.scrollTop), 0);
    assert.equal(await page.locator(".practice-caption:focus").count(), 1);
    await resize(568, 320);
    const position = page.locator(".practice-position");
    await page.locator('.practice-position[data-reading-cue="説明の続き ↓"]').waitFor();
    // Line height and scrollbar width differ by platform. Simulate a page
    // break between the end of the note and its action cue.
    await page.locator(".practice-body").evaluate(body => {
      const end = body.querySelector(".practice-note").getBoundingClientRect().bottom;
      body.scrollTop += end - body.getBoundingClientRect().bottom + 2;
    });
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    assert.equal(await position.getAttribute("data-reading-cue"), "説明の続き ↓", "操作の補足が隠れていれば先頭に戻らない");
    for (let pageNumber = 0; pageNumber < 12 && await position.getAttribute("data-reading-cue") === "説明の続き ↓"; pageNumber++) {
      const before = await page.locator(".practice-body").evaluate(el => el.scrollTop);
      await position.click();
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      assert.ok(await page.locator(".practice-body").evaluate((el, start) => el.scrollTop > start, before));
      assert.equal(await page.locator(".practice-progress").evaluate(el => el.value), 0);
    }
    assert.equal(await position.getAttribute("data-reading-cue"), "説明へ ↑");
    assert.ok(await page.locator(".practice-note").evaluate(el =>
      el.getBoundingClientRect().bottom <= el.closest(".practice-body").getBoundingClientRect().bottom + 1));
    assert.ok(await page.locator(".practice-prompt").evaluate(el =>
      el.getBoundingClientRect().bottom <= el.closest(".practice-body").getBoundingClientRect().bottom + 1),
      "短い補足も説明の末尾と一緒に読める");
    await position.click();
    assert.equal(await page.locator(".practice-body").evaluate(el => el.scrollTop), 0);
    assert.equal(await page.locator(".practice-caption:focus").count(), 1);
    await resize(320, 480);
    const target = page.locator(".reader-target");
    for (let i = 0; i < 12 && await position.getAttribute("data-reading-cue") === "説明の続き ↓"; i++) {
      await position.click();
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    }
    assert.equal(await position.getAttribute("data-reading-cue"), "枠を表示 ↓");
    await position.click();
    assert.equal(await target.evaluate(el => el === document.activeElement), true);
    assert.equal(await page.locator(".practice-progress").evaluate(el => el.value), 0, "枠を見るだけでは進まない");
    await resize(320, 800);
    await target.press("Enter");
    for (const [w, h] of [[320, 480], [568, 320], [844, 390], [320, 568]]) {
      await resize(w, h);
      assert.match(await page.locator(".practice-title").innerText(), /練習・2枠目/);
      assert.ok(await page.locator(".shared-practice").evaluate(el => {
        const bounds = el.getBoundingClientRect();
        const available = document.documentElement.clientWidth;
        return bounds.left >= -1 && bounds.right <= available + 1 && el.scrollWidth <= el.clientWidth + 1 &&
          [...el.querySelectorAll(".practice-header button, .practice-footer button")].every(b => {
            const r = b.getBoundingClientRect();
            return !r.width || (r.left >= 3 && r.right <= available - 3 && r.height >= 44);
          });
      }), "画面右側に操作ボタンとフォーカス枠が収まる " + w + "×" + h);
      assert.match(await target.getAttribute("aria-label"), /2\s*\/\s*2/);
      assert.equal(await page.locator(".practice-progress").evaluate(el => el.value), 1);
      assert.ok(await target.evaluate(el => {
        const bounds = el.closest(".practice-body").getBoundingClientRect(), rect = el.getBoundingClientRect();
        return document.activeElement === el && rect.top >= bounds.top && rect.bottom <= bounds.bottom &&
          el.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
      }), "次の枠が固定された操作欄に隠れない " + w + "×" + h);
    }
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(".practice-progress").evaluate(el => el.value), 2);
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});

test("practice keeps the current frame, keyboard focus and zoom position separate from reading", { timeout: 35_000 }, async () => {
  const marks = [
    { type: "rectangle", id: "top", x: .05, y: .12, width: .13, height: .1, color: "#a14eba", strokeWidth: 4 },
    { type: "rectangle", id: "bottom", x: .8, y: .7, width: .13, height: .1, color: "#a14eba", strokeWidth: 4 }
  ];
  const { baseUrl, server, state } = await startViewerServer({ multiImage: true, marks });
  let context;
  try {
    const launched = await launchPage(); context = launched.context; const page = launched.page;
    const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.setViewportSize({ width: 320, height: 680 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openReader(page, baseUrl);
    await page.waitForFunction(() => document.querySelector(".reader-practice")?.disabled === false);
    const reading = page.locator(".reader-spot");
    assert.match(await reading.innerText(), /1\s*\/\s*2/);
    const storage = () => page.evaluate(() => [localStorage.length, sessionStorage.length]);
    const before = await storage();
    await page.locator(".reader-practice").click();
    const detail = page.locator(".practice-detail"), target = page.locator(".reader-target");
    assert.match(await page.locator(".practice-next").innerText(), /飛ばして次へ/);
    await detail.press("Enter");
    await detail.focus();
    await page.setViewportSize({ width: 844, height: 390 });
    await settle();
    assert.equal(await target.evaluate(el => el === document.activeElement), true, "the corresponding mark replaces the hidden phone detail");
    await page.keyboard.press("ArrowRight");
    assert.equal(await page.locator(".practice-position").innerText(), "手順 2 / 3");
    assert.equal(await page.locator(".practice-next").innerText(), "次へ");
    assert.equal(await page.locator(".practice-caption").evaluate(el => el.getAnimations().length), 0);
    await page.keyboard.press("ArrowLeft");
    assert.match(await target.getAttribute("aria-label"), /2\s*\/\s*2/);
    await page.locator(".practice-position").click();
    assert.equal(await page.locator(".practice-caption").evaluate(el => el === document.activeElement), true);
    await page.locator(".practice-zoom").click();
    const jump = page.locator(".reader-zoom-spot");
    assert.match(await jump.innerText(), /2\s*\/\s*2/);
    const stage = page.locator(".reader-image-stage");
    await assertFrameInView(stage, marks[1], "context opens on the second mark");
    await page.setViewportSize({ width: 568, height: 320 });
    await settle();
    await assertFrameInView(stage, marks[1], "unmoved context follows the second mark on rotation");
    assert.match(await jump.innerText(), /2\s*\/\s*2/);
    await page.setViewportSize({ width: 844, height: 390 });
    await settle();
    await jump.click();
    assert.equal(await stage.evaluate(el => {
      const b = el.getBoundingClientRect(), image = el.firstElementChild.getBoundingClientRect();
      const x = image.left + .865 * image.width, y = image.top + .75 * image.height;
      return x > b.left && x < b.right && y > b.top && y < b.bottom;
    }), true, "the frame button locates the active exercise target");
    const left = await stage.evaluate(el => el.scrollLeft);
    await page.keyboard.press("ArrowLeft");
    assert.ok(await stage.evaluate(el => el.scrollLeft) < left, "arrow keys pan while the zoom toolbar has focus");
    await stage.evaluate(el => el.scrollTo(el.scrollWidth * .47 - el.clientWidth / 2, el.scrollHeight * .55 - el.clientHeight / 2));
    await settle();
    await page.setViewportSize({ width: 480, height: 320 });
    await settle();
    assert.equal(await stage.evaluate(el =>
      Math.abs((el.scrollLeft + el.clientWidth / 2) / el.scrollWidth - .47) < .01 &&
      Math.abs((el.scrollTop + el.clientHeight / 2) / el.scrollHeight - .55) < .01), true, "resizing keeps a manual pan");
    await page.locator(".reader-zoom-more").click();
    await page.locator(".reader-zoom-more").click();
    await page.keyboard.press("Escape");
    assert.match(await target.getAttribute("aria-label"), /2\s*\/\s*2/);
    await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
    assert.equal(await target.evaluate(el => getComputedStyle(el.firstElementChild).outlineStyle), "double");
    assert.ok(await target.evaluate(el => {
      const ring = el.firstElementChild, style = getComputedStyle(ring);
      return style.forcedColorAdjust === "none" && style.boxShadow.includes("rgb(0, 0, 0)") &&
        style.outlineColor === "rgb(255, 255, 255)" && ring.dataset.number === "2" &&
        getComputedStyle(ring, "::after").content.includes("2") && getComputedStyle(ring, "::after").pointerEvents === "none";
    }), "暗い画像に白黒の二重枠と番号を重ね、押せる範囲を変えない");
    assert.equal(await page.locator(".shared-practice").evaluate(el =>
      [...el.querySelectorAll("button")].filter(b => b.getClientRects().length)
        .every(b => b.getBoundingClientRect().height >= 44 && b.getBoundingClientRect().width >= 44)), true);
    await page.locator(".practice-close").click();
    assert.match(await reading.innerText(), /1\s*\/\s*2/, "practice must not change the reader's frame selection");
    await page.locator(".reader-return").click();
    assert.equal(await page.locator("#share-step-1").evaluate(el => el === document.activeElement), true);
    assert.equal(state.assetAttempts, 2);
    assert.deepEqual(await storage(), before);
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});

test("a late denial from a discarded share cannot clear a revalidated screen", { timeout: 20_000 }, async () => {
  const { baseUrl, server } = await startViewerServer({ multiImage: true });
  let context;
  try {
    const launched = await launchPage(); context = launched.context; const page = launched.page;
    // Model a response that beat cancellation but is delivered to the old continuation late.
    await page.addInitScript(() => {
      const original = window.fetch;
      window.fetch = (input, options) => {
        if (String(input).endsWith("/s/api/assets/asset-2") && !window.releaseFirstResponse) {
          return new Promise(resolve => {
            window.releaseFirstResponse = () => resolve(new Response("", { status: 401 }));
          });
        }
        return original(input, options);
      };
    });
    await openReader(page, baseUrl);
    await page.waitForFunction(() => !!window.releaseFirstResponse);
    await page.evaluate(() => {
      dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    });
    await page.waitForFunction(() => document.querySelector(".reader-practice")?.disabled === false);
    await page.locator(".reader-practice").click();
    await page.evaluate(() => { window.releaseFirstResponse(); return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
    assert.equal(await page.locator("#share-content").getAttribute("data-access-state"), "ready");
    assert.equal(await page.locator(".shared-practice .reader-target").isVisible(), true);
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});

test("share viewer renders a snapshot, passes grant headers to image fetch, and removes the token fragment", { timeout: 30_000 }, async () => {
  const { baseUrl, server, state } = await startViewerServer();
  let context;
  try {
    const launched = await launchPage();
    context = launched.context;
    const page = launched.page;
    await page.goto(`${baseUrl}/s/#token=${SHARE_TOKEN}`);
    assert.equal(await page.locator(".reader-edition").count(), 0, "認証前に配布版を表示しない");
    await page.locator("#share-passcode").fill("correct-passcode");
    await page.locator("#share-submit").click();
    await page.locator("#share-content").waitFor({ state: "visible" });
    await page.waitForFunction(() => document.querySelector("#share-content img")?.naturalWidth === 1);
    const edition = page.locator(".reader-document-header h2 + .reader-edition");
    assert.equal(await edition.locator("strong").innerText(), "配布版");
    assert.match(await edition.innerText(), /リンク作成後の変更は反映されません/u);

    const finalUrl = new URL(page.url());
    assert.equal(finalUrl.pathname, "/s/");
    assert.equal(finalUrl.hash.length, 0);
    assert.equal(state.tokens.length, 1);
    assert.equal(state.tokens[0] === SHARE_TOKEN, true);
    assert.equal(state.contentGrants.length, 1);
    assert.equal(state.contentGrants[0] === SHARE_GRANT, true);
    assert.equal(state.assetGrants.length, 1);
    assert.equal(state.assetGrants[0] === SHARE_GRANT, true);
    assert.equal(await page.locator("#share-content").getByText("共有された手順書").count(), 1);
    assert.equal(await page.locator("#share-content .share-step").getByText("画像付き手順").count(), 1);
    assert.equal(await page.locator("#share-content img").count(), 1);
    assert.equal(await page.locator("#share-submit").count(), 1);
    assert.equal(await page.locator("input").count(), 1);
    assert.equal(await page.locator("#share-auth").isHidden(), true);

    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.setViewportSize({ width: 1280, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("同じタブで不完全な共有リンクを開いたら入力・閲覧・遅れた応答を引き継がない", { timeout: 30_000 }, async () => {
  const { baseUrl, server, state } = await startViewerServer({ multiImage: true });
  let context;
  const pending = Promise.withResolvers();
  try {
    const launched = await launchPage();
    context = launched.context;
    const page = launched.page;
    const field = page.locator("#share-passcode");
    const go = async fragment => {
      await page.evaluate(next => new Promise(resolve => {
        addEventListener("hashchange", () => resolve(), { once: true });
        location.hash = next;
      }), fragment);
      assert.equal(new URL(page.url()).hash, "");
    };
    const checkReset = async () => {
      assert.equal(await page.locator("#share-content").getAttribute("data-access-state"), "reopen");
      assert.equal(await field.inputValue(), "");
      assert.equal(await page.locator("#share-auth").isVisible(), false);
      assert.equal(await page.locator("#share-content").isVisible(), false);
      assert.equal(await page.locator("#share-content > *, .reader-image-dialog").count(), 0);
      assert.match(await page.locator("#share-message").innerText(), /再送/);
    };
    await page.goto(baseUrl + "/s/#token=" + SHARE_TOKEN);
    await field.fill("synthetic-entry");
    await page.evaluate(() => dispatchEvent(new HashChangeEvent("hashchange", { newURL: location.href + "#previous" })));
    assert.equal(await field.inputValue(), "synthetic-entry", "a stale navigation must not clear the current entry");
    await go("#token=");
    await checkReset();
    assert.equal(state.tokens.length, 0);

    await openReader(page, baseUrl);
    await page.locator("#reader-step-1 .reader-image-zoom").click();
    await page.locator(".reader-image-dialog[open]").waitFor();
    await go("#incomplete");
    await checkReset();
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await checkReset();
    assert.equal(state.contentGrants.length, 1);

    await go("#token=" + SHARE_TOKEN);
    await field.fill("synthetic-entry");
    const started = Promise.withResolvers();
    await page.route("**/s/api/resolve", async route => {
      started.resolve();
      await pending.promise;
      await route.fulfill({ json: { grant: SHARE_GRANT, expiresAt: state.expiresAt } });
    }, { times: 1 });
    await page.locator("#share-submit").click();
    await started.promise;
    await go("#token=");
    await checkReset();
    const reply = page.waitForResponse(response => new URL(response.url()).pathname === "/s/api/resolve");
    pending.resolve();
    await (await reply).finished();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await checkReset();
    assert.equal(state.contentGrants.length, 1);
    await openReader(page, baseUrl);
    assert.equal(state.contentGrants.length, 2);
  } finally {
    pending.resolve();
    await context?.close();
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
});

test("share viewer hides auth for an invalid token and retries a rejected passcode", { timeout: 30_000 }, async () => {
  const invalid = await startViewerServer({ resolvePasscode: "correct-passcode" });
  const retry = await startViewerServer({ resolvePasscode: "correct-passcode" });
  let invalidContext;
  let retryContext;
  try {
    const invalidLaunched = await launchPage();
    invalidContext = invalidLaunched.context;
    const invalidPage = invalidLaunched.page;
    await invalidPage.goto(`${invalid.baseUrl}/s/#token=invalid`);
    await invalidPage.waitForFunction(() => document.querySelector("#share-auth")?.hidden === true);
    assert.equal(invalid.state.tokens.length, 0);

    const retryLaunched = await launchPage();
    retryContext = retryLaunched.context;
    const retryPage = retryLaunched.page;
    await retryPage.goto(`${retry.baseUrl}/s/#token=${SHARE_TOKEN}`);
    await retryPage.locator("#share-submit").click();
    assert.equal(await retryPage.locator("#share-passcode").getAttribute("aria-invalid"), "true");
    assert.equal(await retryPage.locator("#share-auth-error").isVisible(), true);
    await retryPage.locator("#share-passcode").fill("correct-passcode");
    await retryPage.locator("#share-passcode").dispatchEvent("keydown", {key:"Enter",isComposing:true});
    assert.equal(await retryPage.locator("#share-submit").isEnabled(), true, "日本語の変換確定で送信しない");
    assert.equal(retry.state.passcodes.length, 0);
    await retryPage.locator("#share-passcode").fill("wrong-passcode");
    await retryPage.locator("#share-submit").click();
    await retryPage.waitForFunction(() => document.querySelector("#share-auth")?.hidden === false && document.querySelector("#share-content")?.hidden === true && !document.querySelector("#share-submit").disabled && document.querySelector("#share-passcode").getAttribute("aria-invalid") === "true");
    assert.equal(retry.state.passcodes.length, 1);
    assert.equal(await retryPage.locator("#share-content").isHidden(), true);

    await retryPage.locator("#share-passcode").fill("correct-passcode");
    await retryPage.locator("#share-submit").click();
    await retryPage.locator("#share-content").waitFor({ state: "visible" });
    assert.equal(retry.state.passcodes.length, 2);
    const finalUrl = new URL(retryPage.url());
    assert.equal(finalUrl.pathname, "/s/");
    assert.equal(finalUrl.hash.length, 0);
  } finally {
    await invalidContext?.close();
    await retryContext?.close();
    invalid.server.closeAllConnections?.();
    retry.server.closeAllConnections?.();
    await Promise.all([new Promise((resolve) => invalid.server.close(resolve)), new Promise((resolve) => retry.server.close(resolve))]);
  }
});

for (const [deny, status] of [["assets/asset-2", 401], ["logos/synthetic-logo", 403]]) {
  test("grant rejection from " + deny + " closes a previously painted step and open zoom", { timeout: 30_000 }, async () => {
    const { baseUrl, server } = await startViewerServer({ multiImage: true });
    let context;
    const delayed = Promise.withResolvers();
    try {
      const launched = await launchPage(); context = launched.context; const page = launched.page;
      await page.route(baseUrl + "/s/api/" + deny, async route => {
        await delayed.promise;
        await route.fulfill({ status, json: { code: "SHARE_UNAVAILABLE" } });
      });
      await page.goto(`${baseUrl}/s/#token=${SHARE_TOKEN}`);
      await page.locator("#share-passcode").fill("correct-passcode"); await page.locator("#share-submit").click();
      await page.locator(".reader-spot").click();
      assert.equal(await page.locator(".reader-image-dialog").isVisible(), true);
      assert.equal(await page.locator(".reader-practice").isDisabled(), true);
      delayed.resolve();
      await page.waitForFunction(() => document.querySelector("#share-content").hidden || document.querySelector(".share-image-error:not([hidden])"));
      assert.equal(await page.locator("#share-content").getAttribute("data-access-state"), "unavailable");
      assert.equal(await page.locator("#share-content > *, .reader-image-dialog, .reader-spots, .shared-practice").count(), 0);
      assert.equal(await page.locator(".reader-edition").count(), 0);
      assert.equal(await page.evaluate(() => document.body.classList.contains("reader-zoom-open")), false);
      assert.match(await page.locator("#share-message").innerText(), /閲覧権限を確認できません/);
    } finally { delayed.resolve(); await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
  });
}

test("share viewer keeps a failed image visible with a retry action when the approved asset is missing", { timeout: 30_000 }, async () => {
  const { baseUrl, server, state } = await startViewerServer({ assetStatus: 404 });
  let context;
  try {
    const launched = await launchPage();
    context = launched.context;
    const page = launched.page;
    await page.goto(`${baseUrl}/s/#token=${SHARE_TOKEN}`);
    await page.locator("#share-passcode").fill("correct-passcode");
    await page.locator("#share-submit").click();
    await page.locator("#share-content").waitFor({ state: "visible" });
    await page.locator("#share-content img").waitFor({ state: "attached" });
    await page.waitForFunction(() => document.querySelector("#share-content img")?.hidden === true);
    assert.equal(state.assetGrants.length, 1);
    assert.equal(state.assetGrants[0] === SHARE_GRANT, true);
    assert.equal(await page.locator(".share-image-error:visible").count(), 1);
    assert.equal(await page.getByRole("button", { name: "画像をもう一度読み込む" }).count(), 1);
    assert.equal(await page.locator("#share-content img").count(), 1);
    assert.equal(await page.locator("#share-content img").isHidden(), true);
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("shared practice explains a pending image, the failing step and recovery without another grant", { timeout: 30_000 }, async () => {
  const { baseUrl, server, state } = await startViewerServer({ multiImage: true });
  const delayed = Promise.withResolvers();
  let context;
  try {
    const launched = await launchPage(); context = launched.context; const page = launched.page;
    await page.setViewportSize({ width: 320, height: 568 });
    await page.route(baseUrl + "/s/api/assets/asset-2", async route => {
      await delayed.promise;
      await route.fulfill({ status: 503, json: { code: "ASSET_UNAVAILABLE" } });
    }, { times: 1 });
    await page.goto(`${baseUrl}/s/#token=${SHARE_TOKEN}`);
    await page.locator("#share-passcode").fill("correct-passcode");
    await page.locator("#share-submit").click();
    const note = page.locator(".reader-print-note");
    const launch = page.locator(".reader-practice");
    await page.locator("#reader-step-1 img").waitFor();
    assert.ok(await launch.isDisabled());
    assert.match(await note.innerText(), /練習と印刷.*読み込んでいます/);
    delayed.resolve();
    const retry = page.locator("#reader-step-2 .share-image-retry");
    await retry.waitFor();
    assert.ok(await launch.isDisabled());
    assert.ok(await page.locator(".reader-print").isDisabled());
    assert.match(await note.innerText(), /練習と印刷.*手順 2 .*「画像をもう一度読み込む」/);
    assert.ok(await note.evaluate(el => el.scrollWidth <= el.clientWidth));
    const jump = page.getByRole("button", { name: "手順 2 の画像へ", exact: true });
    assert.equal(await jump.count(), 1);
    assert.ok((await jump.boundingBox()).height >= 44);
    const attempts = state.assetAttempts;
    await jump.press("Enter");
    assert.equal(state.assetAttempts, attempts, "locating a missing picture must not fetch it");
    assert.equal(await retry.evaluate(node => {
      const r = node.getBoundingClientRect();
      return node === document.activeElement && [r.top + 2, r.bottom - 2].every(y =>
        node.contains(document.elementFromPoint(r.x + 10, y)));
    }), true);
    assert.equal(await page.locator("#reader-step-2[data-current=true]").count(), 1);
    await retry.press("Enter");
    await page.locator(".reader-practice:enabled").waitFor();
    assert.ok(await jump.isHidden());
    assert.equal(await page.locator("#reader-step-2 .reader-back-to-reading:focus").count(), 1);
    assert.ok(await page.locator("#reader-step-2 .reader-image-zoom").isEnabled());
    assert.ok(await page.locator(".reader-print").isEnabled());
    assert.ok(await note.isHidden());
    assert.equal(state.tokens.length, 1);
    assert.deepEqual(state.assetGrants, [SHARE_GRANT, SHARE_GRANT]);
  } finally {
    delayed.resolve();
    await context?.close();
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
});

test("a missing share logo points to the original link without inventing a retryable step", { timeout: 30_000 }, async () => {
  const { baseUrl, server } = await startViewerServer({ multiImage: true });
  let context;
  try {
    const launched = await launchPage(); context = launched.context; const page = launched.page;
    await page.route(baseUrl + "/s/api/logos/synthetic-logo", route => route.fulfill({ status: 404 }));
    await page.goto(`${baseUrl}/s/#token=${SHARE_TOKEN}`);
    await page.locator("#share-passcode").fill("correct-passcode");
    await page.locator("#share-submit").click();
    await page.locator(".reader-document-header .share-image-error").waitFor();
    await page.locator("#reader-step-2 img").waitFor();
    assert.ok(await page.locator(".reader-practice").isDisabled());
    assert.ok(await page.locator(".reader-print").isDisabled());
    assert.match(await page.locator(".reader-print-note").innerText(), /練習と印刷/);
    assert.match(await page.locator(".reader-document-header").innerText(), /元の共有リンク/);
    assert.doesNotMatch(await page.locator(".reader-print-note").innerText(), /画像をもう一度読み込む/);
    assert.equal(await page.locator(".share-image-retry:visible").count(), 0);
    assert.equal(await page.locator(".reader-find-image:visible").count(), 0);
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
  }
});

test("share viewer retries a failed image with the retained grant", { timeout: 30_000 }, async () => {
  const { baseUrl, server, state } = await startViewerServer({ assetStatuses: [500, 200] });
  let context;
  try {
    const launched = await launchPage();
    context = launched.context;
    const page = launched.page;
    await page.goto(`${baseUrl}/s/#token=${SHARE_TOKEN}`);
    await page.locator("#share-passcode").fill("correct-passcode");
    await page.locator("#share-submit").click();
    await page.locator("#share-content").waitFor({ state: "visible" });
    await page.locator(".share-image-retry").waitFor();
    assert.equal(state.assetAttempts, 1);
    assert.equal(await page.locator(".reader-print").isDisabled(), true);
    assert.equal(await page.locator(".reader-practice").count(), 0);
    const warning = await page.locator(".reader-print-note").innerText();
    assert.match(warning, /印刷.*手順 1 .*「画像をもう一度読み込む」/);
    assert.doesNotMatch(warning, /練習/);
    await page.emulateMedia({media:"print"});
    assert.equal(await page.locator(".reader-layout").isHidden(), true, "画像の欠けた手順書は直接印刷でも出力しない");
    await page.emulateMedia({media:"screen"});
    await page.locator(".share-image-retry").click();
    await page.waitForFunction(() => document.querySelector("#share-content img")?.naturalWidth === 1);
    await page.locator('#share-content[data-print-ready="true"]').waitFor();
    assert.equal(await page.locator(".reader-print").isEnabled(), true);
    assert.equal(await page.locator(".reader-back-to-reading").count(), 0, "retrying in place has no detour");
    assert.equal(await page.locator("#reader-step-1 .reader-image-zoom:focus").count(), 1);
    assert.equal(state.assetAttempts, 2);
    assert.deepEqual(state.assetGrants, [SHARE_GRANT, SHARE_GRANT]);
    assert.equal(new URL(page.url()).hash.length, 0);
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("share viewer sends an 80-emoji passcode without truncating it", { timeout: 30_000 }, async () => {
  const passcode = "😀".repeat(80);
  assert.equal([...passcode].length, 80);
  assert.equal(passcode.codePointAt(0), 0x1f600);
  const { baseUrl, server, state } = await startViewerServer({ resolvePasscode: passcode });
  let context;
  try {
    const launched = await launchPage();
    context = launched.context;
    const page = launched.page;
    await page.goto(`${baseUrl}/s/#token=${SHARE_TOKEN}`);
    const input = page.locator("#share-passcode");
    assert.equal(await input.getAttribute("maxlength"), "256");
    await input.fill(passcode);
    assert.equal(await input.inputValue(), passcode);
    await page.locator("#share-submit").click();
    await page.locator("#share-content").waitFor({ state: "visible" });
    assert.deepEqual(state.passcodes, [passcode]);
    assert.equal(await page.locator("#share-content .reader-document-header h2").count(), 1);
  } finally {
    await context?.close();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

// These tests use an explicit synthetic API server. They prove browser lifecycle
// behavior, not live Access, D1 authorization, R2 access, or production revocation.
for (const width of [1366, 1024, 390]) {
  test(`20-step reader navigation, zoom and safe tab/reload recovery at ${width}px (mock API)`, { timeout: 60_000 }, async (t) => {
    const { baseUrl, server, state } = await startViewerServer({ twentySteps: true, resolvePasscode: 'correct-passcode' });
    let context;
    try {
      const launched = await launchNativeVisibilityPage(t); context = launched.context; const page = launched.page;
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      const requests = []; page.on('request', request => requests.push(request.url()));
      await openReader(page, baseUrl);
      await page.waitForFunction(() => !document.querySelector('.reader-print').disabled);
      assert.equal(await page.locator('.share-step').count(), 20);
      assert.equal(await page.locator('.reader-previous').isDisabled(), true);
      await chooseStep(page, 17);
      await page.waitForFunction(() => document.querySelector('.reader-current').textContent === '17 / 20');
      assert.equal(await page.locator('.reader-meter').getAttribute('value'), '17');
      if (width <= 760) {
        const summary = page.locator('.reader-toc summary');
        assert.ok(await summary.evaluate(node => node.getBoundingClientRect().top >= 0 && node.getBoundingClientRect().bottom <= innerHeight), 'スクロール中も手順一覧を開ける');
        await summary.click();
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('.reader-toc').getAttribute('open'), null);
        assert.equal(await summary.evaluate(node => document.activeElement === node), true);
      }
      await page.locator('.reader-next').click();
      await page.waitForFunction(() => document.querySelector('.reader-current').textContent === '18 / 20');
      await page.locator('.reader-previous').click();
      await page.waitForFunction(() => document.querySelector('.reader-current').textContent === '17 / 20');
      const image = page.locator('#reader-step-17 .reader-image-frame img');
      const original = await image.getAttribute('src');
      const requestsBeforeZoom = state.assetAttempts;
      await image.click();
      assert.equal(await page.locator('.reader-zoom-image').getAttribute('src'), original);
      await page.keyboard.press('Escape');
      await page.locator('#reader-step-17 .reader-image-zoom').click();
      const dialog = page.locator('.reader-image-dialog');
      assert.equal(await dialog.isVisible(), true);
      assert.equal(await page.locator('.reader-zoom-image').getAttribute('src'), original, 'zoom must use the annotated output, never a raw asset fetch');
      const fitted = await page.locator('.reader-zoom-image').evaluate(element => element.getBoundingClientRect().width);
      await page.locator('.reader-zoom-double').click();
      const doubled = await page.locator('.reader-zoom-image').evaluate(element => element.getBoundingClientRect().width);
      assert.ok(Math.abs(doubled - fitted * 2) < 2);
      const pan = await page.locator('.reader-image-stage').evaluate(element => { element.scrollLeft = 100; element.scrollTop = 100; return { left: element.scrollLeft, top: element.scrollTop, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth }; });
      assert.ok(pan.left > 0 || pan.top > 0, '200% image can be panned');
      await page.locator('.reader-image-stage').focus(); await page.keyboard.press('ArrowRight');
      await page.locator('.reader-zoom-actual').click();
      assert.equal(await page.locator('.reader-zoom-actual').getAttribute('aria-pressed'), 'true');
      assert.ok(await page.locator('.reader-zoom-image').evaluate(node => node.getBoundingClientRect().width === node.naturalWidth));
      assert.equal(state.assetAttempts, requestsBeforeZoom, 'どの倍率でも表示済みの画像だけを使う');
      await page.locator('.reader-zoom-fit').click();
      assert.equal(await page.locator('.reader-zoom-fit').getAttribute('aria-pressed'), 'true');
      await page.keyboard.press('Escape');
      assert.equal(await dialog.isVisible(), false);
      assert.equal(await image.getAttribute('src'), original);
      assert.equal(await page.locator('#reader-step-17 .reader-image-zoom').evaluate(element => element === document.activeElement), true);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const expected = JSON.stringify({ ['meccha.reader.position:' + readerStepId(0)]: '16' });
      assert.equal(await page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage)))), expected);
      assert.equal(await page.evaluate(() => sessionStorage.length), 0);
      assert.equal(await page.evaluate(() => history.state), null);
      assert.equal(new URL(page.url()).hash, '');
      assert.equal(await page.locator('#share-passcode').inputValue(), '');

      const other = await context.newPage(); await other.goto(baseUrl + '/other'); await other.bringToFront();
      await waitForNativeVisibility(page, 'hidden', t);
      assert.equal(await page.locator('#share-content').isHidden(), true);
      const before = state.contentGrants.length; state.contentDelayMs = 250;
      await page.bringToFront();
      await waitForNativeVisibility(page, 'visible', t);
      await page.waitForFunction(() => document.querySelector('#share-content').dataset.accessState === 'validating');
      assert.equal(await page.locator('#share-content').isHidden(), true);
      assert.equal(await page.locator('.share-step').count(), 0);
      await page.locator('#share-content').waitFor({ state: 'visible' });
      await page.waitForFunction(() => document.querySelector('.reader-current')?.textContent === '17 / 20');
      assert.ok(state.contentGrants.length > before);
      await other.close(); state.contentDelayMs = 0;
      await page.waitForFunction(() => !document.querySelector('.reader-print').disabled);
      await mkdir('.artifacts/uiux-20261001/screens', { recursive: true });
      assert.ok(await page.locator('#reader-step-17 h3').evaluate(heading=>heading.getBoundingClientRect().top>=document.querySelector('.reader-navigation').getBoundingClientRect().bottom+8),'restored step heading is fully below the sticky navigation');
      if(width>760)assert.ok(await page.locator('.reader-toc a[aria-current=step]').evaluate(link=>{const row=link.getBoundingClientRect(),toc=link.closest('.reader-toc').getBoundingClientRect();return row.top>=toc.top&&row.bottom<=toc.bottom;}),'restored reader position is visible in its own rail');
      await page.screenshot({ path: `.artifacts/uiux-20261001/screens/reader-resume-${width}.png` });

      const countBeforeReload = state.contentGrants.length;
      await page.reload();
      await page.waitForFunction(() => document.querySelector('#share-content').dataset.accessState === 'reopen');
      assert.match(await page.locator('#share-message').innerText(), /元の共有リンクから開き直してください/);
      assert.equal(await page.locator('#share-auth').isHidden(), true);
      assert.equal(await page.locator('.share-step').count(), 0);
      assert.equal(state.contentGrants.length, countBeforeReload, 'reload cannot recover a grant from storage');
      await openReader(page, baseUrl);
      await page.waitForFunction(() => document.querySelector('.reader-current')?.textContent === '17 / 20');
      assert.equal(state.passcodes.length, 2, 'original link plus passcode is required to reopen');
      await chooseStep(page, 20);
      assert.equal(await page.locator('.reader-next').isDisabled(), true);
      assert.ok(requests.every(value => { const url = new URL(value); return !url.hash && !url.search; }), 'tokens, grants and passcodes cannot appear in request URLs');
    } finally { await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
  });
}

test('reader clears content and open zoom at the grant deadline (mock API)', { timeout: 30_000 }, async () => {
  const { baseUrl, server, state } = await startViewerServer({ twentySteps: true }); let context;
  try {
    const launched = await launchPage(); context = launched.context; const page = launched.page;
    await page.clock.install();
    state.expiresAt = new Date(Date.now() + 60_000).toISOString();
    const fullTitle = "【第４版】手順書の窓口 training＠example.invalid";
    await page.route("**/s/api/content", async route => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...await response.json(), title: fullTitle } });
    });
    await openReader(page, baseUrl); await chooseStep(page, 17);
    const runningTitle = page.locator(".reader-print-heading");
    assert.equal(await page.locator(".reader-document-header h2").textContent(), fullTitle);
    assert.equal(await runningTitle.getAttribute("data-heading"), "【第４版】手順書");
    await page.locator('#reader-step-17 .reader-image-zoom').click();
    await page.clock.fastForward(61_000);
    await page.waitForFunction(() => document.querySelector('#share-content').dataset.accessState === 'expired');
    assert.equal(await page.locator('.share-step').count(), 0);
    assert.equal(await page.locator('.reader-image-dialog').count(), 0);
    assert.equal(await runningTitle.count(), 0);
    assert.match(await page.locator('#share-message').innerText(), /有効期限が切れました/);
    assert.equal(await page.locator('#share-content').isHidden(), true);
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});

test('reader refuses cached content after tab-return revocation or offline revalidation, and retries only online (mock API)', { timeout: 40_000 }, async (t) => {
  const { baseUrl, server, state } = await startViewerServer({ twentySteps: true }); let context;
  try {
    const launched = await launchNativeVisibilityPage(t); context = launched.context; const page = launched.page;
    await openReader(page, baseUrl); await chooseStep(page, 17);
    const other = await context.newPage(); await other.goto(baseUrl + '/other'); await other.bringToFront();
    await waitForNativeVisibility(page, 'hidden', t);
    await context.setOffline(true); await page.bringToFront();
    await waitForNativeVisibility(page, 'visible', t);
    await page.waitForFunction(() => document.querySelector('#share-content').dataset.accessState === 'interrupted');
    assert.equal(await page.locator('.share-step').count(), 0);
    assert.equal(await page.locator('#share-content').isHidden(), true);
    assert.match(await page.locator('#share-message').innerText(), /閲覧権限を確認できません/);
    await context.setOffline(false); await page.locator('.reader-access-retry').click();
    await page.locator('#share-content').waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelector('.reader-current')?.textContent === '17 / 20');
    await other.bringToFront(); await waitForNativeVisibility(page, 'hidden', t);
    state.contentStatus = 401; await page.bringToFront();
    await waitForNativeVisibility(page, 'visible', t);
    await page.waitForFunction(() => document.querySelector('#share-content').dataset.accessState === 'unavailable');
    assert.equal(await page.locator('.share-step').count(), 0);
    assert.equal(await page.locator('.reader-image-dialog').count(), 0);
    assert.equal(await page.locator(".reader-print-heading").count(), 0);
    assert.match(await page.locator('#share-message').innerText(), /共有が停止されたか/);
    assert.doesNotMatch(await page.locator('#share-message').innerText(), /表示しています|元の共有リンクから|再試行/);
    assert.match(await page.locator('#share-message').innerText(), /作業を止め.*共有元に最新版/);
    assert.equal(await page.locator(".reader-access-retry, .reader-practice, .shared-practice").count(), 0);
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});

test('reader pageshow revalidates before rendering and discards a late response after suspension (mock API)', { timeout: 40_000 }, async () => {
  const { baseUrl, server, state } = await startViewerServer({ twentySteps: true }); let context;
  try {
    const launched = await launchPage(); context = launched.context; const page = launched.page;
    await openReader(page, baseUrl); await chooseStep(page, 17);
    state.contentDelayMs = 250;
    // Explicit lifecycle event covers the BFCache handler even when this Chromium
    // run does not admit the no-store page into its real back-forward cache.
    await page.evaluate(() => { dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })); dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });
    assert.equal(await page.locator('#share-content').isHidden(), true);
    await page.locator('#share-content').waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelector('.reader-current')?.textContent === '17 / 20');
    state.contentDelayMs = 500;
    const response = page.waitForRequest(request => new URL(request.url()).pathname === '/s/api/content');
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await response;
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
    await new Promise(resolve => setTimeout(resolve, 650));
    assert.equal(await page.locator('.share-step').count(), 0);
    assert.equal(await page.locator('#share-content').isHidden(), true);
    state.contentStatus = 401;
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await page.waitForFunction(() => document.querySelector('#share-content').dataset.accessState === 'unavailable');
  } finally { await context?.close(); server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); }
});

function readerStepId(index) { return '11111111-1111-4111-8111-' + String(index + 1).padStart(12, '0'); }
async function openReader(page, baseUrl) {
  await page.goto(baseUrl + '/s/#token=' + SHARE_TOKEN);
  await page.locator('#share-passcode').fill('correct-passcode'); await page.locator('#share-submit').click();
  await page.locator('#share-content').waitFor({ state: 'visible' });
}
async function chooseStep(page, number) {
  if (await page.locator('.reader-toc summary').isVisible() && (await page.locator('.reader-toc').getAttribute('open')) === null) await page.locator('.reader-toc summary').click();
  await page.locator('.reader-toc a').nth(number - 1).click();
  await page.waitForFunction(number => document.querySelector('.reader-current')?.textContent === number + ' / ' + document.querySelectorAll('.share-step').length, number);
}
