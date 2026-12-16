/**
 * Interactive UI protocol — pure validation, action and state-merge helpers.
 *
 * Two protocols share this module:
 * - interactive-ui/v1: the original single-component checklist / progress
 *   payloads. Kept byte-for-byte compatible so old chat messages keep working.
 * - interactive-ui/v2: the Universal Generative UI document
 *   `{ protocol: 'interactive-ui/v2', components: [...] }` supporting twelve
 *   component types, multiple components per document and user actions.
 *
 * Design rules:
 * - Unknown fields are dropped, never copied into the store.
 * - Text is data. Renderers must only place it in text nodes.
 * - `definition` belongs to the AI; `state` belongs to the user. Merging a new
 *   definition preserves user state for ids that survive.
 * - The browser bundle mirrors the small amount of state logic it needs for
 *   optimistic updates; the host remains the source of truth.
 */

export const PROTOCOL_VERSION = 'interactive-ui/v1'
export const PROTOCOL_VERSION_V2 = 'interactive-ui/v2'

export const LIMITS = Object.freeze({
  title: 120,
  itemText: 240,
  items: 50,
  label: 160,
  idLength: 80,
  opaqueIdLength: 200,
  components: 12,
  options: 50,
  rows: 60,
  columns: 12,
  events: 60,
  fields: 30,
  cards: 60,
  tabs: 20,
  sections: 30,
  criteria: 20,
  text: 2000,
  longText: 4000,
  shortText: 80,
  timeText: 60,
  cellText: 240,
  value: 1e12,
})

export const TYPE_ALIASES = Object.freeze({
  interactive_checklist: 'interactive_checklist',
  checklist: 'interactive_checklist',
  interactive_progress: 'interactive_progress',
  progress: 'interactive_progress',
})

export const V2_TYPE_ALIASES = Object.freeze({
  checklist: 'checklist',
  interactive_checklist: 'checklist',
  progress: 'progress',
  interactive_progress: 'progress',
  selection: 'selection',
  radio: 'selection',
  table: 'table',
  interactive_table: 'table',
  comparison: 'comparison',
  timeline: 'timeline',
  form: 'form',
  flashcard: 'flashcard',
  calendar: 'calendar',
  counter: 'counter',
  tabs: 'tabs',
  accordion: 'accordion',
})

export const V2_COMPONENT_TYPES = Object.freeze([
  'checklist',
  'progress',
  'selection',
  'table',
  'comparison',
  'timeline',
  'form',
  'flashcard',
  'calendar',
  'counter',
  'tabs',
  'accordion',
])

export const LEGACY_COMPONENT_TYPES = Object.freeze(['interactive_checklist', 'interactive_progress'])

export const COMPONENT_TYPES = Object.freeze([...V2_COMPONENT_TYPES, ...LEGACY_COMPONENT_TYPES])

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const MONTH_RE = /^(\d{4})-(\d{2})$/
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/
const SINGLE_LINE_RE = /[\u0000-\u001f\u007f]/

export function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function fail(code, message) {
  return { ok: false, code, message }
}

function cleanText(value, name, max, { required = false, fallback = '', multiline = false } = {}) {
  if (value === undefined || value === null) {
    if (required) return fail('invalid_' + name, `${name} is required`)
    return { ok: true, value: fallback }
  }
  if (typeof value !== 'string') return fail('invalid_' + name, `${name} must be a string`)
  if (value.length > max) return fail('invalid_' + name, `${name} is too long (max ${max})`)
  const normalized = multiline ? value.replace(/\r\n?/g, '\n') : value
  if ((multiline ? CONTROL_RE : SINGLE_LINE_RE).test(normalized)) {
    return fail('invalid_' + name, `${name} contains control characters`)
  }
  const trimmed = normalized.trim()
  if (required && trimmed.length === 0) return fail('invalid_' + name, `${name} must not be empty`)
  return { ok: true, value: trimmed }
}

function cleanBool(value, name, fallback) {
  if (value === undefined || value === null) return { ok: true, value: fallback }
  if (typeof value !== 'boolean') return fail('invalid_' + name, `${name} must be a boolean`)
  return { ok: true, value }
}

function finiteNumber(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > LIMITS.value) {
    return fail('invalid_' + name, `${name} must be a finite number`)
  }
  return { ok: true, value }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function validDateString(value) {
  if (typeof value !== 'string') return false
  const match = DATE_RE.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1) return false
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return day <= days
}

function validMonthString(value) {
  if (typeof value !== 'string') return false
  const match = MONTH_RE.exec(value)
  if (!match) return false
  const month = Number(match[2])
  return month >= 1 && month <= 12
}

/** Validate an opaque identifier (conversation/message) coming from the client. */
export function validateOpaqueId(value, name, max = LIMITS.opaqueIdLength) {
  if (typeof value !== 'string' || value.length === 0 || value.length > max || SINGLE_LINE_RE.test(value)) {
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

function cleanIdList(raw, name, max) {
  if (raw === undefined || raw === null) return { ok: true, value: [] }
  if (!Array.isArray(raw) || raw.length > max) return fail('invalid_' + name, `${name} must be an array of at most ${max} entries`)
  const seen = new Set()
  const values = []
  for (const entry of raw) {
    if (typeof entry !== 'string' || !ID_RE.test(entry)) return fail('invalid_' + name, `${name} contains an invalid id`)
    if (seen.has(entry)) continue
    seen.add(entry)
    values.push(entry)
  }
  return { ok: true, value: values }
}

/* ------------------------------------------------------------------ */
/* legacy v1 component specs                                           */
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

function normalizeProgressLegacy(raw, componentId) {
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

/* ------------------------------------------------------------------ */
/* v2 item helpers                                                     */
/* ------------------------------------------------------------------ */

function normalizeItemList(raw, { field = 'items', max = LIMITS.items, requireText = true, textKey = 'text', maxText = LIMITS.itemText } = {}) {
  if (!Array.isArray(raw) || raw.length === 0) return fail('invalid_' + field, `${field} must be a non-empty array`)
  if (raw.length > max) return fail('invalid_' + field, `${field} must contain at most ${max} entries`)
  const seen = new Set()
  const items = []
  for (let index = 0; index < raw.length; index += 1) {
    const entry = raw[index]
    if (!isPlainObject(entry)) return fail('invalid_item', `${field}[${index}] must be an object`)
    const id = validateId(entry.id, `${field} id`)
    if (!id.ok) return id
    if (seen.has(id.value)) return fail('duplicate_item', `duplicate id "${id.value}" in ${field}`)
    seen.add(id.value)
    const text = cleanText(entry[textKey], 'item_text', maxText, { required: requireText, multiline: maxText > LIMITS.itemText })
    if (!text.ok) return text
    items.push({ ...entry, id: id.value, [textKey]: text.value })
  }
  return { ok: true, items }
}

function normalizeChecklistV2(raw, componentId) {
  const title = cleanText(raw.title, 'title', LIMITS.title, { fallback: '清单' })
  if (!title.ok) return title
  const base = normalizeItemList(raw.items, { field: 'items', max: LIMITS.items, requireText: true, textKey: 'text', maxText: LIMITS.itemText })
  if (!base.ok) return base
  const allowAdd = cleanBool(raw.allow_add, 'allow_add', true)
  if (!allowAdd.ok) return allowAdd
  const allowRemove = cleanBool(raw.allow_remove, 'allow_remove', true)
  if (!allowRemove.ok) return allowRemove
  const items = []
  for (let index = 0; index < base.items.length; index += 1) {
    const entry = base.items[index]
    if (entry.checked !== undefined && typeof entry.checked !== 'boolean') {
      return fail('invalid_checked', `items[${index}].checked must be a boolean`)
    }
    items.push({ id: entry.id, text: entry.text, checked: entry.checked === true })
  }
  return {
    ok: true,
    definition: {
      protocol: PROTOCOL_VERSION_V2,
      type: 'checklist',
      component_id: componentId,
      title: title.value,
      items,
      allow_add: allowAdd.value,
      allow_remove: allowRemove.value,
    },
  }
}

function checklistEffectiveItems(definition, state) {
  const checkedMap = isPlainObject(state?.checked) ? state.checked : {}
  const removed = new Set(Array.isArray(state?.removed) ? state.removed : [])
  const items = []
  for (const item of definition.items || []) {
    if (removed.has(item.id)) continue
    const checked = typeof checkedMap[item.id] === 'boolean' ? checkedMap[item.id] : item.checked === true
    items.push({ id: item.id, text: item.text, checked })
  }
  for (const item of state?.customItems || []) {
    if (!isPlainObject(item) || typeof item.id !== 'string' || typeof item.text !== 'string') continue
    if (items.some(existing => existing.id === item.id)) continue
    const checked = typeof checkedMap[item.id] === 'boolean' ? checkedMap[item.id] : item.checked === true
    items.push({ id: item.id, text: item.text, checked })
  }
  return items
}

function checklistApplyAction(definition, state, action, params) {
  const current = {
    checked: isPlainObject(state?.checked) ? { ...state.checked } : {},
    customItems: Array.isArray(state?.customItems) ? state.customItems.map(item => ({ ...item })) : [],
    removed: Array.isArray(state?.removed) ? [...state.removed] : [],
  }
  const items = checklistEffectiveItems(definition, current)
  if (action === 'toggle') {
    const id = validateId(params.itemId, 'itemId')
    if (!id.ok) return id
    const item = items.find(entry => entry.id === id.value)
    if (!item) return fail('unknown_item', `item "${id.value}" is not part of this checklist`)
    let next
    if (params.checked === undefined) next = !item.checked
    else if (typeof params.checked === 'boolean') next = params.checked
    else return fail('invalid_checked', 'checked must be a boolean')
    current.checked[id.value] = next
    return { ok: true, state: current }
  }
  if (action === 'add_item') {
    if (definition.allow_add === false) return fail('not_allowed', 'this checklist does not allow adding items')
    if (items.length >= LIMITS.items) return fail('too_many_items', `a checklist holds at most ${LIMITS.items} items`)
    const text = cleanText(params.text, 'item_text', LIMITS.itemText, { required: true })
    if (!text.ok) return text
    let id
    if (params.id !== undefined) {
      const checkedId = validateId(params.id, 'id')
      if (!checkedId.ok) return checkedId
      id = checkedId.value
    } else {
      let n = current.customItems.length + 1
      while (items.some(item => item.id === `added_${n}`) || current.customItems.some(item => item.id === `added_${n}`)) n += 1
      id = `added_${n}`
    }
    if (items.some(item => item.id === id)) return fail('duplicate_item', `item "${id}" already exists`)
    current.customItems.push({ id, text: text.value, checked: false })
    return { ok: true, state: current }
  }
  if (action === 'remove_item') {
    if (definition.allow_remove === false) return fail('not_allowed', 'this checklist does not allow removing items')
    const id = validateId(params.itemId, 'itemId')
    if (!id.ok) return id
    if (!items.some(item => item.id === id.value)) return fail('unknown_item', `item "${id.value}" is not part of this checklist`)
    if (current.customItems.some(item => item.id === id.value)) {
      current.customItems = current.customItems.filter(item => item.id !== id.value)
    } else {
      if (!current.removed.includes(id.value)) current.removed.push(id.value)
      if (items.length <= 1) {
        // allow removal only when something else remains or user can add again; keep simple: refuse emptying through remove
        if (items.length === 1) return fail('last_item', 'cannot remove the last remaining item')
      }
    }
    delete current.checked[id.value]
    return { ok: true, state: current }
  }
  return fail('unsupported_action', `checklist does not support action "${action}"`)
}

function checklistMergeState(prevDef, prevState, nextDef, preserve) {
  if (!preserve) return checklistInitialState(nextDef)
  const prev = {
    checked: isPlainObject(prevState?.checked) ? prevState.checked : {},
    customItems: Array.isArray(prevState?.customItems) ? prevState.customItems : [],
    removed: Array.isArray(prevState?.removed) ? prevState.removed : [],
  }
  const nextIds = new Set((nextDef.items || []).map(item => item.id))
  const removed = prev.removed.filter(id => nextIds.has(id))
  const customItems = prev.customItems
    .filter(item => isPlainObject(item) && typeof item.id === 'string' && typeof item.text === 'string' && !nextIds.has(item.id))
    .map(item => ({ id: item.id, text: item.text, checked: item.checked === true }))
    // never let a stale custom item collide with an id that is now part of the definition
  const removedSet = new Set(removed)
  const allowed = new Set()
  for (const item of nextDef.items || []) if (!removedSet.has(item.id)) allowed.add(item.id)
  for (const item of customItems) allowed.add(item.id)
  const checked = {}
  for (const item of nextDef.items || []) {
    if (removedSet.has(item.id)) continue
    checked[item.id] = typeof prev.checked[item.id] === 'boolean' ? prev.checked[item.id] : item.checked === true
  }
  for (const item of customItems) {
    checked[item.id] = typeof prev.checked[item.id] === 'boolean' ? prev.checked[item.id] : item.checked === true
  }
  return { checked, customItems, removed }
}

function checklistInitialState(definition) {
  const checked = {}
  for (const item of definition.items) checked[item.id] = item.checked === true
  return { checked, customItems: [], removed: [] }
}

function checklistSummarize(definition, state) {
  const items = checklistEffectiveItems(definition, state)
  const total = items.length
  const done = items.filter(item => item.checked).length
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) }
}

function pushUniqueId(items, params, prefix) {
  if (params.id !== undefined) {
    const id = validateId(params.id, 'id')
    if (!id.ok) return id
    if (items.some(item => item.id === id.value)) return fail('duplicate_item', `id "${id.value}" already exists`)
    return id
  }
  let n = 1
  while (items.some(item => item.id === `${prefix}_${n}`)) n += 1
  return { ok: true, value: `${prefix}_${n}` }
}

function normalizeProgressV2(raw, componentId) {
  const title = cleanText(raw.title, 'title', LIMITS.title, { fallback: '进度' })
  if (!title.ok) return title
  const label = cleanText(raw.label, 'label', LIMITS.label, { fallback: '' })
  if (!label.ok) return label
  let max = 100
  if (raw.max !== undefined) {
    if (typeof raw.max !== 'number' || !Number.isFinite(raw.max) || raw.max <= 0 || raw.max > LIMITS.value) {
      return fail('invalid_max', 'max must be a positive finite number')
    }
    max = raw.max
  }
  const rawValue = raw.value === undefined ? 0 : raw.value
  const valueResult = finiteNumber(rawValue, 'value')
  if (!valueResult.ok) return valueResult
  const editable = cleanBool(raw.editable, 'editable', true)
  if (!editable.ok) return editable
  return {
    ok: true,
    definition: {
      protocol: PROTOCOL_VERSION_V2,
      type: 'progress',
      component_id: componentId,
      title: title.value,
      label: label.value,
      value: clamp(valueResult.value, 0, max),
      max,
      editable: editable.value,
    },
  }
}

function progressValue(definition, state) {
  const raw = isPlainObject(state) && typeof state.value === 'number' && Number.isFinite(state.value)
    ? state.value
    : definition.value
  return clamp(raw, 0, definition.max > 0 ? definition.max : 100)
}

function progressApplyAction(definition, state, action, params) {
  if (!definition.editable) return fail('not_interactive', 'this progress bar is read-only')
  const value = progressValue(definition, state)
  if (action === 'set_value' || action === 'value') {
    const next = finiteNumber(params.value, 'value')
    if (!next.ok) return next
    return { ok: true, state: { value: clamp(next.value, 0, definition.max) } }
  }
  if (action === 'increment' || action === 'decrement') {
    const delta = params.delta === undefined ? 1 : params.delta
    const d = finiteNumber(delta, 'delta')
    if (!d.ok || d.value < 0) return d.ok ? fail('invalid_delta', 'delta must be non-negative') : d
    const signed = action === 'increment' ? d.value : -d.value
    return { ok: true, state: { value: clamp(value + signed, 0, definition.max) } }
  }
  return fail('unsupported_action', `progress does not support action "${action}"`)
}

function progressMergeState(prevDef, prevState, nextDef, preserve) {
  if (!preserve) return { value: nextDef.value }
  return { value: clamp(progressValue(prevDef, prevState), 0, nextDef.max) }
}

function progressSummarize(definition, state) {
  const value = progressValue(definition, state)
  return { value, max: definition.max, percent: definition.max > 0 ? Math.round((value / definition.max) * 100) : 0 }
}

function normalizeSelection(raw, componentId) {
  const title = cleanText(raw.title, 'title', LIMITS.title, { fallback: '选择' })
  if (!title.ok) return title
  const description = cleanText(raw.description, 'description', LIMITS.text, { fallback: '', multiline: true })
  if (!description.ok) return description
  if (!Array.isArray(raw.options) || raw.options.length === 0) return fail('invalid_options', 'options must be a non-empty array')
  if (raw.options.length > LIMITS.options) return fail('invalid_options', `options must contain at most ${LIMITS.options} entries`)
  const seen = new Set()
  const options = []
  for (let index = 0; index < raw.options.length; index += 1) {
    const entry = raw.options[index]
    if (!isPlainObject(entry)) return fail('invalid_option', `options[${index}] must be an object`)
    const id = validateId(entry.id, 'option id')
    if (!id.ok) return id
    if (seen.has(id.value)) return fail('duplicate_option', `duplicate option id "${id.value}"`)
    seen.add(id.value)
    const label = cleanText(entry.label ?? entry.text, 'option_label', LIMITS.itemText, { required: true })
    if (!label.ok) return label
    const desc = cleanText(entry.description, 'option_description', LIMITS.label, { fallback: '' })
    if (!desc.ok) return desc
    options.push({ id: id.value, label: label.value, description: desc.value })
  }
  const multiple = cleanBool(raw.multiple, 'multiple', false)
  if (!multiple.ok) return multiple
  const required = cleanBool(raw.required, 'required', false)
  if (!required.ok) return required
  return {
    ok: true,
    definition: {
      protocol: PROTOCOL_VERSION_V2,
      type: 'selection',
      component_id: componentId,
      title: title.value,
      description: description.value,
      options,
      multiple: multiple.value,
      required: required.value,
    },
  }
}

function selectionApplyAction(definition, state, action, params) {
  if (action !== 'select') return fail('unsupported_action', `selection does not support action "${action}"`)
  const id = validateId(params.optionId, 'optionId')
  if (!id.ok) return id
  if (!definition.options.some(option => option.id === id.value)) return fail('unknown_option', `option "${id.value}" does not exist`)
  const selected = Array.isArray(state?.selected) ? state.selected.filter(value => definition.options.some(option => option.id === value)) : []
  if (!definition.multiple) {
    const isSelected = selected.includes(id.value)
    if (params.selected === false) return { ok: true, state: { selected: [] } }
    if (params.selected === true) return { ok: true, state: { selected: [id.value] } }
    if (isSelected) {
      if (definition.required) return fail('required_selection', 'at least one option must stay selected')
      return { ok: true, state: { selected: [] } }
    }
    return { ok: true, state: { selected: [id.value] } }
  }
  const isSelected = selected.includes(id.value)
  const want = typeof params.selected === 'boolean' ? params.selected : !isSelected
  let next = selected.filter(value => value !== id.value)
  if (want) next.push(id.value)
  // keep the canonical option order so summaries are deterministic
  next = definition.options.map(option => option.id).filter(optionId => next.includes(optionId))
  return { ok: true, state: { selected: next } }
}

function selectionMergeState(_prevDef, prevState, nextDef, preserve) {
  if (!preserve) return { selected: [] }
  const prev = Array.isArray(prevState?.selected) ? prevState.selected : []
  const valid = new Set(nextDef.options.map(option => option.id))
  let selected = nextDef.options.map(option => option.id).filter(id => valid.has(id) && prev.includes(id))
  if (!nextDef.multiple) selected = selected.slice(0, 1)
  return { selected }
}

function selectionSummarize(definition, state) {
  const selected = Array.isArray(state?.selected) ? state.selected.filter(id => definition.options.some(option => option.id === id)) : []
  return {
    selected,
    selected_labels: definition.options.filter(option => selected.includes(option.id)).map(option => option.label),
    count: selected.length,
  }
}

function normalizeTableSummary(raw, columns) {
  if (raw === undefined || raw === null) return { ok: true, value: null }
  if (!isPlainObject(raw)) return fail('invalid_summary', 'summary must be an object')
  const groupBy = validateId(raw.groupBy ?? raw.group_by, 'summary.groupBy')
  if (!groupBy.ok) return groupBy
  if (!columns.some(column => column.id === groupBy.value)) {
    return fail('invalid_summary', `summary.groupBy column "${groupBy.value}" does not exist`)
  }
  const valueColumn = validateId(raw.valueColumn ?? raw.value_column, 'summary.valueColumn')
  if (!valueColumn.ok) return valueColumn
  if (!columns.some(column => column.id === valueColumn.value)) {
    return fail('invalid_summary', `summary.valueColumn column "${valueColumn.value}" does not exist`)
  }
  if (groupBy.value === valueColumn.value) {
    return fail('invalid_summary', 'summary.groupBy and summary.valueColumn must be different columns')
  }
  const title = cleanText(raw.title, 'summary_title', LIMITS.shortText, { fallback: '' })
  if (!title.ok) return title
  const unit = cleanText(raw.unit, 'summary_unit', 20, { fallback: '' })
  if (!unit.ok) return unit
  return {
    ok: true,
    value: {
      groupBy: groupBy.value,
      valueColumn: valueColumn.value,
      title: title.value,
      unit: unit.value,
    },
  }
}

/** Read a non-negative number from the start of a table cell ("90", "1.5 小时"). */
function parseLeadingNumber(text) {
  if (typeof text !== 'string') return null
  const match = /^\s*([0-9]+(?:\.[0-9]+)?)/.exec(text)
  if (!match) return null
  const value = Number(match[1])
  return Number.isFinite(value) && value > 0 ? value : null
}

function roundDistribution(value) {
  return Math.round(value * 10000) / 10000
}

/**
 * Aggregate a table's current effective rows for its `summary` config.
 * Grouped by one column, summing leading numbers from another column. Rows
 * with an empty/invalid number are ignored; empty groups become "未分类".
 */
function tableDistribution(definition, state) {
  const summary = definition.summary
  if (!summary) return null
  const rows = tableEffectiveRows(definition, state)
  const groups = new Map()
  let total = 0
  for (const row of rows) {
    const value = parseLeadingNumber(row.cells[summary.valueColumn] ?? '')
    if (value === null) continue
    const rawGroup = (row.cells[summary.groupBy] ?? '').trim()
    const group = rawGroup.length > 0 ? rawGroup : '未分类'
    groups.set(group, (groups.get(group) ?? 0) + value)
    total += value
  }
  const distribution = [...groups.entries()]
    .map(([group, value]) => ({ group, value: roundDistribution(value), share: total > 0 ? roundDistribution(value / total) : 0 }))
    .sort((a, b) => (b.value - a.value) || a.group.localeCompare(b.group, 'zh-CN'))
  return {
    title: summary.title || '分布统计',
    group_by: summary.groupBy,
    value_column: summary.valueColumn,
    unit: summary.unit || '',
    total: roundDistribution(total),
    distribution,
  }
}

function normalizeTable(raw, componentId) {
  const title = cleanText(raw.title, 'title', LIMITS.title, { fallback: '表格' })
  if (!title.ok) return title
  if (!Array.isArray(raw.columns) || raw.columns.length === 0) return fail('invalid_columns', 'columns must be a non-empty array')
  if (raw.columns.length > LIMITS.columns) return fail('invalid_columns', `columns must contain at most ${LIMITS.columns} entries`)
  const seenCols = new Set()
  const columns = []
  for (let index = 0; index < raw.columns.length; index += 1) {
    const entry = raw.columns[index]
    if (!isPlainObject(entry)) return fail('invalid_column', `columns[${index}] must be an object`)
    const id = validateId(entry.id, 'column id')
    if (!id.ok) return id
    if (seenCols.has(id.value)) return fail('duplicate_column', `duplicate column id "${id.value}"`)
    seenCols.add(id.value)
    const label = cleanText(entry.label ?? entry.title ?? entry.id, 'column_label', LIMITS.label, { required: true })
    if (!label.ok) return label
    columns.push({ id: id.value, label: label.value })
  }
  const rawRows = raw.rows === undefined ? [] : raw.rows
  if (!Array.isArray(rawRows)) return fail('invalid_rows', 'rows must be an array')
  if (rawRows.length > LIMITS.rows) return fail('invalid_rows', `rows must contain at most ${LIMITS.rows} entries`)
  const seenRows = new Set()
  const rows = []
  for (let index = 0; index < rawRows.length; index += 1) {
    const entry = rawRows[index]
    if (!isPlainObject(entry)) return fail('invalid_row', `rows[${index}] must be an object`)
    const id = validateId(entry.id, 'row id')
    if (!id.ok) return id
    if (seenRows.has(id.value)) return fail('duplicate_row', `duplicate row id "${id.value}"`)
    seenRows.add(id.value)
    const cells = {}
    const source = isPlainObject(entry.cells) ? entry.cells : {}
    for (const column of columns) {
      const cellValue = source[column.id]
      if (cellValue === undefined || cellValue === null) {
        cells[column.id] = ''
      } else if (typeof cellValue === 'string' || typeof cellValue === 'number' || typeof cellValue === 'boolean') {
        const text = cleanText(String(cellValue), 'cell', LIMITS.cellText, { fallback: '' })
        if (!text.ok) return text
        cells[column.id] = text.value
      } else {
        return fail('invalid_cell', `rows[${index}].cells.${column.id} must be a string, number or boolean`)
      }
    }
    rows.push({ id: id.value, cells })
  }
  const selectable = cleanBool(raw.selectable, 'selectable', true)
  if (!selectable.ok) return selectable
  const allowAdd = cleanBool(raw.allow_add, 'allow_add', true)
  if (!allowAdd.ok) return allowAdd
  const allowRemove = cleanBool(raw.allow_remove, 'allow_remove', true)
  if (!allowRemove.ok) return allowRemove
  const summary = normalizeTableSummary(raw.summary, columns)
  if (!summary.ok) return summary
  const addLabel = cleanText(raw.add_label, 'add_label', LIMITS.shortText, { fallback: '' })
  if (!addLabel.ok) return addLabel
  const definition = {
    protocol: PROTOCOL_VERSION_V2,
    type: 'table',
    component_id: componentId,
    title: title.value,
    columns,
    rows,
    selectable: selectable.value,
    allow_add: allowAdd.value,
    allow_remove: allowRemove.value,
  }
  if (summary.value) definition.summary = summary.value
  if (addLabel.value) definition.add_label = addLabel.value
  return { ok: true, definition }
}

function normalizeRowCells(rawCells, columns, required) {
  if (!isPlainObject(rawCells)) {
    if (!required) return { ok: true, value: Object.fromEntries(columns.map(column => [column.id, ''])) }
    return fail('invalid_cells', 'cells must be an object')
  }
  const cells = {}
  for (const column of columns) {
    const value = rawCells[column.id]
    if (value === undefined || value === null) {
      if (required) return fail('invalid_cell', `cells.${column.id} is required`)
      cells[column.id] = ''
    } else if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      const text = cleanText(String(value), 'cell', LIMITS.cellText, { fallback: '' })
      if (!text.ok) return text
      cells[column.id] = text.value
    } else {
      return fail('invalid_cell', `cells.${column.id} must be a string, number or boolean`)
    }
  }
  return { ok: true, value: cells }
}

function tableEffectiveRows(definition, state) {
  const removed = new Set(Array.isArray(state?.removedRows) ? state.removedRows : [])
  const checkedMap = isPlainObject(state?.checked) ? state.checked : {}
  const rows = []
  for (const row of definition.rows || []) {
    if (removed.has(row.id)) continue
    const cells = {}
    for (const column of definition.columns) cells[column.id] = typeof row.cells?.[column.id] === 'string' ? row.cells[column.id] : ''
    rows.push({ id: row.id, cells, checked: checkedMap[row.id] === true, custom: false })
  }
  for (const row of state?.customRows || []) {
    if (!isPlainObject(row) || typeof row.id !== 'string') continue
    if (rows.some(existing => existing.id === row.id)) continue
    const cells = {}
    for (const column of definition.columns) cells[column.id] = typeof row.cells?.[column.id] === 'string' ? row.cells[column.id] : ''
    rows.push({ id: row.id, cells, checked: checkedMap[row.id] === true, custom: true })
  }
  const sort = isPlainObject(state?.sort) && definition.columns.some(column => column.id === state.sort.columnId) ? state.sort : null
  if (sort) {
    const dir = sort.direction === 'desc' ? -1 : 1
    rows.sort((a, b) => {
      const av = a.cells[sort.columnId] ?? ''
      const bv = b.cells[sort.columnId] ?? ''
      const an = Number(av)
      const bn = Number(bv)
      if (av !== '' && bv !== '' && Number.isFinite(an) && Number.isFinite(bn)) return (an - bn) * dir
      return String(av).localeCompare(String(bv), 'zh-CN') * dir
    })
  }
  return rows
}

function tableApplyAction(definition, state, action, params) {
  const current = {
    checked: isPlainObject(state?.checked) ? { ...state.checked } : {},
    customRows: Array.isArray(state?.customRows) ? state.customRows.map(row => ({ ...row, cells: { ...row.cells } })) : [],
    removedRows: Array.isArray(state?.removedRows) ? [...state.removedRows] : [],
    sort: isPlainObject(state?.sort) ? { ...state.sort } : null,
  }
  const rows = tableEffectiveRows(definition, current)
  if (action === 'toggle_row') {
    if (!definition.selectable) return fail('not_interactive', 'this table rows are not selectable')
    const id = validateId(params.rowId, 'rowId')
    if (!id.ok) return id
    const row = rows.find(entry => entry.id === id.value)
    if (!row) return fail('unknown_row', `row "${id.value}" does not exist`)
    const next = typeof params.checked === 'boolean' ? params.checked : !row.checked
    current.checked[id.value] = next
    return { ok: true, state: current }
  }
  if (action === 'add_row') {
    if (definition.allow_add === false) return fail('not_allowed', 'this table does not allow adding rows')
    if (rows.length >= LIMITS.rows) return fail('too_many_rows', `a table holds at most ${LIMITS.rows} rows`)
    const id = pushUniqueId(rows, params, 'row')
    if (!id.ok) return id
    const cells = normalizeRowCells(params.cells, definition.columns, false)
    if (!cells.ok) return cells
    current.customRows.push({ id: id.value, cells: cells.value })
    return { ok: true, state: current }
  }
  if (action === 'remove_row') {
    if (definition.allow_remove === false) return fail('not_allowed', 'this table does not allow removing rows')
    const id = validateId(params.rowId, 'rowId')
    if (!id.ok) return id
    const row = rows.find(entry => entry.id === id.value)
    if (!row) return fail('unknown_row', `row "${id.value}" does not exist`)
    if (rows.length <= 1) return fail('last_row', 'cannot remove the last remaining row')
    if (row.custom) current.customRows = current.customRows.filter(entry => entry.id !== id.value)
    else if (!current.removedRows.includes(id.value)) current.removedRows.push(id.value)
    delete current.checked[id.value]
    return { ok: true, state: current }
  }
  if (action === 'set_sort') {
    const columnId = params.columnId
    if (columnId === null || columnId === undefined || columnId === '') {
      current.sort = null
      return { ok: true, state: current }
    }
    const id = validateId(columnId, 'columnId')
    if (!id.ok) return id
    if (!definition.columns.some(column => column.id === id.value)) return fail('unknown_column', `column "${id.value}" does not exist`)
    const direction = params.direction === 'desc' ? 'desc' : 'asc'
    current.sort = { columnId: id.value, direction }
    return { ok: true, state: current }
  }
  return fail('unsupported_action', `table does not support action "${action}"`)
}

function tableMergeState(prevDef, prevState, nextDef, preserve) {
  if (!preserve) return { checked: {}, customRows: [], removedRows: [], sort: null }
  const nextIds = new Set(nextDef.rows.map(row => row.id))
  const nextCols = new Set(nextDef.columns.map(column => column.id))
  const removedRows = (Array.isArray(prevState?.removedRows) ? prevState.removedRows : []).filter(id => nextIds.has(id))
  const removedSet = new Set(removedRows)
  const customRows = (Array.isArray(prevState?.customRows) ? prevState.customRows : [])
    .filter(row => isPlainObject(row) && typeof row.id === 'string' && !nextIds.has(row.id))
    .map(row => {
      const cells = {}
      for (const column of nextDef.columns) cells[column.id] = typeof row.cells?.[column.id] === 'string' ? row.cells[column.id] : ''
      return { id: row.id, cells }
    })
  const allowed = new Set([...nextIds].filter(id => !removedSet.has(id)))
  for (const row of customRows) allowed.add(row.id)
  const checked = {}
  for (const id of allowed) {
    if (typeof prevState?.checked?.[id] === 'boolean') checked[id] = prevState.checked[id]
  }
  const sort = isPlainObject(prevState?.sort) && nextCols.has(prevState.sort.columnId)
    ? { columnId: prevState.sort.columnId, direction: prevState.sort.direction === 'desc' ? 'desc' : 'asc' }
    : null
  return { checked, customRows, removedRows, sort }
}

function tableSummarize(definition, state) {
  const rows = tableEffectiveRows(definition, state)
  const checked = rows.filter(row => row.checked).length
  const summary = { rows: rows.length, checked, columns: definition.columns.length }
  const distribution = tableDistribution(definition, state)
  if (distribution) summary.distribution = distribution
  return summary
}

function normalizeComparison(raw, componentId) {
  const title = cleanText(raw.title, 'title', LIMITS.title, { fallback: '对比' })
  if (!title.ok) return title
  const baseItems = normalizeItemList(raw.items, { field: 'items', max: LIMITS.columns, requireText: true, textKey: 'name', maxText: LIMITS.itemText })
  if (!baseItems.ok) return baseItems
  if (baseItems.items.length < 2) return fail('invalid_items', 'comparison needs at least two items')
  const items = baseItems.items.map(entry => {
    const name = cleanText(entry.name, 'item_name', LIMITS.itemText, { required: true })
    return { id: entry.id, name: name.ok ? name.value : entry.name, subtitle: typeof entry.subtitle === 'string' ? entry.subtitle.slice(0, LIMITS.label) : '' }
  })
  if (!Array.isArray(raw.criteria) || raw.criteria.length === 0) return fail('invalid_criteria', 'criteria must be a non-empty array')
  if (raw.criteria.length > LIMITS.criteria) return fail('invalid_criteria', `criteria must contain at most ${LIMITS.criteria} entries`)
  const seen = new Set()
  const criteria = []
  for (let index = 0; index < raw.criteria.length; index += 1) {
    const entry = raw.criteria[index]
    if (!isPlainObject(entry)) return fail('invalid_criterion', `criteria[${index}] must be an object`)
    const id = validateId(entry.id, 'criterion id')
    if (!id.ok) return id
    if (seen.has(id.value)) return fail('duplicate_criterion', `duplicate criterion id "${id.value}"`)
    seen.add(id.value)
    const label = cleanText(entry.label, 'criterion_label', LIMITS.itemText, { required: true })
    if (!label.ok) return label
    const values = {}
    const source = isPlainObject(entry.values) ? entry.values : {}
    for (const item of items) {
      const cell = source[item.id]
      if (cell === undefined || cell === null) {
        values[item.id] = ''
      } else if (typeof cell === 'string' || typeof cell === 'number' || typeof cell === 'boolean') {
        const text = cleanText(String(cell), 'criterion_value', LIMITS.itemText, { fallback: '' })
        if (!text.ok) return text
        values[item.id] = text.value
      } else {
        return fail('invalid_criterion_value', `criteria[${index}].values.${item.id} must be a string, number or boolean`)
      }
    }
    criteria.push({ id: id.value, label: label.value, values })
  }
  const note = cleanText(raw.note, 'note', LIMITS.text, { fallback: '', multiline: true })
  if (!note.ok) return note
  return {
    ok: true,
    definition: {
      protocol: PROTOCOL_VERSION_V2,
      type: 'comparison',
      component_id: componentId,
      title: title.value,
      items,
      criteria,
      note: note.value,
    },
  }
}

function comparisonApplyAction(definition, state, action, params) {
  if (action !== 'pick') return fail('unsupported_action', `comparison does not support action "${action}"`)
  const id = validateId(params.itemId, 'itemId')
  if (!id.ok) return id
  if (!definition.items.some(item => item.id === id.value)) return fail('unknown_item', `item "${id.value}" does not exist`)
  if (params.criterionId !== undefined && params.criterionId !== null && params.criterionId !== '') {
    const criterionId = validateId(params.criterionId, 'criterionId')
    if (!criterionId.ok) return criterionId
    if (!definition.criteria.some(criterion => criterion.id === criterionId.value)) {
      return fail('unknown_criterion', `criterion "${criterionId.value}" does not exist`)
    }
    const picks = isPlainObject(state?.picks) ? { ...state.picks } : {}
    const prev = picks[criterionId.value]
    if (typeof params.selected === 'boolean') {
      if (params.selected) picks[criterionId.value] = id.value
      else if (prev === id.value) delete picks[criterionId.value]
    } else if (prev === id.value) {
      delete picks[criterionId.value]
    } else {
      picks[criterionId.value] = id.value
    }
    return { ok: true, state: { preferred: typeof state?.preferred === 'string' ? state.preferred : '', picks } }
  }
  const preferred = typeof state?.preferred === 'string' ? state.preferred : ''
  let next
  if (typeof params.selected === 'boolean') next = params.selected ? id.value : (preferred === id.value ? '' : preferred)
  else next = preferred === id.value ? '' : id.value
  return { ok: true, state: { preferred: next, picks: isPlainObject(state?.picks) ? { ...state.picks } : {} } }
}

function comparisonMergeState(_prevDef, prevState, nextDef, preserve) {
  if (!preserve) return { preferred: '', picks: {} }
  const itemIds = new Set(nextDef.items.map(item => item.id))
  const criterionIds = new Set(nextDef.criteria.map(criterion => criterion.id))
  const picks = {}
  if (isPlainObject(prevState?.picks)) {
    for (const [criterionId, itemId] of Object.entries(prevState.picks)) {
      if (criterionIds.has(criterionId) && itemIds.has(itemId)) picks[criterionId] = itemId
    }
  }
  const preferred = typeof prevState?.preferred === 'string' && itemIds.has(prevState.preferred) ? prevState.preferred : ''
  return { preferred, picks }
}

function comparisonSummarize(definition, state) {
  const itemIds = new Set(definition.items.map(item => item.id))
  const picks = {}
  for (const criterion of definition.criteria) {
    const picked = state?.picks?.[criterion.id]
    if (itemIds.has(picked)) picks[criterion.id] = picked
  }
  return { preferred: itemIds.has(state?.preferred) ? state.preferred : '', picks }
}

function normalizeTimeline(raw, componentId) {
  const title = cleanText(raw.title, 'title', LIMITS.title, { fallback: '时间线' })
  if (!title.ok) return title
  if (!Array.isArray(raw.events) || raw.events.length === 0) return fail('invalid_events', 'events must be a non-empty array')
  if (raw.events.length > LIMITS.events) return fail('invalid_events', `events must contain at most ${LIMITS.events} entries`)
  const seen = new Set()
  const events = []
  for (let index = 0; index < raw.events.length; index += 1) {
    const entry = raw.events[index]
    if (!isPlainObject(entry)) return fail('invalid_event', `events[${index}] must be an object`)
    const id = validateId(entry.id, 'event id')
    if (!id.ok) return id
    if (seen.has(id.value)) return fail('duplicate_event', `duplicate event id "${id.value}"`)
    seen.add(id.value)
    const time = cleanText(entry.time, 'event_time', LIMITS.timeText, { required: true })
    if (!time.ok) return time
    const eventTitle = cleanText(entry.title, 'event_title', LIMITS.itemText, { required: true })
    if (!eventTitle.ok) return eventTitle
    const text = cleanText(entry.text ?? entry.description, 'event_text', LIMITS.text, { fallback: '', multiline: true })
    if (!text.ok) return text
    if (entry.done !== undefined && typeof entry.done !== 'boolean') return fail('invalid_done', `events[${index}].done must be a boolean`)
    events.push({ id: id.value, time: time.value, title: eventTitle.value, text: text.value, done: entry.done === true })
  }
  const allowAdd = cleanBool(raw.allow_add, 'allow_add', true)
  if (!allowAdd.ok) return allowAdd
  const allowRemove = cleanBool(raw.allow_remove, 'allow_remove', true)
  if (!allowRemove.ok) return allowRemove
  return {
    ok: true,
    definition: {
      protocol: PROTOCOL_VERSION_V2,
      type: 'timeline',
      component_id: componentId,
      title: title.value,
      events,
      allow_add: allowAdd.value,
      allow_remove: allowRemove.value,
    },
  }
}

function timelineEffectiveEvents(definition, state) {
  const doneMap = isPlainObject(state?.done) ? state.done : {}
  const removed = new Set(Array.isArray(state?.removedEvents) ? state.removedEvents : [])
  const events = []
  for (const event of definition.events || []) {
    if (removed.has(event.id)) continue
    events.push({ id: event.id, time: event.time, title: event.title, text: event.text || '', done: typeof doneMap[event.id] === 'boolean' ? doneMap[event.id] : event.done === true, custom: false })
  }
  for (const event of state?.customEvents || []) {
    if (!isPlainObject(event) || typeof event.id !== 'string' || typeof event.title !== 'string') continue
    if (events.some(existing => existing.id === event.id)) continue
    events.push({
      id: event.id,
      time: typeof event.time === 'string' ? event.time : '',
      title: event.title,
      text: typeof event.text === 'string' ? event.text : '',
      done: typeof doneMap[event.id] === 'boolean' ? doneMap[event.id] : event.done === true,
      custom: true,
    })
  }
  return events
}

function timelineApplyAction(definition, state, action, params) {
  const current = {
    done: isPlainObject(state?.done) ? { ...state.done } : {},
    customEvents: Array.isArray(state?.customEvents) ? state.customEvents.map(event => ({ ...event })) : [],
    removedEvents: Array.isArray(state?.removedEvents) ? [...state.removedEvents] : [],
  }
  const events = timelineEffectiveEvents(definition, current)
  if (action === 'toggle') {
    const id = validateId(params.eventId, 'eventId')
    if (!id.ok) return id
    const event = events.find(entry => entry.id === id.value)
    if (!event) return fail('unknown_event', `event "${id.value}" does not exist`)
    current.done[id.value] = typeof params.done === 'boolean' ? params.done : !event.done
    return { ok: true, state: current }
  }
  if (action === 'add_event') {
    if (definition.allow_add === false) return fail('not_allowed', 'this timeline does not allow adding events')
    if (events.length >= LIMITS.events) return fail('too_many_events', `a timeline holds at most ${LIMITS.events} events`)
    const id = pushUniqueId(events, params, 'event')
    if (!id.ok) return id
    const time = cleanText(params.time, 'event_time', LIMITS.timeText, { required: true })
    if (!time.ok) return time
    const title = cleanText(params.title, 'event_title', LIMITS.itemText, { required: true })
    if (!title.ok) return title
    const text = cleanText(params.text, 'event_text', LIMITS.text, { fallback: '', multiline: true })
    if (!text.ok) return text
    current.customEvents.push({ id: id.value, time: time.value, title: title.value, text: text.value, done: false })
    return { ok: true, state: current }
  }
  if (action === 'remove_event') {
    if (definition.allow_remove === false) return fail('not_allowed', 'this timeline does not allow removing events')
    const id = validateId(params.eventId, 'eventId')
    if (!id.ok) return id
    const event = events.find(entry => entry.id === id.value)
    if (!event) return fail('unknown_event', `event "${id.value}" does not exist`)
    if (events.length <= 1) return fail('last_event', 'cannot remove the last remaining event')
    if (event.custom) current.customEvents = current.customEvents.filter(entry => entry.id !== id.value)
    else if (!current.removedEvents.includes(id.value)) current.removedEvents.push(id.value)
    delete current.done[id.value]
    return { ok: true, state: current }
  }
  return fail('unsupported_action', `timeline does not support action "${action}"`)
}

function timelineMergeState(prevDef, prevState, nextDef, preserve) {
  if (!preserve) return { done: {}, customEvents: [], removedEvents: [] }
  const nextIds = new Set(nextDef.events.map(event => event.id))
  const removedEvents = (Array.isArray(prevState?.removedEvents) ? prevState.removedEvents : []).filter(id => nextIds.has(id))
  const removedSet = new Set(removedEvents)
  const customEvents = (Array.isArray(prevState?.customEvents) ? prevState.customEvents : [])
    .filter(event => isPlainObject(event) && typeof event.id === 'string' && typeof event.title === 'string' && !nextIds.has(event.id))
    .map(event => ({
      id: event.id,
      time: typeof event.time === 'string' ? event.time : '',
      title: event.title,
      text: typeof event.text === 'string' ? event.text : '',
      done: event.done === true,
    }))
  const allowed = new Set()
  for (const event of nextDef.events) if (!removedSet.has(event.id)) allowed.add(event.id)
  for (const event of customEvents) allowed.add(event.id)
  const done = {}
  for (const event of nextDef.events) {
    if (removedSet.has(event.id)) continue
    done[event.id] = typeof prevState?.done?.[event.id] === 'boolean' ? prevState.done[event.id] : event.done === true
  }
  for (const event of customEvents) done[event.id] = prevState?.done?.[event.id] === true
  return { done, customEvents, removedEvents }
}

function timelineSummarize(definition, state) {
  const events = timelineEffectiveEvents(definition, state)
  const total = events.length
  const done = events.filter(event => event.done).length
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) }
}

const FIELD_TYPES = Object.freeze(['text', 'textarea', 'select', 'number', 'date', 'checkbox'])

function normalizeForm(raw, componentId) {
  const title = cleanText(raw.title, 'title', LIMITS.title, { fallback: '表单' })
  if (!title.ok) return title
  const description = cleanText(raw.description, 'description', LIMITS.text, { fallback: '', multiline: true })
  if (!description.ok) return description
  if (!Array.isArray(raw.fields) || raw.fields.length === 0) return fail('invalid_fields', 'fields must be a non-empty array')
  if (raw.fields.length > LIMITS.fields) return fail('invalid_fields', `fields must contain at most ${LIMITS.fields} entries`)
  const seen = new Set()
  const fields = []
  for (let index = 0; index < raw.fields.length; index += 1) {
    const entry = raw.fields[index]
    if (!isPlainObject(entry)) return fail('invalid_field', `fields[${index}] must be an object`)
    const id = validateId(entry.id, 'field id')
    if (!id.ok) return id
    if (seen.has(id.value)) return fail('duplicate_field', `duplicate field id "${id.value}"`)
    seen.add(id.value)
    const label = cleanText(entry.label ?? entry.title ?? entry.id, 'field_label', LIMITS.label, { required: true })
    if (!label.ok) return label
    const type = entry.type === undefined ? 'text' : entry.type
    if (!FIELD_TYPES.includes(type)) return fail('invalid_field_type', `unsupported field type "${String(type)}"`)
    const placeholder = cleanText(entry.placeholder, 'placeholder', LIMITS.label, { fallback: '' })
    if (!placeholder.ok) return placeholder
    const required = cleanBool(entry.required, 'required', false)
    if (!required.ok) return required
    let options = []
    if (type === 'select') {
      if (!Array.isArray(entry.options) || entry.options.length === 0) return fail('invalid_field_options', `fields[${index}].options must be a non-empty array`)
      if (entry.options.length > LIMITS.options) return fail('invalid_field_options', `fields[${index}] has too many options`)
      const seenOptions = new Set()
      for (let optionIndex = 0; optionIndex < entry.options.length; optionIndex += 1) {
        const option = entry.options[optionIndex]
        let value
        let optionLabel
        if (typeof option === 'string') {
          value = option
          optionLabel = option
        } else if (isPlainObject(option)) {
          value = option.value ?? option.id ?? option.label
          optionLabel = option.label ?? option.value ?? option.id
        } else {
          return fail('invalid_field_option', `fields[${index}].options[${optionIndex}] is invalid`)
        }
        const v = cleanText(String(value ?? ''), 'option_value', LIMITS.label, { required: true })
        if (!v.ok) return v
        const l = cleanText(String(optionLabel ?? v.value), 'option_label', LIMITS.label, { required: true })
        if (!l.ok) return l
        if (seenOptions.has(v.value)) return fail('duplicate_field_option', `duplicate option value "${v.value}"`)
        seenOptions.add(v.value)
        options.push({ value: v.value, label: l.value })
      }
    }
    const field = { id: id.value, label: label.value, type, placeholder: placeholder.value, required: required.value }
    if (type === 'select') field.options = options
    if (type === 'number') {
      for (const key of ['min', 'max', 'step']) {
        if (entry[key] !== undefined) {
          const num = finiteNumber(entry[key], `field_${key}`)
          if (!num.ok) return num
          if (key === 'step' && num.value <= 0) return fail('invalid_field_step', 'step must be positive')
          field[key] = num.value
        }
      }
      if (field.min !== undefined && field.max !== undefined && field.min > field.max) return fail('invalid_field_range', 'min must not exceed max')
    }
    if (type === 'textarea') {
      const maxLength = entry.maxLength
      if (maxLength !== undefined) {
        if (typeof maxLength !== 'number' || !Number.isInteger(maxLength) || maxLength < 1 || maxLength > LIMITS.longText) {
          return fail('invalid_field_max_length', 'maxLength must be an integer between 1 and 4000')
        }
        field.maxLength = maxLength
      }
    }
    fields.push(field)
  }
  const submitLabel = cleanText(raw.submit_label ?? raw.submitLabel, 'submit_label', LIMITS.shortText, { fallback: '提交' })
  if (!submitLabel.ok) return submitLabel
  return {
    ok: true,
    definition: {
      protocol: PROTOCOL_VERSION_V2,
      type: 'form',
      component_id: componentId,
      title: title.value,
      description: description.value,
      fields,
      submit_label: submitLabel.value,
    },
  }
}

function coerceFieldValue(field, value) {
  if (field.type === 'checkbox') {
    if (typeof value !== 'boolean') return fail('invalid_value', `field "${field.id}" must be a boolean`)
    return { ok: true, value }
  }
  if (field.type === 'number') {
    if (value === '' || value === null || value === undefined) return { ok: true, value: null }
    const num = typeof value === 'number' ? value : (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : NaN)
    if (!Number.isFinite(num) || Math.abs(num) > LIMITS.value) return fail('invalid_value', `field "${field.id}" must be a number`)
    return { ok: true, value: num }
  }
  if (field.type === 'date') {
    if (value === '' || value === null || value === undefined) return { ok: true, value: '' }
    if (!validDateString(value)) return fail('invalid_value', `field "${field.id}" must be a YYYY-MM-DD date`)
    return { ok: true, value }
  }
  if (field.type === 'select') {
    if (value === '' || value === null || value === undefined) return { ok: true, value: '' }
    if (typeof value !== 'string' || !field.options.some(option => option.value === value)) {
      return fail('invalid_value', `field "${field.id}" is not one of the options`)
    }
    return { ok: true, value }
  }
  const max = field.type === 'textarea' ? Math.min(field.maxLength ?? LIMITS.longText, LIMITS.longText) : LIMITS.text
  const text = cleanText(value, 'value', max, { fallback: '', multiline: field.type === 'textarea' })
  if (!text.ok) return text
  return { ok: true, value: text.value }
}

function normalizeFieldValues(definition, rawValues, strict) {
  const source = isPlainObject(rawValues) ? rawValues : {}
  const values = {}
  for (const field of definition.fields) {
    if (!Object.prototype.hasOwnProperty.call(source, field.id)) continue
    const coerced = coerceFieldValue(field, source[field.id])
    if (!coerced.ok) {
      if (strict) return coerced
      continue
    }
    values[field.id] = coerced.value
  }
  return { ok: true, values }
}

function formApplyAction(definition, state, action, params) {
  const currentValues = isPlainObject(state?.values) ? { ...state.values } : {}
  if (action === 'set_field') {
    const fieldId = validateId(params.fieldId, 'fieldId')
    if (!fieldId.ok) return fieldId
    const field = definition.fields.find(entry => entry.id === fieldId.value)
    if (!field) return fail('unknown_field', `field "${fieldId.value}" does not exist`)
    const coerced = coerceFieldValue(field, params.value)
    if (!coerced.ok) return coerced
    currentValues[field.id] = coerced.value
    return { ok: true, state: { values: currentValues, submitted: false } }
  }
  if (action === 'reset') {
    return { ok: true, state: { values: {}, submitted: false } }
  }
  if (action === 'submit') {
    const values = {}
    for (const field of definition.fields) {
      const raw = Object.prototype.hasOwnProperty.call(currentValues, field.id) ? currentValues[field.id] : undefined
      if (raw === undefined || raw === null || raw === '') {
        if (field.required) {
          if (field.type === 'checkbox') {
            values[field.id] = false
            return fail('validation_failed', `"${field.label}" must be checked`)
          }
          return fail('validation_failed', `"${field.label}" is required`)
        }
        values[field.id] = field.type === 'checkbox' ? false : (field.type === 'number' ? null : '')
        continue
      }
      const coerced = coerceFieldValue(field, raw)
      if (!coerced.ok) return coerced
      if (field.type === 'number' && coerced.value !== null) {
        if (field.min !== undefined && coerced.value < field.min) return fail('validation_failed', `"${field.label}" must be >= ${field.min}`)
        if (field.max !== undefined && coerced.value > field.max) return fail('validation_failed', `"${field.label}" must be <= ${field.max}`)
      }
      values[field.id] = coerced.value
    }
    return { ok: true, state: { values, submitted: true } }
  }
  return fail('unsupported_action', `form does not support action "${action}"`)
}

function formMergeState(prevDef, prevState, nextDef, preserve) {
  if (!preserve) return { values: {}, submitted: false }
  const filtered = normalizeFieldValues(nextDef, prevState?.values, false)
  return { values: filtered.ok ? filtered.values : {}, submitted: false }
}

function formSummarize(definition, state) {
  const values = isPlainObject(state?.values) ? state.values : {}
  let filled = 0
  for (const field of definition.fields) {
    const value = values[field.id]
    if (value === true || (typeof value === 'string' && value.length > 0) || (typeof value === 'number' && Number.isFinite(value))) filled += 1
  }
  return { filled, total: definition.fields.length, submitted: state?.submitted === true }
}

function normalizeFlashcard(raw, componentId) {
  const title = cleanText(raw.title, 'title', LIMITS.title, { fallback: '记忆卡片' })
  if (!title.ok) return title
  if (!Array.isArray(raw.cards) || raw.cards.length === 0) return fail('invalid_cards', 'cards must be a non-empty array')
  if (raw.cards.length > LIMITS.cards) return fail('invalid_cards', `cards must contain at most ${LIMITS.cards} entries`)
  const seen = new Set()
  const cards = []
  for (let index = 0; index < raw.cards.length; index += 1) {
    const entry = raw.cards[index]
    if (!isPlainObject(entry)) return fail('invalid_card', `cards[${index}] must be an object`)
    const id = validateId(entry.id, 'card id')
    if (!id.ok) return id
    if (seen.has(id.value)) return fail('duplicate_card', `duplicate card id "${id.value}"`)
    seen.add(id.value)
    const front = cleanText(entry.front, 'card_front', LIMITS.text, { required: true, multiline: true })
    if (!front.ok) return front
    const back = cleanText(entry.back, 'card_back', LIMITS.text, { required: true, multiline: true })
    if (!back.ok) return back
    const hint = cleanText(entry.hint, 'card_hint', LIMITS.label, { fallback: '' })
    if (!hint.ok) return hint
    cards.push({ id: id.value, front: front.value, back: back.value, hint: hint.value })
  }
  return {
    ok: true,
    definition: {
      protocol: PROTOCOL_VERSION_V2,
      type: 'flashcard',
      component_id: componentId,
      title: title.value,
      cards,
    },
  }
}

function flashcardApplyAction(definition, state, action, params) {
  const total = definition.cards.length
  const current = {
    index: typeof state?.index === 'number' && Number.isInteger(state.index) ? clamp(state.index, 0, total - 1) : 0,
    flipped: isPlainObject(state?.flipped) ? { ...state.flipped } : {},
    known: isPlainObject(state?.known) ? { ...state.known } : {},
  }
  if (action === 'flip') {
    const cardId = params.cardId ?? definition.cards[current.index].id
    const id = validateId(cardId, 'cardId')
    if (!id.ok) return id
    if (!definition.cards.some(card => card.id === id.value)) return fail('unknown_card', `card "${id.value}" does not exist`)
    current.flipped[id.value] = !current.flipped[id.value]
    return { ok: true, state: current }
  }
  if (action === 'next' || action === 'prev') {
    const delta = params.step === undefined ? 1 : params.step
    if (typeof delta !== 'number' || !Number.isInteger(delta) || Math.abs(delta) > 1000) return fail('invalid_step', 'step must be an integer')
    const base = current.index
    const dir = action === 'next' ? 1 : -1
    current.index = ((base + dir * delta) % total + total) % total
    return { ok: true, state: current }
  }
  if (action === 'go') {
    if (typeof params.index !== 'number' || !Number.isInteger(params.index) || params.index < 0 || params.index >= total) {
      return fail('invalid_index', 'index is out of range')
    }
    current.index = params.index
    return { ok: true, state: current }
  }
  if (action === 'set_known') {
    const id = validateId(params.cardId, 'cardId')
    if (!id.ok) return id
    if (!definition.cards.some(card => card.id === id.value)) return fail('unknown_card', `card "${id.value}" does not exist`)
    const want = typeof params.known === 'boolean' ? params.known : !current.known[id.value]
    current.known[id.value] = want
    return { ok: true, state: current }
  }
  return fail('unsupported_action', `flashcard does not support action "${action}"`)
}

function flashcardMergeState(_prevDef, prevState, nextDef, preserve) {
  const total = nextDef.cards.length
  if (!preserve) return { index: 0, flipped: {}, known: {} }
  const ids = new Set(nextDef.cards.map(card => card.id))
  const flipped = {}
  const known = {}
  for (const id of ids) {
    if (prevState?.flipped?.[id] === true) flipped[id] = true
    if (prevState?.known?.[id] === true) known[id] = true
  }
  const index = typeof prevState?.index === 'number' && Number.isInteger(prevState.index) ? clamp(prevState.index, 0, total - 1) : 0
  return { index, flipped, known }
}

function flashcardSummarize(definition, state) {
  const total = definition.cards.length
  const known = definition.cards.filter(card => state?.known?.[card.id] === true).length
  const index = typeof state?.index === 'number' && Number.isInteger(state.index) ? clamp(state.index, 0, total - 1) : 0
  return { known, total, index, current_card_id: definition.cards[index]?.id }
}

function normalizeCalendar(raw, componentId) {
  const title = cleanText(raw.title, 'title', LIMITS.title, { fallback: '日历' })
  if (!title.ok) return title
  const month = cleanText(raw.month, 'month', 7, { required: true })
  if (!month.ok) return month
  if (!validMonthString(month.value)) return fail('invalid_month', 'month must be YYYY-MM')
  const rawEvents = raw.events === undefined ? [] : raw.events
  if (!Array.isArray(rawEvents)) return fail('invalid_events', 'events must be an array')
  if (rawEvents.length > LIMITS.events) return fail('invalid_events', `events must contain at most ${LIMITS.events} entries`)
  const seen = new Set()
  const events = []
  for (let index = 0; index < rawEvents.length; index += 1) {
    const entry = rawEvents[index]
    if (!isPlainObject(entry)) return fail('invalid_event', `events[${index}] must be an object`)
    const id = validateId(entry.id, 'event id')
    if (!id.ok) return id
    if (seen.has(id.value)) return fail('duplicate_event', `duplicate event id "${id.value}"`)
    seen.add(id.value)
    const date = cleanText(entry.date, 'event_date', 10, { required: true })
    if (!date.ok) return date
    if (!validDateString(date.value)) return fail('invalid_date', `events[${index}].date must be YYYY-MM-DD`)
    const eventTitle = cleanText(entry.title, 'event_title', LIMITS.itemText, { required: true })
    if (!eventTitle.ok) return eventTitle
    events.push({ id: id.value, date: date.value, title: eventTitle.value })
  }
  const allowAdd = cleanBool(raw.allow_add, 'allow_add', true)
  if (!allowAdd.ok) return allowAdd
  const allowRemove = cleanBool(raw.allow_remove, 'allow_remove', true)
  if (!allowRemove.ok) return allowRemove
  return {
    ok: true,
    definition: {
      protocol: PROTOCOL_VERSION_V2,
      type: 'calendar',
      component_id: componentId,
      title: title.value,
      month: month.value,
      events,
      allow_add: allowAdd.value,
      allow_remove: allowRemove.value,
    },
  }
}

function calendarEffectiveEvents(definition, state) {
  const removed = new Set(Array.isArray(state?.removedEvents) ? state.removedEvents : [])
  const events = []
  for (const event of definition.events || []) {
    if (removed.has(event.id)) continue
    events.push({ id: event.id, date: event.date, title: event.title, custom: false })
  }
  for (const event of state?.customEvents || []) {
    if (!isPlainObject(event) || typeof event.id !== 'string' || typeof event.date !== 'string' || typeof event.title !== 'string') continue
    if (events.some(existing => existing.id === event.id)) continue
    events.push({ id: event.id, date: event.date, title: event.title, custom: true })
  }
  events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return events
}

function calendarApplyAction(definition, state, action, params) {
  const current = {
    selected: Array.isArray(state?.selected) ? [...state.selected] : [],
    customEvents: Array.isArray(state?.customEvents) ? state.customEvents.map(event => ({ ...event })) : [],
    removedEvents: Array.isArray(state?.removedEvents) ? [...state.removedEvents] : [],
  }
  const events = calendarEffectiveEvents(definition, current)
  if (action === 'toggle_date') {
    const date = cleanText(params.date, 'date', 10, { required: true })
    if (!date.ok) return date
    if (!validDateString(date.value)) return fail('invalid_date', 'date must be YYYY-MM-DD')
    if (current.selected.includes(date.value)) current.selected = current.selected.filter(value => value !== date.value)
    else current.selected.push(date.value)
    current.selected.sort()
    return { ok: true, state: current }
  }
  if (action === 'add_event') {
    if (definition.allow_add === false) return fail('not_allowed', 'this calendar does not allow adding events')
    if (events.length >= LIMITS.events) return fail('too_many_events', `a calendar holds at most ${LIMITS.events} events`)
    const id = pushUniqueId(events, params, 'event')
    if (!id.ok) return id
    const date = cleanText(params.date, 'event_date', 10, { required: true })
    if (!date.ok) return date
    if (!validDateString(date.value)) return fail('invalid_date', 'date must be YYYY-MM-DD')
    const title = cleanText(params.title, 'event_title', LIMITS.itemText, { required: true })
    if (!title.ok) return title
    current.customEvents.push({ id: id.value, date: date.value, title: title.value })
    return { ok: true, state: current }
  }
  if (action === 'remove_event') {
    if (definition.allow_remove === false) return fail('not_allowed', 'this calendar does not allow removing events')
    const id = validateId(params.eventId, 'eventId')
    if (!id.ok) return id
    const event = events.find(entry => entry.id === id.value)
    if (!event) return fail('unknown_event', `event "${id.value}" does not exist`)
    if (event.custom) current.customEvents = current.customEvents.filter(entry => entry.id !== id.value)
    else if (!current.removedEvents.includes(id.value)) current.removedEvents.push(id.value)
    return { ok: true, state: current }
  }
  return fail('unsupported_action', `calendar does not support action "${action}"`)
}

function calendarMergeState(prevDef, prevState, nextDef, preserve) {
  if (!preserve) return { selected: [], customEvents: [], removedEvents: [] }
  const nextIds = new Set(nextDef.events.map(event => event.id))
  const removedEvents = (Array.isArray(prevState?.removedEvents) ? prevState.removedEvents : []).filter(id => nextIds.has(id))
  const customEvents = (Array.isArray(prevState?.customEvents) ? prevState.customEvents : [])
    .filter(event => isPlainObject(event) && typeof event.id === 'string' && !nextIds.has(event.id) && validDateString(event.date) && typeof event.title === 'string')
    .map(event => ({ id: event.id, date: event.date, title: event.title.slice(0, LIMITS.itemText) }))
  const selected = (Array.isArray(prevState?.selected) ? prevState.selected : []).filter(date => validDateString(date))
  return { selected, customEvents, removedEvents }
}

function calendarSummarize(definition, state) {
  const events = calendarEffectiveEvents(definition, state)
  const selected = Array.isArray(state?.selected) ? state.selected.filter(date => validDateString(date)) : []
  return { month: definition.month, events: events.length, selected: selected.length }
}

function normalizeCounter(raw, componentId) {
  const title = cleanText(raw.title, 'title', LIMITS.title, { fallback: '计数器' })
  if (!title.ok) return title
  const initialResult = raw.initial === undefined ? (raw.value === undefined ? { ok: true, value: 0 } : finiteNumber(raw.value, 'initial')) : finiteNumber(raw.initial, 'initial')
  if (!initialResult.ok) return initialResult
  let min
  let max
  if (raw.min !== undefined) {
    const r = finiteNumber(raw.min, 'min')
    if (!r.ok) return r
    min = r.value
  }
  if (raw.max !== undefined) {
    const r = finiteNumber(raw.max, 'max')
    if (!r.ok) return r
    max = r.value
  }
  if (min !== undefined && max !== undefined && min > max) return fail('invalid_range', 'min must not exceed max')
  let step = 1
  if (raw.step !== undefined) {
    const r = finiteNumber(raw.step, 'step')
    if (!r.ok) return r
    if (r.value <= 0) return fail('invalid_step', 'step must be positive')
    step = r.value
  }
  const unit = cleanText(raw.unit, 'unit', 24, { fallback: '' })
  if (!unit.ok) return unit
  let initial = initialResult.value
  if (min !== undefined) initial = Math.max(min, initial)
  if (max !== undefined) initial = Math.min(max, initial)
  const definition = {
    protocol: PROTOCOL_VERSION_V2,
    type: 'counter',
    component_id: componentId,
    title: title.value,
    initial,
    step,
    unit: unit.value,
  }
  if (min !== undefined) definition.min = min
  if (max !== undefined) definition.max = max
  return { ok: true, definition }
}

function counterClamp(definition, value) {
  let next = value
  if (definition.min !== undefined) next = Math.max(definition.min, next)
  if (definition.max !== undefined) next = Math.min(definition.max, next)
  return next
}

function counterValue(definition, state) {
  const raw = isPlainObject(state) && typeof state.value === 'number' && Number.isFinite(state.value) ? state.value : definition.initial
  return counterClamp(definition, raw)
}

function counterApplyAction(definition, state, action, params) {
  const current = counterValue(definition, state)
  if (action === 'increment') return { ok: true, state: { value: counterClamp(definition, current + definition.step) } }
  if (action === 'decrement') return { ok: true, state: { value: counterClamp(definition, current - definition.step) } }
  if (action === 'set') {
    const next = finiteNumber(params.value, 'value')
    if (!next.ok) return next
    return { ok: true, state: { value: counterClamp(definition, next.value) } }
  }
  if (action === 'reset') return { ok: true, state: { value: definition.initial } }
  return fail('unsupported_action', `counter does not support action "${action}"`)
}

function counterMergeState(_prevDef, prevState, nextDef, preserve) {
  if (!preserve) return { value: nextDef.initial }
  const prevValue = typeof prevState?.value === 'number' && Number.isFinite(prevState.value) ? prevState.value : nextDef.initial
  return { value: counterClamp(nextDef, prevValue) }
}

function counterSummarize(definition, state) {
  return { value: counterValue(definition, state), step: definition.step, unit: definition.unit }
}

function normalizeTabs(raw, componentId) {
  const title = cleanText(raw.title, 'title', LIMITS.title, { fallback: '' })
  if (!title.ok) return title
  if (!Array.isArray(raw.tabs) || raw.tabs.length === 0) return fail('invalid_tabs', 'tabs must be a non-empty array')
  if (raw.tabs.length > LIMITS.tabs) return fail('invalid_tabs', `tabs must contain at most ${LIMITS.tabs} entries`)
  const seen = new Set()
  const tabs = []
  for (let index = 0; index < raw.tabs.length; index += 1) {
    const entry = raw.tabs[index]
    if (!isPlainObject(entry)) return fail('invalid_tab', `tabs[${index}] must be an object`)
    const id = validateId(entry.id, 'tab id')
    if (!id.ok) return id
    if (seen.has(id.value)) return fail('duplicate_tab', `duplicate tab id "${id.value}"`)
    seen.add(id.value)
    const label = cleanText(entry.label ?? entry.title, 'tab_label', LIMITS.label, { required: true })
    if (!label.ok) return label
    const content = cleanText(entry.content, 'tab_content', LIMITS.longText, { fallback: '', multiline: true })
    if (!content.ok) return content
    tabs.push({ id: id.value, label: label.value, content: content.value })
  }
  return {
    ok: true,
    definition: {
      protocol: PROTOCOL_VERSION_V2,
      type: 'tabs',
      component_id: componentId,
      title: title.value,
      tabs,
    },
  }
}

function tabsApplyAction(definition, state, action, params) {
  if (action !== 'select_tab') return fail('unsupported_action', `tabs does not support action "${action}"`)
  const id = validateId(params.tabId, 'tabId')
  if (!id.ok) return id
  if (!definition.tabs.some(tab => tab.id === id.value)) return fail('unknown_tab', `tab "${id.value}" does not exist`)
  return { ok: true, state: { active: id.value } }
}

function tabsMergeState(_prevDef, prevState, nextDef, preserve) {
  if (preserve && typeof prevState?.active === 'string' && nextDef.tabs.some(tab => tab.id === prevState.active)) {
    return { active: prevState.active }
  }
  return { active: nextDef.tabs[0].id }
}

function tabsSummarize(definition, state) {
  const active = typeof state?.active === 'string' && definition.tabs.some(tab => tab.id === state.active) ? state.active : definition.tabs[0]?.id
  return { active, total: definition.tabs.length }
}

function normalizeAccordion(raw, componentId) {
  const title = cleanText(raw.title, 'title', LIMITS.title, { fallback: '' })
  if (!title.ok) return title
  if (!Array.isArray(raw.sections) || raw.sections.length === 0) return fail('invalid_sections', 'sections must be a non-empty array')
  if (raw.sections.length > LIMITS.sections) return fail('invalid_sections', `sections must contain at most ${LIMITS.sections} entries`)
  const seen = new Set()
  const sections = []
  for (let index = 0; index < raw.sections.length; index += 1) {
    const entry = raw.sections[index]
    if (!isPlainObject(entry)) return fail('invalid_section', `sections[${index}] must be an object`)
    const id = validateId(entry.id, 'section id')
    if (!id.ok) return id
    if (seen.has(id.value)) return fail('duplicate_section', `duplicate section id "${id.value}"`)
    seen.add(id.value)
    const sectionTitle = cleanText(entry.title ?? entry.label, 'section_title', LIMITS.itemText, { required: true })
    if (!sectionTitle.ok) return sectionTitle
    const content = cleanText(entry.content, 'section_content', LIMITS.longText, { fallback: '', multiline: true })
    if (!content.ok) return content
    if (entry.open !== undefined && typeof entry.open !== 'boolean') return fail('invalid_open', `sections[${index}].open must be a boolean`)
    sections.push({ id: id.value, title: sectionTitle.value, content: content.value, open: entry.open === true })
  }
  const multiple = cleanBool(raw.multiple, 'multiple', true)
  if (!multiple.ok) return multiple
  return {
    ok: true,
    definition: {
      protocol: PROTOCOL_VERSION_V2,
      type: 'accordion',
      component_id: componentId,
      title: title.value,
      sections,
      multiple: multiple.value,
    },
  }
}

function accordionEffectiveOpen(definition, state) {
  const openMap = isPlainObject(state?.open) ? state.open : {}
  const open = {}
  for (const section of definition.sections) {
    open[section.id] = typeof openMap[section.id] === 'boolean' ? openMap[section.id] : section.open === true
  }
  return open
}

function accordionApplyAction(definition, state, action, params) {
  if (action !== 'toggle') return fail('unsupported_action', `accordion does not support action "${action}"`)
  const id = validateId(params.sectionId, 'sectionId')
  if (!id.ok) return id
  const section = definition.sections.find(entry => entry.id === id.value)
  if (!section) return fail('unknown_section', `section "${id.value}" does not exist`)
  const open = accordionEffectiveOpen(definition, state)
  const want = typeof params.open === 'boolean' ? params.open : !open[id.value]
  if (definition.multiple) {
    open[id.value] = want
  } else if (want) {
    for (const key of Object.keys(open)) open[key] = key === id.value
  } else {
    open[id.value] = false
  }
  return { ok: true, state: { open } }
}

function accordionMergeState(_prevDef, prevState, nextDef, preserve) {
  if (!preserve) return { open: Object.fromEntries(nextDef.sections.map(section => [section.id, section.open === true])) }
  const open = {}
  for (const section of nextDef.sections) {
    if (typeof prevState?.open?.[section.id] === 'boolean') open[section.id] = prevState.open[section.id]
    else open[section.id] = section.open === true
  }
  if (!nextDef.multiple) {
    const firstOpen = nextDef.sections.find(section => open[section.id] === true)
    for (const section of nextDef.sections) open[section.id] = section.id === firstOpen?.id
  }
  return { open }
}

function accordionSummarize(definition, state) {
  const open = accordionEffectiveOpen(definition, state)
  return { open: definition.sections.filter(section => open[section.id]).length, total: definition.sections.length }
}

/* ------------------------------------------------------------------ */
/* component specs                                                     */
/* ------------------------------------------------------------------ */

export const COMPONENT_SPECS = Object.freeze({
  interactive_checklist: {
    normalize: normalizeChecklist,
    initialState(definition) {
      const checked = {}
      for (const item of definition.items) checked[item.id] = item.checked === true
      return { checked }
    },
    applyAction(definition, state, action, params) {
      if (action !== 'toggle') return fail('unsupported_action', `checklist does not support action "${action}"`)
      const id = validateId(params?.itemId, 'itemId')
      if (!id.ok) return id
      const item = definition.items.find(entry => entry.id === id.value)
      if (!item) return fail('unknown_item', `item "${id.value}" is not part of this checklist`)
      if (params.checked !== undefined && typeof params.checked !== 'boolean') return fail('invalid_checked', 'checked must be a boolean')
      const previous = isPlainObject(state?.checked) ? state.checked : {}
      const current = typeof previous[id.value] === 'boolean' ? previous[id.value] : item.checked === true
      const next = params.checked === undefined ? !current : params.checked
      return { ok: true, state: { ...state, checked: { ...previous, [id.value]: next } } }
    },
    mergeState(previousDefinition, previousState, nextDefinition, preserve = true) {
      if (!preserve) return COMPONENT_SPECS.interactive_checklist.initialState(nextDefinition)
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
    normalize: normalizeProgressLegacy,
    initialState() {
      return {}
    },
    applyAction() {
      return fail('not_interactive', 'legacy progress bars are read-only')
    },
    mergeState() {
      return {}
    },
    summarize(definition) {
      const percent = definition.max > 0 ? Math.round((definition.value / definition.max) * 100) : 0
      return { value: definition.value, max: definition.max, percent }
    },
  },
  checklist: {
    normalize: normalizeChecklistV2,
    initialState: checklistInitialState,
    applyAction: checklistApplyAction,
    mergeState: checklistMergeState,
    summarize: checklistSummarize,
  },
  progress: {
    normalize: normalizeProgressV2,
    initialState(definition) {
      return { value: definition.value }
    },
    applyAction: progressApplyAction,
    mergeState: progressMergeState,
    summarize: progressSummarize,
  },
  selection: {
    normalize: normalizeSelection,
    initialState() {
      return { selected: [] }
    },
    applyAction: selectionApplyAction,
    mergeState: selectionMergeState,
    summarize: selectionSummarize,
  },
  table: {
    normalize: normalizeTable,
    initialState() {
      return { checked: {}, customRows: [], removedRows: [], sort: null }
    },
    applyAction: tableApplyAction,
    mergeState: tableMergeState,
    summarize: tableSummarize,
  },
  comparison: {
    normalize: normalizeComparison,
    initialState() {
      return { preferred: '', picks: {} }
    },
    applyAction: comparisonApplyAction,
    mergeState: comparisonMergeState,
    summarize: comparisonSummarize,
  },
  timeline: {
    normalize: normalizeTimeline,
    initialState(definition) {
      const done = {}
      for (const event of definition.events) done[event.id] = event.done === true
      return { done, customEvents: [], removedEvents: [] }
    },
    applyAction: timelineApplyAction,
    mergeState: timelineMergeState,
    summarize: timelineSummarize,
  },
  form: {
    normalize: normalizeForm,
    initialState() {
      return { values: {}, submitted: false }
    },
    applyAction: formApplyAction,
    mergeState: formMergeState,
    summarize: formSummarize,
  },
  flashcard: {
    normalize: normalizeFlashcard,
    initialState() {
      return { index: 0, flipped: {}, known: {} }
    },
    applyAction: flashcardApplyAction,
    mergeState: flashcardMergeState,
    summarize: flashcardSummarize,
  },
  calendar: {
    normalize: normalizeCalendar,
    initialState() {
      return { selected: [], customEvents: [], removedEvents: [] }
    },
    applyAction: calendarApplyAction,
    mergeState: calendarMergeState,
    summarize: calendarSummarize,
  },
  counter: {
    normalize: normalizeCounter,
    initialState(definition) {
      return { value: definition.initial }
    },
    applyAction: counterApplyAction,
    mergeState: counterMergeState,
    summarize: counterSummarize,
  },
  tabs: {
    normalize: normalizeTabs,
    initialState(definition) {
      return { active: definition.tabs[0].id }
    },
    applyAction: tabsApplyAction,
    mergeState: tabsMergeState,
    summarize: tabsSummarize,
  },
  accordion: {
    normalize: normalizeAccordion,
    initialState(definition) {
      const open = {}
      for (const section of definition.sections) open[section.id] = section.open === true
      return { open }
    },
    applyAction: accordionApplyAction,
    mergeState: accordionMergeState,
    summarize: accordionSummarize,
  },
})

/* ------------------------------------------------------------------ */
/* normalization entry points                                          */
/* ------------------------------------------------------------------ */

function componentIdOf(raw) {
  const id = validateId(raw.component_id ?? raw.id, 'component_id')
  return id
}

function normalizeV2Component(raw) {
  if (!isPlainObject(raw)) return fail('invalid_component', 'component must be a JSON object')
  if (typeof raw.type !== 'string') return fail('invalid_type', 'type is required')
  const type = V2_TYPE_ALIASES[raw.type]
  if (type === undefined) return fail('unsupported_type', `unsupported component type "${raw.type}"`)
  const componentId = componentIdOf(raw)
  if (!componentId.ok) return componentId
  return COMPONENT_SPECS[type].normalize(raw, componentId.value)
}

/**
 * Normalize a single component definition. v2 definitions carry
 * `protocol: "interactive-ui/v2"`; legacy payloads without it keep the v1
 * canonical types and rules. New-only types are accepted without a protocol
 * and normalized as v2.
 */
export function normalizeDefinition(raw) {
  if (!isPlainObject(raw)) return fail('invalid_definition', 'component definition must be a JSON object')
  if (raw.protocol !== undefined && raw.protocol !== PROTOCOL_VERSION && raw.protocol !== PROTOCOL_VERSION_V2) {
    return fail('unsupported_protocol', `protocol must be "${PROTOCOL_VERSION}" or "${PROTOCOL_VERSION_V2}"`)
  }
  if (raw.protocol === PROTOCOL_VERSION_V2) return normalizeV2Component(raw)
  const v2Only = typeof raw.type === 'string' && V2_TYPE_ALIASES[raw.type] !== undefined && !Object.prototype.hasOwnProperty.call(TYPE_ALIASES, raw.type)
  if (v2Only) return normalizeV2Component(raw)
  if (typeof raw.type !== 'string') return fail('invalid_type', 'type is required')
  const type = TYPE_ALIASES[raw.type]
  if (type === undefined) return fail('unsupported_type', `unsupported component type "${raw.type}"`)
  const componentId = componentIdOf(raw)
  if (!componentId.ok) return componentId
  const spec = COMPONENT_SPECS[type]
  return spec.normalize(raw, componentId.value)
}

/**
 * Normalize a fence payload: either a legacy v1 single component or a v2
 * document `{ protocol:'interactive-ui/v2', title?, components:[...] }`.
 * Returns `{ ok:true, document:{ protocol, legacy, title, components } }`.
 */
export function normalizeDocument(raw) {
  if (!isPlainObject(raw)) return fail('invalid_document', 'payload must be a JSON object')
  if (raw.protocol !== undefined && raw.protocol !== PROTOCOL_VERSION && raw.protocol !== PROTOCOL_VERSION_V2) {
    return fail('unsupported_protocol', `unsupported protocol "${String(raw.protocol)}"`)
  }
  const hasComponents = Array.isArray(raw.components)
  const isV2 = raw.protocol === PROTOCOL_VERSION_V2 || hasComponents
    || (typeof raw.type === 'string' && V2_TYPE_ALIASES[raw.type] !== undefined && !Object.prototype.hasOwnProperty.call(TYPE_ALIASES, raw.type))
  if (!isV2) {
    const single = normalizeDefinition(raw)
    if (!single.ok) return single
    return {
      ok: true,
      document: {
        protocol: PROTOCOL_VERSION,
        legacy: true,
        title: '',
        components: [single.definition],
      },
    }
  }
  if (raw.protocol === undefined) {
    // v2-only types may omit protocol; checklist/progress need the explicit v2 marker or a components array.
    if (!hasComponents && typeof raw.type === 'string' && Object.prototype.hasOwnProperty.call(TYPE_ALIASES, raw.type)) {
      return fail('invalid_protocol', 'checklist/progress require protocol "interactive-ui/v2" (or use components array)')
    }
  }
  const title = cleanText(raw.title, 'title', LIMITS.title, { fallback: '' })
  if (!title.ok) return title
  let raws
  if (hasComponents) {
    if (raw.components.length === 0) return fail('invalid_components', 'components must be a non-empty array')
    if (raw.components.length > LIMITS.components) return fail('invalid_components', `a document holds at most ${LIMITS.components} components`)
    raws = raw.components
  } else {
    // single-component v2 shorthand: the raw object itself carries type/component_id
    const { components: _ignored, ...single } = raw
    raws = [single]
  }
  const seen = new Set()
  const components = []
  for (let index = 0; index < raws.length; index += 1) {
    const normalized = normalizeV2Component(raws[index])
    if (!normalized.ok) {
      return fail(normalized.code, `components[${index}]: ${normalized.message}`)
    }
    const id = normalized.definition.component_id
    if (seen.has(id)) return fail('duplicate_component', `duplicate component_id "${id}" in document`)
    seen.add(id)
    components.push(normalized.definition)
  }
  return {
    ok: true,
    document: {
      protocol: PROTOCOL_VERSION_V2,
      legacy: false,
      title: title.value,
      components,
    },
  }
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
 * Derive user state from a new definition, preserving prior user data for
 * surviving ids when `preserve` is true.
 */
export function mergeState(previousDefinition, previousState, nextDefinition, preserve = true) {
  const spec = COMPONENT_SPECS[nextDefinition.type]
  if (!spec) return {}
  if (!preserve) return spec.initialState(nextDefinition)
  if (!previousDefinition || previousDefinition.type !== nextDefinition.type) return spec.initialState(nextDefinition)
  return spec.mergeState(previousDefinition, previousState, nextDefinition, true)
}

/** Apply one user action to a component; pure function used by the action API. */
export function applyActionToRecord(definition, state, action, params = {}) {
  if (typeof action !== 'string' || action.length === 0) return fail('invalid_action', 'action must be a non-empty string')
  if (!isPlainObject(params)) return fail('invalid_params', 'params must be an object')
  const spec = COMPONENT_SPECS[definition?.type]
  if (!spec) return fail('unsupported_type', `unsupported component type "${String(definition?.type)}"`)
  if (typeof spec.applyAction !== 'function') return fail('unsupported_action', `component "${definition.type}" has no actions`)
  return spec.applyAction(definition, state ?? spec.initialState(definition), action, params)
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
    protocol: record.definition?.protocol,
    definition_version: record.definitionVersion ?? 1,
    history: Array.isArray(record.history) ? record.history : [],
    revision: record.revision,
    deleted: record.deleted === true,
    updated_at: record.updatedAt,
  }
}
