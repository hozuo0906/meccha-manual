import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "./support/test-browser.mjs";

const extensionRoot = fileURLToPath(new URL("../apps/extension/", import.meta.url));
const canary = "synthetic-navigation-private";
const syntheticFields = { field: "INPUT_SYNTHETIC_CANARY", password: "PASSWORD_SYNTHETIC_CANARY" };
const colors = {
  list: [39, 74, 180], detail: [184, 47, 91], saved: [13, 160, 103], reloaded: [248, 167, 12],
  filter: [26, 102, 143], filtered: [214, 83, 49], drift: [39, 74, 180], afterDrift: [44, 168, 105],
  shrink: [205, 71, 23], shrinkChanged: [86, 47, 197], afterShrink: [58, 115, 86],
  link: [51, 70, 165], linkDrift: [194, 127, 52], linkBare: [17, 85, 75],
  linkNeighbor: [43, 145, 195], afterLink: [140, 49, 82],
  changed: [108, 36, 176], confirm: [10, 137, 177], pressed: [234, 82, 22], idle: [91, 136, 38],
  expired: [119, 56, 49], switch: [23, 64, 88], returned: [150, 100, 220], end: [86, 86, 86],
  other: [255, 0, 255], hover: [196, 67, 6], afterHover: [57, 33, 123],
  css: [32, 81, 131], cssChanged: [189, 127, 27], afterCss: [54, 162, 66],
  adjacent: [23, 192, 92], adjacentChanged: [163, 16, 56], afterAdjacent: [17, 93, 172],
  late: [111, 49, 129], lateChanged: [31, 126, 67], afterLate: [177, 76, 24],
  open: [39, 74, 180], overlay: [204, 49, 107], afterOpen: [45, 99, 22],
  close: [163, 133, 77], afterClose: [49, 125, 64], tint: [122, 64, 190], afterTint: [210, 108, 64],
  canvas: [176, 53, 138], canvasChanged: [12, 156, 128], afterCanvas: [127, 72, 23],
  iframe: [46, 50, 89], iframeChanged: [218, 134, 19], afterIframe: [49, 125, 64],
  field: [39, 74, 180], fieldChanged: [119, 56, 49], afterField: [74, 161, 218],
  password: [197, 86, 31], passwordChanged: [56, 104, 188], afterPassword: [115, 47, 171]
};
const dynamicScenes = [
  ["canvas", "afterCanvas"], ["iframe", "afterIframe"],
  ["field", "afterField"], ["password", "afterPassword"]
];

// The marker changes immediately when the destination is shown. A screenshot
// of the new scene cannot pass as evidence of a click on the previous one.
function fixture(stage) {
  return `<!doctype html><html lang="ja"><meta charset="utf-8"><title>合成予約画面</title>
    <link rel="icon" href="data:,"><style>
      body { margin:0; height:3500px; scroll-behavior:auto }
      #marker, #dynamic { position:fixed; left:0; top:0; width:64px; height:64px; border:0 }
      input#dynamic { box-sizing:border-box; padding:32px 0 0; font-size:10px }
      ${Object.keys(syntheticFields).map((key) => `
        body[data-stage=${key}] #dynamic { background:rgb(${colors[key]}) }
        body[data-stage=${key}] #dynamic:placeholder-shown { background:rgb(${colors[key + "Changed"]}) }`).join("")}
      button, #confirmLink { position:fixed; left:100px; top:96px; width:238px; height:72px;
        background:#172944; color:white; border:none; padding:0 }
      #confirmLink { display:none; transition:transform 150ms cubic-bezier(0,0,.2,1) }
      body[data-stage^=link] #confirmLink { display:block }
      body[data-stage^=link] #go { display:none }
      #confirmLink:active { transform:scale(.97) }
      body[data-stage=linkDrift] #confirmLink:active { transform:translateX(-60px) scale(.97) }
      body[data-stage=linkNeighbor] #panel { position:fixed; left:340px; top:96px; width:30px;
        height:30px; background:#841728; transition:transform 500ms linear }
      body[data-stage=linkNeighbor]:has(#confirmLink:active) #panel { transform:translateX(24px) }
      #save { left:200px; top:240px; width:194px }
      body:not([data-stage=filter]) #filter, body[data-stage=filter] #go { display:none }
      #filter select { position:fixed; left:100px; top:96px; width:160px; height:44px }
      #apply { left:calc(50vw - 119px); top:calc(50vh - 36px) }
      #apply, body:is([data-stage=drift],[data-stage=shrink]) #go { transition:transform 150ms cubic-bezier(0,0,.2,1) }
      #apply:active, body[data-stage=shrink] #go:active { transform:scale(.98) }
      body[data-stage=drift] #go:active { transform:translateX(-60px) scale(.98) }
      body[data-stage=changed] #go { left:160px; top:202px; height:58px }
      body[data-stage=hover] #go:hover { transform:translateX(-80px) }
      body[data-stage=tint] #go:hover { background:#556d97; color:#dbeafe; box-shadow:0 4px 12px #1234 }
      body[data-stage=adjacent] #panel { position:fixed; left:344px; top:96px; width:34px;
        height:34px; background:rgb(${colors.adjacent}) }
      body[data-stage=adjacent]:has(#go:hover) #panel { background:rgb(${colors.adjacentChanged}) }
      img#dynamic, #dynamic[popover] { pointer-events:none }
      #dynamic[popover] { margin:0; padding:0; background:rgb(${colors.overlay}) }
      body[data-stage=detail] #go, body:not([data-stage=detail]) #save { display:none }
    </style>
    <body><div id="marker"></div>
    <a id="confirmLink" role="link" href="/afterLink"><span>予約内容を確認</span></a>
    <div id="panel"></div>
    <button id="go">次へ</button>
    <form action="/saved" method="get"><input type="hidden" name="probe" value="${canary}">
      <button id="save" type="submit">更新する</button>
    </form>
    <form id="filter" action="/filtered" method="get">
      <select name="status"><option value="">すべて</option><option value="1">仮予約</option></select>
      <button id="apply" type="submit">絞り込む</button>
    </form>
    <script>
      const palette = ${JSON.stringify(colors)};
      const fields = ${JSON.stringify(syntheticFields)};
      const color = name => "rgb(" + palette[name].join(",") + ")";
      const style = document.styleSheets[0];
      const marker = style.cssRules[style.insertRule("#marker {}")].style;
      window.paint = name => { marker.backgroundColor = color(name); };
      window.show = name => { document.body.dataset.stage = name; paint(name); };
      window.addDynamic = async kind => {
        const layer = document.createElement(fields[kind] ? "input" : kind);
        layer.id = "dynamic";
        layer.width = layer.height = 64;
        document.body.dataset.stage = kind;
        if (kind === "canvas") {
          document.body.append(layer);
          const ctx = layer.getContext("2d");
          window.repaint = name => { ctx.fillStyle = color(name); ctx.fillRect(0, 0, 64, 64); };
        } else if (kind === "iframe") {
          const ready = new Promise(resolve => { layer.onload = resolve; });
          layer.srcdoc = "<!doctype html><body style='margin:0'></body>";
          document.body.append(layer);
          await ready;
          window.repaint = name => { layer.contentDocument.body.style.backgroundColor = color(name); };
        } else {
          layer.type = kind === "password" ? "password" : "text";
          layer.placeholder = " ";
          layer.defaultValue = fields[kind];
          document.body.append(layer);
          // A programmatic clear emits no input/change event or attribute mutation.
          window.repaint = name => { layer.value = name === kind ? fields[kind] : ""; };
        }
        repaint(kind);
      };
      show(${JSON.stringify(stage)});
      document.querySelector("#confirmLink").onclick = (event) => {
        event.preventDefault();
        history.pushState({}, "", "/afterLink");
        show("afterLink");
      };
      const go = document.querySelector("#go");
      go.onpointerdown = () => {
        if (document.body.dataset.stage === "confirm") show("pressed");
      };
      go.onclick = () => {
        const destination = { list:"detail", changed:"confirm", pressed:"idle", idle:"switch", switch:"end",
          drift:"afterDrift", shrink:"afterShrink", hover:"afterHover", css:"afterCss", adjacent:"afterAdjacent", late:"afterLate", open:"afterOpen",
          close:"afterClose", tint:"afterTint", ...${JSON.stringify(Object.fromEntries(dynamicScenes))} }[document.body.dataset.stage];
        if (!destination) return;
        history.pushState({}, "", "/" + destination + "?probe=${canary}");
        history.replaceState({ready:true}, "", location.href);
        document.querySelector("#dynamic")?.remove();
        show(destination);
        scrollTo(0, 0);
      };
    </script></body></html>`;
}

async function until(read, check, reason) {
  const end = Date.now() + 12_000;
  do {
    const value = await read();
    if (check(value)) return value;
    await delay(50);
  } while (Date.now() < end);
  throw new Error(reason);
}

// Exercise activeTab via the real MV3 action and the native side panel.
// No recorder, capture API, browser clock or storage method is replaced.
async function openPanel(context, worker, url) {
  const id = new URL(worker.url()).hostname;
  const cdp = await context.browser().newBrowserCDPSession();
  const find = async (type, url) => (await cdp.send("Target.getTargets", { filter: [{ type }] }))
    .targetInfos.find((entry) => entry.type === type && entry.url === url);
  const tab = await until(() => find("tab", url), Boolean, "Synthetic tab missing");
  await until(() => worker.evaluate(() => chrome.action.onClicked.hasListeners()), Boolean, "MV3 action missing");
  await cdp.send("Extensions.triggerAction", { id, targetId: tab.targetId });
  const panel = await until(() => find("page", `chrome-extension://${id}/sidepanel/sidepanel.html`), Boolean, "Native panel missing");
  const { sessionId } = await cdp.send("Target.attachToTarget", { targetId: panel.targetId, flatten: false });
  let seq = 0;
  const evaluate = (expression) => new Promise((resolve, reject) => {
    const id = ++seq;
    const cleanup = () => { clearTimeout(timer); cdp.off("Target.receivedMessageFromTarget", receive); };
    const receive = (event) => {
      if (event.sessionId !== sessionId) return;
      const reply = JSON.parse(event.message);
      if (reply.id !== id) return;
      cleanup();
      if (reply.error || reply.result?.exceptionDetails) reject(new Error("Panel evaluation failed"));
      else resolve(reply.result.result.value);
    };
    const timer = setTimeout(() => { cleanup(); reject(new Error("Panel timed out")); }, 5_000);
    cdp.on("Target.receivedMessageFromTarget", receive);
    cdp.send("Target.sendMessageToTarget", { sessionId,
      message: JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, returnByValue: true } })
    }).catch((error) => { cleanup(); reject(error); });
  });
  const press = async (button) => {
    await until(() => evaluate(`!!document.querySelector("#${button}:not([disabled])")?.getClientRects().length`),
      Boolean, "Recording control unavailable");
    await evaluate(`document.querySelector("#${button}").click(); true`);
  };
  return { press, evaluate };
}

// Decode only the committed images in the extension context. No screenshots
// or content from the fixture are written to the test logs or artifact files.
async function readDraft(editor) {
  return editor.evaluate(async () => {
    const { draftStore } = await import("../storage/draft-store.js");
    const draft = await draftStore.get(location.hash.slice(1));
    const images = [];
    const originals = new Map();
    for (const image of draft.screenshots) {
      const bitmap = await createImageBitmap(await (await fetch(image.dataUrl)).blob());
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d", { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0);
      const pixel = (x, y) => [...ctx.getImageData(Math.round(x * devicePixelRatio),
        Math.round(y * devicePixelRatio), 1, 1).data].slice(0, 3);
      const marker = pixel(24, 24);
      const adjacent = pixel(360, 113);
      const rect = image.annotations?.find((annotation) => annotation.type === "rectangle");
      const control = rect && [...ctx.getImageData(Math.round((rect.x + rect.width * 0.1) * bitmap.width),
        Math.round((rect.y + rect.height * 0.5) * bitmap.height), 1, 1).data].slice(0, 3);
      if (!originals.has(image.dataUrl)) originals.set(image.dataUrl, image.id);
      images.push({ id: image.id, original: originals.get(image.dataUrl), marker, adjacent, control,
        annotations: image.annotations || [] });
      bitmap.close();
    }
    return { images, steps: draft.steps };
  });
}

function checkColor(image, name) {
  assert.ok(image, `Missing ${name} image`);
  const pixel = name === "adjacentChanged" ? image.adjacent : image.marker;
  assert.ok(pixel.every((value, i) => Math.abs(value - colors[name][i]) < 14),
    `Expected ${name} pixels, received ${pixel.join(",")}`);
}

// Every scene starts with a real prepared shot. Neither the button's bounds
// nor any DOM attribute changes between that shot and these visual updates.
async function verifyVisualScenes({ target, live, ready, record, scrollDown }) {
  const prepare = async (stage) => {
    await target.mouse.move(430, 420);
    const previous = (await live()).lastShot;
    await target.evaluate((stage) => {
      window.show(stage);
      if (stage === "late") {
        const image = new Image(64, 64);
        image.id = "dynamic";
        image.src = "/delayed.svg";
        document.body.append(image);
      } else if (stage === "open" || stage === "close") {
        const panel = document.createElement("div");
        panel.id = "dynamic";
        panel.popover = "manual";
        document.body.append(panel);
        if (stage === "close") panel.showPopover();
      }
    }, stage);
    await ready(previous);
  };
  const capture = async (name, destination, source, optional = true) => {
    assert.deepEqual(await target.locator("#go").boundingBox(), { x: 100, y: 96, width: 238, height: 72 });
    await record(name, ["click", "navigation"], () => target.mouse.click(219, 132), destination, source, optional);
  };
  const color = (selector) => target.locator(selector).evaluate((node) =>
    getComputedStyle(node).backgroundColor.match(/\d+/g).map(Number));
  await prepare("css");
  await record("scroll before a CSS-only repaint", ["scroll"], scrollDown, "css");
  await target.evaluate(() => window.paint("cssChanged"));
  assert.deepEqual(await color("#marker"), colors.cssChanged);
  await capture("CSSOM edit after a scroll invalidates the earlier image", "afterCss", "cssChanged");

  await prepare("adjacent");
  await target.mouse.move(219, 132);
  assert.deepEqual(await color("#panel"), colors.adjacentChanged);
  await capture("small panel next to a stationary button changes on hover", "afterAdjacent", "adjacentChanged");

  // An unrelated hidden control must not hide the visible panel immediately
  // next to the button from the appearance check.
  await target.evaluate(() => {
    const spacer = document.createElement("span");
    spacer.hidden = true;
    document.getElementById("go").before(spacer);
  });
  await prepare("adjacent");
  await target.mouse.move(219, 132);
  assert.deepEqual(await color("#panel"), colors.adjacentChanged);
  await capture("a hidden sibling cannot mask a change beside the button", "afterAdjacent", "adjacentChanged");

  const { promise, resolve } = Promise.withResolvers();
  await target.route("**/delayed.svg", async (route) => {
    await promise;
    await route.fulfill({ contentType: "image/svg+xml",
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="rgb(${colors.lateChanged})"/></svg>` });
  }, { times: 1 });
  try {
    await prepare("late");
  } finally {
    resolve();
  }
  // The image and popovers ignore pointer events. Hit tests still see the
  // original marker, so these cases need the actual resource/toggle signals.
  await target.locator("#dynamic").evaluate(async (image) => {
    await image.decode();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await capture("image finishes loading without a layout change", "afterLate", "lateChanged");

  for (const [stage, destination, source] of [["open", "afterOpen", "overlay"], ["close", "afterClose", "close"]]) {
    await prepare(stage);
    const open = await target.locator("#dynamic").evaluate((panel) => {
      panel.togglePopover();
      return panel.matches(":popover-open");
    });
    assert.equal(open, stage === "open");
    await capture("native popover " + stage, destination, source);
  }

  // A button's own normal hover decoration should keep the prepared shot.
  await prepare("tint");
  await target.mouse.move(219, 132);
  assert.equal(await target.locator("#go").evaluate((node) => getComputedStyle(node).backgroundColor), "rgb(85, 109, 151)");
  await capture("ordinary button hover preserves the pre-click frame", "afterTint", "tint", false);
}

// A held mouse press exercises the real :active transition. A zero-delay
// automation click can skip every frame between pointerdown and pointerup.
async function verifyPressFeedback({ target, live, ready, record }) {
  const hold = async (button, scale = 0.98) => {
    const before = await button.boundingBox();
    await target.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
    await target.mouse.down();
    await button.evaluate(async (node) => {
      if (!node.matches(":active")) throw new Error("The button must be held down");
      await Promise.all(node.getAnimations().map((animation) => animation.finished));
    });
    const held = await button.boundingBox();
    assert.ok(Math.abs(held.width / before.width - scale) < 0.0001, "The press did not shrink the control");
    return held.x + held.width / 2 - (before.x + before.width / 2);
  };
  await target.evaluate(() => window.show("filter"));
  const start = Date.now();
  let captured;
  await record("select status in a GET form", ["input"], async () => {
    const baseline = (await live()).events.length;
    await target.selectOption("#filter select", "1");
    const state = await until(live, (current) => current?.events.length > baseline && !current.pending, "Selection did not settle");
    captured = state.lastShot;
    assert.ok(captured >= start, "The selection itself needs a new photograph");
  }, "filter");
  await delay(Math.max(0, 5000 - (Date.now() - start)));
  assert.equal((await live()).lastShot, captured, "A matching selection must not consume a second photograph");
  await record("held submit uses the unscaled frame after a selection", ["click", "navigation"], async () => {
    assert.ok(Math.abs(await hold(target.locator("#apply"))) < 0.01);
    await target.mouse.up();
  }, "filtered", "filter");

  // A style-only repaint after the selection lacks a mutation event.
  // Do not put the earlier selection pixels on the next step.
  await target.evaluate(() => window.show("filter"));
  await record("select before repaint", ["input"], () => target.selectOption("#filter select", "1"), "filter");
  await target.evaluate(() => window.paint("cssChanged"));
  await record("different scene after select", ["click", "navigation"],
    () => target.locator("#apply").click(), "filtered", "cssChanged", true);

  // Neither translation nor an update outside the scaled button qualifies.
  for (const [stage, destination] of [["drift", "afterDrift"], ["shrink", "afterShrink"]]) {
    await target.mouse.move(430, 420);
    const previous = (await live()).lastShot;
    await target.evaluate((name) => window.show(name), stage);
    await ready(previous);
    const offset = await hold(target.locator("#go"));
    assert.ok(Math.abs(offset - (stage === "drift" ? -60 : 0)) < 0.01);
    if (stage === "shrink") await target.evaluate(() => window.paint("shrinkChanged"));
    await record(stage === "drift" ? "button moves sideways during press" : "panel repaints during press",
      ["click", "navigation"], () => target.mouse.up(), destination, stage === "drift" ? "drift" : "shrinkChanged", true);
  }

  // The reservation link uses a real href and the same feedback as a button.
  // A rejected ticket preserves the live, contracted click rectangle, never
  // the full-width rectangle from the earlier photograph.
  for (const [stage, name] of [
    ["link", "a held native link uses its original frame"],
    ["linkDrift", "a translating link cannot use the original frame"],
    ["linkBare", "an anchor without href cannot claim native link feedback"],
    ["linkNeighbor", "movement beside a held link invalidates the scene"]
  ]) {
    await target.mouse.move(430, 420);
    const previous = (await live()).lastShot;
    await target.evaluate((stage) => {
      const link = document.querySelector("#confirmLink");
      if (stage === "linkBare") link.removeAttribute("href");
      else link.setAttribute("href", "/afterLink");
      window.show(stage);
    }, stage);
    await ready(previous);
    const link = target.locator("#confirmLink");
    const before = await link.boundingBox();
    await record(name, ["click", "navigation"], async () => {
      const offset = await hold(link, 0.97);
      assert.ok(Math.abs(offset - (stage === "linkDrift" ? -60 : 0)) < 0.01);
      if (stage === "linkNeighbor") assert.ok((await target.locator("#panel").boundingBox()).x > 340);
      await target.mouse.up();
    }, "afterLink", stage, stage !== "link");
    const click = (await live()).events.findLast((event) => event.kind === "click");
    assert.ok(Math.abs(click.clickTarget.width / before.width - (stage === "link" ? 1 : 0.97)) < 0.0001, name);
  }
}

async function verifyDynamicScenes(t, { target, live, ready, record, click }) {
  // No top-level DOM mutation or user input event explains these changes.
  // Check the live marker before and after the isolated repaint or clear.
  for (const [kind, destination] of dynamicScenes) {
    await target.mouse.move(430, 420);
    const beforeLayer = (await live()).lastShot;
    await target.evaluate((kind) => window.addDynamic(kind), kind);
    await target.mouse.move(219, 132);
    if (kind === "field") {
      // Exercise invalidation of a real, settled frame with a default field
      // value. A blanket rejection of the whole fixture cannot pass this.
      await ready(beforeLayer);
    } else {
      await delay(1100);
      const afterLayer = (await live()).lastShot;
      await t.test("no speculative capture with a visible " + kind, () => assert.equal(afterLayer, beforeLayer));
    }
    const source = kind + "Changed";
    const actual = await target.evaluate(async (name) => {
      const layer = document.querySelector("#dynamic");
      const sample = () => {
        if (layer.tagName === "CANVAS") return [...layer.getContext("2d").getImageData(24, 24, 1, 1).data].slice(0, 3);
        const node = layer.contentDocument?.body || layer;
        return node.ownerDocument.defaultView.getComputedStyle(node).backgroundColor.match(/\d+/g).map(Number);
      };
      const before = sample();
      window.repaint(name);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return [before, sample()];
    }, source);
    // Brave can vary a channel by one when reading a page canvas.
    for (const [i, expected] of [kind, source].entries()) {
      assert.ok(actual[i].length === 3 && actual[i].every((value, index) => Math.abs(value - colors[expected][index]) <= 1),
        "The live marker must match the fixture state " + expected);
    }
    await record(kind + " update", ["click", "navigation"], click, destination, source, true);
  }
}

// Stop only the worker belonging to the isolated test extension, then let
// the next real navigation wake it. Its existing document and recorder survive.
async function restartDuringNavigation(context, worker, target) {
  const cdp = await context.browser().newBrowserCDPSession();
  const oldOrigin = await worker.evaluate(() => performance.timeOrigin);
  const { targetInfos } = await cdp.send("Target.getTargets", { filter: [{ type: "service_worker" }] });
  const own = targetInfos.find((entry) => entry.type === "service_worker" && entry.url === worker.url());
  assert.ok(own, "Recording worker missing");
  const { success } = await cdp.send("Target.closeTarget", { targetId: own.targetId });
  assert.equal(success, true);
  await cdp.detach();
  await delay(450);
  await target.evaluate(() => history.pushState({}, "", "/after-restart"));
  return until(async () => {
    const next = context.serviceWorkers().find((candidate) => candidate.url() === worker.url());
    if (!next) return null;
    const origin = await next.evaluate(() => performance.timeOrigin).catch(() => null);
    return origin && origin !== oldOrigin ? next : null;
  }, Boolean, "The recording worker did not restart");
}

async function verifyDraft(t, { images, steps, events, segments, origin, documentIds }) {
  const metadata = JSON.stringify([events, steps]);
  assert.equal(metadata.includes(canary) || metadata.includes(origin), false, "URL leaked into step metadata");
  assert.doesNotMatch(metadata, /frameToken|selectionFrame|scrollFrame|actionFrame|selectionPurpose|documentId/);
  assert.ok(Object.values(syntheticFields).every((text) => !metadata.includes(text)), "Input values leaked into step metadata");
  assert.ok(documentIds.every((id) => !metadata.includes(id)), "Document identity leaked into step metadata");
  assert.deepEqual(steps.map((s) => s.eventId), events.map((e) => e.eventId));
  assert.equal(new Set(steps.map((s) => s.eventId)).size, steps.length);
  assert.equal(images.length, steps.filter((s) => s.screenshotId).length, "Unused pre-click images were committed");
  const byId = new Map(images.map((image) => [image.id, image]));
  const imageFor = (step) => byId.get(step.screenshotId);
  assert.ok(steps.every((step) => !step.screenshotId || imageFor(step)), "Step points to a missing image");
  await t.test("scroll and following click keep independent image reviews and annotations", () => {
    const scroll = imageFor(steps[0]);
    const click = imageFor(steps[1]);
    assert.notEqual(scroll.id, click.id);
    assert.equal(scroll.original, click.original);
    assert.equal(scroll.annotations.length, 0);
    assert.equal(click.annotations.length, 1);
    assert.equal(steps[0].imageState.status, "protected");
    assert.equal(steps[1].imageState.status, "protected");
  });
  assert.equal(steps.length, segments.reduce((sum, s) => sum + s.end - s.start, 0), "Unexpected events between actions");
  for (const segment of segments) {
    const group = steps.slice(segment.start, segment.end);
    await t.test(segment.name + " — events", () => {
      assert.deepEqual(group.map((s) => s.kind), segment.kinds);
      if (group[0].kind === "scroll") assert.equal(group[0].direction, "down");
      if (group[1]?.kind === "scroll") assert.equal(group[1].direction, "up");
    });
    await t.test(segment.name + " — result", () => {
      const result = group.find((s) => s.kind === segment.kinds.at(-1) && s.screenshotId);
      checkColor(result && imageFor(result), segment.stage);
    });
    if (!segment.source) continue;
    await t.test(segment.name + " — source", () => {
      assert.equal(group[0].kind, "click");
      const image = imageFor(group[0]);
      if (segment.optional && !image) {
        assert.equal(group[0].imageState.status, "unavailable", "No safe source: " + group[0].imageState.reason);
        return; // Rejecting an unverifiable frame is safer than guessing.
      }
      checkColor(image, segment.source);
      assert.equal(image.annotations.length, 1);
      assert.equal(image.annotations[0].type, "rectangle");
      assert.ok(image.control?.every((value, i) => Math.abs(value - [23, 41, 68][i]) < 14),
        "The rectangle must contain the clicked control in the actual image");
      for (const [axis, expected] of Object.entries(segment.geometry)) {
        assert.ok(Math.abs(image.annotations[0][axis] - expected) < 0.002, `Incorrect pre-click frame ${axis}`);
      }
    });
  }
}

test("real MV3 keeps the pre-click scene and exactly one result per navigation", { timeout: 150_000 }, async (t) => {
  let loads = 0;
  const server = createServer((request, response) => {
    const path = request.url.split("?")[0];
    const stage = path === "/saved" ? (++loads === 1 ? "saved" : "reloaded") :
      path === "/filtered" ? "filtered" : path === "/other" ? "other" : "list";
    response.writeHead(200, { "Content-Type": "text/html;charset=utf-8", "Cache-Control": "no-store" });
    response.end(fixture(stage));
  });
  const profile = await mkdtemp(join(tmpdir(), "meccha-nav-"));
  let context;
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: null,
      args: ["--window-size=1366,1000", "--enable-unsafe-extension-debugging",
        `--disable-extensions-except=${extensionRoot}`, `--load-extension=${extensionRoot}`]
    });
    await context.route(/^https?:/, (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const isRecorder = (w) => w.url().endsWith("/background/service-worker.js");
    let worker = context.serviceWorkers().find(isRecorder) ||
      await context.waitForEvent("serviceworker", { predicate: isRecorder, timeout: 15_000 });
    const target = await context.newPage();
    await target.goto(`${origin}/list?probe=${canary}`);
    await target.bringToFront();
    const { press: panel } = await openPanel(context, worker, target.url());
    const live = () => worker.evaluate(async () => {
      const { activeCaptureSession: session, captureScreenshotAt } =
        await chrome.storage.session.get(["activeCaptureSession", "captureScreenshotAt"]);
      if (!session) return null;
      return { phase: session.phase, tabId: session.tabId, events: session.events,
        pending: Boolean(captureScreenshotAt?.pending) || session.events.some((event) => {
          const ref = session.stepImageRefs?.find((candidate) => candidate.eventId === event.eventId);
          return !ref || ["queued", "capturing"].includes(ref.status);
        }),
        lastShot: captureScreenshotAt?.completedAt || 0 };
    });
    await panel("start");
    const initial = await until(live, (state) => state?.phase === "recording", "Recording missing");
    const documentId = () => until(() => worker.evaluate(async (tabId) => {
      const [frame] = await chrome.scripting.executeScript({ target: { tabId },
        func: () => typeof globalThis.__mecchaManualRecorder === "function" });
      return frame?.result && frame.documentId;
    }, initial.tabId), Boolean, "No top-frame recorder");
    const first = await documentId();
    const ready = async (lastShot) => {
      await until(live, (state) => state?.lastShot > lastShot && !state.pending, "No new frame for the changed scene");
      await delay(150); // Allow the post-capture viewport check to complete.
    };
    await ready(0);
    assert.equal((await live()).events.length, 0, "Preparation must not create a step");
    const segments = [];
    const record = async (name, kinds, act, stage, source, optional = false) => {
      const start = (await live()).events.length;
      const geometry = source && await target.locator("button:visible, #confirmLink:visible").evaluate((button) => {
        const { left, top, width, height } = button.getBoundingClientRect();
        return { x: left / innerWidth, y: top / innerHeight, width: width / innerWidth, height: height / innerHeight };
      });
      await act();
      await target.locator(`body[data-stage="${stage}"]`).waitFor({ state: "attached", timeout: 5_000 });
      // Wait through the real 40ms history / 250ms scroll timers and the
      // 500ms screenshot budget. A delayed write restarts the quiet period.
      let previous, quietSince;
      const state = await until(live, (value) => {
        const key = [value?.events.length, value?.pending, value?.lastShot].join("/");
        if (key !== previous) { previous = key; quietSince = Date.now(); }
        return value?.events.length > start && !value.pending && Date.now() - quietSince >= 800;
      }, "Action or image did not settle for " + name);
      assert.equal(state.phase, "recording");
      segments.push({ name, kinds, start, end: state.events.length, geometry, source, stage, optional });
    };
    const click = () => target.locator("button:visible").click();
    const scrollDown = async () => {
      await target.mouse.wheel(0, 320);
      await target.waitForFunction(() => scrollY >= 200);
    };
    let scrollShot;
    await record("explicit wheel scroll", ["scroll"], async () => {
      await scrollDown();
      const state = await until(live, (value) => value?.events.length && !value.pending,
        "No committed scroll photograph");
      scrollShot = state.lastShot;
    }, "list");
    assert.equal((await live()).lastShot, scrollShot, "An unchanged scroll must not trigger a second photograph");
    await record("SPA push + replace + automatic return to top", ["click", "navigation"], click, "detail", "list");
    assert.equal(await target.evaluate(() => scrollY), 0);
    assert.equal(await documentId(), first);
    await record("form submission into a new document", ["click", "navigation"], click, "saved", "detail");
    const second = await documentId();
    assert.notEqual(second, first);
    const beforeReload = target.url();
    await record("reload at the same URL", ["navigation"], () => target.reload(), "reloaded");
    assert.equal(target.url(), beforeReload);
    assert.notEqual(await documentId(), second);
    await verifyPressFeedback({ target, live, ready, record });

    // A settled DOM change must cause a fresh preparation, not reuse of the
    // previous color. A mutation on pointerdown must invalidate even sooner.
    const previous = (await live()).lastShot;
    await target.evaluate(() => window.show("changed"));
    await ready(previous);
    await record("fresh pre-click pixels after mutation", ["click", "navigation"], click, "confirm", "changed");
    await record("mutation between pointerdown and click", ["click", "navigation"], click, "idle", "pressed", true);

    // Updating the div through CSSOM produces no MutationObserver record.
    // Keep the pointer still so pointerover cannot renew the idle frame.
    const beforeIdle = (await live()).lastShot;
    await target.evaluate(() => window.show("idle"));
    await ready(beforeIdle);
    const idleShot = (await live()).lastShot;
    await target.evaluate(() => window.paint("expired"));
    await delay(8250);
    assert.equal((await live()).lastShot, idleShot, "An idle page must not continuously refresh pre-click images");
    await record("expired pre-click image", ["click", "navigation"], click, "switch", "expired", true);

    const other = await context.newPage();
    await other.goto(origin + "/other");
    await other.bringToFront();
    const active = () => worker.evaluate(async (id) => (await chrome.tabs.get(id)).active, initial.tabId);
    await until(active, (value) => value === false, "Original tab must be inactive");
    const inactive = await live();
    await other.locator("#go").click();
    await target.evaluate(() => window.paint("returned"));
    await delay(650);
    assert.equal((await live()).events.length, inactive.events.length, "A click in the other tab was recorded");
    await target.bringToFront();
    await until(active, Boolean, "Original tab did not reactivate");
    await record("no image from another tab or a previous activation", ["click", "navigation"], click, "end", "returned", true);

    const lastDocument = await documentId();
    await record("hash change without a click", ["navigation"],
      () => target.evaluate(() => { location.hash = "preview"; }), "end");
    assert.equal(new URL(target.url()).hash, "#preview");
    await record("back with popstate and hashchange", ["navigation"], () => target.goBack(), "end");
    assert.equal(new URL(target.url()).hash, "");
    assert.equal(await documentId(), lastDocument);
    await record("scroll down before independent navigation", ["scroll"], scrollDown, "end");
    await record("deliberate return to top immediately after history change", ["navigation", "scroll"], async () => {
      await target.evaluate(() => history.pushState({}, "", "/manual-scroll"));
      await delay(70);
      await target.mouse.wheel(0, -600);
      await target.waitForFunction(() => scrollY === 0);
    }, "end");

    // The same button moves with CSS alone. The actual hit point remains
    // inside it, but its new left edge was empty in the prepared image.
    await target.mouse.move(430, 420);
    const preHover = (await live()).lastShot;
    await target.evaluate(() => window.show("hover"));
    await ready(preHover);
    assert.equal((await target.locator("#go").boundingBox()).x, 100);
    await target.mouse.move(219, 132);
    await target.waitForFunction(() => document.querySelector("#go").getBoundingClientRect().left === 20);
    await record("CSS-only hover movement", ["click", "navigation"],
      () => target.mouse.click(219, 132), "afterHover", "hover", true);

    await verifyVisualScenes({ target, live, ready, record, scrollDown });
    await verifyDynamicScenes(t, { target, live, ready, record, click });
    await record("same-document navigation after worker restart", ["navigation"], async () => {
      worker = await restartDuringNavigation(context, worker, target);
    }, "afterPassword");
    assert.equal(await documentId(), lastDocument);

    const final = await live();
    const leakedInput = await worker.evaluate(async (canaries) => {
      const state = JSON.stringify([await chrome.storage.session.get("activeCaptureSession"),
        await chrome.storage.local.get("captureRecoveryJournal")]);
      return canaries.some((text) => state.includes(text));
    }, Object.values(syntheticFields));
    assert.equal(leakedInput, false, "A field value entered session or recovery metadata");
    const editorOpened = context.waitForEvent("page", { timeout: 15_000 });
    await panel("finish");
    const editor = await editorOpened;
    await editor.waitForSelector("#steps li", { timeout: 10_000 });
    const { images, steps } = await readDraft(editor);
    await verifyDraft(t, { images, steps, events: final.events, segments, origin, documentIds: [first, second, lastDocument] });
  } finally {
    await context?.close();
    await new Promise((resolve) => server.close(resolve));
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("native side panel records phone and tablet orientations and restores the original window", { timeout: 90_000 }, async () => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html;charset=utf-8" });
    response.end('<!doctype html><meta charset="UTF-8"><button>保存</button>');
  });
  const profile = await mkdtemp(join(tmpdir(), "meccha-size-"));
  let context;
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium", headless: true, viewport: null,
      args: ["--window-size=1180,900", "--screen-info={2560x1440}", "--enable-unsafe-extension-debugging",
        `--disable-extensions-except=${extensionRoot}`, `--load-extension=${extensionRoot}`]
    });
    await context.route(/^https?:/, (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const isRecorder = (worker) => worker.url().endsWith("/background/service-worker.js");
    const worker = context.serviceWorkers().find(isRecorder) ||
      await context.waitForEvent("serviceworker", { predicate: isRecorder, timeout: 15_000 });
    const target = await context.newPage();
    await target.goto(origin);
    await target.bringToFront();
    const { press, evaluate } = await openPanel(context, worker, target.url());
    const bounds = () => worker.evaluate(async () => {
      const { left, top, width, height, state } = await chrome.windows.getCurrent();
      return [left, top, width, height, state];
    });
    const original = await bounds();
    const active = () => worker.evaluate(async () => (await chrome.storage.session.get("activeCaptureSession")).activeCaptureSession);
    for (const [mode, minWidth, maxWidth, height] of [
      ["smartphonePortrait", 390, 480, 844], ["smartphoneLandscape", 844, 844, 390],
      ["tabletPortrait", 768, 768, 1024], ["tabletLandscape", 1024, 1024, 768]
    ]) {
      await until(() => evaluate('Boolean(document.querySelector("#mode:enabled")?.getClientRects().length && innerWidth)'), Boolean, "Mode unavailable");
      await evaluate(`document.getElementById("mode").value = "${mode}"`);
      await target.evaluate(() => {
        window.recordingSizes = [[innerWidth, innerHeight]];
        window.onresize = () => window.recordingSizes.push([innerWidth, innerHeight]);
      });
      await press("start");
      const session = await until(active, (state) => state?.phase === "recording", "Could not start " + mode).catch(async (error) => {
        const sizes = await target.evaluate(() => window.recordingSizes.slice(-6));
        const panel = await evaluate('[innerWidth,innerHeight,document.getElementById("status").textContent]');
        throw new Error(error.message + " " + JSON.stringify({ sizes, panel, bounds: await bounds() }));
      });
      const size = await target.evaluate(() => ({ width: innerWidth, height: innerHeight }));
      assert.equal(session.mode, mode);
      assert.deepEqual(session.startViewport, size);
      assert.ok(size.width >= minWidth - 4 && size.width <= maxWidth + (minWidth === maxWidth ? 4 : 0), mode);
      assert.ok(Math.abs(size.height - height) <= 4, mode);
      await until(() => evaluate('document.getElementById("modeBadge").textContent'),
        (label) => label.includes(`${size.width} × ${size.height}`), "Missing measured dimensions");
      await target.locator("button").click();
      await until(active, (s) => s?.stepImageRefs?.some((image) => image.status === "protected"), "Image missing " + mode);
      await press("cancel");
      await evaluate('document.querySelector("#discardDialog[open] [value=discard]").click(); true');
      await until(active, (s) => !s, "Did not stop " + mode);
      assert.deepEqual(await bounds(), original, mode);
    }
  } finally {
    await context?.close();
    await new Promise((resolve) => server.close(resolve));
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
