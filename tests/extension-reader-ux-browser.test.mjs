import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { resolve, sep } from "node:path";
import { chromium, assertPracticeControl, assertPracticeSlice } from "./support/test-browser.mjs";

// Real editor modules and local draft store, with a synthetic two-frame
// exercise. Fulfill requests in memory instead of starting a remote service.
async function withReader(run, { overlap = false, wide = false, stepCount = 3, finalCheck = false, finalImage = "ready", cropped = false, description = "", firstHeading = "", lastInstruction = "" } = {}) {
  const root = fileURLToPath(new URL("../apps/extension/", import.meta.url));
  const base = "http://127.0.0.1:17041";
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium", headless: true, hasTouch: true, reducedMotion: "reduce",
    viewport: { width: 320, height: 680 }
  });
  try {
    const page = await context.newPage();
    const failures = [];
    page.setDefaultTimeout(7000);
    page.on("pageerror", e => failures.push(e.name));
    await context.route(/^https?:/, route => {
      const url = new URL(route.request().url());
      const path = resolve(root, "." + url.pathname);
      if (url.origin !== base || !path.startsWith(resolve(root) + sep)) {
        failures.push("unexpected request");
        return route.abort();
      }
      if (url.pathname === "/seed") return route.fulfill({ contentType: "text/html", body: "<!doctype html>" });
      return route.fulfill({ path });
    });
    await page.goto(base + "/seed");
    await page.evaluate(async ({ overlap, wide, stepCount, finalCheck, finalImage, cropped, description, firstHeading, lastInstruction }) => {
      const { draftStore } = await import("/storage/draft-store.js");
      const sheet = document.createElement("canvas");
      const heading = cropped ? "「予約を更新しました。」と、予約名の横の「確定」を確認します。" : "日付と状態を確認します。";
      sheet.width = 1200; sheet.height = cropped ? 220 : 680;
      const ctx = sheet.getContext("2d");
      ctx.fillStyle = "#f1f7f7"; ctx.fillRect(0, 0, sheet.width, sheet.height);
      const frame = { type: "rectangle", color: "#a14eba", width: .13, height: .1, strokeWidth: 4 };
      if (wide) {
        ctx.fillStyle = "#087f7a"; ctx.fillRect(50, 530, 66, 18);
        ctx.fillStyle = "#d24452"; ctx.fillRect(80, 570, 56, 25);
        ctx.fillStyle = "#086762"; ctx.fillRect(530, 570, 116, 25);
        ctx.fillStyle = "#5e46ac"; ctx.fillRect(1050, 570, 62, 25);
      }
      await draftStore.put({
        id: "reader-ux", title: "架空予約の練習", description,
        steps: [
          { id: "step-1", order: 1, instruction: (firstHeading || heading) + "\nまだ変更は保存されていません。", screenshotId: "screen" },
          ...Array.from({ length: stepCount - 2 }, (_, i) => ({
            id: "step-" + (i + 2), order: i + 2, instruction: "説明を読みます。",
            ...(finalImage === "deferredMiddle" ? { screenshotId: "result" } : {})
          })),
          { id: "step-" + stepCount, order: stepCount, instruction: lastInstruction || "最後にもう一度確認します。", screenshotId: finalCheck ? "result" : "screen",
            ...(finalImage === "failed" ? { imageState: { status: "failed", version: 1 } } : {}) }
        ].slice(0, stepCount),
        screenshots: [{
          id: "screen", dataUrl: sheet.toDataURL(),
          masks: wide ? [{ id: "mask", x: .06, y: .83, width: .07, height: .055 }] :
            [{ id: "mask", x: .82, y: .71, width: .07, height: .07 }],
          annotations: [wide ? { ...frame, id: "field", x: .035, y: .82, width: .91, height: .072 } : { ...frame, id: "first", x: .04, y: .1 },
            { ...frame, id: "second", x: overlap ? .041 : .79, y: overlap ? .101 : .7 }]
        }, ...(finalCheck || finalImage === "deferredMiddle" ? [{ id: "result", dataUrl: sheet.toDataURL("image/jpeg"), masks: [], annotations: [] }] : [])]
      });
    }, { overlap, wide, stepCount, finalCheck, finalImage, cropped, description, firstHeading, lastInstruction });
    await page.goto(base + "/editor/editor.html#reader-ux");
    await page.locator(".step-article").waitFor();
    const read = () => page.evaluate(async () => (await import("/storage/draft-store.js")).draftStore.get("reader-ux"));
    const saved = await read();
    if (finalImage === "deferred" || finalImage === "deferredMiddle") await page.evaluate(() => {
      const gate = new Promise(resolve => { window.finishImage = resolve; });
      const decode = HTMLImageElement.prototype.decode;
      HTMLImageElement.prototype.decode = async function () {
        if (this.src.startsWith("data:image/jpeg") && !await gate) throw new Error("synthetic image unavailable");
        return decode.call(this);
      };
    });
    await page.locator("#previewManual").click();
    const start = page.locator("#readerPractice");
    await assertPracticeEntry(start);
    await start.click();
    await page.locator(".reader-detail-action").waitFor();
    await run(page);
    assert.deepEqual(await read(), saved);
    assert.deepEqual(failures, []);
  } finally { await context.close(); }
}

async function assertPracticeEntry(toggle) {
  await toggle.waitFor();
  assert.ok(await toggle.evaluate(button => {
    const r = button.getBoundingClientRect();
    return r.width >= 44 && r.height >= 44 && r.right <= innerWidth &&
      button.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  }), "the practice and resume controls must offer a 44px touch target at 320px");
}

const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

test("a short overview opens the first instruction before advancing to step two", { timeout: 25000 }, async () => {
  await withReader(async page => {
    const scroll = page.locator("#readerScroll");
    const heading = page.locator("#reader-heading-0");
    const next = page.locator("#readerNext");
    const checkFirst = async () => {
      await settle(page);
      assert.equal(await page.locator("#readerPosition").textContent(), "手順 1 / 3");
      assert.ok(await heading.evaluate(el => {
        const view = document.getElementById("readerScroll").getBoundingClientRect();
        const box = el.getBoundingClientRect();
        return box.top >= view.top && box.bottom <= view.bottom;
      }), "show the first instruction");
      assert.equal(await next.innerText(), "次へ");
    };
    await page.setViewportSize({ width: 480, height: 320 });
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.locator("#manualPreview").waitFor({ state: "hidden" });
    await page.locator("#previewManual").click();
    await settle(page);
    assert.ok(await heading.evaluate(el =>
      el.getBoundingClientRect().top >= document.getElementById("readerScroll").getBoundingClientRect().bottom));
    assert.equal(await next.innerText(), "手順1へ");
    await next.tap();
    await checkFirst();
    await next.click();
    assert.equal(await page.locator("#readerPosition").textContent(), "手順 2 / 3");
    await page.locator("#readerPrev").click();
    await checkFirst();
    await scroll.evaluate(el => { el.scrollTop = 0; });
    await settle(page);
    assert.equal(await next.getAttribute("aria-label"), "手順1へ");
    await scroll.focus();
    await page.keyboard.down("ArrowRight");
    await page.keyboard.down("ArrowRight");
    await page.keyboard.up("ArrowRight");
    await checkFirst();
    await page.setViewportSize({ width: 500, height: 320 });
    await checkFirst();
    await scroll.press("ArrowRight");
    assert.equal(await page.locator("#readerPosition").textContent(), "手順 2 / 3");
    await page.locator("#readerPicker").selectOption({ index: 0 });
    await checkFirst();
    await scroll.evaluate(el => { el.scrollTop = 0; });
    await page.setViewportSize({ width: 500, height: 860 });
    await settle(page);
    assert.equal(await next.innerText(), "次へ", "large screens need no extra press");
  }, { description: "研修では12月28日が「今日」です。翌29日10時の予約で、日時・顧客・担当者を確認します。この教材では練習用の予約を使います。\n実際の予約は変更されません。" });
});

test("a partially visible condition in the first heading is not mistaken for a complete step", { timeout: 45000 }, async () => {
  const condition = "予約日時と顧客名と担当者を照合し、重複の警告がないことと、予約名と担当者の両方が一致したことを確認した場合だけ「予約を確定」を押します。";
  for (const stepCount of [1, 3]) {
    await withReader(async page => {
      const reader = page.locator("#readerScroll");
      assert.equal(await reader.evaluate(el => el.scrollTop), 0);
      await reader.press("Tab");
      assert.ok(await page.locator(".reader-detail-action:focus").count(), "Tab reaches the action behind the instruction");
      assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 0);
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await page.locator("#manualPreview").waitFor({ state: "hidden" });
      await page.setViewportSize({ width: 390, height: 480 });
      await page.locator("#previewManual").click();
      const next = page.locator("#readerNext");
      const heading = page.locator("#reader-heading-0");
      const measure = () => heading.evaluate(el => {
        const view = document.getElementById("readerScroll").getBoundingClientRect();
        const box = el.getBoundingClientRect();
        return { top: box.top - view.top, visible: view.bottom - box.top, height: box.height };
      });
      await settle(page);
      // Scroll within one layout. Resizing across a compact header
      // breakpoint can move this heading after its position was measured.
      const start = await measure();
      await page.locator("#readerScroll").evaluate((el, delta) => { el.scrollTop += delta; }, 60 - start.visible);
      await settle(page);
      const partial = await measure();
      assert.ok(partial.visible >= 50 && partial.visible < partial.height);
      assert.equal(await next.innerText(), "手順1へ");
      assert.ok(await next.isEnabled());
      await next.focus();
      await page.keyboard.down("Enter");
      await page.keyboard.down("Enter");
      await page.keyboard.up("Enter");
      await settle(page);
      const aligned = await measure();
      assert.ok(aligned.top >= 0 && aligned.top <= 50);
      assert.equal(await page.locator("#readerPosition").textContent(), "手順 1 / " + stepCount);
      if (stepCount === 1) {
        assert.ok(aligned.visible >= aligned.height);
        assert.ok(await next.isDisabled());
        assert.equal(await page.locator("#readerScroll:focus").count(), 1);
      } else {
        assert.ok(aligned.visible < aligned.height, "this instruction is taller than the reading area");
        assert.equal(await next.innerText(), "次へ");
        await next.click();
        assert.equal(await page.locator("#readerPosition").textContent(), "手順 2 / 3");
      }
    }, {
      stepCount, description: Array(14).fill("架空の明日の予約を確認します。").join("\n"),
      firstHeading: condition.repeat(stepCount === 1 ? 2 : 7)
    });
  }
});

test("the first check below a visible heading remains one tap away", { timeout: 25000 }, async () => {
  await withReader(async page => {
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.locator("#manualPreview").waitFor({ state: "hidden" });
    await page.setViewportSize({ width: 390, height: 1080 });
    await page.locator("#previewManual").click();
    const next = page.locator("#readerNext");
    const measure = () => page.locator("#readerSteps .reader-context").first().evaluate(el => {
      const view = document.getElementById("readerScroll").getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return { top: box.top - view.top, remaining: view.bottom - box.bottom, height: box.height };
    });
    await settle(page);
    assert.equal(await next.innerText(), "次へ");
    await page.setViewportSize({ width: 390, height: 480 });
    await settle(page);
    const start = await measure();
    await page.locator("#readerScroll").evaluate((el, delta) => { el.scrollTop -= delta; },
      start.remaining + start.height / 2);
    await settle(page);
    const partial = await measure();
    assert.ok(partial.top > 0 && partial.remaining < 0 && partial.remaining > -partial.height, "only the check is cut off");
    assert.equal(await next.innerText(), "手順1へ");
    await next.tap();
    await settle(page);
    const aligned = await measure();
    assert.ok(aligned.top > 0 && aligned.remaining >= 0);
    assert.equal(await page.locator("#readerPosition").textContent(), "手順 1 / 3");
    assert.equal(await next.innerText(), "次へ");
  }, {
    description: Array(12).fill("明日の仮予約を確認します。").join("\n"),
    firstHeading: "「明日」を選びます。\n日付が翌日に切り替わったことを確認します。"
  });
});

test("keyboard practice goes from 200 entries to the content and back through the current step", { timeout: 35000 }, async () => {
  await withReader(async page => {
    const start = page.locator("#readerPractice");
    const key = async (name, expected) => {
      await page.keyboard.press(name);
      assert.equal(await page.locator(expected + ":focus").count(), 1, name + " goes to " + expected);
    };
    const current = '#readerToc [aria-current="step"]';
    const checkStep = async number => {
      assert.equal(await page.locator("#readerPosition").innerText(), "手順 " + number + " / 200");
      assert.deepEqual(await page.locator("#readerToc button").evaluateAll(buttons =>
        buttons.flatMap((button, i) => button.tabIndex === 0 ? [i + 1] : [])), [number]);
      assert.equal(await page.locator(current).getAttribute("tabindex"), "0");
    };
    await page.setViewportSize({ width: 1366, height: 850 });
    await start.click();
    assert.equal(await page.locator("#readerPractice:focus").count(), 1, "pointer keeps the toggle");
    await key("Enter", "#readerScroll");
    await page.locator(".reader-target").waitFor();
    assert.match(await page.locator("#practicePrompt").textContent(), /Tab/);
    await key("Tab", ".reader-target");
    assert.match(await page.locator("#practicePrompt").textContent(), /Enter/);
    await key("Shift+Tab", "#readerScroll");
    assert.match(await page.locator("#practicePrompt").textContent(), /Tab/);
    await key("Shift+Tab", current);
    await checkStep(1);
    await key("End", current);
    await checkStep(200);
    await key("ArrowUp", current);
    await checkStep(199);
    await key("Tab", "#readerScroll");
    await key("Shift+Tab", current);
    await key("Shift+Tab", "#readerPractice");
    await key("Space", "#readerPractice");
    assert.equal(await start.getAttribute("aria-label"), "練習を再開");
    await key("Tab", current);
    await key("Home", current);
    await checkStep(1);
    await key("Shift+Tab", "#readerPractice");
    await key("Space", "#readerScroll");
    await checkStep(199);
    await key("Shift+Tab", current);
    await key("ArrowDown", current);
    await page.locator(".reader-target").waitFor();
    await key("Tab", "#readerScroll");
    await key("Tab", ".reader-target");
    assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 0);
    await key("Shift+Tab", "#readerScroll");
    await key("Shift+Tab", current);
    await page.setViewportSize({ width: 390, height: 844 });
    await settle(page);
    assert.equal(await page.locator("#readerPicker:focus").count(), 1, "compact contents retains focus");
    assert.equal(await page.locator("#readerPicker").evaluate(el => el.selectedIndex), 199);
    await page.keyboard.press("ArrowUp");
    await checkStep(199);
    await page.setViewportSize({ width: 1366, height: 850 });
    await settle(page);
    assert.equal(await page.locator(current + ":focus").count(), 1, "wide contents retains focus");
    assert.ok(await page.locator(current).evaluate(el => {
      const row = el.getBoundingClientRect();
      const list = el.closest("ol").getBoundingClientRect();
      return row.top >= list.top - 1 && row.bottom <= list.bottom + 1;
    }), "the newly visible contents list shows the selected row");
    await key("Home", current);
    await key("Shift+Tab", "#readerPractice");
    await key("Enter", "#readerPractice");
    await page.setViewportSize({ width: 390, height: 844 });
    await key("Space", "#readerScroll");
    await page.locator(".reader-detail-action").waitFor();
    assert.match(await page.locator("#practicePrompt").innerText(), /Tab/);
    await key("Tab", ".reader-detail-action");
    assert.match(await page.locator("#practicePrompt").innerText(), /Enter/);
    await page.keyboard.press("Enter");
    assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 1);
    await page.keyboard.down("Escape");
    await page.keyboard.down("Escape");
    await page.keyboard.up("Escape");
    await page.locator("#readerPractice[data-resume]:focus").waitFor();
    assert.match(await page.locator("#practicePaused").innerText(), /で中断.*1 \/ /);
    await page.keyboard.press("Enter");
    assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 1);
    await page.keyboard.press("Escape");
    await page.locator("#readerPractice[data-resume]:focus").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#manualPreview").waitFor({ state: "hidden" });
  }, { stepCount: 200 });
});

test("resuming the second check clears the footer without hiding its instructions or taking focus", { timeout: 30_000 }, async () => {
  const firstHeading = [
    "更新通知と予約名の横の「確定」を確認します。",
    "片方でも欠けたら、再更新せず予約一覧に戻ります。",
    "状態で確定を選んで絞り込みます。",
    "日時・顧客・担当者が一致する1件を確認します。",
    "複数ある場合は担当者に確認します。"
  ].join("\n");
  await withReader(async page => {
    await page.setViewportSize({ width: 1280, height: 640 });
    await settle(page);
    const hit = page.locator(".reader-target");
    await hit.click();
    await page.waitForFunction(() => document.querySelector("#practiceProgress").value === 1);
    for (const keyboard of [false, true]) {
      await page.keyboard.press("Escape");
      const resume = page.locator("#readerPractice[data-resume]");
      if (keyboard) await resume.press("Enter");
      else await resume.click();
      await hit.waitFor();
      await settle(page);
      assert.equal(await page.evaluate(() => document.activeElement.id), keyboard ? "readerScroll" : "readerPractice");
      assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 1);
      const gaps = await hit.evaluate(el => {
        const view = document.querySelector("#readerScroll").getBoundingClientRect();
        return {
          header: document.querySelector("#practiceHint").getBoundingClientRect().top - view.top,
          title: document.querySelector("#reader-heading-0").getBoundingClientRect().top - view.top,
          footer: view.bottom - el.getBoundingClientRect().bottom
        };
      });
      assert.ok(gaps.footer >= 7, "the current target and its outline clear the footer: " + JSON.stringify(gaps));
      assert.ok(gaps.header >= 0 && gaps.title >= 0, "the progress and heading are still visible");
    }
    await page.keyboard.press("Tab");
    assert.equal(await hit.evaluate(el => document.activeElement === el), true);
    await page.keyboard.press("Enter");
    assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 2);
  }, { firstHeading });
});

test("resuming with a long instruction keeps its first line at the top", { timeout: 25_000 }, async () => {
  await withReader(async page => {
    await page.setViewportSize({ width: 1280, height: 640 });
    const hit = page.locator(".reader-target");
    await hit.click();
    await page.keyboard.press("Escape");
    await page.locator("#readerPractice[data-resume]").click();
    await hit.waitFor();
    await settle(page);
    assert.equal(await page.locator("#readerScroll").evaluate(el => el.scrollTop), 0);
    assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 1);
  }, { firstHeading: "更新の結果を確認します。\n" + "日時と顧客と担当者を確認します。\n".repeat(15) });
});

test("a shallow practice pane shows the enlarged action before the first tap", { timeout: 25_000 }, async () => {
  await withReader(async page => {
    const action = page.locator(".reader-detail-action");
    // Reserve room for a non-overlay scrollbar, including on overlay-only hosts.
    await page.addStyleTag({ content: "@media (width:334px){ #readerScroll{border-inline-end:16px solid transparent} #practicePrompt{letter-spacing:.04em} }" });
    for (const [width, height] of [[416,320], [390,320], [360,320], [320,320], [334,320], [479,350]]) {
      await page.setViewportSize({ width, height });
      await action.waitFor();
      await settle(page);
      assert.ok(await action.evaluate(button => {
        const rect = button.getBoundingClientRect();
        const field = button.querySelector("canvas").getBoundingClientRect();
        const portal = document.querySelector("#readerScroll").getBoundingClientRect();
        return rect.top >= portal.top && rect.bottom <= portal.bottom && field.height >= 68 &&
          [rect.top + 2, rect.bottom - 2].every(y => button.contains(document.elementFromPoint(rect.left + rect.width / 2, y)));
      }), width + "x" + height + " keeps the close-up above the footer");
      assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 0);
    }
    await action.tap();
    assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 1);
  }, { firstHeading: "「明日」をクリックします。" });
});

test("a short portrait screen keeps a compact second target and its action label together on resume", { timeout: 25000 }, async () => {
  await withReader(async page => {
    await page.setViewportSize({ width: 320, height: 568 });
    const detail = page.locator(".reader-detail-action");
    await detail.tap();
    await page.keyboard.press("Escape");
    await page.locator("#readerPractice[data-resume]").tap();
    await detail.waitFor();
    await settle(page);
    assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 1);
    assert.ok(await detail.evaluate(button => {
      const rect = button.getBoundingClientRect();
      const crop = button.querySelector("canvas").getBoundingClientRect();
      const pane = document.querySelector("#readerScroll").getBoundingClientRect();
      const label = document.createRange();
      label.selectNodeContents(button.lastChild);
      const text = label.getBoundingClientRect();
      return crop.height >= 84 && text.left > crop.right && rect.top >= pane.top &&
        rect.bottom <= pane.bottom && text.right <= rect.right && text.bottom <= pane.bottom;
    }), "the footer must not cover the second action");
    await detail.evaluate(button => { button.style.fontSize = "24px"; });
    assert.ok(await detail.evaluate(button => {
      const label = document.createRange();
      label.selectNodeContents(button.lastChild);
      return button.scrollWidth <= button.clientWidth &&
        label.getBoundingClientRect().top >= button.querySelector("canvas").getBoundingClientRect().bottom;
    }), "the label wraps rather than shrinking the picture at large text sizes");
    await detail.tap();
    assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 2);
  }, { firstHeading: "更新通知と予約名の横の「確定」を確認します。\n練習では通知と確定を順に押します。\n状態を確定にして絞り込みます。\n対象日の一覧に戻ります。\n日時・顧客・担当者を確認します。" });
});

test("rotating a long preview keeps the chosen article and the paused exercise independent", { timeout: 30000 }, async () => {
  await withReader(async page => {
    const picker = page.locator("#readerPicker");
    const start = page.locator("#readerPractice");
    await picker.selectOption({ index: 199 });
    await start.tap();
    const verify = async step => {
      await settle(page);
      assert.equal(await page.locator("#readerPosition").innerText(), "手順 " + step + " / 200");
      assert.match(await page.locator("#practicePaused").innerText(), /手順200で中断.*編集に戻るとリセット/);
      assert.equal(await page.locator("#reader-heading-" + (step - 1)).evaluate(el => {
        const heading = el.getBoundingClientRect();
        const viewport = document.querySelector("#readerScroll").getBoundingClientRect();
        return heading.top >= viewport.top && heading.bottom <= viewport.bottom;
      }), true);
    };
    for (const [width, height] of [[844,390], [1366,768], [320,568]]) {
      await page.setViewportSize({ width, height });
      await verify(200);
    }
    await picker.selectOption({ index: 104 });
    for (const [width, height] of [[844,390], [390,844], [1024,640]]) {
      await page.setViewportSize({ width, height });
      await verify(105);
    }
    await start.press("Enter");
    assert.equal(await page.locator("#readerPosition").innerText(), "手順 200 / 200");
  }, { stepCount: 200 });
});

test("a reduced wide image supports both a drag and a tap on the visible text", { timeout: 25000 }, async () => {
  await withReader(async page => {
    await page.setViewportSize({ width: 480, height: 320 });
    await page.locator("#readerSteps section:visible .reader-enlarge").tap();
    const view = page.locator("#zoomViewport");
    const help = page.locator("#zoomHelp");
    const canvas = page.locator("#zoomCanvas");
    const ratio = () => page.locator("#actualZoom").innerText();
    const start = await ratio();
    assert.ok(parseInt(start) < 100);
    assert.ok(await view.evaluate(n => n.scrollHeight > n.clientHeight));
    assert.match(await help.innerText(), /見たい部分を押すと拡大、ドラッグで移動/);
    const box = await view.boundingBox();
    const x = Math.round(box.x + box.width * .33), y = Math.round(box.y + box.height * .6);
    const before = await view.evaluate(n => n.scrollTop);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 40, { steps: 5 });
    await page.mouse.up();
    await settle(page);
    assert.ok(await view.evaluate(n => n.scrollTop) < before - 25, "drag pans the image");
    assert.equal(await ratio(), start, "a drag cannot turn into a click");
    const tap = async (mouse) => {
      const image = await canvas.boundingBox();
      const ax = (x - image.x) / image.width, ay = (y - image.y) / image.height;
      if (mouse) await page.mouse.click(x, y);
      else await page.touchscreen.tap(x, y);
      await settle(page);
      assert.equal(await ratio(), "100%");
      const enlarged = await canvas.boundingBox();
      // Magnification can add scrollbars and reflow the help line. Measure the
      // resulting visible area rather than the previous outer box.
      const center = await view.evaluate(n => {
        const b = n.getBoundingClientRect();
        return { x: b.left + n.clientLeft + n.clientWidth / 2, y: b.top + n.clientTop + n.clientHeight / 2 };
      });
      const dx = enlarged.x + ax * enlarged.width - center.x;
      const dy = enlarged.y + ay * enlarged.height - center.y;
      assert.ok(Math.abs(dx) < 3 && Math.abs(dy) < 3, "after zoom dx=" + dx + ", dy=" + dy);
      assert.equal(await page.locator("#practiceProgress").evaluate(n => n.value), 0);
    };
    await tap(false);
    // Reserve space even on platforms with overlay scrollbars.
    await page.addStyleTag({ content: "#zoomViewport { border-right:20px solid transparent; border-bottom:20px solid transparent }" });
    await page.locator("#zoomTarget").tap();
    await page.keyboard.press("ArrowUp");
    await settle(page);
    await tap(true);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#practiceProgress").evaluate(n => n.value), 0);
  }, { wide: true });
});

test("a wide field keeps its masked detail, label and whole location together on a small screen", { timeout: 30000 }, async () => {
  await withReader(async page => {
    const hint = page.locator("#practiceHint");
    const detail = page.locator(".reader-closeup[data-views] .reader-detail-action");
    const view = page.locator(".reader-view-switch");
    const target = page.locator(".reader-target");
    for (const [width, height] of [[320, 568], [480, 320], [844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await settle(page);
      assert.match(await hint.innerText(), /枠を押す（選択不要）[\s\S]*選択肢は開きません/);
      const back = page.locator("#backToEdit");
      const shortName = await back.evaluate(node => getComputedStyle(node, "::after").content);
      const shown = width <= 600 ? JSON.parse(shortName) : await back.innerText();
      assert.ok(shown && (await back.ariaSnapshot()).includes(shown));
      assert.doesNotMatch(await hint.innerText(), /欄/);
      assert.match(await target.getAttribute("aria-describedby"), /practiceHint/);
      assert.match(await detail.innerText(), /左側の拡大図で進む/);
      await assertPracticeSlice(target, "left");
      await assertPracticeControl(detail);
      await assertPracticeControl(view);
      assert.ok(await detail.evaluate(button => {
        const section = button.closest("section");
        const whole = section.querySelector(".reader-visual canvas"), crop = button.querySelector("canvas");
        const bounds = document.querySelector("#readerScroll").getBoundingClientRect();
        const fit = canvas => Math.min(canvas.clientWidth / canvas.width, canvas.clientHeight / canvas.height);
        return fit(crop) >= 1.5 * fit(whole) && section.querySelector(".reader-context").getBoundingClientRect().bottom <= bounds.bottom &&
          [button, section.querySelector(".reader-view-switch"), section.querySelector(".reader-target"), section.querySelector(".reader-enlarge")].every(el => {
            const r = el.getBoundingClientRect();
            return r.height >= 44 && r.width >= 44 && r.top >= bounds.top && r.bottom <= bounds.bottom &&
              el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          });
      }), "readable detail and original field at " + width);
    }
    // Check the composed crop rather than the original screenshot: label
    // visible above the field, opaque mask over its synthetic red value.
    const [label, masked] = await detail.locator("canvas").evaluate(canvas => {
      const ctx = canvas.getContext("2d");
      return [[45, 20], [65, 60]].map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]);
    });
    const tolerance = /(?:^|[\\/])brave(?:\.exe)?$/i.test(process.env.MECCHA_TEST_CHROME_PATH || "") ? 1 : 0;
    const at = x => detail.locator("canvas").evaluate((c, x) => [...c.getContext("2d").getImageData(x, 60, 1, 1).data], x);
    await view.press("Enter");
    assert.match(await detail.innerText(), /中央の拡大/);
    await assertPracticeSlice(target, "center");
    const middle = await at(80);
    await page.setViewportSize({ width:480, height:320 });
    await settle(page);
    assert.equal(await view.evaluate(button => button === document.activeElement), true);
    assert.equal(await view.getAttribute("aria-label"), "右側を見る");
    await view.tap();
    assert.match(await detail.innerText(), /右側の拡大/);
    await assertPracticeSlice(target, "right");
    const right = await at(160);
    await view.press("Space");
    assert.equal(await view.getAttribute("aria-label"), "中央を見る");
    assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 0);
    for (const [pixel, rgb] of [[label, [8, 127, 122]], [masked, [17, 24, 39]], [middle, [8, 103, 98]], [right, [94, 70, 172]], [await at(65), [17, 24, 39]]]) {
      assert.equal(pixel[3], 255);
      assert.ok(rgb.every((value, i) => Math.abs(pixel[i] - value) <= tolerance));
    }
    await page.setViewportSize({ width:390, height:844 });
    await settle(page);
    await page.emulateMedia({ reducedMotion:"no-preference" });
    await settle(page);
    const slice = target.locator(".reader-slice");
    assert.equal(await slice.evaluate(e => getComputedStyle(e).transitionDuration), "0.16s, 0.16s");
    await view.press("Enter");
    await page.emulateMedia({ reducedMotion:"reduce" });
    await settle(page);
    await assertPracticeSlice(target, "center");
    await view.press("Space");
    await view.press("Space");
    await assertPracticeSlice(target, "left");
    assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 0);
    await detail.locator("canvas").evaluate(canvas => {
      canvas.getContext("2d").drawImage = () => { throw new Error("synthetic detail failure"); };
    });
    await detail.tap();
    assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 1);
    assert.equal(await page.locator(".reader-closeup").count(), 0, "a failed next crop must not retain the previous field");
    assert.doesNotMatch(await hint.innerText(), /選択不要/);
    assert.equal(await view.count(), 0);
    assert.equal(await page.locator(".reader-slice").count(), 0);
    assert.match(await hint.innerText(), /二重枠/);
    assert.match(await target.getAttribute("aria-label"), /2\s*\/\s*2/);
    await target.press("Enter");
    assert.equal(await page.locator(".reader-closeup, .reader-target").count(), 0);
    assert.equal(await page.locator("#readerPosition").textContent(), "手順 2 / 3");
  }, { wide: true });
});

test("overlapping practice frames count one physical double tap and accept another point or keyboard press", { timeout: 30000 }, async () => {
  await withReader(async page => {
    const target = page.locator(".reader-target");
    const value = () => page.locator("#practiceProgress").evaluate(el => el.value);
    const box = await target.boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    // Click the actual screen twice, not a locator that would re-resolve a moved button.
    await page.mouse.dblclick(x, y, { delay: 10 });
    assert.equal(await value(), 1, "one double tap at the same point must not press the second frame");
    assert.match(await target.getAttribute("aria-label"), /2\s*\/\s*2/);
    await page.mouse.click(x + 14, y);
    assert.equal(await value(), 2, "a second, distinct point works immediately");
    await page.locator("#readerNext").click();
    await target.press("Enter");
    await target.press("Space");
    await page.locator("#practiceDone").waitFor();
    assert.equal(await value(), 4);
    await page.locator("#practiceReplay").click();
    await target.waitFor();
    await page.mouse.click(x + 14, y);
    assert.equal(await value(), 1, "replay starts with a fresh tap");
    await target.press("Enter");
    await page.locator("#readerNext").click();
    await target.waitFor();
    const last = await target.boundingBox();
    const tap = () => page.touchscreen.tap(last.x + last.width / 2, last.y + last.height / 2);
    await tap();
    await tap();
    assert.equal(await value(), 3, "touch input uses the same guard as a mouse");
  }, { overlap: true });
});

test("a reader can inspect both frames in landscape without advancing a paused rehearsal", { timeout: 30000 }, async () => {
  await withReader(async page => {
    const practice = page.locator("#readerPractice");
    await practice.click();
    await page.setViewportSize({ width: 390, height: 844 });
    const trigger = page.locator("#readerSteps .reader-enlarge").first();
    await trigger.click();
    const next = page.locator("#inspectNext");
    const position = page.locator("#zoomTarget");
    const frame = page.locator("#zoomViewport .inspect-outline");
    const headingFits = () => page.locator("#zoomHeading").evaluate(el => {
      const visible = el.getBoundingClientRect().height;
      el.style.webkitLineClamp = "unset";
      const natural = el.getBoundingClientRect().height;
      el.style.removeProperty("-webkit-line-clamp");
      return natural <= visible + 1;
    });
    const visibleAt = x => frame.evaluate((el, fraction) => {
      const canvas = document.querySelector("#zoomCanvas").getBoundingClientRect();
      const view = el.parentElement.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return Math.abs(box.left - canvas.left - fraction * canvas.width) <= 1 &&
        Math.abs(box.top - canvas.top - (fraction === .04 ? .1 : .7) * canvas.height) <= 1 &&
        box.left >= view.left - 1 && box.right <= view.right + 1 && box.top >= view.top - 1 && box.bottom <= view.bottom + 1;
    }, x);
    assert.equal(await visibleAt(.04), true, "the first frame is also aligned before any resize");
    await page.setViewportSize({ width: 480, height: 320 });
    await settle(page);
    assert.equal(await next.isVisible(), true);
    await next.tap();
    assert.equal(await position.innerText(), "操作箇所 2 / 2");
    assert.equal(await visibleAt(.79), true);
    assert.equal(await headingFits(), true);
    for (const [width, height] of [[521, 360], [568, 320], [600, 320], [601, 320], [844, 390], [320, 320], [320, 568]]) {
      await page.setViewportSize({ width, height });
      await settle(page);
      assert.equal(await visibleAt(.79), true, "show the entire second frame at " + width);
      assert.equal(await headingFits(), true, "keep the confirmation text at " + width);
    }
    await page.locator("#inspectPrevious").press("Enter");
    assert.equal(await position.innerText(), "操作箇所 1 / 2");
    assert.equal(await visibleAt(.04), true);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement?.classList.contains("reader-enlarge"));
    await practice.click();
    await page.locator(".reader-detail-action").waitFor();
    assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 0);
    assert.match(await page.locator(".reader-target").getAttribute("aria-label"), /1\s*\/\s*2/);
  }, { cropped: true });
});

test("phone rehearsal keeps the second target, focus, pan and fitted view through rotation", { timeout: 35000 }, async () => {
  await withReader(async page => {
    const crop = page.locator(".reader-detail-action");
    await assertPracticeControl(crop);
    const target = page.locator(".reader-target");
    assert.equal(await crop.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return rect.height >= 44 && rect.width >= 44 && rect.bottom < document.querySelector(".reader-footer").getBoundingClientRect().top;
    }), true);
    await crop.dblclick({ delay: 10 });
    assert.match(await page.locator("#practiceCount").innerText(), /1\s*\/\s*4/);
    assert.match(await target.getAttribute("aria-label"), /2\s*\/\s*2/);
    const focusedInReader = async (control, label) => {
      const result = await control.evaluate(node => {
        const view = document.getElementById("readerScroll").getBoundingClientRect();
        const r = node.getBoundingClientRect();
        return document.activeElement === node && r.top >= view.top - 1 && r.bottom <= view.bottom + 1 &&
          r.left >= view.left && r.right <= view.right && node.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      });
      assert.ok(result, label);
    };
    await settle(page);
    await focusedInReader(crop, "a second mark in the same phone close-up remains reachable");
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForFunction(() => document.activeElement === document.querySelector(".reader-target"));
    assert.equal(await crop.count(), 0);
    for (const [width, height] of [[600, 650], [601, 650], [320, 568], [568, 320]]) {
      await page.setViewportSize({ width, height });
      await settle(page);
      await focusedInReader(target, "the focused mark stays above the footer at " + width);
    }
    await target.hover();
    assert.equal(await target.evaluate(el => getComputedStyle(el.firstElementChild).backgroundColor), "rgba(0, 0, 0, 0)");
    await page.locator("#readerSteps section:visible .reader-enlarge").click();
    const reset = page.locator("#zoomTarget");
    assert.match(await reset.innerText(), /2\s*\/\s*2/);
    const visible = () => page.locator("#zoomViewport").evaluate(el => {
      const canvas = el.firstElementChild;
      const rect = el.getBoundingClientRect(), image = canvas.getBoundingClientRect();
      const x = image.left + .855 * image.width, y = image.top + .75 * image.height;
      return x > rect.left && x < rect.right && y > rect.top && y < rect.bottom;
    });
    assert.equal(await visible(), true);
    const mask = await page.locator("#zoomCanvas").evaluate(el => [...el.getContext("2d").getImageData(1026, 510, 1, 1).data]);
    assert.ok(mask[3] === 255 && mask.slice(0, 3).every((c, i) => Math.abs(c - [17, 24, 39][i]) <= 2));
    const stage = page.locator("#zoomViewport");
    await stage.evaluate(el => el.scrollTo(el.scrollWidth * .4 - el.clientWidth / 2, el.scrollHeight * .55 - el.clientHeight / 2));
    await settle(page);
    await page.setViewportSize({ width: 320, height: 680 });
    await settle(page);
    const [x, y] = await stage.evaluate(el => [
      (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth, (el.scrollTop + el.clientHeight / 2) / el.scrollHeight
    ]);
    assert.ok(Math.abs(x - .4) < .01 && Math.abs(y - .55) < .01, "rotation keeps the chosen point centered");
    assert.equal(await visible(), false);
    await reset.tap();
    assert.equal(await visible(), true, "return to the practiced mark, not the first frame");
    await page.locator("#inspectPrevious").tap();
    assert.match(await reset.innerText(), /1\s*\/\s*2/);
    assert.equal(await visible(), false);
    await page.locator("#inspectNext").tap();
    assert.equal(await visible(), true);
    await page.locator("#zoomFit").tap();
    await page.setViewportSize({ width: 480, height: 320 });
    await settle(page);
    assert.equal(await stage.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1), true);
    const help = page.locator("#zoomHelp");
    assert.equal(await help.innerText(), "見たい部分を押すと拡大");
    assert.equal(await help.evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.width > 100 && r.top >= document.querySelector("#zoomViewport").getBoundingClientRect().bottom - 1 &&
        r.bottom <= innerHeight && r.right <= document.querySelector("#zoomSmaller").getBoundingClientRect().left;
    }), true);
    const overview = await page.locator("#zoomCanvas").boundingBox();
    await page.touchscreen.tap(overview.x + overview.width * .71, overview.y + overview.height * .68);
    assert.equal(await page.locator("#actualZoom").innerText(), "100%");
    const point = await stage.evaluate(el => [
      (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth, (el.scrollTop + el.clientHeight / 2) / el.scrollHeight
    ]);
    assert.ok(Math.abs(point[0] - .71) < .02 && Math.abs(point[1] - .68) < .02, "tap on the overview centers the chosen location");
    assert.equal(await page.locator("#zoomCanvas").getAttribute("data-enlarge"), null);
    for (const width of [480, 479, 420, 419, 320]) {
      await page.setViewportSize({ width, height: 320 });
      await settle(page);
      assert.match(await help.innerText(), /矢印キー/);
      assert.equal(await help.evaluate(el => {
        const r = el.getBoundingClientRect();
        const controls = document.querySelector("#zoomSmaller").getBoundingClientRect();
        return r.width > 90 && r.height >= 16 && r.bottom <= innerHeight &&
          r.top >= document.querySelector("#zoomViewport").getBoundingClientRect().bottom - 1 &&
          (r.bottom <= controls.top || r.right <= controls.left);
      }), true, width + " keeps panning help visible without covering the image or controls");
    }
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement?.classList.contains("reader-enlarge"));
    const enlarge = page.locator("#readerSteps section:visible .reader-enlarge");
    for (const [width, height] of [[600, 650], [601, 650], [1366, 768], [320, 568], [568, 320]]) {
      await page.setViewportSize({ width, height });
      await settle(page);
      await focusedInReader(enlarge, "the zoom return button stays in view at " + width);
    }
    assert.match(await page.locator("#practiceCount").innerText(), /1\s*\/\s*4/);
  });
});

test("returning to the explanation keeps the second target and does not move the reader toolbar", { timeout: 30_000 }, async () => {
  await withReader(async page => {
    const explain = page.getByRole("button", { name: "この手順の説明へ戻る" });
    const reader = page.locator("#readerScroll");
    const detail = page.locator(".reader-detail-action");
    const heading = page.locator("#reader-heading-0");
    const state = () => page.evaluate(() => ({
      step: document.getElementById("readerPicker").selectedIndex,
      count: document.getElementById("practiceProgress").value,
      target: document.querySelector(".reader-target")?.getAttribute("aria-label")
    }));
    assert.equal(await explain.count(), 0);
    await detail.press("Enter");
    await settle(page);
    const expected = await state();
    assert.equal(expected.count, 1);
    assert.match(expected.target, /2\s*\/\s*2/);
    for (const width of [600, 601, 320]) {
      await page.setViewportSize({ width, height: 650 });
      await settle(page);
      await reader.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await settle(page);
      const clipped = await heading.evaluate(h =>
        h.getBoundingClientRect().top < document.getElementById("readerScroll").getBoundingClientRect().top - 4);
      assert.ok(clipped, "test requires a heading above the viewport at " + width);
      await assertPracticeEntry(explain);
      await assertPracticeEntry(page.locator("#readerPractice"));
      const position = () => page.locator(".reader-current").boundingBox();
      const before = await position();
      await explain.tap();
      await settle(page);
      assert.equal(await explain.count(), 0);
      assert.deepEqual(await position(), before, "the picker stays put");
      assert.equal(await heading.evaluate(h => h === document.activeElement &&
        h.getBoundingClientRect().top >= document.getElementById("readerScroll").getBoundingClientRect().top), true);
      assert.deepEqual(await state(), expected);
      await page.keyboard.press("Tab");
      assert.equal(await page.locator(".reader-detail-action:focus, .reader-target:focus").count(), 1);
      await page.keyboard.press("Home");
      assert.equal(await heading.evaluate(h => h === document.activeElement), true);
      assert.deepEqual(await state(), expected);
    }
    await page.keyboard.press("Escape");
    await page.locator("#readerPractice[data-resume]").waitFor();
    assert.equal(await explain.count(), 0);
    await page.locator("#readerPractice").click();
    await detail.waitFor();
    assert.deepEqual(await state(), expected);
  }, { firstHeading: "通知と状態を確認します。\n再更新せずに照合します。".repeat(13), stepCount: 200 });
});

test("a long phone instruction cannot repeatedly evict the painted image behind its crop", { timeout: 25000 }, async () => {
  await withReader(async page => {
    const changes = await page.evaluate(async () => {
      const root = document.querySelector("#readerScroll");
      const box = document.querySelector(".reader-visual[data-painted]");
      const note = box.parentElement.querySelector(".reader-context");
      const crop = box.parentElement.querySelector(".reader-closeup");
      // A long explanation puts the prepended close-up across the lazy
      // loader's 300px preload boundary, with the full picture just below.
      const midpoint = crop.getBoundingClientRect().top + crop.offsetHeight / 2;
      const extraLines = Math.round((root.getBoundingClientRect().bottom + 300 - midpoint) / parseFloat(getComputedStyle(note).lineHeight));
      let repaints = 0;
      const observer = new MutationObserver(events => { repaints += events.length; });
      observer.observe(box, { attributes: true, attributeFilter: ["data-painted"] });
      note.textContent += "\n確認事項".repeat(extraLines);
      for (let frame = 0; frame < 12; frame++) await new Promise(resolve => requestAnimationFrame(resolve));
      observer.disconnect();
      return repaints;
    });
    assert.equal(changes, 0, "the close-up and the screenshot must not alternate between painting and removal");
    await page.locator(".reader-detail-action").scrollIntoViewIfNeeded();
    await page.locator("#readerNext").click();
    await page.waitForFunction(() => document.querySelector("#readerSteps canvas").width === 1);
    assert.equal(await page.locator(".reader-target, .reader-closeup").count(), 0);
  });
});

test("returning to reading with Escape works after several rehearsals in the same preview", { timeout: 25_000 }, async () => {
  await withReader(async page => {
    const start = page.locator("#readerPractice");
    await page.locator(".reader-target").press("Enter");
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press("Escape");
      assert.equal(await page.locator("#manualPreview[open]").count(), 1, "pause #" + (i + 1));
      assert.equal(await page.locator("#readerPractice[data-resume]:focus").count(), 1);
      await start.press("Enter");
      assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 1);
      await page.locator(".reader-target").waitFor();
    }
  });
});

test("pause retains the final visual check after the last target was pressed", { timeout: 25_000 }, async () => {
  await withReader(async page => {
    const practice = page.locator("#readerPractice");
    const position = page.locator("#readerPosition");
    const hit = page.locator(".reader-target");
    await hit.press("Enter");
    await hit.press("Enter");
    assert.equal(await position.innerText(), "手順 2 / 2");
    assert.equal(await page.locator("#readerNext").innerText(), "結果を見る");
    await page.locator("#practiceHint[data-final-check]").waitFor();
    const prompt = page.locator("#practicePrompt");
    const count = page.locator("#practiceCount");
    const progress = page.locator("#practiceProgress");
    assert.equal(await count.innerText(), "最終確認");
    assert.match(await prompt.innerText(), /2 \/ 2 か所.*最後の内容を確認.*結果を見る/);
    assert.equal(await progress.isVisible(), false, "a full bar could be mistaken for the result");
    assert.equal(await progress.evaluate(p => p.value), 2);
    assert.equal(await page.locator("#practiceDone").isVisible(), false);
    for (const [width, height] of [[1366, 768], [844, 390], [320, 480], [320, 680]]) {
      await page.setViewportSize({ width, height });
      assert.ok(await page.locator("#practiceHint").evaluate(n => n.scrollWidth <= n.clientWidth + 1));
    }
    await page.keyboard.press("Escape");
    assert.equal(await practice.getAttribute("aria-label"), "練習を再開");
    assert.match(await page.locator("#practicePaused").innerText(), /手順2で中断.*2 \/ 2.*最終確認が残っています/);
    await page.locator("#readerPicker").selectOption({ index: 0 });
    await practice.press("Enter");
    assert.equal(await position.innerText(), "手順 2 / 2");
    assert.equal(await hit.count(), 0);
    await page.locator("#practiceHint[data-final-check]").waitFor();
    assert.equal(await count.innerText(), "最終確認");
    await page.locator("#readerPrev").press("Enter");
    assert.equal(await progress.isVisible(), true);
    assert.equal(await count.innerText(), "2 / 2 か所");
    await page.locator("#readerNext").press("Enter");
    await page.locator("#practiceHint[data-final-check]").waitFor();
    assert.equal(await count.innerText(), "最終確認");
    await page.locator("#readerNext").press("Enter");
    assert.equal(await page.locator("#practiceDone[data-complete]").isVisible(), true);
    await page.keyboard.press("Escape");
    assert.equal(await practice.getAttribute("aria-label"), "操作を練習");
    assert.equal(await page.locator("#practicePaused").isVisible(), false);
  }, { stepCount: 2, finalCheck: true });
});

test("the last visual check waits for its image and reports a failed decode instead of awarding completion", { timeout: 35_000 }, async () => {
  for (const ready of [false, true]) {
    await withReader(async page => {
      const hit = page.locator(".reader-target");
      const next = page.locator("#readerNext");
      await hit.press("Enter");
      await hit.press("Enter");
      assert.match(await page.locator("#practicePrompt").innerText(), /最後の画像を準備/);
      assert.equal(await next.isDisabled(), true);
      await next.evaluate(button => button.click());
      assert.equal(await page.locator("#practiceDone").isVisible(), false);
      await page.evaluate(value => window.finishImage(value), ready);
      await page.locator("#readerNext:enabled").waitFor();
      if (ready) {
        assert.equal(await page.locator("#practiceCount").innerText(), "最終確認");
        await page.locator("#readerSteps section:visible [data-painted]").waitFor();
      } else {
        assert.equal(await page.locator("#practiceCount").innerText(), "画像なし");
        assert.equal(await next.innerText(), "未確認で結果へ");
        assert.match(await page.locator("#practicePrompt").innerText(), /画像を表示できません/);
      }
      await next.press("Enter");
      assert.equal(await page.locator("#practiceDone[data-complete]").isVisible(), ready);
      assert.equal(await page.locator("#practiceDone > span").isVisible(), ready);
      assert.equal(await page.locator("#backToEdit[aria-description]").count(), ready ? 0 : 1);
      if (!ready) {
        assert.match(await page.locator("#practiceDone h3").innerText(), /確認できない画像/);
        assert.match(await page.locator("#practiceResult").innerText(), /2 \/ 2.*手順2の画像/);
        assert.equal(await page.locator("#practiceRead").isVisible(), false);
        await page.keyboard.press("Escape");
        const pause = await page.locator("#practicePaused").innerText();
        assert.match(pause, /練習結果で中断.*画像の確認/);
        assert.doesNotMatch(pause, /残り0/);
        const resume = page.locator("#readerPractice");
        assert.equal(await resume.getAttribute("aria-label"), "練習を再開");
        await resume.press("Enter");
        assert.equal(await page.locator("#practiceDone h3:focus").isVisible(), true);
        assert.equal(await page.locator("#practiceDone[data-complete]").isVisible(), false);
        assert.match(await page.locator("#practiceResult").innerText(), /2 \/ 2.*手順2の画像/);
      }
    }, { stepCount: 2, finalCheck: true, finalImage: "deferred" });
  }
});

test("a failed final replacement keeps its two intended targets in the denominator and never exposes the old image", { timeout: 25_000 }, async () => {
  await withReader(async page => {
    const hit = page.locator(".reader-target");
    await hit.press("Enter");
    await hit.press("Enter");
    assert.equal(await page.locator("#practiceCount").innerText(), "画像なし");
    assert.equal(await page.locator("#readerSteps section:visible canvas, .reader-target").count(), 0);
    await page.locator("#readerNext").press("Enter");
    assert.equal(await page.locator("#practiceDone[data-complete]").count(), 0);
    assert.match(await page.locator("#practiceResult").innerText(), /2 \/ 4.*手順2の画像/);
    assert.equal(await page.locator("#practiceResume").isVisible(), false);
  }, { stepCount: 2, finalImage: "failed" });
});

test("moving past a loading illustration cannot complete an unseen step, even when every marked action was pressed", { timeout: 35_000 }, async () => {
  for (const ready of [false, true]) {
    await withReader(async page => {
      const hit = page.locator(".reader-target");
      const next = page.locator("#readerNext");
      for (let i = 0; i < 2; i++) await hit.press("Enter");
      assert.equal(await page.locator("#readerPosition").innerText(), "手順 2 / 3");
      assert.equal(await page.locator("#readerSteps section:visible .reader-visual:not([data-painted]) canvas").count(), 1);
      await next.press("Enter");
      await page.evaluate(value => window.finishImage(value), ready);
      for (let i = 0; i < 2; i++) await hit.press("Enter");
      const done = page.locator("#practiceDone");
      assert.equal(await done.isVisible(), true);
      assert.equal(await done.getAttribute("data-complete"), null);
      assert.match(await page.locator("#practiceResult").innerText(), /4 \/ 4.*手順2.*表示/);
      const resume = page.locator("#practiceResume");
      assert.match(await resume.innerText(), /画像を確認/);
      await resume.press("Enter");
      assert.equal(await page.locator("#readerPosition").innerText(), "手順 2 / 3");
      await page.locator(ready ? "#readerSteps section:visible [data-painted]" : "#readerSteps section:visible .reader-warning").waitFor();
      assert.equal(await next.innerText(), ready ? "結果を見る" : "未確認で結果へ");
      await next.press("Enter");
      assert.equal(await page.locator("#practiceDone[data-complete]").isVisible(), ready);
      assert.equal(await resume.isVisible(), false);
      if (!ready) assert.match(await page.locator("#practiceResult").innerText(), /手順2の画像を表示できません/);
    }, { finalImage: "deferredMiddle" });
  }
});

test("the last long instruction in a short window reveals the continuation without counting another action", { timeout: 35_000 }, async () => {
  const text = "更新通知と「確定」を確認します。\n更新の通知と予約名の横の「確定」の両方を確認します。片方でも欠けたら再更新せず、一覧を「確定」で絞って日時・顧客・担当者を照合します。一致する予約が1件なら終了。該当なし・複数・判断できない場合は担当者に確認します。";
  for (const lastInstruction of [text, text.replace("\n", "")]) {
    await withReader(async page => {
      await page.locator(".reader-target").press("Enter");
      await page.locator(".reader-target").press("Enter");
      await page.locator("#practiceHint[data-final-check]").waitFor({ timeout: 5000 });
      await page.setViewportSize({ width: 480, height: 320 });
      const more = page.locator("#readerExplain");
      await page.locator("#readerExplain[data-continue]").waitFor({ timeout: 3000 });
      assert.equal(await more.innerText(), "続きへ");
      assert.match(await more.getAttribute("aria-label"), /説明の続き/);
      for (let tries = 0; tries < 5 && await more.getAttribute("data-continue") !== null; tries++) {
        await more.press("Enter");
      }
      assert.equal(await page.locator("#practiceDone").isVisible(), false);
      assert.equal(await page.locator("#practiceProgress").evaluate(el => el.value), 2);
      assert.equal(await more.innerText(), "説明へ");
      const tail = lastInstruction.includes("\n") ? ".reader-context" : "h3";
      assert.equal(await page.locator("#readerSteps section:visible " + tail).evaluate(el =>
        el.getBoundingClientRect().bottom <= el.closest("#readerScroll").getBoundingClientRect().bottom + 1), true);
      await more.press("Enter");
      await page.locator("#readerExplain[data-continue]").waitFor({ timeout: 3000 });
      assert.equal(await page.locator("#readerSteps section:visible h3:focus").count(), 1);
    }, { stepCount: 2, finalCheck: true, lastInstruction });
  }
});

test("recovering a skipped target still leads to the final unmarked check", { timeout: 25_000 }, async () => {
  await withReader(async page => {
    const hit = page.locator(".reader-target");
    const next = page.locator("#readerNext");
    await hit.press("Enter");
    await next.press("Enter");
    await page.locator("#readerNext:enabled").waitFor();
    assert.equal(await page.locator("#practiceCount").innerText(), "1 / 2 か所");
    assert.match(await page.locator("#practicePrompt").innerText(), /未練習1か所.*結果.*戻れ/);
    assert.equal(await next.getAttribute("data-skip"), "");
    assert.match(await next.getAttribute("aria-description"), /未練習1か所/);
    await page.keyboard.press("Escape");
    assert.doesNotMatch(await page.locator("#practicePaused").innerText(), /最終確認/);
    await page.locator("#readerPractice").press("Enter");
    await page.locator("#readerNext:enabled").waitFor();
    await next.press("Enter");
    await page.locator("#practiceResume").click();
    await hit.press("Enter");
    await page.locator("#practiceHint[data-final-check]").waitFor();
    assert.equal(await page.locator("#readerPosition").innerText(), "手順 2 / 2");
    assert.equal(await page.locator("#practiceDone").isVisible(), false);
    await next.press("Enter");
    assert.equal(await page.locator("#practiceDone[data-complete]").isVisible(), true);
  }, { stepCount: 2, finalCheck: true });
});

test("practice keeps text readable through the first frame, mid-transition and reduced motion", { timeout: 25_000 }, async () => {
  await withReader(async page => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.addStyleTag({ content: "#manualPreview, #manualPreview * { animation-play-state: paused !important }" });
    const next = page.locator("#readerNext");
    const checkMotion = async (selector, name) => {
      const samples = await page.locator(selector).evaluate((el, animationName) => {
        const animation = el.getAnimations().find(a => a.animationName === animationName);
        if (!animation) return [];
        return [0, .5, 1].map(part => {
          animation.currentTime = animation.effect.getTiming().duration * part;
          let opacity = 1;
          for (let node = el; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
          return opacity;
        });
      }, name);
      assert.deepEqual(samples, [1, 1, 1], selector);
    };
    await next.press("Enter");
    await checkMotion("#readerSteps section:visible", "reader-step");
    await next.press("Enter");
    await next.press("Enter");
    await checkMotion("#practicePending", "practice-feedback");
    await checkMotion("#practiceDone h3", "practice-feedback");
    await page.locator("#readerPractice").press("Enter");
    await checkMotion("#practicePaused", "practice-feedback");
    for (const selector of ["#readerMode", "#readerPractice", "#readerNext"]) {
      const transitions = await page.locator(selector).evaluate(n => getComputedStyle(n).transitionProperty.split(/,\s*/));
      assert.ok(!transitions.some(p => ["all", "color", "background", "background-color"].includes(p)), selector);
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(await page.locator("#practicePaused").evaluate(el => getComputedStyle(el).animationName), "none");
  });
});

test("rehearsal distinguishes skipped frames, pressed steps and completion without repeated key advances", { timeout: 30000 }, async () => {
  await withReader(async page => {
    const toggle = page.locator("#readerPractice");
    const next = page.locator("#readerNext");
    const target = page.locator(".reader-target");
    const progress = () => page.locator("#practiceProgress").evaluate(el => el.value);
    const back = page.locator("#backToEdit");
    assert.equal(await back.evaluate(el => getComputedStyle(el, "::after").content), '"編集へ"');
    assert.equal(await toggle.innerText(), "閲覧に戻る");
    assert.match(await next.innerText(), /飛ばして次へ/);
    await next.tap();
    assert.equal(await next.innerText(), "次へ");
    const textOnly = page.locator("#readerSteps section").nth(1);
    assert.match(await textOnly.innerText(), /説明を読みます/);
    assert.equal(await textOnly.locator(".reader-warning, .reader-visual").count(), 0);
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-label"), "練習を再開");
    assert.match(await page.locator("#practicePaused").innerText(), /手順2で中断.*0 \/ 4/);
    await assertPracticeEntry(toggle);
    await toggle.click();
    assert.equal(await page.locator("#practicePaused").isVisible(), false);
    assert.equal(await page.locator("#readerPosition").innerText(), "手順 2 / 3");
    await next.click();
    await target.focus();
    assert.equal(await next.innerText(), "飛ばして結果へ");
    await page.keyboard.down("Enter");
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    assert.equal(await progress(), 1);
    assert.equal(await page.locator("#readerToc [data-practiced]").count(), 0);
    assert.equal(await next.getAttribute("aria-label"), "飛ばして結果へ");
    for (const [width, height] of [[320, 568], [390, 844], [480, 320], [844, 390], [1366, 768]]) {
      await page.setViewportSize({ width, height });
      await settle(page);
      assert.equal(await next.innerText(), "飛ばして結果へ");
      assert.ok(await next.evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.width >= 44 && r.height >= 44 && r.right <= innerWidth && r.bottom <= innerHeight &&
          el.parentElement.scrollWidth <= el.parentElement.clientWidth &&
          el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), "skip the last target without clipping the footer at " + width);
    }
    await page.setViewportSize({ width: 320, height: 680 });
    await next.tap();
    assert.match(await page.locator("#practiceDone h3").innerText(), /3 か所/);
    assert.equal(await page.locator("#readerPosition").innerText(), "練習結果");
    assert.match(await page.locator("#practicePending").innerText(), /次は手順1から/);
    assert.equal(await page.locator("#practiceRead").isVisible(), false);
    await toggle.tap();
    assert.match(await page.locator("#practicePaused").innerText(), /練習結果で中断.*残り3か所.*編集に戻るとリセット/);
    await page.locator("#readerPicker").selectOption({ index: 0 });
    await toggle.press("Enter");
    assert.equal(await page.locator("#practiceDone h3:focus").count(), 1);
    await page.keyboard.press("Escape");
    await page.locator("#readerPractice[data-resume]:focus").waitFor();
    assert.match(await page.locator("#practicePaused").innerText(), /練習結果で中断.*残り3か所/);
    await page.keyboard.press("Enter");
    assert.equal(await page.locator("#practiceDone h3:focus").count(), 1);
    assert.equal(await page.locator("#readerPosition").innerText(), "練習結果");
    assert.equal(await progress(), 1);
    await page.keyboard.press("Tab");
    assert.equal(await page.locator("#practiceResume:focus").count(), 1);
    await page.locator("#practiceResume").click();
    await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
    await target.waitFor();
    assert.equal(await target.evaluate(el => {
      const ring = el.firstElementChild;
      return getComputedStyle(ring).outlineStyle === "double" &&
        getComputedStyle(ring, "::before").animationName === "none" &&
        getComputedStyle(el.closest("section")).animationName === "none";
    }), true);
    await target.press("Enter");
    await target.press("Space");
    assert.equal(await page.locator("#readerToc [data-practiced]").count(), 1);
    assert.equal(await page.locator("#readerPosition").innerText(), "手順 3 / 3");
    await target.press("Enter");
    assert.equal(await progress(), 4);
    assert.equal(await page.locator("#practiceDone[data-complete]").isVisible(), true);
    assert.equal(await page.locator("#practicePending").isVisible(), false);
    assert.equal(await page.locator("#practiceRead").isVisible(), true);
    assert.match(await page.locator("#practiceResult").innerText(), /実際の画面や手順書に変更はありません/);
    await page.locator("#readerPicker").selectOption({ index: 1 });
    await next.press("Enter");
    await target.waitFor();
    assert.equal(await next.innerText(), "結果を見る", "no pending target to skip on a completed step");
    await next.press("Enter");
    await page.locator("#practiceReplay").click();
    assert.equal(await progress(), 0);
    assert.equal(await page.locator("#readerToc [data-practiced]").count(), 0);
    for (let i = 0; i < 4; i++) {
      if (i === 2) await next.click();
      await target.press("Enter");
    }
    await page.locator("#practiceRead").press("Enter");
    assert.equal(await page.locator("#readerPosition").innerText(), "手順 1 / 3");
    assert.equal(await page.locator("#readerScroll:focus").count(), 1);
    assert.equal(await page.locator("#practicePaused").isVisible(), false);
  });
});
