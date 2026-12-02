---
template_version: 1.1
doc_id: TASK-0025
title: "修复标签拖拽到终端区无法分屏"
status: in_progress
stage: S4
owner: code-generator-js-ts
stakeholder: OWNER
priority: P0
created: 2026-12-02
updated: 2026-12-02
related_tasks: [TASK-0007, TASK-0023, TASK-0024]
---

# 任务：修复标签拖拽到终端区无法分屏

## 1 原始诉求

`OWNER` 在 `TASK-0024` 关单后反馈（2026-12-02，原话）：

> 有个问题不知道是不是你这次改坏的，我没有注意：现在 tab 不能拖拽分屏了，我记得之前有做过这个功能的，现在没了。总之不管谁改坏的，要修复

## 2 目标与验收标准

- 目标：恢复「拖动会话标签到任一分屏的内缘 22% 区域即按方向切分」的既有能力（`FR-013`）。
- 验收标准：
  - 给定一个含两个标签的分屏，把其中一个标签拖到该分屏右缘并松开，界面出现左右两个分屏，源分屏保留剩余标签。
  - 拖拽经过终端区时显示对应方向的落点预览，松开后预览消失。
  - 拖到标签条中间仍按横向位置并入排序，行为不变。

## 3 范围与边界

- 修改 `web/src/shell/layout/SlotView.tsx` 的拖拽接线；不动布局树算法、`drop.ts` 命中计算与按键路由。
- 不做真机走查以外的额外交互改造。

## 4 根因

终端视图由 `TerminalLayer` 通过 portal 挂进分屏，宿主节点及其内部不是 React 创建的 DOM。以这些节点为目标的 `dragover` / `drop` 不会进入 React 的委托派发，`SlotView` 上的 `onDragOver` / `onDrop` 从不执行：没有落点预览、没有 `drop`，松手后布局不变。用无头 Edge 复现确认：`dragstart` 正常触发，`dragover` 正常冒泡到 document 且 `defaultPrevented` 为 `false`，`drop` 从未产生。

## 5 修复方案

把三个拖拽监听从 React 合成事件改为挂在宿主容器 `.slot-body` 上的**原生捕获监听**，先用 `types` 判定标签拖拽，再按容器矩形计算落点并调用 `dropTab`；落点预览与空分屏并入逻辑保持不变。经验沉淀见知识库 `L-028`。

## 6 阶段状态

| 阶段 | 状态 | 门禁 | 确认人 / 日期 |
| --- | --- | --- | --- |
| S3 编码 | done | G4 待评审 |  |
| S4 评审 | done | G4 待 `OWNER` 确认 |  |

## 7 关联产物

| 阶段 | 文件 | 状态 |
| --- | --- | --- |
| S3 | `web/src/shell/layout/SlotView.tsx` | done |
| S3 | `.harness/knowledge/lessons-learned.md`（`L-028`） | done |
| S4 | `.harness/tasks/active/TASK-0025/review.md`（`RV-0012` v0.1） | done |

## 8 任务分解

| ID | 阶段 | 内容 | 依赖 | 状态 | 产物 | 备注 |
| --- | --- | --- | --- | --- | --- | --- |
| TASK-0025/S3-01 | S3 | 无头浏览器复现并定位根因 | — | done | 临时调试页与 CDP 驱动（未入库） | 修复前 `splits=0`、无 `drop` |
| TASK-0025/S3-02 | S3 | 改为宿主容器原生捕获监听并验证 | S3-01 | done | `SlotView.tsx` | 修复后 `splits=1`、分组为 `g1:t2` 与 `g2:t1` |
| TASK-0025/S3-03 | S3 | 自检与留痕 | S3-02 | done | 本文件、`work-log.md`、`L-028` | tsc/eslint 0 error、356 条用例通过、首屏 117.3KB |
| TASK-0025/S4-01 | S4 | 新会话评审拖拽接线 | S3-03 | done | `review.md`（`RV-0012` v0.1） | 2026-12-02 blocking 0、minor 4，结论通过 |

## 9 验证记录

- 复现与验证：临时 `dnd-debug` 页 + 无头 Edge + CDP 合成拖拽（未入库，验证后删除）。
  - 修复前：`dragstart` 触发；`dragover` 目标为 `xterm-screen`；`defaultPrevented=false`；无 `drop`；`splits=0`。
  - 修复后：`dragover` 在同一路径被 `preventDefault`；产生 `drop`；`splits=1`，分组 `g1:t2` 与 `g2:t1`。
- 静态检查：`tsc --noEmit` 0 error；`eslint` 0 error；`vitest` 30 文件 356 条通过；生产构建首屏 117.3KB gzip（预算 500KB）。

## 10 阻塞项

无。

## 11 变更记录

| 日期 | 变更内容 | 作者 |
| --- | --- | --- |
| 2026-12-02 | 初始建任务：定位标签拖拽分屏回归根因并完成修复与自检，转 S4 | code-generator-js-ts |
| 2026-12-02 | S4 评审完成（`RV-0012` v0.1，blocking 0、minor 4，结论通过），待 `OWNER` 确认 G4 并真机走查 | code-reviewer |
