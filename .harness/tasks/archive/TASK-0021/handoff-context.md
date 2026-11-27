---
template_version: 1.0
task_id: TASK-0021
updated: 2026-11-27 17:35
stage: S4
status: archived
stakeholder: OWNER
resume_from: "S4/关单"
next_action: "执行 plan-edit.py finish 与 archive-task.py 归档，再取下一单元 PU-015"
---

# 交接摘要：命令面板与直达连接

## 1 一句话现状

G4 已由 OWNER 确认（RV-0008 v1.0，blocking 0），任务关单，等待归档。

## 2 已完成

- 命令面板：四级排序、动作与连接两类条目、置灰与首键提示、空态最近使用、50 条截断。
- 输入法守卫：`palette/keys.ts` 纯函数，组合期间回车与上下键一律忽略，8 条用例覆盖。
- 焦点：面板关闭后回交终端（`focusInput`）；点击终端即聚焦所在分屏（原生捕获 `mousedown`）。
- 互斥与层级：面板层级 890，对话框打开时不再打开面板。
- 评审：`RV-0008` v0.2 复核通过、v1.0 经 OWNER 回执四项真机走查后确认。
- 验证：tsc / eslint 0 error、24 文件 285 条用例、首屏 100.23KB gzip。
- 沉淀：`L-025` 浮层按键与焦点回交规则。

## 3 当前卡点

无。

## 4 下一步（具体到动作）

1. `python .harness/scripts/plan-edit.py finish --unit PU-017 --delivery ... --evidence ...`。
2. `python .harness/scripts/archive-task.py TASK-0021 --knowledge L-025`。
3. 取下一单元 `PU-015`（快捷键自定义），按 S0 新建任务。

## 5 必须继承的关键决策

- 条目一律来自 `ACTION_DESCRIPTORS` 与连接库切片，面板不另建清单。
- 输入法组合期间面板不处理任何按键（`DD-0001` 4.3.4 第 1 条）。
- 终端聚焦用 `slot-body` 原生捕获监听；副作用只有设全局激活标签与清未读。
- R-011 至 R-013 随 S7 触碰焦点与浮层的单元同批处理，不在本任务修。

## 6 不要做的事

- 不重复评审已通过的实现；R-011 至 R-013 不在本任务重开。
- 不改 `actions/key.ts` 的用户绑定注入（属 PU-015）。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`
4. `.harness/tasks/active/TASK-0021/review.md`（v1.0）
5. `work-log.md`

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-19 |
| G2 设计 | 已确认 | OWNER / 2026-11-23 |
| G4 评审 | 已确认（RV-0008 v1.0） | OWNER / 2026-11-27 |

## 9 评审提示词

无（已通过并确认）。

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
