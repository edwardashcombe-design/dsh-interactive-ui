# dsh-interactive-ui 2.1

DSH 的通用生成式交互 UI 插件（**Universal Generative UI 2.0**）：AI 根据任意对话上下文，在聊天回复中直接生成可点击、可填写、可维护的交互组件；用户操作自动持久化，AI 后续可以读取并修改这些组件。

> 2.0 不再绑定「学习任务」等特定业务场景。是否生成组件由 AI 根据当前对话判断，普通问答保持纯文字。普通用户在聊天里不会看到任何 JSON 或代码块。
>
> 2.1 优化隐式触发：当 AI 判断需求明确且适合用交互组件解决时，直接生成一个可用的初始版本，不再把「要不要帮你做成组件？」当成默认确认步骤。

| 桌面端（隐式触发：每日时间记录表） | 移动端 390px（时间记录表） | 暗色模式（每日时间记录表） |
|---|---|---|
| ![桌面端](docs/v3-implicit-desktop.png) | ![移动端](docs/v3-implicit-mobile.png) | ![暗色模式](docs/v3-implicit-dark.png) |

---

## 1. 2.0 带来了什么

- **统一的 UI Schema 协议** `interactive-ui/v2`：一条消息可以包含多个不同组件，组件数据由 AI 结构化输出，宿主校验后映射到已注册组件。
- **12 种组件**：`checklist`、`progress`、`selection`、`table`、`comparison`、`timeline`、`form`、`flashcard`、`calendar`、`counter`、`tabs`、`accordion`。
- **上下文触发策略**：不再有学习/工作等业务分类限制；用户明确要求交互组件时优先生成，需求明确且适合组件化时主动生成初始版本（见 2.1），不适合交互化的问答保持纯文字。
- **表格分组统计（2.1）**：`table` 新增可选 `summary:{groupBy,valueColumn,title?,unit?}`（自动汇总分组与占比并渲染实时分布条）和 `add_label?`（自定义添加按钮文案）；AI 增删行、用户增删行后统计实时更新。
- **完整的 AI 读写闭环**：`interactive_ui_list` 读取组件的最新内容与用户状态；`interactive_ui_update` 修改定义并保留已有条目状态；`interactive_ui_delete` 删除并留下墓碑；`interactive_ui_action` 代用户执行一次组件动作。
- **状态持久化、隔离与版本管理**：按 `(conversationId, messageId, componentId)` 存储，带 `revision`、`definitionVersion`、最多 30 条历史快照和墓碑标记；刷新、重进会话、AI 改组件后都不丢用户数据。
- **完全兼容 1.0**：旧消息里的 `interactive_checklist` / `interactive_progress` 继续正常渲染；旧版 `/render`、`/toggle` API 与旧状态文件自动升级读取。
- **不修改 DSH 核心代码**，不引入第三方 UI 框架或 `@deepseek-ai/*` 依赖；纯原生 JS + CSS 手写客户端模块。

---

## 2. 架构

```
AI 回复（Markdown，正文 + 一个 ```interactive-ui 代码块，内容是 v2 JSON 文档）
        │
        ▼
宿主插件 lib/index.js
  ├─ extractDocuments()      识别代码块：v2 文档 / 旧版 v1 / 损坏的 v2
  ├─ 剥离 v2 代码块           普通用户看不到原始 JSON；损坏的 v2 渲染为错误卡片
  ├─ 注入渲染载荷            页面脚本 + 文档元数据进入消息 HTML
  └─ HTTP API /interactive-ui/api/*  +  AI 工具  interactive_ui_*
        │
        ▼
客户端插件 lib/client.js（通过 DSH 公开插槽 conversation.chat.markdown.fence 加载）
  ├─ 解析宿主注入的渲染载荷
  ├─ 统一组件注册表 COMPONENTS = { checklist, progress, ... }
  ├─ 每个组件包在错误边界 ComponentBoundary 中（单个组件异常不影响整条消息）
  ├─ 文本全部作为 React 文本节点输出，绝不注入 HTML / 执行模型生成的脚本
  └─ 交互 → POST /api/v2/action（乐观更新 + 失败回滚）；每 2.5s + 窗口 focus 时拉取 /api/v2/render 同步 AI 修改
        │
        ▼
lib/store.js → $DSH_HOME/interactive-ui/state.json（原子写入 + 损坏文件备份）
```

- 宿主插件通过公开服务装配：`inject = ['webServer', 'tools']`，并通过 `ctx.get('systemPrompt').section(...)` 注入提示词。
- 客户端插件通过 `ctx.slots.inject('conversation.chat.markdown.fence', ...)` 注册 `interactive-ui` 代码块渲染器；无需构建步骤，直接由 DSH 模块加载器加载（`window.__ModuleLoader__.load`）。
- 协议校验、状态合并与组件规格全部在 `lib/validation.js`，前后端共用同一份规则：`COMPONENT_SPECS`、`normalizeDocument`、`normalizeDefinition`、`initialStateFor`、`mergeState`、`applyActionToRecord`、`summarizeRecord`。

### 文件结构

| 文件 | 作用 |
|---|---|
| `lib/index.js` | 宿主插件：代码块识别与剥离、HTTP API、AI 工具、系统提示、服务装配 |
| `lib/validation.js` | 协议 v1 + v2：校验、归一化、12 类组件规格、状态初始化/合并/动作/摘要 |
| `lib/store.js` | 持久化：JSON 存储、v1→v2 读时升级、revision/历史/墓碑、原子写入与损坏备份 |
| `lib/client.js` | 浏览器端：宿主插槽、渲染载荷解析、组件注册表、12 个视图、样式注入、错误边界、轮询同步 |
| `lib/styles.css` | 样式源文件（`scripts/sync-styles.cjs` 把它内嵌进 `lib/client.js`，有单测校验一致） |
| `scripts/sync-styles.cjs` | 把 `lib/styles.css` 同步进 `client.js` 的 `STYLE_TEXT` |
| `cordis.patch.yml` | DSH 插件 bundle 声明 |
| `package.json` | 插件清单、导出、`dsh` 元数据、测试脚本 |
| `test/*.test.mjs` | 协议 / 存储 / 宿主 / 客户端 / v2 集成，共 44 个测试 |
| `docs/` | 2.0 / 1.0 / 2.1 的效果截图、升级报告 `v2-upgrade-report.md`、隐式触发优化报告 `v3-implicit-trigger-report.md` |

---

## 3. 安装与启用

要求：DSH 已初始化对应 profile；Node.js ≥ 22（仅运行测试时需要）。插件本身不需要 `npm install` 或构建。

### 方式 A：本地 link（当前桌面端采用）

```powershell
# 1) 把插件目录以 link 方式加入 profile 依赖（若已安装可跳过）
dsh plugin --profile desktop add link:F:\dsh-workspace\dsh-interactive-ui

# 2) 检查 profile 的 package.json，确保 dsh-interactive-ui 出现在两个位置
#    - dependencies: "dsh-interactive-ui": "link:F:/dsh-workspace/dsh-interactive-ui"
#    - dsh.profile.bundles: 数组末尾包含 "dsh-interactive-ui"

# 3) 完全退出并重新打开 DSH 桌面端，使新的宿主代码与客户端代码生效
```

> 仅 `pnpm add` 不一定会写入 `dsh.profile.bundles`；缺少时请手动补上。文件需保存为 **UTF-8 无 BOM**。

### 方式 B：从 GitHub 安装

```powershell
dsh plugin --profile <profile> add github:edwardashcombe-design/dsh-interactive-ui
```

然后重启 DSH。

### 方式 C：隔离测试 profile（本仓库端到端测试采用）

```powershell
dsh plugin --profile iui-test add link:F:\dsh-workspace\dsh-interactive-ui
# 编辑 $DSH_HOME/profiles/iui-test/package.json 的 dsh.profile.bundles 加入 dsh-interactive-ui
# 用独立端口启动 DSH（避免影响日常实例）：
#   dsh --profile iui-test --host 127.0.0.1 --port 64622 --no-open
```

### 验证已启用

打开任意聊天，发送「帮我把这三件事整理成可勾选清单：确认预算、联系供应商、周三前出方案。」；若回复中出现可点击的清单卡片，即已生效。也可以查看 `GET http://<host>:<port>/interactive-ui/api/health`，应返回 `protocol_v2: "interactive-ui/v2"` 与 12 个组件类型。

状态文件位置：`$DSH_HOME/interactive-ui/state.json`（`DSH_HOME` 未设置时为 `~/.dsh`）。

---

## 4. 使用说明

### 对普通用户

直接用自然语言提需求即可，不需要写 JSON 或代码，例如：

- 「给我生成一个交互组件 / 把刚才的内容变成卡片。」
- 「把这些信息整理成可勾选清单。」
- 「把这个方案制作成交互面板。」
- 「帮我比较这三款耳机，可以按参数逐个挑，也可以直接选一款。」
- 「把这些英语单词做成记忆卡片。」
- 「把刚才的选择记成一个表格。」
- 「把本周学习计划标题改成「本周学习计划（已调整）」，末尾再加两项，勾选状态保留。」
- 「我勾了哪些？还差什么没做？」

普通问答、解释、闲聊默认不会附带组件。

### 触发策略（写入系统提示词，不依赖业务分类）

AI 按以下因素自行判断：

1. **结构化展示是否更清晰**：清单、对比、步骤、表格、时间线等。
2. **是否存在交互需求**：用户会点击、填写、勾选、翻卡、调数值、切标签页等。
3. **是否需要持续记录或更新**：进度、打卡、待办、选择结果、表单数据。
4. **是否明显改善信息呈现效率**：否则保持纯文字。

规则约束：

- 用户明确要求交互组件/卡片/面板/表单/清单时优先生成。
- 普通问答、解释、闲聊，或组件没有交互价值时，保持纯文字；不允许为了展示组件而强行生成。
- 当需求明确且适合通过交互组件解决时（即使没有明说「生成组件」），直接生成一个结构合理、可直接使用的初始版本，再邀请用户修改；不要先问「要不要我帮你做成组件/面板/表格？」。
- 只有缺少关键数据、无法合理确定组件结构时，才先用文字做必要澄清（一次问清 1–2 个关键问题）。
- 示例：用户说「我最近不知道自己的时间花在哪里，想看看每天都在做什么」→ 直接生成每日时间记录 `table`（时间段、活动内容、活动分类、耗时、`+ 添加记录` 按钮、按活动分类的每日时间分布 `summary`），附带少量示例行并说明可删除后开始记录。
- 一条代码块可包含 1–12 个组件，可独立或组合调用；组件 ID 在同一消息内唯一。

### 典型组件场景

| 场景 | 生成组件 |
|---|---|
| 制定计划/待办 | `checklist`（可勾选、增删条目、内嵌完成进度条）+ 可选 `progress` |
| 比较产品/方案 | `comparison`（整体选一款 + 按参数逐项挑）或 `selection` |
| 记录信息（如时间记录/日志/开销） | `table`（行选择、增删行、排序，可用 `summary` 做实时分组统计）、`timeline`、`form` |
| 制作学习卡片 | `flashcard`（翻面、上一张/下一张、标记记住） |
| 日程/活动 | `calendar`（按日期查看、添加/删除日程） |
| 计数/配额 | `counter`（增减、直接设定、重置） |
| 多段资料切换/折叠 | `tabs`、`accordion` |

---

## 5. 数据协议

### 5.1 v2 文档

AI 在回复中输出一个语言标记为 `interactive-ui` 的代码块，内容为一个 JSON 文档：

```json
{
  "protocol": "interactive-ui/v2",
  "components": [
    {
      "type": "checklist",
      "component_id": "plan_tasks",
      "title": "今日学习任务",
      "items": [
        { "id": "t1", "text": "完成模拟电路第二章复习", "checked": false },
        { "id": "t2", "text": "整理第三章公式", "checked": false }
      ]
    },
    {
      "type": "progress",
      "component_id": "plan_progress",
      "title": "今日进度",
      "label": "已完成 0 项",
      "value": 0,
      "max": 2,
      "editable": true
    }
  ]
}
```

说明：

- 顶层也可以直接给单个组件对象（`protocol` 缺省时自动按 v2 识别）；单条代码块最多 12 个组件。
- 也可以写多个 `interactive-ui` 代码块，宿主会分别渲染。
- 标识符（`component_id` 以及各条目 `id`）限 1–80 字符，仅允许 `A-Za-z0-9_.:-`；同一消息内 `component_id` 唯一。跨轮修改时保持 `component_id` 与条目 `id` 稳定，用户状态才能保留。
- 所有文本按纯文本处理（无 HTML/Markdown/脚本执行）。
- 未知字段会被丢弃；超长/超量/非法数据会被拒绝，v2 文档校验失败时渲染为错误卡片而不是裸 JSON。

### 5.2 组件 Schema 一览

| 类型 | 主要字段（除 `type`、`component_id` 外） | 用户可做的事 |
|---|---|---|
| `checklist` | `title`、`items:[{id,text,checked?}]`、`allow_add?`、`allow_remove?` | 勾选/取消勾选、添加条目、删除条目；自动显示 `已完成/总数`、完成进度条；已完成文字变灰并加删除线 |
| `progress` | `title`、`value`、`max?`、`label?`、`editable?` | 只读进度条；`editable` 时提供加减/设定控件 |
| `selection` | `title`、`description?`、`options:[{id,label,description?}]`、`multiple?`、`required?` | 单选或多选，显示已选数量 |
| `table` | `title`、`columns:[{id,label}]`、`rows:[{id,cells:{colId:text}}]`、`selectable?`、`allow_add?`、`allow_remove?`、`add_label?`、`summary?` | 选择行、按列排序、删除行、通过行内表单添加新行；`summary:{groupBy,valueColumn,title?,unit?}` 自动渲染分组汇总（合计、行数、占比与分布条），随用户/AI 增删改行动态更新；`add_label` 自定义添加按钮文字 |
| `comparison` | `title`、`items:[{id,name,subtitle?}]`、`criteria:[{id,label,values:{itemId:text}}]`、`note?` | 选整体更倾向的一款；按每个参数逐项挑选；显示当前偏好 |
| `timeline` | `title`、`events:[{id,time,title,text?,done?}]`、`allow_add?`、`allow_remove?` | 标记事件完成、添加/删除事件 |
| `form` | `title`、`description?`、`fields:[{id,label,type,placeholder?,required?,options?,min?,max?,step?,maxLength?}]`、`submit_label?` | 填写文本/多行/下拉/数字/日期/复选字段，提交、重置；提交后显示填写摘要 |
| `flashcard` | `title`、`cards:[{id,front,back,hint?}]` | 翻面、上一张/下一张、直接跳转、标记已记住；显示进度与记住数量 |
| `calendar` | `title`、`month:"YYYY-MM"`、`events:[{id,date:"YYYY-MM-DD",title}]`、`allow_add?`、`allow_remove?` | 选择日期查看/添加/删除日程，标记有活动日期 |
| `counter` | `title`、`value` 或 `initial`、`step?`、`min?`、`max?`、`unit?` | 加减、直接设定数值、重置 |
| `tabs` | `title?`、`tabs:[{id,label,content}]` | 在标签页间切换 |
| `accordion` | `title?`、`sections:[{id,title,content,open?}]`、`multiple?` | 展开/折叠分节（`multiple:false` 时手风琴互斥） |

字段校验上限（节选）：条目 50、表格行 60、表格列 12、字段 30、卡片 60、时间线事件 60、日历事件 60、标签页 20、折叠分节 30、对比项 20、标题 120 字、正文 2000–4000 字等，详见 `lib/validation.js` 的 `LIMITS`。

### 5.3 旧版 v1 协议（保留兼容）

旧消息中的单组件协议继续有效，不需要迁移：

```json
{
  "type": "interactive_checklist",
  "component_id": "example_001",
  "title": "今日学习任务",
  "items": [
    { "id": "task_001", "text": "完成模拟电路复习", "checked": false },
    { "id": "task_002", "text": "整理课程公式", "checked": false }
  ]
}
```

另有 `interactive_progress`。新生成的组件一律使用 v2；AI 仍可通过 `interactive_ui_update` 修改旧的 v1 组件（会自动升级其定义协议）。

---

## 6. 状态与持久化

- **存储位置**：`$DSH_HOME/interactive-ui/state.json`，格式 `{ "version": 2, "components": { "<storageKey>": record } }`。
- **存储键**：`JSON.stringify([conversationId, messageId, componentId])`，因此不同对话、不同消息、不同组件天然隔离；同一对话内不同 `component_id` 互不干扰。
- **读取升级**：v1 状态文件（`version: 1`）在加载时自动补全 `definitionVersion`、`history`、`deleted`、`revision`，下次写入变为 v2 格式；旧文件不会被删除。
- **记录结构（概念）**：`conversationId`、`messageId`、`componentId`、`definition`、`definitionVersion`、`revision`、`state`、`updatedAt`、`history[≤30]`、`deleted/deletedAt`。
- **自动保存**：每次点击/输入都会乐观更新 UI，并调用 `/api/v2/action` 持久化；失败时回滚并提示。
- **刷新与重进**：页面加载时通过 `/api/v2/render` 用消息里的定义 + 磁盘里的用户状态重新水合。
- **AI 修改保留状态**：`interactive_ui_update` 对定义做浅合并并调用 `mergeState`：相同 id 的条目保留勾选、输入、选项、翻面、行选择/排序、日历选择、计数等状态；新条目使用传入初始值；被删条目的状态移除；`preserve_state:false` 才会重置。
- **重新生成与版本管理**：同一消息内 AI 修改/重渲染定义时 `definitionVersion` 递增并保存历史快照（最多 30 条）；`revision` 每次状态变更递增，客户端借此避免旧轮询覆盖新点击。新消息使用相同 `component_id` 是独立组件。
- **删除**：`interactive_ui_delete` 把记录置为墓碑（清空 `definition`/`state`），客户端显示「组件已删除」占位，不再复活。
- **损坏容错**：状态文件损坏时自动改名为 `state.json.corrupt-<timestamp>` 备份并重新开始，不会拖垮聊天界面。
- **并发**：写入使用临时文件 + 重命名原子替换；Node 单线程下同步写入天然串行。

---

## 7. AI 工具与 HTTP API

### 7.1 AI 工具（`ctx.tools.register`）

| 工具 | 用途 |
|---|---|
| `interactive_ui_list` | 读取当前对话全部组件的最新定义与用户状态（可按 `component_id` 过滤，`include_deleted` 查看墓碑）；`conversation_id` 省略时取当前会话 |
| `interactive_ui_update` | 修改已有组件：`component_id` + 部分 `definition`（浅合并）；保留相同 id 的状态；`preserve_state?:false` 才重置；旧参数 `title/items/value/max/label` 兼容 |
| `interactive_ui_delete` | 删除组件并保留墓碑；`message_id` 省略时作用于该对话最近更新的同名组件 |
| `interactive_ui_action` | 代用户执行一次组件动作（如 checklist `toggle`/`add_item`/`remove_item`、progress `set_value`/`increment`、selection `select`、form `set_field`/`submit`、flashcard `flip`/`next`/`prev`/`set_known`、counter `increment`/`decrement`/`set`、tabs `select_tab`、accordion `toggle` 等） |

系统提示词还要求 AI：回答用户状态或修改组件前先调用 `interactive_ui_list`；修改后自然语言回复用户，不粘贴工具 JSON；不要为重置状态重复输出未变化的组件。

### 7.2 HTTP API

前缀 `/interactive-ui/api/`，仅接受本机回环请求（遵循宿主 `connection.requestRejection`）。`GET /health` 无需额外头；其余为 `POST`，要求 `Content-Type: application/json` 且带请求头 `x-dsh-interactive-ui: 1`。请求体上限 512 KB。

| 端点 | 方法 | 用途 |
|---|---|---|
| `/health` | GET | 版本、存储版本、组件数量、支持的组件类型 |
| `/render` | POST | v1 渲染：返回旧组件的定义 + 用户状态 |
| `/toggle` | POST | v1 清单勾选/增删条目 |
| `/v2/render` | POST | 水合 v2 文档：校验定义、读取/初始化/合并用户状态 |
| `/v2/action` | POST | 对已有组件执行动作并持久化 |
| `/v2/state` | POST | 读取对话内组件状态列表 |

统一返回 `{ ok: true, value }` 或 `{ ok: false, error, message }`。

---

## 8. 安全与稳定性

- **不执行模型输出的代码**：不注入 HTML、不 `eval`、不加载外部脚本；所有 AI/用户文本经 `cleanText` 清洗后以 React 文本节点渲染；只渲染预定义的 12 类组件视图。
- **Schema 校验**：类型必须在注册表内；ID、长度、数量、数值范围、日期格式、字段类型、选项值等逐项校验；未知字段丢弃；非法 v2 文档渲染为错误卡片。
- **组件级错误边界**：每个组件独立 `ComponentBoundary`，单个组件渲染异常只显示该组件的错误占位，不影响消息与整个聊天界面；错误提示经过脱敏，不泄露内部细节。
- **注册与监听不重复**：通过 DSH 插槽机制注册渲染器；客户端同步轮询在组件卸载时清理 `setInterval` 与事件监听；利用 `revision` 和定义签名去重，避免状态被旧响应覆盖。
- **状态隔离**：对话 + 消息 + 组件三级键，动作请求必须带齐三者的身份，宿主只修改对应记录。
- **只读/受限能力**：组件只能读写自身状态，不能访问宿主文件、网络、剪贴板或其他组件；跨组件动作/读取由宿主按 ID 校验，越权或不存在的 ID 返回错误。
- **传输限制**：POST 需要自定义头（降低跨站表单请求面）、仅回环地址、JSON Content-Type、512 KB 请求体上限。
- **数据健壮性**：损坏状态文件自动备份重建；v1/v2 状态兼容读取；墓碑防止删除组件被旧消息轮询复活。

---

## 9. 兼容性

升级前已检查本机 profile 中现有相关插件与 DSH 能力：

| 对象 | 检查结果 | 处理 |
|---|---|---|
| `dsh-choice-cards` | 独立插件（`F:\DSH\.dsh\profiles\desktop\node_modules\dsh-choice-cards`），使用 `conversation.chat.markdown.fence` 的 `choice-cards` 语言；与 `interactive-ui` 语言互不冲突 | 未修改、未删除；保留原样 |
| `dsh-genui` | 独立插件（同目录 `dsh-genui`），自带 `genui` fence 与 `schemaJson` 渲染机制；DSH 当前版本下未运行其核心代码改动 | 未修改、未删除；保留原样 |
| `schemaJson` | DSH 宿主/其他插件提供的结构化渲染能力，不属于本插件 | 未触碰 |
| `continueChat.execute()` | 属于对话延续/第三方插件接口；本插件无需也不调用 | 未改动 |
| 旧版 Interactive UI 1.0 | 旧消息、旧 prompt、旧工具调用、旧 API、旧状态文件 | 全部向后兼容；v1 消息渲染路径保留，v1 状态读时升级；`interactive_ui_update` 可平滑升级旧组件定义 |

**未破坏性检查**：`dsh-interactive-ui` 只通过公开服务/插槽扩展；未改 DSH 核心源码，未改动其他插件文件。桌面端 profile 中三个插件可同时保留。

---

## 10. 测试

### 10.1 单元与集成测试

```powershell
cd F:\dsh-workspace\dsh-interactive-ui
npm test
# 或 node --test test/*.test.mjs
```

当前结果：**44 个测试全部通过**（协议 / 存储 / 宿主 / 客户端 / v2 集成）。覆盖：

- v1/v2 协议校验、别名、数量/长度限制、XSS/恶意字段不落地；
- 12 种组件的动作、状态摘要、AI 工具列表/修改/删除/动作执行；
- 多组件文档、消息内组件 ID 冲突、墓碑、损坏存储恢复、原子写入、v1 状态升级；
- 状态合并保留原 id 条目、删除条目状态移除、版本历史、`preserve_state:false`；
- 客户端注册表、错误边界、API 基址回归检查、样式内嵌一致性；
- 表格 `summary` 分组汇总/占比/动态更新、`add_label` 与 AI 更新保留用户自定义行；隐式触发提示词关键规则；分布条渲染器。

修改 `lib/styles.css` 后请先执行：

```powershell
node scripts/sync-styles.cjs
npm test
```

### 10.2 实际运行测试（隔离测试 profile，独立端口 64622，真实模型驱动）

| # | 验收场景 | 实际结果 |
|---|---|---|
| 1 | 普通聊天不生成组件 | 通过：问「天空为什么是蓝色」，纯文字回答，无任何组件 |
| 2 | 用户要求制定计划 → 任务组件 | 通过：生成 `weekly_study_plan` 清单 + 进度条；点击、取消勾选、添加/删除条目、进度实时更新 |
| 3 | 用户要求比较产品 → 对比组件 | 通过：生成 `comparison` 对比三款耳机，选整体款式与逐参数偏好后徽标更新、刷新保留 |
| 4 | 用户要求记录信息 → 记录组件 | 通过：AI 读取用户选择后生成 `table` 记录（9 行）；行选择、添加行、删除行、排序可用，状态持久化 |
| 5 | 用户要求制作学习卡片 → 记忆组件 | 通过：5 张英语单词卡，翻面、切换、标记记住、刷新恢复 |
| 6 | 同一条消息生成多个不同组件 | 通过：一条回复内生成「对比 + 2 个选择」共 3 个组件，另有清单+进度组合文档 |
| 7 | 用户点击后正确更新数据 | 通过：清单、进度、选择、表格、记忆卡、日历、表单、计数器、时间线、标签页、折叠面板均通过点击/操作验证（单测 + 实跑） |
| 8 | 刷新页面后数据保留 | 通过：多次刷新后所有组件状态与 AI 修改均保留 |
| 9 | AI 修改原组件后保留用户数据 | 通过：要求改名并加 2 项后，标题更新、`1/12` 与已勾选条目保留，刷新后仍为新标题与 12 项 |
| 10 | 连续对话按上下文生成合适组件 | 通过：根据前文选择结果生成决策记录表；新对话里「三件事整理成可勾选行动清单」生成 `three_task_action_plan`，与其他对话隔离 |
| — | 移动端 | 通过：390×844 视口无横向溢出（`document.scrollWidth=390`），表格横向滚动可用，卡片与按钮自适应 |
| — | 暗色模式 | 通过：DSH 暗色主题变量生效；修复了暗色下主按钮白底白字对比度问题后重测通过 |
| — | 旧版 1.0 组件兼容 | 通过：升级后的插件在旧会话继续渲染旧清单/进度条并保留原状态 |
| — | 原有聊天功能 | 通过：测试期间无控制台错误，普通消息渲染、输入、会话切换正常 |
| 2.1-1 | 隐式触发（未明说「生成组件」） | 通过：用户说「我最近有点不知道自己的时间花在哪里了，想看看自己每天都在做什么。」AI 未先询问「要不要创建」，直接生成「每天的时间去向」`table`（日期/时间段/活动内容/活动分类/耗时，3 行示例，`+ 添加记录` 按钮，按活动分类的「时间分布」`summary`，初始合计 190 分钟） |
| 2.1-2 | 记录表交互与实时统计 | 通过：点击「+ 添加记录」新增「背单词 · 学习 · 30分钟」后变为 4 行，合计 220 分钟，分布立即更新为 工作 90/40.9%、娱乐 60/27.3%、休息 40/18.2%、学习 30/13.6% |
| 2.1-3 | 刷新保留与 AI 读取 | 通过：刷新后合计仍为 220 分钟；追问「帮我看看我刚添加的那条记录是什么？现在时间分布怎么样？」AI 调用 `interactive_ui_list` 后准确复述「背单词 22:00–22:30 学习 30分钟」及 4 行合计 220 分钟的分布 |
| 2.1-4 | 普通聊天仍保持纯文字 | 通过：新会话问「天空为什么是蓝色的？简单说两句就行。」→ 纯文字回答，页面组件数为 0 |

> 真实运行测试使用独立 profile `iui-test`，未影响日常 profile 的插件与数据。2.0 截图见 `docs/v2-desktop.png`、`docs/v2-mobile.png`、`docs/v2-dark.png`；2.1 隐式触发截图见 `docs/v3-implicit-desktop.png`、`docs/v3-implicit-mobile.png`、`docs/v3-implicit-dark.png`。详细记录与未解决项见 [`docs/v2-upgrade-report.md`](docs/v2-upgrade-report.md) 和 [`docs/v3-implicit-trigger-report.md`](docs/v3-implicit-trigger-report.md)。

---

## 11. DSH 核心代码修改清单

**无。** 本次升级（含 1.0 开发过程）未修改任何 DSH 核心源码；仅新增/修改本插件仓库文件，以及桌面端/测试 profile 的插件依赖与 bundle 配置（`package.json`）和本地状态文件。1.0 时期对测试 profile 的配置属于测试环境，不影响 DSH 核心。

---

## 12. 已知限制与后续方向

- **表格单元格只读**：目前 `table` 支持行选择、按列排序、增删行，但不支持直接双击/行内编辑单元格；需要修改单元格内容可由 AI 用 `interactive_ui_update` 完成。
- **表格 `summary` 仅支持按一列分组并对一列数值求和**：不支持多级分组、计数型汇总（非数值列）或自定义公式；`groupBy` 对应的可见列在表格中仍显示，但汇总只统计 `valueColumn` 中可解析出数字的行（支持 `90`、`90分钟`、`1.5` 这类写法）。
- **客户端测试环境**：`test/client.test.mjs` 用轻量 fake React 渲染器验证视图构造与交互逻辑；真实浏览器行为由端到端测试覆盖。
- **AI 触发质量依赖模型**：2.1 提示词已明确「需求明确时主动生成初始版本、不要把是否生成组件当默认确认步骤、必要时才澄清」，但模型偶发判断偏差仍可能存在；隐式触发测试目前只在 DeepSeek-V4.1-Flash High 上实跑过，其他模型可能表现不同。
- **客户端轮询**：AI 外部修改通过 2.5s 轮询 + 焦点刷新同步（本地交互即时更新）；如需跨窗口秒级同步可改为 SSE/WebSocket，当前未实现。
- **会话删除**：删除整个会话不会自动清理该会话下的组件记录（墓碑机制仅针对 `interactive_ui_delete`）；后续可在宿主会话删除事件中联动清理。
- **暗色主题主按钮**：DSH 暗色主题把主按钮填充解析为浅色，因此本地对 `--iui-on-accent` 做了深色适配；若未来 DSH 主题色变化，可能需要重新核对对比度。

---

## License

MIT
