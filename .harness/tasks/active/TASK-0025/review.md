---
template_version: 1.0
doc_id: RV-0012
doc_type: review
stage: S4
status: review
stakeholder: OWNER
related_tasks: ["TASK-0025"]
reviewed_scope:
  - "web/src/shell/layout/SlotView.tsx"
  - "web/src/shell/layout/TabStrip.tsx"
  - "web/src/shell/layout/drop.ts"
  - "web/src/shell/layout/tree.ts"
  - "web/src/shell/layout/drop.test.ts"
  - "web/src/stores/layout.test.ts"
based_on: ["REQ-0001", "ARCH-0001", "DD-0001"]
reviewer: "code-reviewer"
version: 0.1
updated: 2026-12-02
---

# 代码评审：修复标签拖拽到终端区无法分屏

## 1 评审范围

评审对象为提交 `1ab2bec`（`fix(web): 恢复标签拖拽到终端区的分屏能力`）中 `web/src/shell/layout/SlotView.tsx` 的改动，共 89 行变更。

| 类型 | 路径 / 模块 | 说明 |
| --- | --- | --- |
| 源码 | `web/src/shell/layout/SlotView.tsx` | 本轮唯一实质改动：`dragover` / `dragleave` / `drop` 从 React 合成事件改为 `.slot-body` 上的原生捕获监听 |
| 源码（只读对照） | `web/src/shell/layout/TabStrip.tsx` | 标签条拖拽排序仍走 React 合成事件，本轮未改 |
| 源码（只读对照） | `web/src/shell/layout/drop.ts` | 内缘 22% 命中与插入序号计算未改 |
| 源码（只读对照） | `web/src/shell/layout/tree.ts` | `moveTab` / `dropTab` 的切分与回收语义未改 |
| 测试 | `web/src/shell/layout/drop.test.ts` | 落点判定与插入序号纯函数用例 12 条 |
| 测试 | `web/src/stores/layout.test.ts` | `dropTab` 并入与切分状态用例 |

未覆盖范围：

- 真机拖拽走查：本轮无法代替 `OWNER` 在真实窗口中的手感与多显示器验证。
- 无头 Edge + CDP 的证据脚本按任务卡要求未入库，评审方无法重放，只能核对任务卡「验证记录」与修复前后结论。
- `TerminalLayer` 的 portal 挂载实现本身不在本轮改动内，未评审；本评审只确认「以 portal 节点为目标的拖拽不进 React 委托」这一前提成立。

## 2 门禁与追溯检查

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| G1 需求已确认 | 是 | `REQ-0001` v1.13 为 `confirmed`，`confirmed_by` 为 `OWNER`；`FR-013` 明确「把标签拖到分屏边缘即在该方向切分」 |
| G2 设计已确认 | 是 | `ARCH-0001` v1.10、`DD-0001` v2.1 均为 `confirmed`；`DD-0001` 4.3.2「布局树」操作 6 定义了内缘 22%、四向切分、中间并入与「拖拽期间只画预览」 |
| 代码标注 `Ref: TASK-xxxx/FR-xxx` | 部分 | 头部有 `TASK-0007` / `TASK-0021` 与 `FR-013`，但缺本任务追溯行（R-002） |
| 引用的需求 ID 真实存在 | 部分 | `FR-013` 与 `DD-0001` 4.3.2 均可对上；新增注释引用的 `RV-0012 R-001` 在提交时并不存在（R-001） |
| 实现与实现设计的接口契约一致 | 是 | `dropTab(tabKey, targetGroupId, side, index)` 签名与 `stores/layout.ts` 一致；未改 `drop.ts` 命中比例与 `tree.ts` 布局树算法 |

## 3 问题清单

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| R-001 | minor | `web/src/shell/layout/SlotView.tsx:125` | 注释引用「RV-0012 R-001」，但 `RV-0012` 在本提交时尚未产生，属悬空前置引用；即使本评审编号确为 `RV-0012`，条目号也会随评审过程变动，注释指向不稳定 | `standards/_common.md` 3「命名」（追溯标注与文档 ID 一致）；`templates/204-review.md` 门禁表「引用的需求 ID 真实存在」 | 注释改引 `TASK-0025 / FR-013、DD-0001 4.3.2 操作 6`；评审条目只在 `review.md` 内编号，源码不引用 `R-xxx` |
| R-002 | minor | `web/src/shell/layout/SlotView.tsx:1` | 文件头追溯只登记 `TASK-0007` / `TASK-0021`，本轮实质改动没有 `TASK-0025` 追溯行，从代码无法反查本次回归修复 | `workflow/coding.md` 3「实现」：文件头或类注释标注 `Ref: TASK-xxxx/FR-xxx`；`standards/_common.md` 3 | 头部补 `// Ref: TASK-0025 / FR-013、DD-0001 4.3.2「布局树」操作 6` |
| R-003 | minor | `web/src/shell/layout/SlotView.tsx:127` ~ `:169` | 新增的原生监听接线没有自动化用例：30 个测试文件无一加载 `SlotView`，`drop.test.ts` 只覆盖纯函数；`web/package.json` 也没有 jsdom / @testing-library，异常路径（`dataTransfer` 为空、取消拖拽）只能靠人工 | `standards/_common.md` 11「每个改动都带可运行测试」；`standards/js-ts.md` 4「测试」 | 组件级用例基建在 `TASK-0024` 已按「另开任务」登记，建议延续该结论记入遗留台账，并在基建落地后补「原生 `drop` 触发 `dropTab` 切分」与「取消拖拽清理预览」两条用例 |
| R-004 | minor | `web/src/shell/layout/SlotView.tsx:150` ~ `:156` | `handleDrop` 在 `tabKey` 为空时先返回，跳过了 `preventDefault` 与 `setPreview(null)`；而 `dragover` 已按 `types` 命中置过预览，若落点时取不到数据，预览会残留到下一次拖拽（旧实现是先清预览再读数据） | `DD-0001` 4.3.2 操作 6「拖拽期间只画预览」；任务卡验收「松开后预览消失」 | 把 `event.preventDefault()` 与 `setPreview(null)` 提到取数据之前，再判空返回；判空只影响是否派发 `dropTab` |

## 4 规范执行情况

| 规范章节 | 结果 | 关联问题 |
| --- | --- | --- |
| 语言「不可让渡的硬约束」（逐条） | 通过 | 无 `any`、无悬空 Promise、无 `var` / `==`，监听注册与注销成对且捕获标志一致；`tsc --noEmit` 与 `eslint` 均 0 error |
| 设计与依赖 | 通过 | 只改事件接线，未改布局树算法与 `dropTab` 契约 |
| 依赖注入与共享状态 | 通过 | 继续通过 zustand 选择器取 `dropTab`，未引入模块级可变状态 |
| 结构与括号 / 命名 | 通过 | 三个处理器命名与既有 `handleMouseDown` 一致，语句体均带大括号 |
| 常量与魔法值 | 通过 | `TAB_DRAG_TYPE`、`EDGE_RATIO` 复用 `drop.ts` 常量，无新增裸字面量阈值 |
| 错误处理 | 通过 | 无吞错；`dataTransfer` 为空按非标签拖拽直接放行 |
| 资源与内存 | 通过 | `useEffect` 清理函数按同一捕获参数注销三个监听 |
| 确定性与并发 | 通过 | 落点只依赖当前指针与容器矩形，不依赖时间或遍历顺序 |
| 安全 | 通过 | 未引入外部输入解析、动态执行或敏感信息 |
| 测试与提交（含静态检查） | 有问题 | R-003：静态检查全绿，但新增接线无自动化用例 |

## 5 结论

- 结论：通过
- blocking 问题数：0
- minor 问题数：4
- 遗留项处理：R-001、R-002、R-004 建议由编码角色在本轮一并整改（均为注释与清理顺序，不改行为）；R-003 需 `OWNER` 决定按「组件级用例基建另开任务」接受为遗留，接受后登记进遗留台账。
- 请 `OWNER` 确认的一句话：`TASK-0025` 的拖拽分屏回归已按 `DD-0001` 4.3.2 操作 6 修复并通过评审——`dragover` / `dragleave` / `drop` 改为 `.slot-body` 原生捕获监听，落点预览、边缘四向切分、空分屏并入与标签条排序路径均保持不变，`tsc`、`eslint` 0 error、前端 30 文件 356 条用例通过、`harness-check` 0 error，blocking 为 0，因此可以确认 `G4`；随后请做两项真机确认：把标签拖到分屏右缘出现左右分屏且源分屏保留剩余标签，以及拖到标签条中间按横向位置并入。

## 6 变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 0.1 | 2026-12-02 | 初稿（基于模板 v1.0）：评审 `1ab2bec` 的 `SlotView` 拖拽接线，blocking 0、minor 4，结论通过，待 `OWNER` 确认 `G4` | code-reviewer |

## 7 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：门禁与追溯前置检查、问题分级、规范执行表（先语言硬约束、后通用各节）、结论二选一 |
