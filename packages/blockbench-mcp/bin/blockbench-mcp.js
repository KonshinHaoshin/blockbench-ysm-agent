#!/usr/bin/env node
// Blockbench YSM MCP Server CLI (stdio transport)
// Compatible with Claude Code, Claude Desktop, Cursor, Antigravity, Windsurf, Cline, Zed, OpenCode, etc.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createBlockbenchAgent, PLUGIN_VERSION } from '../index.js'
import { serveStdioMcp } from '../lib/mcp-server.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '..', '..', '..')

function parseBool(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback
  const s = String(value).trim().toLowerCase()
  if (['1', 'true', 'yes', 'on'].includes(s)) return true
  if (['0', 'false', 'no', 'off'].includes(s)) return false
  return fallback
}

function parseAutoStart(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback
  const s = String(value).trim().toLowerCase()
  if (s === 'lazy') return 'lazy'
  return parseBool(s, fallback)
}

function printHelp() {
  process.stderr.write([
    `blockbench-ysm-mcp v${PLUGIN_VERSION}`,
    'Standalone MCP server for Blockbench YSM modeling, texturing, animation & headless render feedback.',
    '',
    'Usage:',
    '  node packages/blockbench-mcp/bin/blockbench-mcp.js [options]',
    '',
    'Options (or corresponding environment variables):',
    '  --workspace-root <dir>   Workspace root directory (env: BB_WORKSPACE_ROOT)',
    '  --project <name>         Project subfolder name, default "default" (env: BB_PROJECT)',
    '  --executable <path>      Electron executable path (env: BB_EXECUTABLE; auto-detected)',
    '  --app-path <dir>         Assembled dist/bb-agent-app path (env: BB_APP_PATH; auto-detected)',
    '  --plugin-path <path>     Bridge plugin path (env: BB_PLUGIN_PATH; auto-detected)',
    '  --repo-root <dir>        Repo root for auto-detecting BAE (env: BB_AGENT_REPO_ROOT)',
    '  --auto-start <mode>      lazy (default) | true | false (env: BB_AUTO_START)',
    '  --no-auto-start          Same as --auto-start false',
    '  --no-auto-look           Disable automatic render sheet after write tools (env: BB_AUTO_LOOK=false)',
    '  --no-gui-tools           Hide bb_show_gui / bb_hide_gui (env: BB_EXPOSE_GUI_TOOLS=false)',
    '  --transport <mode>       auto (default) | ws | http (env: BB_BRIDGE_TRANSPORT)',
    '  --comfy-url <url>        ComfyUI URL for T2 segmentation (env: BB_COMFY_URL)',
    '  --python <path>          Python executable for T1 SAM2 (env: BB_PYTHON)',
    '  --config <file.json>     Load additional JSON config file (env: BB_CONFIG_FILE)',
    '  --version                Print version and exit',
    '  --help                   Show this help and exit',
    '',
  ].join('\n'))
}

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    const next = () => argv[++i]
    if (a === '--help' || a === '-h') out.help = true
    else if (a === '--version' || a === '-v') out.version = true
    else if (a === '--workspace-root') out.workspaceRoot = next()
    else if (a === '--project') out.project = next()
    else if (a === '--executable') out.executable = next()
    else if (a === '--app-path') out.appPath = next()
    else if (a === '--plugin-path') out.pluginPath = next()
    else if (a === '--repo-root') out.repoRoot = next()
    else if (a === '--auto-start') out.autoStart = parseAutoStart(next(), 'lazy')
    else if (a === '--no-auto-start') out.autoStart = false
    else if (a === '--no-auto-look') out.autoLook = false
    else if (a === '--no-gui-tools') out.exposeGuiTools = false
    else if (a === '--transport') out.bridgeTransport = next()
    else if (a === '--comfy-url') out.comfyUrl = next()
    else if (a === '--python') out.pythonExe = next()
    else if (a === '--config') out.configFile = next()
  }
  return out
}

const cli = parseArgs(process.argv.slice(2))
if (cli.help) { printHelp(); process.exit(0) }
if (cli.version) { process.stderr.write(`${PLUGIN_VERSION}\n`); process.exit(0) }

if (cli.repoRoot) process.env.BB_AGENT_REPO_ROOT = cli.repoRoot

// Optional JSON config file
let fileConfig = {}
const configFile = cli.configFile || process.env.BB_CONFIG_FILE
if (configFile) {
  try {
    fileConfig = JSON.parse(fs.readFileSync(configFile, 'utf8'))
  } catch (error) {
    process.stderr.write(`[blockbench-mcp] failed to read config file ${configFile}: ${error?.message}\n`)
    process.exit(1)
  }
}

// Default workspaceRoot: prefer <repo>/models when running inside the repo, else ~/.blockbench-agent/workspace
const repoModelsDir = path.join(REPO_ROOT, 'models')
const defaultWorkspaceRoot = fs.existsSync(repoModelsDir)
  ? repoModelsDir
  : path.join(os.homedir(), '.blockbench-agent', 'workspace')

const envConfig = {
  workspaceRoot: process.env.BB_WORKSPACE_ROOT || defaultWorkspaceRoot,
  project: process.env.BB_PROJECT,
  executable: process.env.BB_EXECUTABLE,
  appPath: process.env.BB_APP_PATH,
  pluginPath: process.env.BB_PLUGIN_PATH,
  autoStart: parseAutoStart(process.env.BB_AUTO_START, 'lazy'),
  autoLook: parseBool(process.env.BB_AUTO_LOOK, true),
  exposeGuiTools: parseBool(process.env.BB_EXPOSE_GUI_TOOLS, true),
  bridgeTransport: process.env.BB_BRIDGE_TRANSPORT,
  comfyUrl: process.env.BB_COMFY_URL,
  pythonExe: process.env.BB_PYTHON,
  segInstallDir: process.env.BB_SEG_INSTALL_DIR,
  segModelDir: process.env.BB_SEG_MODEL_DIR,
  comfyOutputDir: process.env.BB_COMFY_OUTPUT_DIR,
  nanoBananaProvider: process.env.BB_NANO_BANANA_PROVIDER,
  nanoBananaApiKey: process.env.BB_NANO_BANANA_API_KEY,
  nanoBananaModel: process.env.BB_NANO_BANANA_MODEL,
  nanoBananaBaseUrl: process.env.BB_NANO_BANANA_BASE_URL,
  nanoBananaAuth: process.env.BB_NANO_BANANA_AUTH,
  nanoBananaBodyStyle: process.env.BB_NANO_BANANA_BODY_STYLE,
  nanoBananaImageSize: process.env.BB_NANO_BANANA_IMAGE_SIZE,
  nanoBananaAspectRatio: process.env.BB_NANO_BANANA_ASPECT_RATIO,
}

const config = { ...fileConfig }
for (const [k, v] of Object.entries(envConfig)) {
  if (v !== undefined && v !== '') config[k] = v
}
for (const [k, v] of Object.entries(cli)) {
  if (['help', 'version', 'repoRoot', 'configFile'].includes(k)) continue
  if (v !== undefined && v !== '') config[k] = v
}

const agent = createBlockbenchAgent(config)

let shuttingDown = false
async function shutdown(code = 0) {
  if (shuttingDown) return
  shuttingDown = true
  try { await agent.dispose() } catch { /* ignore */ }
  process.exit(code)
}

process.on('SIGINT', () => { void shutdown(0) })
process.on('SIGTERM', () => { void shutdown(0) })

serveStdioMcp(agent, {
  onClose: () => { void shutdown(0) },
})

process.stderr.write(`[blockbench-mcp] ready (v${PLUGIN_VERSION}, tools=${agent.tools.length}, workspace=${agent.workspace}, autoStart=${agent.config.autoStart})\n`)
