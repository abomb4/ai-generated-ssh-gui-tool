---
template_version: 1.0
task_id: TASK-0025
updated: 2026-12-02 14:10
stage: S4
status: in_progress
stakeholder: OWNER
resume_from: "S4/评审"
next_action: "新会话评审 SlotView 的拖拽接线与验证记录"
---

# 交接摘要：修复标签拖拽到终端区无法分屏

## 1 一句话现状

`FR-013` 的标签拖拽分屏回归已修复并自检通过，等待 S4 评审。

## 2 已完成

- 定位根因：终端由 portal 挂进分屏，宿主节点不是 React 创建，以它为目标的 `dragover` / `drop` 不进 React 委托派发。
- 修复：`SlotView` 的 `dragover` / `dragleave` / `drop` 改为 `.slot-body` 上的原生捕获监听，保留落点预览、空分屏并入与 `dropTab` 语义。
- 验证：无头 Edge + CDP 合成拖拽，修复前 `splits=0` 且无 `drop`，修复后 `splits=1`（`g1:t2` / `g2:t1`）。
- 自检：`tsc` 0 error、`eslint` 0 error、`vitest` 356 条通过、生产构建首屏 117.3KB gzip。
- 沉淀：知识库 `L-028`。

## 3 当前卡点

无。

## 4 下一步（具体到动作）

1. 新会话评审 `web/src/shell/layout/SlotView.tsx` 的改动，核对「捕获监听不吞掉面板视图拖拽、空分屏并入、标签条排序仍走原路径」三点。
2. 通过后请 `OWNER` 真机确认：拖标签到右缘分屏、拖到标签条中间并入。

## 5 必须继承的关键决策

- 拖拽事件必须挂在 React 创建的容器上，不能依赖以 portal 节点为目标的合成事件。
- 标签条排序（`TabStrip` 内部）保持 React 合成事件，不改动。

## 6 不要做的事

- 不改 `drop.ts` 的命中比例与布局树算法。
- 不把临时调试页与 CDP 驱动脚本提交进仓库。

## 7 必读文件（按顺序）

1. `AGENTS.md`
2. `task.md`
3. `web/src/shell/layout/SlotView.tsx`
4. `.harness/knowledge/lessons-learned.md` 的 `L-028`

## 8 门禁状态

| 门禁 | 状态 | 确认人 / 日期 |
| --- | --- | --- |
| G1 需求 | 已确认 | OWNER（`REQ-0001` 的 `FR-013`） |
| G2 设计 | 已确认 | OWNER（`DD-0001` 4.3.2 操作 6） |
| G4 评审 | 未确认 |  |

## 9 评审提示词

```text
按 code-reviewer 技能评审 TASK-0025（修复标签拖拽到终端区无法分屏）。
范围：web/src/shell/layout/SlotView.tsx；对照 DD-0001 4.3.2 操作 6 与 FR-013。
重点：原生捕获监听只对标签拖拽生效（types 判定）、空分屏并入、预览清理、监听成对注销、标签条排序未受影响。
证据：task.md 的「验证记录」节（无头 Edge 修复前后对比）与命令结果；改动用例：tsc/eslint 0 error、30 文件 356 条通过。
产出：.harness/tasks/active/TASK-0025/review.md；blocking 为 0 才可请 OWNER 确认 G4。
角色分离：新会话、不修改代码。
```
