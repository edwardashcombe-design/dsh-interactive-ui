import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { __testing, apply, inject } from '../lib/index.js'

const HEADERS = { 'content-type': 'application/json', 'x-dsh-interactive-ui': '1' }

function checklistBody(componentId, overrides = {}) {
  return {
    type: 'interactive_checklist',
    component_id: componentId,
    title: '今日学习任务',
    items: [
      { id: 'task_001', text: '完成模拟电路第二章复习', checked: false },
      { id: 'task_002', text: '整理第三章公式', checked: false },
      { id: 'task_003', text: '完成第四章选择题', checked: false },
      { id: 'task_004', text: '复习概率论', checked: false },
    ],
    ...overrides,
  }
}

function progressBody(componentId, overrides = {}) {
  return {
    type: 'interactive_progress',
    component_id: componentId,
    title: '学习进度',
    label: '本周计划',
    value: 3,
    max: 8,
    ...overrides,
  }
}

async function bootHost(t, { rejection, sessionId = 'conv-A', dshHome } = {}) {
  const home = dshHome ?? mkdtempSync(join(tmpdir(), 'dsh-iui-home-'))
  if (!dshHome) t.after(() => rmSync(home, { recursive: true, force: true }))
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  t.after(() => {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
  })

  const routes = []
  const tools = new Map()
  const sections = []
  const warnings = []
  const originalWarn = console.warn
  const originalInfo = console.info
  console.warn = (...args) => warnings.push(args.join(' '))
  console.info = () => {}
  t.after(() => {
    console.warn = originalWarn
    console.info = originalInfo
  })

  const ctx = {
    webServer: {
      register(config) {
        routes.push(config)
        return () => {
          const index = routes.indexOf(config)
          if (index >= 0) routes.splice(index, 1)
        }
      },
    },
    tools: {
      register(definition) {
        tools.set(definition.name, definition)
        return () => tools.delete(definition.name)
      },
    },
    effect(fn) {
      fn()
    },
    get(service) {
      if (service === 'systemPrompt') {
        return {
          section(section) {
            sections.push(section)
            return () => {}
          },
        }
      }
      if (service === 'connection') {
        return rejection ? { requestRejection: () => rejection } : undefined
      }
      return undefined
    },
  }

  apply(ctx)

  const server = http.createServer((request, response) => {
    const pathname = String(request.url ?? '').split('?', 1)[0]
    const route = routes.find(item => item.kind === 'prefix' && pathname.startsWith(item.path))
    if (!route) {
      response.writeHead(404)
      response.end('no route')
      return
    }
    Promise.resolve(route.handler(request, response)).catch((error) => {
      response.writeHead(500)
      response.end(String(error))
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}`

  async function api(endpoint, body, { headers = HEADERS, method = 'POST' } = {}) {
    const response = await fetch(`${base}/interactive-ui/api/${endpoint}`, {
      method,
      headers,
      body: method === 'GET' ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
    })
    const data = await response.json().catch(() => null)
    return { status: response.status, data, response }
  }

  async function execTool(name, args = {}, exec = { agent: { session: { id: sessionId } } }) {
    const tool = tools.get(name)
    assert.ok(tool, `tool ${name} should be registered`)
    const text = await tool.execute(args, exec)
    return JSON.parse(text)
  }

  return { home, base, routes, tools, sections, warnings, api, execTool, server }
}

test('host plugin registers route, tools and prompt section with no core modification', async (t) => {
  assert.deepEqual(inject, ['webServer', 'tools'])
  const host = await bootHost(t)
  assert.equal(host.routes.length, 1)
  assert.equal(host.routes[0].kind, 'prefix')
  assert.equal(host.routes[0].path, '/interactive-ui')
  assert.deepEqual([...host.tools.keys()].sort(), ['interactive_ui_action', 'interactive_ui_delete', 'interactive_ui_list', 'interactive_ui_update'])
  assert.equal(host.sections.length, 1)
  assert.equal(host.sections[0].name, 'interactive-ui')
  assert.match(host.sections[0].text(), /interactive_checklist/)
  assert.match(host.sections[0].text(), /interactive_progress/)
  for (const tool of host.tools.values()) {
    assert.equal(tool.output.schema.type, 'string')
    const rendered = tool.output.render({}, '{"ok":true}')
    assert.deepEqual(rendered, [{ type: 'text', text: '{"ok":true}' }])
  }
})

test('HTTP API enforces method, content type, CSRF header, JSON shape and admission', async (t) => {
  const host = await bootHost(t)
  assert.equal((await host.api('health', null, { method: 'GET' })).status, 200)
  assert.equal((await host.api('render', checklistBody('x'), { method: 'GET' })).status, 405)
  assert.equal((await host.api('nope', {})).status, 404)
  assert.equal((await host.api('render', checklistBody('x'), { headers: { 'content-type': 'application/json' } })).status, 403)
  assert.equal((await host.api('render', checklistBody('x'), { headers: { 'content-type': 'text/plain', 'x-dsh-interactive-ui': '1' } })).status, 415)
  assert.equal((await host.api('render', '{bad json')).status, 400)
  assert.equal((await host.api('render', '[]')).status, 400)
  assert.equal((await host.api('render', { conversationId: 'c', messageId: 'm', payload: { type: 'evil' } })).status, 400)
  assert.equal((await host.api('render', { conversationId: '', messageId: 'm', payload: checklistBody('x') })).status, 400)
  assert.equal((await host.api('render', { conversationId: 'c', messageId: 'm', payload: checklistBody('x') })).status, 200)

  const forbidden = await bootHost(t, { rejection: 401 })
  const response = await fetch(`${forbidden.base}/interactive-ui/api/health`)
  assert.equal(response.status, 401)
})

test('oversized JSON bodies are rejected with 413 without crashing the host', async (t) => {
  const host = await bootHost(t)
  const huge = JSON.stringify({ conversationId: 'c', messageId: 'm', payload: { type: 'interactive_checklist', component_id: 'big', title: 'x', items: [] }, pad: 'x'.repeat(600 * 1024) })
  const result = await host.api('render', huge)
  assert.equal(result.status, 413)
  assert.equal(result.data.ok, false)
  assert.equal(result.data.error.code, 'payload_too_large')
  assert.equal((await host.api('health', null, { method: 'GET' })).status, 200)
})

test('render is idempotent, toggle persists, and state survives host restart', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-iui-restart-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const host = await bootHost(t, { dshHome: home })

  const rendered = await host.api('render', { conversationId: 'conv-A', messageId: 'msg-1', payload: checklistBody('study') })
  assert.equal(rendered.status, 200)
  assert.equal(rendered.data.ok, true)
  const value = rendered.data.value
  assert.equal(value.definition.protocol, 'interactive-ui/v1')
  assert.deepEqual(value.state.checked, { task_001: false, task_002: false, task_003: false, task_004: false })
  assert.equal(value.revision, 0)

  const again = await host.api('render', { conversationId: 'conv-A', messageId: 'msg-1', payload: checklistBody('study') })
  assert.equal(again.data.value.revision, 0)
  assert.deepEqual(again.data.value.state.checked, value.state.checked)

  const toggled = await host.api('toggle', { conversationId: 'conv-A', messageId: 'msg-1', componentId: 'study', itemId: 'task_001', checked: true })
  assert.equal(toggled.status, 200)
  assert.equal(toggled.data.value.state.checked.task_001, true)
  assert.equal(toggled.data.value.revision, 1)

  const toggled2 = await host.api('toggle', { conversationId: 'conv-A', messageId: 'msg-1', componentId: 'study', itemId: 'task_002', checked: true })
  assert.equal(toggled2.data.value.revision, 2)
  assert.equal(toggled2.data.value.state.checked.task_002, true)

  const untoggled = await host.api('toggle', { conversationId: 'conv-A', messageId: 'msg-1', componentId: 'study', itemId: 'task_001', checked: false })
  assert.equal(untoggled.data.value.state.checked.task_001, false)
  assert.equal(untoggled.data.value.state.checked.task_002, true)

  // Fresh store instance = simulated restart: state comes from disk.
  const store = __testing.createStore(__testing.storeFile())
  assert.equal(store.get('conv-A', 'msg-1', 'study').state.checked.task_002, true)
})

test('conversations and messages are isolated; same component_id in another message starts clean', async (t) => {
  const host = await bootHost(t)
  await host.api('render', { conversationId: 'conv-A', messageId: 'msg-1', payload: checklistBody('study') })
  await host.api('render', { conversationId: 'conv-A', messageId: 'msg-2', payload: checklistBody('study', { title: '第二份清单' }) })
  await host.api('render', { conversationId: 'conv-B', messageId: 'msg-1', payload: checklistBody('study', { title: '另一个对话' }) })
  await host.api('toggle', { conversationId: 'conv-A', messageId: 'msg-1', componentId: 'study', itemId: 'task_001', checked: true })

  const otherMessage = await host.api('render', { conversationId: 'conv-A', messageId: 'msg-2', payload: checklistBody('study', { title: '第二份清单' }) })
  assert.equal(otherMessage.data.value.state.checked.task_001, false)
  const otherConversation = await host.api('render', { conversationId: 'conv-B', messageId: 'msg-1', payload: checklistBody('study', { title: '另一个对话' }) })
  assert.equal(otherConversation.data.value.state.checked.task_001, false)
  const original = await host.api('render', { conversationId: 'conv-A', messageId: 'msg-1', payload: checklistBody('study') })
  assert.equal(original.data.value.state.checked.task_001, true)
})

test('a changed fence merges by item id and keeps user ticks for surviving items', async (t) => {
  const host = await bootHost(t)
  await host.api('render', { conversationId: 'conv-A', messageId: 'msg-1', payload: checklistBody('study') })
  await host.api('toggle', { conversationId: 'conv-A', messageId: 'msg-1', componentId: 'study', itemId: 'task_001', checked: true })
  await host.api('toggle', { conversationId: 'conv-A', messageId: 'msg-1', componentId: 'study', itemId: 'task_002', checked: true })

  const edited = checklistBody('study', {
    title: '更新后的任务',
    items: [
      { id: 'task_002', text: '整理第三章公式（改）', checked: false },
      { id: 'task_005', text: '新增任务', checked: false },
    ],
  })
  const merged = await host.api('render', { conversationId: 'conv-A', messageId: 'msg-1', payload: edited })
  assert.equal(merged.status, 200)
  assert.equal(merged.data.value.definition.title, '更新后的任务')
  assert.deepEqual(merged.data.value.state.checked, { task_002: true, task_005: false })
  assert.equal(merged.data.value.revision, 3)

  // Rendering an unrelated new message cannot touch the old component.
  await host.api('render', { conversationId: 'conv-A', messageId: 'msg-new', payload: checklistBody('study') })
  const old = __testing.createStore(__testing.storeFile()).get('conv-A', 'msg-1', 'study')
  assert.equal(old.state.checked.task_002, true)
})

test('tools read user ticks per conversation and update while preserving item state', async (t) => {
  const host = await bootHost(t, { sessionId: 'conv-A' })
  await host.api('render', { conversationId: 'conv-A', messageId: 'msg-1', payload: checklistBody('study') })
  await host.api('render', { conversationId: 'conv-B', messageId: 'msg-1', payload: checklistBody('study') })
  await host.api('toggle', { conversationId: 'conv-A', messageId: 'msg-1', componentId: 'study', itemId: 'task_001', checked: true })
  await host.api('toggle', { conversationId: 'conv-A', messageId: 'msg-1', componentId: 'study', itemId: 'task_002', checked: true })
  await host.api('toggle', { conversationId: 'conv-B', messageId: 'msg-1', componentId: 'study', itemId: 'task_003', checked: true })

  const listedA = await host.execTool('interactive_ui_list')
  assert.equal(listedA.ok, true)
  assert.equal(listedA.components.length, 1)
  assert.equal(listedA.components[0].state.checked.task_001, true)
  assert.equal(listedA.components[0].state.checked.task_003, false)
  assert.deepEqual(listedA.components[0].summary, { done: 2, total: 4, percent: 50 })

  const listedB = await host.execTool('interactive_ui_list', { conversation_id: 'conv-B' })
  assert.deepEqual(listedB.components[0].state.checked, { task_001: false, task_002: false, task_003: true, task_004: false })

  const updated = await host.execTool('interactive_ui_update', {
    component_id: 'study',
    title: 'AI 更新后的任务',
    items: [
      { id: 'task_001', text: '完成模拟电路第二章复习（保留）' },
      { id: 'task_003', text: '完成第四章选择题' },
      { id: 'task_009', text: '新加的一项', checked: true },
    ],
  })
  assert.equal(updated.ok, true)
  assert.equal(updated.updated, true)
  assert.deepEqual(updated.component.state.checked, { task_001: true, task_003: false, task_009: true })
  assert.deepEqual(updated.component.summary, { done: 2, total: 3, percent: 67 })

  // Re-rendering the original AI fence must not overwrite the tool-driven edit.
  const rerendered = await host.api('render', { conversationId: 'conv-A', messageId: 'msg-1', payload: checklistBody('study') })
  assert.equal(rerendered.data.value.definition.title, 'AI 更新后的任务')
  assert.equal(rerendered.data.value.state.checked.task_001, true)
  assert.equal(rerendered.data.value.state.checked.task_002, undefined)

  const withoutPreserve = await host.execTool('interactive_ui_update', {
    component_id: 'study',
    preserve_checked: false,
    items: [
      { id: 'task_001', text: 'A', checked: false },
      { id: 'task_003', text: 'B', checked: false },
    ],
  })
  assert.deepEqual(withoutPreserve.component.state.checked, { task_001: false, task_003: false })
})

test('tools: not found / validation errors stay structured and never throw', async (t) => {
  const host = await bootHost(t)
  const missing = await host.execTool('interactive_ui_update', { component_id: 'nope', title: 'x' })
  assert.equal(missing.ok, false)
  assert.equal(missing.error, 'not_found')
  const badId = await host.execTool('interactive_ui_update', { component_id: '<x>' })
  assert.equal(badId.ok, false)
  assert.match(badId.error, /^invalid_/)
  const noConv = await host.execTool('interactive_ui_list', {}, {})
  assert.equal(noConv.ok, false)
  assert.equal(noConv.error, 'missing_conversation')

  await host.api('render', { conversationId: 'conv-A', messageId: 'msg-1', payload: checklistBody('study') })
  const badUpdate = await host.execTool('interactive_ui_update', { component_id: 'study', items: [{ id: 'bad id', text: 'x' }] })
  assert.equal(badUpdate.ok, false)
  assert.match(badUpdate.error, /^invalid_/)
  // The failed update must not damage the stored component.
  const listed = await host.execTool('interactive_ui_list')
  assert.equal(listed.components[0].title, '今日学习任务')
})

test('delete removes definition and state, leaves a tombstone, and blocks resurrection', async (t) => {
  const host = await bootHost(t)
  await host.api('render', { conversationId: 'conv-A', messageId: 'msg-1', payload: checklistBody('study') })
  await host.api('toggle', { conversationId: 'conv-A', messageId: 'msg-1', componentId: 'study', itemId: 'task_001', checked: true })

  const deleted = await host.execTool('interactive_ui_delete', { component_id: 'study' })
  assert.equal(deleted.ok, true)
  assert.equal(deleted.deleted, true)
  const stored = __testing.createStore(__testing.storeFile()).get('conv-A', 'msg-1', 'study')
  assert.equal(stored.deleted, true)
  assert.equal(stored.definition, null)
  assert.deepEqual(stored.state, {})
  assert.equal(stored.deletedAt.length > 0, true)

  const listed = await host.execTool('interactive_ui_list')
  assert.deepEqual(listed.components, [])
  const listedDeleted = await host.execTool('interactive_ui_list', { include_deleted: true })
  assert.equal(listedDeleted.components.length, 1)
  assert.equal(listedDeleted.components[0].deleted, true)

  const renderAfterDelete = await host.api('render', { conversationId: 'conv-A', messageId: 'msg-1', payload: checklistBody('study') })
  assert.equal(renderAfterDelete.data.ok, true)
  assert.equal(renderAfterDelete.data.value.deleted, true)

  const toggleAfterDelete = await host.api('toggle', { conversationId: 'conv-A', messageId: 'msg-1', componentId: 'study', itemId: 'task_001', checked: false })
  assert.equal(toggleAfterDelete.status, 404)
  const secondDelete = await host.execTool('interactive_ui_delete', { component_id: 'study' })
  assert.equal(secondDelete.ok, true)
  assert.equal(secondDelete.already_deleted, true)

  // Deleting one conversation's component never touches another conversation.
  await host.api('render', { conversationId: 'conv-B', messageId: 'msg-1', payload: checklistBody('study') })
  const stillB = await host.execTool('interactive_ui_list', { conversation_id: 'conv-B' })
  assert.equal(stillB.components.length, 1)
})

test('toggle validates ids, component type, item membership and existence', async (t) => {
  const host = await bootHost(t)
  await host.api('render', { conversationId: 'conv-A', messageId: 'msg-1', payload: checklistBody('study') })
  await host.api('render', { conversationId: 'conv-A', messageId: 'msg-1', payload: progressBody('bar') })

  assert.equal((await host.api('toggle', { conversationId: 'conv-A', messageId: 'msg-1', componentId: 'study', itemId: 'nope', checked: true })).status, 400)
  assert.equal((await host.api('toggle', { conversationId: 'conv-A', messageId: 'msg-1', componentId: 'study', itemId: 'task_001', checked: 'yes' })).status, 400)
  assert.equal((await host.api('toggle', { conversationId: 'conv-A', messageId: 'msg-1', componentId: 'missing', itemId: 'task_001', checked: true })).status, 404)
  assert.equal((await host.api('toggle', { conversationId: 'conv-A', messageId: 'msg-1', componentId: 'bar', itemId: 'task_001', checked: true })).status, 400)
  assert.equal((await host.api('toggle', { conversationId: 'conv-A', messageId: 'msg-1', componentId: 'study', itemId: 'task_001', checked: true })).status, 200)

  const listed = await host.execTool('interactive_ui_list')
  const bar = listed.components.find(item => item.component_id === 'bar')
  assert.deepEqual(bar.summary, { value: 3, max: 8, percent: 38 })
  const progressEdit = await host.execTool('interactive_ui_update', { component_id: 'bar', value: 8 })
  assert.equal(progressEdit.ok, true)
  assert.deepEqual(progressEdit.component.summary, { value: 8, max: 8, percent: 100 })
  const progressClamp = await host.execTool('interactive_ui_update', { component_id: 'bar', value: 999, max: 10 })
  assert.deepEqual(progressClamp.component.summary, { value: 10, max: 10, percent: 100 })
})
