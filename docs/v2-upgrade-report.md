# dsh-interactive-ui 2.0 升级报告

日期：2026-12-16　｜　目标：把 Interactive UI 1.0（学习清单/进度条）升级为通用生成式 UI 2.0（Universal Generative UI）。

---

## 1. 升级前架构（1.0）

- **插件形态**：DSH profile 插件（`cordis.patch.yml` + `lib/index.js`），已 link 安装到桌面端 profile（`dsh-interactive-ui` 出现在 `dependencies` 与 `dsh.profile.bundles`）。
- **消息渲染**：客户端通过公开插槽 `conversation.chat.markdown.fence` 注册 `interactive-ui` 语言渲染器；宿主从 Markdown 中识别代码块并注入渲染载荷。
- **协议**：单组件 `interactive-ui/v1`，仅 `interactive_checklist` / `interactive_progress`。
- **状态**：`lib/store.js` 单 JSON 文件（`$DSH_HOME/interactive-ui/state.json`，`version: 1`），键为 `[conversationId, messageId, componentId]` 三元组；支持原子写入与损坏备份。
- **AI 通信**：只有 `interactive_ui_list` / `interactive_ui_update`（旧参数）等雏形；提示词强烈偏向「学习任务/工作清单」场景。
- **测试**：31 个单测/集成测试通过；已在桌面端真实运行验证过 1.0 清单、进度条、刷新持久化、AI 读取勾选。

### 检查发现的问题

1. **业务场景硬编码**：系统提示词以学习/工作任务为默认触发，AI 很少在比较、记录、卡片等其他场景生成组件。
2. **单组件协议**：一条消息只能放一个组件，无法组合调用。
3. **组件种类过少**：只有 Checklist 与 Progress，Radio/Select/Table/Flashcard/Calendar 等仅停留在文档设想，没有统一注册表与规格。
4. **AI 修改能力弱**：`interactive_ui_update` 只支持旧字段（title/items/value…），无法修改选择、表格、卡片、日历等；没有删除/动作执行工具，也没有版本记录。
5. **组件实现耦合**：前端按类型硬编码渲染，缺少通用 action / state / summarize 规格；新增组件需要同时改多处。
6. **兼容性缺少显式验证**：未系统确认 `dsh-genui`、`dsh-choice-cards`、`schemaJson`、`continueChat.execute()` 等既有能力。

---

## 2. 升级方案

### 2.1 统一协议与校验层

- 新增 `interactive-ui/v2` 文档：`{ protocol: "interactive-ui/v2", components: [ ... ] }`，单文档最多 12 个组件，单消息可多个文档。
- `lib/validation.js` 扩展为组件规格表 `COMPONENT_SPECS`：每类组件都有 `normalize`（校验/归一化/别名）、`initialState`、`applyAction`、`mergeState`、`summarize`。
- 保留 v1 类型别名与旧路径：`interactive_checklist` / `checklist`、`interactive_progress` / `progress`；旧消息走 legacy 渲染路径。

### 2.2 12 类组件

`checklist`、`progress`、`selection`、`table`、`comparison`、`timeline`、`form`、`flashcard`、`calendar`、`counter`、`tabs`、`accordion`。

- 全部支持由宿主校验后的动态数据填充；
- 交互均通过统一的 `applyActionToRecord(definition, state, action, params)` 在宿主侧执行并持久化；
- 每个组件由 `ComponentBoundary` 包裹，单个失败只显示局部错误占位。

### 2.3 触发策略（与业务分类解耦）

系统提示词改为通用判断：

- 用户明确要求组件/卡片/面板/清单/表单/对比等 → 生成；
- 信息适合结构化展示且存在交互需求/持续记录需求，能明显提升呈现效率 → 生成；
- 普通问答、解释、闲聊或组件无交互价值 → 纯文字；
- 不确定时先用文字；不为展示组件而强行生成。

### 2.4 AI 读写闭环与版本管理

- `interactive_ui_list`：读取当前对话组件及用户状态（含摘要）。
- `interactive_ui_update`：`component_id` + 部分 `definition` 浅合并；按 id 合并状态，保留用户操作；`preserve_state:false` 才重置；旧参数 `title/items/value/max/label` 兼容；递增 `definitionVersion` 并存最多 30 条历史。
- `interactive_ui_delete`：置墓碑并清空定义/状态，客户端显示删除占位，避免轮询复活。
- `interactive_ui_action`：代用户执行一次组件动作。
- 状态记录增加 `definitionVersion`、`history`、`deleted/deletedAt`、`revision`；存储格式 v2 兼容读取 v1 并在下次写入时升级。

### 2.5 状态隔离与同步

- 键仍为 `(conversationId, messageId, componentId)`；动作必须携带完整三元组；
- 客户端乐观更新 + 失败回滚；每 2.5s 及窗口 focus 时拉取 `/api/v2/render` 同步 AI 修改；用 `revision` 防止旧轮询覆盖新操作；
- 新消息中相同 `component_id` 属于独立组件；同一消息内定义变化时按 id 保留状态。

### 2.6 安全

- 不执行模型生成的 HTML/JS；纯文本字段清洗 + React 文本节点渲染；
- 逐字段校验类型/长度/数量/范围/日期；未知字段丢弃；非法 v2 渲染为错误卡片；
- API 仅回环地址、要求自定义请求头与 `application/json`、512KB 体积上限；
- 组件错误边界；轮询与事件监听卸载时清理；`ComponentBoundary` 重置键避免跨组件污染。

---

## 3. 兼容性方案与检查

| 检查对象 | 现状 | 本升级处理 |
|---|---|---|
| `dsh-choice-cards` | 独立插件，注册 `choice-cards` fence | 不修改、不删除；语言隔离，互不影响 |
| `dsh-genui` | 独立插件，`genui` fence + `schemaJson` 渲染能力 | 不修改、不删除；不共享全局状态 |
| `schemaJson` | 既有结构化渲染机制 | 不触碰、不依赖 |
| `continueChat.execute()` | 既有对话/插件延续接口 | 不调用、不修改 |
| 1.0 旧消息 | 旧 `interactive-ui` v1 fence | 保留 legacy 渲染路径，旧会话照常显示 |
| 1.0 旧状态文件 | `{version:1, components}` | 读时补齐字段，下次写入升级为 v2 |
| 1.0 旧工具参数 | `title/items/value/max/label` | `interactive_ui_update` 继续兼容；v1→v2 类型自动升级 |

结论：升级为**纯插件层增量实现**，对 DSH 核心与既有插件零修改。检查方式为读取桌面端 profile 的已装插件源码、DSH 插件 API/插槽/工具注册实现与当前运行实例。

---

## 4. 实施内容

- 重写/扩展 `lib/validation.js`：v2 文档与 12 类组件规格、校验、动作、合并、摘要，后端 90KB 核心逻辑。
- 重写 `lib/index.js`：v2 文档提取与剥离、注入载荷、`/api/v2/*` 路由、4 个 AI 工具、通用触发提示词、循环/错误边界 API 安全。
- 扩展 `lib/store.js`：v2 存储格式、v1 读时升级、历史快照、墓碑、revision。
- 重写 `lib/client.js`：统一组件注册表、12 个组件视图、通用动作派发、错误边界、v2 渲染载荷、轮询与焦点同步、暗色适配。
- 更新 `lib/styles.css` 并由 `scripts/sync-styles.cjs` 内嵌进客户端；修复暗色主题下主按钮对比度。
- 更新 `README.md` 与本文档；保留 1.0 截图并新增 2.0 桌面/移动/暗色截图。
- 测试扩展为 5 个文件共 41 个测试。

---

## 5. 实际测试结果

### 5.1 自动化测试

命令：`npm test`（`node --test test/*.test.mjs`）→ **41 pass / 0 fail**。

覆盖：v1/v2 校验与限制、全部 12 类组件动作与摘要、合并/删除/墓碑/历史、AI 工具、HTTP API（含旧接口）、客户端注册表/错误边界/API 基址回归/样式内嵌一致性。

### 5.2 真实运行测试

环境：独立 profile `iui-test`，独立端口 `64622`，真实 DSH 桌面 Web 前端 + 真实模型；Playwright 驱动真实点击、输入与刷新。未改动日常 profile 的运行实例（其插件已 link 到本仓库，重启即可加载 2.0）。

| 场景 | 结果 | 关键证据 |
|---|---|---|
| 1. 普通聊天不生成组件 | 通过 | 「天空为什么是蓝色」回复为纯文字；页面组件数 0 |
| 2. 计划 → 任务组件 | 通过 | `weekly_study_plan` 清单 + 进度条；勾选/取消/增删/进度同步更新；刷新保留 |
| 3. 比较产品 → 对比组件 | 通过 | `hp_compare` 三款耳机；选中 B 款与逐参数选择生效；刷新保留 |
| 4. 记录信息 → 记录组件 | 通过 | AI 读取选择后生成 `hp_decision_record` 表格（9 行）；行选择/添加行/删除行/排序正常，刷新保留 |
| 5. 学习卡片 → 记忆组件 | 通过 | `vocab_flashcards_5` 翻面/切换/标记记住/进度；刷新恢复 |
| 6. 同一条消息多个组件 | 通过 | 一条回复含对比 + 2 个选择，共 3 个组件；另一条含清单 + 进度；六个组件组合面板一次生成 |
| 7. 点击后正确更新数据 | 通过 | 12 类组件全部在真实页面验证：timeline 勾选变 1/3、form 填写并提交显示「已提交」、calendar 选 12-20 徽标更新、counter 2→4 杯、tabs 切到方案 B、accordion 展开 2/2；其余 6 类此前已验证 |
| 8. 刷新后数据保留 | 通过 | 上述 12 类组件刷新后状态全部保留，无错误提示 |
| 9. AI 修改保留用户数据 | 通过 | 改标题并加 2 项：标题变更、`1/12` 与已勾选条目保留，刷新后仍为新标题/12 项 |
| 10. 连续对话上下文生成 | 通过 | 根据选择结果生成记录表；新对话要求「三件事整理成可勾选行动清单」生成 `three_task_action_plan`，与旧对话数据隔离 |
| 移动端 | 通过 | 390×844 无横向溢出，表格容器可横向滚动；截图 `docs/v2-mobile.png` |
| 暗色模式 | 通过 | DSH 暗色变量生效；修复主按钮白底白字后实测前景/背景对比正常；截图 `docs/v2-dark.png` |
| 旧版 1.0 组件 | 通过 | 升级后旧会话中的旧清单/进度条继续显示且保留原状态 |
| 原聊天功能 | 通过 | 测试期间控制台 0 error、无错误占位，普通消息与输入正常 |

### 5.3 会话隔离实测

在 `天空为什么是蓝色` 对话中有 6 个组件（`weekly_study_plan` 为 `1/12`）；新建对话生成 `three_task_action_plan`，勾选后为 `1/3`；切回旧对话仅见旧组件且状态 `1/12`；再切回新对话 `1/3` 保留。证明按对话/消息/组件隔离。

---

## 6. 未解决/已知限制

1. **表格单元格暂不支持行内编辑**：表格支持行选择、删除、添加行、按列排序；单元格修改目前由 AI 通过 `interactive_ui_update` 完成。
2. **客户端轮询而非推送**：跨窗口/外部 AI 修改依赖 2.5s 轮询与 focus 刷新，未实现 SSE/WebSocket 实时推送。
3. **会话整体删除不联动清理**：组件记录按会话隔离，但删除整个会话时不会自动清除该会话的组件记录；后续可接宿主会话删除事件。
4. **测试环境的 React 替身**：`test/client.test.mjs` 用轻量 fake React 验证组件构造与交互，真实 DOM 由端到端测试覆盖。
5. **触发依赖模型**：是否生成组件由模型按提示词判断，仍可能有个例偏差；提示词和工具返回可继续调优。
6. **日常桌面端生效需要重启**：2.0 已在隔离实例完整验证；日常实例仍是旧进程，重启 DSH 后加载新版宿主与客户端代码。
7. **测试数据写入**：隔离测试与真实运行使用相同的 `$DSH_HOME`，测试对话组件记录写入了 `F:\DSH\.dsh\interactive-ui\state.json`；这些记录按会话隔离，不影响正常会话，可手动删除测试会话的条目（或删除状态文件重置全部组件状态）。

---

## 7. DSH 核心代码修改清单

**无。** 本插件全部通过公开服务、插槽、工具注册与系统提示词扩展实现；DSH 核心文件与既有插件代码均未修改。
