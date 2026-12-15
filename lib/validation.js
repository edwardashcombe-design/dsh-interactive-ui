/**
 * Interactive UI protocol v1 — pure validation and state-merge helpers.
 *
 * Shared by the host plugin and the unit tests. The browser bundle carries its
 * own copy of the rendering-side checks because DSH loads client bundles
 * through its module loader rather than Node's ESM resolver.
 *
 * Design rules:
 * - Unknown fields are dropped, never copied into the store.
 * - Only two canonical component types exist today; adding a type means
 *   extending COMPONENT_SPECS here and registering a renderer in lib/client.js.
 * - `state` belongs to the user; `definition` belongs to the AI. Merging a new
 *   definition keeps user state for items whose ids survive.
 */

export const PROTOCOL_VERSION = 'interactive-ui/v1'

export const LIMITS = Object.freeze({
  title: 120,
  itemText: 240,
  items: 50,
  label: 160,
  idLength: 80,
  opaqueIdLength: 200,
})

export const TYPE_ALIASES = Object.freeze({
  interactive_checklist: 'interactive_checklist',
  checklist: 'interactive_checklist',
  interactive_progress: 'interactive_progress',
  progress: 'interactive_progress',
})

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/
const CONTROL_RE = /[\u0000-\u001f\u007f]/

export function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function fail(code, message) {
  return { ok: false, code, message }
}

function cleanText(value, name, max, { required = false, fallback = '' } = {}) {
  if (value === undefined || value === null) {
    if (required) return fail('invalid_' + name, `${name} is required`)
    return { ok: true, value: fallback }
  }
  if (typeof value !== 'string') return fail('invalid_' + name, `${name} must be a string`)
  if (value.length > max) return fail('invalid_' + name, `${name} is too long (max ${max})`)
  if (CONTROL_RE.test(value)) return fail('invalid_' + name, `${name} contains control characters`)
  const trimmed = value.trim()
  if (required && trimmed.length === 0) return fail('invalid_' + name, `${name} must not be empty`)
  return { ok: true, value: trimmed }
}

/** Validate an opaque identifier (conversation/message) coming from the client. */
export function validateOpaqueId(value, name, max = LIMITS.opaqueIdLength) {
  if (typeof value !== 'string' || value.length === 0 || value.length > max || CONTROL_RE.test(value)) {
    return fail('invalid_' + name, `${name} must be a non-empty string of at most ${max} characters`)
  }
  return { ok: true, value }
}

/** Validate a component or item identifier. */
export function validateId(value, name = 'id') {
  if (typeof value !== 'string' || !ID_RE.test(value)) {
    return fail('invalid_' + name, `${name} must match ${ID_RE.source}`)
  }
  return { ok: true, value }
}

/* ------------------------------------------------------------------ */
/* component specs                                                     */
/* ------------------------------------------------------------------ */

function normalizeChecklist(raw, componentId) {
  const title = cleanText(raw.title, 'title', LIMITS.title, { fallback: '清单' })
  if (!title.ok) return title
  if (!Array.isArray(raw.items) || raw.items.length === 0) {
    return fail('invalid_items', 'items must be a non-empty array')
  }
  if (raw.items.length > LIMITS.items) {
    return fail('invalid_items', `items must contain at most ${LIMITS.items} entries`)
  }
  const seen = new Set()
  const items = []
  for (let index = 0; index < raw.items.length; index += 1) {
    const entry = raw.items[index]
    if (!isPlainObject(entry)) return fail('invalid_item', `items[${index}] must be an object`)
    const id = validateId(entry.id, 'item id')
    if (!id.ok) return id
    if (seen.has(id.value)) return fail('duplicate_item', `duplicate item id "${id.value}"`)
    seen.add(id.value)
    const text = cleanText(entry.text, 'item_text', LIMITS.itemText, { required: true })
    if (!text.ok) return text
    if (entry.checked !== undefined && typeof entry.checked !== 'boolean') {
      return fail('invalid_checked', `items[${index}].checked must be a boolean`)
    }
    items.push({ id: id.value, text: text.value, checked: entry.checked === true })
  }
  return {
    ok: true,
    definition: {
      protocol: PROTOCOL_VERSION,
      type: 'interactive_checklist',
      component_id: componentId,
      title: title.value,
      items,
    },
  }
}

function normalizeProgress(raw, componentId) {
  const title = cleanText(raw.title, 'title', LIMITS.title, { fallback: '进度' })
  if (!title.ok) return title
  const label = cleanText(raw.label, 'label', LIMITS.label, { fallback: '' })
  if (!label.ok) return label
  if (typeof raw.value !== 'number' || !Number.isFinite(raw.value)) {
    return fail('invalid_value', 'value must be a finite number')
  }
  let max = 100
  if (raw.max !== undefined) {
    if (typeof raw.max !== 'number' || !Number.isFinite(raw.max) || raw.max <= 0 || raw.max > 1e12) {
      return fail('invalid_max', 'max must be a positive finite number')
    }
    max = raw.max
  }
  const value = Math.min(max, Math.max(0, raw.value))
  return {
    ok: true,
    definition: {
      protocol: PROTOCOL_VERSION,
      type: 'interactive_progress',
      component_id: componentId,
      title: title.value,
      label: label.value,
      value,
      max,
    },
  }
}

export const COMPONENT_SPECS = Object.freeze({
  interactive_checklist: {
    normalize: normalizeChecklist,
    initialState(definition) {
      const checked = {}
      for (const item of definition.items) checked[item.id] = item.checked === true
      return { checked }
    },
    summarize(definition, state) {
      const total = definition.items.length
      let done = 0
      for (const item of definition.items) {
        if (state?.checked?.[item.id] === true) done += 1
      }
      return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) }
    },
  },
  interactive_progress: {
    normalize: normalizeProgress,
    initialState() {
      return {}
    },
    summarize(definition) {
      const percent = definition.max > 0 ? Math.round((definition.value / definition.max) * 100) : 0
      return { value: definition.value, max: definition.max, percent }
    },
  },
})

/**
 * Normalize untrusted AI output (or a stored definition being re-validated).
 * @returns {{ok: true, definition: object} | {ok: false, code: string, message: string}}
 */
export function normalizeDefinition(raw) {
  if (!isPlainObject(raw)) return fail('invalid_definition', 'component definition must be a JSON object')
  if (raw.protocol !== undefined && raw.protocol !== PROTOCOL_VERSION) {
    return fail('unsupported_protocol', `protocol must be "${PROTOCOL_VERSION}"`)
  }
  if (typeof raw.type !== 'string') return fail('invalid_type', 'type is required')
  const type = TYPE_ALIASES[raw.type]
  if (type === undefined) return fail('unsupported_type', `unsupported component type "${raw.type}"`)
  const componentId = validateId(raw.component_id, 'component_id')
  if (!componentId.ok) return componentId
  const spec = COMPONENT_SPECS[type]
  return spec.normalize(raw, componentId.value)
}

/** Initial user state for a freshly normalized definition. */
export function initialStateFor(definition) {
  const spec = COMPONENT_SPECS[definition.type]
  return spec ? spec.initialState(definition) : {}
}

export function definitionHash(definition) {
  return JSON.stringify(definition)
}

/**
 * Derive user state from a definition, preserving prior values for surviving
 * item ids when `preserve` is true.
 */
export function mergeState(previousDefinition, previousState, nextDefinition, preserve = true) {
  const spec = COMPONENT_SPECS[nextDefinition.type]
  if (!preserve) return spec.initialState(nextDefinition)
  if (nextDefinition.type === 'interactive_checklist') {
    const previousChecked = isPlainObject(previousState?.checked) ? previousState.checked : {}
    const checked = {}
    for (const item of nextDefinition.items) {
      if (Object.prototype.hasOwnProperty.call(previousChecked, item.id) && typeof previousChecked[item.id] === 'boolean') {
        checked[item.id] = previousChecked[item.id]
      } else {
        checked[item.id] = item.checked === true
      }
    }
    return { checked }
  }
  return spec.initialState(nextDefinition)
}

/** Build the JSON-shaped component summary stored in tool results. */
export function summarizeRecord(record) {
  const spec = COMPONENT_SPECS[record.definition?.type]
  const summary = spec ? spec.summarize(record.definition, record.state) : null
  return {
    conversation_id: record.conversationId,
    message_id: record.messageId,
    component_id: record.componentId,
    type: record.definition?.type,
    title: record.definition?.title,
    definition: record.definition,
    state: record.state,
    summary,
    revision: record.revision,
    deleted: record.deleted === true,
    updated_at: record.updatedAt,
  }
}
