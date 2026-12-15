/* dsh-interactive-ui — browser half.
 *
 * Hand-written client bundle: no JSX, no build step. DSH's module loader hands
 * this factory `require`; React comes from DSH's own module registry.
 *
 * Rendering path:
 *   Markdown fence (lang = "interactive-ui")
 *     -> HOC layer on `conversation.chat.markdown.fence`
 *     -> parse JSON, POST /interactive-ui/api/render (host validates + hydrates)
 *     -> component registry (interactive_checklist / interactive_progress / ...)
 *     -> React DOM. User text is rendered as text nodes only — never as HTML.
 *
 * State path:
 *   checkbox click -> optimistic React state -> POST /interactive-ui/api/toggle
 *   -> host persists atomically -> response reconciles the rendered state.
 */

window.__ModuleLoader__.load({
  id: 'dsh-interactive-ui',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const PLUGIN_VERSION = '1.0.0'
    const API_BASE = '/interactive-ui/api'
    const REQUIRED_HEADER = 'x-dsh-interactive-ui'
    const FENCE_KEY = 'interactive-ui'

    /* ---------------------------------------------------------------- */
    /* styles                                                           */
    /* ---------------------------------------------------------------- */

    const CSS = `
.iui-root { display: block; width: 100%; max-width: 660px; box-sizing: border-box; }
.iui-root *, .iui-root *::before, .iui-root *::after { box-sizing: border-box; }
.iui-card {
  --iui-accent: var(--dsw-alias-button-primary-fill, #4d6bfe);
  --iui-accent-hover: var(--dsw-alias-button-primary-hover, #3f5cf0);
  --iui-on-accent: var(--dsw-alias-label-on-color, #ffffff);
  --iui-text: var(--dsw-alias-label-primary, #1f2329);
  --iui-text-2: var(--dsw-alias-label-secondary, #5b6470);
  --iui-text-3: var(--dsw-alias-label-tertiary, #8a93a0);
  --iui-bg: var(--dsw-alias-bg-layer-1, #f7f8fa);
  --iui-bg-hover: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.09));
  --iui-border: var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.24));
  --iui-border-strong: var(--dsw-alias-border-l3, rgba(127, 127, 127, 0.42));
  --iui-track: var(--dsw-alias-bg-layer-3, rgba(127, 127, 127, 0.18));
  --iui-success: var(--dsw-alias-state-success-primary, #22a06b);
  --iui-error: var(--dsw-alias-state-error-primary, #d92d20);
  --iui-radius: var(--dsw-radius-md, 14px);
  width: 100%;
  margin: 10px 0 2px;
  padding: 16px 18px 15px;
  background: var(--iui-bg);
  border: 1px solid var(--iui-border);
  border-radius: var(--iui-radius);
  color: var(--iui-text);
  font: inherit;
  font-size: 0.95em;
  line-height: 1.55;
  text-align: left;
  overflow-wrap: anywhere;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
}
.iui-head { display: flex; align-items: center; gap: 9px; margin-bottom: 8px; }
.iui-title-icon { flex: 0 0 auto; width: 18px; height: 18px; color: var(--iui-accent); }
.iui-title { flex: 1 1 auto; min-width: 0; margin: 0; font-size: 1.02em; font-weight: 650; line-height: 1.4; color: var(--iui-text); }
.iui-badge {
  flex: 0 0 auto; padding: 1px 9px; border-radius: 999px;
  border: 1px solid var(--iui-border); background: var(--iui-bg-hover);
  color: var(--iui-text-2); font-size: 0.8em; font-weight: 600; line-height: 1.6;
  font-variant-numeric: tabular-nums; white-space: nowrap;
}
.iui-progress-card .iui-badge { color: var(--iui-accent); border-color: transparent; background: var(--iui-bg-hover); }
.iui-subtitle { margin: -2px 0 10px 27px; color: var(--iui-text-2); font-size: 0.88em; line-height: 1.5; }
.iui-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 1px; }
.iui-item { margin: 0; padding: 0; }
.iui-item-label {
  display: flex; align-items: flex-start; gap: 11px;
  margin: 0 -8px; padding: 7px 8px; border-radius: 10px;
  cursor: pointer; user-select: none; -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
  transition: background-color 0.15s ease;
}
.iui-item-label:hover { background: var(--iui-bg-hover); }
.iui-checkbox {
  appearance: none; -webkit-appearance: none;
  flex: 0 0 auto; width: 20px; height: 20px; margin: 1px 0 0;
  display: inline-grid; place-content: center;
  border: 2px solid var(--iui-border-strong); border-radius: 6px;
  background: transparent; cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
}
.iui-checkbox:hover { border-color: var(--iui-accent); }
.iui-checkbox:active { transform: scale(0.93); }
.iui-checkbox:focus-visible { outline: 2px solid var(--iui-accent); outline-offset: 2px; }
.iui-checkbox:checked { background: var(--iui-accent); border-color: var(--iui-accent); }
.iui-checkbox:checked::after {
  content: ""; width: 5px; height: 9.5px;
  border: solid var(--iui-on-accent); border-width: 0 2.2px 2.2px 0;
  transform: translateY(-1px) rotate(45deg);
}
.iui-item-text { flex: 1 1 auto; min-width: 0; color: var(--iui-text); transition: color 0.15s ease; }
.iui-item[data-checked="true"] .iui-item-text {
  color: var(--iui-text-3);
  text-decoration: line-through;
  text-decoration-thickness: 1.5px;
  text-decoration-color: var(--iui-border-strong);
}
.iui-progress { margin-top: 11px; padding-top: 11px; border-top: 1px dashed var(--iui-border); }
.iui-progress-card .iui-progress { margin-top: 0; padding-top: 0; border-top: none; }
.iui-progress-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 7px; color: var(--iui-text-2); font-size: 0.86em; }
.iui-progress-meta { display: flex; align-items: baseline; gap: 10px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.iui-progress-count { color: var(--iui-text); font-weight: 600; }
.iui-progress-percent { color: var(--iui-text-2); min-width: 3.4ch; text-align: right; }
.iui-bar { width: 100%; height: 8px; border-radius: 999px; background: var(--iui-track); overflow: hidden; }
.iui-bar-fill { height: 100%; border-radius: 999px; background: var(--iui-accent); transition: width 0.28s cubic-bezier(0.22, 0.61, 0.36, 1), background-color 0.2s ease; }
.iui-bar-fill[data-complete="true"] { background: var(--iui-success); }
.iui-progress-card { padding-bottom: 17px; }
.iui-progress-body { display: flex; flex-direction: column; gap: 10px; }
.iui-progress-numbers { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; color: var(--iui-text-2); font-size: 0.88em; font-variant-numeric: tabular-nums; }
.iui-progress-numbers strong { color: var(--iui-text); font-size: 1.05em; font-weight: 600; }
.iui-notice-card { display: flex; align-items: center; gap: 9px; padding: 12px 16px; color: var(--iui-text-2); font-size: 0.9em; line-height: 1.5; }
.iui-notice-card[data-kind="error"] { color: var(--iui-error); }
.iui-notice-dot { flex: 0 0 auto; width: 7px; height: 7px; border-radius: 50%; background: var(--iui-border-strong); }
.iui-notice-card[data-kind="error"] .iui-notice-dot { background: var(--iui-error); }
.iui-spinner { flex: 0 0 auto; width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--iui-border); border-top-color: var(--iui-accent); animation: iui-spin 0.8s linear infinite; }
@keyframes iui-spin { to { transform: rotate(360deg); } }
.iui-save-error { margin-top: 7px; padding-left: 3px; color: var(--iui-error); font-size: 0.82em; line-height: 1.45; }
@media (max-width: 560px) {
  .iui-card { margin: 8px 0 2px; padding: 13px 13px 12px; border-radius: 12px; font-size: 0.95em; }
  .iui-item-label { min-height: 42px; align-items: center; padding: 8px 8px; gap: 12px; }
  .iui-checkbox { width: 22px; height: 22px; margin-top: 0; }
  .iui-subtitle { margin-left: 27px; }
  .iui-notice-card { padding: 11px 13px; }
}
@media (prefers-reduced-motion: reduce) {
  .iui-root *, .iui-root *::before, .iui-root *::after { transition: none !important; animation: none !important; }
}
`

    function installStyles() {
      const tagId = 'dsh-interactive-ui/styles'
      if (typeof document === 'undefined') return
      if (document.querySelector('style[data-plugin-css=' + JSON.stringify(tagId) + ']') !== null) return
      const tag = document.createElement('style')
      tag.dataset.plugin = 'dsh-interactive-ui'
      tag.dataset.pluginCss = tagId
      tag.textContent = CSS
      document.head.appendChild(tag)
    }

    /* ---------------------------------------------------------------- */
    /* component registry                                               */
    /* ---------------------------------------------------------------- */

    const registry = new Map()

    /**
     * Register one renderer for a canonical component type.
     * @param {string} type canonical definition.type value
     * @param {{ render: (ctx: object) => React.ReactNode }} impl
     * @returns {boolean} true when accepted; duplicate/invalid registration is ignored
     */
    function registerComponent(type, impl) {
      if (typeof type !== 'string' || type.length === 0) {
        console.warn('[interactive-ui] registerComponent: type must be a non-empty string')
        return false
      }
      if (impl === null || typeof impl !== 'object' || typeof impl.render !== 'function') {
        console.warn('[interactive-ui] registerComponent: impl.render must be a function')
        return false
      }
      if (registry.has(type)) {
        console.warn('[interactive-ui] component type "' + type + '" is already registered; duplicate ignored')
        return false
      }
      registry.set(type, Object.freeze({ type: type, render: impl.render }))
      return true
    }

    function hasComponent(type) {
      return registry.has(type)
    }

    function formatNumber(value) {
      if (typeof value !== 'number' || !isFinite(value)) return '0'
      return String(Math.round(value * 100) / 100)
    }

    function clamp(value, min, max) {
      return Math.min(max, Math.max(min, value))
    }

    /* ---------------------------------------------------------------- */
    /* built-in views                                                   */
    /* ---------------------------------------------------------------- */

    function ChecklistIcon() {
      return h('svg', {
        className: 'iui-title-icon', viewBox: '0 0 24 24', width: 18, height: 18,
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.8,
        strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      },
      h('rect', { x: 5, y: 4.5, width: 14, height: 16, rx: 3 }),
      h('path', { d: 'M9 4.5V3.6h6v0.9' }),
      h('path', { d: 'M8.8 12.2l2.2 2.2 4.3-4.4' }))
    }

    function ProgressIcon() {
      return h('svg', {
        className: 'iui-title-icon', viewBox: '0 0 24 24', width: 18, height: 18,
        fill: 'currentColor', 'aria-hidden': true,
      },
      h('rect', { x: 4, y: 13, width: 4, height: 7, rx: 1.2 }),
      h('rect', { x: 10, y: 9, width: 4, height: 11, rx: 1.2 }),
      h('rect', { x: 16, y: 5, width: 4, height: 15, rx: 1.2 }))
    }

    function ProgressBar(props) {
      const percent = props.percent
      return h('div', {
        className: 'iui-bar',
        role: 'progressbar',
        'aria-label': props.label,
        'aria-valuemin': 0,
        'aria-valuemax': props.ariaMax,
        'aria-valuenow': props.ariaNow,
        'aria-valuetext': percent + '%',
      }, h('div', {
        className: 'iui-bar-fill',
        'data-complete': percent >= 100 ? 'true' : undefined,
        style: { width: clamp(percent, 0, 100) + '%' },
      }))
    }

    /**
     * Interactive checklist. Props are supplied by the fence host:
     * { definition, state, onToggle, componentId }
     */
    function ChecklistView(props) {
      const definition = props.definition
      const state = props.state || {}
      const checkedMap = state.checked !== null && typeof state.checked === 'object' ? state.checked : {}
      const items = definition.items.map(function (item) {
        const value = Object.prototype.hasOwnProperty.call(checkedMap, item.id) && typeof checkedMap[item.id] === 'boolean'
          ? checkedMap[item.id]
          : item.checked === true
        return { id: item.id, text: item.text, checked: value }
      })
      const total = items.length
      const done = items.filter(function (item) { return item.checked }).length
      const percent = total === 0 ? 0 : Math.round((done / total) * 100)

      return h('section', {
        className: 'iui-card iui-checklist-card',
        'data-iui-type': definition.type,
        'data-iui-component-id': definition.component_id,
        'aria-label': definition.title,
      },
      h('div', { className: 'iui-head' },
        h(ChecklistIcon),
        h('h3', { className: 'iui-title' }, definition.title),
        h('span', { className: 'iui-badge' }, done + '/' + total)),
      h('ul', { className: 'iui-list' }, items.map(function (item) {
        return h('li', {
          key: item.id,
          className: 'iui-item',
          'data-item-id': item.id,
          'data-checked': item.checked ? 'true' : 'false',
        },
        h('label', { className: 'iui-item-label' },
          h('input', {
            type: 'checkbox',
            className: 'iui-checkbox',
            checked: item.checked,
            onChange: function (event) {
              try {
                props.onToggle(item.id, event.target.checked)
              } catch (error) {
                console.error('[interactive-ui] toggle handler failed:', error)
              }
            },
          }),
          h('span', { className: 'iui-item-text' }, item.text)))
      })),
      h('div', { className: 'iui-progress' },
        h('div', { className: 'iui-progress-head' },
          h('span', null, '完成进度'),
          h('span', { className: 'iui-progress-meta' },
            h('span', { className: 'iui-progress-count' }, done + '/' + total),
            h('span', { className: 'iui-progress-percent' }, percent + '%'))),
        h(ProgressBar, {
          percent: percent,
          ariaMax: total,
          ariaNow: done,
          label: definition.title + ' 完成进度',
        })))
    }

    function ProgressView(props) {
      const definition = props.definition
      const max = typeof definition.max === 'number' && definition.max > 0 ? definition.max : 100
      const value = clamp(typeof definition.value === 'number' ? definition.value : 0, 0, max)
      const percent = Math.round((value / max) * 100)
      return h('section', {
        className: 'iui-card iui-progress-card',
        'data-iui-type': definition.type,
        'data-iui-component-id': definition.component_id,
        'aria-label': definition.title,
      },
      h('div', { className: 'iui-head' },
        h(ProgressIcon),
        h('h3', { className: 'iui-title' }, definition.title),
        h('span', { className: 'iui-badge' }, percent + '%')),
      definition.label ? h('p', { className: 'iui-subtitle' }, definition.label) : null,
      h('div', { className: 'iui-progress-body' },
        h(ProgressBar, {
          percent: percent,
          ariaMax: max,
          ariaNow: value,
          label: definition.title + ' 进度',
        }),
        h('div', { className: 'iui-progress-numbers' },
          h('span', null, h('strong', null, formatNumber(value)), ' / ' + formatNumber(max)),
          h('span', null, percent + '%'))))
    }

    registerComponent('interactive_checklist', { render: ChecklistView })
    registerComponent('interactive_progress', { render: ProgressView })

    /* ---------------------------------------------------------------- */
    /* notices + error boundary                                         */
    /* ---------------------------------------------------------------- */

    function NoticeCard(props) {
      return h('div', {
        className: 'iui-card iui-notice-card',
        'data-iui-notice': props.kind,
        'data-kind': props.kind === 'error' ? 'error' : undefined,
        role: props.kind === 'error' ? 'alert' : 'status',
      },
      props.kind === 'loading' ? h('span', { className: 'iui-spinner', 'aria-hidden': true }) : h('span', { className: 'iui-notice-dot', 'aria-hidden': true }),
      h('span', null, props.text))
    }

    class ComponentBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { failed: false }
      }

      static getDerivedStateFromError() {
        return { failed: true }
      }

      componentDidCatch(error, info) {
        console.error('[interactive-ui] component render crashed:', error, info)
      }

      componentDidUpdate(prevProps) {
        if (this.state.failed && prevProps.resetKey !== this.props.resetKey) {
          this.setState({ failed: false })
        }
      }

      render() {
        if (this.state.failed) {
          return h(NoticeCard, { kind: 'error', text: '交互组件暂时无法显示' })
        }
        return this.props.children
      }
    }

    /* ---------------------------------------------------------------- */
    /* host API                                                         */
    /* ---------------------------------------------------------------- */

    function postApi(endpoint, body) {
      const headers = { 'content-type': 'application/json' }
      headers[REQUIRED_HEADER] = '1'
      return fetch(API_BASE + '/' + endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: headers,
        body: JSON.stringify(body),
      }).then(function (response) {
        return response.json().catch(function () { return null }).then(function (data) {
          return { status: response.status, ok: response.ok, data: data }
        })
      })
    }

    function readyModel(value, conversationId, messageId) {
      return {
        status: 'ready',
        definition: value.definition,
        state: value.state || {},
        revision: value.revision,
        conversationId: conversationId,
        messageId: messageId,
      }
    }

    function sameReadyModel(a, b) {
      if (!a || !b) return false
      if (a.revision !== b.revision) return false
      if (a.definition !== b.definition) {
        try {
          if (JSON.stringify(a.definition) !== JSON.stringify(b.definition)) return false
        } catch (error) {
          return false
        }
      }
      if (a.state !== b.state) {
        try {
          if (JSON.stringify(a.state) !== JSON.stringify(b.state)) return false
        } catch (error) {
          return false
        }
      }
      return true
    }

    function readMessageId(element) {
      if (!element || typeof element.closest !== 'function') return ''
      const holder = element.closest('[data-chat-node-key]') || element.closest('[data-chat-anchor-key]')
      if (!holder) return ''
      return holder.getAttribute('data-chat-node-key') || holder.getAttribute('data-chat-anchor-key') || ''
    }

    /* ---------------------------------------------------------------- */
    /* fence layer                                                      */
    /* ---------------------------------------------------------------- */

    function InteractiveFenceLayer(props) {
      const code = typeof props.code === 'string' ? props.code : ''
      const streaming = props.streaming === true
      const sessionId = typeof props.sessionId === 'string' && props.sessionId.length > 0
        ? props.sessionId
        : (typeof props.iuiSessionId === 'string' ? props.iuiSessionId : '')

      const rootRef = React.useRef(null)
      const modelRef = React.useRef({ status: 'loading', streaming: streaming })
      const confirmedRef = React.useRef(null)
      const seqRef = React.useRef(0)
      const pendingRef = React.useRef(0)
      const mountedRef = React.useRef(true)
      const [model, setModelState] = React.useState({ status: 'loading', streaming: streaming })
      const [saveError, setSaveError] = React.useState('')

      function commit(next) {
        modelRef.current = next
        if (mountedRef.current) setModelState(next)
      }

      React.useEffect(function () {
        mountedRef.current = true
        return function () {
          mountedRef.current = false
          seqRef.current += 1
        }
      }, [])

      React.useEffect(function () {
        let cancelled = false
        let controller = null
        if (typeof AbortController !== 'undefined') controller = new AbortController()

        seqRef.current += 1
        confirmedRef.current = null
        if (mountedRef.current) setSaveError('')

        if (streaming) {
          commit({ status: 'loading', streaming: true })
          return function () { cancelled = true }
        }
        if (code.length === 0) {
          commit({ status: 'error', message: '交互组件数据有误，无法显示' })
          return function () { cancelled = true }
        }

        let payload
        try {
          payload = JSON.parse(code)
        } catch (error) {
          commit({ status: 'error', message: '交互组件数据有误，无法显示' })
          return function () { cancelled = true }
        }
        if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
          commit({ status: 'error', message: '交互组件数据有误，无法显示' })
          return function () { cancelled = true }
        }
        if (!sessionId) {
          commit({ status: 'error', message: '无法确定当前对话，交互组件无法加载' })
          return function () { cancelled = true }
        }
        const messageId = readMessageId(rootRef.current)
        if (!messageId) {
          commit({ status: 'error', message: '无法定位这条消息，交互组件无法加载' })
          return function () { cancelled = true }
        }

        commit({ status: 'loading', streaming: false })
        postApi('render', { conversationId: sessionId, messageId: messageId, payload: payload })
          .then(function (result) {
            if (cancelled) return
            const data = result.data
            if (!result.ok || !data || data.ok !== true || !data.value) {
              console.warn('[interactive-ui] render rejected by host:', result.status, data && data.error)
              commit({ status: 'error', message: result.status === 400 ? '交互组件数据格式有误，无法显示' : '交互组件加载失败，请稍后重试' })
              return
            }
            const value = data.value
            if (value.deleted === true) {
              commit({ status: 'deleted' })
              return
            }
            if (!value.definition || !hasComponent(value.definition.type)) {
              commit({ status: 'unsupported' })
              return
            }
            const ready = readyModel(value, sessionId, messageId)
            confirmedRef.current = ready
            commit(ready)
          })
          .catch(function (error) {
            if (cancelled || (error && error.name === 'AbortError')) return
            console.warn('[interactive-ui] render request failed:', error)
            commit({ status: 'error', message: '交互组件加载失败，请稍后重试' })
          })

        return function () {
          cancelled = true
          if (controller) controller.abort()
        }
      }, [code, streaming, sessionId])

      // AI may change or delete this component from a later turn (via the
      // interactive_ui_update / interactive_ui_delete tools), or the user may
      // tick it in another tab. Poll the host while the card is visible so the
      // rendered state catches up without requiring a page reload.
      React.useEffect(function () {
        if (streaming || !sessionId) return undefined
        let payload
        try {
          payload = JSON.parse(code)
        } catch (error) {
          return undefined
        }
        if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return undefined

        let cancelled = false
        let inFlight = false
        function syncOnce() {
          if (cancelled || inFlight) return
          const current = modelRef.current
          if (!current || current.status !== 'ready') return
          if (pendingRef.current > 0) return
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
          const messageId = readMessageId(rootRef.current)
          if (!messageId) return
          inFlight = true
          postApi('render', { conversationId: sessionId, messageId: messageId, payload: payload })
            .then(function (result) {
              if (cancelled) return
              const latest = modelRef.current
              if (!latest || latest.status !== 'ready') return
              if (pendingRef.current > 0) return
              const data = result.data
              if (!result.ok || !data || data.ok !== true || !data.value) return
              const value = data.value
              if (value.deleted === true) {
                confirmedRef.current = null
                commit({ status: 'deleted' })
                return
              }
              if (!value.definition || !hasComponent(value.definition.type)) {
                confirmedRef.current = null
                commit({ status: 'unsupported' })
                return
              }
              if (latest.definition && value.definition.component_id !== latest.definition.component_id) return
              const ready = readyModel(value, sessionId, messageId)
              if (sameReadyModel(latest, ready)) {
                confirmedRef.current = ready
                return
              }
              confirmedRef.current = ready
              commit(ready)
            })
            .catch(function () { /* transient; poll again next tick */ })
            .finally(function () { inFlight = false })
        }

        const timer = setInterval(syncOnce, 2500)
        function onVisibilityChange() {
          if (typeof document !== 'undefined' && document.visibilityState === 'visible') syncOnce()
        }
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange)
        if (typeof window !== 'undefined') window.addEventListener('focus', onVisibilityChange)
        return function () {
          cancelled = true
          clearInterval(timer)
          if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange)
          if (typeof window !== 'undefined') window.removeEventListener('focus', onVisibilityChange)
        }
      }, [code, streaming, sessionId])

      const handleToggle = React.useCallback(function (itemId, checked) {
        const current = modelRef.current
        if (!current || current.status !== 'ready' || !current.definition || current.definition.type !== 'interactive_checklist') return
        const previousChecked = current.state && current.state.checked && typeof current.state.checked === 'object'
          ? current.state.checked
          : {}
        const optimistic = Object.assign({}, current, {
          state: Object.assign({}, current.state, {
            checked: Object.assign({}, previousChecked, { [itemId]: checked }),
          }),
        })
        const seq = seqRef.current + 1
        seqRef.current = seq
        pendingRef.current += 1
        setSaveError('')
        commit(optimistic)

        postApi('toggle', {
          conversationId: current.conversationId,
          messageId: current.messageId,
          componentId: current.definition.component_id,
          itemId: itemId,
          checked: checked,
        }).then(function (result) {
          pendingRef.current = Math.max(0, pendingRef.current - 1)
          if (!mountedRef.current) return
          const data = result.data
          if (result.ok && data && data.ok === true && data.value) {
            const value = data.value
            const confirmed = readyModel(value, current.conversationId, current.messageId)
            if (!confirmedRef.current || value.revision >= confirmedRef.current.revision) {
              confirmedRef.current = confirmed
            }
            if (seq === seqRef.current) {
              commit(confirmed)
            }
          } else if (seq === seqRef.current) {
            console.warn('[interactive-ui] toggle rejected by host:', result.status, data && data.error)
            const rollback = confirmedRef.current || current
            commit(rollback)
            setSaveError('保存失败，已恢复到上次保存的状态')
          }
        }).catch(function (error) {
          pendingRef.current = Math.max(0, pendingRef.current - 1)
          if (!mountedRef.current || seq !== seqRef.current) return
          console.warn('[interactive-ui] toggle request failed:', error)
          const rollback = confirmedRef.current || current
          commit(rollback)
          setSaveError('保存失败，请检查连接后重试')
        })
      }, [])

      let body = null
      if (model.status === 'loading') {
        body = h(NoticeCard, { kind: 'loading', text: model.streaming ? '正在生成交互组件…' : '正在加载交互组件…' })
      } else if (model.status === 'deleted') {
        body = h(NoticeCard, { kind: 'deleted', text: '这个交互组件已被删除' })
      } else if (model.status === 'unsupported') {
        body = h(NoticeCard, { kind: 'unsupported', text: '这个交互组件暂不支持显示' })
      } else if (model.status === 'error') {
        body = h(NoticeCard, { kind: 'error', text: model.message || '交互组件暂时无法显示' })
      } else if (model.status === 'ready') {
        const entry = registry.get(model.definition.type)
        if (!entry) {
          body = h(NoticeCard, { kind: 'unsupported', text: '这个交互组件暂不支持显示' })
        } else {
          let rendered = null
          try {
            rendered = entry.render({
              definition: model.definition,
              state: model.state,
              onToggle: handleToggle,
              componentId: model.definition.component_id,
            })
          } catch (error) {
            console.error('[interactive-ui] component renderer threw:', error)
            rendered = h(NoticeCard, { kind: 'error', text: '交互组件暂时无法显示' })
          }
          body = h(ComponentBoundary, { resetKey: code }, rendered)
        }
      }

      return h('div', {
        ref: rootRef,
        className: 'iui-root',
        'data-iui-status': model.status,
        'data-iui-component': model.status === 'ready' ? model.definition.component_id : undefined,
      },
      body,
      saveError ? h('div', { className: 'iui-save-error', role: 'status', 'aria-live': 'polite' }, saveError) : null)
    }

    /* ---------------------------------------------------------------- */
    /* plugin entry                                                     */
    /* ---------------------------------------------------------------- */

    function apply(ctx) {
      installStyles()
      try {
        // Public extension point for future component bundles / debugging.
        window.__DSH_INTERACTIVE_UI__ = {
          version: PLUGIN_VERSION,
          registerComponent: registerComponent,
          hasComponent: hasComponent,
          getComponent: function (type) { return registry.get(type) },
          listComponents: function () { return Array.from(registry.keys()) },
        }
      } catch (error) {
        console.warn('[interactive-ui] could not expose registry:', error)
      }

      ctx.slots.inject('conversation.chat.markdown.fence', function () {
        return ctx.slots.register({
          name: 'conversation.chat.markdown.fence',
          key: FENCE_KEY,
          id: 'dsh-interactive-ui/fence',
        }, InteractiveFenceLayer)
      })
    }

    return { inject: ['slots'], apply: apply }
  },
})
