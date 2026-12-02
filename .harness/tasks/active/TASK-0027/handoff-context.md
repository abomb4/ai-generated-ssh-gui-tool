---
template_version: 1.0
task_id: TASK-0027
updated: 2026-12-02 17:06
stage: S3
status: in_progress
stakeholder: OWNER
resume_from: "S3/编码完成，待 S4 评审"
next_action: "新开会话，按本文「评审提示词」对 TASK-0027 做 G4 评审并产出 review.md"
---

# 交接摘要：S7 发送栏与发送记录（PU-020）

## 1 一句话现状

发送栏、快捷命令发送语义与发送记录聚合已实现并通过静态检查与单测；G4 未评审。

## 2 已完成

- `API-019 session_send_text` 前端封装（`gateway.ts`）。
- 纯函数：`planSend`、`notReadyReason`、`aggregateSend`、`filterRecords`（`send.ts`）。
- 命令发送栏（范围二选一、Enter / Shift+Enter、禁用原因、批量编排）、快捷命令栏（不追加换行、禁用态）、`ToolbarHost` 最小挂载。
- 发送记录新增可疑标注与范围筛选；文案键与工具栏样式。
- 验证：tsc / eslint 0 error，vitest 32 文件 370 条通过（本单元 11 条），build 成功，首屏 119.1KB gzip。

## 3 当前卡点

无。

## 4 下一步（具体到动作）

1. 新开会话，按「评审提示词」做 S4 评审，产出 `review.md`。
2. 若 blocking 为 0，向 OWNER 请求 G4 确认；确认后更新实现计划并归档任务。

## 5 必须继承的关键决策

- 批量发送由前端循环调用 `session_send_text`，不新增宿主命令（`DD-0001` 4.3.5）。
- 只有 `phase === 'ready'` 且已拿到 `sessionId` 的会话写入；`suspect` 仍属 `ready`，计入送达并标注可疑。
- 快捷命令原样写入、不追加换行；发送栏 Enter 追加换行，两条路径不共用分支。
- 当前聚焦会话由焦点分屏的激活标签派生（`focusTabKey`），不看面板焦点。
- 发送记录只按运行期记忆，上限 200 条。

## 6 不要做的事

- 不实现工具栏停靠、锁定、显隐与横向滚动（PU-021）。
- 不改 `crates/**`，不新增后端命令。
- 不引入 DOM 组件测试库。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（含任务分解与已登记偏离）
4. `docs/01-requirements.md`（`FR-023`、`FR-024`、`FR-026`）
5. `docs/03-implementation-design.md`（4.3.5 工具栏与视图、`API-019`、`TP-057`、`TP-060`）
6. `work-log.md`（最新若干条）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER |
| G2 设计 | 已确认 | OWNER |
| G4 评审 | 未确认 |  |

## 9 评审提示词

```text
按 code-reviewer 技能对 TASK-0027 做 S4 评审，模板用 .harness/templates/204-review.md。

任务：S7 发送栏与发送记录（PU-020），阶段 S3 → S4。
评审范围（只评审这些路径）：
- web/src/ipc/gateway.ts（新增 sessionSendText，API-019）
- web/src/shell/send.ts（planSend / notReadyReason / aggregateSend / filterRecords）
- web/src/shell/SendBar.tsx
- web/src/shell/QuickBar.tsx
- web/src/shell/ToolbarHost.tsx
- web/src/shell/Shell.tsx（仅工具栏挂载与追溯注释）
- web/src/shell/panels/views/SendLog.tsx（可疑标注与范围筛选）
- web/src/stores/sendlog.ts（新增 suspects 字段）
- web/src/locales/zh-CN.json（send.*、sendlog.*、quick.empty）
- web/src/styles/shell.css（工具栏相关段）
- web/src/shell/send.test.ts

必读输入：.harness/tasks/active/TASK-0027/task.md、handoff-context.md、
docs/01-requirements.md 的 FR-023 / FR-024 / FR-026、
docs/03-implementation-design.md 的 4.3.5「面板、视图与工具栏」「快捷命令的发送语义」、API-019、TP-057、TP-060、
.harness/standards/_common.md 与 .harness/standards/js-ts.md。
不读 work-log.md 的实现过程日志；实现与评审必须是不同会话。

G4 判据：blocking 为 0，结论写成 OWNER 可确认的一句话。

已登记的偏离与限制，请逐条判定是否接受：
- D-001 计划 4.3 的落点写 web/src/shell/panels/SendBar.tsx，实际按 DD-0001 2.2 落在 web/src/shell/SendBar.tsx，并使用设计已有的 ToolbarHost.tsx。
- D-002 发送成功后清空输入框，设计与测试要点未规定该交互。
- 发送记录新增 suspects 字段，用于 TP-057 / TP-060 的「标注可疑」，属设计测试要点要求但未在 4.3.5 字段清单列明。
- 单测环境为 node，无 DOM 组件测试；TP-060 的点击行为只由纯函数与代码走查覆盖，交互真机走查待 OWNER。

产出：.harness/tasks/active/TASK-0027/review.md（full 模式），复评在原文追加复核记录，不覆盖。
```

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
