import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PROTOCOL_VERSION,
  initialStateFor,
  mergeState,
  normalizeDefinition,
  summarizeRecord,
  validateId,
  validateOpaqueId,
} from '../lib/validation.js'

function checklist(overrides = {}) {
  return {
    type: 'interactive_checklist',
    component_id: 'study_tasks',
    title: '今日学习任务',
    items: [
      { id: 'task_001', text: '完成模拟电路第二章复习', checked: false },
      { id: 'task_002', text: '整理第三章公式', checked: true },
    ],
    ...overrides,
  }
}

test('accepts the documented checklist payload and fills protocol + checked defaults', () => {
  const result = normalizeDefinition({
    type: 'interactive_checklist',
    component_id: 'example_001',
    title: '今日学习任务',
    items: [
      { id: 'task_001', text: '完成模拟电路复习' },
      { id: 'task_002', text: '整理课程公式', checked: true },
    ],
  })
  assert.equal(result.ok, true)
  assert.deepEqual(result.definition, {
    protocol: PROTOCOL_VERSION,
    type: 'interactive_checklist',
    component_id: 'example_001',
    title: '今日学习任务',
    items: [
      { id: 'task_001', text: '完成模拟电路复习', checked: false },
      { id: 'task_002', text: '整理课程公式', checked: true },
    ],
  })
})

test('canonical types and short aliases normalize to the same definition', () => {
  const a = normalizeDefinition(checklist({ type: 'checklist' }))
  const b = normalizeDefinition(checklist({ type: 'interactive_checklist' }))
  assert.equal(a.ok, true)
  assert.deepEqual(a.definition, b.definition)

  const progress = normalizeDefinition({
    protocol: PROTOCOL_VERSION,
    type: 'interactive_progress',
    component_id: 'study_progress',
    title: '学习进度',
    label: '本周计划',
    value: 3,
    max: 8,
  })
  assert.equal(progress.ok, true)
  assert.equal(progress.definition.type, 'interactive_progress')
  assert.equal(progress.definition.value, 3)
  assert.equal(progress.definition.max, 8)
})

test('progress clamps value into 0..max and defaults max to 100', () => {
  const low = normalizeDefinition({
    type: 'interactive_progress', component_id: 'p1', title: 'P', value: -5, max: 10,
  })
  assert.equal(low.definition.value, 0)
  const high = normalizeDefinition({
    type: 'interactive_progress', component_id: 'p1', title: 'P', value: 99, max: 10,
  })
  assert.equal(high.definition.value, 10)
  const defMax = normalizeDefinition({
    type: 'interactive_progress', component_id: 'p1', title: 'P', value: 50,
  })
  assert.equal(defMax.definition.max, 100)
  assert.equal(defMax.definition.label, '')
})

test('unknown fields, HTML payloads and prototype keys are dropped or rejected safely', () => {
  const raw = checklist({
    onload: 'alert(1)',
    html: '<script>alert(1)</script>',
    items: [
      { id: 'a', text: '<img src=x onerror=alert(1)>', checked: false, html: '<b>x</b>', onclick: 'evil()' },
    ],
  })
  const result = normalizeDefinition(raw)
  assert.equal(result.ok, true)
  // Text is preserved as plain data; the renderer must place it in a text node.
  assert.equal(result.definition.items[0].text, '<img src=x onerror=alert(1)>')
  assert.deepEqual(Object.keys(result.definition).sort(), ['component_id', 'items', 'protocol', 'title', 'type'])
  assert.deepEqual(Object.keys(result.definition.items[0]).sort(), ['checked', 'id', 'text'])
  assert.equal(JSON.stringify(result.definition).includes('onload'), false)

  const polluted = JSON.parse('{"type":"interactive_checklist","component_id":"x","title":"t","__proto__":{"polluted":true},"items":[{"id":"a","text":"b"}]}')
  const result2 = normalizeDefinition(polluted)
  assert.equal(result2.ok, true)
  assert.equal({}.polluted, undefined)
  assert.equal(Object.hasOwn(result2.definition, '__proto__'), false)
})

test('rejects malformed, unknown, and oversized definitions', () => {
  assert.equal(normalizeDefinition(null).ok, false)
  assert.equal(normalizeDefinition([]).ok, false)
  assert.equal(normalizeDefinition('x').ok, false)
  assert.equal(normalizeDefinition(checklist({ type: 'interactive_html' })).code, 'unsupported_type')
  assert.equal(normalizeDefinition(checklist({ protocol: 'interactive-ui/v9' })).code, 'unsupported_protocol')
  assert.equal(normalizeDefinition(checklist({ component_id: '../bad id' })).code, 'invalid_component_id')
  assert.equal(normalizeDefinition(checklist({ component_id: '<script>' })).ok, false)
  assert.equal(normalizeDefinition(checklist({ items: [] })).code, 'invalid_items')
  assert.equal(normalizeDefinition(checklist({ items: 'nope' })).code, 'invalid_items')
  assert.equal(normalizeDefinition(checklist({ items: Array.from({ length: 51 }, (_, i) => ({ id: 'i' + i, text: 't' })) })).code, 'invalid_items')
  assert.equal(normalizeDefinition(checklist({ items: [{ id: 'a', text: 'one' }, { id: 'a', text: 'two' }] })).code, 'duplicate_item')
  assert.equal(normalizeDefinition(checklist({ items: [{ id: 'a', text: '   ' }] })).code, 'invalid_item_text')
  assert.equal(normalizeDefinition(checklist({ items: [{ id: 'a', text: 'x'.repeat(241) }] })).code, 'invalid_item_text')
  assert.equal(normalizeDefinition(checklist({ items: [{ id: 'a', text: 'line\nbreak' }] })).code, 'invalid_item_text')
  assert.equal(normalizeDefinition(checklist({ items: [{ id: 'a', text: 'ok', checked: 'yes' }] })).code, 'invalid_checked')
  assert.equal(normalizeDefinition(checklist({ title: 123 })).code, 'invalid_title')
  assert.equal(normalizeDefinition({ type: 'interactive_progress', component_id: 'p', title: 'P', value: '3' }).code, 'invalid_value')
  assert.equal(normalizeDefinition({ type: 'interactive_progress', component_id: 'p', title: 'P', value: 3, max: 0 }).code, 'invalid_max')
  assert.equal(normalizeDefinition({ type: 'interactive_progress', component_id: 'p', title: 'P', value: Number.NaN }).code, 'invalid_value')
})

test('ids are restricted to the documented safe charset', () => {
  assert.equal(validateId('task_001').ok, true)
  assert.equal(validateId('a.b:c-d_e').ok, true)
  assert.equal(validateId('').ok, false)
  assert.equal(validateId('-leading').ok, false)
  assert.equal(validateId('has space').ok, false)
  assert.equal(validateId('x'.repeat(81)).ok, false)
  assert.equal(validateOpaqueId('chat:session_1').ok, true)
  assert.equal(validateOpaqueId('').ok, false)
  assert.equal(validateOpaqueId('x'.repeat(201)).ok, false)
})

test('mergeState preserves checked values for surviving item ids only', () => {
  const prevDef = normalizeDefinition(checklist()).definition
  const prevState = initialStateFor(prevDef)
  prevState.checked.task_002 = false
  prevState.checked.task_001 = true

  const nextDef = normalizeDefinition(checklist({
    items: [
      { id: 'task_002', text: '整理第三章公式（改名）', checked: true },
      { id: 'task_003', text: '新增任务', checked: false },
    ],
  })).definition
  const merged = mergeState(prevDef, prevState, nextDef, true)
  assert.deepEqual(merged, { checked: { task_002: false, task_003: false } })

  const reset = mergeState(prevDef, prevState, nextDef, false)
  assert.deepEqual(reset, { checked: { task_002: true, task_003: false } })
})

test('summarizeRecord reports checklist and progress progress numbers', () => {
  const def = normalizeDefinition(checklist()).definition
  const record = {
    conversationId: 'c1', messageId: 'm1', componentId: 'study_tasks',
    definition: def, state: { checked: { task_001: true, task_002: false } },
    revision: 3, deleted: false, updatedAt: '2026-01-01T00:00:00.000Z',
  }
  const summary = summarizeRecord(record)
  assert.deepEqual(summary.summary, { done: 1, total: 2, percent: 50 })
  assert.equal(summary.state.checked.task_001, true)

  const pdef = normalizeDefinition({
    type: 'interactive_progress', component_id: 'p', title: 'P', value: 3, max: 8,
  }).definition
  const psummary = summarizeRecord({ ...record, definition: pdef, state: {}, componentId: 'p' })
  assert.deepEqual(psummary.summary, { value: 3, max: 8, percent: 38 })
})
