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
  - "web/src/shell/layout/SlotView.test.ts"
  - "web/src/shell/layout/TabStrip.tsx"
  - "web/src/shell/layout/drop.ts"
  - "web/src/shell/layout/tree.ts"
  - "web/src/shell/layout/drop.test.ts"
  - "web/src/stores/layout.test.ts"
  - "web/package.json"
based_on: ["REQ-0001", "ARCH-0001", "DD-0001"]
reviewer: "code-reviewer"
version: 0.2
updated: 2026-12-02
---

# 代码评审：修复标签拖拽到终端区无法分屏

## 1 评审范围

评审对象为提交 `1ab2bec`（`fix(web): 恢复标签拖拽到终端区的分屏能力`）及 `RV-0012` v0.1 的整改（未提交工作区改动）。

| 类型 | 路径 / 模块 | 说明 |
| --- | --- | --- |
| 源码 | `web/src/shell/layout/SlotView.tsx` | 拖拽改为 `.slot-body` 上的原生捕获监听；整改补追溯行、改注释引用、调整落点清理顺序 |
| 测试 | `web/src/shell/layout/SlotView.test.ts` | 整改新增的组件级接线用例（jsdom）：右缘切分、`dragleave` 清预览、空数据 `drop` |
| 源码（只读对照） | `web/src/shell/layout/TabStrip.tsx` | 标签条拖拽排序仍走 React 合成事件，本轮未改 |
| 源码（只读对照） | `web/src/shell/layout/drop.ts` | 内缘 22% 命中与插入序号计算未改 |
| 源码（只读对照） | `web/src/shell/layout/tree.ts` | `moveTab` / `dropTab` 的切分与回收语义未改 |
| 测试 | `web/src/shell/layout/drop.test.ts` | 落点判定与插入序号纯函数用例 12 条 |
| 测试 | `web/src/stores/layout.test.ts` | `dropTab` 并入与切分状态用例 |
| 依赖 | `web/package.json`、`web/pnpm-lock.yaml` | 新增 `jsdom` 31.0.1，仅测试环境使用 |

未覆盖范围：

- 真机拖拽手感与多显示器表现：由 `OWNER` 走查，2026-12-02 已确认「tab 拖拽可以用」。
- 无头 Edge + CDP 的证据脚本按任务卡要求未入库，评审方无法重放，只能核对任务卡「验证记录」与修复前后结论。
- `TerminalLayer` 的 portal 挂载实现本身不在本轮改动内，未评审。

## 2 门禁与追溯检查

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| G1 需求已确认 | 是 | `REQ-0001` v1.13 为 `confirmed`，`confirmed_by` 为 `OWNER`；`FR-013` 明确「把标签拖到分屏边缘即在该方向切分」 |
| G2 设计已确认 | 是 | `ARCH-0001` v1.10、`DD-0001` v2.1 均为 `confirmed`；`DD-0001` 4.3.2「布局树」操作 6 定义了内缘 22%、四向切分、中间并入与「拖拽期间只画预览」 |
| 代码标注 `Ref: TASK-xxxx/FR-xxx` | 是 | 整改后文件头第 4 行为 `TASK-0025 / FR-013、DD-0001 4.3.2「布局树」操作 6`；用例首行同样登记 |
| 引用的需求 ID 真实存在 | 是 | `FR-013`、`DD-0001` 4.3.2 可对上；源码中已无 `RV-0012` 这类评审条目引用 |
| 实现与实现设计的接口契约一致 | 是 | `dropTab(tabKey, targetGroupId, side, index)` 签名与 `stores/layout.ts` 一致；未改 `drop.ts` 命中比例与 `tree.ts` 布局树算法 |

## 3 问题清单

以下 4 条为 v0.1 提出的 minor，整改后已全部关闭，逐条证据见「复核记录」。

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| R-001 | minor | `web/src/shell/layout/SlotView.tsx:125` | 注释引用「RV-0012 R-001」，但 `RV-0012` 在本提交时尚未产生，属悬空前置引用；评审条目号会随评审过程变动 | `standards/_common.md` 3「命名」；`templates/204-review.md` 门禁表「引用的需求 ID 真实存在」 | 注释改引 `TASK-0025 / FR-013、DD-0001 4.3.2 操作 6`；评审条目只在 `review.md` 内编号 |
| R-002 | minor | `web/src/shell/layout/SlotView.tsx:1` | 文件头追溯只登记 `TASK-0007` / `TASK-0021`，本轮实质改动没有 `TASK-0025` 追溯行 | `workflow/coding.md` 3「实现」；`standards/_common.md` 3 | 头部补 `// Ref: TASK-0025 / FR-013、DD-0001 4.3.2「布局树」操作 6` |
| R-003 | minor | `web/src/shell/layout/SlotView.tsx:127` ~ `:169` | 原生监听接线没有自动化用例：原有 30 个测试文件无一加载 `SlotView`，`drop.test.ts` 只覆盖纯函数 | `standards/_common.md` 11；`standards/js-ts.md` 4 | 补组件级用例覆盖原生 `dragover` / `drop` 的派发路径与空数据落点 |
| R-004 | minor | `web/src/shell/layout/SlotView.tsx:150` ~ `:156` | `handleDrop` 在 `tabKey` 为空时先返回，跳过了 `preventDefault` 与 `setPreview(null)`，预览可能残留 | `DD-0001` 4.3.2 操作 6「拖拽期间只画预览」；任务卡验收「松开后预览消失」 | 把 `event.preventDefault()` 与 `setPreview(null)` 提到取数据之前 |

## 4 规范执行情况

| 规范章节 | 结果 | 关联问题 |
| --- | --- | --- |
| 语言「不可让渡的硬约束」（逐条） | 通过 | 无 `any`、无悬空 Promise、无 `var` / `==`，监听注册与注销成对且捕获标志一致；`tsc --noEmit` 与 `eslint` 均 0 error |
| 设计与依赖 | 通过 | 只改事件接线；新增依赖仅 `jsdom`（devDependency，版本锁定） |
| 依赖注入与共享状态 | 通过 | 继续通过 zustand 选择器取 `dropTab`，未引入模块级可变状态 |
| 结构与括号 / 命名 | 通过 | 三个处理器命名与既有 `handleMouseDown` 一致，语句体均带大括号 |
| 常量与魔法值 | 通过 | 复用 `TAB_DRAG_TYPE`、`EDGE_RATIO`；用例的矩形与指针值均提取为命名常量 |
| 错误处理 | 通过 | 无吞错；`dataTransfer` 为空按非标签拖拽放行，落点数据为空只跳过派发 |
| 资源与内存 | 通过 | `useEffect` 清理函数按同一捕获参数注销三个监听；用例 `afterEach` 卸载 root 并移除容器 |
| 确定性与并发 | 通过 | 落点只依赖当前指针与容器矩形；用例不依赖时钟与执行顺序 |
| 安全 | 通过 | 未引入外部输入解析、动态执行或敏感信息 |
| 测试与提交（含静态检查） | 通过 | R-003 已关闭：`SlotView.test.ts` 3 条覆盖右缘切分、取消拖拽与空数据落点；全量 31 文件 359 条通过 |

## 5 结论

- 结论：通过
- blocking 问题数：0
- minor 问题数：4（全部关闭，无新增）
- 遗留项处理：无遗留。R-003 通过落地 `jsdom` 组件级用例解决，未采用「另开任务」的兜底；`jsdom` 仅进 devDependencies，不进构建产物。
- 请 `OWNER` 确认的一句话：`TASK-0025` 的拖拽分屏回归已修复并通过复评——`RV-0012` 的 4 条 minor 全部整改落地（追溯行与注释改引任务/设计、落点先清预览、补 3 条 jsdom 组件级用例），`tsc` 与 `eslint` 0 error、前端 31 文件 359 条用例通过、生产构建与体积预算通过、`harness-check` 0 error，您已真机确认 tab 拖拽可用，因此可以确认 `G4`。

## 6 复核记录

### 6.1 复核信息

复核对象为整改后的未提交改动：`SlotView.tsx`、`SlotView.test.ts`、`web/package.json`、`web/pnpm-lock.yaml`。整改由另一会话完成，本次复评未复用实现过程上下文；`OWNER` 于 2026-12-02 真机确认拖拽可用。

### 6.2 逐条核对

| 问题 | 状态 | 证据 |
| --- | --- | --- |
| R-001 | 已关闭 | 注释改为引用 `TASK-0025 / FR-013、DD-0001 4.3.2「布局树」操作 6`，源码中不再出现评审条目号 |
| R-002 | 已关闭 | 文件头第 4 行新增 `TASK-0025` 追溯行，任务、需求与设计三处均可反查 |
| R-003 | 已关闭 | 新增 `SlotView.test.ts` 3 条：右缘 `dragover` 出预览且 `drop` 调 `dropTab(TAB_KEY, GROUP_ID, 'right', 1)`、`dragleave` 清预览、空数据 `drop` 清预览且不派发；`jsdom` 锁 31.0.1 |
| R-004 | 已关闭 | `preventDefault` 与 `setPreview(null)` 已提到取 `dataTransfer` 之前；判空只跳过 `dropTab`，用例第 3 条可捕获该回归 |

### 6.3 复核命令与结果

| 命令 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | 0 error |
| `npx eslint .` | 0 error |
| `npx vitest run` | 31 文件 359 条通过（`SlotView.test.ts` 3 条，73ms） |
| `npm run build` | 通过 |
| `npm run check:size` | `index` 107.5KB、`css` 5.5KB、`vendor` 4.3KB，合计 117.3KB gzip（预算 500KB） |
| `python .harness/scripts/harness-check.py` | 0 error / 0 warning |

### 6.4 复核观察（不构成问题）

- 任务卡「验证记录」原写「`index` 110.10KB gzip」，与本次实测的 `index` 107.5KB、合计 117.3KB 不一致；已按实测更正为合计口径，与修复前的 117.3KB 可比。
- 用例用 `Object.defineProperty` 注入最小 `dataTransfer` 桩，绕开 jsdom 未实现 `DragEvent` 构造的限制；桩只提供 `types` / `getData` / `dropEffect`，未掩盖接线逻辑。
- 用例直接写 zustand 真实切片并在文件内替换 `dropTab`，依赖 vitest 默认的文件级隔离；若将来关闭 `isolate`，需改为依赖注入形式。

### 6.5 复核结论

blocking 0、minor 4 全部关闭、无新增问题；结论维持通过，待 `OWNER` 确认 `G4` 后升 1.0 作基线。

## 7 变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 0.1 | 2026-12-02 | 初稿（基于模板 v1.0）：评审 `1ab2bec` 的 `SlotView` 拖拽接线，blocking 0、minor 4，结论通过 | code-reviewer |
| 0.2 | 2026-12-02 | 复评：R-001 至 R-004 逐条核对关闭，新增 `SlotView.test.ts` 纳入范围；复核命令全绿，结论维持通过，待 `OWNER` 确认 `G4` | code-reviewer |

## 8 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：门禁与追溯前置检查、问题分级、规范执行表（先语言硬约束、后通用各节）、结论二选一 |
