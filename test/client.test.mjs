import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { normalizeDocument, initialStateFor } from '../lib/validation.js'

const clientSource = readFileSync(fileURLToPath(new URL('../lib/client.js', import.meta.url)), 'utf8')

const CANONICAL = ['checklist', 'progress', 'selection', 'table', 'comparison', 'timeline', 'form', 'flashcard', 'calendar', 'counter', 'tabs', 'accordion']
const LEGACY = ['interactive_checklist', 'interactive_progress']

function fakeReact() {
  class Component {
    constructor(props) { this.props = props }
    setState(patch) { this.state = { ...this.state, ...(typeof patch === 'function' ? patch(this.state) : patch) } }
  }
  Component.prototype.isReactComponent = {}
  return {
    Fragment: 'Fragment',
    Component,
    createElement(type, props, ...children) {
      return { type, props: props ?? {}, children: children.flat(Infinity) }
    },
    useRef(initial) { return { current: initial } },
    useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}] },
    useEffect() {},
    useLayoutEffect() {},
    useCallback(fn) { return fn },
    useMemo(fn) { return fn() },
  }
}

function loadClient() {
  const styles = []
  const fakeDocument = {
    getElementById(id) {
      return id === 'dsh-interactive-ui-style' ? (styles.find(tag => tag.id === id) ?? null) : null
    },
    createElement(tagName) {
      return {
        tagName, id: '', dataset: {}, attrs: {}, textContent: '',
        setAttribute(name, value) { this.attrs[name] = String(value) },
      }
    },
    head: {
      appendChild(tag) {
        if (tag.id) styles.push(tag)
        return tag
      },
    },
  }
  let loaded = null
  const sandbox = {
    window: {
      __ModuleLoader__: { load(entry) { loaded = entry } },
      matchMedia: () => ({ matches: false }),
    },
    document: fakeDocument,
    console,
    fetch: () => { throw new Error('fetch should not be called in this unit test') },
    AbortController, setTimeout, clearTimeout,
    Object, Array, Map, Set, JSON, Math, Number, String, Boolean, Error, RegExp, Date, isFinite,
  }
  sandbox.globalThis = sandbox
  vm.runInNewContext(clientSource, sandbox, { filename: 'lib/client.js' })
  assert.ok(loaded, 'client bundle must call window.__ModuleLoader__.load')
  assert.equal(loaded.id, 'dsh-interactive-ui')
  const React = fakeReact()
  const exports = loaded.factory((name) => {
    if (name === 'react') return React
    throw new Error(`unexpected require: ${name}`)
  })
  return { exports, React, styles, sandbox }
}

function walk(node, visit) {
  if (node === null || node === undefined || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit)
    return
  }
  visit(node)
  if (typeof node.type === 'function' && node.type.prototype?.isReactComponent === undefined) {
    walk(node.type(node.props), visit)
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) walk(child, visit)
  }
}

function findAll(tree, predicate) {
  const found = []
  walk(tree, node => { if (predicate(node)) found.push(node) })
  return found
}

function textOf(tree) {
  const out = []
  walk(tree, node => {
    for (const child of node.children ?? []) if (typeof child === 'string') out.push(child)
  })
  return out.join('|')
}

function same(actual, expected, message) {
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, message)
}

function mountSlot() {
  const { exports, React, styles, sandbox } = loadClient()
  const injections = []
  const registrations = []
  const ctx = {
    slots: {
      inject(name, callback) { injections.push({ name, callback }); return callback() },
      register(meta, component) { registrations.push({ meta, component }); return () => {} },
    },
  }
  exports.apply(ctx)
  return { exports, React, styles, sandbox, injections, registrations }
}

const SAMPLES = {
  checklist: { items: [{ id: 'a', text: 'A' }] },
  progress: { value: 2, max: 10, label: 'x' },
  selection: { options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], multiple: true },
  table: { columns: [{ id: 'c1', label: 'C1' }, { id: 'c2', label: 'C2' }], rows: [{ id: 'r1', cells: { c1: '1', c2: '2' } }] },
  comparison: { items: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], criteria: [{ id: 'k1', label: 'K1', values: { a: '1', b: '2' } }] },
  timeline: { events: [{ id: 'e1', time: '09:00', title: 'E1', text: 'd' }] },
  form: { fields: [{ id: 'f1', label: 'F1', type: 'text' }] },
  flashcard: { cards: [{ id: 'c1', front: 'F', back: 'B' }] },
  calendar: { month: '2026-12', events: [{ id: 'e1', date: '2026-12-16', title: 'E1' }] },
  counter: { value: 3, step: 1, min: 0, max: 10, label: 'count' },
  tabs: { tabs: [{ id: 't1', label: 'T1', content: 'C1' }, { id: 't2', label: 'T2', content: 'C2' }] },
  accordion: { sections: [{ id: 's1', title: 'S1', content: 'C1' }] },
}

function makeDef(type, extra = {}, id = `c_${type}`) {
  const result = normalizeDocument({ title: 'Test', components: [{ type, component_id: id, ...SAMPLES[type], ...extra }] })
  assert.equal(result.ok, true, `${type} sample must validate: ${JSON.stringify(result)}`)
  return result.document.components[0]
}

test('client bundle exposes apply + inject and registers the interactive-ui fence layer', () => {
  const { exports, injections, registrations, styles, sandbox } = mountSlot()
  assert.deepEqual([...exports.inject], ['slots'])
  assert.equal(typeof exports.apply, 'function')
  assert.equal(injections.length, 1)
  assert.equal(injections[0].name, 'conversation.chat.markdown.fence')
  assert.equal(registrations.length, 1)
  assert.deepEqual(JSON.parse(JSON.stringify(registrations[0].meta)), {
    name: 'conversation.chat.markdown.fence',
    key: 'interactive-ui',
    id: 'dsh-interactive-ui/fence',
  })
  assert.equal(typeof registrations[0].component, 'function')
  assert.equal(styles.length, 1)
  assert.equal(styles[0].id, 'dsh-interactive-ui-style')
  assert.equal(styles[0].attrs['data-iui-owned'], 'true')
  assert.match(styles[0].textContent, /\.iui-card/)
  assert.match(styles[0].textContent, /prefers-color-scheme:\s*dark/)
  assert.match(styles[0].textContent, /@media\s*\(max-width:\s*560px\)/)
  assert.match(styles[0].textContent, /prefers-reduced-motion/)
  assert.equal(sandbox.window.__DSH_INTERACTIVE_UI__.version, '2.0.0')
  assert.equal(sandbox.window.__DSH_INTERACTIVE_UI__.protocol, 'interactive-ui/v2')
})

test('styles and component registrations are idempotent across repeated apply calls', () => {
  const { exports, styles, sandbox } = loadClient()
  const makeCtx = () => {
    const regs = []
    return {
      regs,
      ctx: {
        slots: {
          inject(_name, cb) { return cb() },
          register(meta, component) { regs.push({ meta, component }); return () => {} },
        },
      },
    }
  }
  const first = makeCtx()
  const second = makeCtx()
  exports.apply(first.ctx)
  exports.apply(second.ctx)
  assert.equal(styles.length, 1, 'style tag must be injected only once')
  assert.equal(first.regs.length, 1)
  assert.equal(second.regs.length, 1)

  const api = sandbox.window.__DSH_INTERACTIVE_UI__
  const listed = api.listComponents()
  assert.equal(listed.length, 14)
  assert.deepEqual(listed.filter(entry => entry.builtin).map(entry => entry.type).sort(), [...CANONICAL, ...LEGACY].sort())
  assert.ok(listed.every(entry => entry.builtin === true))

  // v2 registry API: registerComponent({type, label, render}) -> unregister fn, rejects duplicates and invalid entries.
  assert.throws(() => api.registerComponent({ type: 'checklist', render: () => null }), /already registered/)
  assert.throws(() => api.registerComponent({ type: '', render: () => null }), /type is required/)
  assert.throws(() => api.registerComponent({ type: 'rating' }), /render function is required/)
  const unregister = api.registerComponent({ type: 'rating', label: '评分', render: () => null })
  assert.equal(typeof unregister, 'function')
  assert.equal(api.hasComponent('rating'), true)
  assert.equal(api.listComponents().length, 15)
  assert.throws(() => api.registerComponent({ type: 'rating', render: () => null }), /already registered/)
  unregister()
  assert.equal(api.hasComponent('rating'), false)
  assert.equal(api.listComponents().length, 14)
})

test('lib/styles.css stays in sync with the runtime-injected stylesheet', () => {
  const standalone = readFileSync(new URL('../lib/styles.css', import.meta.url), 'utf8')
  const { styles } = mountSlot()
  assert.equal(styles[0].textContent.trim(), standalone.trim())
})

test('all 12 v2 components render their normalized definitions without throwing or injecting HTML', () => {
  const { sandbox } = mountSlot()
  const api = sandbox.window.__DSH_INTERACTIVE_UI__
  for (const type of CANONICAL) {
    const def = makeDef(type)
    const entry = api.getComponent(type)
    assert.ok(entry, `component ${type} must be registered`)
    const state = initialStateFor(def)
    let tree
    assert.doesNotThrow(() => {
      tree = entry.render({ definition: def, state, dispatch: () => Promise.resolve({ ok: true }), componentId: def.component_id })
    }, `render ${type}`)
    assert.ok(tree && typeof tree === 'object', `${type} must return a tree`)
    assert.ok(findAll(tree, node => typeof node.type === 'string').length > 0, `${type} must render DOM elements`)
    assert.deepEqual(findAll(tree, node => node.props && (node.props.dangerouslySetInnerHTML !== undefined || node.props.innerHTML !== undefined)), [], `${type} must not use raw HTML`)
    const active = findAll(tree, node => ['script', 'iframe', 'object', 'embed'].includes(node.type))
    assert.deepEqual(active, [], `${type} must not create active HTML elements`)
    assert.equal(findAll(tree, node => node.props && node.props['data-iui-component-id'] === def.component_id).length > 0, true, `${type} root must carry component id`)
  }
})

test('checklist renderer: state-derived progress, dispatch wiring, optimistic update, add/remove affordances', () => {
  const { exports, sandbox } = mountSlot()
  const api = sandbox.window.__DSH_INTERACTIVE_UI__
  const def = makeDef('checklist', {
    title: '今日学习任务',
    items: [
      { id: 'a', text: 'A', checked: false },
      { id: 'b', text: 'B', checked: false },
      { id: 'c', text: 'C', checked: false },
      { id: 'd', text: 'D', checked: false },
    ],
  }, 'study')
  const state = { checked: { a: false, b: true, c: false, d: false } }
  const calls = []
  const render = (s) => api.getComponent('checklist').render({
    definition: def, state: s, componentId: 'study',
    dispatch: (action, params) => { calls.push([action, params]); return Promise.resolve({ ok: true }) },
  })
  const tree = render(state)
  const inputs = findAll(tree, node => node.type === 'input' && node.props.type === 'checkbox')
  assert.equal(inputs.length, 4)
  assert.deepEqual(inputs.map(input => input.props.checked), [false, true, false, false])
  assert.equal(findAll(tree, node => node.props?.className === 'iui-badge')[0].children[0], '1/4')
  const bar = findAll(tree, node => node.props?.role === 'progressbar')[0]
  assert.equal(bar.props['data-iui-percent'], '25')
  assert.equal(findAll(tree, node => node.props?.className === 'iui-bar-fill')[0].props.style.width, '25%')

  inputs[0].props.onChange({ target: { checked: true } })
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['toggle', { itemId: 'a', checked: true }]])

  const optimistic = exports._internal.optimisticState
  const after = render(optimistic(def, state, 'toggle', { itemId: 'a', checked: true }))
  assert.equal(findAll(after, node => node.props?.className === 'iui-badge')[0].children[0], '2/4')
  assert.equal(findAll(after, node => node.props?.role === 'progressbar')[0].props['data-iui-percent'], '50')
  assert.equal(findAll(after, node => node.props?.className === 'iui-bar-fill')[0].props.style.width, '50%')

  // Add/remove controls dispatch their own actions.
  const removeBtn = findAll(tree, node => node.type === 'button' && node.props['data-iui-remove'] === 'b')[0]
  removeBtn.props.onClick()
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1])), ['remove_item', { itemId: 'b' }])
  assert.equal(findAll(tree, node => node.props?.['data-iui-add-btn'] === 'true').length, 1)

  // Persisted/custom items merge with base items and removed ids disappear.
  const customState = { checked: { a: true, x1: true }, customItems: [{ id: 'x1', text: '自定义' }], removed: ['d'] }
  const customTree = render(customState)
  assert.equal(findAll(customTree, node => node.type === 'input' && node.props.type === 'checkbox').length, 4)
  assert.equal(findAll(customTree, node => node.props?.className === 'iui-badge')[0].children[0], '2/4')
  // All done => 100% + data-complete marker.
  const fullTree = render({ checked: { a: true, b: true, c: true, d: true } })
  assert.equal(findAll(fullTree, node => node.props?.className === 'iui-bar-fill')[0].props['data-complete'], 'true')
})

test('optimisticState mirrors server-side rules for instant UI updates', () => {
  const { exports } = mountSlot()
  const optimistic = exports._internal.optimisticState

  const cl = makeDef('checklist', { items: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }] })
  same(optimistic(cl, { checked: {} }, 'toggle', { itemId: 'a', checked: true }), { checked: { a: true } })
  same(optimistic(cl, { checked: { a: true } }, 'toggle', { itemId: 'a' }), { checked: { a: false } })
  const untouched = { checked: {} }
  assert.equal(optimistic(cl, untouched, 'toggle', { itemId: 'zzz', checked: true }), untouched)

  const pg = makeDef('progress', { value: 2, max: 10 })
  same(optimistic(pg, { value: 2 }, 'set_value', { value: 999 }), { value: 10 })
  same(optimistic(pg, { value: 2 }, 'increment', { delta: 3 }), { value: 5 })
  same(optimistic(pg, { value: 2 }, 'decrement', { delta: 5 }), { value: 0 })

  const sel = makeDef('selection', { multiple: true })
  same(optimistic(sel, { selected: ['a'] }, 'select', { optionId: 'b', selected: true }), { selected: ['a', 'b'] })
  same(optimistic(sel, { selected: ['a', 'b'] }, 'select', { optionId: 'a', selected: false }), { selected: ['b'] })
  const single = makeDef('selection', { multiple: false, id: 'single' }, 'single')
  same(optimistic(single, { selected: ['a'] }, 'select', { optionId: 'b' }), { selected: ['b'] })
  same(optimistic(single, { selected: ['a'] }, 'select', { optionId: 'a' }), { selected: [] })

  const tb = makeDef('table')
  same(optimistic(tb, { checked: {} }, 'toggle_row', { rowId: 'r1', checked: true }).checked, { r1: true })
  same(optimistic(tb, {}, 'set_sort', { columnId: 'c1', direction: 'desc' }).sort, { columnId: 'c1', direction: 'desc' })
  assert.equal(optimistic(tb, {}, 'set_sort', { columnId: null }).sort, null)

  const cmp = makeDef('comparison')
  assert.equal(optimistic(cmp, {}, 'pick', { itemId: 'a' }).preferred, 'a')
  assert.equal(optimistic(cmp, { preferred: 'a' }, 'pick', { itemId: 'a' }).preferred, '')
  same(optimistic(cmp, { picks: {} }, 'pick', { itemId: 'a', criterionId: 'k1' }).picks, { k1: 'a' })
  same(optimistic(cmp, { picks: { k1: 'a' } }, 'pick', { itemId: 'a', criterionId: 'k1' }).picks, {})

  const tl = makeDef('timeline')
  same(optimistic(tl, { done: {} }, 'toggle', { eventId: 'e1' }).done, { e1: true })

  const form = makeDef('form')
  same(optimistic(form, { values: {}, submitted: true }, 'set_field', { fieldId: 'f1', value: 'hi' }), { values: { f1: 'hi' }, submitted: false })
  same(optimistic(form, { values: { f1: 'hi' }, submitted: true }, 'reset', {}), { values: {}, submitted: false })

  const fc = makeDef('flashcard', { cards: [{ id: 'c1', front: 'F', back: 'B' }, { id: 'c2', front: 'F2', back: 'B2' }] })
  same(optimistic(fc, {}, 'flip', {}).flipped, { c1: true })
  same(optimistic(fc, {}, 'next', {}).index, 1)
  same(optimistic(fc, { index: 1 }, 'prev', {}).index, 0)
  same(optimistic(fc, { index: 0 }, 'prev', {}).index, 0)
  same(optimistic(fc, {}, 'set_known', { cardId: 'c2', known: true }).known, { c2: true })

  const cal = makeDef('calendar')
  same(optimistic(cal, {}, 'toggle_date', { date: '2026-12-01' }).selected, ['2026-12-01'])
  same(optimistic(cal, { selected: ['2026-12-01'] }, 'toggle_date', { date: '2026-12-01' }).selected, [])

  const counter = makeDef('counter', { value: 3, step: 2, min: 0, max: 5 })
  same(optimistic(counter, { value: 3 }, 'increment', {}), { value: 5 })
  same(optimistic(counter, { value: 5 }, 'increment', {}), { value: 5 })
  same(optimistic(counter, { value: 0 }, 'decrement', {}), { value: 0 })
  same(optimistic(counter, {}, 'set', { value: 4 }), { value: 4 })
  same(optimistic(counter, { value: 4 }, 'reset', {}), { value: 3 })

  const tabs = makeDef('tabs')
  same(optimistic(tabs, {}, 'select_tab', { tabId: 't2' }), { active: 't2' })
  const acc = makeDef('accordion')
  same(optimistic(acc, {}, 'toggle', { sectionId: 's1' }).open, { s1: true })
})

test('checklist renderer puts user text in React text nodes, not HTML or script attributes', () => {
  const { sandbox } = mountSlot()
  const api = sandbox.window.__DSH_INTERACTIVE_UI__
  const malicious = '<img src=x onerror=alert(1)>'
  const def = makeDef('checklist', {
    title: malicious,
    description: '<script>alert(2)</script>',
    items: [
      { id: 'a', text: '<script>alert(1)</script>', checked: false },
      { id: 'b', text: '<b>bold?</b>', checked: true },
    ],
  })
  const tree = api.getComponent('checklist').render({
    definition: def, state: { checked: { a: false, b: true } }, componentId: def.component_id, dispatch() {},
  })
  assert.deepEqual(findAll(tree, node => node.props && (node.props.dangerouslySetInnerHTML !== undefined || node.props.innerHTML !== undefined)), [])
  assert.deepEqual(findAll(tree, node => ['script', 'iframe', 'object', 'embed', 'img'].includes(node.type)), [])
  const texts = textOf(tree)
  assert.ok(texts.includes('<script>alert(1)</script>'))
  assert.ok(texts.includes('<img src=x onerror=alert(1)>'))
  assert.ok(texts.includes('<b>bold?</b>'))
})

test('legacy v1 checklist and progress renderers keep their original behavior', () => {
  const { sandbox } = mountSlot()
  const api = sandbox.window.__DSH_INTERACTIVE_UI__
  const calls = []
  const checklist = api.getComponent('interactive_checklist').render({
    definition: {
      protocol: 'interactive-ui/v1', type: 'interactive_checklist', component_id: 'old',
      title: '旧清单', items: [{ id: 'a', text: 'A', checked: false }, { id: 'b', text: 'B', checked: false }],
    },
    state: { checked: { a: false, b: true } },
    componentId: 'old',
    dispatch: (id, checked) => calls.push([id, checked]),
  })
  const inputs = findAll(checklist, node => node.type === 'input' && node.props.type === 'checkbox')
  assert.equal(inputs.length, 2)
  assert.equal(inputs[1].props.checked, true)
  inputs[0].props.onChange({ target: { checked: true } })
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['a', true]])
  assert.equal(findAll(checklist, node => node.props?.className === 'iui-badge')[0].children[0], '1/2')
  assert.equal(findAll(checklist, node => node.props?.role === 'progressbar')[0].props['aria-valuenow'], 50)

  const progress = api.getComponent('interactive_progress').render({
    definition: { protocol: 'interactive-ui/v1', type: 'interactive_progress', component_id: 'oldbar', title: '旧进度', label: 'L', value: 3, max: 8 },
    state: {}, componentId: 'oldbar', dispatch() {},
  })
  const bar = findAll(progress, node => node.props?.role === 'progressbar')[0]
  assert.equal(bar.props['aria-valuenow'], 3)
  assert.equal(bar.props['aria-valuemax'], 8)
  const fill = findAll(progress, node => node.props?.className === 'iui-bar-fill')[0]
  assert.equal(fill.props.style.width, '38%')
})

test('v2 progress renderer clamps, formats, and dispatches edits', () => {
  const { sandbox } = mountSlot()
  const api = sandbox.window.__DSH_INTERACTIVE_UI__
  const def = makeDef('progress', { value: 3, max: 8, label: '本周计划' }, 'bar')
  const calls = []
  const tree = api.getComponent('progress').render({
    definition: def, state: {}, componentId: 'bar',
    dispatch: (action, params) => { calls.push([action, params]); return Promise.resolve({ ok: true }) },
  })
  const bar = findAll(tree, node => node.props?.role === 'progressbar')[0]
  assert.equal(bar.props['data-iui-percent'], '38')
  const fill = findAll(tree, node => node.props?.className === 'iui-bar-fill')[0]
  assert.equal(fill.props.style.width, '38%')
  assert.equal(findAll(tree, node => node.props?.className === 'iui-badge')[0].children[0], '38%')
  assert.ok(textOf(tree).includes('3 / 8'))

  findAll(tree, node => node.type === 'button' && node.props['data-iui-progress-inc'] === 'true')[0].props.onClick()
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['increment', { delta: 1 }]])
  const range = findAll(tree, node => node.type === 'input' && node.props.type === 'range')[0]
  range.props.onChange({ target: { value: '5' } })
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1])), ['set_value', { value: 5 }])

  const full = api.getComponent('progress').render({ definition: def, state: { value: 99 }, componentId: 'bar', dispatch() {} })
  assert.equal(findAll(full, node => node.props?.className === 'iui-bar-fill')[0].props.style.width, '100%')
  assert.equal(findAll(full, node => node.props?.className === 'iui-bar-fill')[0].props['data-complete'], 'true')
})

test('fence router: legacy payloads → LegacyLayer, v2 documents → DocumentLayer, invalid/streaming → notice', () => {
  const { exports } = mountSlot()
  const { InteractiveFenceLayer, LegacyLayer, DocumentLayer } = exports._internal
  const legacy = { type: 'interactive_checklist', component_id: 'old', title: 'T', items: [{ id: 'a', text: 'A' }] }
  const v2 = { protocol: 'interactive-ui/v2', title: 'T', components: [{ type: 'checklist', component_id: 'c1', items: [{ id: 'a', text: 'A' }] }] }
  const legacyEl = InteractiveFenceLayer({ code: JSON.stringify(legacy), sessionId: 's1' })
  assert.equal(legacyEl.type, LegacyLayer)
  assert.equal(legacyEl.props.sessionId, 's1')
  const v2El = InteractiveFenceLayer({ code: JSON.stringify(v2), sessionId: 's1' })
  assert.equal(v2El.type, DocumentLayer)
  assert.equal(v2El.props.sessionId, 's1')

  const streaming = InteractiveFenceLayer({ code: '{"protocol":', streaming: true, sessionId: 's1' })
  assert.ok(textOf(streaming).includes('正在生成交互组件'))
  const badJson = InteractiveFenceLayer({ code: '{bad', sessionId: 's1' })
  assert.ok(textOf(badJson).includes('交互组件数据有误'))
  assert.ok(findAll(badJson, node => node.props?.['data-iui-status'] === 'error').length > 0)
  const noSession = InteractiveFenceLayer({ code: JSON.stringify(v2) })
  assert.ok(textOf(noSession).includes('无法确定当前对话'))
  const topArray = InteractiveFenceLayer({ code: '[]', sessionId: 's1' })
  assert.ok(textOf(topArray).includes('交互组件数据有误'))
})

test('a renderer crash isolates to that component (error boundary contract present)', () => {
  const { sandbox } = mountSlot()
  const api = sandbox.window.__DSH_INTERACTIVE_UI__
  api.registerComponent({ type: 'interactive_crash', render() { throw new Error('boom') } })
  assert.throws(() => api.getComponent('interactive_crash').render({}), /boom/)
  assert.match(clientSource, /class ComponentBoundary extends React\.Component/)
  assert.match(clientSource, /static getDerivedStateFromError\(\) \{ return \{ failed: true \}; \}/)
  assert.match(clientSource, /componentDidCatch\(error\)/)
  // Every rendered component is wrapped by ComponentBoundary keyed per component.
  assert.match(clientSource, /h\(ComponentBoundary, \{ key: comp\.componentId, resetKey: resetKey, componentId: comp\.componentId \}, view\)/)
  // Component renderers are mounted as React components so renderer hooks stay attached to them.
  assert.match(clientSource, /view = h\(entry\.render, \{/)
})

test('client talks to the host API prefix that the host actually registers', () => {
  assert.match(clientSource, /var API_BASE = '\/interactive-ui\/api\/'/)
  assert.doesNotMatch(clientSource, /\/plugins\/dsh-interactive-ui\/api\//)
})

test('table renderer shows a live distribution bar, legend, and custom add label', () => {
  const { sandbox } = mountSlot()
  const api = sandbox.window.__DSH_INTERACTIVE_UI__
  const def = makeDef('table', {
    columns: [
      { id: 'slot', label: '时间段' },
      { id: 'activity', label: '活动内容' },
      { id: 'category', label: '活动分类' },
      { id: 'minutes', label: '耗时' },
    ],
    rows: [
      { id: 'r1', cells: { slot: '09:00-10:30', activity: '复习', category: '学习', minutes: '90' } },
      { id: 'r2', cells: { slot: '10:30-11:00', activity: '刷手机', category: '休息', minutes: '30分钟' } },
    ],
    add_label: '添加记录',
    summary: { groupBy: 'category', valueColumn: 'minutes', title: '每日时间分布', unit: '分钟' },
  })
  const baseState = { checked: {}, customRows: [], removedRows: [], sort: null }
  let tree = api.getComponent('table').render({ definition: def, state: baseState, dispatch: () => Promise.resolve({ ok: true }), componentId: def.component_id })
  let text = textOf(tree)
  assert.ok(text.includes('每日时间分布'))
  assert.ok(text.includes('合计 120 分钟'))
  assert.ok(text.includes('学习'))
  assert.ok(text.includes('75%'))
  assert.ok(text.includes('25%'))
  const button = findAll(tree, n => n.type === 'button' && n.props?.['data-iui-add-row-btn'] === 'true')
  assert.ok(button.length === 1)
  assert.ok(textOf(button[0]).includes('+ 添加记录'))
  let segs = findAll(tree, n => n.props?.['data-iui-dist-group'] !== undefined)
  assert.deepEqual(JSON.parse(JSON.stringify(segs.map(s => [s.props['data-iui-dist-group'], s.props['data-iui-dist-value'], s.props.style.width]))), [
    ['学习', '90', '75%'],
    ['休息', '30', '25%'],
  ])

  // A user-added row shows up in the distribution without a reload.
  const withRow = {
    ...baseState,
    customRows: [{ id: 'u1', cells: { slot: '12:00-12:40', activity: '午饭', category: '用餐', minutes: '40' } }],
  }
  tree = api.getComponent('table').render({ definition: def, state: withRow, dispatch: () => Promise.resolve({ ok: true }), componentId: def.component_id })
  text = textOf(tree)
  assert.ok(text.includes('合计 160 分钟'))
  assert.ok(text.includes('用餐'))
  segs = findAll(tree, n => n.props?.['data-iui-dist-group'] !== undefined)
  assert.deepEqual(JSON.parse(JSON.stringify(segs.map(s => [s.props['data-iui-dist-group'], s.props.style.width]))), [
    ['学习', '56.25%'],
    ['用餐', '25%'],
    ['休息', '18.75%'],
  ])
  const pcts = findAll(tree, n => n.props?.className === 'iui-dist-pct').map(n => n.children[0])
  assert.deepEqual(JSON.parse(JSON.stringify(pcts)), ['56.3%', '25%', '18.8%'])

  // No rows → friendly empty hint instead of a broken bar.
  const emptyState = { ...baseState, customRows: [] }
  const emptyDef = { ...def, rows: [] }
  const emptyTree = api.getComponent('table').render({ definition: emptyDef, state: emptyState, dispatch: () => Promise.resolve({ ok: true }), componentId: def.component_id })
  assert.ok(textOf(emptyTree).includes('填写「耗时」后自动统计'))
  assert.equal(findAll(emptyTree, n => n.props?.className === 'iui-dist-bar').length, 0)
})
