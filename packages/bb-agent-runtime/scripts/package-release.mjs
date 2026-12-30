// 构建发布包：BAE dist + Blockbench MCP Server + 文档 + 契约 + 校验和 + zip
// 用法：node packages/bb-agent-runtime/scripts/package-release.mjs [--version 1.0.0]
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createZipFromDir } from './lib/zip.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PACKAGE_ROOT = path.resolve(__dirname, '..')
const REPO_ROOT = path.resolve(PACKAGE_ROOT, '..', '..')
const pluginRoot = path.join(REPO_ROOT, 'packages', 'blockbench-mcp')
const distApp = path.join(REPO_ROOT, 'dist', 'bb-agent-app')
const releaseRoot = path.join(REPO_ROOT, 'release')

const argVersion = process.argv.indexOf('--version')
const pluginPkg = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'package.json'), 'utf8'))
const version = argVersion >= 0 ? process.argv[argVersion + 1] : pluginPkg.version
const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12)
const bundleDir = path.join(releaseRoot, `bb-agent-${version}`)
const zipPath = path.join(releaseRoot, `bb-agent-${version}-${stamp}.zip`)

if (!fs.existsSync(path.join(distApp, 'agent', 'bb-agent-bridge.js'))) {
  throw new Error(`dist app incomplete: ${distApp} (run assemble.mjs first)`)
}

fs.rmSync(bundleDir, { recursive: true, force: true })
fs.mkdirSync(bundleDir, { recursive: true })

const copyDir = (src, dst, filter) => fs.cpSync(src, dst, { recursive: true, filter: (s) => filter ? filter(s) : true })
copyDir(distApp, path.join(bundleDir, 'bb-agent-app'), (src) => {
  const rel = path.relative(distApp, src)
  return !rel.startsWith('.git') && !rel.startsWith('node_modules\\.cache')
})

const pluginBundle = path.join(bundleDir, 'blockbench-mcp')
fs.mkdirSync(pluginBundle, { recursive: true })
for (const entry of ['package.json', 'index.js', 'icon.svg', 'README.md']) {
  const src = path.join(pluginRoot, entry)
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(pluginBundle, entry))
}
for (const dir of ['bin', 'lib', 'locale', 'skills', 'reference', 'assets']) {
  const src = path.join(pluginRoot, dir)
  if (fs.existsSync(src)) copyDir(src, path.join(pluginBundle, dir))
}

const docsDir = path.join(bundleDir, 'docs')
fs.mkdirSync(docsDir, { recursive: true })
for (const entry of ['README.md', 'ENGINEERING.md', 'MANUAL.md', 'SETUP.md', 'HANDOVER.md', 'FOLDER-MAP.md', 'NOTICE.md', 'docs/M0-report.md', 'docs/M0-report-safe.md', 'docs/assets/cover.png', 'docs/RELEASE-0.9.4.md', 'packages/README.md', 'spec/tool-manifest.json', 'spec/bridge-methods.json', 'spec/generate_spec.py']) {
  const src = path.join(REPO_ROOT, entry)
  if (!fs.existsSync(src)) continue
  const dst = path.join(docsDir, entry.replace(/[\\/]/g, '__'))
  fs.copyFileSync(src, dst)
}

const installMd = `# BB-Agent 发布包 ${version}

包含：

- \`bb-agent-app/\`：BAE（隐藏 Blockbench Agent Runtime，含 agent 插件、YSM 默认模板、GPL SOURCE.txt）。
- \`blockbench-mcp/\`：独立 MCP Server（零外部 npm 依赖，44 个 bb_* 工具 + MCP Prompts/Resources，适配所有支持 MCP 的 AI Harness）。
- \`docs/\`：工程状态、M0 报告、契约文件。

## 在任意 MCP Harness 中配置

在 Claude Code / Claude Desktop / Cursor / Antigravity / Windsurf / Cline 等工具的 MCP 配置中加入：

\`\`\`json
{
  "mcpServers": {
    "blockbench-ysm": {
      "command": "node",
      "args": ["<解压目录>/blockbench-mcp/bin/blockbench-mcp.js"],
      "env": {
        "BB_WORKSPACE_ROOT": "<你的模型工作区目录>",
        "BB_PROJECT": "default",
        "BB_EXECUTABLE": "<Electron 可执行文件路径>",
        "BB_APP_PATH": "<解压目录>/bb-agent-app"
      }
    }
  }
}
\`\`\`

## 许可

BAE 包含 Blockbench（GPL-3.0）构建产物；源码与构建说明见 \`bb-agent-app/SOURCE.txt\` 与 Blockbench 官方仓库。MCP Server 部分为 MIT。
`
fs.writeFileSync(path.join(bundleDir, 'INSTALL.md'), installMd, 'utf8')

// SHA256SUMS
const allFiles = []
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir)) {
    const abs = path.join(dir, entry)
    const stat = fs.statSync(abs)
    if (stat.isDirectory()) walk(abs)
    else allFiles.push(abs)
  }
}
walk(bundleDir)
const sums = allFiles
  .map((abs) => `${crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex')}  ${path.relative(bundleDir, abs).replace(/\\/g, '/')}`)
  .sort()
fs.writeFileSync(path.join(bundleDir, 'SHA256SUMS.txt'), sums.join('\n') + '\n', 'utf8')

const zip = createZipFromDir(bundleDir, zipPath)
const summary = {
  version,
  bundle_dir: bundleDir,
  zip_path: zip.path,
  files: zip.files,
  bytes: zip.bytes,
  mb: Math.round((zip.bytes / 1048576) * 10) / 10,
  includes: ['bb-agent-app', 'blockbench-mcp', 'docs', 'INSTALL.md', 'SHA256SUMS.txt'],
}
fs.writeFileSync(path.join(releaseRoot, 'release-result.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8')
console.log(JSON.stringify(summary, null, 2))


