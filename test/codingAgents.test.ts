/**
 * Detect installed coding agents and write browser-tool into their MCP configs.
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  applyAgent,
  applyInstalledAgents,
  detectInstalledAgents,
  type AgentEnvironment,
} from "../src/codingAgents";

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

function tempEnv(): AgentEnvironment {
  const home = mkdtempSync(path.join(tmpdir(), "mcp-server-browser-agents-"));
  return { home, env: {}, platform: "linux" };
}

const launcher = "/home/me/.mcp-server-browser/launch.js";
const entry = { command: "node", args: [launcher] as [string] };

async function run(): Promise<void> {
  await test("detects Pi, Codex, and Cursor from their home folders", async () => {
    const ctx = tempEnv();
    mkdirSync(path.join(ctx.home, ".pi", "agent"), { recursive: true });
    mkdirSync(path.join(ctx.home, ".codex"), { recursive: true });
    mkdirSync(path.join(ctx.home, ".cursor"), { recursive: true });
    const found = await detectInstalledAgents(ctx);
    assert.deepEqual(
      found.map((agent) => agent.id).sort(),
      ["codex", "cursor", "pi"],
    );
  });

  await test("writes Pi mcp.json without touching other servers", async () => {
    const ctx = tempEnv();
    const dir = path.join(ctx.home, ".pi", "agent");
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "mcp.json"), `${JSON.stringify({ mcpServers: { docs: { url: "https://example.com/mcp" } } }, null, 2)}\n`);
    const result = await applyAgent("pi", entry, "add", ctx);
    assert.equal(result.status, "added");
    const saved = JSON.parse(readFileSync(path.join(dir, "mcp.json"), "utf8")) as {
      mcpServers: Record<string, unknown>;
    };
    assert.deepEqual(saved.mcpServers.docs, { url: "https://example.com/mcp" });
    assert.deepEqual(saved.mcpServers["browser-tool"], { command: "node", args: [launcher] });
  });

  await test("refresh does not add browser-tool to an agent that has not opted in", async () => {
    const ctx = tempEnv();
    mkdirSync(path.join(ctx.home, ".cursor"), { recursive: true });
    const result = await applyAgent("cursor", entry, "refresh", ctx);
    assert.equal(result.status, "skipped");
  });

  await test("adds Codex and Cursor entries for every installed agent", async () => {
    const ctx = tempEnv();
    mkdirSync(path.join(ctx.home, ".codex"), { recursive: true });
    mkdirSync(path.join(ctx.home, ".cursor"), { recursive: true });
    writeFileSync(path.join(ctx.home, ".codex", "config.toml"), "[features]\nfoo = true\n");
    const results = await applyInstalledAgents(entry, "add", ctx);
    assert.deepEqual(
      results.map((result) => [result.id, result.status]),
      [
        ["cursor", "added"],
        ["codex", "added"],
      ],
    );
    const cursor = JSON.parse(readFileSync(path.join(ctx.home, ".cursor", "mcp.json"), "utf8")) as {
      mcpServers: { "browser-tool": { args: string[] } };
    };
    assert.deepEqual(cursor.mcpServers["browser-tool"].args, [launcher]);
    const toml = readFileSync(path.join(ctx.home, ".codex", "config.toml"), "utf8");
    assert.match(toml, /\[features\]/);
    assert.match(toml, /\[mcp_servers\.browser-tool\]/);
  });

  if (failed > 0) {
    for (const failure of failures) console.error(`FAIL ${failure}`);
    console.error(`${failed} failed, ${passed} passed`);
    process.exit(1);
  }
  console.log(`${passed} passed`);
}

void run();
