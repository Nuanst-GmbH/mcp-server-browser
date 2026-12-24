import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { editCodexConfig, readCodexConfig, saveCodexConfig } from "./codexConfig.js";
import {
  editMcpServersJson,
  McpJsonInvalid,
  readJsonConfig,
  saveJsonConfig,
  type StdioServerEntry,
} from "./mcpJsonConfig.js";

export type CodingAgentId = "claude" | "pi" | "codex" | "cursor" | "copilot" | "gemini" | "windsurf";

export interface AgentEnvironment {
  home: string;
  env: NodeJS.Dict<string>;
  platform: NodeJS.Platform;
}

export interface CodingAgent {
  id: CodingAgentId;
  label: string;
}

export type AgentApplyStatus = "added" | "refreshed" | "unchanged" | "conflict" | "invalid" | "skipped";

export interface AgentApplyResult {
  id: CodingAgentId;
  label: string;
  status: AgentApplyStatus;
  detail?: string;
}

interface JsonAgentSpec {
  id: CodingAgentId;
  label: string;
  extras?: Record<string, unknown>;
  configPath: (ctx: AgentEnvironment) => string;
  installMarkers: (ctx: AgentEnvironment) => string[];
}

const JSON_AGENTS: JsonAgentSpec[] = [
  {
    id: "claude",
    label: "Claude Code",
    configPath: (ctx) => path.join(ctx.home, ".claude.json"),
    installMarkers: (ctx) => [path.join(ctx.home, ".claude.json"), path.join(ctx.home, ".claude")],
  },
  {
    id: "pi",
    label: "Pi",
    configPath: (ctx) => path.join(piAgentDir(ctx), "mcp.json"),
    installMarkers: (ctx) => piInstallMarkers(ctx),
  },
  {
    id: "cursor",
    label: "Cursor",
    configPath: (ctx) => path.join(ctx.home, ".cursor", "mcp.json"),
    installMarkers: (ctx) => [path.join(ctx.home, ".cursor")],
  },
  {
    id: "copilot",
    label: "GitHub Copilot CLI",
    extras: { type: "local", tools: ["*"] },
    configPath: (ctx) => path.join(copilotHome(ctx), "mcp-config.json"),
    installMarkers: (ctx) => [copilotHome(ctx)],
  },
  {
    id: "gemini",
    label: "Gemini CLI",
    configPath: (ctx) => path.join(ctx.home, ".gemini", "settings.json"),
    installMarkers: (ctx) => [path.join(ctx.home, ".gemini")],
  },
  {
    id: "windsurf",
    label: "Windsurf",
    configPath: (ctx) => path.join(ctx.home, ".codeium", "windsurf", "mcp_config.json"),
    installMarkers: (ctx) => [path.join(ctx.home, ".codeium", "windsurf")],
  },
];

export const CODING_AGENTS: CodingAgent[] = [
  ...JSON_AGENTS.map(({ id, label }) => ({ id, label })),
  { id: "codex", label: "Codex" },
];

export function defaultAgentEnvironment(): AgentEnvironment {
  return { home: os.homedir(), env: process.env, platform: process.platform };
}

export async function detectInstalledAgents(ctx: AgentEnvironment = defaultAgentEnvironment()): Promise<CodingAgent[]> {
  const found: CodingAgent[] = [];
  for (const agent of JSON_AGENTS) {
    if (await anyExists(agent.installMarkers(ctx))) found.push({ id: agent.id, label: agent.label });
  }
  if (await anyExists(codexMarkers(ctx))) found.push({ id: "codex", label: "Codex" });
  return found;
}

export async function orcaIsInstalled(ctx: AgentEnvironment = defaultAgentEnvironment()): Promise<boolean> {
  const markers = [path.join(ctx.home, ".orca")];
  if (ctx.platform === "win32") {
    if (ctx.env.APPDATA) markers.push(path.join(ctx.env.APPDATA, "orca"));
    if (ctx.env.LOCALAPPDATA) markers.push(path.join(ctx.env.LOCALAPPDATA, "Programs", "orca"));
  } else if (ctx.platform === "darwin") {
    markers.push(path.join(ctx.home, "Library", "Application Support", "Orca"));
  } else {
    markers.push(path.join(ctx.home, ".config", "orca"));
  }
  return anyExists(markers);
}

export async function applyAgent(
  id: CodingAgentId,
  entry: StdioServerEntry,
  mode: "add" | "refresh",
  ctx: AgentEnvironment = defaultAgentEnvironment(),
): Promise<AgentApplyResult> {
  if (id === "codex") return applyCodex(entry, mode, ctx);
  const spec = JSON_AGENTS.find((agent) => agent.id === id);
  if (!spec) return { id, label: id, status: "skipped" };
  return applyJsonAgent(spec, entry, mode, ctx);
}

export async function applyInstalledAgents(
  entry: StdioServerEntry,
  mode: "add" | "refresh",
  ctx: AgentEnvironment = defaultAgentEnvironment(),
): Promise<AgentApplyResult[]> {
  const installed = await detectInstalledAgents(ctx);
  const results: AgentApplyResult[] = [];
  for (const agent of installed) {
    results.push(await applyAgent(agent.id, entry, mode, ctx));
  }
  return results;
}

export function summarizeApplyResults(results: AgentApplyResult[], orcaInstalled: boolean): string {
  const added = results.filter((result) => result.status === "added").map((result) => result.label);
  const refreshed = results.filter((result) => result.status === "refreshed").map((result) => result.label);
  const unchanged = results.filter((result) => result.status === "unchanged").map((result) => result.label);
  const problems = results.filter((result) => result.status === "conflict" || result.status === "invalid");
  const parts: string[] = [];
  if (added.length > 0) parts.push(`Added browser-tool to ${joinLabels(added)}.`);
  if (refreshed.length > 0) parts.push(`Updated the browser-tool path in ${joinLabels(refreshed)}.`);
  if (added.length === 0 && refreshed.length === 0 && unchanged.length > 0) {
    parts.push(`browser-tool is already in ${joinLabels(unchanged)}.`);
  }
  if (problems.length > 0) {
    parts.push(problems.map((problem) => problem.detail ?? `${problem.label} was not updated.`).join(" "));
  }
  if (parts.length === 0) {
    parts.push("No supported coding agent configs were found on this machine.");
  } else {
    parts.push("Start a new chat in those apps to use it.");
  }
  if (orcaInstalled) {
    parts.push("Orca reads those agent configs, and you can also paste the same mcpServers block in Orca Settings → MCP servers.");
  }
  return parts.join(" ");
}

async function applyJsonAgent(
  spec: JsonAgentSpec,
  entry: StdioServerEntry,
  mode: "add" | "refresh",
  ctx: AgentEnvironment,
): Promise<AgentApplyResult> {
  const file = spec.configPath(ctx);
  let current: unknown;
  try {
    current = await readJsonConfig(file);
  } catch (error) {
    if (error instanceof McpJsonInvalid) {
      return { id: spec.id, label: spec.label, status: "invalid", detail: `${spec.label} config is not valid JSON, so browser-tool was not added.` };
    }
    throw error;
  }
  const edit = editMcpServersJson(current, entry, spec.extras);
  if (edit.status === "invalid") {
    return { id: spec.id, label: spec.label, status: "invalid", detail: `${spec.label} config is not a JSON object, so browser-tool was not added.` };
  }
  if (edit.status === "conflict") {
    return {
      id: spec.id,
      label: spec.label,
      status: "conflict",
      detail: `${spec.label} already has an MCP server named browser-tool that points somewhere else.`,
    };
  }
  if (mode === "refresh" && edit.status === "added") {
    return { id: spec.id, label: spec.label, status: "skipped" };
  }
  if (edit.status === "unchanged") return { id: spec.id, label: spec.label, status: "unchanged" };
  await saveJsonConfig(file, edit.config);
  return { id: spec.id, label: spec.label, status: edit.status };
}

async function applyCodex(
  entry: StdioServerEntry,
  mode: "add" | "refresh",
  ctx: AgentEnvironment,
): Promise<AgentApplyResult> {
  const file = path.join(codexHome(ctx), "config.toml");
  const current = await readCodexConfig(file);
  const edit = editCodexConfig(current, entry);
  if (edit.status === "conflict") {
    return {
      id: "codex",
      label: "Codex",
      status: "conflict",
      detail: "Codex already has an MCP server named browser-tool that points somewhere else.",
    };
  }
  if (mode === "refresh" && edit.status === "added") {
    return { id: "codex", label: "Codex", status: "skipped" };
  }
  if (edit.status === "unchanged") return { id: "codex", label: "Codex", status: "unchanged" };
  await saveCodexConfig(file, edit.text);
  return { id: "codex", label: "Codex", status: edit.status };
}

function piAgentDir(ctx: AgentEnvironment): string {
  return ctx.env.PI_CODING_AGENT_DIR || path.join(ctx.home, ".pi", "agent");
}

function piInstallMarkers(ctx: AgentEnvironment): string[] {
  if (ctx.env.PI_CODING_AGENT_DIR) return [ctx.env.PI_CODING_AGENT_DIR];
  return [path.join(ctx.home, ".pi"), path.join(ctx.home, ".pi", "agent")];
}

function copilotHome(ctx: AgentEnvironment): string {
  return ctx.env.COPILOT_HOME || path.join(ctx.home, ".copilot");
}

function codexHome(ctx: AgentEnvironment): string {
  return ctx.env.CODEX_HOME || path.join(ctx.home, ".codex");
}

function codexMarkers(ctx: AgentEnvironment): string[] {
  return [codexHome(ctx), path.join(codexHome(ctx), "config.toml")];
}

async function anyExists(paths: string[]): Promise<boolean> {
  for (const candidate of paths) {
    try {
      await fs.access(candidate);
      return true;
    } catch {
      /* missing */
    }
  }
  return false;
}

function joinLabels(labels: string[]): string {
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")}, and ${labels[labels.length - 1]}`;
}
