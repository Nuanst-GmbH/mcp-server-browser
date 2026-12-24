# MCP Server: Browser

[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/Nuanst-GmbH.mcp-server-browser)](https://marketplace.visualstudio.com/items?itemName=Nuanst-GmbH.mcp-server-browser)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

An [MCP](https://modelcontextprotocol.io) server for VS Code that lets AI agents (Claude Code,
Copilot, Cursor, Pi, Codex, Orca, or any MCP client) open any URL in a browser and interact with it.

- **Headless browser** — all automated actions (navigate, click, type, select, read, evaluate JS,
  screenshot) run on a headless Playwright Chromium ("the twin"), because webviews cannot script
  cross-origin pages. `screenshot` returns a real PNG of the page, so the agent — and you — see
  exactly what is there.
- **Persistent session** — a single browser context lives for the whole session, so cookies and
  SSO state persist across tool calls. A typical SSO login flows naturally:
  `open_url` → `type` credentials → `click` submit → `wait_for` dashboard → `screenshot`.
- **Live view (optional)** — set `browserTool.browserTab` to `true` and `open_url`/`navigate`
  also open the page in VS Code's **integrated browser tab**, so you can watch the agent work.
  Off by default (see [Browser tab integration](#browser-tab-integration-optional-live-view)).

## Installation

Install the **MCP Server: Browser** extension from the VS Code Marketplace. On startup it
registers the `browser-tool` MCP server with VS Code (1.104 or newer).

Claude Code, Pi, Codex, Cursor, GitHub Copilot CLI, Gemini CLI, and Windsurf keep their
own MCP lists. The first time the extension starts, it offers to add `browser-tool` to
whichever of those apps are installed. You can do the same later from the Command Palette:
**Browser Tool: Add browser-tool to coding agents**. That writes each app's user config
so `browser-tool` runs `node ~/.mcp-server-browser/launch.js`. The launcher reads
`~/.mcp-server-browser/current.json` and loads this install's `dist/server.js`. Each
startup refreshes that pointer, so an extension upgrade does not leave those apps on a
deleted version folder. Node.js 20 or newer must be on `PATH`. Start a new chat afterward.
A project-local server with the same name takes precedence over the user entry.

| App | User config written |
|---|---|
| Claude Code | `~/.claude.json` |
| Pi | `~/.pi/agent/mcp.json` (or `$PI_CODING_AGENT_DIR/mcp.json`) |
| Codex | `~/.codex/config.toml` (or `$CODEX_HOME/config.toml`) |
| Cursor | `~/.cursor/mcp.json` |
| GitHub Copilot CLI | `~/.copilot/mcp-config.json` (or `$COPILOT_HOME/mcp-config.json`) |
| Gemini CLI | `~/.gemini/settings.json` |
| Windsurf | `~/.codeium/windsurf/mcp_config.json` |

Cursor does not use VS Code's MCP provider API. In Cursor the extension also registers
`browser-tool` for the current window. Orca reads the agent configs above; you can also
paste the same `mcpServers` block in Orca **Settings → MCP servers**.

<details>
<summary><b>Manual installation / use outside VS Code</b></summary>

The server is a plain Node.js program (Node >= 20). Any MCP client can run it:

```bash
npm install
npm run build
# Claude Code (user scope):
claude mcp add -s user browser-tool -- node /path/to/mcp-server-browser/dist/server.js
# Pi:
pi mcp add browser-tool -- node /path/to/mcp-server-browser/dist/server.js
# Codex:
codex mcp add browser-tool -- node /path/to/mcp-server-browser/dist/server.js
```

or as a raw MCP client config:

```json
{
  "mcpServers": {
    "browser-tool": {
      "command": "node",
      "args": ["/path/to/mcp-server-browser/dist/server.js"]
    }
  }
}
```

</details>

## Tools

| Tool | Purpose |
|---|---|
| `open_url` | Open a URL in the headless browser. Starts a new session. |
| `navigate` | Navigate the current page to a new URL |
| `click` | Click an element by CSS selector |
| `type` | Type a value into an input/textarea (clears first; `submit` presses Enter) |
| `select` | Select an option in a `<select>` by value, label, or index |
| `get_text` | Read visible text (innerText) of an element or the whole page |
| `get_html` | Read the outerHTML of an element or the whole document |
| `get_url` / `get_title` | Current URL / page title |
| `eval_js` | Evaluate a JS expression in the page (JSON-serialized result) |
| `wait_for` | Wait for a selector to be visible, or for page load (max 120 s) |
| `screenshot` | PNG of the current page, returned as an image the agent can see |
| `close` | Tear down the page, context, and browser |

## Configuration

Environment variables (set on the MCP server entry):

| Variable | Values | Effect |
|---|---|---|
| `BROWSER_TOOL_CHANNEL` | `msedge`, `chrome`, … | Use a locally installed browser instead of Playwright's own Chromium. Useful when the Playwright browser CDN is blocked (corporate networks). |
| `BROWSER_TOOL_GL` | `swiftshader` | Launches with `--use-gl=swiftshader`; fixes blank `<canvas>` in some SPAs. |

By default the server uses Playwright's bundled Chromium. If it has never been downloaded on
the machine, run `npx playwright install chromium` once.

## Browser tab integration (optional live view)

Setting `browserTool.browserTab` to `true` makes `open_url` and `navigate` also open the page
in VS Code's integrated browser tab. This is **off by default** and works like this:

- The MCP server is a plain Node process and cannot call the `vscode` API, so it talks to the
  extension host over a local named pipe (`\\.\pipe\vscode-browser-tool` on Windows,
  `<tmpdir>/vscode-browser-tool.sock` elsewhere).
- The extension host opens the tab with the **proposed `browser` API**
  (`vscode.window.openBrowserTab`) and, when available, attaches a CDP session so
  `navigate` steers the *same* tab (`Page.navigate`) instead of opening a new one.
- If the extension isn't loaded, VS Code isn't running, or the proposed API is missing in your
  VS Code version, requests are dropped silently — the headless twin is unaffected.
- One tab at a time; the tab is closed when you disable the setting again (or when the VS Code
  window reloads).

**First-time setup (once):** on a stable VS Code build the proposal must be enabled in
`argv.json` (`"enable-proposed-api": ["Nuanst-GmbH.mcp-server-browser"]`). Use the command
**"Browser Tool: Enable browser tab integration"** (or the button in the warning it shows when
you turn the setting on) — it opens argv.json via VS Code's own *Configure Runtime Arguments*
command and copies a paste-ready snippet with the extension id to your clipboard. Then fully
restart VS Code.

Because the `browser` API is a proposal, it may change shape or be removed in a future VS Code
release. The extension feature-detects it and degrades to "no live view" rather than failing.

## Example session

```
"open https://app.example.com with browser-tool, log in as me@example.com / <password>,
wait for the dashboard, and screenshot it."
```

The agent maps that to: `open_url` → `type` username → `type` password → `click` submit →
`wait_for` → `screenshot`. The screenshot the agent returns is real evidence, not a guess.

## Known limitations

- One page/context, no multi-tab. The browser renders headless at 1440×900, so you see the
  session through the screenshots and text the tools return.
- Auth flows the browser can't script (MFA/QR codes) must be completed through the tools
  (e.g. by typing the code into the login form).
- The browser tab live view uses a **proposed** VS Code API; it may not be available (or may
  change) depending on your VS Code version. Everything else is unaffected.
- `get_text`/`eval_js` results are truncated at 20,000 chars; `get_html` at 50,000.

## Privacy

MCP Server: Browser does not phone home. It does not send telemetry to Nuanst or to GitHub on its own.

**Browser Tool: Add browser-tool to coding agents**, and the same offer the first time the extension starts, writes one MCP server entry into each chosen app's user config on this machine. The files are listed in [PRIVACY.md](PRIVACY.md). Those writes stay on this machine.

The MCP server talks to VS Code over stdio on this machine. When the browser-tab setting is on, the extension host and that server also talk over a local named pipe. Pages an agent opens make their own requests to those sites. Cookies copied from VS Code's integrated browser into the headless browser stay in that local browser. They are not sent to Nuanst.

**MCP Server: Browser: Report Issue** builds a text draft and opens a GitHub new-issue page with that draft in the Diagnostics field. The command opens that browser URL. It does not upload the draft. Nothing is sent until you submit the issue. You can edit the draft first. The same list is in [PRIVACY.md](PRIVACY.md).

The draft includes:

- This extension's version
- VS Code version and product name, and whether the window is desktop or web
- Operating system platform and CPU architecture (`win32`, `darwin`, or `linux`, and `x64` or `arm64`). Not a username, home directory, or hostname
- Remote window type: `local` when the window is not remote, otherwise the kind of remote (`wsl`, `ssh-remote`, and similar). Not a hostname
- The `browserTool.browserTab` setting, on or off
- Whether this window has the proposed integrated browser API (`openBrowserTab`): available or unavailable

The draft does not include:

- Page URLs, cookies, page text, screenshots, or text typed into a page
- API keys, bearer tokens, or `sk-` secrets. If one of those strings appears in a collected field, it is replaced with `[redacted]`
- Usernames, passwords, and fragments in a URL. A query string is replaced with `[query redacted]`
- File contents, workspace paths, usernames, or machine hostnames

The command does not run a network probe and does not send a test prompt. If the draft is too long for a browser URL, the command shortens it and adds a line saying it was truncated.

### Third-party content disclaimer

This extension is a browser *automation layer*: it opens, renders, and interacts with
whatever URLs the user or the AI agent requests. **The behaviour of those URLs is outside
the scope of this extension and its maintainers' responsibility.** Specifically:

- Content loaded from any site — including scripts, iframes, fonts, and tracking
  beacons embedded by that site or its third-party providers — executes or loads in the
  headless browser under the same rules as any other browser visit. We do not inspect,
  filter, or vouch for it.
- Data that a site receives (form submissions, logins, search queries, IP address) is
  governed by that site's own privacy policy, not by this extension.
- Agents may be pointed at arbitrary or untrusted URLs by design. Users are responsible
  for deciding which URLs to open and for using appropriate credentials in
  appropriate environments, exactly as with any other browser or Playwright-based tool.

## Development

```bash
npm install
npm run check          # tsc --noEmit
npm test               # redaction and issue-link smoke tests
npm run compile        # esbuild bundles -> dist/server.js + dist/extension.js
```

### E2E smoke test

```bash
npm run testpage       # serves http://127.0.0.1:8765 in a terminal
node scripts/e2e.mjs   # drives the built server over stdio: 13 tools, click/type/eval/screenshot
node scripts/bridge-smoke.mjs   # fake pipe server: checks open_url/navigate cross the bridge
```

Or in an agent session: *"open http://127.0.0.1:8765 with browser-tool, click `#btn` twice,
read `#count`, and screenshot it."*

### Repository layout

| File | Purpose |
|---|---|
| `src/server.ts` | MCP server: tool registration, arg validation, error wrapping |
| `src/browser.ts` | The headless "twin": one browser/context/page for the session |
| `src/bridge.ts` | Named-pipe bridge: path + fire-and-forget client used by the MCP server |
| `src/extension.ts` | Extension host: opens/navigates the integrated browser tab when `browserTool.browserTab` is on |
| `src/claudeLauncher.ts` | Stable launcher under `~/.mcp-server-browser`, plus the `current.json` pointer |
| `src/codingAgents.ts` | Detect installed coding agents and write `browser-tool` into their user MCP configs |
| `src/codexConfig.ts` | Codex `config.toml` edits for the `browser-tool` table |
| `src/issueReport.ts` | Report Issue draft: versions, window type, browser-tab setting. No `vscode` import |
| `src/vscode.proposed.browser.d.ts` | Copy of the proposed `browser` API typings (typecheck only) |
| `scripts/e2e.mjs` | Raw JSON-RPC smoke test over stdio |
| `scripts/bridge-smoke.mjs` | Bridge client test with a fake pipe server |
| `scripts/testpage.js` | Tiny local test page (button, counter, input) |

## License

[MIT](LICENSE) © Nuanst One GmbH

Source and issues: <https://github.com/Nuanst-GmbH/mcp-server-browser>
