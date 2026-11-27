---
template_version: 1.1
doc_id: TASK-0019
title: "流程改进：实现计划文档的结构化编辑脚本"
status: archived
stage: S4
owner: task-coordinator
stakeholder: OWNER
priority: P1
created: 2026-11-27
updated: 2026-11-27
related_tasks: ["TASK-0008"]
---

# 任务：流程改进：实现计划文档的结构化编辑脚本

## 1 原始诉求

本项目诉求见 `TASK-0001/task.md` 的「原始诉求」节。本交付物对应的用户诉求（2026-11-27）：

> 我发现修改 04-impl 文档的操作消耗超级多的 token ，要反复编辑好几轮，一般一个开发任务需要去更新好多次，而去更新的时候因为开发任务的上下文非常大，导致浪费。
> 我考虑一个事情，能不能在 .harness 库里面编写一个 script ，专门用于编辑执行计划文档，里面预设一些操作：将任务置为进行中、更新进度、添加任务 等，这个脚本就像一个传统 crud 功能，封装对这个文档的操作，返回操作结果，让调整多个文档部分的操作合并为一个。
> 直接编辑 markdown 不知道能不能行；如果不行的话，说不定可以做一个 jsonl 文件作为数据库文件，让 script 编写这个文件，然后渲染出 04 文档？（可能改动量更大了）
> 总之根据历史记录，分析一下这个思路行不行，行的话实施一下，并调整 AGENTS.md 规范，降低后续的 token 消耗成本

## 2 目标与验收标准

- 目标：提供 `.harness/scripts/plan-edit.py`，把实现计划的开工、进度、关单、新增单元、台账与派生段落同步收敛为一次命令调用，并在 `AGENTS.md` 里规定该文档只能经脚本编辑。
- 验收标准：
  - 给定待开始单元，执行 `start`，应从待开始表移除、进入进行中表并登记任务编号，进度总览计数与合计同步更新。
  - 给定进行中单元，执行 `finish`，应进入已完成表并带上交付内容与验证证据，进行中表清空时补回空态说明。
  - 给定新增单元，执行 `add-unit`，应取未占用的单元编号、版本加 0.1，并在进度总览补行或更新计数。
  - 给定任意写操作，应同时维护「进度总览」「进行中空态说明」「完成度自检」「frontmatter.updated」与「变更记录」，不产生第二份事实源。
  - 给定文档存在计数漂移或编号重复，`check` 应报出具体条目并以 1 退出；写操作校验不通过时不写文件。
  - 给定已完成行缺承载任务或验证证据、待开始行缺验收判据或依赖、行单元格数与表头不符，`check` 应报出具体条目并以 1 退出，且不勾选「完成度自检」。
  - 给定已被其它单元占用的任务编号，`start --task` 应拒绝并提示下一个可用编号。
  - 给定 `04-implementation-plan.md` 的既有漂移，`sync` 应重算并修正进度总览。
  - 给定编辑后的文档，`doc-lint` 应 0 error；`plan_edit_selftest.py` 应全部通过。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| `.harness/scripts/plan-edit.py` 与自测脚本 | 引入 JSON / JSONL 数据库或从数据渲染 Markdown（Markdown 仍是唯一事实源） |
| 实现计划的十一节结构内的表格与派生段落 | 需求、架构、实现设计文档的编辑工具 |
| `AGENTS.md`、`token-efficiency.md`、`docs/README.md`、`.harness/README.md`、`manifest.json` 的登记与规范 | 任务卡、交接摘要、工作日志的编辑工具 |

## 4 已知约束

- 04 文档是活文档，章节与表格列由 `templates/104-implementation-plan.md` 决定，脚本按表头定位，不硬编码行号。
- 写操作必须一次性落盘且保持 LF；其余内容逐字保留，不做整篇重排。
- 变更记录必须每次写一行，状态变化不改版本号，结构性调整（新增单元）才升版本。
- 不改 `docs/01` 至 `docs/03` 的结构；`doc-lint` 必须继续 0 error。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S3 | `.harness/scripts/plan-edit.py` | done |
| S3 | `.harness/scripts/tests/plan_edit_selftest.py` | done |
| S3 | `AGENTS.md`、`.harness/workflow/token-efficiency.md` | done |
| S3 | `docs/README.md`、`.harness/README.md`、`.harness/manifest.json` | done |
| S3 | `docs/04-implementation-plan.md`（PU-035） | done |
| S4 | `.harness/tasks/active/TASK-0019/review.md` | `RV-0006` v1.0 confirmed，G4 已确认 |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S3 编码 | done | 无 | 2026-11-27 按 `RV-0006` 整改完成 |
| S4 评审 | done | G4 已确认 | OWNER / 2026-11-27 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0019/S0 | S0 | 建任务与交接文件，登记 INDEX 与实现计划 | — | done | 本文件、`handoff-context.md`、`work-log.md` | 2026-11-27 建档 |
| TASK-0019/S3-01 | S3 | 脚本主体：解析、表格编辑、派生段落同步、校验与原子写入 | S0 | done | `.harness/scripts/plan-edit.py` | 2026-11-27 完成 |
| TASK-0019/S3-02 | S3 | 自测：完整变更序列、非法输入不写文件、doc-lint 无 error | S3-01 | done | `.harness/scripts/tests/plan_edit_selftest.py` | 2026-11-27 全部通过 |
| TASK-0019/S3-03 | S3 | 规范同步：AGENTS.md 用法与禁止直改、token 效率、文档与清单登记 | S3-01 | done | `AGENTS.md`、`token-efficiency.md`、`docs/README.md`、`.harness/README.md`、`manifest.json` | 2026-11-27 完成 |
| TASK-0019/S3-04 | S3 | 用脚本本体登记 PU-035 并置进行中（dogfood） | S3-01 | done | `docs/04-implementation-plan.md` | 2026-11-27 完成 |
| TASK-0019/S3-05 | S3 | 按 `RV-0006` 整改 R-001 至 R-009：行级列数与必填校验、校验通过后再勾选自检、任务号唯一性、空态文案与常量化、日期与版本校验、模板解析表头、`.tmp` 清理、负例自测 | S4 | done | `.harness/scripts/plan-edit.py`、`.harness/scripts/tests/plan_edit_selftest.py` | 2026-11-27 整改完成 |
| TASK-0019/S3-06 | S3 | 按 `RV-0006` 复评观察整改 O-001 至 O-003：新切片强制 `--scope`、自检只勾模板条目、表头缓存改 `lru_cache` 不可变结构 | S4 | done | `.harness/scripts/plan-edit.py`、`.harness/scripts/tests/plan_edit_selftest.py` | 2026-11-27 完成；O-004 登记遗留 |
| TASK-0019/S4 | S4 | G4 评审（新会话，`code-reviewer`） | S3-02、S3-03、S3-04 | done | `review.md` | 2026-11-27 `RV-0006` 0.2 复评通过，blocking 0 |

## 8 阻塞项

无。

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| — | 无 | — | — | 已关闭 |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-27 | 初始建任务，承接 PU-035（基于模板 v1.1） | task-coordinator |
| 2026-11-27 | 按 `RV-0006` 整改 R-001 至 R-009，新增 S3-05；R-010 的 Python 规范缺口登记到 04 遗留台账 | task-coordinator |
| 2026-11-27 | `RV-0006` 0.2 复评通过（R-001 至 R-009 全部关闭）；整改 O-001 至 O-003，O-004 登记 04 遗留台账；等 OWNER 确认 G4 | task-coordinator |
| 2026-11-27 | OWNER 授权直接确认 G4；`review.md` 置 confirmed（v1.0），PU-035 关单，任务转归档 | task-coordinator |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段，`related_tasks` 只记上游；原始诉求仅根任务保留、下游引用；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序、stakeholder 与确认人固定 OWNER、节引用用标题名 |
