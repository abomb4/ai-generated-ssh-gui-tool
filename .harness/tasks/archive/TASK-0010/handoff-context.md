---
template_version: 1.1
task_id: TASK-0010
updated: 2026-11-25 14:00
stage: S0
status: archived
stakeholder: OWNER
resume_from: "S0/任务接手"
next_action: "实现 .harness/scripts/archive-task.py 并更新 task-coordinator 技能"
---

# 交接摘要：任务归档流程脚本化

## 1 一句话现状

Python 归档脚本已通过 OWNER 确认，任务已置为 done，准备用脚本归档。

## 2 已完成

- `.harness/scripts/archive-task.py`：合法 ID 与必备文件校验、`--dry-run`、状态更新、目录移动与双索引同步。
- `task-coordinator` 技能、manifest、README 与 AGENTS 已改为要求通过脚本归档。
- 用 `TASK-9999` 临时任务验证：非法 ID 拒绝、dry-run 无写入、真实归档后状态与索引正确、重复执行拒绝、自检 0 error。

## 3 当前卡点

无。

## 4 下一步（具体到动作）

1. 调用 `python .harness/scripts/archive-task.py TASK-0010` 归档。
2. 更新 `docs/04-implementation-plan.md` 的 `PU-032` 并补验证证据。

## 5 必须继承的关键决策

- Python 适合归档脚本：标准库即可处理路径与文本，跨平台且无 BOM/编码负担。
- 归档时 `task.md` 的 `stage` 停在完成阶段，不由脚本改成 `S5`。
- 实现计划的验证证据需更新，脚本只输出提示，不自动改写计划。
- 归档必须走脚本，禁止 AI 直接生成 `Move-Item` 或 `mv` 指令。

## 6 不要做的事

- 不重写既有 `clear-ai-tmp.sh` / `clear-ai-tmp.ps1`。
- 不自动改写实现计划的验证证据。
- 不改产品源码，不直接编辑技能链接目录。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（验收标准与任务分解）
4. `.harness/skills/task-coordinator/SKILL.md`
5. `.harness/scripts/archive-task.py`
6. `work-log.md`（最新若干条）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 不适用 | — |
| G2 设计 | 不适用 | — |
| G4 评审 | 不适用 | — |
| G5 归档 | 已确认 | OWNER / 2026-11-25 |

## 9 评审提示词

无（非编码任务）。

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
