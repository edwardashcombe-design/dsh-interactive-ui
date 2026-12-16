/**
 * Durable state store for Interactive UI (format v2, reads v1 files).
 *
 * One JSON document at `$DSH_HOME/interactive-ui/state.json`:
 *   { version: 2, components: { [storageKey]: record } }
 *
 * v1 files (`{ version: 1, components }`) are loaded and upgraded in memory:
 * records gain `definitionVersion: 1` and `history: []`; the next write stores
 * format v2. Records whose `deleted` flag is unset default to false.
 *
 * Why a local JSON file instead of `@deepseek-ai/dsh-storage-domain`?
 * The domain facility exists in DSH, but its package is not resolvable from a
 * profile-linked plugin's module graph (only a handful of DSH packages are
 * exposed to plugins). A self-contained atomic JSON store keeps the plugin at
 * zero `@deepseek-ai/*` imports, matching other profile plugins and surviving
 * DSH upgrades. Reads are synchronous; writes are synchronous, serialized by
 * Node's single-threaded event loop, and made durable with write-tmp + rename.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, unlinkSync } from 'node:fs'
import { dirname } from 'node:path'

export const STORE_VERSION = 2
export const STORE_VERSION_LEGACY = 1
const MAX_HISTORY = 30
let tmpCounter = 0

export function storageKey(conversationId, messageId, componentId) {
  return JSON.stringify([conversationId, messageId, componentId])
}

function emptyState() {
  return { version: STORE_VERSION, components: {} }
}

function normalizeLoadedRecord(record) {
  if (record === null || typeof record !== 'object' || Array.isArray(record)) return record
  const next = { ...record }
  if (!Number.isInteger(next.definitionVersion) || next.definitionVersion < 1) next.definitionVersion = 1
  if (!Array.isArray(next.history)) next.history = []
  if (typeof next.deleted !== 'boolean') next.deleted = false
  if (typeof next.revision !== 'number' || !Number.isFinite(next.revision)) next.revision = 0
  return next
}

export function createStore(filePath, { logger = console } = {}) {
  let data = load()

  function load() {
    try {
      if (!existsSync(filePath)) return emptyState()
      const parsed = JSON.parse(readFileSync(filePath, 'utf8'))
      if (parsed === null || typeof parsed !== 'object'
        || (parsed.version !== STORE_VERSION && parsed.version !== STORE_VERSION_LEGACY)
        || parsed.components === null || typeof parsed.components !== 'object' || Array.isArray(parsed.components)) {
        throw new Error('unsupported store shape or version')
      }
      const components = {}
      for (const [key, record] of Object.entries(parsed.components)) {
        components[key] = normalizeLoadedRecord(record)
      }
      return { version: STORE_VERSION, components }
    } catch (error) {
      // Never crash the chat UI because of a corrupt sidecar: keep the bad file
      // for inspection and start clean.
      try {
        if (existsSync(filePath)) {
          const backup = `${filePath}.corrupt-${Date.now()}`
          renameSync(filePath, backup)
          logger.warn?.(`[interactive-ui] corrupt store moved to ${backup}: ${String(error?.message ?? error)}`)
        }
      } catch {
        // ignore backup failures; the next write will replace the file
      }
      return emptyState()
    }
  }

  function persist() {
    mkdirSync(dirname(filePath), { recursive: true })
    const tmp = `${filePath}.tmp-${process.pid}-${++tmpCounter}`
    try {
      writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
      renameSync(tmp, filePath)
    } catch (error) {
      try {
        unlinkSync(tmp)
      } catch {
        // best-effort cleanup
      }
      throw error
    }
  }

  return {
    filePath,

    get(conversationId, messageId, componentId) {
      const key = storageKey(conversationId, messageId, componentId)
      return Object.prototype.hasOwnProperty.call(data.components, key) ? data.components[key] : undefined
    },

    put(record) {
      const key = storageKey(record.conversationId, record.messageId, record.componentId)
      const normalized = normalizeLoadedRecord(record)
      if (Array.isArray(normalized.history) && normalized.history.length > MAX_HISTORY) {
        normalized.history = normalized.history.slice(-MAX_HISTORY)
      }
      data.components[key] = normalized
      persist()
      return normalized
    },

    delete(conversationId, messageId, componentId) {
      const key = storageKey(conversationId, messageId, componentId)
      if (!Object.prototype.hasOwnProperty.call(data.components, key)) return false
      delete data.components[key]
      persist()
      return true
    },

    listByConversation(conversationId, { includeDeleted = false } = {}) {
      const result = []
      for (const record of Object.values(data.components)) {
        if (record?.conversationId !== conversationId) continue
        if (!includeDeleted && record.deleted === true) continue
        result.push(record)
      }
      result.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))
      return result
    },

    findInConversation(conversationId, componentId, messageId, { includeDeleted = false } = {}) {
      if (messageId !== undefined) {
        const record = this.get(conversationId, messageId, componentId)
        return record !== undefined && (includeDeleted || record.deleted !== true) ? record : undefined
      }
      const matches = this.listByConversation(conversationId, { includeDeleted }).filter(record => record.componentId === componentId)
      return matches[0]
    },

    count({ includeDeleted = false } = {}) {
      const all = Object.values(data.components)
      return includeDeleted ? all.length : all.filter(record => record?.deleted !== true).length
    },
  }
}
