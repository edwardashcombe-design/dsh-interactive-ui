/**
 * Interactive UI — host plugin (Universal Generative UI 2.0).
 *
 * Responsibilities:
 * - Parse validated `interactive-ui` fence payloads out of assistant markdown
 *   (both the original v1 single-component payloads and v2 documents) so the
 *   raw JSON never reaches the user.
 * - Validate and map component definitions through the unified registry.
 * - Hydrate, version, merge and persist user state per
 *   (conversationId, messageId, componentId) in `$DSH_HOME/interactive-ui/state.json`.
 * - Expose HTTP endpoints for the chat UI and tools for the model to read or
 *   modify components across turns.
 */

import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { createStore, STORE_VERSION } from './store.js'
import {
  PROTOCOL_VERSION,
  PROTOCOL_VERSION_V2,
  COMPONENT_TYPES,
  V2_COMPONENT_TYPES,
  TYPE_ALIASES,
  V2_TYPE_ALIASES,
  LIMITS,
  normalizeDocument,
  normalizeDefinition,
  initialStateFor,
  mergeState,
  definitionHash,
  applyActionToRecord,
  summarizeRecord,
  validateOpaqueId,
  validateId,
  isPlainObject,
} from './validation.js'

export const name = 'interactive-ui'
export const Config = undefined
export const inject = ['webServer', 'tools']

const CHANNEL = '/interactive-ui'
const API_PREFIX = `${CHANNEL}/api/`
const MAX_BODY_BYTES = 512 * 1024
const REQUIRED_HEADER = 'x-dsh-interactive-ui'
const PROMPT_ORDER = 41
const MAX_HISTORY = 30
const FENCE_LANGUAGE = 'interactive-ui'
const LEGACY_TYPES = Object.keys(TYPE_ALIASES)

/** Markdown fence used by Interactive UI payloads. */
export const FENCE_RE = /^([ \t]*)(`{3,})[ \t]*interactive-ui[ \t]*\r?\n([\s\S]*?)^([ \t]*)\2[ \t]*\r?$/gm

function dshHome() {
  const env = process.env.DSH_HOME
  return typeof env === 'string' && env.length > 0 ? env : join(homedir(), '.dsh')
}

function storeFile() {
  return join(dshHome(), 'interactive-ui', 'state.json')
}

function nowIso() {
  return new Date().toISOString()
}

function hashOf(definition) {
  return createHash('sha256').update(definitionHash(definition)).digest('hex')
}

/**
 * Same admission rule as local DSH panels: honour the host connection
 * rejection when present, otherwise allow loopback peers only.
 */
function rejectionOf(ctx, request) {
  try {
    const connection = ctx.get('connection')
    if (connection && typeof connection.requestRejection === 'function') {
      const code = connection.requestRejection(request)
      if (code !== undefined && code !== null && code !== false) return typeof code === 'number' ? code : 403
      return 0
    }
  } catch {
    // fall through to loopback check
  }
  try {
    const remote = String(request.socket?.remoteAddress ?? '')
    if (remote === '' || remote === '::1' || remote.startsWith('127.') || remote.startsWith('::ffff:127.')) return 0
    return 403
  } catch {
    return 403
  }
}

function readBody(request, limit = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    let settled = false
    const finish = (fn, value) => {
      if (settled) return
      settled = true
      fn(value)
    }
    request.on('data', (chunk) => {
      if (settled) return
      size += chunk.length
      if (size > limit) {
        const error = new Error('request body too large')
        error.code = 'body_too_large'
        finish(reject, error)
        // Keep the socket alive long enough to deliver the 413 response; the
        // 'settled' flag above drops any remaining chunks without buffering.
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => finish(resolve, Buffer.concat(chunks).toString('utf8')))
    request.on('error', error => finish(reject, error))
    request.on('aborted', () => finish(reject, new Error('request aborted')))
  })
}

function sendJson(response, status, payload) {
  if (response.headersSent) return
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  })
  response.end(JSON.stringify(payload))
}

function ok(value) {
  return { ok: true, value }
}

function fail(code, message) {
  return { ok: false, error: { code, message } }
}

/* ------------------------------------------------------------------ */
/* fence parsing / stripping (host side, mirrors the client renderer)   */
/* ------------------------------------------------------------------ */

/**
 * Small, self-contained fence parser shipped to the browser as `RENDERER_SCRIPT`.
 * Keeping parsing identical on both sides prevents raw JSON from flashing in
 * the chat while a component hydrates.
 */
export const RENDERER_SCRIPT = `(function () {
  'use strict';
  var FENCE_LANGUAGE = 'interactive-ui';
  var OPEN = /^([ \\t]*)(\`{3,})[ \\t]*interactive-ui[ \\t]*\\r?$/;
  function parse(text) {
    if (typeof text !== 'string') return { blocks: [], hasFence: false };
    var lines = text.split(/\\r?\\n/);
    var blocks = [];
    var hasFence = false;
    var i = 0;
    while (i < lines.length) {
      var open = OPEN.exec(lines[i]);
      if (!open) { i += 1; continue; }
      hasFence = true;
      var indent = open[1].length;
      var ticks = open[2].length;
      var closeRe = new RegExp('^[ \\\\t]*\`{' + ticks + ',}[ \\\\t]*$');
      var j = i + 1;
      var body = [];
      while (j < lines.length && !closeRe.test(lines[j])) { body.push(lines[j]); j += 1; }
      if (j < lines.length) {
        blocks.push({ start: i, end: j, code: body.join('\\n'), indent: indent });
        i = j + 1;
      } else {
        // Unclosed fence: leave it to the regular markdown renderer.
        i += 1;
      }
    }
    return { blocks: blocks, hasFence: hasFence };
  }
  function looksLikeInteractiveUi(text) {
    if (typeof text !== 'string') return false;
    if (/^[ \\t]*\`{3,}[ \\t]*interactive-ui[ \\t]*$/m.test(text)) return true;
    return /"protocol"\\s*:\\s*"interactive-ui\\/v2"/.test(text) || /"components"\\s*:\\s*\\[/.test(text);
  }
  function looksLikeV2Source(code) {
    return /"protocol"\\s*:\\s*"interactive-ui\\/v2"/.test(code) || /"components"\\s*:\\s*\\[/.test(code);
  }
  window.__DSH_INTERACTIVE_UI_RENDERER__ = {
    version: 'interactive-ui/v2',
    parse: parse,
    looksLikeInteractiveUi: looksLikeInteractiveUi,
    looksLikeV2Source: looksLikeV2Source,
  };
})();`

const RENDERER_MARK = `<script data-interactive-ui-renderer>${RENDERER_SCRIPT}</script>`
const RENDERER_PREFIX = `${RENDERER_SCRIPT}\n`
const RENDERER_LEN = RENDERER_PREFIX.length
const RENDERER_REF_RE = /<script\b[^>]*\bdata-interactive-ui-renderer\b[^>]*>[\s\S]*?<\/script>/g

function isComposerText(element) {
  return element.closest('textarea, [contenteditable="true"], [role="textbox"], input') !== null
}

function payloadLooksLikeV2(source) {
  try {
    const parsed = JSON.parse(source)
    if (!isPlainObject(parsed)) return false
    if (parsed.protocol === PROTOCOL_VERSION_V2) return true
    if (Array.isArray(parsed.components)) return true
    if (typeof parsed.type === 'string' && V2_TYPE_ALIASES[parsed.type] !== undefined && !LEGACY_TYPES.includes(parsed.type)) return true
    return false
  } catch {
    return /"protocol"\s*:\s*"interactive-ui\/v2"/.test(source) || /"components"\s*:\s*\[/.test(source)
  }
}

/**
 * Find interactive-ui fences in a markdown string and classify each one:
 * - kind 'v2' (valid v2 document or v2-only component; stripped from markdown)
 * - kind 'legacy' (valid v1 payload; handled by the legacy raw-fence path)
 * - kind 'error' (looks like a v2 payload but failed validation; stripped and
 *   rendered as an error card so broken JSON is not shown as raw text)
 */
export function extractDocuments(text) {
  const documents = []
  const errors = []
  if (typeof text !== 'string' || !text.includes('interactive-ui')) return { documents, errors }
  FENCE_RE.lastIndex = 0
  let match
  while ((match = FENCE_RE.exec(text)) !== null) {
    const prefix = match[1] ?? ''
    const code = (match[3] ?? '').trim()
    const full = match[0]
    let parsed
    try {
      parsed = JSON.parse(code)
    } catch {
      if (payloadLooksLikeV2(code)) {
        errors.push({ match: full, prefix, key: `error:${documents.length}:${errors.length}`, reason: 'invalid_json' })
      }
      continue
    }
    const normalized = normalizeDocument(parsed)
    if (!normalized.ok) {
      if (payloadLooksLikeV2(code) || (isPlainObject(parsed) && parsed.protocol === PROTOCOL_VERSION_V2)) {
        errors.push({ match: full, prefix, key: `error:${documents.length}:${errors.length}`, reason: normalized.code, message: normalized.message })
      }
      continue
    }
    if (normalized.document.legacy) {
      documents.push({ match: full, prefix, key: `legacy:${documents.length}`, doc: normalized.document })
    } else {
      documents.push({ match: full, prefix, key: `v2:${documents.length}`, doc: normalized.document })
    }
  }
  return { documents, errors }
}

/** Remove the given fence matches from markdown while keeping other text intact. */
export function stripMatches(text, matches) {
  let result = text
  for (const match of matches) {
    let start = result.indexOf(match)
    if (start === -1) continue
    let end = start + match.length
    if (result[end] === '\n') end += 1
    result = result.slice(0, start) + result.slice(end)
  }
  return result
}

/**
 * Strip every valid v2 fence (and malformed v2-looking fence) from markdown.
 * Valid legacy v1 fences are left to the legacy raw-fence renderer.
 */
export function stripV2Fences(text) {
  if (typeof text !== 'string' || !text.includes('interactive-ui')) return text
  const { documents, errors } = extractDocuments(text)
  const matches = []
  for (const document of documents) {
    if (!document.doc.legacy) matches.push(document.match)
  }
  for (const error of errors) matches.push(error.match)
  if (matches.length === 0) return text
  return stripMatches(text, matches)
}

/* ------------------------------------------------------------------ */
/* record helpers                                                      */
/* ------------------------------------------------------------------ */

function hydrated(record) {
  return {
    conversationId: record.conversationId,
    messageId: record.messageId,
    componentId: record.componentId,
    definition: record.definition,
    state: record.state,
    revision: record.revision,
    updatedAt: record.updatedAt,
  }
}

function hydratedV2(record) {
  const recordSummary = summarizeRecord(record)
  return {
    conversationId: record.conversationId,
    messageId: record.messageId,
    componentId: record.componentId,
    type: record.definition?.type,
    title: record.definition?.title ?? '',
    definition: record.definition,
    state: record.state,
    summary: recordSummary.summary,
    protocol: record.definition?.protocol,
    definition_version: recordSummary.definition_version,
    history: recordSummary.history,
    revision: record.revision,
    deleted: record.deleted === true,
    updatedAt: record.updatedAt,
  }
}

function deletedComponent(componentId, definition) {
  return {
    componentId,
    type: definition?.type,
    title: definition?.title ?? '',
    deleted: true,
    definition: null,
    state: {},
  }
}

function recordIdFromBody(body) {
  const conversation = validateOpaqueId(body?.conversationId, 'conversationId')
  if (!conversation.ok) return conversation
  const message = validateOpaqueId(body?.messageId, 'messageId')
  if (!message.ok) return message
  const component = validateId(body?.componentId, 'componentId')
  if (!component.ok) return component
  return {
    ok: true,
    conversationId: conversation.value,
    messageId: message.value,
    componentId: component.value,
  }
}

function historyEntry(record, timestamp) {
  const summary = summarizeRecord(record)
  return {
    definition_version: summary.definition_version,
    definition: record.definition,
    source_hash: record.sourceHash ?? '',
    replaced_at: timestamp,
  }
}

function summaryReply(record, extra = {}) {
  const summary = summarizeRecord(record)
  return JSON.stringify({ ok: true, ...extra, component: summary })
}

/* ------------------------------------------------------------------ */
/* render / merge logic                                                */
/* ------------------------------------------------------------------ */

function createRecord(conversationId, messageId, definition, sourceHash, timestamp) {
  return {
    conversationId,
    messageId,
    componentId: definition.component_id,
    definition,
    definitionVersion: 1,
    history: [],
    sourceHash,
    state: initialStateFor(definition),
    revision: 0,
    deleted: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}

/** Apply a fence definition to an existing record, merging user state. */
function mergeDefinitionIntoRecord(existing, definition, sourceHash, timestamp) {
  if (existing.sourceHash === sourceHash) return existing
  const history = [...(Array.isArray(existing.history) ? existing.history : []), historyEntry(existing, timestamp)]
  if (history.length > MAX_HISTORY) history.splice(0, history.length - MAX_HISTORY)
  return {
    ...existing,
    definition,
    definitionVersion: (existing.definitionVersion ?? 1) + 1,
    history,
    sourceHash,
    state: mergeState(existing.definition, existing.state, definition, true),
    revision: existing.revision + 1,
    updatedAt: timestamp,
  }
}

/**
 * Legacy v1 render: one definition (or payload normalized via
 * normalizeDefinition). Returns `{status, value}`.
 * Backward-compatible with the original `/render` response.
 */
export function renderComponent(store, body) {
  const conversation = validateOpaqueId(body?.conversationId, 'conversationId')
  if (!conversation.ok) return { status: 400, value: fail(conversation.code, conversation.message) }
  const message = validateOpaqueId(body?.messageId, 'messageId')
  if (!message.ok) return { status: 400, value: fail(message.code, message.message) }
  const normalized = normalizeDefinition(body?.payload)
  if (!normalized.ok) return { status: 400, value: fail(normalized.code, normalized.message) }

  const conversationId = conversation.value
  const messageId = message.value
  const definition = normalized.definition
  const componentId = definition.component_id
  const sourceHash = hashOf(definition)
  const existing = store.get(conversationId, messageId, componentId)

  if (existing?.deleted === true) {
    return { status: 200, value: ok({ deleted: true, revision: existing.revision }) }
  }
  if (existing === undefined) {
    const record = createRecord(conversationId, messageId, definition, sourceHash, nowIso())
    store.put(record)
    return { status: 200, value: ok(hydrated(record)) }
  }
  if (existing.sourceHash !== sourceHash) {
    const updated = mergeDefinitionIntoRecord(existing, definition, sourceHash, nowIso())
    store.put(updated)
    return { status: 200, value: ok(hydrated(updated)) }
  }
  return { status: 200, value: ok(hydrated(existing)) }
}

/** Legacy v1 toggle for `interactive_checklist` records. */
export function toggleItem(store, body) {
  const ids = recordIdFromBody(body)
  if (!ids.ok) return { status: 400, value: fail(ids.code, ids.message) }
  if (typeof body?.itemId !== 'string' || typeof body?.checked !== 'boolean') {
    return { status: 400, value: fail('invalid_toggle', 'itemId (string) and checked (boolean) are required') }
  }
  const record = store.get(ids.conversationId, ids.messageId, ids.componentId)
  if (record === undefined || record.deleted === true) {
    return { status: 404, value: fail('not_found', 'component does not exist') }
  }
  if (record.definition?.type !== 'interactive_checklist') {
    return { status: 400, value: fail('not_interactive', 'only legacy interactive_checklist components can use /toggle') }
  }
  const result = applyActionToRecord(record.definition, record.state, 'toggle', { itemId: body.itemId, checked: body.checked })
  if (!result.ok) return { status: 400, value: fail(result.code, result.message) }
  const timestamp = nowIso()
  const updated = { ...record, state: result.state, revision: record.revision + 1, updatedAt: timestamp }
  store.put(updated)
  return { status: 200, value: ok(hydrated(updated)) }
}

/**
 * v2 document render: validates a whole document, hydrates each component and
 * merges state for regenerated/changed fences.
 */
export function renderDocument(store, body) {
  const conversation = validateOpaqueId(body?.conversationId, 'conversationId')
  if (!conversation.ok) return { status: 400, value: fail(conversation.code, conversation.message) }
  const message = validateOpaqueId(body?.messageId, 'messageId')
  if (!message.ok) return { status: 400, value: fail(message.code, message.message) }
  const normalized = normalizeDocument(body?.payload)
  if (!normalized.ok) return { status: 400, value: fail(normalized.code, normalized.message) }

  const conversationId = conversation.value
  const messageId = message.value
  const doc = normalized.document
  const components = []
  for (const definition of doc.components) {
    const componentId = definition.component_id
    const sourceHash = hashOf(definition)
    const existing = store.get(conversationId, messageId, componentId)
    if (existing?.deleted === true) {
      components.push(deletedComponent(componentId, definition))
      continue
    }
    if (existing === undefined) {
      const record = createRecord(conversationId, messageId, definition, sourceHash, nowIso())
      store.put(record)
      components.push(hydratedV2(record))
      continue
    }
    if (existing.sourceHash !== sourceHash) {
      const updated = mergeDefinitionIntoRecord(existing, definition, sourceHash, nowIso())
      store.put(updated)
      components.push(hydratedV2(updated))
      continue
    }
    components.push(hydratedV2(existing))
  }
  return {
    status: 200,
    value: ok({
      conversationId,
      messageId,
      protocol: doc.protocol,
      legacy: doc.legacy,
      title: doc.title,
      components,
    }),
  }
}

/** v2 action: mutate user state of one stored component through the registry. */
export function applyAction(store, body) {
  const ids = recordIdFromBody(body)
  if (!ids.ok) return { status: 400, value: fail(ids.code, ids.message) }
  if (typeof body?.action !== 'string' || body.action.length === 0) {
    return { status: 400, value: fail('invalid_action', 'action must be a non-empty string') }
  }
  if (body.params !== undefined && !isPlainObject(body.params)) {
    return { status: 400, value: fail('invalid_params', 'params must be an object') }
  }
  const record = store.get(ids.conversationId, ids.messageId, ids.componentId)
  if (record === undefined || record.deleted === true) {
    return { status: 404, value: fail('not_found', 'component does not exist') }
  }
  const result = applyActionToRecord(record.definition, record.state, body.action, body.params ?? {})
  if (!result.ok) return { status: 400, value: fail(result.code, result.message) }
  const timestamp = nowIso()
  const updated = { ...record, state: result.state, revision: record.revision + 1, updatedAt: timestamp }
  store.put(updated)
  return { status: 200, value: ok(hydratedV2(updated)) }
}

/** List all hydrated components of a conversation (used for client resync). */
export function listState(store, body) {
  const conversation = validateOpaqueId(body?.conversationId, 'conversationId')
  if (!conversation.ok) return { status: 400, value: fail(conversation.code, conversation.message) }
  const records = store.listByConversation(conversation.value)
  return {
    status: 200,
    value: ok({
      conversationId: conversation.value,
      components: records.filter(record => record.deleted !== true).map(hydratedV2),
    }),
  }
}

/* ------------------------------------------------------------------ */
/* HTTP API                                                            */
/* ------------------------------------------------------------------ */

function handleApi(store, request, response, pathname) {
  const endpoint = pathname.slice(API_PREFIX.length)

  if (endpoint === 'health') {
    if (request.method !== 'GET') {
      sendJson(response, 405, fail('method_not_allowed', 'use GET'))
      return
    }
    sendJson(response, 200, ok({
      protocol: PROTOCOL_VERSION,
      protocol_v2: PROTOCOL_VERSION_V2,
      store_version: STORE_VERSION,
      components: store.count(),
      types: COMPONENT_TYPES,
      legacy_types: LEGACY_TYPES,
      store: basename(store.filePath),
    }))
    return
  }

  const POST_ENDPOINTS = ['render', 'toggle', 'v2/render', 'v2/action', 'v2/state']
  if (!POST_ENDPOINTS.includes(endpoint)) {
    sendJson(response, 404, fail('not_found', 'unknown API endpoint'))
    return
  }
  if (request.method !== 'POST') {
    sendJson(response, 405, fail('method_not_allowed', 'use POST'))
    return
  }
  const contentType = String(request.headers?.['content-type'] ?? '').toLowerCase()
  if (!contentType.startsWith('application/json')) {
    sendJson(response, 415, fail('unsupported_media_type', 'content-type must be application/json'))
    return
  }
  if (request.headers?.[REQUIRED_HEADER] !== '1') {
    sendJson(response, 403, fail('forbidden', `missing ${REQUIRED_HEADER} header`))
    return
  }

  readBody(request).then((raw) => {
    let body
    try {
      body = JSON.parse(raw || '{}')
    } catch {
      sendJson(response, 400, fail('invalid_json', 'request body must be valid JSON'))
      return
    }
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      sendJson(response, 400, fail('invalid_body', 'request body must be a JSON object'))
      return
    }
    try {
      let result
      if (endpoint === 'render') result = renderComponent(store, body)
      else if (endpoint === 'toggle') result = toggleItem(store, body)
      else if (endpoint === 'v2/render') result = renderDocument(store, body)
      else if (endpoint === 'v2/action') result = applyAction(store, body)
      else result = listState(store, body)
      sendJson(response, result.status, result.value)
    } catch (error) {
      console.warn?.(`[interactive-ui] API failure: ${String(error?.stack ?? error)}`)
      sendJson(response, 500, fail('internal_error', 'internal server error'))
    }
  }).catch((error) => {
    if (error?.code === 'body_too_large') {
      sendJson(response, 413, fail('payload_too_large', `request body exceeds ${MAX_BODY_BYTES} bytes`))
    } else if (error?.code === 'request_aborted' || error?.message === 'request aborted') {
      // peer went away; nothing to send
    } else {
      sendJson(response, 400, fail('bad_request', String(error?.message ?? error)))
    }
  })
}

/* ------------------------------------------------------------------ */
/* tools                                                               */
/* ------------------------------------------------------------------ */

function sessionIdOf(exec) {
  const session = exec?.agent?.session
  if (typeof session?.id === 'string' && session.id.length > 0) return session.id
  if (typeof session?.header?.id === 'string' && session.header.id.length > 0) return session.header.id
  if (typeof exec?.agent?.sessionId === 'string' && exec.agent.sessionId.length > 0) return exec.agent.sessionId
  return undefined
}

function resolveConversation(args, exec) {
  if (args?.conversation_id !== undefined && args.conversation_id !== null && args.conversation_id !== '') {
    return validateOpaqueId(args.conversation_id, 'conversation_id')
  }
  const fromSession = sessionIdOf(exec)
  if (fromSession !== undefined) return { ok: true, value: fromSession }
  return { ok: false, code: 'missing_conversation', message: '无法确定当前对话，请传 conversation_id' }
}

function toolResultText(value) {
  return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }]
}

function errorJson(code, message, extra = {}) {
  return JSON.stringify({ ok: false, error: code, message, ...extra })
}

function resolveMessageArg(args) {
  const arg = args?.message_id
  if (arg === undefined || arg === null || arg === '') return { ok: true, value: undefined }
  return validateOpaqueId(arg, 'message_id')
}

function findTargetRecord(store, conversation, componentId, messageId) {
  if (messageId !== undefined) return store.get(conversation, messageId, componentId)
  return store.findInConversation(conversation, componentId, undefined, { includeDeleted: true })
}

const TOOL_DEFS = [
  {
    name: 'interactive_ui_list',
    description:
      '读取当前对话里所有 Interactive UI 交互组件（清单、进度条、选择、表格、对比、时间线、表单、记忆卡片、日历、计数器、标签页、折叠面板）的最新内容与用户操作状态（已勾选项、选择、填写值、卡片进度、摘要等）。当用户询问清单/表单/卡片的进度，或要求修改某个交互组件前，先调用它。conversation_id 可省略，默认当前对话。',
    parameters: {
      type: 'object',
      properties: {
        conversation_id: { type: 'string', description: '可选；省略则使用当前对话' },
        component_id: { type: 'string', description: '可选；只看某个 component_id 的组件' },
        include_deleted: { type: 'boolean', description: '可选；是否包含已删除的组件，默认 false' },
      },
    },
    async execute(args, exec, store) {
      const conversation = resolveConversation(args, exec)
      if (!conversation.ok) return errorJson(conversation.code, conversation.message)
      let records = store.listByConversation(conversation.value, { includeDeleted: args?.include_deleted === true })
      if (args?.component_id !== undefined && args.component_id !== null && args.component_id !== '') {
        const component = validateId(args.component_id, 'component_id')
        if (!component.ok) return errorJson(component.code, component.message)
        records = records.filter(record => record.componentId === component.value)
      }
      return JSON.stringify({
        ok: true,
        conversation_id: conversation.value,
        components: records.map(record => ({
          ...summarizeRecord(record),
          history_count: Array.isArray(record.history) ? record.history.length : 0,
          history: undefined,
          definition: record.deleted === true ? null : record.definition,
        })),
      })
    },
  },
  {
    name: 'interactive_ui_update',
    description:
      '修改当前对话里已有的 Interactive UI 组件内容，并尽量保留用户已经操作过的数据：同一 item / option / row / field / card / event id 的条目会保留原来的勾选、输入、排序、翻面等状态，新条目使用传入的初始值，删除的条目状态也会移除。'
      + '用 definition 传要覆盖的字段（与旧定义合并，component_id 不用重复）；也兼容旧参数 title/items/value/max/label。'
      + 'component_id 必填；message_id 省略时改该对话里最近更新的同名组件。',
    parameters: {
      type: 'object',
      properties: {
        conversation_id: { type: 'string', description: '可选；省略则使用当前对话' },
        message_id: { type: 'string', description: '可选；指定要修改的组件所在消息，省略则取最近更新的同名组件' },
        component_id: { type: 'string', description: '要修改的组件 id' },
        definition: {
          type: 'object',
          description: '要修改的字段（与现有定义浅合并）。例如 checklist 传 {title, items}，progress 传 {value, max, label}，table 传 {title, rows}，form 传 {title, fields}。保留原有 id 可保留用户状态。',
        },
        title: { type: 'string', description: '旧参数兼容：新标题（可选）' },
        items: {
          type: 'array',
          description: '旧参数兼容：新的完整清单条目数组（checklist，可选）。每项 {id, text, checked?}；保留原 item id 可保留勾选状态。',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              text: { type: 'string' },
              checked: { type: 'boolean' },
            },
            required: ['id', 'text'],
          },
        },
        value: { type: 'number', description: '旧参数兼容：进度条新数值（progress，可选）' },
        max: { type: 'number', description: '旧参数兼容：进度条最大值（progress，可选）' },
        label: { type: 'string', description: '旧参数兼容：进度条说明文字（progress，可选）' },
        preserve_state: { type: 'boolean', description: '是否保留用户已有状态，默认 true' },
        preserve_checked: { type: 'boolean', description: 'preserve_state 的旧别名，默认 true' },
      },
      required: ['component_id'],
    },
    async execute(args, exec, store) {
      const conversation = resolveConversation(args, exec)
      if (!conversation.ok) return errorJson(conversation.code, conversation.message)
      const component = validateId(args?.component_id, 'component_id')
      if (!component.ok) return errorJson(component.code, component.message)
      const messageId = resolveMessageArg(args)
      if (!messageId.ok) return errorJson(messageId.code, messageId.message)
      const record = findTargetRecord(store, conversation.value, component.value, messageId.value)
      if (record === undefined || record.deleted === true) {
        return errorJson('not_found', `没有找到组件 "${component.value}"`)
      }
      const oldDefinition = record.definition
      const candidate = { ...oldDefinition }
      if (args?.definition !== undefined) {
        if (!isPlainObject(args.definition)) return errorJson('invalid_definition', 'definition must be an object')
        Object.assign(candidate, args.definition)
        candidate.component_id = component.value
        // Changing from a legacy type to a v2-only type without stating a
        // protocol upgrades the candidate to v2 automatically.
        if (args.definition.protocol === undefined && oldDefinition.protocol === PROTOCOL_VERSION && typeof candidate.type === 'string') {
          const v2Only = V2_TYPE_ALIASES[candidate.type] !== undefined && !LEGACY_TYPES.includes(candidate.type)
          if (v2Only) candidate.protocol = PROTOCOL_VERSION_V2
        }
      }
      for (const key of ['title', 'items', 'value', 'max', 'label']) {
        if (args?.[key] !== undefined) candidate[key] = args[key]
      }
      const normalized = normalizeDefinition(candidate)
      if (!normalized.ok) return errorJson(normalized.code, normalized.message)
      const definition = normalized.definition
      const preserve = args?.preserve_state !== false && args?.preserve_checked !== false
      const timestamp = nowIso()
      const history = [...(Array.isArray(record.history) ? record.history : []), historyEntry(record, timestamp)]
      if (history.length > MAX_HISTORY) history.splice(0, history.length - MAX_HISTORY)
      const updated = {
        ...record,
        definition,
        definitionVersion: (record.definitionVersion ?? 1) + 1,
        history,
        state: mergeState(oldDefinition, record.state, definition, preserve),
        revision: record.revision + 1,
        updatedAt: timestamp,
      }
      store.put(updated)
      return summaryReply(updated, { updated: true })
    },
  },
  {
    name: 'interactive_ui_delete',
    description:
      '删除当前对话里指定的 Interactive UI 组件及其关联的交互状态。删除后聊天消息里的该组件会显示为已删除占位，不会自动复活。component_id 必填；message_id 省略时删除该对话里最近更新的同名组件。',
    parameters: {
      type: 'object',
      properties: {
        conversation_id: { type: 'string', description: '可选；省略则使用当前对话' },
        message_id: { type: 'string', description: '可选；指定要删除的组件所在消息' },
        component_id: { type: 'string', description: '要删除的组件 id' },
      },
      required: ['component_id'],
    },
    async execute(args, exec, store) {
      const conversation = resolveConversation(args, exec)
      if (!conversation.ok) return errorJson(conversation.code, conversation.message)
      const component = validateId(args?.component_id, 'component_id')
      if (!component.ok) return errorJson(component.code, component.message)
      const messageId = resolveMessageArg(args)
      if (!messageId.ok) return errorJson(messageId.code, messageId.message)
      let record
      if (messageId.value !== undefined) record = store.get(conversation.value, messageId.value, component.value)
      else record = store.findInConversation(conversation.value, component.value, undefined, { includeDeleted: true })
      if (record === undefined) return errorJson('not_found', `没有找到组件 "${component.value}"`)
      if (record.deleted === true) {
        return JSON.stringify({ ok: true, deleted: true, already_deleted: true, component_id: component.value })
      }
      const timestamp = nowIso()
      const updated = {
        ...record,
        definition: null,
        definitionVersion: record.definitionVersion ?? 1,
        history: Array.isArray(record.history) ? record.history : [],
        state: {},
        deleted: true,
        revision: record.revision + 1,
        updatedAt: timestamp,
        deletedAt: timestamp,
      }
      store.put(updated)
      return JSON.stringify({
        ok: true,
        deleted: true,
        conversation_id: updated.conversationId,
        message_id: updated.messageId,
        component_id: updated.componentId,
      })
    },
  },
  {
    name: 'interactive_ui_action',
    description:
      '对当前对话里已有的 Interactive UI 组件执行一次组件自己的交互动作（等价于用户点击/填写），例如 checklist 的 toggle、add_item、remove_item，progress 的 set_value、increment，selection 的 select，form 的 set_field、submit，flashcard 的 flip/next/prev/set_known，calendar 的 toggle_date/add_event，counter 的 increment/decrement/set，tabs 的 select_tab，accordion 的 toggle。用户要求“帮我勾上/改到/选这个”或你要模拟用户操作时使用；修改组件定义本身请用 interactive_ui_update。',
    parameters: {
      type: 'object',
      properties: {
        conversation_id: { type: 'string', description: '可选；省略则使用当前对话' },
        message_id: { type: 'string', description: '可选；指定组件所在消息，省略则取最近更新的同名组件' },
        component_id: { type: 'string', description: '组件 id' },
        action: { type: 'string', description: '动作名；各组件支持的动作见工具说明' },
        params: { type: 'object', description: '动作参数对象；没有参数时省略' },
      },
      required: ['component_id', 'action'],
    },
    async execute(args, exec, store) {
      const conversation = resolveConversation(args, exec)
      if (!conversation.ok) return errorJson(conversation.code, conversation.message)
      const component = validateId(args?.component_id, 'component_id')
      if (!component.ok) return errorJson(component.code, component.message)
      const messageId = resolveMessageArg(args)
      if (!messageId.ok) return errorJson(messageId.code, messageId.message)
      const record = findTargetRecord(store, conversation.value, component.value, messageId.value)
      if (record === undefined || record.deleted === true) return errorJson('not_found', `没有找到组件 "${component.value}"`)
      if (typeof args?.action !== 'string' || args.action.length === 0) return errorJson('invalid_action', 'action is required')
      if (args.params !== undefined && !isPlainObject(args.params)) return errorJson('invalid_params', 'params must be an object')
      const result = applyActionToRecord(record.definition, record.state, args.action, args.params ?? {})
      if (!result.ok) return errorJson(result.code, result.message)
      const timestamp = nowIso()
      const updated = { ...record, state: result.state, revision: record.revision + 1, updatedAt: timestamp }
      store.put(updated)
      return summaryReply(updated)
    },
  },
]

function registerTools(ctx, store) {
  const disposers = []
  for (const def of TOOL_DEFS) {
    try {
      const bound = {
        ...def,
        execute: (args, exec) => def.execute(args, exec, store),
        output: {
          schema: { type: 'string' },
          render: (_args, value) => toolResultText(value),
        },
      }
      const dispose = ctx.tools.register(bound)
      if (typeof dispose === 'function') disposers.push(dispose)
    } catch (error) {
      console.warn?.(`[interactive-ui] tool ${def.name} failed to register: ${String(error?.message ?? error)}`)
    }
  }
  return disposers
}

/* ------------------------------------------------------------------ */
/* system prompt                                                       */
/* ------------------------------------------------------------------ */

const PROMPT_TEXT = `## Interactive UI (interactive-ui) — universal generative UI

You can render interactive components directly inside a chat reply by writing ONE fenced code block whose language is \`interactive-ui\`. Never wrap that fence in a list item or quote, and never paste or explain the raw JSON to the user unless they ask for it — the DSH client strips the fence and renders real components in place.

### When to generate interactive UI (judge from the conversation, not from a fixed business category)
- Explicit request (an interactive component, card, checklist, panel, form, table, comparison, flashcards...) → generate it immediately.
- Implicit need: the user describes a goal, a problem, a recurring activity, or a decision that an interactive component clearly helps with, even if they never mention UI → decide on your own and GENERATE a ready-to-use initial component in this same reply. Never make "should I build a component for you?" a default confirmation step, and never stop after merely describing or offering one. If you decide UI is the right answer, you MUST output the actual interactive-ui fence with a complete valid schema here.
- When the structure is basically clear, fill minor gaps with sensible defaults so the user can start immediately, and invite adjustments in one short sentence afterwards. Do not invent fake user data: when the user has not supplied records yet, start with an empty ready-to-use table/list (or clearly labelled placeholder items) that the user can add to.
- Ask a clarifying question instead of generating only when crucial data or structure truly cannot be inferred (e.g. genuinely ambiguous between incompatible components, or depends on private facts only the user knows). Missing optional details are not a reason to ask first.
- Ordinary Q&A, explanations, casual chat, opinions, stories, or anything where interaction adds no real value → reply in plain text only. Never force a component into every conversation; keep normal chat natural.
- Usually 1 component is enough; when genuinely useful, combine several in ONE fence (max 12) or consecutive fences.

Implicit-need example (illustration of proactively building an initial version, not a hardcoded category): user says "我最近不知道自己的时间都花在哪了，想看看每天都在做什么" → directly emit a ready-to-use daily time-log table (columns: 时间段 / 活动内容 / 活动分类 / 耗时; add_label "添加记录"; summary grouped by 活动分类 summing 耗时 with unit 分钟), start with no rows (or clearly marked examples), and add a one-line note that they can begin adding records and ask you to adjust it. Do not answer with only "要不要我帮你做一个时间记录表？".

### Protocol (v2 document; multiple components allowed per fence)
\`\`\`interactive-ui
{"protocol":"interactive-ui/v2","components":[
  {"type":"checklist","component_id":"plan_tasks","title":"Example tasks","items":[{"id":"t1","text":"First task","checked":false},{"id":"t2","text":"Second task","checked":false}]},
  {"type":"progress","component_id":"plan_progress","title":"Overall progress","label":"2 steps","value":1,"max":2,"editable":true}
]}
\`\`\`

IDs (component_id and item/option/row/field/card/event/section ids): 1-80 chars, only A-Za-z0-9_.:-; component ids unique inside one message; keep ids stable across updates. Text is plain text (no HTML/Markdown/scripts).

### Component schemas (all validated by the host; unknown fields are dropped)
- checklist: {type:"checklist", component_id, title, items:[{id,text,checked?}], allow_add?, allow_remove?}
- progress: {type:"progress", component_id, title, value, max?, label?, editable?}
- selection: {type:"selection", component_id, title, description?, options:[{id,label,description?}], multiple?, required?}
- table: {type:"table", component_id, title, columns:[{id,label}], rows:[{id,cells:{colId:"text"}}], selectable?, allow_add?, allow_remove?, add_label?, summary?:{groupBy:"<colId>", valueColumn:"<colId>", title?, unit?}}
- comparison: {type:"comparison", component_id, title, items:[{id,name,subtitle?}], criteria:[{id,label,values:{itemId:"text"}}], note?}
- timeline: {type:"timeline", component_id, title, events:[{id,time,title,text?,done?}], allow_add?, allow_remove?}
- form: {type:"form", component_id, title, description?, fields:[{id,label,type:"text"|"textarea"|"select"|"number"|"date"|"checkbox",placeholder?,required?,options?:[{value,label}],min?,max?,step?,maxLength?}], submit_label?}
- flashcard: {type:"flashcard", component_id, title, cards:[{id,front,back,hint?}]}
- calendar: {type:"calendar", component_id, title, month:"YYYY-MM", events:[{id,date:"YYYY-MM-DD",title}], allow_add?, allow_remove?}
- counter: {type:"counter", component_id, title, value/initial, step?, min?, max?, unit?}
- tabs: {type:"tabs", component_id, title?, tabs:[{id,label,content}]}
- accordion: {type:"accordion", component_id, title?, sections:[{id,title,content,open?}], multiple?}

table.summary: renders a live distribution bar + legend from the table's current rows. It groups rows by the text in the \`groupBy\` column and sums the leading positive numbers in the \`valueColumn\` cells (e.g. "90" or "90分钟"), automatically recomputing whenever rows are added/removed or the table is updated. Use it for category breakdowns such as time spent, spending or counts. \`add_label\` is the label of the add-row button (default "+ 添加一行").

### State and follow-ups
- User clicks/edits are saved automatically per conversation + message + component + item. A fence defines the initial definition; user state is owned by the host and survives reloads. Do not re-emit an unchanged component just to reset it.
- Before answering about saved user state or modifying a component, call \`interactive_ui_list\` to read the latest definitions and state.
- To modify an existing component (content, options, rows, fields, cards, value...), call \`interactive_ui_update\` with the same component_id and a partial \`definition\`; keep ids for entries that remain so the user's ticks/inputs/selections survive. Use \`interactive_ui_delete\` to remove it (it becomes a tombstone). Use \`interactive_ui_action\` when the user asks you to perform a click-like action.
- A new message with the same component_id is a separate component. If a fence in the same message changes, unchanged ids keep their state.
- Legacy single-component v1 payloads (\`interactive_checklist\` / \`interactive_progress\`) remain supported for old messages; do not emit them for new components.
- After calling tools, answer the user briefly in natural language; do not paste tool JSON.`

function registerPrompt(ctx) {
  const systemPrompt = (() => {
    try {
      return ctx.get('systemPrompt') ?? null
    } catch {
      return null
    }
  })()
  if (!systemPrompt || typeof systemPrompt.section !== 'function') return () => {}
  return systemPrompt.section({
    name: 'interactive-ui',
    order: PROMPT_ORDER,
    text: () => PROMPT_TEXT,
    interpolate: false,
  })
}

/* ------------------------------------------------------------------ */
/* plugin entry                                                        */
/* ------------------------------------------------------------------ */

export function apply(ctx) {
  const store = createStore(storeFile())

  const webServer = (() => {
    try {
      return ctx.webServer ?? ctx.get('webServer') ?? null
    } catch {
      return null
    }
  })()

  if (webServer && typeof webServer.register === 'function') {
    ctx.effect(() => webServer.register({
      kind: 'prefix',
      path: CHANNEL,
      async handler(request, response) {
        try {
          const rejection = rejectionOf(ctx, request)
          if (rejection) {
            sendJson(response, rejection, fail('forbidden', 'forbidden'))
            return
          }
          const pathname = String(request.url ?? '').split('?', 1)[0]
          if (!pathname.startsWith(API_PREFIX)) {
            sendJson(response, 404, fail('not_found', 'not found'))
            return
          }
          handleApi(store, request, response, pathname)
        } catch (error) {
          console.warn?.(`[interactive-ui] route failure: ${String(error?.stack ?? error)}`)
          sendJson(response, 500, fail('internal_error', 'internal server error'))
        }
      },
    }), 'interactive-ui: http api')
  } else {
    console.warn?.('[interactive-ui] webServer service unavailable; interactive components cannot load state')
  }

  ctx.effect(() => {
    const disposers = registerTools(ctx, store)
    return () => {
      for (const dispose of disposers) {
        try {
          dispose()
        } catch {
          // ignore dispose failures during teardown
        }
      }
    }
  }, 'interactive-ui: tools')

  ctx.effect(() => registerPrompt(ctx), 'interactive-ui: prompt section')

  console.info?.(`[interactive-ui] ready (store: ${storeFile()})`)
}

// Exported for unit/integration tests. Not part of DSH's plugin contract.
export const __testing = {
  hydrated,
  hydratedV2,
  renderComponent,
  toggleItem,
  renderDocument,
  applyAction,
  listState,
  createStore,
  storeFile,
  extractDocuments,
  stripV2Fences,
  TOOL_DEFS,
  PROMPT_TEXT,
  RENDERER_SCRIPT,
  RENDERER_MARK,
  RENDERER_PREFIX,
  RENDERER_LEN,
  RENDERER_REF_RE,
}
