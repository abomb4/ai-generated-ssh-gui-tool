---
template_version: 1.1
doc_id: TASK-0023
title: "S7 三面板与视图迁移（PU-018）"
status: archived
stage: S3
owner: code-generator-js-ts
stakeholder: OWNER
priority: P0
created: 2026-11-30
updated: 2026-12-01
related_tasks: ["TASK-0001", "TASK-0007", "TASK-0020"]
---

# 任务：S7 三面板与视图迁移（PU-018）

## 1 原始诉求

本项目诉求见 `TASK-0001/task.md` 的「原始诉求」节。本交付物承接其中：

- 面板容器（`FR-035`）：左侧、右侧、底部三块可独立显示或隐藏的面板，每块以 tab 承载一个或多个视图；视图可在面板之间移动、隐藏与恢复，面板内无视图时自动隐藏；左右宽度与底部高度可拖拽调整并在运行期记忆。
- 视图迁移与尺寸边界（`TP-037`、`TP-062`）。
- 焦点归属收口（`RV-0007` R-001）：`focusAreaOf` 不再用 `panel` 兜底，补 `toolbar` 与 `none` 来源，窗口级快捷键不再依赖面板兜底。

实现计划单元 `PU-018`，依赖 `PU-004` 已完成。

## 2 目标与验收标准

- 目标：交付三面板容器、视图归属与迁移、面板尺寸拖拽与自动隐藏，并按 `DD-0001` 4.3.5 收口焦点归属。
- 验收标准：
  - 给定文件视图在左面板并执行迁移到右面板，应使同一视图不出现在两块面板，且左侧不再持有该视图。
  - 给定底部面板的两个视图依次关闭，应在最后一个视图移除后面板自动隐藏；再执行 `view.show-*` 应恢复显示并激活对应视图。
  - 给定左右面板尺寸拖到 150 与 900，应分别停在 200 与 600；底部高度拖到 100 与 900，应分别停在 120 与 600。
  - 给定重启应用，三面板应回到出厂归属与尺寸（左可见且宽 264、激活连接清单；右与底隐藏），不恢复上次迁移。
  - 给定 `view.layout-left`、`view.layout-bottom`、`view.layout-right` 与六条 `view.show-*` 动作，应从菜单栏、快捷键与命令面板可用，菜单勾选态与面板状态一致。
  - 给定焦点不在面板、工具栏或窗格区，`F5` 这类面板作用域动作不应触发，而窗口作用域动作仍应可用。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| 三面板状态切片、面板容器、页签、面板头部菜单、拖拽迁移、尺寸拖拽与自动隐藏 | 六视图的具体内容与快捷命令管理（`PU-019`） |
| `view.layout-*` 与 `view.show-*` 动作接线与菜单勾选 | 工具栏与状态栏（`PU-021`） |
| `RV-0007` R-001 焦点归属收口 | 工具栏运行期标记与设置页快捷键分类（`PU-021`、`PU-025`） |
| 连接清单视图适配面板容器 | 会话、文件、发送记录、传输、通知视图内容 |

## 4 已知约束

- 面板与视图状态只按运行期记忆，不落盘（`DD-0001` 4.3.5）。 
- 视图 ID 为前端常量：`connections`、`sessions`、`files`、`sendlog`、`transfers`、`notices`。
- 出厂归属与尺寸固定：左 `connections`、`sessions`、`files`（激活 `connections`，264）；右 `transfers`（250）；底 `sendlog`、`notices`（激活 `sendlog`，180）。
- 移动与关闭视图是参数化操作，不进动作注册表，只出现在面板头部菜单。
- 面板宽度夹取 200 至 600，底部高度夹取 120 至 600。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S3 | `web/src/stores/panels.ts`、`web/src/stores/panels.test.ts` | done |
| S3 | `web/src/shell/panels/PanelHost.tsx`、`web/src/shell/panels/Panel.tsx`、`web/src/shell/panels/PanelResizer.tsx`、`web/src/shell/panels/views.tsx` | done |
| S3 | `web/src/shell/connections/ConnectionsPanel.tsx`、`ConnectionsDialogs.tsx`、`web/src/shell/Shell.tsx` | done |
| S3 | `web/src/shell/MenuBar.tsx`、`web/src/shell/panels/PanelLayoutButtons.tsx`（OWNER 反馈补三面板显隐按钮） | done |
| S3 | `web/src/actions/invoke.ts`、`web/src/actions/registry.ts`、`web/src/actions/key.ts` | done |
| S3 | `web/src/styles/shell.css`、`web/src/locales/zh-CN.json` | done |
| S4 | `review.md`（`RV-0010` v1.0，通过、blocking 0、minor 13） | confirmed |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S3 编码 | done | G4 已确认 | OWNER / 2026-11-30 |
| S4 评审 | done | G4 已确认 | OWNER / 2026-12-01 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0023/S3-01 | S3 | 面板状态切片与单测：出厂归属、迁移、关闭与自动隐藏、尺寸夹取 | — | done | `web/src/stores/panels.ts`、`web/src/stores/panels.test.ts` | 2026-11-30 完成，15 条用例 |
| TASK-0023/S3-02 | S3 | 面板容器与视图迁移：页签、头部菜单、拖拽、尺寸拖拽、连接清单适配 | S3-01 | done | `web/src/shell/panels/**`、`Shell.tsx`、`ConnectionsPanel.tsx`、`shell.css` | 2026-11-30 完成 |
| TASK-0023/S3-03 | S3 | 九条视图动作接线与菜单勾选 | S3-02 | done | `actions/invoke.ts`、`actions/registry.ts` | 2026-11-30 完成，3 条用例 |
| TASK-0023/S3-04 | S3 | 焦点归属收口（RV-0007 R-001）：`toolbar` 与 `none` 来源、窗口作用域口径 | S3-03 | done | `actions/key.ts`、`actions/key.test.ts` | 2026-11-30 完成，6 条用例 |
| TASK-0023/S3-05 | S3 | 静态检查、全量用例、留痕与评审提示词 | S3-04 | done | 本文件、`work-log.md`、`handoff-context.md` | 2026-11-30 tsc/eslint 0 error，26 文件 328 条用例通过 |
| TASK-0023/S4-01 | S4 | S4 评审：RV-0010 v0.1、13 条 minor 与六项偏离判定 | S3-05 | done | `review.md` | 2026-11-30 通过，blocking 0 |
| TASK-0023/S4-02 | S4 | OWNER 真机走查回执与评审升 1.0，随后关单归档 | S4-03 | done | `work-log.md`、`review.md` | 2026-12-01 OWNER 确认空面板可用，RV-0010 升 1.0 |
| TASK-0023/S4-03 | S4 | 按 OWNER 反馈保留空面板、面板菜单加回视图；同步 `REQ-0001` v1.13、`DD-0001` v1.6 与 TP-037 | S4-01 | done | `panels.ts`、`Panel.tsx`、`zh-CN.json`、`shell.css`、需求与设计文档 | 2026-12-01 完成，新增 2 条用例 |

## 8 阻塞项

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| B-01 | `RV-0010` 第 4、5 条有条件接受：OWNER 已确认底色、布局按钮、尺寸限制、首版运行期记忆，并复验空面板可从 ⋯ 加回视图 | TASK-0023/S4-02 | 已回执：OWNER 2026-12-01「可以重新点开了，应该可以了」；`RV-0010` 升 1.0 | closed |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-30 | 初始建任务（基于模板 v1.1），承接 PU-018 | task-coordinator |
| 2026-11-30 | S3 完成：三面板切片与容器、九条视图动作接线、焦点归属收口；tsc/eslint 0 error，328 条用例通过，首屏 gzip 105.40KB | code-generator-js-ts |
| 2026-11-30 | 连接库对话框上移到壳层 `ConnectionsDialogs`，避免切换页签或隐藏面板后对话框被埋在隐藏节点；复跑检查仍全绿 | code-generator-js-ts |
| 2026-11-30 | S4 评审通过（`RV-0010` v0.1，blocking 0、minor 13），G4 由 OWNER 确认；四项偏离与 `FR-035` 措辞冲突待 OWNER 走查与需求修订回执 | task-coordinator |
| 2026-12-01 | OWNER 真机反馈：迁移与尺寸可用；面板底色变灰、缺三枚布局按钮、重启重置布局。已恢复 `.panel-body` 为 `--bg-1`、在菜单栏补左/底/右按钮；持久化登记为后续需求 | code-generator-js-ts |
| 2026-12-01 | OWNER 确认「首版运行期记忆、布局持久化后续版本」，底色与按钮验证通过；`REQ-0001` v1.12 修正 `FR-035` 与 `FR-017` 的持久化冲突 | requirements-analyst |
| 2026-12-01 | OWNER 反馈「清空自动隐藏后不好恢复」：改为关闭最后一个视图保留空面板、面板菜单可加回视图；`REQ-0001` v1.13、`DD-0001` v1.6、TP-037 与 S7 判据同步 | requirements-analyst |
| 2026-12-01 | OWNER 复验通过并确认 G4，`RV-0010` 升 1.0；任务关单，13 条 minor 按批登记，`PU-018` 完成 | task-coordinator |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段，`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序、stakeholder 与确认人固定 OWNER、节引用用标题名 |
