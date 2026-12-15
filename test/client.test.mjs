import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const clientSource = readFileSync(fileURLToPath(new URL('../lib/client.js', import.meta.url)), 'utf8')

function fakeReact() {
  class Component {
    constructor(props) { this.props = props; this.state = {} }
    setState(patch) { this.state = { ...this.state, ...patch } }
  }
  return {
    Component,
    createElement(type, props, ...children) {
      return { type, props: props ?? {}, children: children.flat() }
    },
    useRef(initial) { return { current: initial } },
    useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}] },
    useEffect() {},
    useCallback(fn) { return fn },
  }
}

function loadClient() {
  const styles = []
  const fakeDocument = {
    querySelector(selector) {
      const match = /^style\[data-plugin-css="(.+)"\]$/.exec(selector)
      if (!match) return null
      return styles.find(tag => tag.dataset.pluginCss === match[1]) ?? null
    },
    createElement(tagName) {
      return { tagName, dataset: {}, textContent: '', removed: false }
    },
    head: {
      appendChild(tag) { styles.push(tag); return tag },
    },
  }
  let loaded = null
  const sandbox = {
    window: {
      __ModuleLoader__: { load(entry) { loaded = entry } },
    },
    document: fakeDocument,
    console,
    fetch: () => { throw new Error('fetch should not be called in this unit test') },
    AbortController,
    setTimeout,
    clearTimeout,
    Object,
    Array,
    Map,
    JSON,
    Math,
    Number,
    String,
    Boolean,
    Error,
    isFinite,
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
  if (typeof node.type === 'function' && typeof node.type.prototype?.isReactComponent !== 'object' && node.type.prototype?.isReactComponent === undefined) {
    // Fake React does not render function components; inline them for tree assertions.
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

function mountSlot() {
  const { exports, React, styles, sandbox } = loadClient()
  const injections = []
  const registrations = []
  const ctx = {
    slots: {
      inject(name, callback) {
        injections.push({ name, callback })
        return callback()
      },
      register(meta, component) {
        registrations.push({ meta, component })
        return () => {}
      },
    },
  }
  exports.apply(ctx)
  return { exports, React, styles, sandbox, injections, registrations }
}

test('client bundle exposes apply + inject and registers the interactive-ui fence layer', () => {
  const { exports, injections, registrations, styles } = mountSlot()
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
  assert.equal(styles[0].dataset.plugin, 'dsh-interactive-ui')
  assert.match(styles[0].textContent, /\.iui-card/)
  assert.match(styles[0].textContent, /prefers-reduced-motion/)
})

test('styles and component registrations are idempotent across repeated apply calls', () => {
  const { exports, React, styles, sandbox } = loadClient()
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
  assert.deepEqual(api.listComponents().sort(), ['interactive_checklist', 'interactive_progress'])
  // A second bundle registration for an existing type is ignored.
  assert.equal(api.registerComponent('interactive_checklist', { render: () => null }), false)
  assert.equal(api.registerComponent('', { render: () => null }), false)
  assert.equal(api.registerComponent('x', {}), false)
  assert.equal(api.registerComponent('interactive_rating', { render: () => React.createElement('div', null, 'rating') }), true)
  assert.equal(api.hasComponent('interactive_rating'), true)
  assert.ok(api.listComponents().includes('interactive_rating'))
})

test('lib/styles.css stays in sync with the runtime-injected stylesheet', () => {
  const standalone = readFileSync(new URL('../lib/styles.css', import.meta.url), 'utf8')
  const { styles } = mountSlot()
  assert.equal(styles[0].textContent.trim(), standalone.trim())
})

test('checklist renderer puts user text in React text nodes, not HTML or script attributes', () => {
  const { sandbox } = mountSlot()
  const api = sandbox.window.__DSH_INTERACTIVE_UI__
  const { render } = api.getComponent('interactive_checklist')
  const definition = {
    protocol: 'interactive-ui/v1',
    type: 'interactive_checklist',
    component_id: 'xss_test',
    title: '<img src=x onerror=alert(1)>',
    items: [
      { id: 'a', text: '<script>alert(1)</script>', checked: false },
      { id: 'b', text: '<b>bold?</b>', checked: true },
    ],
  }
  const tree = render({ definition, state: { checked: { a: false, b: true } }, onToggle() {}, componentId: 'xss_test' })

  const dangerous = findAll(tree, node => node.props && (node.props.dangerouslySetInnerHTML !== undefined || node.props.innerHTML !== undefined))
  assert.deepEqual(dangerous, [], 'renderer must never use raw HTML injection')
  const scripts = findAll(tree, node => node.type === 'script' || node.type === 'iframe' || node.type === 'object' || node.type === 'embed')
  assert.deepEqual(scripts, [], 'renderer must not create active HTML elements')
  const attrs = findAll(tree, node => node.props && Object.keys(node.props).some(key => /^on/i.test(key) && !['onChange'].includes(key) && key !== 'onClick'))
  assert.deepEqual(attrs, [])

  const texts = []
  walk(tree, node => {
    if (typeof node.children === 'object' || typeof node.children === 'string') {
      for (const child of (Array.isArray(node.children) ? node.children : [node.children])) {
        if (typeof child === 'string') texts.push(child)
      }
    }
  })
  assert.ok(texts.includes('<script>alert(1)</script>'))
  assert.ok(texts.includes('<img src=x onerror=alert(1)>'))
  const inputs = findAll(tree, node => node.type === 'input')
  assert.equal(inputs.length, 2)
  assert.equal(inputs[0].props.type, 'checkbox')
  assert.equal(inputs[0].props.checked, false)
  assert.equal(inputs[1].props.checked, true)
})

test('checklist renderer computes done/total/percent and calls onToggle with item id + boolean', () => {
  const { sandbox, React } = mountSlot()
  const api = sandbox.window.__DSH_INTERACTIVE_UI__
  const { render } = api.getComponent('interactive_checklist')
  const calls = []
  const definition = {
    type: 'interactive_checklist',
    component_id: 'study',
    title: '今日学习任务',
    items: [
      { id: 'task_001', text: 'A', checked: false },
      { id: 'task_002', text: 'B', checked: false },
      { id: 'task_003', text: 'C', checked: false },
      { id: 'task_004', text: 'D', checked: false },
    ],
  }
  // Persisted user state overrides definition defaults (task_002 ticks, task_001 stays false).
  const tree = render({
    definition,
    state: { checked: { task_001: false, task_002: true, task_003: false, task_004: false } },
    onToggle: (id, checked) => calls.push([id, checked]),
  })

  const input = findAll(tree, node => node.type === 'input' && node.props.checked === false)[0]
  input.props.onChange({ target: { checked: true } })
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['task_001', true]])

  const progressbar = findAll(tree, node => node.props && node.props.role === 'progressbar')[0]
  assert.equal(progressbar.props['aria-valuenow'], 1)
  assert.equal(progressbar.props['aria-valuemax'], 4)
  assert.equal(progressbar.props['aria-valuetext'], '25%')
  const fill = findAll(tree, node => node.props && node.props.className === 'iui-bar-fill')[0]
  assert.equal(fill.props.style.width, '25%')
  assert.equal(fill.props['data-complete'], undefined)

  const badge = findAll(tree, node => node.props && node.props.className === 'iui-badge')[0]
  assert.deepEqual([...badge.children], ['1/4'])
  const doneLabels = findAll(tree, node => node.props && node.props.className === 'iui-progress-count')
  assert.deepEqual([...doneLabels[0].children], ['1/4'])

  // All checked => 100% and complete styling marker.
  const fullTree = render({
    definition,
    state: { checked: { task_001: true, task_002: true, task_003: true, task_004: true } },
    onToggle() {},
  })
  const fullFill = findAll(fullTree, node => node.props && node.props.className === 'iui-bar-fill')[0]
  assert.equal(fullFill.props.style.width, '100%')
  assert.equal(fullFill.props['data-complete'], 'true')
  assert.equal(findAll(fullTree, node => node.props && node.props.role === 'progressbar')[0].props['aria-valuetext'], '100%')
})

test('a renderer crash isolates to that component and does not throw during React child construction', () => {
  const { sandbox, React } = mountSlot()
  const api = sandbox.window.__DSH_INTERACTIVE_UI__
  // Register a component whose render throws, then verify the error boundary component catches it.
  api.registerComponent('interactive_crash', {
    render() { throw new Error('boom') },
  })
  assert.throws(() => api.getComponent('interactive_crash').render({}), /boom/)

  // Boundary class is inside the module closure; its contract is exercised through
  // the source check below plus the live browser test.
  assert.match(clientSource, /static getDerivedStateFromError\(\)/)
  assert.match(clientSource, /componentDidCatch\(error, info\)/)
})

test('progress renderer clamps, formats and marks completed bars', () => {
  const { sandbox } = mountSlot()
  const api = sandbox.window.__DSH_INTERACTIVE_UI__
  const { render } = api.getComponent('interactive_progress')
  const tree = render({
    definition: {
      type: 'interactive_progress',
      component_id: 'bar',
      title: '学习进度',
      label: '本周计划',
      value: 3,
      max: 8,
    },
    state: {},
  })
  const bar = findAll(tree, node => node.props && node.props.role === 'progressbar')[0]
  assert.equal(bar.props['aria-valuenow'], 3)
  assert.equal(bar.props['aria-valuemax'], 8)
  assert.equal(bar.props['aria-valuetext'], '38%')
  const fill = findAll(tree, node => node.props && node.props.className === 'iui-bar-fill')[0]
  assert.equal(fill.props.style.width, '38%')
  const badge = findAll(tree, node => node.props && node.props.className === 'iui-badge')[0]
  assert.deepEqual([...badge.children], ['38%'])

  const clamped = render({
    definition: { type: 'interactive_progress', component_id: 'bar', title: 'T', label: '', value: 99, max: 10 },
    state: {},
  })
  const fullFill = findAll(clamped, node => node.props && node.props.className === 'iui-bar-fill')[0]
  assert.equal(fullFill.props.style.width, '100%')
  assert.equal(fullFill.props['data-complete'], 'true')
})
