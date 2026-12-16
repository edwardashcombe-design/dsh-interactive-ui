import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { __testing, apply } from '../lib/index.js'

const HEADERS = { 'content-type': 'application/json', 'x-dsh-interactive-ui': '1' }

async function bootHost(t, { sessionId = 'conv-A' } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'dsh-iui-v2-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  t.after(() => {
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
  })

  const routes = []
  const tools = new Map()
  const sections = []
  const originalWarn = console.warn
  const originalInfo = console.info
  console.warn = () => {}
  console.info = () => {}
  t.after(() => { console.warn = originalWarn; console.info = originalInfo })

  const ctx = {
    webServer: { register(config) { routes.push(config); return () => {} } },
    tools: { register(definition) { tools.set(definition.name, definition); return () => tools.delete(definition.name) } },
    effect(fn) { fn() },
    get(service) {
      if (service === 'systemPrompt') return { section(section) { sections.push(section); return () => {} } }
      return undefined
    },
  }
  apply(ctx)

  const server = http.createServer((request, response) => {
    const pathname = String(request.url ?? '').split('?', 1)[0]
    const route = routes.find(item => item.kind === 'prefix' && pathname.startsWith(item.path))
    if (!route) { response.writeHead(404); response.end('no route'); return }
    Promise.resolve(route.handler(request, response)).catch((error) => { response.writeHead(500); response.end(String(error)) })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}`

  async function api(endpoint, body, { method = 'POST' } = {}) {
    const response = await fetch(`${base}/interactive-ui/api/${endpoint}`, {
      method, headers: HEADERS, body: method === 'GET' ? undefined : JSON.stringify(body),
    })
    const data = await response.json().catch(() => null)
    return { status: response.status, data }
  }
  async function execTool(name, args = {}, exec = { agent: { session: { id: sessionId } } }) {
    const tool = tools.get(name)
    assert.ok(tool, `tool ${name} should be registered`)
    return JSON.parse(await tool.execute(args, exec))
  }
  return { api, execTool, tools, sections }
}

function docOf(title, components) {
  return { protocol: 'interactive-ui/v2', title, components }
}

const CHECKLIST = {
  type: 'checklist', component_id: 'study', title: '今日学习任务',
  items: [
    { id: 'task_001', text: '完成模拟电路第二章复习', checked: false },
    { id: 'task_002', text: '整理第三章公式', checked: false },
    { id: 'task_003', text: '完成第四章选择题', checked: false },
    { id: 'task_004', text: '复习概率论', checked: false },
  ],
}

const ALL_CASES = [
  ['checklist', { items: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }] }, [
    ['toggle', { itemId: 'a', checked: true }, s => s.checked.a === true],
    ['add_item', { text: 'New' }, s => s.customItems.length === 1 && s.customItems[0].text === 'New'],
    ['remove_item', { itemId: 'a' }, s => s.removed.includes('a')],
  ]],
  ['progress', { value: 2, max: 10 }, [
    ['set_value', { value: 7 }, s => s.value === 7],
    ['increment', { delta: 2 }, s => s.value === 9],
  ]],
  ['selection', { options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], multiple: true }, [
    ['select', { optionId: 'a', selected: true }, s => s.selected.includes('a')],
  ]],
  ['table', { columns: [{ id: 'c1', label: 'C1' }, { id: 'c2', label: 'C2' }], rows: [{ id: 'r1', cells: { c1: '1', c2: '2' } }] }, [
    ['toggle_row', { rowId: 'r1', checked: true }, s => s.checked.r1 === true],
    ['add_row', { cells: { c1: '3', c2: '4' } }, s => s.customRows.length === 1],
    ['set_sort', { columnId: 'c1', direction: 'desc' }, s => s.sort?.columnId === 'c1'],
  ]],
  ['comparison', { items: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], criteria: [{ id: 'k1', label: 'K1', values: { a: '1', b: '2' } }] }, [
    ['pick', { itemId: 'a' }, s => s.preferred === 'a'],
    ['pick', { itemId: 'b', criterionId: 'k1' }, s => s.picks.k1 === 'b'],
  ]],
  ['timeline', { events: [{ id: 'e1', time: '09:00', title: 'E1', text: 'd' }] }, [
    ['toggle', { eventId: 'e1', done: true }, s => s.done.e1 === true],
    ['add_event', { time: '10:00', title: 'E2', text: 'x' }, s => s.customEvents.length === 1],
  ]],
  ['form', { fields: [{ id: 'f1', label: 'F1', type: 'text' }] }, [
    ['set_field', { fieldId: 'f1', value: 'hi' }, s => s.values.f1 === 'hi'],
    ['submit', {}, s => s.submitted === true],
  ]],
  ['flashcard', { cards: [{ id: 'c1', front: 'F', back: 'B' }, { id: 'c2', front: 'F2', back: 'B2' }] }, [
    ['flip', { cardId: 'c1' }, s => s.flipped.c1 === true],
    ['next', {}, s => s.index === 1],
    ['set_known', { cardId: 'c1', known: true }, s => s.known.c1 === true],
  ]],
  ['calendar', { month: '2026-12', events: [{ id: 'e1', date: '2026-12-16', title: 'E1' }] }, [
    ['toggle_date', { date: '2026-12-16' }, s => s.selected.includes('2026-12-16')],
    ['add_event', { date: '2026-12-17', title: 'N' }, s => s.customEvents.length === 1],
  ]],
  ['counter', { value: 3, step: 2, min: 0, max: 10 }, [
    ['increment', {}, s => s.value === 5],
    ['set', { value: 8 }, s => s.value === 8],
    ['reset', {}, s => s.value === 3],
  ]],
  ['tabs', { tabs: [{ id: 't1', label: 'T1', content: 'C1' }, { id: 't2', label: 'T2', content: 'C2' }] }, [
    ['select_tab', { tabId: 't2' }, s => s.active === 't2'],
  ]],
  ['accordion', { sections: [{ id: 's1', title: 'S1', content: 'C1' }] }, [
    ['toggle', { sectionId: 's1', open: true }, s => s.open.s1 === true],
  ]],
]

test('v2 render persists, survives reload, stays isolated, and regeneration merges by component/item id', async (t) => {
  const host = await bootHost(t)
  const rendered = await host.api('v2/render', {
    conversationId: 'conv-A', messageId: 'msg-1',
    payload: docOf('学习面板', [
      CHECKLIST,
      { type: 'progress', component_id: 'week_progress', title: '本周学习进度', label: '3/8', value: 3, max: 8 },
    ]),
  })
  assert.equal(rendered.status, 200)
  assert.equal(rendered.data.ok, true)
  assert.equal(rendered.data.value.components.length, 2)
  assert.equal(rendered.data.value.components[0].state.checked.task_001, false)
  assert.equal(rendered.data.value.components[0].definition_version, 1)
  assert.equal(rendered.data.value.components[1].state.value, 3)

  const toggled = await host.api('v2/action', { conversationId: 'conv-A', messageId: 'msg-1', componentId: 'study', action: 'toggle', params: { itemId: 'task_001', checked: true } })
  assert.equal(toggled.status, 200)
  assert.equal(toggled.data.value.state.checked.task_001, true)
  assert.equal(toggled.data.value.revision, 1)
  const inc = await host.api('v2/action', { conversationId: 'conv-A', messageId: 'msg-1', componentId: 'week_progress', action: 'increment', params: { delta: 1 } })
  assert.equal(inc.data.value.state.value, 4)

  // Isolated conversation/message.
  await host.api('v2/render', { conversationId: 'conv-B', messageId: 'msg-1', payload: docOf('另一个', [CHECKLIST]) })
  await host.api('v2/render', { conversationId: 'conv-A', messageId: 'msg-2', payload: docOf('另一条', [CHECKLIST]) })
  const statesB = await host.api('v2/state', { conversationId: 'conv-B' })
  assert.equal(statesB.data.value.components[0].state.checked.task_001, false)

  // Fresh store instance = simulated reload: state comes from disk.
  const reloaded = __testing.createStore(__testing.storeFile()).get('conv-A', 'msg-1', 'study')
  assert.equal(reloaded.state.checked.task_001, true)
  assert.equal(reloaded.state.checked.task_004, false)

  // Regenerated fence (changed title/items) keeps user state on surviving ids, drops removed ids, adds new items.
  const regenerated = await host.api('v2/render', {
    conversationId: 'conv-A', messageId: 'msg-1',
    payload: docOf('学习面板（更新）', [{
      type: 'checklist', component_id: 'study', title: '今日学习任务（修订）',
      items: [
        { id: 'task_001', text: '完成模拟电路第二章复习', checked: false },
        { id: 'task_002', text: '整理第三章公式（修订）', checked: false },
        { id: 'task_005', text: '新增任务', checked: false },
      ],
    }]),
  })
  assert.equal(regenerated.status, 200)
  const comp = regenerated.data.value.components[0]
  assert.equal(comp.definition.title, '今日学习任务（修订）')
  assert.equal(comp.state.checked.task_001, true)
  assert.equal(comp.state.checked.task_002, false)
  assert.equal(comp.state.checked.task_005, false)
  assert.equal(comp.state.checked.task_003, undefined)
  assert.equal(comp.definition_version, 2)
  assert.equal(comp.history.length, 1)
  assert.equal(comp.history[0].definition.title, '今日学习任务')
  // The second component is untouched by the other component's regeneration.
  const other = await host.api('v2/state', { conversationId: 'conv-A' })
  const week = other.data.value.components.find(c => c.componentId === 'week_progress' && c.messageId === 'msg-1')
  assert.equal(week.state.value, 4)
})

test('every registered v2 component accepts its actions through the API', async (t) => {
  const host = await bootHost(t)
  for (const [type, body, actions] of ALL_CASES) {
    const componentId = `c_${type}`
    const messageId = `m_${type}`
    const rendered = await host.api('v2/render', {
      conversationId: 'conv-A', messageId,
      payload: docOf(type, [{ type, component_id: componentId, ...body }]),
    })
    assert.equal(rendered.status, 200, `${type} render: ${JSON.stringify(rendered.data)}`)
    assert.equal(rendered.data.value.components[0].type, type)
    for (const [action, params, check] of actions) {
      const result = await host.api('v2/action', { conversationId: 'conv-A', messageId, componentId, action, params })
      assert.equal(result.status, 200, `${type}.${action}: ${JSON.stringify(result.data)}`)
      assert.ok(check(result.data.value.state), `${type}.${action} state check failed: ${JSON.stringify(result.data.value.state)}`)
    }
  }
  const listed = await host.api('v2/state', { conversationId: 'conv-A' })
  assert.equal(listed.data.value.components.length, ALL_CASES.length)
})

test('one message can render many different components; actions affect only the targeted component', async (t) => {
  const host = await bootHost(t)
  const payload = docOf('综合面板', [
    CHECKLIST,
    { type: 'progress', component_id: 'week_progress', title: '进度', value: 3, max: 8 },
    { type: 'selection', component_id: 'choice', title: '选一个', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], multiple: false },
    { type: 'comparison', component_id: 'compare', title: '对比', items: [{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }], criteria: [{ id: 'k', label: '价格', values: { x: '10', y: '20' } }] },
    { type: 'table', component_id: 'table', title: '记录', columns: [{ id: 'c1', label: '项目' }], rows: [{ id: 'r1', cells: { c1: 'A' } }] },
  ])
  const rendered = await host.api('v2/render', { conversationId: 'conv-A', messageId: 'msg-multi', payload })
  assert.equal(rendered.data.value.components.length, 5)
  assert.deepEqual(rendered.data.value.components.map(c => c.type), ['checklist', 'progress', 'selection', 'comparison', 'table'])

  await host.api('v2/action', { conversationId: 'conv-A', messageId: 'msg-multi', componentId: 'study', action: 'toggle', params: { itemId: 'task_002', checked: true } })
  await host.api('v2/action', { conversationId: 'conv-A', messageId: 'msg-multi', componentId: 'choice', action: 'select', params: { optionId: 'b' } })
  await host.api('v2/action', { conversationId: 'conv-A', messageId: 'msg-multi', componentId: 'compare', action: 'pick', params: { itemId: 'y' } })
  const listed = await host.api('v2/state', { conversationId: 'conv-A' })
  const byId = Object.fromEntries(listed.data.value.components.map(c => [c.componentId, c]))
  assert.equal(byId.study.state.checked.task_002, true)
  assert.deepEqual(byId.study.state.checked.task_001, false)
  assert.deepEqual(byId.choice.state.selected, ['b'])
  assert.equal(byId.compare.state.preferred, 'y')
  assert.equal(byId.table.state.checked?.r1, undefined)
})

test('AI tools read state, update definitions preserving user data and versions, act, and delete without resurrection', async (t) => {
  const host = await bootHost(t, { sessionId: 'conv-A' })
  await host.api('v2/render', {
    conversationId: 'conv-A', messageId: 'msg-tools',
    payload: docOf('工具测试', [
      CHECKLIST,
      { type: 'progress', component_id: 'week_progress', title: '本周学习进度', value: 3, max: 8 },
      { type: 'form', component_id: 'form1', title: '报名表', fields: [{ id: 'name', label: '姓名', type: 'text' }, { id: 'note', label: '备注', type: 'text' }] },
    ]),
  })
  await host.api('v2/action', { conversationId: 'conv-A', messageId: 'msg-tools', componentId: 'study', action: 'toggle', params: { itemId: 'task_001', checked: true } })
  await host.api('v2/action', { conversationId: 'conv-A', messageId: 'msg-tools', componentId: 'study', action: 'toggle', params: { itemId: 'task_002', checked: true } })
  await host.api('v2/action', { conversationId: 'conv-A', messageId: 'msg-tools', componentId: 'form1', action: 'set_field', params: { fieldId: 'name', value: '小明' } })

  const listed = await host.execTool('interactive_ui_list')
  assert.equal(listed.ok, true)
  assert.equal(listed.components.length, 3)
  const studySummary = listed.components.find(c => c.component_id === 'study')
  assert.equal(studySummary.state.checked.task_001, true)
  assert.equal(studySummary.summary.done, 2)
  assert.equal(studySummary.summary.total, 4)
  assert.equal(listed.components.find(c => c.component_id === 'form1').state.values.name, '小明')

  const updated = await host.execTool('interactive_ui_update', {
    component_id: 'study',
    definition: {
      title: 'AI 更新后的任务',
      items: [
        { id: 'task_001', text: '完成模拟电路第二章复习（保留）' },
        { id: 'task_003', text: '完成第四章选择题' },
        { id: 'task_009', text: '新加的一项', checked: true },
      ],
    },
  })
  assert.equal(updated.ok, true)
  assert.equal(updated.updated, true)
  assert.equal(updated.component.definition_version, 2)
  assert.equal(updated.component.history.length, 1)
  assert.deepEqual(updated.component.state.checked, { task_001: true, task_003: false, task_009: true })
  assert.deepEqual(updated.component.summary, { done: 2, total: 3, percent: 67 })

  const formUpdated = await host.execTool('interactive_ui_update', {
    component_id: 'form1',
    definition: { title: '报名表（新版）', fields: [{ id: 'name', label: '姓名', type: 'text' }, { id: 'phone', label: '电话', type: 'text' }] },
  })
  assert.equal(formUpdated.component.state.values.name, '小明')
  assert.equal(formUpdated.component.definition_version, 2)

  // Re-rendering the original AI fence must not overwrite tool-driven edits.
  const rerendered = await host.api('v2/render', { conversationId: 'conv-A', messageId: 'msg-tools', payload: docOf('工具测试', [
    CHECKLIST,
    { type: 'progress', component_id: 'week_progress', title: '本周学习进度', value: 3, max: 8 },
    { type: 'form', component_id: 'form1', title: '报名表', fields: [{ id: 'name', label: '姓名', type: 'text' }, { id: 'note', label: '备注', type: 'text' }] },
  ]) })
  const studyAfter = rerendered.data.value.components.find(c => c.componentId === 'study')
  assert.equal(studyAfter.definition.title, 'AI 更新后的任务')
  assert.equal(studyAfter.definition_version, 2)
  assert.equal(studyAfter.state.checked.task_001, true)

  // AI action tool equals a user click.
  const acted = await host.execTool('interactive_ui_action', { component_id: 'study', action: 'toggle', params: { itemId: 'task_003', checked: true } })
  assert.equal(acted.ok, true)
  assert.equal(acted.component.state.checked.task_003, true)
  assert.equal(acted.component.summary.done, 3)

  // Delete removes data and leaves a tombstone; old fences cannot resurrect it.
  const deleted = await host.execTool('interactive_ui_delete', { component_id: 'study' })
  assert.equal(deleted.ok, true)
  assert.equal(deleted.deleted, true)
  const afterDelete = await host.api('v2/render', { conversationId: 'conv-A', messageId: 'msg-tools', payload: docOf('工具测试', [CHECKLIST]) })
  assert.equal(afterDelete.status, 200)
  assert.equal(afterDelete.data.value.components[0].deleted, true)
  const listAfter = await host.execTool('interactive_ui_list')
  assert.equal(listAfter.components.some(c => c.component_id === 'study'), false)
  const store = __testing.createStore(__testing.storeFile())
  assert.equal(store.get('conv-A', 'msg-tools', 'study').deleted, true)
  assert.deepEqual(store.get('conv-A', 'msg-tools', 'study').state, {})
})

test('invalid v2 documents are rejected safely and legacy endpoints still work alongside v2', async (t) => {
  const host = await bootHost(t)
  const bad = await host.api('v2/render', { conversationId: 'conv-A', messageId: 'm1', payload: docOf('bad', [{ type: 'evil', component_id: 'x' }]) })
  assert.equal(bad.status, 400)
  assert.equal(bad.data.ok, false)
  const badAction = await host.api('v2/action', { conversationId: 'conv-A', messageId: 'm1', componentId: 'nope', action: 'toggle', params: {} })
  assert.equal(badAction.status, 404)

  // Legacy v1 checklist still renders and toggles through /render + /toggle.
  const legacyBody = { type: 'interactive_checklist', component_id: 'old', title: '旧清单', items: [{ id: 'a', text: 'A', checked: false }, { id: 'b', text: 'B', checked: false }] }
  const legacy = await host.api('render', { conversationId: 'conv-A', messageId: 'm-old', payload: legacyBody })
  assert.equal(legacy.status, 200)
  assert.equal(legacy.data.value.definition.protocol, 'interactive-ui/v1')
  const toggled = await host.api('toggle', { conversationId: 'conv-A', messageId: 'm-old', componentId: 'old', itemId: 'a', checked: true })
  assert.equal(toggled.status, 200)
  assert.equal(toggled.data.value.state.checked.a, true)

  // Both endpoints coexist without interfering; host still healthy.
  assert.equal((await host.api('health', null, { method: 'GET' })).status, 200)
})

test('table summary computes a live distribution and add_label survives AI updates', async (t) => {
  const host = await bootHost(t)
  const table = {
    type: 'table',
    component_id: 'time_log',
    title: '每日时间记录',
    columns: [
      { id: 'slot', label: '时间段' },
      { id: 'activity', label: '活动内容' },
      { id: 'category', label: '活动分类' },
      { id: 'minutes', label: '耗时' },
    ],
    rows: [
      { id: 'r1', cells: { slot: '09:00-10:30', activity: '复习', category: '学习', minutes: '90' } },
      { id: 'r2', cells: { slot: '10:30-11:00', activity: '刷手机', category: '休息', minutes: '30' } },
      { id: 'r3', cells: { slot: '11:00-11:30', activity: '背单词', category: '学习', minutes: '30分钟' } },
    ],
    add_label: '添加记录',
    summary: { groupBy: 'category', valueColumn: 'minutes', title: '每日时间分布', unit: '分钟' },
  }
  const rendered = await host.api('v2/render', { conversationId: 'conv-A', messageId: 'm-time', payload: docOf('时间记录', [table]) })
  assert.equal(rendered.status, 200)
  const comp = rendered.data.value.components.find(c => c.componentId === 'time_log')
  assert.equal(comp.definition.add_label, '添加记录')
  assert.equal(comp.summary.distribution.title, '每日时间分布')
  assert.equal(comp.summary.distribution.unit, '分钟')
  assert.equal(comp.summary.distribution.total, 150)
  assert.deepEqual(comp.summary.distribution.distribution, [
    { group: '学习', value: 120, share: 0.8 },
    { group: '休息', value: 30, share: 0.2 },
  ])

  // A user-added row updates the distribution immediately.
  const added = await host.api('v2/action', {
    conversationId: 'conv-A', messageId: 'm-time', componentId: 'time_log',
    action: 'add_row', params: { cells: { category: '运动', minutes: '45' } },
  })
  assert.equal(added.status, 200)
  assert.equal(added.data.value.summary.distribution.total, 195)
  assert.deepEqual(added.data.value.summary.distribution.distribution.map(d => [d.group, d.value, d.share]), [
    ['学习', 120, 0.6154], ['运动', 45, 0.2308], ['休息', 30, 0.1538],
  ])

  // AI edits preserve the user's added row and the recomputed distribution.
  const updated = await host.execTool('interactive_ui_update', {
    component_id: 'time_log',
    definition: { title: '每日时间记录（已更新）', add_label: '+ 记一笔', summary: { groupBy: 'category', valueColumn: 'minutes', unit: '分钟' } },
  })
  assert.equal(updated.component.definition.add_label, '+ 记一笔')
  assert.equal(updated.component.summary.distribution.total, 195)
  assert.ok(updated.component.state.customRows.some(r => r.cells.category === '运动'))

  // A summary referencing a missing column is rejected without corrupting the component.
  const badUpdate = await host.execTool('interactive_ui_update', {
    component_id: 'time_log', definition: { summary: { groupBy: 'nope', valueColumn: 'minutes' } },
  })
  assert.equal(badUpdate.ok, false)
  assert.equal(badUpdate.error, 'invalid_summary')
  const stateAfterBad = await host.api('v2/state', { conversationId: 'conv-A' })
  assert.equal(stateAfterBad.data.value.components.find(c => c.componentId === 'time_log').summary.distribution.total, 195)

  // Removing a row with numeric data recomputes the distribution.
  const removed = await host.api('v2/action', {
    conversationId: 'conv-A', messageId: 'm-time', componentId: 'time_log',
    action: 'remove_row', params: { rowId: 'r2' },
  })
  assert.equal(removed.status, 200)
  assert.equal(removed.data.value.summary.distribution.total, 165)
})

test('system prompt teaches proactive implicit UI generation and table.summary', async (t) => {
  const host = await bootHost(t)
  assert.ok(host.sections.some(s => s.name === 'interactive-ui'))
  const prompt = __testing.PROMPT_TEXT
  assert.match(prompt, /Implicit need/)
  assert.match(prompt, /Never make "should I build a component for you\?" a default confirmation step/)
  assert.match(prompt, /Implicit-need example/)
  assert.match(prompt, /每日时间记录|时间记录表/)
  assert.match(prompt, /table\.summary/)
  assert.match(prompt, /add_label/)
  assert.match(prompt, /Never force a component into every conversation/)
})
