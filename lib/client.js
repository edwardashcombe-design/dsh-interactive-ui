/*
 * dsh-interactive-ui — client plugin (v2.0.0)
 *
 * Registers a markdown fence renderer for ```interactive-ui fences.
 * - protocol `interactive-ui/v2`: document payloads rendered through a unified
 *   component registry (12 built-in types), with optimistic state updates and
 *   serialized POSTs to the host (`/api/v2/render`, `/api/v2/action`).
 * - legacy v1 payloads (`interactive_checklist` / `interactive_progress`):
 *   unchanged `/api/render` + `/api/toggle` path so existing messages keep
 *   working.
 * No model-generated HTML/JS is ever executed.
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || !window.__ModuleLoader__ || typeof window.__ModuleLoader__.load !== 'function') return;

  window.__ModuleLoader__.load({
    id: 'dsh-interactive-ui',
    factory: function (require) {
      var React = require('react');
      var h = React.createElement;
      var Fragment = React.Fragment;
      var PLUGIN_VERSION = '2.0.0';
      var PROTOCOL = 'interactive-ui/v2';
      var API_BASE = '/interactive-ui/api/';
      var STYLE_ID = 'dsh-interactive-ui-style';
      var CSS = /*__IUI_CSS_START__*/".iui-root {\n  --iui-accent: var(--dsw-alias-button-primary-fill, #4d6bfe);\n  --iui-accent-hover: var(--dsw-alias-button-primary-hover, #3f5cf0);\n  --iui-on-accent: var(--dsw-alias-label-on-color, #ffffff);\n  --iui-text: var(--dsw-alias-label-primary, #1f2329);\n  --iui-text-2: var(--dsw-alias-label-secondary, #5b6470);\n  --iui-text-3: var(--dsw-alias-label-tertiary, #8a93a0);\n  --iui-bg: var(--dsw-alias-bg-layer-1, #f7f8fa);\n  --iui-bg-hover: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.09));\n  --iui-border: var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.24));\n  --iui-border-strong: var(--dsw-alias-border-l3, rgba(127, 127, 127, 0.42));\n  --iui-track: var(--dsw-alias-bg-layer-3, rgba(127, 127, 127, 0.18));\n  --iui-success: var(--dsw-alias-state-success-primary, #22a06b);\n  --iui-error: var(--dsw-alias-state-error-primary, #d92d20);\n  --iui-dist-0: #4d6bfe;\n  --iui-dist-1: #0f9f8f;\n  --iui-dist-2: #d97706;\n  --iui-dist-3: #d6409f;\n  --iui-dist-4: #7c5cf0;\n  --iui-dist-5: #0284c7;\n  --iui-dist-6: #4d9a1f;\n  --iui-dist-7: #ea580c;\n  --iui-radius: var(--dsw-radius-md, 14px);\n  display: block;\n  width: 100%;\n  max-width: 660px;\n  box-sizing: border-box;\n  color: var(--iui-text);\n}\n@media (prefers-color-scheme: dark) {\n  .iui-root {\n    --iui-accent: var(--dsw-alias-button-primary-fill, #7c93ff);\n    --iui-accent-hover: var(--dsw-alias-button-primary-hover, #93a6ff);\n    /* DSH dark themes use a light primary fill; keep ink dark for contrast. */\n    --iui-on-accent: #111318;\n    --iui-text: var(--dsw-alias-label-primary, #e8eaed);\n    --iui-text-2: var(--dsw-alias-label-secondary, #aab1bc);\n    --iui-text-3: var(--dsw-alias-label-tertiary, #7d8693);\n    --iui-bg: var(--dsw-alias-bg-layer-1, #1b1e24);\n    --iui-bg-hover: var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.07));\n    --iui-border: var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.14));\n    --iui-border-strong: var(--dsw-alias-border-l3, rgba(255, 255, 255, 0.30));\n    --iui-track: var(--dsw-alias-bg-layer-3, rgba(255, 255, 255, 0.12));\n    --iui-success: var(--dsw-alias-state-success-primary, #3ecf8e);\n    --iui-error: var(--dsw-alias-state-error-primary, #ff6b6b);\n    --iui-dist-0: #7c93ff;\n    --iui-dist-1: #2dd4bf;\n    --iui-dist-2: #fbbf24;\n    --iui-dist-3: #f472b6;\n    --iui-dist-4: #a78bfa;\n    --iui-dist-5: #38bdf8;\n    --iui-dist-6: #a3e635;\n    --iui-dist-7: #fb923c;\n  }\n}\n.iui-root.iui-doc-root { max-width: 720px; display: flex; flex-direction: column; gap: 10px; }\n.iui-root *, .iui-root *::before, .iui-root *::after { box-sizing: border-box; }\n.iui-card {\n  width: 100%;\n  margin: 10px 0 2px;\n  padding: 16px 18px 15px;\n  background: var(--iui-bg);\n  border: 1px solid var(--iui-border);\n  border-radius: var(--iui-radius);\n  color: var(--iui-text);\n  font: inherit;\n  font-size: 0.95em;\n  line-height: 1.55;\n  text-align: left;\n  overflow-wrap: anywhere;\n  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);\n}\n.iui-doc-list { display: flex; flex-direction: column; gap: 10px; }\n.iui-doc-list .iui-card { margin: 0; }\n.iui-doc-head { padding: 2px 2px 0; }\n.iui-doc-title { font-size: 1.02em; font-weight: 650; line-height: 1.4; color: var(--iui-text); }\n.iui-head { display: flex; align-items: center; gap: 9px; margin-bottom: 8px; }\n.iui-title-icon { flex: 0 0 auto; width: 18px; height: 18px; color: var(--iui-accent); }\n.iui-title { flex: 1 1 auto; min-width: 0; margin: 0; font-size: 1.02em; font-weight: 650; line-height: 1.4; color: var(--iui-text); }\n.iui-badge {\n  flex: 0 0 auto; padding: 1px 9px; border-radius: 999px;\n  border: 1px solid var(--iui-border); background: var(--iui-bg-hover);\n  color: var(--iui-text-2); font-size: 0.8em; font-weight: 600; line-height: 1.6;\n  font-variant-numeric: tabular-nums; white-space: nowrap;\n}\n.iui-progress-card .iui-badge { color: var(--iui-accent); border-color: transparent; background: var(--iui-bg-hover); }\n.iui-subtitle { margin: -2px 0 10px 27px; color: var(--iui-text-2); font-size: 0.88em; line-height: 1.5; }\n.iui-desc { margin: -2px 0 10px; color: var(--iui-text-2); font-size: 0.9em; line-height: 1.5; white-space: pre-wrap; }\n.iui-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 1px; }\n.iui-item { margin: 0; padding: 0; }\n.iui-item-row { display: flex; align-items: flex-start; gap: 2px; }\n.iui-item-label {\n  display: flex; align-items: flex-start; gap: 11px;\n  margin: 0 -8px; padding: 7px 8px; border-radius: 10px;\n  cursor: pointer; user-select: none; -webkit-user-select: none;\n  -webkit-tap-highlight-color: transparent;\n  transition: background-color 0.15s ease;\n}\n.iui-item-row .iui-item-label { flex: 1 1 auto; min-width: 0; }\n.iui-item-label:hover { background: var(--iui-bg-hover); }\n.iui-checkbox {\n  appearance: none; -webkit-appearance: none;\n  flex: 0 0 auto; width: 20px; height: 20px; margin: 1px 0 0;\n  display: inline-grid; place-content: center;\n  border: 2px solid var(--iui-border-strong); border-radius: 6px;\n  background: transparent; cursor: pointer;\n  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease;\n}\n.iui-checkbox:hover { border-color: var(--iui-accent); }\n.iui-checkbox:active { transform: scale(0.93); }\n.iui-checkbox:focus-visible { outline: 2px solid var(--iui-accent); outline-offset: 2px; }\n.iui-checkbox:checked { background: var(--iui-accent); border-color: var(--iui-accent); }\n.iui-checkbox:checked::after {\n  content: \"\"; width: 5px; height: 9.5px;\n  border: solid var(--iui-on-accent); border-width: 0 2.2px 2.2px 0;\n  transform: translateY(-1px) rotate(45deg);\n}\n.iui-item-text { flex: 1 1 auto; min-width: 0; color: var(--iui-text); transition: color 0.15s ease; }\n.iui-item[data-checked=\"true\"] .iui-item-text {\n  color: var(--iui-text-3);\n  text-decoration: line-through;\n  text-decoration-thickness: 1.5px;\n  text-decoration-color: var(--iui-border-strong);\n}\n.iui-progress { margin-top: 11px; padding-top: 11px; border-top: 1px dashed var(--iui-border); }\n.iui-progress-card .iui-progress { margin-top: 0; padding-top: 0; border-top: none; }\n.iui-progress-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 7px; color: var(--iui-text-2); font-size: 0.86em; }\n.iui-progress-meta { display: flex; align-items: baseline; gap: 10px; font-variant-numeric: tabular-nums; white-space: nowrap; }\n.iui-progress-count { color: var(--iui-text); font-weight: 600; }\n.iui-progress-percent { color: var(--iui-text-2); min-width: 3.4ch; text-align: right; }\n.iui-bar { width: 100%; height: 8px; border-radius: 999px; background: var(--iui-track); overflow: hidden; }\n.iui-bar-fill { height: 100%; border-radius: 999px; background: var(--iui-accent); transition: width 0.28s cubic-bezier(0.22, 0.61, 0.36, 1), background-color 0.2s ease; }\n.iui-bar-fill[data-complete=\"true\"] { background: var(--iui-success); }\n.iui-progress-card { padding-bottom: 17px; }\n.iui-progress-body { display: flex; flex-direction: column; gap: 10px; }\n.iui-progress-numbers { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; color: var(--iui-text-2); font-size: 0.88em; font-variant-numeric: tabular-nums; }\n.iui-progress-numbers strong { color: var(--iui-text); font-size: 1.05em; font-weight: 600; }\n.iui-progress-edit { display: flex; align-items: center; gap: 8px; margin-top: 2px; }\n.iui-progress-edit input[type=\"range\"] { flex: 1 1 auto; min-width: 0; accent-color: var(--iui-accent); cursor: pointer; }\n.iui-notice-card { display: flex; align-items: center; gap: 9px; padding: 12px 16px; color: var(--iui-text-2); font-size: 0.9em; line-height: 1.5; }\n.iui-notice-card[data-kind=\"error\"] { color: var(--iui-error); }\n.iui-notice-dot { flex: 0 0 auto; width: 7px; height: 7px; border-radius: 50%; background: var(--iui-border-strong); }\n.iui-notice-card[data-kind=\"error\"] .iui-notice-dot { background: var(--iui-error); }\n.iui-spinner { flex: 0 0 auto; width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--iui-border); border-top-color: var(--iui-accent); animation: iui-spin 0.8s linear infinite; }\n@keyframes iui-spin { to { transform: rotate(360deg); } }\n.iui-save-error { margin-top: 1px; padding-left: 3px; color: var(--iui-error); font-size: 0.82em; line-height: 1.45; }\n.iui-btn {\n  font: inherit; font-size: 0.88em; line-height: 1.2; color: var(--iui-text);\n  background: var(--iui-bg-hover); border: 1px solid var(--iui-border);\n  border-radius: 8px; padding: 7px 12px; cursor: pointer;\n  display: inline-flex; align-items: center; justify-content: center; gap: 6px;\n  min-height: 34px; -webkit-tap-highlight-color: transparent;\n  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;\n}\n.iui-btn:hover { border-color: var(--iui-border-strong); background: var(--iui-bg-hover); filter: brightness(0.98); }\n.iui-btn:active { transform: scale(0.98); }\n.iui-btn:focus-visible { outline: 2px solid var(--iui-accent); outline-offset: 2px; }\n.iui-btn:disabled { opacity: 0.5; cursor: not-allowed; }\n.iui-btn-primary { background: var(--iui-accent); border-color: var(--iui-accent); color: var(--iui-on-accent); }\n.iui-btn-primary:hover { background: var(--iui-accent-hover); border-color: var(--iui-accent-hover); filter: none; }\n.iui-btn-small { min-height: 30px; padding: 5px 9px; font-size: 0.82em; }\n.iui-btn-icon { width: 32px; height: 32px; padding: 0; flex: 0 0 auto; font-size: 1.05em; }\n.iui-icon-btn {\n  font: inherit; color: var(--iui-text-3); background: transparent; border: none;\n  border-radius: 7px; cursor: pointer; width: 28px; height: 28px; padding: 0;\n  display: inline-flex; align-items: center; justify-content: center;\n  flex: 0 0 auto; font-size: 1.1em; line-height: 1;\n  -webkit-tap-highlight-color: transparent;\n}\n.iui-icon-btn:hover { color: var(--iui-error); background: var(--iui-bg-hover); }\n.iui-icon-btn:focus-visible { outline: 2px solid var(--iui-accent); outline-offset: 1px; }\n.iui-input {\n  font: inherit; font-size: 0.9em; color: var(--iui-text);\n  background: transparent; border: 1px solid var(--iui-border);\n  border-radius: 8px; padding: 7px 10px; min-width: 0; max-width: 100%;\n}\n.iui-input::placeholder { color: var(--iui-text-3); }\n.iui-input:focus-visible { outline: 2px solid var(--iui-accent); outline-offset: 1px; border-color: transparent; }\ntextarea.iui-input { resize: vertical; min-height: 72px; width: 100%; }\nselect.iui-input { cursor: pointer; }\n.iui-inline-add { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 8px; }\n.iui-inline-add .iui-input { flex: 1 1 150px; }\n.iui-empty { color: var(--iui-text-3); font-size: 0.88em; padding: 6px 2px; }\n.iui-choice-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }\n.iui-choice {\n  display: flex; align-items: flex-start; gap: 11px; padding: 8px 8px;\n  margin: 0 -8px; border-radius: 10px; cursor: pointer;\n  -webkit-tap-highlight-color: transparent;\n}\n.iui-choice:hover { background: var(--iui-bg-hover); }\n.iui-choice-input { flex: 0 0 auto; width: 18px; height: 18px; margin: 2px 0 0; accent-color: var(--iui-accent); cursor: pointer; }\n.iui-choice-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }\n.iui-choice-label { color: var(--iui-text); }\n.iui-choice-desc { color: var(--iui-text-2); font-size: 0.86em; }\n.iui-choice[data-selected=\"true\"] .iui-choice-label { font-weight: 600; }\n.iui-table-wrap { overflow-x: auto; margin: 0 -4px; padding: 0 4px; }\n.iui-table { width: 100%; border-collapse: collapse; font-size: 0.92em; }\n.iui-table th, .iui-table td { padding: 8px 9px; text-align: left; vertical-align: top; border-bottom: 1px solid var(--iui-border); }\n.iui-table th { color: var(--iui-text-2); font-weight: 600; font-size: 0.88em; white-space: nowrap; }\n.iui-table tr:last-child td { border-bottom: none; }\n.iui-th-btn { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; border-radius: 6px; padding: 2px 4px; margin: -2px -4px; color: inherit; }\n.iui-th-btn:hover { color: var(--iui-accent); }\n.iui-th-btn:focus-visible { outline: 2px solid var(--iui-accent); outline-offset: 1px; }\n.iui-sort-ind { font-size: 0.85em; opacity: 0.75; }\n.iui-cell-check { width: 17px; height: 17px; accent-color: var(--iui-accent); cursor: pointer; }\n.iui-row-actions { white-space: nowrap; width: 1%; }\n.iui-add-row td { background: var(--iui-bg-hover); }\n.iui-add-row .iui-input { width: 100%; min-width: 70px; padding: 5px 7px; }\n.iui-table-dist { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; padding-top: 11px; border-top: 1px dashed var(--iui-border); }\n.iui-dist-head { display: flex; align-items: baseline; justify-content: space-between; gap: 6px 12px; flex-wrap: wrap; }\n.iui-dist-title { color: var(--iui-text); font-size: 0.9em; font-weight: 650; }\n.iui-dist-total { color: var(--iui-text-2); font-size: 0.84em; font-variant-numeric: tabular-nums; }\n.iui-dist-bar { display: flex; gap: 2px; width: 100%; height: 10px; border-radius: 999px; overflow: hidden; background: var(--iui-track); }\n.iui-dist-seg { display: block; flex: 0 1 auto; height: 100%; min-width: 3px; border-radius: 999px; }\n.iui-dist-legend { display: flex; flex-wrap: wrap; gap: 5px 14px; }\n.iui-dist-item { display: inline-flex; align-items: center; gap: 5px; min-width: 0; max-width: 100%; font-size: 0.84em; line-height: 1.5; color: var(--iui-text-2); }\n.iui-dist-dot { flex: 0 0 auto; width: 8px; height: 8px; border-radius: 50%; }\n.iui-dist-label { color: var(--iui-text); overflow-wrap: anywhere; }\n.iui-dist-val { font-variant-numeric: tabular-nums; white-space: nowrap; }\n.iui-dist-pct { color: var(--iui-text-3); font-variant-numeric: tabular-nums; white-space: nowrap; }\n.iui-dist-empty { color: var(--iui-text-3); font-size: 0.84em; }\n.iui-dist-c0 { background: var(--iui-dist-0); }\n.iui-dist-c1 { background: var(--iui-dist-1); }\n.iui-dist-c2 { background: var(--iui-dist-2); }\n.iui-dist-c3 { background: var(--iui-dist-3); }\n.iui-dist-c4 { background: var(--iui-dist-4); }\n.iui-dist-c5 { background: var(--iui-dist-5); }\n.iui-dist-c6 { background: var(--iui-dist-6); }\n.iui-dist-c7 { background: var(--iui-dist-7); }\n.iui-compare-grid { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(150px, 1fr); gap: 8px; overflow-x: auto; padding-bottom: 2px; }\n.iui-compare-col { border: 1px solid var(--iui-border); border-radius: 10px; padding: 8px; display: flex; flex-direction: column; gap: 6px; min-width: 0; }\n.iui-compare-col[data-preferred=\"true\"] { border-color: var(--iui-accent); box-shadow: 0 0 0 1px var(--iui-accent) inset; }\n.iui-compare-head { display: flex; flex-direction: column; gap: 3px; align-items: flex-start; }\n.iui-compare-name { font-weight: 650; }\n.iui-compare-sub { color: var(--iui-text-2); font-size: 0.82em; }\n.iui-compare-cell {\n  font: inherit; text-align: left; color: inherit; background: transparent;\n  border: 1px solid transparent; border-radius: 8px; padding: 6px 7px;\n  cursor: pointer; display: flex; flex-direction: column; gap: 2px; width: 100%;\n  -webkit-tap-highlight-color: transparent;\n}\n.iui-compare-cell:hover { background: var(--iui-bg-hover); }\n.iui-compare-cell:focus-visible { outline: 2px solid var(--iui-accent); outline-offset: 1px; }\n.iui-compare-cell[data-picked=\"true\"] { border-color: var(--iui-accent); background: var(--iui-bg-hover); }\n.iui-compare-crit { color: var(--iui-text-3); font-size: 0.78em; }\n.iui-compare-val { color: var(--iui-text); font-size: 0.9em; white-space: pre-wrap; }\n.iui-compare-note { margin-top: 9px; color: var(--iui-text-2); font-size: 0.85em; white-space: pre-wrap; }\n.iui-tl { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }\n.iui-tl-item { display: flex; align-items: flex-start; gap: 10px; padding: 7px 6px; border-radius: 10px; }\n.iui-tl-item:hover { background: var(--iui-bg-hover); }\n.iui-tl-check { flex: 0 0 auto; width: 18px; height: 18px; margin: 2px 0 0; accent-color: var(--iui-accent); cursor: pointer; }\n.iui-tl-body { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 2px; }\n.iui-tl-time { color: var(--iui-accent); font-size: 0.8em; font-weight: 600; font-variant-numeric: tabular-nums; }\n.iui-tl-title { color: var(--iui-text); }\n.iui-tl-text { color: var(--iui-text-2); font-size: 0.88em; white-space: pre-wrap; }\n.iui-tl-item[data-done=\"true\"] .iui-tl-title { color: var(--iui-text-3); text-decoration: line-through; }\n.iui-form { display: flex; flex-direction: column; gap: 12px; }\n.iui-field { display: flex; flex-direction: column; gap: 5px; }\n.iui-field-label { color: var(--iui-text); font-size: 0.9em; font-weight: 600; }\n.iui-req { color: var(--iui-error); margin-left: 2px; }\n.iui-field input.iui-input, .iui-field select.iui-input { width: 100%; }\n.iui-field-check { display: flex; align-items: center; gap: 9px; cursor: pointer; color: var(--iui-text); }\n.iui-field-check input { width: 18px; height: 18px; accent-color: var(--iui-accent); cursor: pointer; }\n.iui-form-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 2px; }\n.iui-form-success { color: var(--iui-success); font-size: 0.86em; font-weight: 600; }\n.iui-inline-error { color: var(--iui-error); font-size: 0.84em; margin-top: 2px; }\n.iui-fc-face {\n  display: flex; flex-direction: column; gap: 8px; align-items: center; justify-content: center;\n  text-align: center; width: 100%; min-height: 112px; padding: 14px;\n  font: inherit; color: var(--iui-text); background: var(--iui-bg-hover);\n  border: 1px solid var(--iui-border); border-radius: 12px; cursor: pointer;\n  white-space: pre-wrap; -webkit-tap-highlight-color: transparent;\n}\n.iui-fc-face:hover { border-color: var(--iui-border-strong); }\n.iui-fc-face:focus-visible { outline: 2px solid var(--iui-accent); outline-offset: 2px; }\n.iui-fc-side { font-size: 0.78em; color: var(--iui-text-3); letter-spacing: 0.04em; }\n.iui-fc-text { font-size: 1em; color: var(--iui-text); }\n.iui-fc-hint { font-size: 0.84em; color: var(--iui-text-2); }\n.iui-fc-actions { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; margin-top: 10px; }\n.iui-fc-count { color: var(--iui-text-2); font-size: 0.85em; font-variant-numeric: tabular-nums; padding: 0 4px; }\n.iui-cal-weekdays { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 3px; margin-bottom: 4px; }\n.iui-cal-wd { text-align: center; color: var(--iui-text-3); font-size: 0.78em; padding: 2px 0; }\n.iui-cal-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 3px; }\n.iui-cal-day {\n  position: relative; font: inherit; font-size: 0.88em; color: var(--iui-text);\n  background: transparent; border: 1px solid transparent; border-radius: 8px;\n  min-height: 36px; padding: 4px 0; cursor: pointer; font-variant-numeric: tabular-nums;\n  -webkit-tap-highlight-color: transparent;\n}\n.iui-cal-day:hover { background: var(--iui-bg-hover); }\n.iui-cal-day[data-selected=\"true\"] { background: var(--iui-accent); border-color: var(--iui-accent); color: var(--iui-on-accent); font-weight: 650; }\n.iui-cal-day[data-has-event=\"true\"]::after {\n  content: \"\"; position: absolute; left: 50%; bottom: 3px; width: 4px; height: 4px;\n  margin-left: -2px; border-radius: 50%; background: var(--iui-accent);\n}\n.iui-cal-day[data-selected=\"true\"][data-has-event=\"true\"]::after { background: var(--iui-on-accent); }\n.iui-cal-day:focus-visible { outline: 2px solid var(--iui-accent); outline-offset: 1px; }\n.iui-cal-pad { min-height: 36px; }\n.iui-cal-events { list-style: none; margin: 10px 0 0; padding: 0; display: flex; flex-direction: column; gap: 3px; }\n.iui-cal-event { display: flex; align-items: center; gap: 8px; padding: 4px 2px; font-size: 0.9em; }\n.iui-cal-date { color: var(--iui-accent); font-weight: 600; font-size: 0.86em; font-variant-numeric: tabular-nums; white-space: nowrap; }\n.iui-cal-title { flex: 1 1 auto; min-width: 0; color: var(--iui-text); }\n.iui-cal-selected { margin-top: 8px; color: var(--iui-text-2); font-size: 0.82em; }\n.iui-counter { display: flex; align-items: center; justify-content: center; gap: 12px; padding: 4px 0 2px; }\n.iui-counter-value { min-width: 70px; text-align: center; font-size: 1.7em; font-weight: 700; color: var(--iui-text); font-variant-numeric: tabular-nums; line-height: 1.2; }\n.iui-counter-unit { font-size: 0.55em; font-weight: 500; color: var(--iui-text-2); margin-left: 3px; }\n.iui-counter-foot { display: flex; justify-content: center; margin-top: 6px; }\n.iui-tabs { display: flex; gap: 4px; flex-wrap: wrap; border-bottom: 1px solid var(--iui-border); margin: 0 0 10px; }\n.iui-tab {\n  font: inherit; font-size: 0.9em; color: var(--iui-text-2); background: transparent;\n  border: none; border-bottom: 2px solid transparent; padding: 7px 10px; margin-bottom: -1px;\n  cursor: pointer; border-radius: 8px 8px 0 0; -webkit-tap-highlight-color: transparent;\n}\n.iui-tab:hover { color: var(--iui-text); background: var(--iui-bg-hover); }\n.iui-tab[aria-selected=\"true\"] { color: var(--iui-accent); border-bottom-color: var(--iui-accent); font-weight: 600; }\n.iui-tab:focus-visible { outline: 2px solid var(--iui-accent); outline-offset: 1px; }\n.iui-tab-panel { color: var(--iui-text); white-space: pre-wrap; line-height: 1.6; padding: 0 2px; min-height: 1.2em; }\n.iui-acc { display: flex; flex-direction: column; gap: 4px; }\n.iui-acc-item { border: 1px solid var(--iui-border); border-radius: 10px; overflow: hidden; }\n.iui-acc-btn {\n  width: 100%; font: inherit; color: var(--iui-text); background: transparent; border: none;\n  text-align: left; padding: 10px 12px; cursor: pointer; display: flex; align-items: center;\n  justify-content: space-between; gap: 10px; -webkit-tap-highlight-color: transparent;\n}\n.iui-acc-btn:hover { background: var(--iui-bg-hover); }\n.iui-acc-btn:focus-visible { outline: 2px solid var(--iui-accent); outline-offset: -2px; }\n.iui-acc-title { font-weight: 600; font-size: 0.93em; min-width: 0; }\n.iui-acc-chev { flex: 0 0 auto; color: var(--iui-text-3); transition: transform 0.18s ease; }\n.iui-acc-item[data-open=\"true\"] .iui-acc-chev { transform: rotate(180deg); }\n.iui-acc-panel { padding: 0 12px 11px; color: var(--iui-text-2); font-size: 0.9em; white-space: pre-wrap; line-height: 1.6; }\n@media (max-width: 560px) {\n  .iui-card { margin: 8px 0 2px; padding: 13px 13px 12px; border-radius: 12px; font-size: 0.95em; }\n  .iui-doc-list { gap: 8px; }\n  .iui-doc-list .iui-card { margin: 0; }\n  .iui-item-label { min-height: 42px; align-items: center; padding: 8px 8px; gap: 12px; }\n  .iui-item-row .iui-icon-btn { width: 34px; height: 34px; }\n  .iui-checkbox { width: 22px; height: 22px; margin-top: 0; }\n  .iui-subtitle { margin-left: 27px; }\n  .iui-notice-card { padding: 11px 13px; }\n  .iui-btn { min-height: 38px; }\n  .iui-btn-icon { width: 36px; height: 36px; }\n  .iui-btn-small { min-height: 34px; }\n  .iui-table th, .iui-table td { padding: 7px 7px; }\n  .iui-cal-day, .iui-cal-pad { min-height: 38px; }\n  .iui-compare-grid { grid-auto-columns: minmax(150px, 1fr); }\n}\n@media (prefers-reduced-motion: reduce) {\n  .iui-root *, .iui-root *::before, .iui-root *::after { transition: none !important; animation: none !important; }\n}\n"/*__IUI_CSS_END__*/;

      /* ------------------------------------------------------------------ *
       * Small helpers
       * ------------------------------------------------------------------ */
      function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
      function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
      function toText(v) { return v === null || v === undefined ? '' : String(v); }
      function clamp(n, min, max) { n = Number(n); if (!isFinite(n)) n = min; if (n < min) n = min; if (n > max) n = max; return n; }
      function pad2(n) { return n < 10 ? '0' + n : String(n); }
      function friendlyError(error, fallback) {
        if (error && typeof error.message === 'string' && error.message) return error.message;
        return fallback || '操作失败，请稍后重试';
      }
      function systemPrefersDark() {
        try { return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return false; }
      }

      function postApi(path, body, signal) {
        var init = {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-dsh-interactive-ui': '1' },
          body: JSON.stringify(body)
        };
        if (signal) init.signal = signal;
        return fetch(API_BASE + path, init).then(function (res) {
          return res.json().catch(function () { return null; }).then(function (data) {
            return { ok: res.ok, status: res.status, data: data };
          });
        });
      }

      function getFenceSessionId(props) {
        if (!props) return '';
        var raw = props.sessionId !== undefined && props.sessionId !== null ? props.sessionId : props.iuiSessionId;
        return raw === undefined || raw === null ? '' : String(raw);
      }

      function readMessageId(element) {
        if (!element) return '';
        var holder = null;
        try {
          if (typeof element.closest === 'function') {
            holder = element.closest('[data-chat-node-key]') || element.closest('[data-chat-anchor-key]');
          }
          if (!holder && element.parentElement && typeof element.parentElement.closest === 'function') {
            holder = element.parentElement.closest('[data-chat-node-key]') || element.parentElement.closest('[data-chat-anchor-key]');
          }
        } catch (e) { holder = null; }
        if (!holder || typeof holder.getAttribute !== 'function') return '';
        return toText(holder.getAttribute('data-chat-node-key') || holder.getAttribute('data-chat-anchor-key'));
      }

      function installStyles() {
        var el = document.getElementById(STYLE_ID);
        if (!el) {
          el = document.createElement('style');
          el.id = STYLE_ID;
          el.setAttribute('data-iui-owned', 'true');
          (document.head || document.documentElement).appendChild(el);
        } else if (el.textContent !== CSS) {
          el.textContent = CSS;
        }
        if (!el.textContent) el.textContent = CSS;
      }

      /* ------------------------------------------------------------------ *
       * Unified component registry (12 canonical types)
       * ------------------------------------------------------------------ */
      var TYPE_LABELS = {
        checklist: '清单', progress: '进度条', selection: '选择', table: '表格',
        comparison: '对比', timeline: '时间线', form: '表单', flashcard: '记忆卡片',
        calendar: '日历', counter: '计数器', tabs: '标签页', accordion: '折叠面板'
      };
      var LEGACY_TYPES = { interactive_checklist: '清单', interactive_progress: '进度条' };
      var registry = new Map();

      function registerComponent(def) {
        if (!isObj(def) || typeof def.type !== 'string' || !def.type) throw new TypeError('registerComponent: type is required');
        if (typeof def.render !== 'function') throw new TypeError('registerComponent: render function is required');
        if (registry.has(def.type)) throw new Error('component already registered: ' + def.type);
        registry.set(def.type, {
          type: def.type,
          label: typeof def.label === 'string' && def.label ? def.label : def.type,
          render: def.render,
          builtin: false
        });
        return function unregister() {
          var cur = registry.get(def.type);
          if (cur && cur.render === def.render) registry.delete(def.type);
        };
      }
      function registerBuiltin(type, label, render) {
        registry.set(type, { type: type, label: label, render: render, builtin: true });
      }
      function getComponent(type) { return registry.get(type) || null; }
      function hasComponent(type) { return registry.has(type); }
      function listComponents() {
        return Array.from(registry.values()).map(function (e) { return { type: e.type, label: e.label, builtin: e.builtin }; });
      }

      /* ------------------------------------------------------------------ *
       * Icons / shared primitives
       * ------------------------------------------------------------------ */
      function Icon(props) {
        var type = props.type;
        var cls = props.className || 'iui-title-icon';
        var common = {
          className: cls, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
          strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
          'aria-hidden': 'true', focusable: 'false'
        };
        function paths(list) { return list.map(function (d, i) { return h('path', { key: i, d: d }); }); }
        var children;
        switch (type) {
          case 'checklist':
            children = [h('rect', { key: 'r', x: 3, y: 3, width: 18, height: 18, rx: 5 }), h('path', { key: 'p', d: 'M8 12.2l2.6 2.6L16 9.2' })];
            break;
          case 'progress':
            children = paths(['M4 19v-6', 'M10 19V5', 'M16 19v-7', 'M22 19H2']);
            break;
          case 'selection':
            children = [h('circle', { key: 'c1', cx: 12, cy: 12, r: 9 }), h('circle', { key: 'c2', cx: 12, cy: 12, r: 3, fill: 'currentColor', stroke: 'none' })];
            break;
          case 'table':
            children = [h('rect', { key: 'r', x: 3, y: 4, width: 18, height: 16, rx: 2 })].concat(paths(['M3 10h18', 'M3 15h18', 'M9 4v16', 'M15 4v16']));
            break;
          case 'comparison':
            children = [h('rect', { key: 'a', x: 3, y: 4, width: 7, height: 16, rx: 2 }), h('rect', { key: 'b', x: 14, y: 4, width: 7, height: 16, rx: 2 })];
            break;
          case 'timeline':
            children = [h('circle', { key: 'c1', cx: 5, cy: 6, r: 1.5, fill: 'currentColor', stroke: 'none' }), h('circle', { key: 'c2', cx: 5, cy: 12, r: 1.5, fill: 'currentColor', stroke: 'none' }), h('circle', { key: 'c3', cx: 5, cy: 18, r: 1.5, fill: 'currentColor', stroke: 'none' })].concat(paths(['M11 6h9', 'M11 12h9', 'M11 18h9']));
            break;
          case 'form':
            children = [h('rect', { key: 'r', x: 3, y: 3, width: 18, height: 18, rx: 3 })].concat(paths(['M8 8h8', 'M8 12h8', 'M8 16h5']));
            break;
          case 'flashcard':
            children = paths(['M7 3h12a2 2 0 0 1 2 2v12', 'M4 7h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z']);
            break;
          case 'calendar':
            children = [h('rect', { key: 'r', x: 3, y: 5, width: 18, height: 16, rx: 2 })].concat(paths(['M3 10h18', 'M8 3v4', 'M16 3v4']));
            break;
          case 'counter':
            children = paths(['M9 4L7 20', 'M17 4l-2 16', 'M4 9h16', 'M3 15h16']);
            break;
          case 'tabs':
            children = paths(['M3 6h7l2 3h9v10H3z']);
            break;
          case 'accordion':
            children = paths(['M4 6h16', 'M4 12h16', 'M4 18h16']);
            break;
          default:
            children = [h('circle', { key: 'c', cx: 12, cy: 12, r: 9 }), h('path', { key: 'p', d: 'M12 8v5M12 16h.01' })];
        }
        return h('svg', common, children);
      }

      function NoticeCard(props) {
        var kind = props.kind || 'notice';
        var children = [];
        if (props.loading) children.push(h('span', { key: 'spin', className: 'iui-spinner', 'aria-hidden': 'true' }));
        else children.push(h('span', { key: 'dot', className: 'iui-notice-dot', 'aria-hidden': 'true' }));
        children.push(h('span', { key: 'txt', className: 'iui-notice-text' }, toText(props.text)));
        return h('div', {
          className: 'iui-card iui-notice-card',
          'data-kind': kind,
          'data-iui-notice': kind,
          'data-iui-component-id': props.componentId,
          'data-iui-deleted': props.deleted === true ? 'true' : undefined,
          role: kind === 'error' ? 'alert' : (kind === 'loading' ? 'status' : undefined),
          'aria-live': kind === 'error' ? undefined : 'polite'
        }, children);
      }

      function StaticNotice(props) {
        return h('div', { className: 'iui-root', 'data-iui-status': props.status || 'error' },
          h(NoticeCard, { kind: props.kind || 'error', text: props.text, loading: props.loading === true })
        );
      }

      class ComponentBoundary extends React.Component {
        constructor(props) {
          super(props);
          this.state = { failed: false };
        }
        static getDerivedStateFromError() { return { failed: true }; }
        componentDidCatch(error) {
          try { console.error('[dsh-interactive-ui] component render failed:', error); } catch (e) { /* ignore */ }
        }
        componentDidUpdate(prevProps) {
          if (this.state.failed && prevProps.resetKey !== this.props.resetKey) {
            this.setState({ failed: false });
          }
        }
        render() {
          if (this.state.failed) {
            return h(NoticeCard, { kind: 'error', text: '这个交互组件暂时无法显示。', componentId: this.props.componentId });
          }
          return this.props.children;
        }
      }

      function Bar(props) {
        var percent = clamp(props.percent, 0, 100);
        var rounded = Math.round(percent);
        return h('div', {
          className: 'iui-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100,
          'aria-valuenow': rounded, 'data-iui-percent': String(rounded)
        }, h('div', { className: 'iui-bar-fill', style: { width: percent + '%' }, 'data-complete': props.complete === true ? 'true' : undefined }));
      }

      function CardShell(props) {
        var def = props.definition || {};
        var type = def.type || '';
        var title = toText(def.title) || TYPE_LABELS[type] || type || '交互组件';
        var badge = props.badge === undefined || props.badge === null || props.badge === '' ? null : h('span', { className: 'iui-badge' }, toText(props.badge));
        return h('section', {
          className: 'iui-card ' + (props.className || ''),
          'data-iui-type': type,
          'data-iui-component-id': props.componentId,
          'data-iui-comp-name': TYPE_LABELS[type] || type,
          'aria-label': title
        },
          h('div', { className: 'iui-head' }, h(Icon, { type: type }), h('h3', { className: 'iui-title' }, title), badge),
          def.description && props.showDescription !== false ? h('p', { className: 'iui-desc' }, toText(def.description)) : null,
          props.children
        );
      }

      /* ------------------------------------------------------------------ *
       * Legacy v1 components (raw interactive_checklist / interactive_progress)
       * ------------------------------------------------------------------ */
      function LegacyChecklistView(props) {
        var def = props.definition || {};
        var state = props.state || {};
        var list = Array.isArray(def.items) ? def.items : [];
        var checkedState = isObj(state.checked) ? state.checked : {};
        var done = 0;
        var itemsView = list.map(function (item) {
          var tid = toText(item.id);
          var checked = typeof checkedState[tid] === 'boolean' ? checkedState[tid] : item.checked === true;
          if (checked) done += 1;
          return h('li', { key: tid, className: 'iui-item', 'data-item-id': tid, 'data-checked': checked ? 'true' : 'false' },
            h('label', { className: 'iui-item-label' },
              h('input', {
                type: 'checkbox', className: 'iui-checkbox', checked: checked, 'data-iui-item': tid,
                onChange: function (e) { props.dispatch(tid, e.target.checked); }
              }),
              h('span', { className: 'iui-item-text' }, toText(item.text))
            )
          );
        });
        var total = itemsView.length;
        var percent = total > 0 ? Math.round((done / total) * 100) : 0;
        var parts = [h('span', { className: 'iui-progress-count' }, done + '/' + total), h('span', { className: 'iui-progress-percent' }, percent + '%')];
        return h('section', {
          className: 'iui-card iui-checklist-card', 'data-iui-type': def.type, 'data-iui-component-id': props.componentId,
          'aria-label': toText(def.title) || '交互式清单'
        },
          h('div', { className: 'iui-head' }, h(Icon, { type: 'checklist' }), h('h3', { className: 'iui-title' }, toText(def.title) || '交互式清单'), h('span', { className: 'iui-badge' }, done + '/' + total)),
          toText(def.subtitle) ? h('p', { className: 'iui-subtitle' }, toText(def.subtitle)) : null,
          total > 0 ? h('ul', { className: 'iui-list' }, itemsView) : h('div', { className: 'iui-empty' }, '暂无条目'),
          h('div', { className: 'iui-progress' },
            h('div', { className: 'iui-progress-head' }, h('span', null, '完成进度'), h('span', { className: 'iui-progress-meta' }, parts)),
            h(Bar, { percent: percent, complete: total > 0 && done === total })
          )
        );
      }

      function LegacyProgressView(props) {
        var def = props.definition || {};
        var state = props.state || {};
        var max = typeof def.max === 'number' && def.max > 0 ? def.max : 100;
        var raw = typeof state.value === 'number' ? state.value : (typeof def.value === 'number' ? def.value : 0);
        var value = clamp(raw, 0, max);
        var percent = max > 0 ? Math.round((value / max) * 100) : 0;
        return h('section', {
          className: 'iui-card iui-progress-card', 'data-iui-type': def.type, 'data-iui-component-id': props.componentId,
          'aria-label': toText(def.title) || '交互式进度条'
        },
          h('div', { className: 'iui-head' }, h(Icon, { type: 'progress' }), h('h3', { className: 'iui-title' }, toText(def.title) || '交互式进度条'), h('span', { className: 'iui-badge' }, percent + '%')),
          h('div', { className: 'iui-progress-body' },
            toText(def.subtitle) ? h('p', { className: 'iui-subtitle' }, toText(def.subtitle)) : null,
            h('div', { className: 'iui-progress-numbers' }, h('strong', null, value + ' / ' + max), h('span', null, percent + '%')),
            h('div', { className: 'iui-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': max, 'aria-valuenow': value },
              h('div', { className: 'iui-bar-fill', style: { width: percent + '%' } })
            )
          )
        );
      }
      registerBuiltin('interactive_checklist', '交互式清单（旧版）', LegacyChecklistView);
      registerBuiltin('interactive_progress', '交互式进度条（旧版）', LegacyProgressView);

      /* ------------------------------------------------------------------ *
       * V2 component views
       * ------------------------------------------------------------------ */
      function effectiveChecklist(def, state) {
        var removed = new Set(Array.isArray(state.removed) ? state.removed : []);
        var checkedMap = isObj(state.checked) ? state.checked : {};
        var items = [];
        var base = Array.isArray(def.items) ? def.items : [];
        for (var i = 0; i < base.length; i++) {
          var it = base[i];
          if (!it || removed.has(it.id)) continue;
          items.push({ id: it.id, text: toText(it.text), checked: typeof checkedMap[it.id] === 'boolean' ? checkedMap[it.id] : it.checked === true, custom: false });
        }
        var custom = Array.isArray(state.customItems) ? state.customItems : [];
        for (var j = 0; j < custom.length; j++) {
          var c = custom[j];
          if (!isObj(c) || typeof c.id !== 'string' || typeof c.text !== 'string') continue;
          if (items.some(function (x) { return x.id === c.id; })) continue;
          items.push({ id: c.id, text: c.text, checked: typeof checkedMap[c.id] === 'boolean' ? checkedMap[c.id] : c.checked === true, custom: true });
        }
        return items;
      }

      function ChecklistView(props) {
        var def = props.definition || {};
        var state = props.state || {};
        var items = effectiveChecklist(def, state);
        var total = items.length;
        var done = items.filter(function (it) { return it.checked; }).length;
        var percent = total > 0 ? Math.round((done / total) * 100) : 0;
        var allowAdd = def.allow_add !== false;
        var allowRemove = def.allow_remove !== false;
        var addState = React.useState(false);
        var adding = addState[0], setAdding = addState[1];
        var textState = React.useState('');
        var newText = textState[0], setNewText = textState[1];
        var addErrorState = React.useState('');
        var addError = addErrorState[0], setAddError = addErrorState[1];

        function submitAdd() {
          var text = newText.trim();
          if (!text) { setAddError('先写点什么吧'); return; }
          setAddError('');
          var p = props.dispatch('add_item', { text: text });
          if (p && typeof p.then === 'function') {
            p.then(function (res) {
              if (res && res.ok) { setNewText(''); setAdding(false); }
              else setAddError(friendlyError(res && res.error, '添加失败'));
            });
          }
        }
        function onAddKey(e) {
          if (e.key === 'Enter') { e.preventDefault(); submitAdd(); }
          else if (e.key === 'Escape') { setAdding(false); setAddError(''); }
        }

        var itemsView = items.map(function (item) {
          var canRemove = allowRemove && total > 1;
          return h('li', { key: item.id, className: 'iui-item', 'data-item-id': item.id, 'data-checked': item.checked ? 'true' : 'false' },
            h('div', { className: 'iui-item-row' },
              h('label', { className: 'iui-item-label' },
                h('input', {
                  type: 'checkbox', className: 'iui-checkbox', checked: item.checked, 'data-iui-item': item.id,
                  onChange: function (e) { props.dispatch('toggle', { itemId: item.id, checked: e.target.checked }); }
                }),
                h('span', { className: 'iui-item-text' }, item.text)
              ),
              canRemove ? h('button', {
                type: 'button', className: 'iui-icon-btn iui-remove-btn', title: '删除条目', 'aria-label': '删除条目：' + item.text,
                'data-iui-remove': item.id, onClick: function () { props.dispatch('remove_item', { itemId: item.id }); }
              }, '×') : null
            )
          );
        });

        var addRow = null;
        if (allowAdd && adding) {
          addRow = h('div', { className: 'iui-inline-add' },
            h('input', {
              type: 'text', className: 'iui-input', placeholder: '新条目…', value: newText, maxLength: 120, 'aria-label': '新条目内容',
              'data-iui-add-input': 'true',
              onChange: function (e) { setNewText(e.target.value); }, onKeyDown: onAddKey
            }),
            h('button', { type: 'button', className: 'iui-btn iui-btn-small iui-btn-primary', 'data-iui-add-submit': 'true', onClick: submitAdd }, '添加'),
            h('button', { type: 'button', className: 'iui-btn iui-btn-small', onClick: function () { setAdding(false); setAddError(''); } }, '取消')
          );
        }
        return h(CardShell, { definition: def, componentId: props.componentId, badge: done + '/' + total, className: 'iui-checklist-card' },
          total > 0 ? h('ul', { className: 'iui-list' }, itemsView) : h('div', { className: 'iui-empty' }, '暂无条目'),
          addError ? h('div', { className: 'iui-inline-error', role: 'alert' }, addError) : null,
          allowAdd ? h('div', { className: 'iui-inline-add' },
            adding ? addRow : h('button', { type: 'button', className: 'iui-btn iui-btn-small', 'data-iui-add-btn': 'true', onClick: function () { setAdding(true); setAddError(''); } }, '+ 添加条目')
          ) : null,
          h('div', { className: 'iui-progress' },
            h('div', { className: 'iui-progress-head' },
              h('span', null, '完成进度'),
              h('span', { className: 'iui-progress-meta' }, h('span', { className: 'iui-progress-count' }, done + '/' + total), h('span', { className: 'iui-progress-percent' }, percent + '%'))
            ),
            h(Bar, { percent: percent, complete: total > 0 && done === total })
          )
        );
      }

      function ProgressView(props) {
        var def = props.definition || {};
        var state = props.state || {};
        var max = typeof def.max === 'number' && def.max > 0 ? def.max : 100;
        var raw = typeof state.value === 'number' ? state.value : (typeof def.value === 'number' ? def.value : 0);
        var value = clamp(raw, 0, max);
        var percent = max > 0 ? Math.round((value / max) * 100) : 0;
        var round = function (n) { return Math.round(n * 100) / 100; };
        var step = max <= 10 ? 0.5 : 1;
        var editable = def.editable !== false;
        var controls = editable ? h('div', { className: 'iui-progress-edit' },
          h('button', { type: 'button', className: 'iui-btn iui-btn-small iui-btn-icon', 'aria-label': '减少', 'data-iui-progress-dec': 'true', onClick: function () { props.dispatch('decrement', { delta: 1 }); } }, '−'),
          h('input', {
            type: 'range', min: 0, max: max, step: step, value: value, 'aria-label': '进度数值', 'data-iui-progress-range': 'true',
            onChange: function (e) { props.dispatch('set_value', { value: Number(e.target.value) }); }
          }),
          h('button', { type: 'button', className: 'iui-btn iui-btn-small iui-btn-icon', 'aria-label': '增加', 'data-iui-progress-inc': 'true', onClick: function () { props.dispatch('increment', { delta: 1 }); } }, '+')
        ) : null;
        return h(CardShell, { definition: def, componentId: props.componentId, badge: percent + '%', className: 'iui-progress-card' },
          h('div', { className: 'iui-progress-body' },
            toText(def.label) ? h('p', { className: 'iui-subtitle' }, toText(def.label)) : null,
            h('div', { className: 'iui-progress-numbers' }, h('strong', { 'data-iui-progress-value': 'true' }, String(round(value)) + ' / ' + String(round(max))), h('span', null, percent + '%')),
            h(Bar, { percent: percent, complete: value >= max })
          ),
          controls
        );
      }

      function SelectionView(props) {
        var def = props.definition || {};
        var state = props.state || {};
        var options = Array.isArray(def.options) ? def.options : [];
        var selected = Array.isArray(state.selected) ? state.selected.filter(function (id) { return options.some(function (o) { return o.id === id; }); }) : [];
        var multi = def.multiple === true;
        var badge = selected.length ? (multi ? '已选 ' + selected.length : '已选 1 项') : '未选择';
        var list = options.map(function (opt) {
          var isSel = selected.indexOf(opt.id) !== -1;
          return h('li', { key: opt.id, className: 'iui-choice', 'data-option-id': opt.id, 'data-selected': isSel ? 'true' : 'false' },
            h('label', { className: 'iui-choice-label-row' },
              h('input', {
                type: multi ? 'checkbox' : 'radio', name: 'iui-sel-' + props.componentId, className: 'iui-choice-input',
                checked: isSel, 'data-iui-option': opt.id,
                onChange: function (e) {
                  if (multi) props.dispatch('select', { optionId: opt.id, selected: e.target.checked });
                  else props.dispatch('select', { optionId: opt.id });
                }
              }),
              h('span', { className: 'iui-choice-body' },
                h('span', { className: 'iui-choice-label' }, toText(opt.label)),
                toText(opt.description) ? h('span', { className: 'iui-choice-desc' }, toText(opt.description)) : null
              )
            )
          );
        });
        return h(CardShell, { definition: def, componentId: props.componentId, badge: badge },
          list.length ? h('ul', { className: 'iui-choice-list' }, list) : h('div', { className: 'iui-empty' }, '暂无选项'),
          multi ? null : h('div', { className: 'iui-compare-note' }, def.required ? '单选（必选）' : '单选，可再次点击取消')
        );
      }

      function effectiveTableRows(def, state) {
        var removed = new Set(Array.isArray(state.removedRows) ? state.removedRows : []);
        var checkedMap = isObj(state.checked) ? state.checked : {};
        var columns = Array.isArray(def.columns) ? def.columns : [];
        var rows = [];
        var base = Array.isArray(def.rows) ? def.rows : [];
        function normalizeCells(cells) {
          var out = {};
          for (var i = 0; i < columns.length; i++) {
            var v = isObj(cells) ? cells[columns[i].id] : '';
            out[columns[i].id] = v === null || v === undefined ? '' : String(v);
          }
          return out;
        }
        for (var i = 0; i < base.length; i++) {
          var r = base[i];
          if (!r || removed.has(r.id)) continue;
          rows.push({ id: r.id, cells: normalizeCells(r.cells), checked: checkedMap[r.id] === true, custom: false });
        }
        var custom = Array.isArray(state.customRows) ? state.customRows : [];
        for (var j = 0; j < custom.length; j++) {
          var c = custom[j];
          if (!isObj(c) || typeof c.id !== 'string') continue;
          if (rows.some(function (x) { return x.id === c.id; })) continue;
          rows.push({ id: c.id, cells: normalizeCells(c.cells), checked: checkedMap[c.id] === true, custom: true });
        }
        var sort = isObj(state.sort) && columns.some(function (col) { return col.id === state.sort.columnId; }) ? state.sort : null;
        if (sort) {
          rows = rows.slice().sort(function (a, b) {
            var av = String(a.cells[sort.columnId] == null ? '' : a.cells[sort.columnId]);
            var bv = String(b.cells[sort.columnId] == null ? '' : b.cells[sort.columnId]);
            var cmp = av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
            return sort.direction === 'desc' ? -cmp : cmp;
          });
        }
        return rows;
      }

      function parseLeadingNumber(text) {
        if (typeof text !== 'string') return null;
        var match = /^\s*([0-9]+(?:\.[0-9]+)?)/.exec(text);
        if (!match) return null;
        var value = Number(match[1]);
        return isFinite(value) && value > 0 ? value : null;
      }

      function formatDistNumber(value) {
        if (!isFinite(value)) return '0';
        if (Math.abs(value - Math.round(value)) < 0.00005) return String(Math.round(value));
        return String(Math.round(value * 100) / 100);
      }

      function tableDistribution(def, rows) {
        var summary = isObj(def.summary) ? def.summary : null;
        if (!summary || typeof summary.groupBy !== 'string' || typeof summary.valueColumn !== 'string') return null;
        var columns = Array.isArray(def.columns) ? def.columns : [];
        var groupCol = columns.filter(function (col) { return col && col.id === summary.groupBy; })[0];
        var valueCol = columns.filter(function (col) { return col && col.id === summary.valueColumn; })[0];
        if (!groupCol || !valueCol) return null;
        var order = [];
        var sums = {};
        var total = 0;
        for (var i = 0; i < rows.length; i++) {
          var row = rows[i];
          var value = parseLeadingNumber(toText(row.cells ? row.cells[summary.valueColumn] : ''));
          if (value === null) continue;
          var rawGroup = toText(row.cells ? row.cells[summary.groupBy] : '').trim();
          var group = rawGroup.length > 0 ? rawGroup : '未分类';
          if (!hasOwn.call(sums, group)) { sums[group] = 0; order.push(group); }
          sums[group] += value;
          total += value;
        }
        var groups = order.map(function (group) { return { group: group, value: sums[group] }; });
        groups.sort(function (a, b) { return (b.value - a.value) || a.group.localeCompare(b.group, 'zh-CN'); });
        for (var g = 0; g < groups.length; g++) groups[g].share = total > 0 ? groups[g].value / total : 0;
        return {
          title: toText(summary.title) || '分布统计',
          unit: toText(summary.unit),
          valueLabel: toText(valueCol.label) || summary.valueColumn,
          total: total,
          groups: groups
        };
      }

      function renderTableDistribution(def, rows) {
        var dist = tableDistribution(def, rows);
        if (!dist) return null;
        var unit = dist.unit;
        var head = h('div', { className: 'iui-dist-head' },
          h('span', { className: 'iui-dist-title' }, dist.title),
          h('span', { className: 'iui-dist-total', 'data-iui-dist-total': formatDistNumber(dist.total) },
            '合计 ' + formatDistNumber(dist.total) + (unit ? ' ' + unit : ''))
        );
        var body;
        if (!dist.groups.length) {
          body = h('div', { className: 'iui-dist-empty' }, '填写「' + dist.valueLabel + '」后自动统计');
        } else {
          var segments = dist.groups.map(function (item, index) {
            var pct = Math.round(item.share * 1000) / 10;
            var label = item.group + ' ' + formatDistNumber(item.value) + (unit ? ' ' + unit : '') + ' ' + pct + '%';
            return h('span', {
              key: item.group, className: 'iui-dist-seg iui-dist-c' + (index % 8), title: label,
              style: { width: (item.share * 100) + '%' },
              'data-iui-dist-group': item.group, 'data-iui-dist-value': formatDistNumber(item.value)
            });
          });
          var legend = dist.groups.map(function (item, index) {
            var pct = Math.round(item.share * 1000) / 10;
            return h('div', { key: item.group, className: 'iui-dist-item', 'data-iui-dist-item': item.group },
              h('span', { className: 'iui-dist-dot iui-dist-c' + (index % 8), 'aria-hidden': 'true' }),
              h('span', { className: 'iui-dist-label' }, item.group),
              h('span', { className: 'iui-dist-val' }, formatDistNumber(item.value) + (unit ? ' ' + unit : '')),
              h('span', { className: 'iui-dist-pct' }, pct + '%')
            );
          });
          body = h('div', null,
            h('div', { className: 'iui-dist-bar', role: 'img', 'aria-label': dist.title + '：合计 ' + formatDistNumber(dist.total) + (unit ? ' ' + unit : '') },
              segments),
            h('div', { className: 'iui-dist-legend' }, legend)
          );
        }
        return h('div', { className: 'iui-table-dist', 'data-iui-table-summary': 'true' }, head, body);
      }

      function TableView(props) {
        var def = props.definition || {};
        var state = props.state || {};
        var columns = Array.isArray(def.columns) ? def.columns : [];
        var rows = effectiveTableRows(def, state);
        var selectable = def.selectable !== false;
        var allowAdd = def.allow_add !== false;
        var allowRemove = def.allow_remove !== false;
        var sort = isObj(state.sort) && columns.some(function (col) { return col.id === state.sort.columnId; }) ? state.sort : null;
        var checkedCount = rows.filter(function (r) { return r.checked; }).length;
        var addState = React.useState(false);
        var adding = addState[0], setAdding = addState[1];
        var cellsState = React.useState({});
        var addCells = cellsState[0], setAddCells = cellsState[1];
        var errState = React.useState('');
        var addError = errState[0], setAddError = errState[1];

        function toggleSort(col) {
          if (sort && sort.columnId === col.id) {
            if (sort.direction === 'asc') props.dispatch('set_sort', { columnId: col.id, direction: 'desc' });
            else props.dispatch('set_sort', { columnId: null });
          } else {
            props.dispatch('set_sort', { columnId: col.id, direction: 'asc' });
          }
        }
        function submitAddRow() {
          var cells = {};
          for (var i = 0; i < columns.length; i++) cells[columns[i].id] = toText(addCells[columns[i].id]).trim();
          var nonEmpty = columns.some(function (col) { return cells[col.id] !== ''; });
          if (!nonEmpty) { setAddError('至少填写一个单元格'); return; }
          setAddError('');
          var p = props.dispatch('add_row', { cells: cells });
          if (p && typeof p.then === 'function') {
            p.then(function (res) {
              if (res && res.ok) { setAddCells({}); setAdding(false); }
              else setAddError(friendlyError(res && res.error, '添加失败'));
            });
          }
        }

        var headCells = [];
        if (selectable) headCells.push(h('th', { key: '__sel', scope: 'col', style: { width: '1%' } }, ''));
        for (var i = 0; i < columns.length; i++) {
          (function (col) {
            var active = sort && sort.columnId === col.id;
            var dir = active ? sort.direction : null;
            var ind = active ? (dir === 'desc' ? '↓' : '↑') : '↕';
            headCells.push(h('th', { key: col.id, scope: 'col', 'aria-sort': active ? (dir === 'desc' ? 'descending' : 'ascending') : 'none' },
              h('button', { type: 'button', className: 'iui-th-btn', 'data-iui-sort': col.id, title: '按「' + col.label + '」排序', onClick: function () { toggleSort(col); } },
                h('span', null, toText(col.label)), h('span', { className: 'iui-sort-ind', 'aria-hidden': 'true' }, ind))
            ));
          })(columns[i]);
        }
        if (allowRemove) headCells.push(h('th', { key: '__act', scope: 'col', style: { width: '1%' } }, ''));

        var bodyRows = rows.map(function (row) {
          var tds = [];
          if (selectable) {
            tds.push(h('td', { key: '__sel' }, h('input', {
              type: 'checkbox', className: 'iui-cell-check', checked: row.checked, 'aria-label': '选择该行', 'data-iui-row-check': row.id,
              onChange: function (e) { props.dispatch('toggle_row', { rowId: row.id, checked: e.target.checked }); }
            })));
          }
          for (var ci = 0; ci < columns.length; ci++) {
            tds.push(h('td', { key: columns[ci].id, 'data-col-id': columns[ci].id }, row.cells[columns[ci].id] || ''));
          }
          if (allowRemove) {
            tds.push(h('td', { key: '__act', className: 'iui-row-actions' }, h('button', {
              type: 'button', className: 'iui-icon-btn', title: '删除行', 'aria-label': '删除行', 'data-iui-row-remove': row.id,
              disabled: rows.length <= 1, onClick: function () { props.dispatch('remove_row', { rowId: row.id }); }
            }, '×')));
          }
          return h('tr', { key: row.id, 'data-row-id': row.id, 'data-checked': row.checked ? 'true' : 'false' }, tds);
        });
        if (!rows.length) {
          bodyRows.push(h('tr', { key: '__empty' }, h('td', { colSpan: Math.max(1, headCells.length), className: 'iui-empty' }, '暂无数据')));
        }
        if (adding) {
          var addTds = [];
          if (selectable) addTds.push(h('td', { key: '__sel' }));
          for (var ai = 0; ai < columns.length; ai++) {
            (function (col) {
              addTds.push(h('td', { key: col.id }, h('input', {
                type: 'text', className: 'iui-input', placeholder: toText(col.label), 'aria-label': toText(col.label), value: toText(addCells[col.id]),
                'data-iui-add-cell': col.id,
                onChange: function (e) { var next = Object.assign({}, addCells); next[col.id] = e.target.value; setAddCells(next); }
              })));
            })(columns[ai]);
          }
          if (allowRemove) addTds.push(h('td', { key: '__act', className: 'iui-row-actions' },
            h('button', { type: 'button', className: 'iui-btn iui-btn-small iui-btn-primary', 'data-iui-add-row-submit': 'true', onClick: submitAddRow }, '添加'),
            h('button', { type: 'button', className: 'iui-icon-btn', 'aria-label': '取消添加', onClick: function () { setAdding(false); setAddCells({}); setAddError(''); } }, '×')
          ));
          bodyRows.push(h('tr', { key: '__add', className: 'iui-add-row' }, addTds));
        }

        var badge = selectable ? checkedCount + '/' + rows.length + ' 已选' : rows.length + ' 行';
        return h(CardShell, { definition: def, componentId: props.componentId, badge: badge },
          h('div', { className: 'iui-table-wrap' },
            h('table', { className: 'iui-table', style: { minWidth: Math.max(240, columns.length * 92 + (selectable ? 40 : 0) + (allowRemove ? 40 : 0)) + 'px' } },
              h('thead', null, h('tr', null, headCells)), h('tbody', null, bodyRows))
          ),
          renderTableDistribution(def, rows),
          addError ? h('div', { className: 'iui-inline-error', role: 'alert' }, addError) : null,
          (allowAdd && !adding) ? h('div', { className: 'iui-inline-add' },
            h('button', { type: 'button', className: 'iui-btn iui-btn-small', 'data-iui-add-row-btn': 'true', onClick: function () { setAdding(true); setAddError(''); } }, '+ ' + (toText(def.add_label) || '添加一行'))
          ) : null
        );
      }

      function ComparisonView(props) {
        var def = props.definition || {};
        var state = props.state || {};
        var items = Array.isArray(def.items) ? def.items : [];
        var criteria = Array.isArray(def.criteria) ? def.criteria : [];
        var preferred = typeof state.preferred === 'string' ? state.preferred : '';
        var picks = isObj(state.picks) ? state.picks : {};
        var prefItem = items.filter(function (it) { return it.id === preferred; })[0];
        var badge = prefItem ? '已选：' + toText(prefItem.name) : '未选择';
        var cols = items.map(function (item) {
          var isPref = preferred === item.id;
          var cells = criteria.map(function (crit) {
            var picked = picks[crit.id] === item.id;
            var val = isObj(crit.values) && hasOwn(crit.values, item.id) ? crit.values[item.id] : '';
            return h('button', {
              key: crit.id, type: 'button', className: 'iui-compare-cell', 'data-iui-pick': item.id, 'data-criterion-id': crit.id,
              'data-picked': picked ? 'true' : 'false', 'aria-pressed': picked,
              onClick: function () { props.dispatch('pick', { itemId: item.id, criterionId: crit.id, selected: !picked }); }
            },
              h('span', { className: 'iui-compare-crit' }, toText(crit.label)),
              h('span', { className: 'iui-compare-val' }, toText(val) || '—')
            );
          });
          return h('div', { key: item.id, className: 'iui-compare-col', 'data-item-id': item.id, 'data-preferred': isPref ? 'true' : 'false' },
            h('div', { className: 'iui-compare-head' },
              h('span', { className: 'iui-compare-name' }, toText(item.name)),
              toText(item.subtitle) ? h('span', { className: 'iui-compare-sub' }, toText(item.subtitle)) : null,
              h('button', {
                type: 'button', className: 'iui-btn iui-btn-small' + (isPref ? ' iui-btn-primary' : ''), 'data-iui-pick-item': item.id,
                'aria-pressed': isPref, onClick: function () { props.dispatch('pick', { itemId: item.id }); }
              }, isPref ? '已选这个' : '选这个')
            ),
            cells
          );
        });
        return h(CardShell, { definition: def, componentId: props.componentId, badge: badge },
          items.length ? h('div', { className: 'iui-compare-grid' }, cols) : h('div', { className: 'iui-empty' }, '暂无对比项'),
          toText(def.note) ? h('div', { className: 'iui-compare-note' }, toText(def.note)) : null,
          h('div', { className: 'iui-compare-note' }, '点「选这个」选出整体更合适的方案；点任意一格可按该项对比挑选。')
        );
      }

      function effectiveTimeline(def, state) {
        var removed = new Set(Array.isArray(state.removedEvents) ? state.removedEvents : []);
        var doneMap = isObj(state.done) ? state.done : {};
        var events = [];
        var base = Array.isArray(def.events) ? def.events : [];
        for (var i = 0; i < base.length; i++) {
          var e = base[i];
          if (!e || removed.has(e.id)) continue;
          var done = typeof doneMap[e.id] === 'boolean' ? doneMap[e.id] : e.done === true;
          events.push({ id: e.id, time: toText(e.time), title: toText(e.title), text: toText(e.text), done: done, custom: false });
        }
        var custom = Array.isArray(state.customEvents) ? state.customEvents : [];
        for (var j = 0; j < custom.length; j++) {
          var c = custom[j];
          if (!isObj(c) || typeof c.id !== 'string' || typeof c.time !== 'string' || typeof c.title !== 'string') continue;
          if (events.some(function (x) { return x.id === c.id; })) continue;
          var cdone = typeof doneMap[c.id] === 'boolean' ? doneMap[c.id] : c.done === true;
          events.push({ id: c.id, time: c.time, title: c.title, text: toText(c.text), done: cdone, custom: true });
        }
        return events;
      }

      function TimelineView(props) {
        var def = props.definition || {};
        var state = props.state || {};
        var events = effectiveTimeline(def, state);
        var total = events.length;
        var done = events.filter(function (e) { return e.done; }).length;
        var allowAdd = def.allow_add !== false;
        var allowRemove = def.allow_remove !== false;
        var formState = React.useState({ time: '', title: '', text: '' });
        var form = formState[0], setForm = formState[1];
        var errState = React.useState('');
        var addError = errState[0], setAddError = errState[1];
        function update(field, value) { setForm(Object.assign({}, form, (function () { var o = {}; o[field] = value; return o; })())); }
        function submitAdd() {
          if (!form.time.trim() || !form.title.trim()) { setAddError('时间和标题都要填写'); return; }
          setAddError('');
          var p = props.dispatch('add_event', { time: form.time.trim(), title: form.title.trim(), text: form.text.trim() });
          if (p && typeof p.then === 'function') {
            p.then(function (res) {
              if (res && res.ok) setForm({ time: '', title: '', text: '' });
              else setAddError(friendlyError(res && res.error, '添加失败'));
            });
          }
        }
        var list = events.map(function (ev) {
          return h('li', { key: ev.id, className: 'iui-tl-item', 'data-event-id': ev.id, 'data-done': ev.done ? 'true' : 'false' },
            h('input', {
              type: 'checkbox', className: 'iui-tl-check', checked: ev.done, 'aria-label': '标记完成：' + ev.title, 'data-iui-event-check': ev.id,
              onChange: function (e) { props.dispatch('toggle', { eventId: ev.id, done: e.target.checked }); }
            }),
            h('div', { className: 'iui-tl-body' },
              h('span', { className: 'iui-tl-time' }, ev.time),
              h('span', { className: 'iui-tl-title' }, ev.title),
              ev.text ? h('span', { className: 'iui-tl-text' }, ev.text) : null
            ),
            allowRemove ? h('button', {
              type: 'button', className: 'iui-icon-btn', title: '删除事件', 'aria-label': '删除事件：' + ev.title, 'data-iui-event-remove': ev.id,
              onClick: function () { props.dispatch('remove_event', { eventId: ev.id }); }
            }, '×') : null
          );
        });
        return h(CardShell, { definition: def, componentId: props.componentId, badge: done + '/' + total },
          list.length ? h('ul', { className: 'iui-tl' }, list) : h('div', { className: 'iui-empty' }, '暂无事件'),
          addError ? h('div', { className: 'iui-inline-error', role: 'alert' }, addError) : null,
          allowAdd ? h('div', { className: 'iui-inline-add' },
            h('input', { type: 'text', className: 'iui-input', placeholder: '时间（如 09:00）', 'aria-label': '时间', value: form.time, maxLength: 40, 'data-iui-event-time': 'true', onChange: function (e) { update('time', e.target.value); } }),
            h('input', { type: 'text', className: 'iui-input', placeholder: '事件标题', 'aria-label': '事件标题', value: form.title, maxLength: 120, 'data-iui-event-title': 'true', onChange: function (e) { update('title', e.target.value); } }),
            h('input', { type: 'text', className: 'iui-input', placeholder: '补充说明（可选）', 'aria-label': '补充说明', value: form.text, maxLength: 500, 'data-iui-event-text': 'true', onChange: function (e) { update('text', e.target.value); } }),
            h('button', { type: 'button', className: 'iui-btn iui-btn-small iui-btn-primary', 'data-iui-event-add': 'true', onClick: submitAdd }, '添加事件')
          ) : null
        );
      }

      function defaultFormValue(field) {
        if (field && field.type === 'checkbox') return false;
        return '';
      }
      function initialFormDraft(fields, saved) {
        var out = {};
        for (var i = 0; i < fields.length; i++) {
          var f = fields[i];
          var v = hasOwn(saved, f.id) ? saved[f.id] : defaultFormValue(f);
          if (f.type === 'checkbox') out[f.id] = v === true;
          else out[f.id] = v === null || v === undefined ? '' : String(v);
        }
        return out;
      }
      function sameFormValue(a, b) {
        if (a === b) return true;
        return String(a === undefined || a === null ? '' : a) === String(b === undefined || b === null ? '' : b);
      }

      function FormView(props) {
        var def = props.definition || {};
        var fields = Array.isArray(def.fields) ? def.fields : [];
        var saved = isObj(props.state && props.state.values) ? props.state.values : {};
        var draftRef = React.useRef(null);
        var dirtyRef = React.useRef(null);
        var timersRef = React.useRef(null);
        var draftState = React.useState(null);
        var draft = draftState[0], setDraftState = draftState[1];
        if (draftRef.current === null) {
          draftRef.current = initialFormDraft(fields, saved);
          dirtyRef.current = new Set();
          timersRef.current = {};
        }
        if (draft === null) draft = draftRef.current;
        var errState = React.useState('');
        var formError = errState[0], setFormError = errState[1];

        function setDraft(next) { draftRef.current = next; setDraftState(next); }
        function stopTimer(fieldId) {
          var timers = timersRef.current;
          if (timers[fieldId]) { clearTimeout(timers[fieldId]); delete timers[fieldId]; }
        }
        function flushField(field) {
          stopTimer(field.id);
          if (!dirtyRef.current.has(field.id)) return null;
          dirtyRef.current.delete(field.id);
          var raw = draftRef.current[field.id];
          var value;
          if (field.type === 'checkbox') value = raw === true;
          else if (field.type === 'number') value = raw === '' || raw === null || raw === undefined ? null : Number(raw);
          else value = raw === null || raw === undefined ? '' : String(raw);
          if (field.type === 'number' && typeof value === 'number' && !isFinite(value)) value = null;
          return props.dispatch('set_field', { fieldId: field.id, value: value });
        }
        function setField(field, value, immediate) {
          var next = Object.assign({}, draftRef.current);
          next[field.id] = value;
          setDraft(next);
          dirtyRef.current.add(field.id);
          if (immediate) { flushField(field); return; }
          var timers = timersRef.current;
          if (timers[field.id]) clearTimeout(timers[field.id]);
          timers[field.id] = setTimeout(function () { flushField(field); }, 450);
        }
        function submitForm(e) {
          if (e && typeof e.preventDefault === 'function') e.preventDefault();
          var pending = [];
          for (var i = 0; i < fields.length; i++) {
            var p = flushField(fields[i]);
            if (p && typeof p.then === 'function') pending.push(p);
          }
          var run = function () { return props.dispatch('submit', {}); };
          var chain = pending.length ? Promise.all(pending.map(function (x) { return x.catch(function () {}); })).then(run) : run();
          chain.then(function (res) {
            if (!res || res.ok !== true) setFormError(friendlyError(res && res.error, '提交失败，请检查填写内容'));
            else setFormError('');
          });
        }
        function resetForm() {
          var timers = timersRef.current;
          for (var k in timers) if (hasOwn(timers, k)) { clearTimeout(timers[k]); delete timers[k]; }
          dirtyRef.current.clear();
          setFormError('');
          setDraft(initialFormDraft(fields, {}));
          props.dispatch('reset', {});
        }

        var submitted = props.state && props.state.submitted === true;
        var valuesKey = JSON.stringify(saved);
        var fieldIdsKey = fields.map(function (f) { return f.id; }).join('\u0001');
        React.useEffect(function () {
          var next = Object.assign({}, draftRef.current);
          var changed = false;
          for (var i = 0; i < fields.length; i++) {
            var f = fields[i];
            if (dirtyRef.current.has(f.id)) continue;
            var v = hasOwn(saved, f.id) ? saved[f.id] : defaultFormValue(f);
            var draftV = f.type === 'checkbox' ? next[f.id] === true : (next[f.id] === null || next[f.id] === undefined ? '' : String(next[f.id]));
            var savedV = f.type === 'checkbox' ? v === true : (v === null || v === undefined ? '' : String(v));
            if (draftV !== savedV) { next[f.id] = savedV; changed = true; }
          }
          if (changed) { draftRef.current = next; setDraftState(next); }
        }, [valuesKey, fieldIdsKey]);
        React.useEffect(function () {
          return function () {
            var timers = timersRef.current;
            if (!timers) return;
            for (var k in timers) if (hasOwn(timers, k)) clearTimeout(timers[k]);
          };
        }, []);

        var inputs = fields.map(function (field) {
          var id = 'iui-' + props.componentId + '-' + field.id;
          var req = field.required === true ? h('span', { className: 'iui-req', 'aria-hidden': 'true' }, '*') : null;
          var val = draft[field.id];
          if (field.type === 'checkbox') {
            return h('div', { key: field.id, className: 'iui-field', 'data-field-id': field.id },
              h('label', { className: 'iui-field-check', htmlFor: id },
                h('input', { id: id, type: 'checkbox', checked: val === true, 'data-iui-field': field.id, onChange: function (e) { setField(field, e.target.checked, true); } }),
                h('span', null, toText(field.label), req)
              )
            );
          }
          var control;
          if (field.type === 'textarea') {
            control = h('textarea', {
              id: id, className: 'iui-input', 'data-iui-field': field.id, value: toText(val), placeholder: toText(field.placeholder),
              maxLength: field.maxLength || undefined, rows: 3,
              onChange: function (e) { setField(field, e.target.value, false); }, onBlur: function () { flushField(field); }
            });
          } else if (field.type === 'select') {
            var options = Array.isArray(field.options) ? field.options : [];
            var opts = [h('option', { key: '__ph', value: '' }, field.placeholder ? toText(field.placeholder) : '请选择')];
            for (var oi = 0; oi < options.length; oi++) {
              var opt = options[oi];
              var ov = isObj(opt) ? opt.value : opt;
              var ol = isObj(opt) ? (opt.label || opt.value) : opt;
              opts.push(h('option', { key: String(ov), value: String(ov) }, toText(ol)));
            }
            control = h('select', {
              id: id, className: 'iui-input', 'data-iui-field': field.id, value: toText(val),
              onChange: function (e) { setField(field, e.target.value, true); }
            }, opts);
          } else if (field.type === 'number') {
            control = h('input', {
              id: id, type: 'number', className: 'iui-input', 'data-iui-field': field.id, value: toText(val), placeholder: toText(field.placeholder),
              min: field.min !== undefined && field.min !== null ? field.min : undefined,
              max: field.max !== undefined && field.max !== null ? field.max : undefined,
              step: field.step !== undefined && field.step !== null ? field.step : 'any',
              onChange: function (e) { setField(field, e.target.value, false); }, onBlur: function () { flushField(field); }
            });
          } else if (field.type === 'date') {
            control = h('input', {
              id: id, type: 'date', className: 'iui-input', 'data-iui-field': field.id, value: toText(val),
              onChange: function (e) { setField(field, e.target.value, true); }
            });
          } else {
            control = h('input', {
              id: id, type: 'text', className: 'iui-input', 'data-iui-field': field.id, value: toText(val), placeholder: toText(field.placeholder),
              maxLength: field.maxLength || undefined,
              onChange: function (e) { setField(field, e.target.value, false); }, onBlur: function () { flushField(field); }
            });
          }
          return h('div', { key: field.id, className: 'iui-field', 'data-field-id': field.id },
            h('label', { className: 'iui-field-label', htmlFor: id }, toText(field.label), req),
            control
          );
        });

        return h(CardShell, { definition: def, componentId: props.componentId, badge: submitted ? '已提交' : null },
          h('form', { className: 'iui-form', noValidate: true, onSubmit: submitForm },
            fields.length ? inputs : h('div', { className: 'iui-empty' }, '这个表单没有填写项'),
            h('div', { className: 'iui-form-actions' },
              h('button', { type: 'submit', className: 'iui-btn iui-btn-primary', 'data-iui-submit': 'true' }, toText(def.submit_label) || '提交'),
              h('button', { type: 'button', className: 'iui-btn', 'data-iui-reset': 'true', onClick: resetForm }, '重置'),
              submitted ? h('span', { className: 'iui-form-success', role: 'status' }, '已提交') : null
            ),
            formError ? h('div', { className: 'iui-inline-error', role: 'alert' }, formError) : null
          )
        );
      }

      function FlashcardView(props) {
        var def = props.definition || {};
        var state = props.state || {};
        var cards = Array.isArray(def.cards) ? def.cards : [];
        var n = cards.length;
        var index = typeof state.index === 'number' && isFinite(state.index) ? Math.floor(state.index) : 0;
        index = clamp(index, 0, Math.max(0, n - 1));
        var flippedMap = isObj(state.flipped) ? state.flipped : {};
        var knownMap = isObj(state.known) ? state.known : {};
        var knownCount = cards.filter(function (c) { return knownMap[c.id] === true; }).length;
        if (!n) {
          return h(CardShell, { definition: def, componentId: props.componentId, badge: '0/0' }, h('div', { className: 'iui-empty' }, '暂无卡片'));
        }
        var card = cards[index] || {};
        var flipped = flippedMap[card.id] === true;
        var known = knownMap[card.id] === true;
        var face = flipped
          ? [h('span', { key: 'side', className: 'iui-fc-side' }, '背面'), h('span', { key: 'txt', className: 'iui-fc-text', 'data-iui-flashcard-back': 'true' }, toText(card.back))]
          : [h('span', { key: 'side', className: 'iui-fc-side' }, '正面'), h('span', { key: 'txt', className: 'iui-fc-text', 'data-iui-flashcard-front': 'true' }, toText(card.front))];
        return h(CardShell, { definition: def, componentId: props.componentId, badge: '记住 ' + knownCount + '/' + n },
          h('button', {
            type: 'button', className: 'iui-fc-face', 'data-iui-flashcard-face': 'true', 'data-flipped': flipped ? 'true' : 'false',
            'aria-label': flipped ? '点击翻回正面' : '点击翻转查看背面',
            onClick: function () { props.dispatch('flip', { cardId: card.id }); }
          }, face),
          toText(def.hint) ? h('div', { className: 'iui-compare-note', style: { textAlign: 'center' } }, toText(def.hint)) : null,
          h('div', { className: 'iui-fc-actions' },
            h('button', { type: 'button', className: 'iui-btn iui-btn-small', 'data-iui-flashcard-prev': 'true', onClick: function () { props.dispatch('prev', {}); } }, '上一张'),
            h('span', { className: 'iui-fc-count', 'data-iui-flashcard-count': 'true' }, (index + 1) + ' / ' + n),
            h('button', { type: 'button', className: 'iui-btn iui-btn-small', 'data-iui-flashcard-next': 'true', onClick: function () { props.dispatch('next', {}); } }, '下一张'),
            h('button', {
              type: 'button', className: 'iui-btn iui-btn-small' + (known ? ' iui-btn-primary' : ''), 'data-iui-flashcard-known': card.id,
              'aria-pressed': known, onClick: function () { props.dispatch('set_known', { cardId: card.id, known: !known }); }
            }, known ? '已记住' : '标记为记住')
          )
        );
      }

      function CalendarView(props) {
        var def = props.definition || {};
        var state = props.state || {};
        var month = typeof def.month === 'string' && /^\d{4}-\d{2}$/.test(def.month) ? def.month : '2026-01';
        var year = parseInt(month.slice(0, 4), 10);
        var mon = parseInt(month.slice(5, 7), 10);
        var daysInMonth = new Date(Date.UTC(year, mon, 0)).getUTCDate();
        var firstDow = new Date(Date.UTC(year, mon - 1, 1)).getUTCDay();
        var offset = (firstDow + 6) % 7;
        var selected = Array.isArray(state.selected) ? state.selected.filter(function (d) { return typeof d === 'string'; }) : [];
        var removed = new Set(Array.isArray(state.removedEvents) ? state.removedEvents : []);
        var events = [];
        var base = Array.isArray(def.events) ? def.events : [];
        for (var i = 0; i < base.length; i++) {
          var e = base[i];
          if (!e || removed.has(e.id)) continue;
          events.push({ id: e.id, date: toText(e.date), title: toText(e.title), custom: false });
        }
        var custom = Array.isArray(state.customEvents) ? state.customEvents : [];
        for (var j = 0; j < custom.length; j++) {
          var c = custom[j];
          if (!isObj(c) || typeof c.id !== 'string' || typeof c.date !== 'string' || typeof c.title !== 'string') continue;
          if (events.some(function (x) { return x.id === c.id; })) continue;
          events.push({ id: c.id, date: c.date, title: c.title, custom: true });
        }
        events.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
        var allowAdd = def.allow_add !== false;
        var allowRemove = def.allow_remove !== false;
        var dateState = React.useState('');
        var newDate = dateState[0], setNewDate = dateState[1];
        var titleState = React.useState('');
        var newTitle = titleState[0], setNewTitle = titleState[1];
        var errState = React.useState('');
        var addError = errState[0], setAddError = errState[1];
        function submitAddEvent() {
          if (!newDate) { setAddError('先选个日期'); return; }
          if (newDate.slice(0, 7) !== month) { setAddError('日期要在 ' + month + ' 里'); return; }
          if (!newTitle.trim()) { setAddError('给日程起个名字'); return; }
          setAddError('');
          var p = props.dispatch('add_event', { date: newDate, title: newTitle.trim() });
          if (p && typeof p.then === 'function') {
            p.then(function (res) { if (res && res.ok) { setNewTitle(''); setNewDate(''); } else setAddError(friendlyError(res && res.error, '添加失败')); });
          }
        }
        var eventDates = {};
        events.forEach(function (ev) { eventDates[ev.date] = true; });
        var cells = [];
        for (var b = 0; b < offset; b++) cells.push(h('div', { key: 'pad-' + b, className: 'iui-cal-pad', 'aria-hidden': 'true' }));
        for (var d = 1; d <= daysInMonth; d++) {
          (function (day) {
            var iso = month + '-' + pad2(day);
            var isSel = selected.indexOf(iso) !== -1;
            cells.push(h('button', {
              key: iso, type: 'button', className: 'iui-cal-day', 'data-date': iso,
              'data-selected': isSel ? 'true' : 'false', 'data-has-event': eventDates[iso] ? 'true' : 'false',
              'aria-pressed': isSel, 'aria-label': iso + (eventDates[iso] ? '，有日程' : ''),
              onClick: function () { props.dispatch('toggle_date', { date: iso }); }
            }, String(day)));
          })(d);
        }
        var weekdays = ['一', '二', '三', '四', '五', '六', '日'].map(function (w) { return h('div', { key: w, className: 'iui-cal-wd' }, w); });
        var eventList = events.map(function (ev) {
          return h('li', { key: ev.id, className: 'iui-cal-event', 'data-event-id': ev.id },
            h('span', { className: 'iui-cal-date' }, ev.date),
            h('span', { className: 'iui-cal-title' }, ev.title),
            allowRemove ? h('button', {
              type: 'button', className: 'iui-icon-btn', title: '删除日程', 'aria-label': '删除日程：' + ev.title, 'data-iui-cal-event-remove': ev.id,
              onClick: function () { props.dispatch('remove_event', { eventId: ev.id }); }
            }, '×') : null
          );
        });
        return h(CardShell, { definition: def, componentId: props.componentId, badge: '已选 ' + selected.length + ' 天 · ' + events.length + ' 个日程' },
          h('div', { className: 'iui-cal-weekdays' }, weekdays),
          h('div', { className: 'iui-cal-grid', role: 'grid', 'aria-label': month + ' 日历' }, cells),
          selected.length ? h('div', { className: 'iui-cal-selected' }, '已选日期：' + selected.join('、')) : null,
          eventList.length ? h('ul', { className: 'iui-cal-events' }, eventList) : h('div', { className: 'iui-empty' }, '这个月还没有日程'),
          addError ? h('div', { className: 'iui-inline-error', role: 'alert' }, addError) : null,
          allowAdd ? h('div', { className: 'iui-inline-add' },
            h('input', {
              type: 'date', className: 'iui-input', 'aria-label': '日程日期', value: newDate, min: month + '-01', max: month + '-' + pad2(daysInMonth),
              'data-iui-cal-date-input': 'true', onChange: function (e) { setNewDate(e.target.value); }
            }),
            h('input', {
              type: 'text', className: 'iui-input', placeholder: '新日程…', 'aria-label': '日程名称', value: newTitle, maxLength: 120,
              'data-iui-cal-title-input': 'true', onChange: function (e) { setNewTitle(e.target.value); }
            }),
            h('button', { type: 'button', className: 'iui-btn iui-btn-small iui-btn-primary', 'data-iui-cal-add': 'true', onClick: submitAddEvent }, '添加日程')
          ) : null
        );
      }

      function CounterView(props) {
        var def = props.definition || {};
        var state = props.state || {};
        var initial = typeof def.initial === 'number' ? def.initial : 0;
        var value = typeof state.value === 'number' ? state.value : initial;
        var min = typeof def.min === 'number' ? def.min : null;
        var max = typeof def.max === 'number' ? def.max : null;
        var step = typeof def.step === 'number' && def.step > 0 ? def.step : 1;
        var canDec = min === null || value > min;
        var canInc = max === null || value < max;
        var unit = toText(def.unit);
        return h(CardShell, { definition: def, componentId: props.componentId, badge: String(value) + (unit ? ' ' + unit : '') },
          h('div', { className: 'iui-counter' },
            h('button', { type: 'button', className: 'iui-btn iui-btn-icon', 'aria-label': '减少', 'data-iui-counter-dec': 'true', disabled: !canDec, onClick: function () { if (canDec) props.dispatch('decrement', { step: step }); } }, '−'),
            h('div', { className: 'iui-counter-value', 'data-iui-counter-value': 'true' }, String(value), unit ? h('span', { className: 'iui-counter-unit' }, unit) : null),
            h('button', { type: 'button', className: 'iui-btn iui-btn-icon', 'aria-label': '增加', 'data-iui-counter-inc': 'true', disabled: !canInc, onClick: function () { if (canInc) props.dispatch('increment', { step: step }); } }, '+')
          ),
          h('div', { className: 'iui-counter-foot' },
            h('button', { type: 'button', className: 'iui-btn iui-btn-small', 'data-iui-counter-reset': 'true', disabled: value === initial, onClick: function () { props.dispatch('reset', {}); } }, '重置')
          )
        );
      }

      function TabsView(props) {
        var def = props.definition || {};
        var state = props.state || {};
        var tabs = Array.isArray(def.tabs) ? def.tabs : [];
        var active = typeof state.active === 'string' ? state.active : '';
        var activeTab = tabs.filter(function (t) { return t.id === active; })[0] || tabs[0] || null;
        if (!tabs.length) return h(CardShell, { definition: def, componentId: props.componentId, badge: '0' }, h('div', { className: 'iui-empty' }, '暂无标签页'));
        var idx = tabs.indexOf(activeTab);
        var buttons = tabs.map(function (tab, i) {
          var isActive = activeTab && tab.id === activeTab.id;
          var tabId = 'iui-tab-' + props.componentId + '-' + tab.id;
          var panelId = 'iui-panel-' + props.componentId + '-' + tab.id;
          return h('button', {
            key: tab.id, type: 'button', role: 'tab', id: tabId, className: 'iui-tab', 'aria-selected': isActive ? 'true' : 'false',
            'aria-controls': panelId, tabIndex: isActive ? 0 : -1, 'data-iui-tab': tab.id,
            onClick: function () { props.dispatch('select_tab', { tabId: tab.id }); }
          }, toText(tab.label));
        });
        return h(CardShell, { definition: def, componentId: props.componentId, badge: (idx + 1) + '/' + tabs.length },
          h('div', { className: 'iui-tabs', role: 'tablist' }, buttons),
          h('div', {
            className: 'iui-tab-panel', role: 'tabpanel', id: 'iui-panel-' + props.componentId + '-' + activeTab.id,
            'aria-labelledby': 'iui-tab-' + props.componentId + '-' + activeTab.id, 'data-iui-tab-panel': activeTab.id
          }, toText(activeTab.content))
        );
      }

      function AccordionView(props) {
        var def = props.definition || {};
        var state = props.state || {};
        var sections = Array.isArray(def.sections) ? def.sections : [];
        var openMap = isObj(state.open) ? state.open : {};
        var openCount = 0;
        var items = sections.map(function (sec) {
          var isOpen = hasOwn(openMap, sec.id) ? openMap[sec.id] === true : sec.open === true;
          if (isOpen) openCount += 1;
          var btnId = 'iui-acc-btn-' + props.componentId + '-' + sec.id;
          var panelId = 'iui-acc-panel-' + props.componentId + '-' + sec.id;
          return h('div', { key: sec.id, className: 'iui-acc-item', 'data-section-id': sec.id, 'data-open': isOpen ? 'true' : 'false' },
            h('button', {
              type: 'button', id: btnId, className: 'iui-acc-btn', 'aria-expanded': isOpen ? 'true' : 'false', 'aria-controls': panelId,
              'data-iui-acc-btn': sec.id, onClick: function () { props.dispatch('toggle', { sectionId: sec.id, open: !isOpen }); }
            },
              h('span', { className: 'iui-acc-title' }, toText(sec.title)),
              h('span', { className: 'iui-acc-chev', 'aria-hidden': 'true' }, '▾')
            ),
            isOpen ? h('div', { id: panelId, className: 'iui-acc-panel', role: 'region', 'aria-labelledby': btnId, 'data-iui-acc-panel': sec.id }, toText(sec.content)) : null
          );
        });
        return h(CardShell, { definition: def, componentId: props.componentId, badge: '展开 ' + openCount + '/' + sections.length },
          sections.length ? h('div', { className: 'iui-acc' }, items) : h('div', { className: 'iui-empty' }, '暂无内容')
        );
      }

      /* Register the 12 canonical v2 components (order = display order for tooling). */
      var BUILTIN_VIEWS = [
        ['checklist', ChecklistView], ['progress', ProgressView], ['selection', SelectionView],
        ['table', TableView], ['comparison', ComparisonView], ['timeline', TimelineView],
        ['form', FormView], ['flashcard', FlashcardView], ['calendar', CalendarView],
        ['counter', CounterView], ['tabs', TabsView], ['accordion', AccordionView]
      ];
      BUILTIN_VIEWS.forEach(function (pair) {
        registerBuiltin(pair[0], TYPE_LABELS[pair[0]] || pair[0], pair[1]);
      });

      /* ------------------------------------------------------------------ *
       * Optimistic state reduction (mirrors server rules for instant UI)
       * Returns the same `state` object when no optimistic change is known.
       * ------------------------------------------------------------------ */
      function optimisticState(definition, state, action, params) {
        var def = definition || {};
        var cur = isObj(state) ? state : {};
        var p = isObj(params) ? params : {};
        switch (def.type) {
          case 'checklist': {
            if (action !== 'toggle') return cur;
            var items = effectiveChecklist(def, cur);
            var item = items.filter(function (x) { return x.id === p.itemId; })[0];
            if (!item) return cur;
            var next = typeof p.checked === 'boolean' ? p.checked : !item.checked;
            var checked = Object.assign({}, isObj(cur.checked) ? cur.checked : {});
            checked[p.itemId] = next;
            return Object.assign({}, cur, { checked: checked });
          }
          case 'progress': {
            var max = typeof def.max === 'number' && def.max > 0 ? def.max : 100;
            var curVal = typeof cur.value === 'number' ? cur.value : (typeof def.value === 'number' ? def.value : 0);
            var nv = curVal;
            if (action === 'set_value' || action === 'value') nv = Number(p.value);
            else if (action === 'increment' || action === 'decrement') {
              var delta = p.delta === undefined ? 1 : Number(p.delta);
              nv = curVal + (action === 'increment' ? delta : -delta);
            } else return cur;
            if (!isFinite(nv)) return cur;
            return Object.assign({}, cur, { value: clamp(nv, 0, max) });
          }
          case 'selection': {
            if (action !== 'select' || typeof p.optionId !== 'string') return cur;
            var options = Array.isArray(def.options) ? def.options : [];
            if (!options.some(function (o) { return o.id === p.optionId; })) return cur;
            var sel = Array.isArray(cur.selected) ? cur.selected.slice() : [];
            if (def.multiple === true) {
              var want = typeof p.selected === 'boolean' ? p.selected : sel.indexOf(p.optionId) === -1;
              sel = want ? (sel.indexOf(p.optionId) === -1 ? sel.concat([p.optionId]) : sel) : sel.filter(function (id) { return id !== p.optionId; });
            } else {
              if (p.selected === false) sel = [];
              else if (sel.indexOf(p.optionId) !== -1) { if (def.required !== true) sel = []; }
              else sel = [p.optionId];
            }
            return Object.assign({}, cur, { selected: sel });
          }
          case 'table': {
            if (action === 'toggle_row' && typeof p.rowId === 'string') {
              var rows = effectiveTableRows(def, cur);
              var row = rows.filter(function (r) { return r.id === p.rowId; })[0];
              if (!row) return cur;
              var cm = Object.assign({}, isObj(cur.checked) ? cur.checked : {});
              cm[p.rowId] = typeof p.checked === 'boolean' ? p.checked : !row.checked;
              return Object.assign({}, cur, { checked: cm });
            }
            if (action === 'set_sort') {
              if (p.columnId === null || p.columnId === undefined || p.columnId === '') return Object.assign({}, cur, { sort: null });
              return Object.assign({}, cur, { sort: { columnId: p.columnId, direction: p.direction === 'desc' ? 'desc' : 'asc' } });
            }
            return cur;
          }
          case 'comparison': {
            if (action !== 'pick' || typeof p.itemId !== 'string') return cur;
            var itemsC = Array.isArray(def.items) ? def.items : [];
            if (!itemsC.some(function (it) { return it.id === p.itemId; })) return cur;
            var picks = Object.assign({}, isObj(cur.picks) ? cur.picks : {});
            var pref = typeof cur.preferred === 'string' ? cur.preferred : '';
            if (p.criterionId !== undefined && p.criterionId !== null && p.criterionId !== '') {
              var crits = Array.isArray(def.criteria) ? def.criteria : [];
              if (!crits.some(function (c) { return c.id === p.criterionId; })) return cur;
              var prev = picks[p.criterionId];
              if (typeof p.selected === 'boolean') {
                if (p.selected) picks[p.criterionId] = p.itemId;
                else if (prev === p.itemId) delete picks[p.criterionId];
              } else if (prev === p.itemId) delete picks[p.criterionId];
              else picks[p.criterionId] = p.itemId;
              return Object.assign({}, cur, { preferred: pref, picks: picks });
            }
            var nextPref;
            if (typeof p.selected === 'boolean') nextPref = p.selected ? p.itemId : (pref === p.itemId ? '' : pref);
            else nextPref = pref === p.itemId ? '' : p.itemId;
            return Object.assign({}, cur, { preferred: nextPref, picks: Object.assign({}, isObj(cur.picks) ? cur.picks : {}) });
          }
          case 'timeline': {
            if (action !== 'toggle' || typeof p.eventId !== 'string') return cur;
            var ev = effectiveTimeline(def, cur).filter(function (e) { return e.id === p.eventId; })[0];
            if (!ev) return cur;
            var doneMap = Object.assign({}, isObj(cur.done) ? cur.done : {});
            doneMap[p.eventId] = typeof p.done === 'boolean' ? p.done : !ev.done;
            return Object.assign({}, cur, { done: doneMap });
          }
          case 'form': {
            if (action === 'set_field' && typeof p.fieldId === 'string') {
              var fields = Array.isArray(def.fields) ? def.fields : [];
              var field = fields.filter(function (f) { return f.id === p.fieldId; })[0];
              if (!field) return cur;
              var values = Object.assign({}, isObj(cur.values) ? cur.values : {});
              values[p.fieldId] = p.value;
              return Object.assign({}, cur, { values: values, submitted: false });
            }
            if (action === 'reset') return Object.assign({}, cur, { values: {}, submitted: false });
            return cur;
          }
          case 'flashcard': {
            var cards = Array.isArray(def.cards) ? def.cards : [];
            if (!cards.length) return cur;
            var idx = typeof cur.index === 'number' && isFinite(cur.index) ? clamp(Math.floor(cur.index), 0, cards.length - 1) : 0;
            var card = cards[idx];
            if (action === 'flip') {
              var fid = typeof p.cardId === 'string' ? p.cardId : card.id;
              if (!cards.some(function (c) { return c.id === fid; })) return cur;
              var flipped = Object.assign({}, isObj(cur.flipped) ? cur.flipped : {});
              flipped[fid] = !(flipped[fid] === true);
              return Object.assign({}, cur, { flipped: flipped });
            }
            if (action === 'next' || action === 'prev') {
              var step = p.step === undefined ? 1 : Math.max(1, Math.floor(Number(p.step) || 1));
              var ni = clamp(idx + (action === 'next' ? step : -step), 0, cards.length - 1);
              return Object.assign({}, cur, { index: ni });
            }
            if (action === 'go' && typeof p.index === 'number' && Number.isInteger(p.index) && p.index >= 0 && p.index < cards.length) {
              return Object.assign({}, cur, { index: p.index });
            }
            if (action === 'set_known' && typeof p.cardId === 'string') {
              if (!cards.some(function (c) { return c.id === p.cardId; })) return cur;
              var known = Object.assign({}, isObj(cur.known) ? cur.known : {});
              known[p.cardId] = typeof p.known === 'boolean' ? p.known : !(known[p.cardId] === true);
              return Object.assign({}, cur, { known: known });
            }
            return cur;
          }
          case 'calendar': {
            if (action === 'toggle_date' && typeof p.date === 'string') {
              var seld = Array.isArray(cur.selected) ? cur.selected.slice() : [];
              if (seld.indexOf(p.date) === -1) seld.push(p.date); else seld = seld.filter(function (d) { return d !== p.date; });
              return Object.assign({}, cur, { selected: seld });
            }
            return cur;
          }
          case 'counter': {
            var initial = typeof def.initial === 'number' ? def.initial : 0;
            var val = typeof cur.value === 'number' ? cur.value : initial;
            var stp = typeof def.step === 'number' && def.step > 0 ? def.step : 1;
            var nv2 = val;
            if (action === 'increment') nv2 = val + stp;
            else if (action === 'decrement') nv2 = val - stp;
            else if (action === 'set' && typeof p.value === 'number' && isFinite(p.value)) nv2 = p.value;
            else if (action === 'reset') nv2 = initial;
            else return cur;
            if (typeof def.min === 'number' && nv2 < def.min) nv2 = def.min;
            if (typeof def.max === 'number' && nv2 > def.max) nv2 = def.max;
            return Object.assign({}, cur, { value: nv2 });
          }
          case 'tabs': {
            if (action !== 'select_tab' || typeof p.tabId !== 'string') return cur;
            var tabs = Array.isArray(def.tabs) ? def.tabs : [];
            if (!tabs.some(function (t) { return t.id === p.tabId; })) return cur;
            return Object.assign({}, cur, { active: p.tabId });
          }
          case 'accordion': {
            if (action !== 'toggle' || typeof p.sectionId !== 'string') return cur;
            var sections = Array.isArray(def.sections) ? def.sections : [];
            var sec = sections.filter(function (s) { return s.id === p.sectionId; })[0];
            if (!sec) return cur;
            var openMap = Object.assign({}, isObj(cur.open) ? cur.open : {});
            var wasOpen = hasOwn(openMap, sec.id) ? openMap[sec.id] === true : sec.open === true;
            var wantOpen = typeof p.open === 'boolean' ? p.open : !wasOpen;
            if (wantOpen && def.multiple === false) {
              for (var si = 0; si < sections.length; si++) openMap[sections[si].id] = false;
            }
            openMap[sec.id] = wantOpen;
            return Object.assign({}, cur, { open: openMap });
          }
          default:
            return cur;
        }
      }

      /* ------------------------------------------------------------------ *
       * Legacy v1 layer (unchanged protocol: /render + /toggle)
       * ------------------------------------------------------------------ */
      function LegacyLayer(props) {
        var parsed = props.payload;
        var sessionId = props.sessionId;
        var rootRef = React.useRef(null);
        var mountedRef = React.useRef(true);
        var stateRef = React.useRef({ status: 'loading', payload: null });
        var sv = React.useState({ status: 'loading', payload: null });
        var model = sv[0], setModel = sv[1];
        var errv = React.useState('');
        var saveError = errv[0], setSaveError = errv[1];
        var seqRef = React.useRef(0);
        var pendingRef = React.useRef(0);
        var confirmedRef = React.useRef(null);

        function commit(next) { stateRef.current = next; if (mountedRef.current) setModel(next); }
        React.useEffect(function () {
          mountedRef.current = true;
          return function () { mountedRef.current = false; };
        }, []);
        React.useEffect(function () {
          var cancelled = false;
          seqRef.current += 1;
          var seq = seqRef.current;
          pendingRef.current = 0;
          confirmedRef.current = null;
          setSaveError('');
          var messageId = readMessageId(rootRef.current);
          if (!messageId) { commit({ status: 'error', payload: null, message: '无法定位这条消息，交互组件无法加载' }); return; }
          commit({ status: 'loading', payload: null, messageId: messageId });
          postApi('render', { conversationId: sessionId, messageId: messageId, payload: parsed }).then(function (result) {
            if (cancelled || seq !== seqRef.current) return;
            var data = result.data;
            if (!result.ok || !data || data.ok !== true || !data.value) {
              var msg = result.status === 400 ? '交互组件数据有误，无法显示' : (result.status === 404 ? '这条消息已不存在，交互组件无法加载' : '交互组件加载失败，请稍后重试');
              commit({ status: 'error', payload: null, messageId: messageId, message: msg });
              return;
            }
            if (data.value.deleted === true) { commit({ status: 'deleted', payload: null, messageId: messageId, componentId: parsed.component_id }); return; }
            var record = data.value;
            confirmedRef.current = record;
            if (!record.definition || !hasComponent(record.definition.type)) {
              commit({ status: 'unsupported', payload: null, messageId: messageId }); return;
            }
            commit({ status: 'ready', payload: record, messageId: messageId });
          }).catch(function (error) {
            if (cancelled || seq !== seqRef.current) return;
            commit({ status: 'error', payload: null, messageId: messageId, message: '交互组件加载失败，请检查连接后重试' });
            try { console.warn('[dsh-interactive-ui] legacy render failed:', error); } catch (e) { /* ignore */ }
          });
          return function () { cancelled = true; };
        }, [props.code, sessionId]);

        function dispatch(itemId, checked) {
          var cur = stateRef.current;
          if (!cur || cur.status !== 'ready' || !cur.payload) return;
          var record = cur.payload;
          var prevState = isObj(record.state) ? record.state : {};
          var nextChecked = Object.assign({}, isObj(prevState.checked) ? prevState.checked : {});
          nextChecked[itemId] = checked;
          var optimistic = Object.assign({}, record, { state: Object.assign({}, prevState, { checked: nextChecked }) });
          commit({ status: 'ready', payload: optimistic, messageId: cur.messageId });
          var messageId = cur.messageId || readMessageId(rootRef.current);
          var componentId = record.componentId || (record.definition && record.definition.component_id) || (parsed && parsed.component_id);
          pendingRef.current += 1;
          setSaveError('');
          var seq = seqRef.current;
          postApi('toggle', { conversationId: sessionId, messageId: messageId, componentId: componentId, itemId: itemId, checked: checked }).then(function (result) {
            if (seq !== seqRef.current) return;
            pendingRef.current = Math.max(0, pendingRef.current - 1);
            var data = result.data;
            var latest = stateRef.current;
            if (!latest || latest.status !== 'ready') return;
            if (result.ok && data && data.ok === true && data.value) {
              confirmedRef.current = data.value;
              if (pendingRef.current === 0) commit({ status: 'ready', payload: data.value, messageId: latest.messageId });
              return;
            }
            if (pendingRef.current === 0) {
              var rollback = confirmedRef.current || record;
              commit({ status: 'ready', payload: rollback, messageId: latest.messageId });
              setSaveError('保存失败，已恢复到上一次保存的状态');
            }
          }).catch(function () {
            if (seq !== seqRef.current) return;
            pendingRef.current = Math.max(0, pendingRef.current - 1);
            var latest2 = stateRef.current;
            if (!latest2 || latest2.status !== 'ready') return;
            if (pendingRef.current === 0) {
              var rollback2 = confirmedRef.current || record;
              commit({ status: 'ready', payload: rollback2, messageId: latest2.messageId });
              setSaveError('保存失败，请检查连接后重试');
            }
          });
        }

        React.useEffect(function () {
          var timer = null;
          function poll() {
            var cur = stateRef.current;
            if (!cur || cur.status !== 'ready' || pendingRef.current > 0) return;
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
            var messageId = cur.messageId || readMessageId(rootRef.current);
            if (!messageId) return;
            var seq = seqRef.current;
            postApi('render', { conversationId: sessionId, messageId: messageId, payload: parsed }).then(function (result) {
              if (seq !== seqRef.current) return;
              var latest = stateRef.current;
              if (!latest || latest.status !== 'ready' || pendingRef.current > 0) return;
              var data = result.data;
              if (!result.ok || !data || data.ok !== true || !data.value) return;
              if (data.value.deleted === true) {
                commit({ status: 'deleted', payload: null, messageId: messageId, componentId: latest.payload.componentId });
                return;
              }
              confirmedRef.current = data.value;
              if (JSON.stringify(data.value) !== JSON.stringify(latest.payload)) {
                commit({ status: 'ready', payload: data.value, messageId: messageId });
              }
            }).catch(function () { /* transient */ });
          }
          timer = setInterval(poll, 2500);
          var onVis = function () { if (document.visibilityState === 'visible') poll(); };
          if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', onVis);
          if (typeof window.addEventListener === 'function') window.addEventListener('focus', poll);
          return function () {
            clearInterval(timer);
            if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('visibilitychange', onVis);
            if (typeof window.removeEventListener === 'function') window.removeEventListener('focus', poll);
          };
        }, [props.code, sessionId]);

        function renderBody() {
          if (model.status === 'loading') return h(NoticeCard, { kind: 'loading', text: '正在加载交互组件…', loading: true });
          if (model.status === 'error') return h(NoticeCard, { kind: 'error', text: model.message || '交互组件加载失败，请稍后重试' });
          if (model.status === 'deleted') return h(NoticeCard, { kind: 'deleted', text: '这个交互组件已被删除', componentId: model.componentId, deleted: true });
          if (model.status === 'unsupported') return h(NoticeCard, { kind: 'unsupported', text: '这个交互组件暂不支持显示' });
          var record = model.payload || {};
          var entry = getComponent(record.definition && record.definition.type);
          if (!entry) return h(NoticeCard, { kind: 'unsupported', text: '这个交互组件暂不支持显示' });
          var view;
          try {
            view = h(entry.render, { definition: record.definition || {}, state: record.state || {}, componentId: record.componentId || (record.definition && record.definition.component_id) || '', dispatch: dispatch });
          } catch (error) {
            try { console.error('[dsh-interactive-ui] legacy render failed:', error); } catch (e) { /* ignore */ }
            view = h(NoticeCard, { kind: 'error', text: '这个交互组件暂时无法显示。' });
          }
          return h(ComponentBoundary, { resetKey: (props.code || '').length + ':' + (record.revision || 0), componentId: record.componentId || (record.definition && record.definition.component_id) }, view);
        }
        return h('div', { ref: rootRef, className: 'iui-root', 'data-iui-status': model.status, 'data-iui-legacy': 'true' },
          renderBody(),
          saveError ? h('div', { className: 'iui-save-error', role: 'status', 'aria-live': 'polite' }, saveError) : null
        );
      }

      /* ------------------------------------------------------------------ *
       * V2 document layer
       * ------------------------------------------------------------------ */
      function normalizeRecord(raw) {
        if (!isObj(raw)) return null;
        return {
          componentId: raw.componentId,
          type: raw.type,
          title: raw.title || '',
          definition: isObj(raw.definition) ? raw.definition : (raw.definition === null ? null : {}),
          state: isObj(raw.state) ? raw.state : {},
          revision: raw.revision,
          deleted: raw.deleted === true,
          updatedAt: raw.updatedAt,
          summary: raw.summary,
          definition_version: raw.definition_version,
          history: raw.history,
          conversationId: raw.conversationId,
          messageId: raw.messageId
        };
      }
      function readyModel(value, conversationId, messageId) {
        return {
          status: 'ready', conversationId: conversationId, messageId: messageId,
          title: value && value.title ? String(value.title) : '',
          protocol: value && value.protocol, legacy: !!(value && value.legacy === true),
          components: value && Array.isArray(value.components) ? value.components.map(normalizeRecord).filter(Boolean) : []
        };
      }

      function DocumentLayer(props) {
        var parsed = props.payload;
        var sessionId = props.sessionId;
        var rootRef = React.useRef(null);
        var mountedRef = React.useRef(true);
        var modelRef = React.useRef({ status: 'loading' });
        var mv = React.useState({ status: 'loading' });
        var model = mv[0], setModel = mv[1];
        var errv = React.useState('');
        var saveError = errv[0], setSaveError = errv[1];
        var seqRef = React.useRef(0);
        var pendingRef = React.useRef(0);
        var pendingCountsRef = React.useRef(new Map());
        var queueRef = React.useRef(new Map());
        var confirmedRef = React.useRef(new Map());
        var messageIdRef = React.useRef('');

        function commit(next) { modelRef.current = next; if (mountedRef.current) setModel(next); }
        React.useEffect(function () {
          mountedRef.current = true;
          return function () { mountedRef.current = false; };
        }, []);

        React.useEffect(function () {
          var cancelled = false;
          var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
          seqRef.current += 1;
          var seq = seqRef.current;
          pendingRef.current = 0;
          pendingCountsRef.current = new Map();
          queueRef.current = new Map();
          confirmedRef.current = new Map();
          setSaveError('');
          var messageId = readMessageId(rootRef.current);
          if (!messageId) { commit({ status: 'error', message: '无法定位这条消息，交互组件无法加载' }); return; }
          messageIdRef.current = messageId;
          commit({ status: 'loading', streaming: false });
          postApi('v2/render', { conversationId: sessionId, messageId: messageId, payload: parsed }, controller ? controller.signal : undefined).then(function (result) {
            if (cancelled || seq !== seqRef.current) return;
            var data = result.data;
            if (!result.ok || !data || data.ok !== true || !data.value) {
              var msg = result.status === 400 ? '交互组件数据有误，无法显示' : (result.status === 404 ? '这条消息已不存在，交互组件无法加载' : '交互组件加载失败，请稍后重试');
              commit({ status: 'error', message: msg });
              return;
            }
            var next = readyModel(data.value, sessionId, messageId);
            for (var i = 0; i < next.components.length; i++) confirmedRef.current.set(next.components[i].componentId, next.components[i]);
            commit(next);
          }).catch(function (error) {
            if (cancelled || seq !== seqRef.current) return;
            if (error && error.name === 'AbortError') return;
            commit({ status: 'error', message: '交互组件加载失败，请检查连接后重试' });
            try { console.warn('[dsh-interactive-ui] v2/render failed:', error); } catch (e) { /* ignore */ }
          });
          return function () {
            cancelled = true;
            if (controller) { try { controller.abort(); } catch (e) { /* ignore */ } }
          };
        }, [props.code, sessionId]);

        /* Server sync poll: picks up AI edits (interactive_ui_update) and deletions. */
        React.useEffect(function () {
          var timer = null;
          function syncOnce() {
            var current = modelRef.current;
            if (!current || current.status !== 'ready') return;
            if (pendingRef.current > 0) return;
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
            var messageId = readMessageId(rootRef.current) || messageIdRef.current;
            if (!messageId) return;
            var seq = seqRef.current;
            postApi('v2/render', { conversationId: sessionId, messageId: messageId, payload: parsed }).then(function (result) {
              if (seq !== seqRef.current) return;
              var latest = modelRef.current;
              if (!latest || latest.status !== 'ready' || pendingRef.current > 0) return;
              var data = result.data;
              if (!result.ok || !data || data.ok !== true || !data.value) return;
              var next = readyModel(data.value, sessionId, messageId);
              for (var i = 0; i < next.components.length; i++) confirmedRef.current.set(next.components[i].componentId, next.components[i]);
              if (JSON.stringify(next.components) === JSON.stringify(latest.components) && next.title === latest.title) return;
              commit(next);
            }).catch(function () { /* transient */ });
          }
          timer = setInterval(syncOnce, 2500);
          var onVis = function () { if (document.visibilityState === 'visible') syncOnce(); };
          if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', onVis);
          if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('focus', syncOnce);
          return function () {
            clearInterval(timer);
            if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('visibilitychange', onVis);
            if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('focus', syncOnce);
          };
        }, [props.code, sessionId]);

        var dispatch = React.useCallback(function (componentId, action, params) {
          var current = modelRef.current;
          if (!current || current.status !== 'ready') return Promise.resolve({ ok: false, error: { code: 'not_ready', message: '组件尚未就绪' } });
          var comp = current.components.filter(function (c) { return c.componentId === componentId; })[0];
          if (!comp) return Promise.resolve({ ok: false, error: { code: 'not_found', message: '组件不存在' } });
          if (comp.deleted) return Promise.resolve({ ok: false, error: { code: 'deleted', message: '这个交互组件已被删除' } });
          var seq = seqRef.current;
          var optimistic = comp;
          try {
            var nextState = optimisticState(comp.definition, comp.state || {}, action, params || {});
            if (nextState !== comp.state) optimistic = Object.assign({}, comp, { state: nextState });
          } catch (e) { optimistic = comp; }
          if (optimistic !== comp) {
            commit(Object.assign({}, current, {
              components: current.components.map(function (c) { return c.componentId === componentId ? optimistic : c; })
            }));
          }
          pendingRef.current += 1;
          var counts = pendingCountsRef.current;
          counts.set(componentId, (counts.get(componentId) || 0) + 1);
          setSaveError('');
          var messageId = messageIdRef.current || readMessageId(rootRef.current) || '';
          var previous = queueRef.current.get(componentId) || Promise.resolve();
          var task = previous.catch(function () {}).then(function () {
            return postApi('v2/action', { conversationId: sessionId, messageId: messageId, componentId: componentId, action: action, params: params || {} });
          });
          var tracked = task.then(function (result) {
            if (seq !== seqRef.current) return { ok: false, error: { code: 'stale', message: 'stale' } };
            pendingRef.current = Math.max(0, pendingRef.current - 1);
            var left = Math.max(0, (counts.get(componentId) || 1) - 1);
            if (left === 0) counts.delete(componentId); else counts.set(componentId, left);
            var data = result.data;
            if (result.ok && data && data.ok === true && data.value) {
              var confirmed = normalizeRecord(data.value);
              if (confirmed) confirmedRef.current.set(componentId, confirmed);
              if (left === 0) {
                var latest = modelRef.current;
                if (latest && latest.status === 'ready') {
                  commit(Object.assign({}, latest, {
                    components: latest.components.map(function (c) { return c.componentId === componentId && confirmed ? confirmed : c; })
                  }));
                }
              }
              return { ok: true, value: data.value };
            }
            var err = data && data.error ? data.error : { code: 'request_failed', message: '保存失败' };
            if (left === 0) {
              var latest2 = modelRef.current;
              if (latest2 && latest2.status === 'ready') {
                var rollback = confirmedRef.current.get(componentId) || comp;
                commit(Object.assign({}, latest2, {
                  components: latest2.components.map(function (c) { return c.componentId === componentId ? rollback : c; })
                }));
              }
              if (mountedRef.current) {
                setSaveError(result.status === 404 ? '组件已不存在，已恢复上一次保存的状态' : (friendlyError(err, '保存失败，已恢复到上一次保存的状态')));
              }
            }
            return { ok: false, error: err };
          }).catch(function () {
            if (seq !== seqRef.current) return { ok: false, error: { code: 'stale', message: 'stale' } };
            pendingRef.current = Math.max(0, pendingRef.current - 1);
            var left2 = Math.max(0, (counts.get(componentId) || 1) - 1);
            if (left2 === 0) counts.delete(componentId); else counts.set(componentId, left2);
            if (left2 === 0) {
              var latest3 = modelRef.current;
              if (latest3 && latest3.status === 'ready') {
                var rollback2 = confirmedRef.current.get(componentId) || comp;
                commit(Object.assign({}, latest3, {
                  components: latest3.components.map(function (c) { return c.componentId === componentId ? rollback2 : c; })
                }));
              }
              if (mountedRef.current) setSaveError('保存失败，请检查连接后重试');
            }
            return { ok: false, error: { code: 'network_error', message: '网络连接异常' } };
          });
          queueRef.current.set(componentId, tracked);
          tracked.then(function () { if (queueRef.current.get(componentId) === tracked) queueRef.current.delete(componentId); });
          return tracked;
        }, [sessionId]);

        function renderComponent(comp) {
          if (comp.deleted) {
            return h(NoticeCard, { key: comp.componentId, kind: 'deleted', text: '这个交互组件已被删除', componentId: comp.componentId, deleted: true });
          }
          var entry = getComponent(comp.type);
          var view;
          if (!entry) {
            view = h(NoticeCard, { kind: 'unsupported', text: '这个交互组件暂不支持显示', componentId: comp.componentId });
          } else {
            try {
              view = h(entry.render, {
                definition: comp.definition || {}, state: comp.state || {}, componentId: comp.componentId,
                dispatch: function (action, params) { return dispatch(comp.componentId, action, params); }
              });
            } catch (error) {
              try { console.error('[dsh-interactive-ui] component render failed:', error); } catch (e) { /* ignore */ }
              view = h(NoticeCard, { kind: 'error', text: '这个交互组件暂时无法显示。', componentId: comp.componentId });
            }
          }
          var resetKey = comp.componentId + ':' + comp.type + ':' + toText(comp.definition_version) + ':' + (comp.deleted ? 'd' : 'a');
          return h(ComponentBoundary, { key: comp.componentId, resetKey: resetKey, componentId: comp.componentId }, view);
        }

        var body;
        if (model.status === 'loading') {
          body = h(NoticeCard, { kind: 'loading', text: '正在加载交互组件…', loading: true });
        } else if (model.status === 'error') {
          body = h(NoticeCard, { kind: 'error', text: model.message || '交互组件加载失败，请稍后重试' });
        } else {
          var list = model.components.length
            ? h('div', { className: 'iui-doc-list' }, model.components.map(renderComponent))
            : h(NoticeCard, { kind: 'empty', text: '没有可显示的组件' });
          body = h(Fragment, null,
            model.title ? h('div', { className: 'iui-doc-head' }, h('span', { className: 'iui-doc-title' }, model.title)) : null,
            list,
            saveError ? h('div', { className: 'iui-save-error', role: 'status', 'aria-live': 'polite' }, saveError) : null
          );
        }
        return h('div', { ref: rootRef, className: 'iui-root iui-doc-root', 'data-iui-status': model.status, 'data-iui-doc': 'v2' }, body);
      }

      /* ------------------------------------------------------------------ *
       * Payload routing
       * ------------------------------------------------------------------ */
      function isLegacyPayload(parsed) {
        if (!isObj(parsed)) return false;
        if (parsed.protocol === PROTOCOL) return false;
        if (Array.isArray(parsed.components)) return false;
        return parsed.type === 'interactive_checklist' || parsed.type === 'interactive_progress';
      }

      function InteractiveFenceLayer(props) {
        var code = typeof props.code === 'string' ? props.code : '';
        var streaming = props.streaming === true || props.pending === true;
        var sessionId = getFenceSessionId(props);
        if (streaming) return h(StaticNotice, { status: 'loading', kind: 'loading', text: '正在生成交互组件…', loading: true });
        if (!code.trim()) return h(StaticNotice, { status: 'error', text: '交互组件数据有误，无法显示' });
        var parsed;
        try { parsed = JSON.parse(code); } catch (e) { return h(StaticNotice, { status: 'error', text: '交互组件数据有误，无法显示' }); }
        if (!isObj(parsed)) return h(StaticNotice, { status: 'error', text: '交互组件数据有误，无法显示' });
        if (!sessionId) return h(StaticNotice, { status: 'error', text: '无法确定当前对话，交互组件无法加载' });
        if (isLegacyPayload(parsed)) return h(LegacyLayer, { code: code, payload: parsed, sessionId: sessionId });
        return h(DocumentLayer, { code: code, payload: parsed, sessionId: sessionId });
      }

      /* ------------------------------------------------------------------ *
       * Plugin entry
       * ------------------------------------------------------------------ */
      function apply(ctx) {
        installStyles();
        if (typeof window !== 'undefined') {
          window.__DSH_INTERACTIVE_UI__ = {
            version: PLUGIN_VERSION,
            protocol: PROTOCOL,
            registerComponent: registerComponent,
            hasComponent: hasComponent,
            getComponent: getComponent,
            listComponents: listComponents
          };
        }
        var slots = ctx && ctx.slots;
        if (!slots || typeof slots.inject !== 'function') {
          console.error('[dsh-interactive-ui] slots service unavailable; fence renderer not registered.');
          return;
        }
        slots.inject('conversation.chat.markdown.fence', function () {
          return slots.register({ name: 'conversation.chat.markdown.fence', key: 'interactive-ui', id: 'dsh-interactive-ui/fence' }, InteractiveFenceLayer);
        });
      }

      return {
        inject: ['slots'],
        apply: apply,
        _internal: {
          InteractiveFenceLayer: InteractiveFenceLayer, LegacyLayer: LegacyLayer, DocumentLayer: DocumentLayer,
          registerComponent: registerComponent, optimisticState: optimisticState, TYPE_LABELS: TYPE_LABELS,
          legacyTypes: LEGACY_TYPES
        }
      };
    }
  });
})();
