---
template_version: 1.0
task_id: TASK-0025
updated: 2026-12-02 14:56
stage: S4
status: in_progress
stakeholder: OWNER
resume_from: "S4/G4 待确认"
next_action: "请 OWNER 确认 G4；确认后把 review.md 升 1.0 并用 archive-task.py 归档"
---

# 交接摘要：修复标签拖拽到终端区无法分屏

## 1 一句话现状

`FR-013` 的标签拖拽分屏回归已修复、整改并通过复评（`RV-0012` v0.2，blocking 0、minor 4 全关闭），`OWNER` 已真机确认拖拽可用，只差 `G4` 一句确认。

## 2 已完成

- 定位根因：终端由 portal 挂进分屏，宿主节点不是 React 创建，以它为目标的 `dragover` / `drop` 不进 React 委托派发。
- 修复：`SlotView` 的 `dragover` / `dragleave` / `drop` 改为 `.slot-body` 上的原生捕获监听，保留落点预览、空分屏并入与 `dropTab` 语义。
- 验证：无头 Edge + CDP 合成拖拽，修复前 `splits=0` 且无 `drop`，修复后 `splits=1`（`g1:t2` / `g2:t1`）。
- 整改：注释与文件头改引 `TASK-0025` / `FR-013` / `DD-0001` 4.3.2 操作 6；空数据落点先清预览；新增 `SlotView.test.ts` 三条 jsdom 用例与 devDependency `jsdom` 31.0.1。
- 复评：`RV-0012` v0.2，四条 minor 全部关闭、无新增；`tsc` / `eslint` 0 error、31 文件 359 条通过、构建与体积预算通过、`harness-check` 0 error。
- 真机：`OWNER` 2026-12-02 确认「tab 拖拽可以用」。
- 沉淀：知识库 `L-028`。

## 3 当前卡点

`G4` 未确认。技术上无阻塞，只等 `OWNER` 一句话。

## 4 下一步（具体到动作）

1. `OWNER` 确认 `G4` 后，把 `review.md` 的 `version` 升 1.0、`status` 置 `confirmed`，并在变更记录写明确认日期。
2. `task.md` 置 `status: done`，在 `work-log.md` 最前面写关单记录。
3. 运行 `python .harness/scripts/archive-task.py TASK-0025`，登记 `archive/INDEX.md`，最后跑 `harness-check.py`。
4. 本轮为回归修复，未占用 `docs/04-implementation-plan.md` 的 `PU` 单元，关单无需同步计划。

## 5 必须继承的关键决策

- 拖拽事件必须挂在 React 创建的容器上，不能依赖以 portal 节点为目标的合成事件。
- 标签条排序（`TabStrip` 内部）保持 React 合成事件，不改动。
- `jsdom` 只进 devDependencies；组件用例用文件级 `@vitest-environment jsdom`，全局环境仍为 node。

## 6 不要做的事

- 不改 `drop.ts` 的命中比例与布局树算法。
- 不把临时调试页与 CDP 驱动脚本提交进仓库。
- 不把其它会话的 `.harness/ASSESSMENT.md`、`.harness/README.md` 改动与根目录 `lines.ps1` 混进本任务提交。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `review.md`（`RV-0012` v0.2）
3. `task.md`
4. `web/src/shell/layout/SlotView.tsx`、`web/src/shell/layout/SlotView.test.ts`

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER（`REQ-0001` 的 `FR-013`） |
| G2 设计 | 已确认 | OWNER（`DD-0001` 4.3.2 操作 6） |
| G4 评审 | 复评通过，待确认 |  |

## 9 评审提示词

已执行两轮：`RV-0012` v0.1（2026-12-02，blocking 0、minor 4）与 v0.2 复评（四条 minor 全关闭）；复核命令与逐条结果见 `review.md` 的「复核记录」一节。
