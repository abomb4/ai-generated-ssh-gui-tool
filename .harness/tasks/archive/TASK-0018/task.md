---
template_version: 1.1
doc_id: TASK-0018
title: "S6 动作面：菜单栏渲染与四类右键菜单同源（FR-034、FR-038）"
status: archived
stage: S4
owner: code-generator-js-ts
stakeholder: OWNER
priority: P0
created: 2026-11-26
updated: 2026-11-27
related_tasks: ["TASK-0017"]
---

# 任务：S6 动作面：菜单栏渲染与四类右键菜单同源（FR-034、FR-038）

## 1 原始诉求

本项目诉求见 `TASK-0001/task.md` 的「原始诉求」节。本交付物对应 `PL-0001` 的 PU-016，以及 `REQ-0001` 的 FR-034、FR-038：

- FR-034：六个一级菜单、二级子菜单悬停展开、菜单项与命令面板动作同源并显示快捷键。
- FR-038：动作通过菜单栏、右键菜单、命令面板、快捷键四类入口触达；标签、会话节点、终端选区、文件列表、面板页签各自提供右键菜单。

## 2 目标与验收标准

- 目标：六个一级菜单与标签、分屏、连接、终端四类右键菜单全部由动作注册表生成，并可直接执行当前已具备能力的动作。
- 验收标准：
  - 给定点击任一一级菜单，应展示注册表归属它的全部条目，直接条目排在二级子菜单之前。
  - 给定悬停二级子菜单项，应浮出子菜单；移开、按 `Esc` 或点击空白处收起。
  - 给定条目有出厂键位，应在右侧显示当前平台的第一个组合键；有勾选语义的显示勾选态；启用条件为假的置灰但仍显示。
  - 给定在标签、分屏、连接行、分组行、终端面板右键，应出现对应菜单，条目动作标识与菜单栏取自同一注册表，不新增第二份条目表。
  - 给定某一类右键，菜单成员集合与注册表中声明该目标的动作集合完全相等，缺项与多项都失败。
  - 给定执行已接线动作（退出、关闭窗口、关闭/切换/重连/重命名标签、四向分屏、关闭分屏、分屏焦点切换、均分、终端复制粘贴全选清屏查找），行为与既有按钮或快捷键一致。
  - 给定未接线动作，菜单项置灰且不隐藏，承接切片登记在实现计划的遗留台账。
  - 给定收尾验证，`tsc --noEmit`、`eslint .`、`vitest run` 零 error，首屏产物 gzip 不超过 500KB。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| 菜单栏渲染、二级浮层、键位提示、勾选与置灰 | 快捷键解析与冲突检测（PU-014） |
| `actions/context.ts` 五类右键菜单模型（标签、分屏、连接行、分组行、终端）；`file` 目标只声明成员，渲染随 S8 | 命令面板与模糊排序（PU-017） |
| `actions/invoke.ts` 动作执行分发与终端控制器登记 | 快捷键自定义与 `key_*` 命令（PU-015） |
| 菜单栏、标签条、连接清单、终端四处的接线 | 面板页签、工具栏右键（S7）；文件列表右键（S8） |
| 与动作能力相关的单元用例 | 偏好写入类动作（主题、缩放）、连接编辑器类动作（S9 与 PU-010 接线） |

## 4 已知约束

- 动作清单唯一来源是 `DD-0001` 4.3.4 的动作表；菜单与右键只做消费，不新增条目表。
- 某动作出现在哪些右键菜单里只由注册表 `contexts` 声明；`context.ts` 的顺序数组只决定显示次序，不决定成员。
- 出厂键位只用 `Ctrl+Shift`、`Ctrl+Alt`、`F1` 至 `F12` 与平台键，裸 `Ctrl` 只豁免 `term.copy` + `Ctrl+C`。
- 菜单在 WebView 内渲染，macOS 系统应用菜单不进入注册表。
- 快捷键与命令面板尚未落地，本次只有菜单栏与右键两类入口可验证。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S3 | `web/src/actions/context.ts` | done |
| S3 | `web/src/actions/invoke.ts` | done |
| S3 | `web/src/stores/ui.ts` | done |
| S3 | `web/src/shell/terminal/controllers.ts` | done |
| S3 | `web/src/shell/MenuBar.tsx` | done |
| S3 | `web/src/shell/layout/TabStrip.tsx` | done |
| S3 | `web/src/shell/connections/ConnectionsPanel.tsx` | done |
| S3 | `web/src/shell/terminal/TerminalView.tsx` | done |
| S4 | `.harness/tasks/active/TASK-0018/review.md` | `RV-0005` 复评通过，G4 已确认 |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S3 编码 | done | 无 | 2026-11-27 按 `RV-0005` 整改完成 |
| S4 评审 | done | G4 已确认 | OWNER / 2026-11-27 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0018/S0 | S0 | 建任务与交接文件，登记索引与实现计划 | — | done | 本文件、`handoff-context.md`、`work-log.md` | 2026-11-26 建档 |
| TASK-0018/S3-01 | S3 | 注册表补右键归属，生成标签、分屏、连接、终端四类右键模型 | S0 | done | `web/src/actions/context.ts` | 2026-11-26 完成 |
| TASK-0018/S3-02 | S3 | 动作执行分发：已具备能力的动作接线，未接线动作可判定 | S0 | done | `web/src/actions/invoke.ts`、`web/src/stores/ui.ts`、`web/src/shell/terminal/controllers.ts` | 2026-11-26 完成 |
| TASK-0018/S3-03 | S3 | 菜单栏渲染：六个一级菜单、二级浮层、键位提示、勾选与置灰 | S3-01、S3-02 | done | `web/src/shell/MenuBar.tsx` | 2026-11-26 完成 |
| TASK-0018/S3-04 | S3 | 四处接线：标签条、连接清单、终端改走同源菜单模型 | S3-01、S3-02 | done | `TabStrip.tsx`、`ConnectionsPanel.tsx`、`TerminalView.tsx` | 2026-11-26 完成 |
| TASK-0018/S3-05 | S3 | 单元用例与静态检查 | S3-03、S3-04 | done | `web/src/actions/*.test.ts`、`web/src/shell/menu/menu.test.ts` | 2026-11-26 全绿 |
| TASK-0018/S3-06 | S3 | 按 `RV-0005` 整改：右键成员收敛到注册表（R-001）与 R-002 至 R-008 | S4 | done | `registry.ts`、`context.ts`、`invoke.test.ts`、`ConnectionsPanel.tsx` | 2026-11-27 完成，232 条用例全绿 |
| TASK-0018/S4 | S4 | G4 评审（新会话，`code-reviewer`） | S3-05 | done | `review.md` | 2026-11-26 `RV-0005`：blocking 1 条，退回 S3 |

## 8 阻塞项

无。

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| R-001 | 右键成员在注册表 `contexts` 与 `context.ts` 顺序数组两处定义且互相矛盾 | S3-06 | 成员只由 `contexts` 决定，并补「模型成员集合 == 声明集合」断言 | 已关闭（2026-11-27） |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-26 | 初始建任务，承接 PU-016（基于模板 v1.1） | task-coordinator |
| 2026-11-26 | 补窗口 `close` 权限，修「退出」无效（OWNER 试用反馈） | code-generator-js-ts |
| 2026-11-27 | 按 `RV-0005` 整改 R-001 至 R-008，新增 S3-06 | code-generator-js-ts |
| 2026-11-27 | 复评通过（blocking 0），OWNER 确认 G4，任务关单归档 | task-coordinator |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段，`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序、stakeholder 与确认人固定 OWNER、节引用用标题名 |
