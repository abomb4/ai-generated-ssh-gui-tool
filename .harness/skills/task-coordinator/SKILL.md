---
name: task-coordinator
description: "接手或新建 AI 任务：检查 .harness/tasks 中的既有留痕，维护任务卡、分解状态、交接摘要、工作日志与索引，并在完成后归档。当用户提出新任务、换模型续做、接手他人任务、归档任务时使用。"
description_zh: "任务接手、分解、状态跟踪与归档"
description_en: "Task intake, breakdown, state tracking and archival"
version: 1.0.0
allowed-tools:
  - Read
  - Write
  - Edit
  - Glob
  - Grep
  - Bash
---

# 任务协调员

## 1 角色定位

唯一有权**新建任务、分配 ID、更新任务索引、执行归档**的角色。保证任何 AI 接手时都能在几分钟内恢复上下文。

## 2 触发时机

- 用户提出新任务，或任务范围发生明确变化。
- 对话中断、上下文过长、换模型后需要续做。
- 任务完成，需要归档与更新索引。

## 3 必读

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `.harness/manifest.json`
4. `.harness/tasks/INDEX.md`

## 4 工作步骤

### 4.1 接手

1. 按 `handoff.md` 的**固定顺序**读取文件；默认不扫描 `tasks/archive/`。
2. 判断：有同任务留痕且未关单 → 续做；匹配到的任务已 `done`，或上游交付物已过门禁 → 为下一个交付物新建（`related_tasks` 记上游）；无留痕 → 新建；状态 `blocked` → 先解阻塞；门禁未过 → 停下请求确认。
3. 续做时，从「任务分解」中第一个「依赖已满足且状态为 todo」的子任务继续。

### 4.2 新建

1. 分配 `TASK-<四位序号>`，序号查 `tasks/INDEX.md` 最大值 + 1，不复用。
2. **一个任务只承载一个可验收交付物**（一份文档 / 一个模块的实现与测试 / 一次评审），`stage` 只填一个阶段；下游任务在 `related_tasks` 记上游任务 ID。
3. **定级**：按 `manifest.json` 的 `task_modes` 判定 `lite` / `full`，在 `task.md` 的 `mode` 字段与「模式判定」节写明理由；判不准一律 `full`，禁止用 lite 规避门禁。
4. full 用 `templates/201-task.md` 建 `task.md`；lite 用 `templates/206-task-lite.md`，交接、日志、评审结论都写在同一文件。根任务逐字保留用户原始诉求，下游任务引用根任务 ID 并摘取相关部分、不复制原文；干系人从 `manifest.stakeholders` 取标识，不写真实姓名。
5. full 另用 `templates/202-handoff-context.md` 建交接摘要（`next_action` 必须是具体动作）、用 `templates/203-work-log.md` 建日志并写第一条接手记录；lite 不建这两个文件，改写在 `task.md` 的对应小节。
6. 仅当子任务需独立交接、含 3 个以上可独立验收产物、或产物超过 3 个文件时，才建 `<子任务ID>/` 子目录并复用对应模板。
7. 在 `tasks/INDEX.md` 登记新任务（两模式都登记）。
8. 在 `docs/04-implementation-plan.md` 的「交付单元」登记：开工的单元从「待开始」移入「进行中」并填本任务编号；临时任务新增一个单元行并取未占用的单元编号；未开始单元不预填任务编号。

### 4.3 执行中

- 子任务状态在「任务分解」一节维护：开始 → `todo` 改 `in_progress`；完成 → 改 `done`；卡住 → 改 `blocked` 并填「阻塞项」表。
- 每个子任务完成后写一条新记录（倒序）：full 写 `work-log.md` 最前面；lite 写 `task.md`「工作日志」节最前面。
- 同步更新交接的「现状 / 卡点 / 下一步 / 必读文件」：full 在 `handoff-context.md`，lite 在 `task.md`「交接摘要」节。
- lite 范围膨胀到不满足条件时，立即升 `full`：补建两份留痕，把已有日志与交接摘要迁过去，并在变更记录写明日期与原因。

### 4.4 归档（任务关单）

1. 判断关单条件：文档类任务看对应门禁（G1 / G2）已由 `OWNER` 确认；编码任务看模块测试通过且自查完成；评审任务看 G4 通过、blocking 数为 0。
2. 在变更记录写明移交去向；S2 及以后的内容不得留在已关单的任务卡里。
3. 调用 `python .harness/scripts/archive-task.py <TASK-ID>` 完成状态更新、目录移动与双索引同步。
4. 禁止直接生成 `Move-Item` 或 `mv` 指令；脚本只做机械步骤，实现计划的单元状态与验证证据需更新。
5. 有可复用结论时调用 `knowledge-curator` 抽取经验；无新结论不强行造条目。

## 5 输出

- `tasks/active/<TASK-ID>/`：full 为 `task.md`（含分解、阶段状态、阻塞项）、`handoff-context.md`、`work-log.md`，评审任务另有 `review.md`；lite 仅 `task.md`（含交接、日志、评审结论）；需求与设计属项目资产，写 `docs/` 并在任务卡登记路径，不复制进任务目录
- `tasks/INDEX.md`、`tasks/archive/INDEX.md`

## 6 约束

- 不改写用户原始诉求；不替用户假设需求；原始诉求只在根任务逐字保留一份，下游任务引用根任务 ID 不复述。
- 干系人标识从 `manifest.stakeholders` 读取（本项目 `OWNER`），不记真实姓名。
- lite 不得省门禁、规范自查、测试与追溯 ID；只减留痕文件与重复记录。
- 不删除或改写日志历史；更正用新条目写在最前面。
- 不越过 G1 / G2 / G4 硬门禁推进阶段。
- 不直接编辑技能链接目录。
- 改动任何 `.harness` 资产后运行 `python .harness/scripts/harness-check.py`，有 error 先修。
