import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

// Execute the installed CLI with Node. Recent Node versions reject spawning
// .cmd shims on Windows without a shell, even for a local dry run.
const wrangler = fileURLToPath(new URL("bin/wrangler.js", import.meta.resolve("wrangler/package.json")));
const outputDirectory = await mkdtemp(join(tmpdir(), "meccha-manual-worker-bundle-"));
const wranglerConfigDirectory = join(outputDirectory, "xdg-config");

try {
  const result = spawnSync(process.execPath, [wrangler, "deploy", "--dry-run", "--outdir", outputDirectory], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME || wranglerConfigDirectory
    },
    stdio: "inherit"
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
} finally {
  await rm(outputDirectory, { recursive: true, force: true });
}
