---
template_version: 1.1
doc_id: TASK-0016
title: "S4 终端完善：终端全文搜索（FR-043）"
status: archived
stage: S3
owner: code-generator-js-ts
stakeholder: OWNER
priority: P1
created: 2026-11-26
updated: 2026-11-26
related_tasks: ["TASK-0006"]
---

# 任务：S4 终端完善：终端全文搜索（FR-043）

## 1 原始诉求

本项目诉求见 `TASK-0001/task.md` 的「原始诉求」节。本交付物对应其中的终端增强能力，摘取与之相关的部分：

- OWNER 本轮指令原文：「按正常推进下一个任务功能」。
- 需求 `REQ-0001` 的 FR-043：`Ctrl+Shift+F` 打开搜索框，高亮全部命中，支持上一个、下一个与区分大小写。

## 2 目标与验收标准

- 目标：在终端视图内落地 FR-043 的查找条，用 xterm `SearchAddon` 高亮回滚区全部命中并可在命中之间逐个跳转，关闭后清除高亮。
- 验收标准：
  - 给定会话处于 `ready` 且终端聚焦，按下 `Ctrl+Shift+F`，应打开查找条并获得输入焦点。
  - 给定回滚区内有 5 处命中，输入关键词后应高亮 5 处，且计数显示 `1/5`。
  - 给定命中计数为 `1/5`，点击「下一个」或按 `Enter` 应跳到第 2 处并显示 `2/5`；点击「上一个」或按 `Shift+Enter` 应回跳。
  - 给定命中含大小写差异（`Error` 与 `error`），切换「Aa」后计数随之变化。
  - 关闭查找条后高亮全部清除，计数归零，终端重新获得焦点。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| 查找条组件、快捷键打开、全部命中高亮、上一个/下一个、区分大小写、关闭清除高亮 | 正则与全词匹配（需求未要求）、搜索结果列表与其他标签联动、动作注册表统一按键解析（PU-014）、查找历史与持久化 |

## 4 已知约束

- 动作注册表与统一按键解析在 S6（PU-013、PU-014）落地，本任务只在终端视图内直接识别 `Ctrl+Shift+F`，不进注册表。
- 主题与字体偏好随 S9 接入，查找高亮色只能取 `tokens.css` 的终端配色令牌，不写组件内字面量。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S3 | `web/src/shell/terminal/search.ts` | done |
| S3 | `web/src/shell/terminal/search.test.ts` | done |
| S3 | `web/src/shell/terminal/FindBar.tsx` | done |
| S3 | `web/src/shell/terminal/TerminalView.tsx` | done |
| S3 | `web/src/styles/shell.css`、`web/src/styles/tokens.css` | done |
| S3 | `web/src/locales/zh-CN.json` | done |
| S4 | `review.md`（`RV-0003`） | review |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S3 编码 | done | G4 已确认 | OWNER / 2026-11-26 |
| S4 评审 | done | G4 已确认（`RV-0003` 复评 blocking 0） | OWNER / 2026-11-26 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0016/S0 | S0 | 建任务与交接文件 | — | done | 本文件、handoff-context.md、work-log.md | 2026-11-26 建 |
| TASK-0016/S3-01 | S3 | 查找纯函数：快捷键识别、选项构造、计数文案与用例 | S0 | done | `search.ts`、`search.test.ts` | 2026-11-26 完成，13 条用例 |
| TASK-0016/S3-02 | S3 | 查找条组件与终端视图接线：打开、输入、跳转、大小写、关闭清除 | S3-01 | done | `FindBar.tsx`、`TerminalView.tsx`、`shell.css`、`tokens.css`、`zh-CN.json` | 2026-11-26 完成 |
| TASK-0016/S3-03 | S3 | 静态检查与用例全绿（tsc、eslint、vitest） | S3-02 | done | 工作日志中的命令与结果 | 2026-11-26 全绿 |
| TASK-0016/S3-04 | S3 | 产出评审提示词并登记已知偏离（FR-043 无对应 TP） | S3-03 | done | `handoff-context.md` 的「评审提示词」 | 2026-11-26 完成 |
| TASK-0016/S3-05 | S3 | 按 `RV-0003` 整改：R-001 终端高亮不再随界面主题反相；R-002 改按物理键位判定；R-004 补 `readFindColors` 用例 | S3-04 | done | `tokens.css`、`search.ts`、`search.test.ts`、`TerminalView.tsx` | 2026-11-26 完成，用例 151 条 |
| TASK-0016/S3-06 | S3 | 处置 R-003、R-005、R-006：登记偏离与承接单元，刷新复评提示词 | S3-05 | done | 本文件变更记录、`PL-0001` 台账、`handoff-context.md` | 2026-11-26 完成 |

## 8 阻塞项

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| — | 无 | — | — | closed |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-26 | 初始建任务，按 `PL-0001` 的 PU-005 开工（基于模板 v1.1） | task-coordinator |
| 2026-11-26 | `RV-0003` 退回 S3：R-001 改「终端类令牌不随界面主题反相」，R-002 改按物理键位判定，R-004 补取色用例 | code-generator-js-ts |
| 2026-11-26 | 登记偏离：R-003 查找条状态暂留组件内，S6 把 `term.find` 收敛进注册表时迁入 `useUiStore`（承接 PU-013、PU-014）；R-005 的 `term.*` 前缀与 R-006 的交互用例基建由 PU-030 回写设计后另开任务 | code-generator-js-ts |
| 2026-11-26 | G4 通过（`RV-0003` 复评 blocking 0，R-007 处置）：按 OWNER 指示把 `DD-0001` v1.5 回写（4.3.7 终端令牌取用规则、6.4 `term.*` 前缀、7.3 TP-069、9 章追溯），`PL-0001` 的 PU-030 收窄，任务置 `done` 并归档 | code-generator-js-ts |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段，`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序、stakeholder 与确认人固定 OWNER、节引用用标题名 |
