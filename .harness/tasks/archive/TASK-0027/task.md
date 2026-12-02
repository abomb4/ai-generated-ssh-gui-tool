---
template_version: 1.2
doc_id: TASK-0027
title: "S7 发送栏与发送记录（PU-020）"
mode: full
status: archived
stage: S3
owner: code-generator-js-ts
stakeholder: OWNER
priority: P0
created: 2026-12-02
updated: 2026-12-02
related_tasks: ["TASK-0001", "TASK-0024"]
---

# 任务：S7 发送栏与发送记录（PU-020）

## 1 模式判定

- 判定：full。不满足 lite 的三条限制：①新建 `send.ts`、`SendBar`、`QuickBar`、`ToolbarHost` 与测试共五个以上文件；②新增前端对 `API-019` 的调用封装，属于跨层接口接入，并扩展 `useSendLogStore` 的运行期字段；③承载 `FR-023`、`FR-024`、`FR-026` 三条已确认需求的验收，含 `TP-057`、`TP-060` 两条设计判据，不可写成「单一交付物 ≤ 3 文件」的小改动。判不准按 full 处理。

## 2 原始诉求

本项目诉求见 `TASK-0001/task.md` 的「原始诉求」节。本任务只承载实现计划 `PU-020` 这一单元，当前用户指令为「按计划开始下一任务」，对应计划 4.3 待开始表的 `PU-020`：

- 目标：发送栏与发送记录——范围二选一、批量发送失败明细、快捷命令发送语义（`FR-023`、`FR-024`）。
- 验收判据：只向 `ready` 会话写入，非 `ready` 列入失败明细；成功与失败聚合成一条记录（`TP-057`、`TP-060`）。
- 依赖：`PU-019`（`TASK-0024`，已归档并确认 G4）。

## 3 目标与验收标准

- 目标：交付命令发送栏与快捷命令发送语义，两者只向 `ready` 会话写入，发送结果聚合进「发送记录」视图。
- 验收标准：
  - 给定当前窗口 3 个 `ready` 会话，范围选「全部会话」并输入 `uptime` 回车，应各写入一次且追加换行，记录中送达数为 3、无失败段。
  - 给定范围「全部会话」且其中 1 个会话处于 `closing`、1 个处于 `suspect`，发送后应只向 3 个 `ready` 会话写入，失败明细列出非 `ready` 会话名与原因，`suspect` 会话计入送达并在记录中标注可疑（`TP-057`）。
  - 给定范围「当前会话」，只向焦点分屏的激活标签会话写入；焦点会话不在 `ready` 时发送按钮禁用并说明原因（`FR-023`）。
  - 给定范围内没有 `ready` 会话，发送按钮禁用并说明原因，不产生任何写入与记录（`FR-023`）。
  - 给定快捷命令内容末尾不带换行，点击后应原样写入且不追加换行，终端停在提示符；内容末尾自带换行时写入即执行（`TP-060`）。
  - 给定无焦点会话或焦点会话为 `closed`，快捷命令按钮禁用并提示原因，不发送任何字节；焦点会话为 `suspect` 时仍可发送且记录标注可疑（`TP-060`）。
  - 发送栏按 Enter 发送、Shift+Enter 换行；发送期间按钮为忙碌态，避免重复提交。
  - 发送记录视图可按范围筛选（全部 / 当前会话 / 全部会话），筛选状态只按运行期记忆，重启回到「全部」。

## 4 范围边界

| 范围内 | 范围外 |
| --- | --- |
| `API-019 session_send_text` 的前端封装与发送编排 | 新增任何宿主命令或修改 `crates/**` |
| 命令发送栏：范围二选一、Enter / Shift+Enter、禁用与原因 | 工具栏的停靠、锁定、显隐、拖拽排序与横向滚动（PU-021） |
| 快捷命令按钮行的发送语义与禁用态 | 快捷命令的新增、编辑、删除、排序与分组管理（`TASK-0024` 已完成） |
| 发送记录聚合（送达数、失败明细、可疑标注）与范围筛选 | 发送记录落盘、跨会话持久化与跨窗口同步（设计明确只按运行期记忆） |
| 工具栏行的最小挂载，使发送栏落在菜单栏下方 | 状态栏字段顺序与取值（PU-021） |

## 5 已知约束

- 设计口径以 `DD-0001` 4.3.5「面板、视图与工具栏」「快捷命令的发送语义」与 `API-019` 为准；批量发送由前端循环调用，不新增后端命令。
- 会话相位与可疑标记来自 `useSessionsStore`；「当前聚焦会话」由焦点分屏的激活标签派生（`focusTabKey`），不看面板焦点。
- 发送记录只按运行期记忆，保留上限沿用 `useSendLogStore` 的 200 条。
- 前端单测环境为 `node`，不引入 DOM 组件测试；可验证部分抽纯函数覆盖。

## 6 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S3 | `web/src/ipc/gateway.ts` | done |
| S3 | `web/src/shell/send.ts` | done |
| S3 | `web/src/shell/SendBar.tsx` | done |
| S3 | `web/src/shell/QuickBar.tsx` | done |
| S3 | `web/src/shell/ToolbarHost.tsx` | done |
| S3 | `web/src/shell/panels/views/SendLog.tsx` | done |
| S3 | `web/src/stores/sendlog.ts` | done |
| S3 | `web/src/stores/sendlog.test.ts` | done |
| S3 | `web/src/locales/zh-CN.json` | done |
| S3 | `web/src/styles/shell.css` | done |
| S3 | `web/src/shell/send.test.ts` | done |

## 7 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S3 编码 | done | G4 已确认（RV-0013 复核 blocking 0） | OWNER / 2026-12-02 |

## 8 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0027/S0 | S0 | 建任务卡、交接摘要、工作日志并登记索引与计划单元 | — | done | 本文件、handoff-context.md、work-log.md | 2026-12-02 |
| TASK-0027/S3-01 | S3 | `session_send_text` 前端封装与发送目标 / 聚合纯函数、范围筛选纯函数 | S0 | done | `web/src/ipc/gateway.ts`、`web/src/shell/send.ts` | 2026-12-02 |
| TASK-0027/S3-02 | S3 | 命令发送栏：范围二选一、Enter / Shift+Enter、禁用与原因、批量发送编排 | S3-01 | done | `web/src/shell/SendBar.tsx` | 2026-12-02 |
| TASK-0027/S3-03 | S3 | 快捷命令按钮行与发送语义（不追加换行、禁用态） | S3-01 | done | `web/src/shell/QuickBar.tsx` | 2026-12-02 |
| TASK-0027/S3-04 | S3 | 工具栏最小挂载、发送记录可疑标注与范围筛选、文案键与样式 | S3-02、S3-03 | done | `web/src/shell/ToolbarHost.tsx`、`web/src/shell/panels/views/SendLog.tsx`、`web/src/stores/sendlog.ts`、`web/src/locales/zh-CN.json`、`web/src/styles/shell.css` | 2026-12-02 |
| TASK-0027/S3-05 | S3 | 用例覆盖 `TP-057`、`TP-060` 可测部分，静态检查全绿，更新交接与评审提示词 | S3-04 | done | `web/src/shell/send.test.ts` | 2026-12-02 |

## 9 阻塞项

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| 无 |  |  |  |  |

## 10 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-12-02 | 初始建任务（基于模板 v1.2），承载 `PU-020` | task-coordinator |
| 2026-12-02 | 任务号由 `TASK-0026` 更正为 `TASK-0027`：`plan-edit.py start` 按活跃索引最大序号自动领号，回执为 `TASK-0027`，留痕统一改为脚本分配值 | task-coordinator |
| 2026-12-02 | 实现完成：`S3-01` 至 `S3-05` 全部 done，tsc / eslint / vitest / build / check:size 全绿，待新会话 G4 评审 | code-generator-js-ts |
| 2026-12-02 | 按 `RV-0013` R-001 至 R-004 整改：忙碌期输入只读且范围不可切、只清空已提交文本、`shell.css` 补追溯、新增 `sendlog.test.ts`（可疑透传/上限/清空）、快捷命令加载失败与空态区分并可重试 | code-generator-js-ts |
| 2026-12-02 | OWNER 确认 G4（`RV-0013` 复核 blocking 0）与 `DD-0001` v1.7 至 v1.9 的 G2；任务关单待归档 | OWNER |

## 11 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段，`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序、stakeholder 与确认人固定 OWNER、节引用用标题名 |

## 12 已登记偏离与待确认项

| ID | 内容 | 处理 |
| --- | --- | --- |
| D-001 | 计划 4.3 的 `PU-020` 主要落点写 `web/src/shell/panels/SendBar.tsx`；本任务按 `DD-0001` 2.2 的目录树落为 `web/src/shell/SendBar.tsx`，并把工具栏容器落为设计已有的 `web/src/shell/ToolbarHost.tsx` | 待评审确认；不修改计划表 |
| D-002 | 发送成功后清空输入框；设计与测试要点未规定该交互 | 待评审确认 |
