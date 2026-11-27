---
template_version: 1.0
task_id: TASK-0021
updated: 2026-11-27 16:58
stage: S4
status: in_progress
stakeholder: OWNER
resume_from: "S4/RV-0008 复评"
next_action: "新会话按复评提示词执行 G4 复评，并在 review.md 追加复核记录"
---

# 交接摘要：命令面板与直达连接

## 1 一句话现状

`RV-0008` 的 blocking（输入法组合期间回车与上下键被面板消费）与 10 条 minor 已全部整改并全绿，等待新会话复评。

## 2 已完成

- 排序纯函数：前缀 → 词边界 → 子序列 → 最近使用四级，空输入按最近使用倒序。
- 条目模型：动作来自注册表，连接按数据生成；置灰原因与首键提示齐备。
- 浮层：`F1` / `Ctrl+Shift+A` 唤起、上下键跳过置灰项、回车执行、`Esc` 关闭。
- 按键意图抽成 `palette/keys.ts`：输入法组合（`isComposing` 或 `keyCode 229`）期间一律忽略，8 条用例覆盖。
- 空态展示最近使用前 5 条；无键位不渲染空 `span`；面板层级降到 890 且对话框打开时不再打开。
- 面板关闭后经 `TerminalController.focusInput()` 把焦点交回终端，对话框打开时不抢焦点。
- 终端点击聚焦：`slot-body` 原生捕获 `mousedown`，按需 `activateTab`。
- 台账：未接线动作更新为 43 条，新增「命令面板交互用例缺失」「4.3.4 分组表述矛盾」两项遗留。
- 验证：tsc / eslint 0 error、24 个测试文件 285 条用例全绿、首屏 100.23KB gzip（合计 106.4KB）。

## 3 当前卡点

无；等待 G4 复评，以及 `OWNER` 对 `TP-058` 的真机走查留痕（偏离判定第 4 条的条件）。

## 4 下一步（具体到动作）

1. 新会话粘贴「评审提示词」节的提示词做复评，在 `review.md` 原文追加复核记录。
2. `OWNER` 真机走查三项并回执：中文输入法输入「分屏」回车执行、置灰项上下键不可停留、输入连接名回车开标签。
3. 复评 blocking 0 且走查回执后，`OWNER` 确认 G4，再 `plan-edit.py finish` 与 `archive-task.py` 归档。

## 5 必须继承的关键决策

- 条目一律来自 `ACTION_DESCRIPTORS` 与连接库切片，面板不另建清单。
- 连接条目等价单击连接清单：`useLayoutStore.openTab`。
- 启用条件在每次打开时重算，避免常驻快照失真。
- 单次最多渲染 50 条；超出部分靠继续输入收窄（S7 虚拟滚动收敛）。
- 输入法组合期间面板不处理任何按键（`DD-0001` 4.3.4 第 1 条）。
- 终端聚焦用 `slot-body` 原生捕获监听；副作用只有设全局激活标签与清未读。

## 6 不要做的事

- 不新增后端命令；本单元无 Rust 改动。
- 不在本单元改 `actions/key.ts` 的用户绑定注入（属 PU-015）。
- 不改 `DD-0001` 4.3.4 的分组表述：已登记 `PU-030` 统一回写。
- 不改分屏拖拽与 22% 落点逻辑。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`
4. `.harness/tasks/active/TASK-0021/review.md`（`RV-0008` v0.1）
5. `docs/01-requirements.md`（FR-028 至 FR-030）
6. `docs/03-implementation-design.md`（4.3.4「命令面板」、4.3.5「焦点归属」、TP-035、TP-058）
7. `work-log.md`

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-19 |
| G2 设计 | 已确认 | OWNER / 2026-11-23 |
| G4 评审 | 首轮未通过（RV-0008 v0.1），整改完成待复评 |  |

## 9 评审提示词

```text
按 code-reviewer 技能与 .harness/templates/204-review.md 对 TASK-0021 做 G4 复评（RV-0008 复核）。

必读输入：review.md（RV-0008 v0.1）、task.md、handoff-context.md、
docs/01-requirements.md 的 FR-028 至 FR-030、
docs/03-implementation-design.md 的 4.3.4「命令面板」、4.3.5「焦点归属」与 TP-035、TP-058、
.harness/standards/_common.md 与 .harness/standards/typescript.md。不要读 work-log.md 的实现日志。

复核范围（本轮整改涉及的路径）：
- 新增 web/src/shell/palette/keys.ts、keys.test.ts（R-001：IME 守卫纯函数与 8 条用例）
- web/src/shell/palette/Palette.tsx（R-001 按键意图接线、R-002 焦点回交、R-006 空态最近使用、R-008 空 span）
- web/src/shell/terminal/controllers.ts 与 TerminalView.tsx（仅新增 focusInput）
- web/src/actions/invoke.ts（R-009 对话框互斥）与 invoke.test.ts（R-005 复位、控制器桩）
- web/src/styles/shell.css（R-009 层级 890、palette-section）
- web/src/locales/zh-CN.json（新增 palette.recent）
- web/src/shell/layout/SlotView.tsx（R-003 Ref、R-010 注释改写）
- docs/04-implementation-plan.md 遗留台账（R-004 改为 43 条并新增三项遗留）

请逐条判定 R-001 至 R-010 是否关闭，并给出依据；blocking 判据不变：blocking 为 0。
同时核对偏离判定第 4 条的条件：TP-058 的 OWNER 真机走查是否已留痕（三项：中文输入法检索回车、置灰项不可停留、连接直达）；未留痕时请说明是否阻断 G4。

产出：在 .harness/tasks/active/TASK-0021/review.md 原文追加复核记录（版本 0.2），不得改写 v0.1 的问题清单。
角色分离要求：新开会话复评，不读实现过程日志，不与实现共用上下文。
```

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
