// Zero-dependency Model Context Protocol (MCP) JSON-RPC 2.0 server for Blockbench YSM Agent.
// Works with any MCP-compatible harness (Claude Code, Claude Desktop, Cursor, Antigravity,
// Windsurf, Cline, Zed, OpenCode, etc.) over stdio transport.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PACKAGE_ROOT = path.resolve(HERE, '..')

export const SUPPORTED_PROTOCOL_VERSIONS = [
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
]
export const DEFAULT_PROTOCOL_VERSION = '2025-03-26'

const JSONRPC_VERSION = '2.0'

/**
 * Strip non-standard boolean `required` flags from property schemas and build a
 * compliant JSON Schema object for MCP `tools/list`.
 */
function sanitizeSchemaNode(node) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return node
  const out = {}
  for (const [k, v] of Object.entries(node)) {
    if (k === 'required' && typeof v === 'boolean') continue
    if (k === 'properties' && v && typeof v === 'object' && !Array.isArray(v)) {
      const props = {}
      const nestedReq = Array.isArray(node.required) ? [...node.required] : []
      for (const [pk, pv] of Object.entries(v)) {
        if (pv && typeof pv === 'object' && pv.required === true && !nestedReq.includes(pk)) {
          nestedReq.push(pk)
        }
        props[pk] = sanitizeSchemaNode(pv)
      }
      out.properties = props
      if (nestedReq.length) out.required = nestedReq
      continue
    }
    if (k === 'items' && v && typeof v === 'object') {
      out.items = sanitizeSchemaNode(v)
      continue
    }
    out[k] = v
  }
  return out
}

export function toMcpInputSchema(parameters) {
  const properties = {}
  const required = []
  if (parameters && typeof parameters === 'object') {
    for (const [key, rawSchema] of Object.entries(parameters)) {
      if (!rawSchema || typeof rawSchema !== 'object') continue
      if (rawSchema.required === true) required.push(key)
      properties[key] = sanitizeSchemaNode(rawSchema)
    }
  }
  const schema = {
    type: 'object',
    properties,
    additionalProperties: false,
  }
  if (required.length) schema.required = required
  return schema
}

function readPackageText(relPath) {
  const abs = path.join(PACKAGE_ROOT, relPath)
  try { return fs.readFileSync(abs, 'utf8') }
  catch { return null }
}

function buildStaticResources() {
  const defs = [
    {
      uri: 'blockbench://skills/blockbench-ysm-artist',
      name: 'Blockbench YSM Artist Playbook (Skill)',
      description: 'Complete YSM character modeling, texturing, animation, headless visual verification, and export workflow guide.',
      mimeType: 'text/markdown',
      file: 'skills/blockbench-ysm-artist.md',
    },
    {
      uri: 'blockbench://reference/playbook',
      name: 'Blockbench YSM Reference Playbook',
      description: 'Reference guide for Blockbench + YSM conventions and pitfall avoidance.',
      mimeType: 'text/markdown',
      file: 'reference/blockbench-ysm-playbook.md',
    },
    {
      uri: 'blockbench://reference/ysm-corpus-rules',
      name: 'YSM Corpus Rules & Proportions',
      description: 'Empirical proportions, cube budgets, and bone hierarchy rules mined from modern YSM models.',
      mimeType: 'text/markdown',
      file: 'reference/ysm-corpus-rules.md',
    },
  ]
  return defs.filter((d) => fs.existsSync(path.join(PACKAGE_ROOT, d.file)))
}

function buildPrompts() {
  return [
    {
      name: 'blockbench-ysm-artist',
      description: 'Load the full YSM modeling, texturing, animation, and headless visual verification workflow instructions.',
      arguments: [
        { name: 'task', description: 'Optional character or modeling task description', required: false },
      ],
    },
    {
      name: 'bb-show-gui',
      description: 'Show the hidden Blockbench window for manual inspection or editing (freezes agent writes until hidden).',
      arguments: [],
    },
    {
      name: 'bb-hide-gui',
      description: 'Hide the Blockbench window and resync any manual edits back to the agent.',
      arguments: [],
    },
    {
      name: 'bb-status',
      description: 'Check Blockbench runtime connection, active project revision, and diagnostics.',
      arguments: [],
    },
  ]
}

function makeRpcError(id, code, message, data) {
  const err = { code, message }
  if (data !== undefined) err.data = data
  return { jsonrpc: JSONRPC_VERSION, id: id ?? null, error: err }
}

function makeRpcResult(id, result) {
  return { jsonrpc: JSONRPC_VERSION, id, result }
}

/**
 * Create an in-process MCP JSON-RPC handler bound to a Blockbench Agent engine instance.
 *
 * @param {ReturnType<import('../index.js').createBlockbenchAgent>} agent
 * @param {object} [opts]
 */
export function createMcpHandler(agent, opts = {}) {
  const serverName = opts.name || 'blockbench-ysm-mcp'
  const serverVersion = opts.version || agent.version || '1.0.0'
  const staticResources = buildStaticResources()
  const prompts = buildPrompts()
  const inflight = new Map()

  const mcpTools = () => agent.tools.map((t) => ({
    name: t.name,
    description: t.description || '',
    inputSchema: toMcpInputSchema(t.parameters),
  }))

  async function handleRequest(msg) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== JSONRPC_VERSION || typeof msg.method !== 'string') {
      return makeRpcError(msg?.id, -32600, 'Invalid Request')
    }

    const isNotification = msg.id === undefined
    const { id, method, params = {} } = msg

    try {
      // ---- Notifications (no response)
      if (method === 'notifications/initialized') return null
      if (method === 'notifications/cancelled') {
        const reqId = params?.requestId
        const ac = inflight.get(reqId)
        if (ac) ac.abort()
        return null
      }

      // ---- Lifecycle
      if (method === 'initialize') {
        const requested = params?.protocolVersion
        const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
          ? requested
          : DEFAULT_PROTOCOL_VERSION
        return makeRpcResult(id, {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
            prompts: { listChanged: false },
            resources: { listChanged: false },
          },
          serverInfo: {
            name: serverName,
            version: serverVersion,
          },
          instructions:
            'Blockbench YSM modeling, texturing, animation, headless visual feedback, and export server. '
            + 'Read the `blockbench-ysm-artist` prompt or `blockbench://skills/blockbench-ysm-artist` resource '
            + 'for the full modeling workflow and YSM conventions.',
        })
      }

      if (method === 'ping') {
        return makeRpcResult(id, {})
      }

      // ---- Tools
      if (method === 'tools/list') {
        return makeRpcResult(id, { tools: mcpTools() })
      }

      if (method === 'tools/call') {
        const toolName = params?.name
        const toolArgs = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {}
        if (!toolName || typeof toolName !== 'string') {
          return makeRpcError(id, -32602, 'Missing required parameter: name')
        }
        if (!agent.getTool(toolName)) {
          return makeRpcError(id, -32602, `Unknown tool: ${toolName}`)
        }
        const ac = new AbortController()
        if (!isNotification) inflight.set(id, ac)
        try {
          const { content, isError } = await agent.callTool(toolName, toolArgs, {
            signal: ac.signal,
            callId: String(id ?? Date.now()),
          })
          const normalizedContent = (Array.isArray(content) ? content : [])
            .map((b) => {
              if (!b || typeof b !== 'object') return null
              if (b.type === 'text') return { type: 'text', text: String(b.text ?? '') }
              if (b.type === 'image' && b.data) {
                return { type: 'image', data: String(b.data), mimeType: String(b.mimeType || 'image/png') }
              }
              return null
            })
            .filter(Boolean)
          return makeRpcResult(id, {
            content: normalizedContent.length ? normalizedContent : [{ type: 'text', text: '{}' }],
            ...(isError ? { isError: true } : {}),
          })
        } finally {
          if (!isNotification) inflight.delete(id)
        }
      }

      // ---- Prompts
      if (method === 'prompts/list') {
        return makeRpcResult(id, { prompts })
      }

      if (method === 'prompts/get') {
        const name = params?.name
        if (name === 'blockbench-ysm-artist') {
          const skill = readPackageText('skills/blockbench-ysm-artist.md') || 'Skill file not found.'
          const task = params?.arguments?.task ? `\n\nCurrent task: ${params.arguments.task}` : ''
          return makeRpcResult(id, {
            description: 'Blockbench YSM Artist modeling workflow and conventions',
            messages: [
              { role: 'user', content: { type: 'text', text: skill + task } },
            ],
          })
        }
        if (name === 'bb-show-gui') {
          return makeRpcResult(id, {
            description: 'Show Blockbench GUI window',
            messages: [
              { role: 'user', content: { type: 'text', text: 'Call `bb_show_gui` so I can inspect or edit the model in Blockbench, then wait until I ask you to hide it.' } },
            ],
          })
        }
        if (name === 'bb-hide-gui') {
          return makeRpcResult(id, {
            description: 'Hide Blockbench GUI window and resync',
            messages: [
              { role: 'user', content: { type: 'text', text: 'Call `bb_hide_gui` with `resync: true` to hide the Blockbench window and sync my manual edits.' } },
            ],
          })
        }
        if (name === 'bb-status') {
          return makeRpcResult(id, {
            description: 'Check Blockbench runtime status',
            messages: [
              { role: 'user', content: { type: 'text', text: 'Call `bb_session_status` and `bb_diagnostics` and summarize the Blockbench runtime state.' } },
            ],
          })
        }
        return makeRpcError(id, -32602, `Unknown prompt: ${name}`)
      }

      // ---- Resources
      if (method === 'resources/list') {
        return makeRpcResult(id, {
          resources: [
            ...staticResources.map(({ uri, name, description, mimeType }) => ({ uri, name, description, mimeType })),
            {
              uri: 'blockbench://status',
              name: 'Blockbench Runtime Status',
              description: 'Live connection status, active project revision, workspace path, and image budget.',
              mimeType: 'application/json',
            },
          ],
        })
      }

      if (method === 'resources/read') {
        const uri = params?.uri
        if (uri === 'blockbench://status') {
          const status = await agent.getStatus()
          return makeRpcResult(id, {
            contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(status, null, 2) }],
          })
        }
        const hit = staticResources.find((r) => r.uri === uri)
        if (hit) {
          const text = readPackageText(hit.file) ?? ''
          return makeRpcResult(id, {
            contents: [{ uri, mimeType: hit.mimeType, text }],
          })
        }
        return makeRpcError(id, -32002, `Resource not found: ${uri}`)
      }

      if (isNotification) return null
      return makeRpcError(id, -32601, `Method not found: ${method}`)
    } catch (error) {
      if (isNotification) return null
      return makeRpcError(id, -32603, error?.message || String(error))
    }
  }

  return { handleRequest }
}

/**
 * Attach an MCP handler to a stdio stream pair (defaults to process.stdin / process.stdout).
 * Uses newline-delimited JSON-RPC 2.0 per MCP stdio transport specification.
 */
export function serveStdioMcp(agent, opts = {}) {
  const input = opts.input || process.stdin
  const output = opts.output || process.stdout
  const { handleRequest } = createMcpHandler(agent, opts)

  let buffer = ''
  let closed = false

  const writeMessage = (payload) => {
    if (closed || !payload) return
    output.write(JSON.stringify(payload) + '\n')
  }

  const processLine = async (rawLine) => {
    const line = rawLine.trim()
    if (!line) return
    let parsed
    try {
      parsed = JSON.parse(line)
    } catch (error) {
      writeMessage(makeRpcError(null, -32700, `Parse error: ${error?.message || error}`))
      return
    }
    if (Array.isArray(parsed)) {
      const responses = (await Promise.all(parsed.map((m) => handleRequest(m)))).filter(Boolean)
      if (responses.length) writeMessage(responses)
      return
    }
    const response = await handleRequest(parsed)
    if (response) writeMessage(response)
  }

  const onData = (chunk) => {
    buffer += typeof chunk === 'string' ? chunk : chunk.toString('utf8')
    let idx
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, idx)
      buffer = buffer.slice(idx + 1)
      void processLine(line)
    }
  }

  const onEnd = () => {
    if (buffer.trim()) {
      const tail = buffer
      buffer = ''
      void processLine(tail)
    }
    closed = true
    opts.onClose?.()
  }

  input.on('data', onData)
  input.on('end', onEnd)
  input.on('close', onEnd)

  return {
    close() {
      closed = true
      input.off('data', onData)
      input.off('end', onEnd)
      input.off('close', onEnd)
    },
  }
}
