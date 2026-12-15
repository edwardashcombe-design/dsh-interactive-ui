import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore, storageKey } from '../lib/store.js'

function tempFile(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-iui-store-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'nested', 'state.json')
}

function record(overrides = {}) {
  return {
    conversationId: 'conv-1',
    messageId: 'msg-1',
    componentId: 'comp-1',
    definition: { type: 'interactive_checklist', items: [{ id: 'a' }] },
    sourceHash: 'hash',
    state: { checked: { a: true } },
    revision: 1,
    deleted: false,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

test('put/get persists atomically and survives a store reload', (t) => {
  const file = tempFile(t)
  const store = createStore(file)
  assert.equal(existsSync(file), false)
  store.put(record())
  assert.equal(existsSync(file), true)
  assert.deepEqual(store.get('conv-1', 'msg-1', 'comp-1').state, { checked: { a: true } })
  assert.equal(store.count(), 1)

  const onDisk = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(onDisk.version, 1)
  assert.equal(onDisk.components[storageKey('conv-1', 'msg-1', 'comp-1')].componentId, 'comp-1')
  assert.deepEqual(readdirSync(join(file, '..')), ['state.json'])

  const reloaded = createStore(file)
  assert.equal(reloaded.get('conv-1', 'msg-1', 'comp-1').state.checked.a, true)
  assert.equal(reloaded.count(), 1)
})

test('records are isolated by conversation, message and component id', (t) => {
  const store = createStore(tempFile(t))
  store.put(record({ conversationId: 'c1', messageId: 'm1', componentId: 'x', state: { checked: { a: true } } }))
  store.put(record({ conversationId: 'c2', messageId: 'm1', componentId: 'x', state: { checked: { a: false } } }))
  store.put(record({ conversationId: 'c1', messageId: 'm2', componentId: 'x', state: { checked: { a: false } } }))
  store.put(record({ conversationId: 'c1', messageId: 'm1', componentId: 'y', state: { checked: { a: false } } }))

  assert.equal(store.get('c1', 'm1', 'x').state.checked.a, true)
  assert.equal(store.get('c2', 'm1', 'x').state.checked.a, false)
  assert.equal(store.get('c1', 'm2', 'x').state.checked.a, false)
  assert.equal(store.get('c1', 'm1', 'y').state.checked.a, false)
  assert.equal(store.get('c1', 'm1', 'missing'), undefined)
  assert.equal(store.count(), 4)

  const c1 = store.listByConversation('c1')
  assert.equal(c1.length, 3)
  assert.ok(c1.every(item => item.conversationId === 'c1'))
})

test('findInConversation picks the most recently updated live record', (t) => {
  const store = createStore(tempFile(t))
  store.put(record({ conversationId: 'c1', messageId: 'm1', componentId: 'x', updatedAt: '2026-01-01T00:00:00.000Z' }))
  store.put(record({ conversationId: 'c1', messageId: 'm2', componentId: 'x', updatedAt: '2026-01-02T00:00:00.000Z' }))
  store.put(record({ conversationId: 'c1', messageId: 'm3', componentId: 'x', updatedAt: '2026-01-03T00:00:00.000Z', deleted: true }))

  assert.equal(store.findInConversation('c1', 'x').messageId, 'm2')
  assert.equal(store.findInConversation('c1', 'x', 'm1').messageId, 'm1')
  assert.equal(store.findInConversation('c1', 'x', 'm3'), undefined)
  assert.equal(store.findInConversation('c1', 'nope'), undefined)
  assert.equal(store.findInConversation('c2', 'x'), undefined)
})

test('deleted records are hidden from default listings but kept as tombstones', (t) => {
  const store = createStore(tempFile(t))
  store.put(record({ deleted: true }))
  assert.equal(store.count(), 0)
  assert.equal(store.count({ includeDeleted: true }), 1)
  assert.deepEqual(store.listByConversation('conv-1'), [])
  assert.equal(store.listByConversation('conv-1', { includeDeleted: true }).length, 1)
  assert.equal(store.delete('conv-1', 'msg-1', 'comp-1'), true)
  assert.equal(store.delete('conv-1', 'msg-1', 'comp-1'), false)
})

test('a corrupt store file is backed up and never crashes startup', (t) => {
  const file = tempFile(t)
  const store0 = createStore(file)
  store0.put(record())
  writeFileSync(file, '{not-json', 'utf8')

  const warnings = []
  const store = createStore(file, { logger: { warn: (line) => warnings.push(line) } })
  assert.equal(store.count(), 0)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /corrupt store moved to/)
  const siblings = readdirSync(join(file, '..'))
  assert.ok(siblings.some(name => name.startsWith('state.json.corrupt-')))

  store.put(record({ componentId: 'after-recovery' }))
  assert.equal(createStore(file).count(), 1)
})

test('an unsupported store version is treated as corrupt, not loaded', (t) => {
  const file = tempFile(t)
  const probe = createStore(file)
  probe.put(record())
  writeFileSync(file, JSON.stringify({ version: 99, components: { x: {} } }), 'utf8')
  const warnings = []
  const store = createStore(file, { logger: { warn: (line) => warnings.push(line) } })
  assert.equal(store.count(), 0)
  assert.equal(warnings.length, 1)
})
