---
template_version: 1.1
doc_id: TASK-0010
title: "任务归档流程脚本化"
status: archived
stage: S0
owner: task-coordinator
stakeholder: OWNER
priority: P1
created: 2026-11-25
updated: 2026-11-25
related_tasks: ["TASK-0009"]
---

# 任务：任务归档流程脚本化

## 1 原始诉求

我发现你去归档 task 的时候，使用了 move-item 。看看能不能把这个过程也规范化脚本化，避免直接生成 ps 指令或 bash mv 。

我看到刚刚你生成 ps1 脚本时的挣扎，bom uft8 什么的，很烦。你同时也评估下，这个归档 task 的 script 用 python 合适吗？如果合适，直接使用 python 。

## 2 目标与验收标准

- 目标：任务归档只通过仓库内脚本完成，不再由 AI 直接生成 PowerShell `Move-Item` 或 Bash `mv` 指令。
- 验收标准：
  - 给定处于 `done` 的在办任务，执行 `python .harness/scripts/archive-task.py TASK-0010`，应完成状态更新、目录移动与双索引更新。
  - 给定 `--dry-run`，脚本只打印将执行的变更，不修改任何文件。
  - 给定非法任务 ID、缺少必备文件或归档目标已存在，脚本应拒绝执行并输出明确错误。
  - 脚本使用 Python 标准库，跨平台运行，不引入编码 BOM 或 shell 引号问题。
  - `task-coordinator` 技能与 `.harness/README.md` 应明确归档必须调用该脚本。
  - 归档后 `python .harness/scripts/harness-check.py` 应为 0 error。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| Python 归档脚本、协调技能与资产登记 | 重写既有 `clear-ai-tmp.sh` / `clear-ai-tmp.ps1` |
| 任务卡、交接摘要、工作日志、索引与实现计划登记 | 自动改写实现计划（验证证据需更新，脚本只提示） |
| 用临时任务做脚本行为验证 | 产品源码与正式需求、设计文档 |

## 4 已知约束

- 用户明确要求避免直接生成 `Move-Item` 或 `mv` 指令。
- 用户要求评估 Python 是否合适；结论为合适：与既有 `.harness/scripts/*.py` 一致，且无 ps1 的 BOM 与编码负担。
- 归档时 `stage` 停在任务完成阶段，不由脚本改成 `S5`。
- 实现计划的单元状态与验证证据需更新，脚本只输出提示。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S0 | `.harness/scripts/archive-task.py` | 未创建 |
| S0 | `.harness/skills/task-coordinator/SKILL.md` | 未创建 |
| S0 | `.harness/manifest.json`、`.harness/README.md`、`AGENTS.md` | 未创建 |
| S0 | 本文件、`handoff-context.md`、`work-log.md` | 已创建 |
| S0 | `.harness/tasks/INDEX.md`、`docs/04-implementation-plan.md` | 未创建 |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S0 流程资产落地 | done | G5 已确认 | OWNER / 2026-11-25 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0010/S0 | S0 | 建任务与交接文件 | — | done | 本文件、handoff-context.md、work-log.md | 2026-11-25 |
| TASK-0010/A-01 | S0 | 实现 Python 归档脚本 | S0 | done | `.harness/scripts/archive-task.py` | 2026-11-25 |
| TASK-0010/A-02 | S0 | 更新协调技能与资产登记 | A-01 | done | 技能、manifest、README、AGENTS | 2026-11-25 |
| TASK-0010/A-03 | S0 | 用临时任务验证脚本行为 | A-01 | done | 工作日志 | 2026-11-25 |
| TASK-0010/A-04 | S0 | 复跑自检并整理交付 | A-02、A-03 | done | 工作日志 | 2026-11-25 |

## 8 阻塞项

无。

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| — | 无 | — | — | closed |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-25 | 初始建任务：归档流程脚本化，评估并采用 Python | task-coordinator |
| 2026-11-25 | 脚本验证通过，OWNER 确认 G5 并归档 | task-coordinator |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段、`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序 |
