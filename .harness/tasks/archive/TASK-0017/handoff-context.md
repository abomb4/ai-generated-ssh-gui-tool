---
template_version: 1.1
task_id: TASK-0017
updated: 2026-11-26 17:35
stage: S4
status: archived
stakeholder: OWNER
resume_from: "S5/归档"
next_action: "运行 python .harness/scripts/archive-task.py TASK-0017 完成归档并同步双索引"
---

# 交接摘要：S6 动作面：动作注册表与菜单模型（FR-034、FR-038）

## 1 一句话现状

`RV-0004` 评审通过（blocking 0），7 条 minor 已整改并复跑全绿，任务置 `done`；只差归档。

## 2 已完成

- `registry.ts`：72 条动作声明、声明级校验与模块加载断言；已删除与落位矛盾的 `DOMAIN_MENUS`。
- `menu.ts`：六个一级菜单、直接条目与二级子菜单、启用与勾选态、按平台取键位。
- 文案：80 条 `action.*` 与 8 条 `menu.sub.*`；零引用的 `action.unavailable` 已删除。
- 构建期把关：`package.json` 新增 `check:actions`，`build` 先跑动作用例再类型检查与打包。
- 用例：`registry.test.ts` 25 条、`menu.test.ts` 9 条，覆盖 TP-034 与 `RV-0004` 的 R-006。
- 验证：`tsc --noEmit`、`eslint .` 0 error；前端 185 条用例全绿；首屏 97.5KB gzip。
- 设计与计划收口：映射表回写挂 PU-030；编码勾选态与 UA 平台嗅探已进 `PL-0001` 遗留台账。

## 3 当前卡点

无。

## 4 下一步（具体到动作）

1. 归档：`python .harness/scripts/archive-task.py TASK-0017`，确认双索引同步。
2. 下一个单元取 PU-016（菜单与右键菜单同源），直接消费本任务的注册表与菜单模型。

## 5 必须继承的关键决策

- 动作清单以 `DD-0001` 4.3.4 的动作表为唯一来源，标题键统一 `action.<动作 ID>`，不再维护第二份域名映射表。
- 出厂绑定只用 `Ctrl+Shift`、`Ctrl+Alt`、`F1` 至 `F12` 与平台键；裸 `Ctrl` 只豁免 `term.copy` + `Ctrl+C` 这一个二元组。
- 构建期校验走 `check:actions`，运行时断言保留作兜底。
- `menu.ts` 的 `currentPlatform` 只用于菜单显示；PU-014 的按键解析必须改读宿主平台值。

## 6 不要做的事

- 不在本任务渲染菜单或改 `MenuBar.tsx`（PU-016）。
- 不恢复 `DOMAIN_MENUS` 之类的第二事实源；域覆盖由每条动作的 `menu` 字段与校验共同保证。
- 不把 `currentPlatform` 复用到按键解析。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `.harness/workflow/handoff.md`
3. `task.md`（含任务分解与变更记录）
4. `review.md`（`RV-0004`）
5. `docs/03-implementation-design.md`（4.2.2、4.3.4）
6. `work-log.md`（最新若干条）

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER / 2026-11-19 |
| G2 设计 | 已确认 | OWNER / 2026-11-23 |
| G4 评审 | 已确认（`RV-0004` blocking 0） | OWNER / 2026-11-26 |
| G5 归档 | 已确认 | OWNER / 2026-11-26 |

## 9 评审提示词

无（`RV-0004` 已通过，任务进入归档）。
