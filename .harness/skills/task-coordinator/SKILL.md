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
2. 判断：有同任务留痕 → 续做；无 → 新建；状态 `blocked` → 先解阻塞；门禁未过 → 停下请求确认。
3. 续做时，从「任务分解」中第一个「依赖已满足且状态为 todo」的子任务继续。

### 4.2 新建

1. 分配 `TASK-<四位序号>`，序号查 `tasks/INDEX.md` 最大值 + 1，不复用。
2. 用 `templates/201-task.md` 建 `task.md`，**逐字保留**用户原始诉求（只在「原始诉求」一节存一份）；任务分解写在同文件「任务分解」一节，不另建文件。干系人固定填 `OWNER`，不写真实姓名。
3. 用 `templates/202-handoff-context.md` 建交接摘要，`next_action` 必须是具体动作。
4. 用 `templates/203-work-log.md` 建日志，写第一条接手记录。
5. 仅当子任务需独立交接、含 3 个以上可独立验收产物、或产物超过 3 个文件时，才建 `<子任务ID>/` 子目录并复用对应模板。
6. 在 `tasks/INDEX.md` 登记新任务。

### 4.3 执行中

- 子任务状态在「任务分解」一节维护：开始 → `todo` 改 `in_progress`；完成 → 改 `done`；卡住 → 改 `blocked` 并填「阻塞项」表。
- 每个子任务完成后在 `work-log.md` **最前面**写一条新记录（倒序）。
- 同步更新 `handoff-context.md` 的「现状 / 卡点 / 下一步 / 必读文件」。

### 4.4 归档

1. 确认用户已完成任务，且 S4 评审结论为「通过」、blocking 数为 0（G4 已过）。
2. 整个任务目录移到 `tasks/archive/<TASK-ID>/`。
3. 从 `tasks/active/INDEX.md` 移除，登记到归档索引。
4. 调用 `knowledge-curator` 抽取经验。

## 5 输出

- `tasks/active/<TASK-ID>/`：`task.md`（含分解、阶段状态、阻塞项）、`handoff-context.md`、`work-log.md`；随阶段推进补齐 `review.md`；需求与设计属项目资产，写 `docs/` 并在任务卡登记路径，不复制进任务目录
- `tasks/INDEX.md`、`tasks/archive/INDEX.md`

## 6 约束

- 不改写用户原始诉求；不替用户假设需求；原始诉求全文件只存一份。
- 干系人固定 `OWNER`，不记真实姓名。
- 不删除或改写日志历史；更正用新条目写在最前面。
- 不越过 G1 / G2 / G4 硬门禁推进阶段。
- 不直接编辑技能链接目录。
- 改动任何 `.harness` 资产后运行 `python .harness/scripts/harness-check.py`，有 error 先修。
