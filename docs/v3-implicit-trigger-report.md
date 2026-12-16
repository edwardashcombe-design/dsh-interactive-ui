# Interactive UI 2.1：隐式触发优化报告

日期：2026-12-17
目标：解决「用户没有明说生成组件，但需求明确且适合组件化时，AI 只问『要不要帮你搭建』却不生成组件」的问题，同时保持普通聊天的自然性。

---

## 1. 升级前架构与问题定位

### 1.1 架构（升级前，2.0）

- **生成路径**：AI 在普通回复中输出 ```` ```interactive-ui ```` 代码块（内容为 `interactive-ui/v2` JSON 文档）→ 宿主插件 `lib/index.js` 的 `extractDocuments()` 识别并从展示文本中剥离 → 注入渲染载荷 → 客户端 `lib/client.js` 通过 `conversation.chat.markdown.fence` 插槽渲染 → 交互通过 `/interactive-ui/api/v2/action` 落盘到 `lib/store.js`（`interactive-ui/state.json`）。
- **触发路径**：系统提示词由宿主 `ctx.get('systemPrompt').section('interactive-ui', ...)` 注入；工具 `interactive_ui_apply` 的历史消息也会把 `parts.v2` 渲染出来并剥离原始代码块。
- **表格组件**：支持列、行、选择、增删行、排序；没有分组汇总能力。

### 1.2 复现的问题

测试输入：

> 我最近有点不知道自己的时间花在哪里了，想看看自己每天都在做什么。

实际结果：AI 正确识别了「时间记录」场景，但最终只用文字问用户「要不要我帮你搭建一个每日时间记录表？」，没有输出任何 `interactive-ui` 代码块，也没有调用工具。原因有二：

1. **提示词缺口**：2.0 提示词只写了「用户明确要求组件时优先生成」「不确定时先用文字回答」，缺少对「用户未明说、但需求明确且适合组件化」场景的明确指令，模型自然选择了保守确认。
2. **组件能力缺口**：时间记录面板需要「按时长自动汇总分类分布」，原 `table` 只有行数据，没有汇总结构；即使生成也只能是裸表。

---

## 2. 升级方案

### 2.1 提示词（`lib/index.js` 的 `PROMPT_TEXT`）

新增明确的隐式触发规则，不引入任何业务分类白名单：

- **Implicit need**：当用户描述的问题明确受益于结构化/可交互面板时，主动生成一个合理的初始版本；不要把「是否生成组件」作为默认确认步骤；用户没有明确要求生成组件，不等于不允许生成。
- **Clarify only when needed**：只有缺少关键数据、无法合理确定组件结构时才先用文字澄清（一次问清 1–2 个关键问题）；普通问答/闲聊/解释仍然保持纯文字，不为展示组件而强行生成。
- **Implicit-need example**：把时间记录场景写成示例（生成 `table`：时间段、活动内容、活动分类、耗时、`+ 添加记录` 按钮、按分类的 `summary` 分布；附少量示例行并说明可删除）。
- 补充 `table.summary` 与 `add_label` 的用法说明，并保留已有的显式命令、组合组件、`interactive_ui_list/update/delete/action` 规则。

### 2.2 表格分组统计（`table.summary` / `add_label`）

`table` 组件新增两个可选字段：

```json
{
  "type": "table",
  "component_id": "time_log",
  "title": "每天的时间去向",
  "columns": [
    { "id": "date", "label": "日期" },
    { "id": "period", "label": "时间段" },
    { "id": "activity", "label": "活动内容" },
    { "id": "category", "label": "活动分类" },
    { "id": "minutes", "label": "耗时" }
  ],
  "rows": [
    { "id": "r1", "cells": { "date": "2026-12-16", "period": "09:00-10:30", "activity": "写周报", "category": "工作", "minutes": "90" } }
  ],
  "allow_add": true,
  "allow_remove": true,
  "selectable": true,
  "add_label": "添加记录",
  "summary": { "groupBy": "category", "valueColumn": "minutes", "title": "时间分布", "unit": "分钟" }
}
```

校验与行为（`lib/validation.js`）：

- `add_label`：可选字符串，trim 后最长 24 字；不合法时回退默认值（不报错）。
- `summary`：可选对象；`groupBy` 必须是已定义的列 id，`valueColumn` 必须是列 id 且不等于 `groupBy`，`title` 最长 40 字，`unit` 最长 12 字；不合法时整个 `normalizeDefinition` 返回 `{ error: 'invalid_summary' }`，对应组件渲染为错误卡片，不影响同文档其他组件。
- 不存冗余汇总数据：每次渲染/读取时由 `normalizeTableSummary` 对当前行实时计算（`count`、`total`、`groups:[{key,value,count,pct}]`），因此用户增删行、AI `update`/`add_row`/`remove_row` 后统计自动保持一致。
- 数值解析：`parseLeadingNumber` 取字符串开头的数字（支持 `90`、`90分钟`、`90 min`、`1.5`、负数），无法解析的行不计入合计；全部无有效数值时 `total=0`，分布为空。

### 2.3 客户端（`lib/client.js` + `lib/styles.css`）

- `TableView` 底部根据 `def.summary` 渲染分布区块：标题（默认「分布」）+ 「合计 N 单位」、分段条（按组别着色，宽度按占比）、图例（组名、合计值+单位、占比一位小数）；无有效数据时显示提示文案。
- 添加按钮使用 `def.add_label || '添加一行'`。
- 表格设置最小宽度 `Math.max(240, 列数*92 + 多选列宽 + 删除列宽)`，窄屏下在 `.iui-table-wrap` 内横向滚动，避免 5 列在 390px 屏上被挤成竖条。
- 暗色适配与移动端适配沿用 2.0 的主题变量。

### 2.4 兼容性

- **协议**：`interactive-ui/v2` 结构不变，新增的 `summary` / `add_label` 均为可选；旧的、不含新字段的 `table` 定义完全不受影响。
- **持久化**：状态文件格式不变；`initialStateFor` / `mergeState` 不缓存汇总数据，旧记录可直接渲染。
- **旧组件与旧版协议**：v1 `interactive_checklist` / `interactive_progress`、旧 `/render` `/toggle` API、`interactive_ui_*` 工具集合全部保持不变。
- **已检查的现有插件**：`dsh-choice-cards`（仍安装并正常加载）、`dsh-genui`（`schemaJson` / `continueChat.execute()` 等私有能力未强行依赖，避免和公开的 fence 插槽 + v2 渲染链路冲突）；两者均未删除或重写。
- **DSH 核心代码**：无改动。

---

## 3. 修改文件清单

| 文件 | 改动 |
|---|---|
| `lib/index.js` | 系统提示词新增 Implicit need / Clarify only when needed / 隐式触发示例 / `table.summary` 与 `add_label` 说明 |
| `lib/validation.js` | `table` 列定义支持 `add_label`、`summary` 校验与默认值、`normalizeTableSummary` 实时汇总 |
| `lib/client.js` | `TableView` 渲染分布统计、`add_label` 按钮、表格最小宽度；内嵌样式随 `sync-styles` 更新 |
| `lib/styles.css` | 新增 `.iui-dist-*` 分布统计样式（含暗色变量与移动端换行） |
| `test/v2.test.mjs` | 新增 2 个测试：summary 汇总/动态更新/AI 更新保留/非法 summary 拒绝；提示词隐式触发规则 |
| `test/client.test.mjs` | 新增 1 个测试：分布条渲染器与 `add_label` |
| `docs/v3-implicit-trigger-report.md` | 本报告 |
| `docs/v3-implicit-desktop.png`、`docs/v3-implicit-mobile.png`、`docs/v3-implicit-dark.png` | 真实隐式触发会话的桌面 / 移动端 / 暗色截图 |
| `README.md` | 更新到 2.1：触发规则、表格新字段、测试数、实跑结果、限制 |

---

## 4. 测试结果

### 4.1 单元与集成测试

`npm test`：**44 个测试全部通过**（原 41 个 + 新增 3 个）。

新增覆盖：

- `table.summary` 初始 `total=190`、`groups` 三组；新增行后 `total=220`；删除行后回落；AI `interactive_ui_update` 保留用户自定义行；非法 `summary` 返回 `invalid_summary` 且状态不被修改。
- 提示词文本包含隐式触发关键规则与禁止默认确认的约束。
- 客户端分布条：分段宽度 75%/25%、图例占比 `56.3% / 25% / 18.8%`、`+ 添加记录` 按钮文案、空数据提示且不渲染分布条。

### 4.2 真实运行测试（隔离 profile `iui-test`，端口 64622，DeepSeek-V4.1-Flash High）

| 场景 | 结果 |
|---|---|
| 隐式触发输入：「我最近有点不知道自己的时间花在哪里了，想看看自己每天都在做什么。」 | **通过**。1 轮、4 秒内直接生成 `table`「每天的时间去向」，含日期、时间段、活动内容、活动分类、耗时 5 列，3 行示例，`+ 添加记录` 按钮，以及按「活动分类」汇总的「时间分布」（初始合计 190 分钟，工作 90/47.4%、娱乐 60/31.6%、休息 40/21.1%）。回复结尾是修改邀请，不是「要不要创建」的确认问题。 |
| 用户点击与实时统计 | **通过**。点击「+ 添加记录」→ 填写 `2026-12-16 / 22:00-22:30 / 背单词 / 学习 / 30分钟` → 添加后 4 行，合计 220 分钟，分布实时变为 工作 90/40.9%、娱乐 60/27.3%、休息 40/18.2%、学习 30/13.6%。 |
| 刷新持久化 | **通过**。刷新页面后仍为 4 行、合计 220 分钟。 |
| AI 读取用户数据 | **通过**。追问「帮我看看我刚添加的那条记录是什么？现在时间分布怎么样？」→ AI 调用 `interactive_ui_list`，准确回答新增记录「背单词 22:00–22:30，学习，30 分钟」以及 4 行合计 220 分钟的分布。 |
| 普通聊天不强行生成 | **通过**。新会话「天空为什么是蓝色的？简单说两句就行。」→ 纯文字回答，页面组件数为 0。 |
| 移动端 / 暗色 / 桌面截图 | **通过**（390×844 与 1280×900，无页面横向溢出；表格窄屏内横向滚动；暗色模式下分布色与文字对比度正常）。 |
| 原有业务组件回归 | 单元测试全量通过；真实会话中历史组件仍能正常渲染与同步（未删除/重写任何旧组件或旧协议）。 |

---

## 5. 未解决问题与说明

1. **模型依赖**：隐式触发实跑只在 DeepSeek-V4.1-Flash High 上完成一轮验证；提示词已尽量明确，但不同模型或更模糊的请求仍可能选择先澄清。可继续在后续版本用更多模型/输入回归。
2. **`summary` 能力边界**：只支持「按一列分组、对一列数值求和、展示占比」；不支持多级分组、计数汇总、平均值/最大值或自定义公式。
3. **示例数据**：AI 生成的初始表格可能带示例行（本次为 3 行，标注了「（示例）」），需要用户删除后录入真实数据；提示词已要求说明可删除，但无法保证所有模型都会标注示例。
4. **测试服务器**：真实运行测试用的是独立 profile 与独立端口；日常桌面端已 link 本插件，需要完全退出并重开 DSH 后才会加载 2.1 的提示词与客户端代码。
5. **数据清理**：删除整个会话仍不会自动清除其组件记录（沿用 2.0 的已知限制）。
