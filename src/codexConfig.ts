import * as fs from "node:fs/promises";
import * as path from "node:path";
import { BROWSER_TOOL_SERVER_NAME, type StdioServerEntry } from "./mcpJsonConfig.js";

export type CodexConfigEdit =
  | { status: "unchanged" }
  | { status: "added"; text: string }
  | { status: "refreshed"; text: string }
  | { status: "conflict" };

const TABLE_HEADER = new RegExp(
  `^\\[mcp_servers\\.(?:"${BROWSER_TOOL_SERVER_NAME}"|'${BROWSER_TOOL_SERVER_NAME}'|${BROWSER_TOOL_SERVER_NAME})\\]\\s*$`,
);

export function editCodexConfig(text: string | undefined, entry: StdioServerEntry): CodexConfigEdit {
  const source = text ?? "";
  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  const lines = source.length === 0 ? [] : source.split(/\r?\n/);
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  const table = findBrowserToolTable(lines);
  const block = browserToolTable(entry);
  if (!table) {
    const prefix = lines.length === 0 ? "" : `${lines.join(newline)}${newline}${newline}`;
    return { status: "added", text: `${prefix}${block.join(newline)}${newline}` };
  }
  const body = lines.slice(table.start + 1, table.end);
  if (!isOurCodexTable(body)) return { status: "conflict" };
  if (tableMatches(body, entry)) return { status: "unchanged" };
  const next = [...lines.slice(0, table.start), ...block, ...lines.slice(table.end)];
  return { status: "refreshed", text: `${next.join(newline)}${newline}` };
}

export async function readCodexConfig(file: string): Promise<string | undefined> {
  try {
    return await fs.readFile(file, "utf8");
  } catch (error) {
    if (isMissingFile(error)) return undefined;
    throw error;
  }
}

export async function saveCodexConfig(file: string, text: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.browser-tool.tmp`;
  await fs.writeFile(temporary, text, "utf8");
  await fs.copyFile(temporary, file);
  await fs.unlink(temporary).catch(() => undefined);
}

function findBrowserToolTable(lines: string[]): { start: number; end: number } | undefined {
  const start = lines.findIndex((line) => TABLE_HEADER.test(line.trim()));
  if (start < 0) return undefined;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^\s*\[/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return { start, end };
}

function browserToolTable(entry: StdioServerEntry): string[] {
  return [
    `[mcp_servers.${BROWSER_TOOL_SERVER_NAME}]`,
    `command = ${tomlString(entry.command)}`,
    `args = [${tomlString(entry.args[0])}]`,
  ];
}

function tableMatches(body: string[], entry: StdioServerEntry): boolean {
  return tomlStringValue(body, "command") === entry.command && tomlArgs(body)?.[0] === entry.args[0];
}

function isOurCodexTable(body: string[]): boolean {
  const args = tomlArgs(body);
  if (!args || args.length !== 1) return false;
  const script = args[0].replace(/\\/g, "/");
  if (script.endsWith("/.mcp-server-browser/launch.js")) return true;
  return script.includes("mcp-server-browser") && script.endsWith("/dist/server.js");
}

function tomlStringValue(body: string[], key: string): string | undefined {
  const line = body.find((item) => new RegExp(`^\\s*${key}\\s*=`).test(item));
  if (!line) return undefined;
  const raw = line.slice(line.indexOf("=") + 1).trim();
  return parseTomlString(raw);
}

function tomlArgs(body: string[]): string[] | undefined {
  const line = body.find((item) => /^\s*args\s*=/.test(item));
  if (!line) return undefined;
  const raw = line.slice(line.indexOf("=") + 1).trim();
  if (!raw.startsWith("[") || !raw.endsWith("]")) return undefined;
  const inner = raw.slice(1, -1).trim();
  if (inner === "") return [];
  const value = parseTomlString(inner);
  return value === undefined ? undefined : [value];
}

function parseTomlString(raw: string): string | undefined {
  if (raw.startsWith('"') && raw.endsWith('"')) {
    try {
      return JSON.parse(raw) as string;
    } catch {
      return undefined;
    }
  }
  if (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2) return raw.slice(1, -1);
  return undefined;
}

function tomlString(value: string): string {
  return JSON.stringify(value);
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
