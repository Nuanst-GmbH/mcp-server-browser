/**
 * Stable Claude launcher: ~/.mcp-server-browser/launch.js + current.json
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  LAUNCHER_SOURCE,
  ensureClaudeLauncher,
  launcherPointerPath,
  launcherScriptPath,
} from "../src/claudeLauncher";

let passed = 0;
let failed = 0;
const failures: string[] = [];

async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
  } catch (e) {
    failed++;
    const message = e instanceof Error ? e.message : String(e);
    failures.push(`${name}\n    ${message}`);
  }
}

function tempHome(): string {
  return mkdtempSync(path.join(tmpdir(), "mcp-server-browser-launcher-"));
}

async function run(): Promise<void> {
  await test("creates launch.js and current.json under the home launcher folder", async () => {
    const home = tempHome();
    const server = path.join(home, "install", "dist", "server.js");
    const script = await ensureClaudeLauncher(home, server);
    assert.equal(script, launcherScriptPath(home));
    assert.equal(readFileSync(script, "utf8"), LAUNCHER_SOURCE);
    assert.deepEqual(JSON.parse(readFileSync(launcherPointerPath(home), "utf8")), { server });
  });

  await test("updates current.json when the install path changes", async () => {
    const home = tempHome();
    const first = path.join(home, "ext-0.5.0", "dist", "server.js");
    const second = path.join(home, "ext-0.5.1", "dist", "server.js");
    await ensureClaudeLauncher(home, first);
    await ensureClaudeLauncher(home, second);
    assert.deepEqual(JSON.parse(readFileSync(launcherPointerPath(home), "utf8")), { server: second });
  });

  await test("leaves launch.js unchanged when the launcher source is already current", async () => {
    const home = tempHome();
    const server = path.join(home, "install", "dist", "server.js");
    await ensureClaudeLauncher(home, server);
    const before = readFileSync(launcherScriptPath(home), "utf8");
    await ensureClaudeLauncher(home, server);
    assert.equal(readFileSync(launcherScriptPath(home), "utf8"), before);
  });

  await test("loads the server named in current.json", async () => {
    const home = tempHome();
    const server = path.join(home, "fake-server.js");
    writeFileSync(server, "process.stdout.write('loaded-from-pointer');\n", "utf8");
    const script = await ensureClaudeLauncher(home, server);
    const result = spawnSync(process.execPath, [script], { encoding: "utf8" });
    assert.equal(result.status, 0);
    assert.equal(result.stdout, "loaded-from-pointer");
  });

  await test("exits when current.json points at a missing server", async () => {
    const home = tempHome();
    const missing = path.join(home, "missing", "dist", "server.js");
    const script = await ensureClaudeLauncher(home, missing);
    const result = spawnSync(process.execPath, [script], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /server script is missing/);
  });

  if (failed > 0) {
    for (const failure of failures) console.error(`FAIL ${failure}`);
    console.error(`${failed} failed, ${passed} passed`);
    process.exit(1);
  }
  console.log(`${passed} passed`);
}

void run();
