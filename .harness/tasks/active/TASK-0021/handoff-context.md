---
template_version: 1.0
task_id: TASK-0021
updated: 2026-11-27 17:20
stage: S4
status: in_progress
stakeholder: OWNER
resume_from: "S4/G4 确认"
next_action: "OWNER 回执 TP-058 四项真机走查后确认 G4，再 finish 与归档"
---

# 交接摘要：命令面板与直达连接

## 1 一句话现状

`RV-0008` v0.2 复评通过（blocking 0，R-001 至 R-010 全部关闭），新增 R-011 至 R-013 转 S7 同批；只等 OWNER 回执真机走查后确认 G4。

## 2 已完成

- 命令面板：四级排序、动作与连接两类条目、置灰与首键提示、空态最近使用、50 条截断。
- 输入法守卫：`palette/keys.ts` 纯函数，组合期间回车与上下键一律忽略，8 条用例覆盖。
- 焦点：面板关闭后回交终端（`focusInput`）；点击终端即聚焦所在分屏（原生捕获 `mousedown`）。
- 互斥与层级：面板层级 890，对话框打开时不再打开面板。
- 留痕：`review.md` v0.2 通过；台账未接线改 43 条，新增三项遗留（含 R-011 至 R-013 一条）。
- 验证：tsc / eslint 0 error、24 文件 285 条用例、首屏 100.23KB gzip。

## 3 当前卡点

`TP-058` 真机走查未留痕。复评明确：回执前不得 `plan-edit.py finish` 或归档，`review.md` 保持 v0.2。

## 4 下一步（具体到动作）

1. OWNER 按四项走查并回执：中文输入法输入「分屏」回车执行；置灰项上下键不可停留；输入连接名回车开标签；对话框打开时按 F1 不出现面板。
2. 回执写入本任务目录后，由评审会话把 `review.md` 升 1.0 并确认 G4。
3. 执行 `python .harness/scripts/plan-edit.py finish --unit PU-017`，再 `python .harness/scripts/archive-task.py TASK-0021`，INDEX 移除该行。

## 5 必须继承的关键决策

- 条目一律来自 `ACTION_DESCRIPTORS` 与连接库切片，面板不另建清单。
- 输入法组合期间面板不处理任何按键（`DD-0001` 4.3.4 第 1 条）。
- 终端聚焦用 `slot-body` 原生捕获监听；副作用只有设全局激活标签与清未读。
- R-011 至 R-013 不在本任务修，随 S7 触碰焦点与浮层的单元同批处理。
- `DD-0001` 4.3.4 的分组表述由 `PU-030` 统一回写，本任务不改设计文档。

## 6 不要做的事

- 不在回执前 finish 或归档。
- 不新增后端命令；本单元无 Rust 改动。
- 不改 `actions/key.ts` 的用户绑定注入（属 PU-015）。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`
4. `.harness/tasks/active/TASK-0021/review.md`（v0.2 复核结论）
5. `docs/01-requirements.md`（FR-028 至 FR-030）
6. `docs/03-implementation-design.md`（4.3.4、4.3.5、TP-035、TP-058）
7. `work-log.md`

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-19 |
| G2 设计 | 已确认 | OWNER / 2026-11-23 |
| G4 评审 | 代码侧通过（RV-0008 v0.2，blocking 0），待 OWNER 回执后确认 |  |

## 9 评审提示词

无（复评已通过；回执后只需把 `review.md` 升 1.0 并确认 G4）。

## 10 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：日志倒序说明；G4 评审门禁；stakeholder 与确认人固定 OWNER；模板版本溯源 |
| 1.1 | 2026-11-25 | 新增「评审提示词」节：开发任务收尾必须给出可直接粘贴的评审 prompt |
