---
template_version: 1.0
task_id: TASK-0028
updated: 2026-12-02 17:45
stage: S3
status: in_progress
stakeholder: OWNER
resume_from: "S3/编码完成，输入框样式复验后送审"
next_action: "OWNER 复验发送框高度与首行；随后新开会话按本文评审提示词对 TASK-0027 与 TASK-0028 做 G4"
---

# 交接摘要：S7 工具栏容器与状态栏（PU-021）

## 1 一句话现状

工具栏默认停靠底部、带标题与右键菜单、可拖拽排序与锁定，停靠/隐藏/拖拽/解锁已由 OWNER 真机确认；输入框样式已修复，待复验后送审。

## 2 已完成

- `usePanelStore.toolbar`：显隐、顺序、锁定、停靠与默认值（底部、锁定、命令发送在上）。
- 五个工具栏动作接线：`view.toolbar-send`、`view.toolbar-quick`、`view.toolbar-lock`、`view.dock-top`、`view.dock-bottom`，菜单勾选与启用条件齐全。
- `ToolbarHost`：标题、右键菜单、拖拽换序、两行全隐藏时整块收缩；停靠顶部/底部两处挂载。
- `SendBar`：28px 行高、首行不再裁切、末尾展开浮层（向上/向下、焦点移出或 `Esc` 收回）。
- `DD-0001` 升至 v1.7：4.3.5 默认停靠改底部，工具栏交互与展开浮层回写。
- 真机复验补修：通用 `textarea` 的 48px 最小高度撑破 28px 行，`.sendbar-input` 显式 `min-height: 0`。
- OWNER 2026-12-02 真机确认：停靠、隐藏、拖拽、解锁可用；输入框样式修复待复验。
- 验证：tsc / eslint 0 error；vitest 32 文件 376 条通过（本单元新增 6 条）；build 成功；首屏 120.3KB gzip。

## 3 当前卡点

`DD-0001` 4.3.5 的默认停靠与展开浮层是本轮新增的设计口径，需 OWNER 在 G2 变更上确认。

## 4 下一步（具体到动作）

1. OWNER 按 `task.md` 的「目标与验收标准」逐条真机验收（回复中附同一份走查清单）。
2. 新开会话，按「评审提示词」节对 TASK-0027 与 TASK-0028 一并做 G4。
3. blocking 清零后请 OWNER 确认 G4，更新实现计划并归档两个任务。

## 5 必须继承的关键决策

- 工具栏状态归 `usePanelStore`，只按运行期记忆，不落盘。
- 默认停靠底部、锁定、顺序为命令发送在上、快捷命令在下。
- 右键菜单与「视图 › 工具栏」共用注册表动作，隐藏后从任一入口恢复。
- 展开浮层不改变终端尺寸；焦点离开输入区或按 `Esc` 收回，文本保留。
- 锁定时标题不可拖；解锁后拖标题互换上下顺序。

## 6 不要做的事

- 不做工具栏状态落盘与重启恢复。
- 不改状态栏字段顺序与总内存行为。
- 不改面板与视图迁移逻辑。
- 不引入 DOM 组件测试库。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`
4. `docs/01-requirements.md`（`FR-026`、`FR-037`）
5. `docs/03-implementation-design.md`（4.3.5 工具栏与状态栏、`API-111`）
6. `work-log.md`

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER |
| G2 设计 | 待确认（`DD-0001` v1.7 的 4.3.5 变更） |  |
| G4 评审 | 未确认 |  |

## 9 评审提示词

```text
按 code-reviewer 技能对 TASK-0027 与 TASK-0028 一并做 S4 评审，模板用 .harness/templates/204-review.md，两个任务各产出一份 review.md。

任务 A：TASK-0027 发送栏与发送记录（PU-020）。
任务 B：TASK-0028 工具栏容器与状态栏（PU-021），含 OWNER 2026-12-02 真机反馈的六条改动。
两个任务的代码改动连在一起、未分别评审，按同一变更集评审，结论分别写入各自任务目录。

评审范围（只评审这些路径）：
- web/src/ipc/gateway.ts（sessionSendText，API-019）
- web/src/shell/send.ts（planSend / notReadyReason / aggregateSend / filterRecords）
- web/src/shell/SendBar.tsx（发送编排、展开浮层、首行与紧凑尺寸）
- web/src/shell/QuickBar.tsx（快捷命令发送语义与禁用态）
- web/src/shell/ToolbarHost.tsx（标题、右键菜单、拖拽排序、停靠渲染）
- web/src/shell/Shell.tsx（工具栏挂载位置）
- web/src/shell/panels/views/SendLog.tsx（可疑标注与范围筛选）
- web/src/stores/sendlog.ts（suspects 字段）
- web/src/stores/panels.ts（工具栏状态与 reorderToolbars）
- web/src/stores/panels.test.ts（工具栏状态用例）
- web/src/actions/registry.ts（五条工具栏动作的勾选与启用条件）
- web/src/actions/invoke.ts（五个处理器）
- web/src/locales/zh-CN.json（send.*、sendlog.*、toolbar.*、quick.empty）
- web/src/styles/tokens.css（--toolbar-h、--toolbar-ctl、--sendbar-expanded）
- web/src/styles/shell.css（外壳弹性布局与工具栏段）
- web/src/shell/send.test.ts

必读输入：两个任务的 task.md 与 handoff-context.md、
docs/01-requirements.md 的 FR-023 / FR-024 / FR-026 / FR-037、
docs/03-implementation-design.md 的 4.3.5「面板、视图与工具栏」「工具栏」「快捷命令的发送语义」、API-019、API-111、TP-057、TP-060、
.harness/standards/_common.md 与 .harness/standards/js-ts.md。
不读 work-log.md 的实现过程日志；实现与评审必须是不同会话。

G4 判据：两个任务 blocking 均为 0，结论各写成 OWNER 可确认的一句话。

已登记的偏离与待确认项，请逐条判定是否接受：
- TASK-0027 D-001 落点按 DD-0001 2.2 放在 web/src/shell/（计划表写 panels/）。
- TASK-0027 D-002 发送成功后清空输入框，设计与测试要点未规定。
- TASK-0027 发送记录新增 suspects 字段，用于 TP-057 / TP-060 的可疑标注。
- TASK-0028 D-001 默认停靠由顶部改为底部，依据 OWNER 2026-12-02 真机指令，DD-0001 4.3.5 已回写，待 OWNER 确认 G2 变更。
- TASK-0028 D-002 展开浮层为新增交互，已回写 4.3.5，待 OWNER 确认 G2 变更。
- TASK-0028 D-003 计划落点写 Toolbar.tsx，实际沿用 DD-0001 2.2 的 ToolbarHost.tsx。
- 单测环境为 node，无 DOM 组件测试；拖拽、右键菜单、展开浮层的交互部分只由代码走查覆盖，真机走查由 OWNER 执行。

产出：.harness/tasks/active/TASK-0027/review.md 与 .harness/tasks/active/TASK-0028/review.md；复评在原文追加复核记录，不覆盖。
```

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
