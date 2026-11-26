---
template_version: 1.1
task_id: TASK-0016
updated: 2026-11-26 15:05
stage: S3
status: archived
stakeholder: OWNER
resume_from: "S5/归档"
next_action: "运行 python .harness/scripts/archive-task.py TASK-0016 完成归档并同步双索引"
---

# 交接摘要：S4 终端完善：终端全文搜索（FR-043）

## 1 一句话现状

`RV-0003` 复评通过（blocking 0），`DD-0001` v1.5 已回写设计，任务卡置 `done`；只差归档。

## 2 已完成

- 查找条与全部命中高亮、上一个/下一个、`Aa` 区分大小写、关闭清除高亮；快捷键按物理键位判定。
- `RV-0003` 的 R-001 至 R-004 关闭，R-005、R-006 按条件登记，R-007 已按回写处置。
- 设计回写：`DD-0001` v1.5 补 4.3.7 终端令牌取用规则、6.4 `term.*` 前缀、7.3 TP-069、9 章 FR-043 追溯。
- `PL-0001`：PU-005 移入已完成，PU-030 收窄，台账改记四项遗留（交互用例基建、查找条状态归属、浅色主题未真机验证、S9 对比度复算）。
- 知识：新增 L-021「终端类令牌不要跟着界面主题反相」并登记索引。
- 验证：`doc-lint --gate` 与 `harness-check.py` 0 error；前端 151 条用例、tsc/eslint 0 error、首屏 96.6KB gzip。

## 3 当前卡点

无。

## 4 下一步（具体到动作）

1. 归档：`python .harness/scripts/archive-task.py TASK-0016`，随后确认 `tasks/INDEX.md` 与 `tasks/archive/INDEX.md` 同步。
2. 下一个单元取 `PL-0001` 待开始表的 PU-006（回滚上限与内存守卫）或 PU-008（主机密钥对话框），由 OWNER 定序。

## 5 必须继承的关键决策

- 终端类令牌（`--t-*`）在 S9 接入终端主题前固定深色，界面主题切换不反相；查找高亮与前景对比度不低于 4.5:1。
- 快捷键主键按 `KeyboardEvent.code` 判定，字符键位只作无 `code` 时的回退。
- 查找条状态暂留终端视图；S6 收敛 `term.find` 时迁入 `useUiStore`。
- 浅色主题观感在 S9 前无法真机验证，按已接受风险登记。

## 6 不要做的事

- 不要重新给浅色主题加 `--t-*` 覆盖（`RV-0003` R-001 已否决，`DD-0001` v1.5 已写死规则）。
- 不要在本任务内装 jsdom / testing-library（交互用例基建另开任务）。
- 不要改动 `instance.ts` 的固定深色主题（终端主题归 PU-026）。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（含任务分解，接手时定位断点）
4. `review.md`（`RV-0003` 首轮与复核记录）
5. `docs/01-requirements.md`（FR-043）
6. `docs/03-implementation-design.md`（4.3.3、4.3.4、4.3.7、TP-069）
7. `work-log.md`（最新若干条，最新在最前）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-19 |
| G2 设计 | 已确认（`DD-0001` v1.5 回写经 OWNER 指示） | OWNER / 2026-11-23 |
| G4 评审 | 已确认（`RV-0003` 复评 blocking 0） | OWNER / 2026-11-26 |

## 9 评审提示词

无（`RV-0003` 已通过，任务进入归档）。
