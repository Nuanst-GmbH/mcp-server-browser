/**
 * Codex user config.toml edits for the browser-tool MCP table.
 */
import assert from "node:assert/strict";
import { editCodexConfig } from "../src/codexConfig";
import type { StdioServerEntry } from "../src/mcpJsonConfig";

let passed = 0;
let failed = 0;
const failures: string[] = [];

function test(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
  } catch (e) {
    failed++;
    const message = e instanceof Error ? e.message : String(e);
    failures.push(`${name}\n    ${message}`);
  }
}

function entry(script: string): StdioServerEntry {
  return { command: "node", args: [script] };
}

const launcher = "C:/Users/me/.mcp-server-browser/launch.js";
const installed = "C:/Users/me/.vscode/extensions/nuanst-gmbh.mcp-server-browser-0.5.1/dist/server.js";

test("creates a browser-tool table when the config file is missing", () => {
  const result = editCodexConfig(undefined, entry(launcher));
  assert.equal(result.status, "added");
  if (result.status !== "added") return;
  assert.match(result.text, /\[mcp_servers\.browser-tool\]/);
  assert.match(result.text, /command = "node"/);
  assert.match(result.text, /args = \["C:\/Users\/me\/\.mcp-server-browser\/launch\.js"\]/);
});

test("appends browser-tool and keeps existing tables", () => {
  const result = editCodexConfig('[mcp_servers.grafana]\nurl = "https://mcp.grafana.com/mcp"\n', entry(launcher));
  assert.equal(result.status, "added");
  if (result.status !== "added") return;
  assert.match(result.text, /\[mcp_servers\.grafana\]/);
  assert.match(result.text, /\[mcp_servers\.browser-tool\]/);
});

test("rewrites a version-pinned install path to the stable launcher", () => {
  const result = editCodexConfig(
    `[mcp_servers.browser-tool]\ncommand = "node"\nargs = ["${installed}"]\nenv = { BROWSER_TOOL_CHANNEL = "chrome" }\n`,
    entry(launcher),
  );
  assert.equal(result.status, "refreshed");
  if (result.status !== "refreshed") return;
  assert.match(result.text, /launch\.js/);
  assert.doesNotMatch(result.text, /mcp-server-browser-0\.5\.1/);
});

test("returns unchanged when Codex already points at the stable launcher", () => {
  const result = editCodexConfig(
    `[mcp_servers.browser-tool]\ncommand = "node"\nargs = ["C:\\\\Users\\\\me\\\\.mcp-server-browser\\\\launch.js"]\n`,
    entry("C:\\Users\\me\\.mcp-server-browser\\launch.js"),
  );
  assert.deepEqual(result, { status: "unchanged" });
});

test("returns conflict when browser-tool points at a different program", () => {
  const result = editCodexConfig(
    '[mcp_servers.browser-tool]\ncommand = "npx"\nargs = ["-y", "@playwright/mcp"]\n',
    entry(launcher),
  );
  assert.deepEqual(result, { status: "conflict" });
});

if (failed > 0) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  console.error(`${failed} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`${passed} passed`);
