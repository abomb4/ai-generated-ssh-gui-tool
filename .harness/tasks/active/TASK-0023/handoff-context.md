---
template_version: 1.0
task_id: TASK-0023
updated: 2026-12-01 14:17
stage: S3
status: blocked
stakeholder: OWNER
resume_from: "S4/RV-0010 v0.1；空面板保留已改完，等待 OWNER 复验"
next_action: "OWNER 复验关闭最后一个视图后面板保留为空、可从 ⋯ 加回视图"
---

# 交接摘要：S7 三面板与视图迁移（PU-018）

## 1 一句话现状

PU-018 的 S3 编码与 S4 评审均已完成：`RV-0010` v0.1 通过、blocking 0、minor 13，G4 由 OWNER 确认；等待四项真机走查回执与 `FR-035` 措辞修订批准后升 1.0 并关单归档。

## 2 已完成

- 面板状态切片：出厂归属、`showView`、`moveView`、`closeView`、`togglePanel`、`setSize`、`reset`，15 条用例。
- 面板容器：三面板渲染、页签切换、头部菜单（移动/关闭/隐藏）、HTML5 拖拽迁移、尺寸拖拽 200 至 600 / 120 至 600。
- 九条 `view.layout-*` 与 `view.show-*` 动作接线，菜单勾选态与面板状态一致。
- 焦点归属收口：`focusAreaFromProbe` 提供 `panel` / `toolbar` / `none` 来源，窗口作用域除对话框外始终允许；6 条用例。
- 连接库对话框上移到壳层 `ConnectionsDialogs`，切换页签或隐藏面板不再把 `role=dialog` 埋在隐藏节点里。
- `tsc --noEmit`、`eslint .` 0 error；26 文件 328 条用例通过；生产构建通过，首屏 gzip 105.40KB。
- S4 评审：`RV-0010` v0.1 通过（blocking 0、minor 13），六项偏离判定已记录；13 条 minor 按批登记，R-001 / R-007 到 `PU-019`、R-010 到 `PU-023`、R-011 到测试基建。
- OWNER 首轮真机反馈：迁移、尺寸可用；已恢复面板内容底色为 `--bg-1`（浅色下白色），并在菜单栏补左/底/右三枚布局按钮。
- OWNER 确认底色与按钮验证通过、首版按运行期记忆；`REQ-0001` v1.12 已把 `FR-035` 与 `FR-017` 的持久化口径对齐，后续版本另立持久化需求。
- 空面板保留：关闭最后一个视图不再自动隐藏，面板显示空态；头部菜单新增「添加视图」，可从其它面板移入或重新加入已关闭视图。`REQ-0001` v1.13、`DD-0001` v1.6 与 TP-037 已同步。

## 3 当前卡点

`B-01` 仅剩空面板行为复验：OWNER 已确认底色、布局按钮、尺寸限制与首版运行期记忆；关闭最后视图自动隐藏已按反馈改为保留空面板，待真机复验。按 `RV-0010` 第 5 条，复验前不得 `finish` 或归档。

## 4 下一步（具体到动作）

1. OWNER 复验关闭底部两个视图后面板保留为空，并从 ⋯ 菜单加回发送记录。
2. 新开评审会话复核空面板改动，把 `review.md` 升 1.0。
3. `plan-edit.py finish` 关闭 `PU-018` 并归档 `TASK-0023`。

## 5 必须继承的关键决策

- 面板与视图状态只按运行期记忆，不落盘；重启回出厂归属与尺寸。
- 视图 ID 固定六个；移动与关闭视图是参数化操作，只出现在面板头部菜单。
- 出厂归属：左 `connections`、`sessions`、`files`（激活 `connections`，264）；右 `transfers`（250，隐藏）；底 `sendlog`、`notices`（激活 `sendlog`，180，隐藏）。
- 尺寸夹取：宽 200 至 600，高 120 至 600。
- 非激活视图隐藏但不卸载，保留视图内部运行期状态。

## 6 不要做的事

- 不在本任务补六视图内容（`PU-019`）、工具栏与状态栏（`PU-021`）。
- 不把面板尺寸或视图归属写入配置文件。
- 不把移动/关闭视图派生成注册表动作。
- 不在实现会话内自评。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（含任务分解）
4. `docs/01-requirements.md`（FR-035、FR-036、FR-038）
5. `docs/03-implementation-design.md`（4.3.5 面板、视图与工具栏；API-111）
6. `work-log.md`（最新若干条，最新在最前）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-25 |
| G2 设计 | 已确认 | OWNER / 2026-11-25 |
| G4 评审 | 已确认 | OWNER / 2026-11-30 |

## 9 评审提示词

```text
按 code-reviewer 技能对 TASK-0023 做 S4 评审，使用 .harness/templates/204-review.md 留痕。
范围（只评审这些路径，不要扩大到全部代码）：
- web/src/stores/panels.ts、web/src/stores/panels.test.ts
- web/src/shell/panels/PanelHost.tsx、Panel.tsx、PanelResizer.tsx、views.tsx
- web/src/shell/Shell.tsx、web/src/shell/connections/ConnectionsPanel.tsx
- web/src/actions/invoke.ts、web/src/actions/registry.ts、web/src/actions/key.ts
- web/src/actions/invoke.test.ts、web/src/actions/key.test.ts
- web/src/styles/shell.css、web/src/locales/zh-CN.json
必读输入：.harness/tasks/active/TASK-0023/task.md、handoff-context.md、.harness/standards/_common.md、.harness/standards/js-ts.md、docs/01-requirements.md 的 FR-035 / FR-036 / FR-038、docs/03-implementation-design.md 的 4.3.5 与 API-111、docs/04-implementation-plan.md 的 PU-018。不要读 work-log.md 的实现过程日志。
判据：G4 通过要求 blocking 数为 0，结论写成为 OWNER 可一句话确认的判定。
已知偏离与待确认项，请逐条判定是否接受：
1) 本单元只实现连接清单视图内容，sessions/files/sendlog/transfers/notices 显示空态，内容由 PU-019 接入。
2) FocusArea 运行期返回单值 panel，不是 DD 4.3.5 枚举的 panel:left/right/bottom；按 RV-0007 R-001 修复建议实现。
3) toolbar 的 DOM 标记与运行期来源随 PU-021 落地，本单元只预留判定分支。
4) TP-037 的拖拽与尺寸交互只有状态层用例，无组件级交互用例（仓库缺 jsdom 与 testing-library）。
产出：.harness/tasks/active/TASK-0023/review.md；复评在同一文件追加复核记录。
角色分离：新会话评审，不继承实现过程上下文。
```
