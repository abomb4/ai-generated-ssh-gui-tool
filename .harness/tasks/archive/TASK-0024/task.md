---
template_version: 1.1
doc_id: TASK-0024
title: "PU-019 六视图内容与快捷命令管理"
status: archived
stage: S4
owner: code-generator-js-ts
stakeholder: OWNER
priority: P1
created: 2026-12-01
updated: 2026-12-02
related_tasks: [TASK-0023]
---

# 任务：PU-019 六视图内容与快捷命令管理

## 1 原始诉求

本项目诉求见 `TASK-0001/task.md` 的「原始诉求」节。本交付物对应计划单元 `PU-019`，用户本轮原话（2026-12-01）：

> 按计划进行下一功能开发
>
> 后续
> 下一个单元是 PU-019：六视图内容、快捷命令管理，并承接本轮登记的：
>
> 面板页签右键菜单（R-001）
> 拆出 PanelTabs（R-007）
> 连接清单存量 listen 未处理拒绝（R-013）
>
> 需要我接着开 PU-019 吗？

## 2 目标与验收标准

- 目标：六块面板视图各自显示真实内容与空态，面板页签补齐右键菜单并按原型映射拆出 `PanelTabs`，快捷命令的新建、编辑、删除、排序与分组落到 `snippets.json` 并可在重启后原样读回。
- 验收标准：
  - 给定出厂面板状态，左面板显示连接清单、会话、文件三页签且激活连接清单，右面板为传输、底部面板为发送记录与通知。
  - 给定两个已打开标签，会话视图显示同两个会话，点击其中一行激活对应横向标签，状态色与标签一致。
  - 给定一条含换行与制表符的快捷命令与调整后的顺序，重启应用后全文与顺序不变。
  - 给定右键面板页签，菜单提供移动到左 / 右 / 底部与关闭当前视图四项，执行后与头部菜单效果一致。
  - 给定 `conn:changed` 订阅失败，界面提示一次且不产生未处理拒绝。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| `crates/core` 的 `QuickCommand` 模型、`snippet.rs` 仓储与危险模式计算 | 命令发送栏与批量发送（`PU-020`） |
| `crates/app` 的四条 `snippet_*` 命令与 `HostState` 接线 | 工具栏停靠、锁定与横向滚动（`PU-021`） |
| `web/src` 的快捷命令切片、管理对话框、危险命令保存确认 | SFTP 文件浏览与传输队列（`PU-023`、`PU-024`） |
| 六个面板视图的内容与空态、会话视图与标签同步 | 面板布局持久化（后续版本，`FR-017`） |
| `PanelTabs` 拆分与页签右键菜单（`RV-0010` R-001、R-007） | 十条 `sftp.*` 的面板作用域收窄（`PU-023`） |
| `ConnectionsPanel` 的 `listen` 补 `catch`（`RV-0010` R-013） | 面板交互补测与组件级用例基建（另开任务） |

## 4 已知约束

- 设计以已确认的 `DD-0001` v1.6 为准；本单元触及的 `4.3.5`、`4.3.6`、`4.3.8`、`5.1` API-054 至 API-057 与危险模式表。
- 面板的移动与关闭视图是视图级参数化操作，不进动作注册表（`DD-0001` 4.3.5「头部四项操作分两类」）。
- `snippets.json` 损坏时回退空集并保留损坏文件（`ARCH-0001` 4.2 数据文件表）。
- 快捷命令管理需要一个入口：设计未登记对应动作，本单元新增 `app.quick-commands`（文件菜单），并按偏离登记待 `PU-030` 回写。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S3 | `crates/core/src/config/model.rs`、`crates/core/src/config/snippet.rs` | done |
| S3 | `crates/app/src/ipc/snippet.rs`、`crates/app/src/lib.rs` | done |
| S3 | `web/src/stores/snippets.ts`、`web/src/shell/snippets/**` | done |
| S3 | `web/src/shell/panels/views/**`、`web/src/shell/panels/PanelTabs.tsx` | done |
| S3 | `web/src/types/generated/QuickCommand.ts`、`web/src/types/generated/SnippetsFile.ts` | done |
| S4 | `.harness/tasks/active/TASK-0024/review.md` | v0.2，复评通过（blocking 0），待 `OWNER` 确认 |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S3 编码 | done | G4 已确认 | OWNER / 2026-12-02 |
| S4 评审 | done | G4 已确认 | OWNER / 2026-12-02 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0024/S3-01 | S3 | 后端：快捷命令模型、仓储、危险模式与四条命令 | — | done | `crates/core/src/config/snippet.rs`、`crates/app/src/ipc/snippet.rs` | 2026-12-01 仓储 14 条用例通过 |
| TASK-0024/S3-02 | S3 | 前端：快捷命令切片与管理对话框 | S3-01 | done | `web/src/stores/snippets.ts`、`web/src/shell/snippets/**` | 2026-12-01 分组与危险预检用例通过 |
| TASK-0024/S3-03 | S3 | 六视图内容与出厂归属 | — | done | `web/src/shell/panels/views/**` | 2026-12-01 六个视图与派生数据落地 |
| TASK-0024/S3-04 | S3 | 拆出 `PanelTabs` 与页签右键菜单 | S3-03 | done | `web/src/shell/panels/PanelTabs.tsx` | 2026-12-01 页签右键三条移动与一条关闭 |
| TASK-0024/S3-05 | S3 | 连接清单 `listen` 补 `catch` | S3-03 | done | `web/src/shell/connections/ConnectionsPanel.tsx` | 2026-12-01 订阅失败提示一次 |
| TASK-0024/S3-06 | S3 | 自检与评审提示词 | S3-01 至 S3-05 | done | 本文件、`handoff-context.md` | 2026-12-01 clippy/fmt/tsc/eslint/vitest 全绿 |
| TASK-0024/S3-07 | S3 | 整改 `RV-0011` 的 R-001 至 R-011 | S3-06 | done | `web/src/shell/snippets/SnippetsDialog.tsx`、`web/src/actions/invoke.ts` 等 | 2026-12-01 R-001 新建态与选中态互斥；其余逐条修完 |

## 8 阻塞项

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
|  | 无 |  |  |  |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-12-01 | 初始建任务（基于模板 v1.1），领取 `PU-019` | task-coordinator |
| 2026-12-01 | 编码完成：六个视图、快捷命令仓储与四条命令、管理对话框、`PanelTabs` 拆分与页签右键、`listen` 补 `catch`；自检全绿，转 S4 | code-generator-js-ts |
| 2026-12-01 | 按 `RV-0011` 退回整改：R-001 新建态与选中态互斥；R-002 判空改读 `ui` 状态；R-003 确认框拒绝兜底；R-004 `list` 按分组再按组内顺序；R-005 补制表符/CRLF 用例；R-006 补追溯行；R-007 常量提取；R-008 生成物入关联产物；R-009 标识生成器闭包化；R-010 补写路径用例；R-011 `loaded` 去重与失败可见 | code-generator-js-ts |
| 2026-12-01 | `RV-0011` 升 v0.2：第 1 次复评逐条核对通过，blocking 0、minor 全部关闭，结论改为通过；待 `OWNER` 确认 `G4` 与四项真机走查 | code-reviewer |
| 2026-12-02 | `OWNER` 确认 `G4` 并决定跳过四项真机走查直接关单；任务完成，转归档 | task-coordinator |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段，`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序、stakeholder 与确认人固定 OWNER、节引用用标题名 |
