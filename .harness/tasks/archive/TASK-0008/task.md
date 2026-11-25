---
template_version: 1.1
doc_id: TASK-0008
title: "实现计划与进度跟踪：PL-0001 与 104 模板"
status: done
stage: S2
owner: task-coordinator
stakeholder: OWNER
priority: P1
created: 2026-11-25
updated: 2026-11-25
related_tasks: ["TASK-0003"]
---

# 任务：实现计划与进度跟踪

## 1 原始诉求

本项目诉求见 `TASK-0001/task.md` 的「原始诉求」节。本交付物对应 OWNER 于 2026-11-25 的指示：

- 不知道 AI 们怎么定的实现计划，`TASK-0005`、`TASK-0006` 的依据看不出来，完成到哪一步、还差什么也看不出。
- 在 `docs/` 生成一份 04 文档作为实现计划，并包含进度跟踪。
- 未开始的单元不分配任务编号，以便中途插入临时任务；已开始的单元允许带任务编号。
- 现有设计已给出拆分则沿用；不足则按「可独立验证」的口径继续拆。

## 2 目标与验收标准

- 目标：把 `DD-0001` 的九个交付切片拆成可独立验收的单元，形成一份「依据 → 单元 → 任务 → 证据」可追溯的进度表，任何 AI 接手时不必翻归档任务即可回答「做到哪、还剩什么」。
- 验收标准：
  - 给定 `docs/04-implementation-plan.md`，每个已完成单元都写明承载任务与验证证据，每个待开始单元都写明目标、判据与依赖。
  - 给定任一切片的进度，能从进度总览一眼看出已完成、进行中与待开始的数量。
  - 未开始的单元不出现任务编号；已开始的单元编号与 `tasks/INDEX.md`、归档索引一致。
  - 遗留与缺口逐条有承接单元或标记为不实现，不出现无归属条目。
  - `python .harness/scripts/doc-lint.py` 为 0 error，`python .harness/scripts/harness-check.py` 为 0 error。

## 3 范围边界

| 范围内 | 范围外 |
| --- | --- |
| `docs/04-implementation-plan.md`：切片到单元的拆分、进度总览、已完成证据、遗留台账、关键路径 | 修改需求与设计结论（REQ-0001、ARCH-0001、DD-0001 本轮不动） |
| `.harness/templates/104-implementation-plan.md` 与 `doc-lint.py` 对新文档类型的识别 | 各单元的实际编码（另开任务） |
| `docs/README.md`、`manifest.json`、`.harness/README.md` 的文档清单与编号登记 | 任务区 `.harness/tasks/active/` 之外的过程留痕整理 |
| 任务卡、交接摘要与工作日志 | 归档动作（`TASK-0007` 在办，本任务关单后单独归档） |

## 4 已知约束

- 计划只登记事实：已完成项的结论必须来自任务卡、交接摘要或代码，不臆测已完成范围。
- 未开始单元只给计划编号，不占 `TASK` 序号；任务编号在开工时向 `tasks/INDEX.md` 领取。
- 有意不实现的范围以 `DD-0001` 的 `NV-` 编号为准，本文不重复登记。
- 文档必须过 `doc-lint`；新文档类型先在模板与校验脚本里登记，避免绕过校验。

## 5 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S2 | `docs/04-implementation-plan.md` | done |
| S2 | `.harness/templates/104-implementation-plan.md` | done |
| S2 | `.harness/scripts/doc-lint.py` | done（注册 `plan` 类文档与 `PU` 编号） |
| S2 | `docs/README.md`、`manifest.json`、`.harness/README.md`、`AGENTS.md` | done（文档清单与状态口径登记） |

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S2 文档 | done | 无硬门禁（进度文档不改变需求与设计）；`doc-lint` 与 `harness-check` 均 0 error | task-coordinator / 2026-11-25 |
| 验收确认 | done | OWNER 于 2026-11-25 确认单元拆分与当前进度（原话「就这样吧直接confirm」） | OWNER / 2026-11-25 |

## 7 任务分解

| 子任务 ID | 阶段 | 描述 | 依赖 | 状态 | 产物 | 更新记录 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0008/S0 | S0 | 建任务卡、交接摘要与日志，登记 INDEX | — | done | 本文件、handoff-context.md、work-log.md | 2026-11-25 |
| TASK-0008/S2-01 | S2 | 新增 104 模板并在 `doc-lint.py` 注册 `plan` 类型、`PU` 编号与门禁豁免 | S0 | done | `104-implementation-plan.md`、`doc-lint.py` | 2026-11-25 |
| TASK-0008/S2-02 | S2 | 拆分剩余切片为可独立验收单元，写进度总览、已完成证据与遗留台账 | S2-01 | done | `docs/04-implementation-plan.md` | 2026-11-25 |
| TASK-0008/S2-03 | S2 | 登记文档清单与编号（manifest、docs/README、harness README、AGENTS） | S2-02 | done | 上述四文件 | 2026-11-25 |
| TASK-0008/S2-04 | S2 | 校验门：标题编号脚本、`doc-lint`、`harness-check` | S2-03 | done | 工作日志自查记录 | 2026-11-25 全绿 |

## 8 阻塞项

无。

| ID | 原因 | 影响子任务 | 解除条件 | 状态 |
| --- | --- | --- | --- | --- |
| — | 无 | — | — | closed |

## 9 变更记录

| 日期 | 变更 | 作者 |
| --- | --- | --- |
| 2026-11-25 | 初始建任务：实现计划与进度跟踪文档，附 104 模板与 doc-lint 支持 | task-coordinator |
| 2026-11-25 | 关单：OWNER 认可 `PL-0001` 的单元拆分与当前进度；任务归档到 `tasks/archive/TASK-0008/` | task-coordinator |

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-19 | 任务粒度改为「一个任务一个可验收交付物」：`stage` 只填单阶段、`related_tasks` 只记上游；原始诉求仅根任务保留；关联产物与阶段状态只列本任务；任务卡与分解合并、日志倒序 |
