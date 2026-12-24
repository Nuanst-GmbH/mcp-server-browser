import * as fs from "node:fs/promises";
import * as path from "node:path";

export const LAUNCHER_DIR_NAME = ".mcp-server-browser";
export const LAUNCHER_SCRIPT_NAME = "launch.js";
export const LAUNCHER_POINTER_NAME = "current.json";

export const LAUNCHER_SOURCE = `"use strict";
const fs = require("fs");
const path = require("path");

const pointer = path.join(__dirname, "current.json");
let parsed;
try {
  parsed = JSON.parse(fs.readFileSync(pointer, "utf8"));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write("[browser-tool] launcher could not read current.json: " + message + "\\n");
  process.exit(1);
}

const server = parsed && typeof parsed.server === "string" ? parsed.server : "";
if (!server) {
  process.stderr.write("[browser-tool] current.json is missing a server path\\n");
  process.exit(1);
}
if (!fs.existsSync(server)) {
  process.stderr.write("[browser-tool] server script is missing: " + server + "\\n");
  process.exit(1);
}
require(server);
`;

const WRITE_ATTEMPTS = 5;
const RETRY_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);

export function launcherDir(home: string): string {
  return path.join(home, LAUNCHER_DIR_NAME);
}

export function launcherScriptPath(home: string): string {
  return path.join(launcherDir(home), LAUNCHER_SCRIPT_NAME);
}

export function launcherPointerPath(home: string): string {
  return path.join(launcherDir(home), LAUNCHER_POINTER_NAME);
}

export function extensionServerPath(extensionPath: string): string {
  return path.join(extensionPath, "dist", "server.js");
}

export async function ensureLauncher(home: string, serverScript: string): Promise<string> {
  const dir = launcherDir(home);
  await fs.mkdir(dir, { recursive: true });
  const script = launcherScriptPath(home);
  await writeFileAtomic(script, LAUNCHER_SOURCE);
  const pointer = `${JSON.stringify({ server: serverScript }, null, 2)}\n`;
  await writeFileAtomic(launcherPointerPath(home), pointer);
  return script;
}

export const ensureClaudeLauncher = ensureLauncher;

async function writeFileAtomic(file: string, contents: string): Promise<void> {
  const existing = await readOptional(file);
  if (existing === contents) return;
  const temporary = `${file}.tmp`;
  await fs.writeFile(temporary, contents, "utf8");
  let lastError: unknown;
  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt++) {
    try {
      await fs.copyFile(temporary, file);
      await fs.unlink(temporary).catch(() => undefined);
      return;
    } catch (error) {
      lastError = error;
      if (!isRetryable(error) || attempt === WRITE_ATTEMPTS - 1) break;
      await delay(40 * (attempt + 1));
    }
  }
  await fs.unlink(temporary).catch(() => undefined);
  throw lastError;
}

async function readOptional(file: string): Promise<string | undefined> {
  try {
    return await fs.readFile(file, "utf8");
  } catch (error) {
    if (isMissingFile(error)) return undefined;
    throw error;
  }
}

function isRetryable(error: unknown): boolean {
  return isRecord(error) && typeof error.code === "string" && RETRY_CODES.has(error.code);
}

function isMissingFile(error: unknown): boolean {
  return isRecord(error) && error.code === "ENOENT";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
