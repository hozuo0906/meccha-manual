import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

import worker from "../apps/worker/src/index.ts";

const env = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_ANON_KEY: "public-anon-key"
};
const ctx = { waitUntil() {} };

function appRequest(path, init = {}) {
  return new Request(`https://app.example${path}`, init);
}

async function assertCriticalFailureContract(candidate) {
  const crossOrigin = await candidate.fetch(appRequest("/api/auth/logout", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://evil.example" },
    body: "{}"
  }), env, ctx);
  assert.equal(crossOrigin.status, 403, "異origin拒否が無効化されています");
  assert.equal((await crossOrigin.json()).code, "ORIGIN_MISMATCH");

  const oversizedBody = JSON.stringify({ padding: "a".repeat(16 * 1024) });
  const tooLarge = await candidate.fetch(appRequest("/api/auth/login", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://app.example",
      "content-length": String(new TextEncoder().encode(oversizedBody).byteLength)
    },
    body: oversizedBody
  }), env, ctx);
  assert.equal(tooLarge.status, 413, "JSON body上限が無効化されています");
  assert.equal((await tooLarge.json()).code, "JSON_BODY_TOO_LARGE");
}

async function loadMutatedWorker(name, replacements) {
  // Keep the fixture under the project so Node resolves the real jose dependency
  // while the temporary module still gets an isolated source tree.
  const directory = await mkdtemp(join(process.cwd(), `.worker-mutation-${name}-`));
  const indexPath = join(directory, "index.ts");
  const assetsPath = join(directory, "app-assets.ts");
  const serverConfigPath = join(directory, "server-config.ts");
  const d1Directory = join(directory, "infra", "d1");
  let source = await readFile("apps/worker/src/index.ts", "utf8");
  for (const [before, after] of replacements) {
    assert.ok(source.includes(before), `mutation target not found: ${before}`);
    source = source.replace(before, after);
  }
  await mkdir(d1Directory, { recursive: true });
  await Promise.all([
    writeFile(indexPath, source, "utf8"),
    ...["editor-tools-assets.ts", "manual-sample-assets.ts", "manual-branding-assets.ts", "manual-print-assets.ts", "draft-reader-assets.ts", "share-reader-practice.ts", "manual-raster.ts", "manual-annotations.ts"].map(async(file)=>writeFile(join(directory,file),await readFile(`apps/worker/src/${file}`,"utf8"),"utf8")),
    writeFile(assetsPath, await readFile("apps/worker/src/app-assets.ts", "utf8"), "utf8"),
    writeFile(join(directory, "workspace-home-assets.ts"), await readFile("apps/worker/src/workspace-home-assets.ts", "utf8"), "utf8"),
    writeFile(join(directory, "workspace-share-assets.ts"), await readFile("apps/worker/src/workspace-share-assets.ts", "utf8"), "utf8"),
    writeFile(join(directory, "onboarding-assets.ts"), await readFile("apps/worker/src/onboarding-assets.ts", "utf8"), "utf8"),
    writeFile(join(directory, "cloud-manual-assets.ts"), await readFile("apps/worker/src/cloud-manual-assets.ts", "utf8"), "utf8"),
    writeFile(join(directory, "cloud-manual-router.ts"), await readFile("apps/worker/src/cloud-manual-router.ts", "utf8"), "utf8"),
    writeFile(join(directory, "product-auth.ts"), await readFile("apps/worker/src/product-auth.ts", "utf8"), "utf8"),
    writeFile(join(directory, "share-link-crypto.ts"), await readFile("apps/worker/src/share-link-crypto.ts", "utf8"), "utf8"),
    writeFile(join(directory, "share-link-router.ts"), await readFile("apps/worker/src/share-link-router.ts", "utf8"), "utf8"),
    writeFile(serverConfigPath, await readFile("apps/worker/src/server-config.ts", "utf8"), "utf8"),
    writeFile(join(directory, "access-identity.ts"), await readFile("apps/worker/src/access-identity.ts", "utf8"), "utf8"),
    ...["d1-errors.ts", "d1-types.ts", "identity-repository.ts", "workspace-repository.ts", "onboarding-repository.ts", "cloud-manual-repository.ts", "manual-branding-repository.ts", "manual-editor-assets-repository.ts"].map(async (file) =>
      writeFile(join(d1Directory, file), await readFile(`apps/worker/src/infra/d1/${file}`, "utf8"), "utf8")
    )
  ]);
  const module = await import(`${pathToFileURL(indexPath).href}?mutation=${Date.now()}-${name}`);
  return { worker: module.default, cleanup: () => rm(directory, { recursive: true, force: true }) };
}

test("現行Workerは重要な失敗条件契約を満たす", async () => {
  await assertCriticalFailureContract(worker);
});

test("異origin拒否を壊す変異は契約テストで検出できる", async () => {
  const mutation = await loadMutatedWorker("origin", [[
    "if (originUrl.origin !== requestUrl.origin) {",
    "if (false) {"
  ]]);
  try {
    await assert.rejects(() => assertCriticalFailureContract(mutation.worker), /異origin拒否/);
  } finally {
    await mutation.cleanup();
  }
});

test("JSON body上限を緩める変異は契約テストで検出できる", async () => {
  const mutation = await loadMutatedWorker("body-limit", [[
    "const MAX_JSON_BODY_BYTES = 16 * 1024;",
    "const MAX_JSON_BODY_BYTES = 32 * 1024;"
  ]]);
  try {
    await assert.rejects(() => assertCriticalFailureContract(mutation.worker), /JSON body上限/);
  } finally {
    await mutation.cleanup();
  }
});
