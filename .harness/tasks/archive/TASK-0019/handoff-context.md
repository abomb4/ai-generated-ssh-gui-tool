---
template_version: 1.0
task_id: TASK-0019
updated: 2026-11-27 21:40
stage: S4
status: archived
stakeholder: OWNER
resume_from: "S5/归档"
next_action: "执行 python .harness/scripts/archive-task.py TASK-0019 --knowledge L-023 并核对双索引"
---

# 交接摘要：流程改进：实现计划文档的结构化编辑脚本

## 1 一句话现状

G4 已由 OWNER 于 2026-11-27 确认（`RV-0006` v1.0，blocking 0），PU-035 已关单并移入 04 计划已完成；任务置 `done`，待归档。

## 2 已完成

- `.harness/scripts/plan-edit.py`：show / check / sync / start / progress / finish / add-unit / leftover-add / leftover-close / next-id。
- 整改 R-001：新增行级「列数 + 必填单元格」校验（六张表，`说明` / `备注` 除外），`finish_write` 先校验内容、通过后才勾选完成度自检。
- 整改 R-002 至 R-009：任务号跨三态唯一、空态文案按标题名并保证前后空行、`TOTAL_LABEL` 常量化、校验前不发散 traceback、`--date` 与 `version` 校验、表头从 104 模板解析、`.tmp` 失败清理。
- 整改复评观察 O-001 至 O-003：新切片强制 `--scope`、自检只勾选模板条目、表头与自检条目改用 `lru_cache` 返回不可变结构。
- `.harness/scripts/tests/plan_edit_selftest.py`：正常序列 + 8 条负例（缺列、已完成无任务/无证据、待开始无判据/无依赖、计数漂移、跳号、重复）与写操作拒绝、新切片 `--scope`、模板外自检项探针，含 `--dry-run`、非法日期、`.tmp` 无残留断言。
- 用脚本修正了 04 计划既有的进度总览漂移（S2、S3、S6 计数与合计）。
- AGENTS.md 与 token-efficiency.md 已规定计划文档的编辑方式。

## 3 当前卡点

无。

## 4 下一步（具体到动作）

1. 执行 `python .harness/scripts/archive-task.py TASK-0019 --knowledge L-023 --completed-date 2026-11-27`（本次会话已完成）。
2. 归档后复核 `tasks/archive/INDEX.md` 与 `knowledge/INDEX.md`，并跑 `harness-check.py`。
3. 若 OWNER 要求处理 O-004，另开任务补故障注入测试基建，按同一负例口径扩展自测。

## 5 必须继承的关键决策

- Markdown 仍是唯一事实源，不引入 JSONL 数据库；脚本只做结构化改写与派生同步。
- 脚本按章节标题与表头定位，不按行号；表头从 104 模板解析，模板是唯一 schema；其余内容逐字保留。
- 写操作先校验后落盘，校验失败不写文件；只有内容校验通过后才勾选完成度自检；变更记录每次写一行。

## 6 不要做的事

- 不要用 `replace_in_file` 逐段改 04 文档；脚本缺操作时先扩脚本。
- 不要把 `docs/04-implementation-plan.md` 改成数据文件渲染产物。
- 不要为了省 token 跳过 `check` / `doc-lint` / 自测。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/token-efficiency.md`
3. `task.md`
4. `.harness/scripts/plan-edit.py`（模块 docstring 即契约）
5. `.harness/scripts/tests/plan_edit_selftest.py`

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 不适用（流程改进，无需求文档） |  |
| G2 设计 | 不适用（沿用 104 模板结构） |  |
| G4 评审 | 已确认 | OWNER / 2026-11-27 |

## 9 评审提示词

无。`RV-0006` 0.2 已复评通过（R-001 至 R-009 全部关闭，blocking 0），待 OWNER 确认 G4；确认记录写入 `review.md` 的「结论」节。

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
