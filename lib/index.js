/**
 * dsh-interactive-ui — host half.
 *
 * Responsibilities:
 *  - register the `interactive-ui` Markdown fence prompt guidance and AI tools
 *  - own the durable state store ($DSH_HOME/interactive-ui/state.json)
 *  - expose a loopback-only HTTP API consumed by the browser renderer:
 *      POST /interactive-ui/api/render  — register/hydrate a component
 *      POST /interactive-ui/api/toggle  — persist one checkbox toggle
 *      GET  /interactive-ui/api/health  — diagnostics
 *
 * Zero `@deepseek-ai/*` imports: DSH APIs are reached through `ctx` services.
 */

import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  COMPONENT_SPECS,
  PROTOCOL_VERSION,
  definitionHash,
  initialStateFor,
  mergeState,
  normalizeDefinition,
  summarizeRecord,
  validateId,
  validateOpaqueId,
} from './validation.js'
import { createStore } from './store.js'

export const name = 'interactive-ui'
export const Config = undefined
export const inject = ['webServer', 'tools']

const CHANNEL = '/interactive-ui'
const API_PREFIX = `${CHANNEL}/api/`
const MAX_BODY_BYTES = 256 * 1024
const REQUIRED_HEADER = 'x-dsh-interactive-ui'
const PROMPT_ORDER = 41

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

function summaryReply(record, extra = {}) {
  const summary = summarizeRecord(record)
  return JSON.stringify({ ok: true, ...extra, component: summary })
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
    sendJson(response, 200, ok({ protocol: PROTOCOL_VERSION, components: store.count(), store: store.filePath }))
    return
  }

  if (endpoint !== 'render' && endpoint !== 'toggle') {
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
      if (endpoint === 'render') renderComponent(store, body, response)
      else toggleItem(store, body, response)
    } catch (error) {
      console.warn?.(`[interactive-ui] API failure: ${String(error?.stack ?? error)}`)
      sendJson(response, 500, fail('internal_error', 'internal server error'))
    }
  }).catch((error) => {
    if (error?.code === 'body_too_large') {
      sendJson(response, 413, fail('payload_too_large', `request body exceeds ${MAX_BODY_BYTES} bytes`))
    } else if (error?.code === 'request_aborted') {
      // peer went away; nothing to send
    } else {
      sendJson(response, 400, fail('bad_request', String(error?.message ?? error)))
    }
  })
}

function renderComponent(store, body, response) {
  const conversation = validateOpaqueId(body.conversationId, 'conversationId')
  if (!conversation.ok) return sendJson(response, 400, fail(conversation.code, conversation.message))
  const message = validateOpaqueId(body.messageId, 'messageId')
  if (!message.ok) return sendJson(response, 400, fail(message.code, message.message))
  const normalized = normalizeDefinition(body.payload)
  if (!normalized.ok) return sendJson(response, 400, fail(normalized.code, normalized.message))

  const { conversationId, messageId } = { conversationId: conversation.value, messageId: message.value }
  const definition = normalized.definition
  const componentId = definition.component_id
  const sourceHash = hashOf(definition)
  const existing = store.get(conversationId, messageId, componentId)

  if (existing?.deleted === true) {
    return sendJson(response, 200, ok({ deleted: true, revision: existing.revision }))
  }
  if (existing === undefined) {
    const timestamp = nowIso()
    const record = {
      conversationId,
      messageId,
      componentId,
      definition,
      sourceHash,
      state: initialStateFor(definition),
      revision: 0,
      deleted: false,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    store.put(record)
    return sendJson(response, 200, ok(hydrated(record)))
  }

  // The fence text itself changed (edited/regenerated message). Merge the
  // new definition while preserving checked state for surviving item ids.
  // A tool-driven AI update keeps sourceHash and therefore is not overwritten
  // by a plain re-render of the original fence.
  if (existing.sourceHash !== sourceHash) {
    const mergedState = mergeState(existing.definition, existing.state, definition, true)
    const updated = {
      ...existing,
      definition,
      sourceHash,
      state: mergedState,
      revision: existing.revision + 1,
      updatedAt: nowIso(),
    }
    store.put(updated)
    return sendJson(response, 200, ok(hydrated(updated)))
  }
  return sendJson(response, 200, ok(hydrated(existing)))
}

function toggleItem(store, body, response) {
  const ids = recordIdFromBody(body)
  if (!ids.ok) return sendJson(response, 400, fail(ids.code, ids.message))
  if (typeof body.itemId !== 'string' || typeof body.checked !== 'boolean') {
    return sendJson(response, 400, fail('invalid_toggle', 'itemId (string) and checked (boolean) are required'))
  }
  const record = store.get(ids.conversationId, ids.messageId, ids.componentId)
  if (record === undefined || record.deleted === true) {
    return sendJson(response, 404, fail('not_found', 'component does not exist'))
  }
  if (record.definition.type !== 'interactive_checklist') {
    return sendJson(response, 400, fail('not_interactive', 'only checklist components can be toggled'))
  }
  if (!record.definition.items.some(item => item.id === body.itemId)) {
    return sendJson(response, 400, fail('unknown_item', `item "${body.itemId}" is not part of this checklist`))
  }
  const previousChecked = record.state?.checked && typeof record.state.checked === 'object' ? record.state.checked : {}
  const nextChecked = { ...previousChecked, [body.itemId]: body.checked }
  const updated = {
    ...record,
    state: { ...record.state, checked: nextChecked },
    revision: record.revision + 1,
    updatedAt: nowIso(),
  }
  store.put(updated)
  return sendJson(response, 200, ok(hydrated(updated)))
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

const TOOL_DEFS = [
  {
    name: 'interactive_ui_list',
    description:
      '读取当前对话里所有 Interactive UI 交互组件（清单/进度条）的最新内容与用户操作状态（哪些项已勾选、完成进度）。'
      + '当用户询问清单进度、哪些做完了，或要求修改某个交互组件前，先调用它。conversation_id 可省略，默认当前对话。',
    parameters: {
      type: 'object',
      properties: {
        conversation_id: { type: 'string', description: '可选；省略则使用当前对话' },
        include_deleted: { type: 'boolean', description: '可选；是否包含已删除的组件，默认 false' },
      },
    },
    async execute(args, exec, store) {
      const conversation = resolveConversation(args, exec)
      if (!conversation.ok) return errorJson(conversation.code, conversation.message)
      const records = store.listByConversation(conversation.value, { includeDeleted: args?.include_deleted === true })
      return JSON.stringify({
        ok: true,
        conversation_id: conversation.value,
        components: records.map(summarizeRecord),
      })
    },
  },
  {
    name: 'interactive_ui_update',
    description:
      '修改当前对话里已有的 Interactive UI 组件（标题、清单条目、进度值等），并尽量保留用户已有的勾选状态：'
      + '同一 item id 的条目会保留原来的勾选状态，新条目使用传入的 checked（默认 false），删除的条目状态也会移除。'
      + 'component_id 必填；message_id 省略时改该对话里最近更新的同名组件。',
    parameters: {
      type: 'object',
      properties: {
        conversation_id: { type: 'string', description: '可选；省略则使用当前对话' },
        message_id: { type: 'string', description: '可选；指定要修改的组件所在消息，省略则取最近更新的同名组件' },
        component_id: { type: 'string', description: '要修改的组件 id' },
        title: { type: 'string', description: '新标题（可选）' },
        items: {
          type: 'array',
          description: '新的完整清单条目数组（仅 checklist，可选）。每项 {id, text, checked?}；保留原 item id 可保留勾选状态。',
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
        value: { type: 'number', description: '进度条新数值（仅 progress，可选）' },
        max: { type: 'number', description: '进度条最大值（仅 progress，可选）' },
        label: { type: 'string', description: '进度条说明文字（仅 progress，可选）' },
        preserve_checked: { type: 'boolean', description: '是否保留原有勾选状态，默认 true' },
      },
      required: ['component_id'],
    },
    async execute(args, exec, store) {
      const conversation = resolveConversation(args, exec)
      if (!conversation.ok) return errorJson(conversation.code, conversation.message)
      const component = validateId(args?.component_id, 'component_id')
      if (!component.ok) return errorJson(component.code, component.message)
      const messageId = args?.message_id === undefined || args.message_id === null || args.message_id === ''
        ? undefined
        : validateOpaqueId(args.message_id, 'message_id')
      if (messageId !== undefined && !messageId.ok) return errorJson(messageId.code, messageId.message)

      const record = store.findInConversation(conversation.value, component.value, messageId?.value)
      if (record === undefined) return errorJson('not_found', `没有找到组件 "${component.value}"`)

      const oldDefinition = record.definition
      const candidate = { ...oldDefinition }
      for (const key of ['title', 'items', 'value', 'max', 'label']) {
        if (args?.[key] !== undefined) candidate[key] = args[key]
      }
      const normalized = normalizeDefinition(candidate)
      if (!normalized.ok) return errorJson(normalized.code, normalized.message)
      const definition = normalized.definition
      const preserveChecked = args?.preserve_checked !== false
      const state = mergeState(oldDefinition, record.state, definition, preserveChecked)
      const updated = {
        ...record,
        definition,
        state,
        revision: record.revision + 1,
        updatedAt: nowIso(),
      }
      store.put(updated)
      return summaryReply(updated, { updated: true })
    },
  },
  {
    name: 'interactive_ui_delete',
    description:
      '删除当前对话里指定的 Interactive UI 组件及其关联的勾选状态。删除后聊天消息里的该组件会显示为已删除占位，'
      + '不会自动复活。component_id 必填；message_id 省略时删除该对话里最近更新的同名组件。',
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
      const messageArg = args?.message_id
      let record
      if (messageArg !== undefined && messageArg !== null && messageArg !== '') {
        const messageId = validateOpaqueId(messageArg, 'message_id')
        if (!messageId.ok) return errorJson(messageId.code, messageId.message)
        record = store.get(conversation.value, messageId.value, component.value)
      } else {
        record = store.findInConversation(conversation.value, component.value, undefined, { includeDeleted: true })
      }
      if (record === undefined) return errorJson('not_found', `没有找到组件 "${component.value}"`)
      if (record.deleted === true) {
        return JSON.stringify({ ok: true, deleted: true, already_deleted: true, component_id: component.value })
      }
      const updated = {
        ...record,
        definition: null,
        state: {},
        deleted: true,
        revision: record.revision + 1,
        updatedAt: nowIso(),
        deletedAt: nowIso(),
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

const PROMPT_TEXT = `## Interactive UI (interactive-ui)

You can render interactive components directly inside chat replies by writing a fenced code block whose language is \`interactive-ui\`. The content is ONE JSON object; the host validates it and the chat UI renders it as a real interactive card. Never wrap it in an extra markdown bullet or explain the raw JSON to the user.

Checklist (the user can tick/untick items; state is saved per conversation/message/component):
\`\`\`interactive-ui
{"protocol":"interactive-ui/v1","type":"interactive_checklist","component_id":"study_tasks","title":"今日学习任务","items":[{"id":"task_001","text":"完成模拟电路第二章复习","checked":false},{"id":"task_002","text":"整理第三章公式","checked":false}]}
\`\`\`

Progress bar (read-only display; value is clamped to 0..max, max defaults to 100):
\`\`\`interactive-ui
{"protocol":"interactive-ui/v1","type":"interactive_progress","component_id":"study_progress","title":"学习进度","label":"本周计划","value":3,"max":8}
\`\`\`

Rules:
- component_id: 1-80 chars, letters/digits/_.:- only, unique within the message. Item ids: same charset, unique within the component, stable across updates.
- title <= 120 chars, item text <= 240 chars, at most 50 items. Plain text only; never put HTML, Markdown links or scripts inside text fields.
- Use a checklist when the user asks for a to-do list / checklist / multiple checkable tasks, or when tracking steps benefits from user ticking. Use a progress bar when the user asks for progress. Do not force a component into every reply.
- To read the user's current ticks or progress, call \`interactive_ui_list\`. To modify an existing component (title, items, progress value), call \`interactive_ui_update\` and keep item ids for items that remain — user ticks survive by item id. To remove one, call \`interactive_ui_delete\`.
- After calling tools, answer the user briefly in natural language; do not paste the tool JSON.`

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
  renderComponent,
  toggleItem,
  createStore,
  storeFile,
  TOOL_DEFS,
  PROMPT_TEXT,
}
