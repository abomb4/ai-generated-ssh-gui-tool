---
template_version: 1.0
task_id: TASK-0025
updated: 2026-12-02 14:30
stage: S4
status: in_progress
stakeholder: OWNER
resume_from: "S4/G4 待确认"
next_action: "请 OWNER 确认 G4 并真机走查右缘分屏与标签条并入两项"
---

# 交接摘要：修复标签拖拽到终端区无法分屏

## 1 一句话现状

`FR-013` 的标签拖拽分屏回归已修复并通过 S4 评审（`RV-0012` v0.1，blocking 0、minor 4），等 `OWNER` 确认 `G4`。

## 2 已完成

- 定位根因：终端由 portal 挂进分屏，宿主节点不是 React 创建，以它为目标的 `dragover` / `drop` 不进 React 委托派发。
- 修复：`SlotView` 的 `dragover` / `dragleave` / `drop` 改为 `.slot-body` 上的原生捕获监听，保留落点预览、空分屏并入与 `dropTab` 语义。
- 验证：无头 Edge + CDP 合成拖拽，修复前 `splits=0` 且无 `drop`，修复后 `splits=1`（`g1:t2` / `g2:t1`）。
- 自检：`tsc` 0 error、`eslint` 0 error、`vitest` 356 条通过、生产构建首屏 117.3KB gzip。
- 评审：新会话复核 `tsc` / `eslint` / `vitest`（30 文件 356 条）与 `harness-check`（0 error），结论通过，见 `review.md`。
- 沉淀：知识库 `L-028`。

## 3 当前卡点

`G4` 未确认：需 `OWNER` 一句确认，并对 `review.md`「结论」一节的 minor 处理方式（R-003 是否按「组件级用例基建另开任务」接受为遗留）表态。

## 4 下一步（具体到动作）

1. 请 `OWNER` 真机确认两项：拖标签到右缘出现左右分屏且源分屏保留剩余标签；拖标签到标签条中间按横向位置并入。
2. 确认后把 `review.md` 升 1.0、`task.md` 置 `done`，用 `archive-task.py` 归档并登记 `archive/INDEX.md`。
3. 本轮为回归修复，未占用 `docs/04-implementation-plan.md` 的 `PU` 单元，关单无需同步计划。
4. minor 整改（R-001 / R-002 / R-004）由编码角色另起动作完成，评审方不改源码。

## 5 必须继承的关键决策

- 拖拽事件必须挂在 React 创建的容器上，不能依赖以 portal 节点为目标的合成事件。
- 标签条排序（`TabStrip` 内部）保持 React 合成事件，不改动。

## 6 不要做的事

- 不改 `drop.ts` 的命中比例与布局树算法。
- 不把临时调试页与 CDP 驱动脚本提交进仓库。
- 评审会话不改源码；G4 确认前不关单归档。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `review.md`（`RV-0012` v0.1）
3. `task.md`
4. `web/src/shell/layout/SlotView.tsx`

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER（`REQ-0001` 的 `FR-013`） |
| G2 设计 | 已确认 | OWNER（`DD-0001` 4.3.2 操作 6） |
| G4 评审 | 评审通过，待确认 |  |

## 9 评审提示词

已执行：`RV-0012` v0.1 于 2026-12-02 由新会话完成，结论通过；复核命令与逐条结果见 `review.md` 的「门禁与追溯检查」「规范执行情况」「结论」三节。
