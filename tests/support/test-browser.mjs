import assert from "node:assert/strict";
import { chromium as playwrightChromium } from "@playwright/test";

// CI may select Google's official Chrome for Testing binary. Local defaults
// remain Playwright's supported Chromium. No user's browser profile is used.
function optionsFor(options = {}) {
  const executablePath = process.env.MECCHA_TEST_CHROME_PATH;
  if (!executablePath) return options;
  const { channel: _channel, ...rest } = options;
  return { ...rest, executablePath, ...(process.env.MECCHA_TEST_HEADED === "1" ? { headless: false } : {}) };
}
export const chromium = new Proxy(playwrightChromium, {
  get(target, key) {
    if (key === "launch") return (options) => target.launch(optionsFor(options));
    if (key === "launchPersistentContext") return (profile, options) => target.launchPersistentContext(profile, optionsFor(options));
    const value = Reflect.get(target, key, target);
    return typeof value === "function" ? value.bind(target) : value;
  }
});

// The detail advances the exercise. Its neighbour only changes the crop.
// Test the drawn boundaries against both adjacent opaque surfaces, and
// match the printed action with the label exposed for voice input.
export async function assertPracticeControl(locator) {
  const state = await locator.evaluate(node => ({
    visible: node.innerText.replace(/\s/g, ""), label: node.getAttribute("aria-label")
  }));
  assert.ok(state.visible && state.label?.replace(/\s/g, "").includes(state.visible), JSON.stringify(state));
  await assertControlBoundary(locator);
}

// Both readers use the same normalized field even when the picture is
// downsampled. Check the moving locator against the actual painted outline.
export async function assertPracticeSlice(target, alignment) {
  const slice = await target.locator(".reader-slice").evaluate(el => {
    const box = el.getBoundingClientRect(), parent = el.parentElement.getBoundingClientRect();
    return {
      visible: box.width > 0 && box.height > 0 && box.width < parent.width,
      outside: box.bottom <= parent.top || box.top >= parent.bottom,
      pointer: getComputedStyle(el).pointerEvents, duration: getComputedStyle(el).transitionDuration,
      start: box.left - parent.left, end: parent.right - box.right
    };
  });
  assert.equal(slice.duration, "0s", "reduced motion places the marker immediately");
  assert.ok(slice.visible && slice.outside && slice.pointer === "none", JSON.stringify(slice));
  assert.ok(slice.start >= -1 && slice.end >= -1);
  const offset = alignment === "left" ? slice.start : alignment === "right" ? slice.end : slice.start - slice.end;
  assert.ok(Math.abs(offset) <= 1, alignment + " slice " + JSON.stringify(slice));
}

export async function assertControlBoundary(locator) {
  const state = await locator.evaluate(node => {
    const css = getComputedStyle(node);
    let outside;
    for (let p = node.parentElement; p && !outside; p = p.parentElement) {
      const color = getComputedStyle(p).backgroundColor;
      if (color !== "rgba(0, 0, 0, 0)") outside = color;
    }
    return {
      label: node.id || node.getAttribute("aria-label"),
      border: css.borderTopColor, width: parseFloat(css.borderTopWidth),
      backgrounds: [css.backgroundColor, outside]
    };
  });
  assert.ok(state.width >= 1);
  const luminance = color => {
    assert.match(color, /^rgb\(\d+, \d+, \d+\)$/);
    const [r, g, b] = color.match(/\d+/g).map(value => {
      const c = Number(value) / 255;
      return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
    });
    return .2126 * r + .7152 * g + .0722 * b;
  };
  for (const color of state.backgrounds) {
    const border = luminance(state.border), fill = luminance(color);
    const ratio = (Math.max(border, fill) + .05) / (Math.min(border, fill) + .05);
    assert.ok(ratio >= 3, state.label + " has a " + ratio.toFixed(2) + ":1 boundary on " + color);
  }
}

// Check the PNG embedded in the archive directly. A second canvas readback can
// introduce its own rounding. Keep opacity exact even on Brave, where a canvas
// export can shift a few color values by one level.
export async function assertExportedMask(page, bytes, size, rect, label) {
  const result = await page.evaluate(async ({ base64, rect }) => {
    const data = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const decoder = new ImageDecoder({ type: "image/png", data });
    try {
      const { image } = await decoder.decode({ frameIndex: 0 });
      try {
        const pixels = new Uint8Array(rect.width * rect.height * 4);
        await image.copyTo(pixels, { format: "RGBA", rect });
        let maxDelta = 0, exact = 0, transparent = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          const delta = Math.max(Math.abs(pixels[i] - 17), Math.abs(pixels[i + 1] - 24), Math.abs(pixels[i + 2] - 39));
          if (pixels[i + 3] !== 255) transparent++;
          if (delta === 0) exact++;
          maxDelta = Math.max(maxDelta, delta);
        }
        return { width: image.displayWidth, height: image.displayHeight, maxDelta, exact, transparent };
      } finally {
        image.close();
      }
    } finally {
      decoder.close();
    }
  }, { base64: Buffer.from(bytes).toString("base64"), rect });
  const brave = /(?:^|[\\/])brave(?:\.exe)?$/i.test(process.env.MECCHA_TEST_CHROME_PATH || "");
  assert.deepEqual([result.width, result.height], size, label + " preserves the source dimensions");
  assert.equal(result.transparent, 0, label + " must be fully opaque");
  assert.ok(result.maxDelta <= (brave ? 1 : 0), label + " mask color error: " + result.maxDelta);
  assert.ok(result.exact > rect.width * rect.height / 2, label + " must retain the intended mask color");
}
