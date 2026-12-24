import * as path from "node:path";
import {
  BROWSER_TOOL_SERVER_NAME,
  editMcpServersJson,
  McpJsonInvalid,
  nodeMajor,
  readJsonConfig,
  saveJsonConfig,
  type McpJsonEdit,
  type StdioServerEntry,
} from "./mcpJsonConfig.js";

export { BROWSER_TOOL_SERVER_NAME, nodeMajor, type StdioServerEntry };

export type ClaudeConfigEdit = McpJsonEdit;

export class ClaudeConfigInvalid extends Error {
  constructor() {
    super("Claude Code user config is not valid JSON");
    this.name = "ClaudeConfigInvalid";
  }
}

export function claudeUserConfigPath(home: string): string {
  return path.join(home, ".claude.json");
}

export function editClaudeUserConfig(config: unknown, entry: StdioServerEntry): ClaudeConfigEdit {
  return editMcpServersJson(config, entry);
}

export async function readClaudeUserConfig(home: string): Promise<unknown> {
  try {
    return await readJsonConfig(claudeUserConfigPath(home));
  } catch (error) {
    if (error instanceof McpJsonInvalid) throw new ClaudeConfigInvalid();
    throw error;
  }
}

export async function saveClaudeUserConfig(home: string, config: Record<string, unknown>): Promise<void> {
  await saveJsonConfig(claudeUserConfigPath(home), config);
}
