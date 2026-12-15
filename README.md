# dsh-interactive-ui

在 DSH 聊天消息内部渲染**真正可交互**的组件。当前完整实现：

- `interactive_checklist`：可点击、可取消勾选的多项清单，自动统计完成数量/总数、完成进度条，勾选项文字变灰并加删除线。
- `interactive_progress`：只读进度条（可由 AI 通过工具修改数值/上限/说明）。

首批组件为 Checkbox 与 Progress；协议、校验、状态存储、组件注册表均已按可扩展方式设计，并预留了 Radio / Select / Slider / Rating / DatePicker / InteractiveTable 的扩展位。

![桌面端效果](docs/desktop.png)

![移动端 390px 效果](docs/mobile.png)

---

## 1. 它是怎么工作的

```
AI 回复中的 Markdown 代码块（语言 = interactive-ui，内容是一段 JSON）
        │
        ▼
DSH 聊天消息渲染器 · fence 插槽 conversation.chat.markdown.fence
        │  （插件通过公开的 slots 服务注册：key = "interactive-ui"）
        ▼
客户端插件 lib/client.js（无需构建，React 来自 DSH 模块注册表）
        │  POST /interactive-ui/api/render  → 宿主校验 + 从磁盘恢复状态
        │  组件注册表 registry：Checkbox / Progress / 未来类型
        ▼
React DOM（只使用文本节点渲染用户/AI 文本，绝不注入 HTML）
        │  用户点击复选框
        ▼
乐观更新本地状态 → POST /interactive-ui/api/toggle → 宿主原子写入 state.json
        │
        └─ 每 2.5s 轮询 /api/render（可见时）+ 窗口 focus 时刷新
           这样 AI 在后续回合通过工具修改或删除组件后，旧消息里的卡片也能自动更新，无需刷新页面
```

- **没有修改任何 DSH 核心代码**，也没有引入任何 `@deepseek-ai/*` 依赖或第三方 UI 框架。
- 宿主插件 `lib/index.js` 通过公开服务注入：`inject = ['webServer', 'tools']`，并通过 `ctx.get('systemPrompt')` 注入系统提示。
- 客户端插件通过 `ctx.slots.inject('conversation.chat.markdown.fence', ...)` 注册类型为 `interactive-ui` 的代码块渲染器。
- 无独立网页、无 Markdown 后处理、无构建步骤（客户端是手写的 `window.__ModuleLoader__.load` 工厂，直接由 DSH 模块加载器加载）。

### 文件结构

| 文件 | 作用 |
|---|---|
| `lib/index.js` | 宿主插件：HTTP API、AI 工具、系统提示、服务装配 |
| `lib/validation.js` | Interactive UI 协议 v1：校验、归一化、状态合并、摘要 |
| `lib/store.js` | 状态持久化（原子写入 + 损坏备份） |
| `lib/client.js` | 浏览器端：fence 图层、组件注册表、Checkbox/Progress 渲染、样式注入、轮询同步 |
| `lib/styles.css` | 样式文件（与 `client.js` 运行时注入的 CSS 保持同步，有单测校验） |
| `cordis.patch.yml` | DSH 插件 bundle 声明 |
| `package.json` | 插件清单、导出、`dsh` 元数据、测试脚本 |
| `test/*.test.mjs` | 协议 / 存储 / 宿主 / 客户端 共 31 个单元与集成测试 |
| `docs/` | 桌面与移动端效果截图 |

---

## 2. 安装与启用

要求：DSH 已初始化对应 profile；Node.js ≥ 22（仅运行测试时需要）。插件本身不需要 `npm install` 或构建。

### 方式 A：从 GitHub 安装（推荐）

```powershell
dsh plugin --profile <profile> add github:edwardashcombe-design/dsh-interactive-ui
```

安装后重启桌面端 / `dsh web`，使新插件加载。

### 方式 B：本地开发（link 方式）

```powershell
# 1) 把插件目录以 link 方式加入 profile 依赖
dsh plugin --profile <profile> add link:<path-to-dsh-interactive-ui>

# 2) 重启桌面端 / dsh web，使新插件加载
```

> 注意：`dsh plugin` 只是把后续参数转发给 profile 目录里的 pnpm。仅执行 `pnpm add` 不一定会把插件加入 DSH 的 bundle 列表；请再检查一次 profile 的 `package.json`（见下方清单），若缺少 `dsh-interactive-ui` 就手动补上，然后重启 DSH。

需要确认 `$DSH_HOME/profiles/<profile>/package.json` 满足：

```json
{
  "dependencies": {
    "dsh-interactive-ui": "link:<path-to-dsh-interactive-ui>"
  },
  "dsh": {
    "profile": {
      "bundles": [
        "@deepseek-ai/dsh-base",
        "@deepseek-ai/dsh-web-app",
        "dsh-interactive-ui"
      ]
    }
  }
}
```

（`bundles` 保留该 profile 原有的其他条目，只是在末尾加入 `"dsh-interactive-ui"`。）

> 文件需保存为 **UTF-8 无 BOM**。PowerShell `Set-Content -Encoding UTF8` 写入的 BOM 可能导致 profile 启动报 `SyntaxError: Unexpected token '﻿'`。

### 方式 C：隔离测试 profile（本仓库测试时采用）

不污染现有 profile，也不碰正在运行的 3080 端口 DSH：

```powershell
# 1) 创建独立 profile 并加入插件
dsh plugin --profile iui-test add link:<path-to-dsh-interactive-ui>

# 2) 编辑 $DSH_HOME/profiles/iui-test/package.json，使 dsh.profile.bundles 包含：
#    "@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "dsh-interactive-ui"

# 3) 启动独立实例（注意：不要追加 "web" 参数，web 是默认 app）
#    按 DSH 的启动方式追加以下参数：
#    --profile iui-test --host 127.0.0.1 --port 64622 --no-open
```

启动后宿主日志应出现：

```
[interactive-ui] ready (store: <DSH_HOME>\interactive-ui\state.json)
```

如果 `webServer` 服务不可用，会打印：

```
[interactive-ui] webServer service unavailable; interactive components cannot load state
```

### 启用/停用与卸载

- 启用：`dsh.profile.bundles` 中保留 `dsh-interactive-ui`，重启 DSH。
- 停用：从 `dsh.profile.bundles` 移除 `dsh-interactive-ui`，重启 DSH；已有状态文件保留在磁盘。
- 卸载：`dsh plugin --profile <profile> remove dsh-interactive-ui`，并从 `dsh.profile.bundles` 移除。
- 已在 DSH `0.2.2-rc.5` 测试；插件不依赖具体版本 API 类型，仅调用插件公开契约。

---

## 3. 使用说明

### 对普通用户

直接在聊天里正常提需求即可，例如：

> 帮我做一个今日学习任务清单，4 项：完成模拟电路第二章复习、整理第三章公式、完成第四章选择题、复习概率论，用交互式复选框。

AI 会自动在回复里生成真正的清单卡片；你可以直接点击小方框勾选/取消，进度条与计数会立刻更新。之后还可以继续说：

- 「我现在清单的勾选状态是什么？哪些完成了？」
- 「把清单标题改成……，再新增一项……，保留原来的 id 和勾选状态。」
- 「把清单里第 2 项改成……」
- 「把那个晚间任务组件删掉。」

你不需要看到 JSON；原始协议数据只存在于消息代码块中，由插件渲染为组件卡片。

### 给 AI 的标记方式

在回复中写一个语言为 `interactive-ui` 的 fenced code block，内容是单个 JSON 对象：

```interactive-ui
{"protocol":"interactive-ui/v1","type":"interactive_checklist","component_id":"study_tasks_today","title":"今日学习任务","items":[{"id":"task_sim_ch2","text":"完成模拟电路第二章复习","checked":false},{"id":"task_sim_ch3_formulas","text":"整理第三章公式","checked":false},{"id":"task_sim_ch4_mc","text":"完成第四章选择题","checked":false},{"id":"task_prob_review","text":"复习概率论","checked":false}]}
```

进度条：

```interactive-ui
{"protocol":"interactive-ui/v1","type":"interactive_progress","component_id":"study_progress_week","title":"本周学习进度","label":"已完成 3 项，共 8 项","value":3,"max":8}
```

说明：

- `protocol` 可省略，默认即 `interactive-ui/v1`；出现时必须等于该值。
- `type` 支持规范名 `interactive_checklist` / `interactive_progress`，也接受简写 `checklist` / `progress`（会被归一化为规范名）。
- `title` 最长 120 字符；清单 `items` 为 1–50 项；item `text` 最长 240 字符；`label` 最长 160 字符。
- `component_id` 与 item `id` 限制为 1–80 字符，匹配 `^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$`，同一个消息内 `component_id` 唯一，同一个清单内 item `id` 唯一。
- 进度条 `value` 会被夹到 `[0, max]`，`max` 默认 100，必须是正数且不超过 1e12。
- 所有文本都只作为纯文本渲染；不解析 HTML、不解析 Markdown 链接、不执行脚本。

### AI 工具

插件注册了 3 个工具（系统提示会自动告诉 AI 何时使用）：

| 工具 | 作用 | 关键参数 |
|---|---|---|
| `interactive_ui_list` | 读取当前对话所有组件的最新内容与用户操作状态 | `conversation_id?`、`include_deleted?` |
| `interactive_ui_update` | 修改已有组件（标题、items、value、max、label），按 item id 保留勾选状态 | `component_id` 必填；`message_id?`、`title?`、`items?`、`value?`、`max?`、`label?`、`preserve_checked?` |
| `interactive_ui_delete` | 删除组件及状态，留下墓碑；旧消息卡片显示「这个交互组件已被删除」且不会复活 | `component_id` 必填；`message_id?` |

- `conversation_id` 省略时取当前会话 id；`message_id` 省略时按「该对话里最近更新的同名组件」定位。
- `interactive_ui_list` 返回每个组件的 `definition`、`state`、`summary`（如 `{done: 2, total: 4, percent: 50}`）、`revision`、`updated_at` 等。
- 工具更新会递增 `revision` 并保持原始 fence 的 `sourceHash` 不变，因此旧消息重新渲染不会被原始 JSON 覆盖。

---

## 4. 状态与持久化

- **位置**：`$DSH_HOME/interactive-ui/state.json`。
- **结构**：`{ version: 1, components: { [key]: record } }`，key 为 `JSON.stringify([conversationId, messageId, componentId])`。
- **隔离**：同一 `component_id` 在不同对话/不同消息中互不影响；一条消息内不同 `component_id` 相互独立。
- **record 字段**：`conversationId`、`messageId`、`componentId`、`definition`（AI 负责）、`state`（用户负责，如 `{checked: {...}}`）、`sourceHash`、`revision`、`deleted`、`createdAt`、`updatedAt`，删除时还有 `deletedAt`。
- **写入**：同步写临时文件再 `rename` 原子替换；写入失败时尽量清理临时文件，不会留下半个 JSON。
- **损坏处理**：读到无法解析或版本不符的文件时，把原文件重命名为 `state.json.corrupt-<timestamp>` 并以空库启动，不会阻塞 DSH 启动。
- **合并规则**：
  - 同一 `(conversation, message, component_id)` 首次渲染创建记录，初始勾选取自 JSON 里的 `checked`（默认 `false`）。
  - 消息被编辑/重生成导致原始 fence 变化时：AI 新定义与旧定义合并，**相同 item id 的勾选状态保留**，新 item 使用传入的 `checked`，被删掉的 item 状态移除。
  - `interactive_ui_update` 同样按 item id 保留状态；传 `preserve_checked: false` 时重置为传入的 `checked`。
  - 删除后记录保留为墓碑：`definition: null`、`state: {}`、`deleted: true`；渲染返回 `{deleted: true}`，不会复活。

---

## 5. 安全与稳定性

- **XSS**：客户端不拼接任何 HTML，AI 提供的 title / item text / label 全部作为 React 文本节点转义输出；实测带 `<img onerror>`、`<script>`、`<b onmouseover>` 的字段原样显示为尖括号文本，DOM 中没有 `img/script/b`，`window.__xss` 保持 `undefined`。
- **输入校验**：协议层拒绝非纯对象、未知类型、非法/重复 id、超长文本、控制字符、非有限数字、非法 `max` 等；未知字段直接丢弃（不拷贝进存储）。
- **原型污染防护**：只接受普通对象；`checked` 状态使用 `Object.prototype.hasOwnProperty` 按自身键读取；合并时只复制已知 item id。
- **HTTP API 防护**：
  - 仅绑定 DSH Web 服务内部前缀 `/interactive-ui`；优先使用宿主的 `connection.requestRejection` 拒绝外部来源，否则仅允许 loopback 地址（127.* / ::1）。
  - API 只接受 `content-type: application/json`，且必须带请求头 `x-dsh-interactive-ui: 1`（抬高浏览器跨站简单请求门槛；无 CORS 响应头）。
  - 请求体上限 256 KiB；超过返回 413。
  - 响应带 `cache-control: no-store` 与 `x-content-type-options: nosniff`。
  - 只开放 `GET /interactive-ui/api/health`、`POST /interactive-ui/api/render`、`POST /interactive-ui/api/toggle`；其他端点 404，方法不符 405。
- **组件隔离与容错**：
  - 每个组件卡片独立持有 React 状态，不存在全局可变 UI 状态。
  - 每个 fence 外层有 React ErrorBoundary；渲染异常只显示错误卡片，不影响整个聊天界面。
  - 组件注册表对非法注册与重复注册直接忽略并警告；样式注入按 style 标签 id 幂等；槽位注册通过 `ctx.slots` 管理生命周期；事件监听器/定时器在卸载或会话切换时清理；异步请求用 `mountedRef`、请求序号 `seqRef`、`pendingRef` 防止竞态回写。
- **AI 输出不直接执行**：`interactive-ui` fence 只被本插件按 `key="interactive-ui"` 接管；其他代码块行为不变。

---

## 6. 扩展新组件

第一阶段只完整实现 Checkbox 与 Progress；扩展接口已经分层：

1. **协议层 `lib/validation.js`**：
   - 在 `TYPE_ALIASES` 增加类型名与别名映射（例如 `interactive_slider`）。
   - 写一个 `normalizeX(raw, componentId)` 校验并返回规范定义（未知字段丢弃）。
   - 在 `COMPONENT_SPECS` 注册 `{ normalize, initialState, summarize }`。
   - 若需要在 `interactive_ui_update` 里支持新字段，扩展 `lib/index.js` 中 update 候选字段列表与工具描述。
2. **客户端层 `lib/client.js`**：
   - 写一个视图组件 `XView(props)`，props 包含 `definition`、`state`、`onToggle`（新交互动作可按同样模式加 API 与 handler）等。
   - 调用 `registerComponent('interactive_slider', { render: SliderView })`。
   - 把 CSS 加入 `CSS` 模板字符串，并同步到 `lib/styles.css`（单测会校验两者一致）。
3. **调试/外部扩展点**：客户端在 `window.__DSH_INTERACTIVE_UI__` 暴露 `registerComponent`、`hasComponent`、`getComponent`、`listComponents`；重复注册会被忽略并输出 warning。

预留但**尚未实现**的类型：Radio / Select / Slider / Rating / DatePicker / InteractiveTable。这些类型目前会被协议层以 `unsupported_type` 拒绝；如果在客户端收到未注册类型，会展示「暂不支持」提示卡而不是崩溃。因此不要把未实现的类型写入真实聊天消息。

---

## 7. 测试

```powershell
cd <path-to-dsh-interactive-ui>
node --test test/*.test.mjs
```

当前结果：**31 tests / 31 pass / 0 fail**，覆盖：

- `test/protocol.test.mjs`：协议示例、类型别名、进度夹取、非法输入、HTML/原型键处理、id 规则、状态合并、摘要。
- `test/store.test.mjs`：原子持久化与重启、三层隔离（conversation/message/component）、工具查找、删除墓碑、损坏文件备份。
- `test/host.test.mjs`：路由/tools/prompt 注册且无需核心修改、完整 `render → toggle → list/update/delete` 流程、参数校验、API 鉴权头/Content-Type/大小限制、错误不抛出、重复注册与幂等、文件与状态边界。
- `test/client.test.mjs`：模块加载与 `apply/inject`、fence 槽位注册、样式幂等、注册表重复/非法注册、Checkbox 渲染与切换、删除/不支持/错误状态、Progress 渲染与夹取、CSS 同步。

### 隔离实例端到端验证（实际运行结果）

测试环境：独立 profile `iui-test`，端口 `64622`，模型 DeepSeek-V4.1-Flash 1214，Playwright 浏览器。

| 验收项 | 结果 | 实测证据 |
|---|---|---|
| AI 在聊天中生成复选框 | 通过 | 普通中文请求后出现真实 `.iui-root[data-iui-status=ready]` 卡片；初始 0/4、0% |
| 复选框可直接点击 | 通过 | 点击第 1 项后 1/4、25%，`checked` 为 `true`，文字加删除线 |
| 可取消勾选 | 通过 | 取消第 1 项后回到 0/4、0%，行删除线消失 |
| 完成进度自动更新 | 通过 | 勾选第 2、3 项后 2/4、50%，进度条宽度变为条宽的 50% |
| 刷新页面状态保留 | 通过 | 刷新后会话自动恢复，仍为 2/4、`checked` 与删除线保持 |
| 重启服务后状态保留 | 通过 | 停止并重新拉起隔离测试服务后，重新打开同一会话仍为 2/4、50%，已更新标题与删除占位均保持 |
| 退出聊天重新进入状态保留 | 通过 | 新建会话后从侧栏点回旧会话，仍为 2/4、50% |
| 不同对话相互隔离 | 通过 | 新对话生成同名 `study_tasks_today` 与相同 item id 的清单，初始 0/4；勾选后只影响新对话记录；切回原对话仍 2/4 |
| AI 读取勾选结果 | 通过 | 追问后 AI 调用 `interactive_ui_list`，正确说出已勾选的是「整理第三章公式」「完成第四章选择题」，并准确汇报 2/4 |
| AI 修改组件保留勾选 | 通过 | 要求改标题为「今日学习任务（已更新）」并保留 id：卡片变为新标题，4 项 id 和勾选均保持 |
| AI 修改后旧消息卡片不刷新页面自动更新 | 通过 | 开启轮询后：标题/条目更新，1/2 → 1/3，已勾选的 p1 保持勾选，约 3.2s 内旧 DOM 中的卡片自动更新 |
| AI 删除组件 | 通过 | 删除后旧卡片在无刷新情况下变为「这个交互组件已被删除」占位；刷新后仍为已删除占位，不复活 |
| 移动端 390×844 正常显示 | 通过 | `document.documentElement.scrollWidth = 390` 无横向溢出；卡片 x=32、宽 319、右边 351 在视口内；点击后进度条 0→146px（50%），状态保留 |
| 原有 DSH 聊天功能不受影响 | 通过 | 普通对话「用一句话解释光电效应…」正常流式回复并完成，页面无 `.iui-root`，无报错 |
| 防止 AI HTML/脚本执行 | 通过 | 含 `<img onerror>`、`<script>`、`<b onmouseover>` 的清单文本以纯文本显示；`img=0`、`script=0`、`b=0`，`window.__xss === undefined` |

---

## 8. DSH 核心代码修改清单

**无。** 本次开发没有修改 DSH 核心源码、没有打核心补丁、没有新增 DSH 依赖。

使用的现有公开扩展点：

1. 插件 bundle 机制：`package.json#dsh.bundle.patch` + `cordis.patch.yml` 插入 `id: interactive-ui, name: dsh-interactive-ui`。
2. 宿主 Cordis 服务：`inject: ['webServer', 'tools']`、`ctx.webServer.register({ kind: 'prefix', path: '/interactive-ui', handler })`、`ctx.tools.register(...)`、`ctx.get('systemPrompt').section(...)`。
3. 客户端插槽：`ctx.slots.inject('conversation.chat.markdown.fence', ...)` / `ctx.slots.register({ name: 'conversation.chat.markdown.fence', key: 'interactive-ui', id: 'dsh-interactive-ui/fence' }, Layer)`。
4. 客户端模块加载：`window.__ModuleLoader__.load({ id, factory })`，`require('react')` 由 DSH 提供。

开发过程中在插件仓库之外只做了测试环境准备：

- 新建隔离 profile 用于验证，未改动已有 profile 的人设、插件或其他配置。
- 测试在 `$DSH_HOME/interactive-ui/state.json` 写入少量测试组件状态，可在停止测试服务器后删除。

---

## 9. 设计取舍与已知限制

- **为什么不用数据库包**：DSH 内部的 `@deepseek-ai/dsh-storage-domain` / `dsh-storage-json` 并不对 profile 中 link 的第三方插件暴露可解析模块图；本插件采用零内部依赖的自包含 JSON 存储，以避免升级 DSH 时损坏并匹配现有 profile 插件的做法。
- **为什么客户端手写无构建**：DSH 的客户端插件通过模块加载器加载，React 由宿主提供；手写 `React.createElement` 工厂省去打包工具链，安装即用。
- **轮询而非 WebSocket/SSE**：客户端只使用普通同源 `fetch` 与 2.5s 轮询（页面隐藏时暂停、focus/visibility 时立即补一次）。因此 AI 修改/删除旧组件后的同步有最多约 2.5 秒延迟；用户自己点复选框是即时的。不依赖 DSH 内部 IPC/WebSocket 协议，稳定性更高、侵入性最低。
- **阶段范围**：只实现 Checkbox 与 Progress；其他 6 类组件保留了注册表、协议扩展点与工具更新入口，但未实现实际协议/渲染，不应在聊天中直接使用。
- **组件状态结构**：目前仅清单有可交互状态（`checked` 映射）；进度条是 AI 驱动数值的只读展示。若未来需要用户可拖动的 Slider/Rating 等，需要为每个类型增加状态归一化、权限/交互 API 与客户端视图。
- **消息标识**：客户端从 DSH 消息 DOM 中最近的 `[data-chat-node-key]` / `[data-chat-anchor-key]` 属性读取 messageId（实测形如 `14:assistant-step1:1`）。若 DSH 未来改动该 DOM 结构，需要同步调整 `readMessageId`；这属于对现有 DOM 约定的适配，不修改核心。
- **测试 profile 的 `node_modules` 链接指向本工作区**：移动插件目录后需重新 link。

---

## 10. 交付物清单

- [x] 完整插件源码：`lib/index.js`、`lib/client.js`、`lib/validation.js`、`lib/store.js`
- [x] 插件配置：`package.json`、`cordis.patch.yml`
- [x] 样式文件：`lib/styles.css`（运行时同步注入） + 截图 `docs/desktop.png`、`docs/mobile.png`
- [x] 状态持久化模块：`lib/store.js`
- [x] AI 数据协议与工具：`lib/validation.js`、`lib/index.js` 的 `TOOL_DEFS` 与 `PROMPT_TEXT`
- [x] 安装和启用说明 + 使用说明：本 README
- [x] 测试文件：`test/protocol.test.mjs`、`test/store.test.mjs`、`test/host.test.mjs`、`test/client.test.mjs`
- [x] 核心代码修改清单：无（见第 8 节）
