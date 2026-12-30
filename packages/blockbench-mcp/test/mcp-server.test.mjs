// MCP server unit & stdio protocol tests
// Run: node --test packages/blockbench-mcp/test/mcp-server.test.mjs

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createBlockbenchAgent } from '../index.js'
import { createMcpHandler, toMcpInputSchema, DEFAULT_PROTOCOL_VERSION } from '../lib/mcp-server.js'
import { lintTools } from '../lib/toolschema.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PACKAGE_ROOT = path.resolve(HERE, '..')
const BIN_PATH = path.join(PACKAGE_ROOT, 'bin', 'blockbench-mcp.js')

function tmpWorkspace() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'bb-mcp-test-'))
}

test('toMcpInputSchema lifts boolean required flags to top-level JSON Schema required array', () => {
  const schema = toMcpInputSchema({
    mode: { type: 'string', description: 'mode', required: true },
    name: { type: 'string', description: 'optional' },
    nested: {
      type: 'object',
      additionalProperties: false,
      properties: {
        id: { type: 'string', required: true },
        note: { type: 'string' },
      },
    },
  })
  assert.equal(schema.type, 'object')
  assert.equal(schema.additionalProperties, false)
  assert.deepEqual(schema.required, ['mode'])
  assert.equal('required' in schema.properties.mode, false)
  assert.deepEqual(schema.properties.nested.required, ['id'])
  assert.equal('required' in schema.properties.nested.properties.id, false)
})

test('createBlockbenchAgent registers all 44 tools with zero DSH dependencies and passes schema lint', async () => {
  const ws = tmpWorkspace()
  const agent = createBlockbenchAgent({ workspaceRoot: ws, project: 'p1', autoStart: false })
  try {
    assert.equal(agent.tools.length, 44)
    assert.ok(agent.getTool('bb_show_gui'))
    assert.ok(agent.getTool('bb_hide_gui'))
    assert.ok(agent.getTool('bb_diagnostics'))
    const lint = lintTools(agent.tools)
    assert.equal(lint.ok, true, JSON.stringify(lint.errors))
    assert.equal(lint.checked, 44)
  } finally {
    await agent.dispose()
    fs.rmSync(ws, { recursive: true, force: true })
  }
})

test('MCP handler: initialize, ping, tools/list, tools/call, prompts, resources', async () => {
  const ws = tmpWorkspace()
  const agent = createBlockbenchAgent({ workspaceRoot: ws, project: 'p2', autoStart: false })
  const { handleRequest } = createMcpHandler(agent)

  try {
    // 1) initialize
    const init = await handleRequest({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } },
    })
    assert.equal(init.result.protocolVersion, '2025-03-26')
    assert.equal(init.result.serverInfo.name, 'blockbench-ysm-mcp')
    assert.ok(init.result.capabilities.tools)
    assert.ok(init.result.capabilities.prompts)
    assert.ok(init.result.capabilities.resources)

    // fallback protocol version when client sends unknown version
    const initFallback = await handleRequest({
      jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2099-01-01' },
    })
    assert.equal(initFallback.result.protocolVersion, DEFAULT_PROTOCOL_VERSION)

    // notification returns null
    const notif = await handleRequest({ jsonrpc: '2.0', method: 'notifications/initialized' })
    assert.equal(notif, null)

    // ping
    const ping = await handleRequest({ jsonrpc: '2.0', id: 3, method: 'ping' })
    assert.deepEqual(ping.result, {})

    // 2) tools/list
    const list = await handleRequest({ jsonrpc: '2.0', id: 4, method: 'tools/list' })
    assert.equal(list.result.tools.length, 44)
    for (const t of list.result.tools) {
      assert.equal(typeof t.name, 'string')
      assert.equal(t.inputSchema.type, 'object')
      assert.equal(typeof t.inputSchema.properties, 'object')
      // Ensure no property leaks invalid boolean `required`
      for (const prop of Object.values(t.inputSchema.properties)) {
        assert.notEqual(typeof prop.required, 'boolean', `tool ${t.name} leaked boolean required`)
      }
    }

    // 3) tools/call: bb_diagnostics (works offline without BAE)
    const diag = await handleRequest({
      jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'bb_diagnostics', arguments: {} },
    })
    assert.equal(diag.result.isError, undefined)
    assert.equal(diag.result.content[0].type, 'text')
    const diagJson = JSON.parse(diag.result.content[0].text)
    assert.equal(diagJson.ok, true)
    assert.ok(diagJson.host?.node)
    assert.equal(diagJson.runtime.connected, false)

    // 4) tools/call: bb_spec_save & bb_spec_load roundtrip
    const specPayload = {
      character: { name: 'TestHero', style: 'anime' },
      references: [{ id: 'ref1', views: ['front', 'back'] }],
      palette: { skin: '#f5d0b5', hair: '#224488' },
      parts: [
        { id: 'head', name: 'Head', bone: 'Head', cubes: 120, colors: ['skin', 'hair'] },
        { id: 'body', name: 'Body', bone: 'UpperBody', cubes: 240, colors: ['hair'] },
      ],
      gaps: [],
    }
    const saved = await handleRequest({
      jsonrpc: '2.0', id: 6, method: 'tools/call',
      params: { name: 'bb_spec_save', arguments: { spec: specPayload, name: 'testhero' } },
    })
    const savedJson = JSON.parse(saved.result.content[0].text)
    assert.equal(savedJson.ok, true)

    const loaded = await handleRequest({
      jsonrpc: '2.0', id: 7, method: 'tools/call',
      params: { name: 'bb_spec_load', arguments: { name: 'testhero' } },
    })
    const loadedJson = JSON.parse(loaded.result.content[0].text)
    assert.equal(loadedJson.ok, true)
    assert.equal(loadedJson.spec.character.name, 'TestHero')

    // 5) tools/call: unknown tool returns JSON-RPC invalid params error
    const unknown = await handleRequest({
      jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'bb_nonexistent', arguments: {} },
    })
    assert.equal(unknown.error.code, -32602)

    // 6) prompts/list & prompts/get
    const plist = await handleRequest({ jsonrpc: '2.0', id: 9, method: 'prompts/list' })
    assert.ok(plist.result.prompts.some((p) => p.name === 'blockbench-ysm-artist'))
    const pget = await handleRequest({
      jsonrpc: '2.0', id: 10, method: 'prompts/get',
      params: { name: 'blockbench-ysm-artist', arguments: { task: 'Make a knight skin' } },
    })
    assert.equal(pget.result.messages.length, 1)
    assert.match(pget.result.messages[0].content.text, /Make a knight skin/)

    // 7) resources/list & resources/read
    const rlist = await handleRequest({ jsonrpc: '2.0', id: 11, method: 'resources/list' })
    assert.ok(rlist.result.resources.some((r) => r.uri === 'blockbench://skills/blockbench-ysm-artist'))
    assert.ok(rlist.result.resources.some((r) => r.uri === 'blockbench://status'))

    const rskill = await handleRequest({
      jsonrpc: '2.0', id: 12, method: 'resources/read',
      params: { uri: 'blockbench://skills/blockbench-ysm-artist' },
    })
    assert.equal(rskill.result.contents[0].mimeType, 'text/markdown')
    assert.ok(rskill.result.contents[0].text.length > 500)

    const rstatus = await handleRequest({
      jsonrpc: '2.0', id: 13, method: 'resources/read',
      params: { uri: 'blockbench://status' },
    })
    const statusJson = JSON.parse(rstatus.result.contents[0].text)
    assert.equal(statusJson.ok, true)
    assert.equal(statusJson.connected, false)
  } finally {
    await agent.dispose()
    fs.rmSync(ws, { recursive: true, force: true })
  }
})

test('CLI stdio subprocess speaks pure JSON-RPC on stdout and logs only to stderr', async () => {
  const ws = tmpWorkspace()
  try {
    const child = spawn(process.execPath, [
      BIN_PATH,
      '--workspace-root', ws,
      '--project', 'stdio-test',
      '--no-auto-start',
    ], { stdio: ['pipe', 'pipe', 'pipe'] })

    const lines = []
    let stdoutBuf = ''
    let stderrBuf = ''
    const waiters = []

    const nextLine = (timeoutMs = 5000) => new Promise((resolve, reject) => {
      if (lines.length) return resolve(lines.shift())
      const timer = setTimeout(() => reject(new Error(`timeout waiting for stdout; stderr=${stderrBuf}`)), timeoutMs)
      waiters.push((line) => { clearTimeout(timer); resolve(line) })
    })

    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8')
      let idx
      while ((idx = stdoutBuf.indexOf('\n')) !== -1) {
        const line = stdoutBuf.slice(0, idx).trim()
        stdoutBuf = stdoutBuf.slice(idx + 1)
        if (!line) continue
        if (waiters.length) waiters.shift()(line)
        else lines.push(line)
      }
    })
    child.stderr.on('data', (chunk) => { stderrBuf += chunk.toString('utf8') })

    const send = (obj) => child.stdin.write(JSON.stringify(obj) + '\n')

    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } })
    const r1 = JSON.parse(await nextLine())
    assert.equal(r1.id, 1)
    assert.equal(r1.result.serverInfo.name, 'blockbench-ysm-mcp')

    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    const r2 = JSON.parse(await nextLine())
    assert.equal(r2.id, 2)
    assert.equal(r2.result.tools.length, 44)

    send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'bb_diagnostics', arguments: {} } })
    const r3 = JSON.parse(await nextLine())
    assert.equal(r3.id, 3)
    const diag = JSON.parse(r3.result.content[0].text)
    assert.equal(diag.ok, true)

    child.stdin.end()
    const exitCode = await new Promise((resolve) => child.on('exit', resolve))
    assert.equal(exitCode, 0)
    assert.match(stderrBuf, /\[blockbench-mcp\] ready/)
  } finally {
    fs.rmSync(ws, { recursive: true, force: true })
  }
})
