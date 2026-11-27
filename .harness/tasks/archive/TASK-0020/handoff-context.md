---
template_version: 1.1
task_id: TASK-0020
updated: 2026-11-27 15:10
stage: S4
status: archived
stakeholder: OWNER
resume_from: "已关单，待归档"
next_action: "运行 archive-task.py TASK-0020 归档，然后按计划开 PU-017"
---

# 交接摘要：S6 按键解析：组合键归一、五级优先级与裸 Ctrl 归属

## 1 一句话现状

PU-014 已过 G4（`RV-0007` v1.0，blocking 0），OWNER 于 2026-11-27 确认，任务关单待归档。

## 2 已完成

- 按键解析收敛到 `actions/key.ts`：组合键归一、五级解析、捕获阶段全局路由、宿主平台值。
- 终端归属判定（`Ctrl+C` 双语义、裸 `Ctrl`、中键）留在 `shell/terminal/keys.ts`。
- 查找条状态按标签迁入 `useUiStore`（API-113），关闭「查找条状态的切片归属」遗留。
- 验证：`tsc --noEmit` 0 error、`eslint .` 0 error、256 条用例通过、`npm run build` 通过（主包 gzip 97.88 kB）。
- 九条 minor 已按批次登记台账：R-001→PU-018、R-002→PU-025、R-003→PU-030、R-004/R-008→PU-015、R-005 真机四键→OWNER/PU-015、R-006/R-007→下一次触及测试的单元、R-009→任一后续单元。

## 3 当前卡点

无。真机四键补验结果待 OWNER 追加到 `review.md`。

## 4 下一步（具体到动作）

1. 运行 `python .harness/scripts/archive-task.py TASK-0020` 完成归档与双索引同步。
2. 按实现计划开 PU-017（命令面板）：`plan-edit.py start --unit PU-017` 并建新任务。

## 5 必须继承的关键决策

- 解析函数不读隐式全局：注册表、是否接线、用户绑定全部由调用方注入；PU-015 换数据源时须改成 getter（`RV-0007` R-002 与偏离 1 附注）。
- 出厂绑定命中未接线动作时不拦截按键，44 条接线后可复核。
- 平台值以宿主 `app_info` 为准，UA 嗅探只作兜底（承接 PU-025）。
- 全局路由工作在捕获阶段，动作命中用 `preventDefault + stopPropagation`，裸 `Ctrl` 原样进 xterm。

## 6 不要做的事

- 不要在归档前再改源码；九条 minor 按 `review.md` 的批次处置，不提前夹带。
- 不要重开本任务；PU-015 只在 `key_*` 与快捷键编辑器范围内继续。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`
4. `review.md`（`RV-0007` v1.0，含整改批次）
5. `docs/04-implementation-plan.md`（遗留台账）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-25 |
| G2 设计 | 已确认 | OWNER / 2026-11-25 |
| G4 评审 | 已确认 | OWNER / 2026-11-27 |

## 9 评审提示词

无（G4 已通过）。

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
