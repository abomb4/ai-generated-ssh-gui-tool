---
template_version: 1.0
doc_id: RV-0010
doc_type: review
stage: S4
status: confirmed
stakeholder: OWNER
related_tasks: ["TASK-0023"]
reviewed_scope:
  - web/src/stores/panels.ts
  - web/src/stores/panels.test.ts
  - web/src/shell/panels/PanelHost.tsx
  - web/src/shell/panels/Panel.tsx
  - web/src/shell/panels/PanelResizer.tsx
  - web/src/shell/panels/views.tsx
  - web/src/shell/Shell.tsx
  - web/src/shell/connections/ConnectionsPanel.tsx
  - web/src/actions/invoke.ts
  - web/src/actions/registry.ts
  - web/src/actions/key.ts
  - web/src/actions/invoke.test.ts
  - web/src/actions/key.test.ts
  - web/src/styles/shell.css
  - web/src/locales/zh-CN.json
based_on: ["REQ-0001", "DD-0001", "PL-0001"]
reviewer: code-reviewer
version: 1.0
updated: 2026-12-01
---

# 代码评审：S7 三面板与视图迁移（PU-018）

## 1 评审范围

| 类型 | 路径 / 模块 | 说明 |
| --- | --- | --- |
| 源码 | `web/src/stores/panels.ts` | 面板切片：出厂归属、`showView`、`moveView`、`closeView`、`togglePanel`、`hidePanel`、`activateView`、`setSize`、`reset`、`clampPanelSize`、`isViewActive` |
| 源码 | `web/src/shell/panels/PanelHost.tsx` | 左、中、右三块布局与两条（左右、底部）尺寸拖拽条的挂载 |
| 源码 | `web/src/shell/panels/Panel.tsx` | 单块面板：页签、头部菜单（切换、移动、关闭、隐藏）、HTML5 拖拽接收、非激活视图隐藏不卸载 |
| 源码 | `web/src/shell/panels/PanelResizer.tsx` | 指针拖动折算尺寸，夹取交给切片 |
| 源码 | `web/src/shell/panels/views.tsx` | 视图标题、图标与内容注册；连接清单接入，其余五视图空态 |
| 源码 | `web/src/shell/Shell.tsx` | 工作台替换左侧单面板；`ConnectionsDialogs` 上移壳层 |
| 源码 | `web/src/shell/connections/ConnectionsPanel.tsx` | 适配面板容器：容器类名改为 `view-*`，编辑器与分组对话框上移 |
| 源码 | `web/src/actions/invoke.ts` | 九条 `view.layout-*` 与 `view.show-*` 的处理器 |
| 源码 | `web/src/actions/registry.ts` | 九条视图动作的菜单归属与 `checkedWhen` 勾选态 |
| 源码 | `web/src/actions/key.ts` | `FocusArea` 的 `panel` / `toolbar` / `none` 来源与窗口作用域口径（`RV-0007` R-001） |
| 测试 | `web/src/stores/panels.test.ts` | 15 条：出厂状态、迁移、关闭与自动隐藏、可见性与尺寸夹取 |
| 测试 | `web/src/actions/invoke.test.ts` | 新增 3 条面板与视图动作用例 |
| 测试 | `web/src/actions/key.test.ts` | 新增焦点探测归类 3 条、`none` / `toolbar` 口径 3 条 |
| 样式 / 文案 | `web/src/styles/shell.css`、`web/src/locales/zh-CN.json` | `.workbench` / `.panel*` / `.pv-*` / `.view-*` 样式段；`panel.*` 八条文案 |

未覆盖范围：

- `web/src/shell/connections/ConnectionsDialogs.tsx`：同一提交新增（对话框上移），但不在本次指定路径内，只核对了它的存在与 `role=dialog` 归属不被隐藏面板包裹这一点。
- `web/src/actions/menu.ts`、`web/src/shell/MenuBar.tsx`：只核对了 `checked` 由 `checkedWhen()` 供给（`menu.ts:64` ~ `:67`），菜单渲染与勾选绘制本身不在范围。
- `web/src/styles/tokens.css`：只读取变量清单判断 `shell.css` 是否引用了不存在的令牌；令牌本身不评审（顺带记录：`--panel-w`（`tokens.css:34`）自本轮起已无引用，建议随 `PU-026` 清理）。
- 六视图内容、工具栏与状态栏、命令面板其余数据源：分属 `PU-019`、`PU-021`、`PU-020`，不在本单元。
- 未做真机走查：拖拽迁移落点、尺寸拖拽跟手、重启回出厂三项只有代码与状态层用例证据，见「已登记偏离与待确认项判定」第 5 条。
- 按要求未读 `work-log.md` 的实现过程记录；评审事实全部来自代码、测试、`task.md`、`handoff-context.md` 与两份已确认文档。

## 2 门禁与追溯检查

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| G1 需求已确认 | 是 | `REQ-0001` v1.11，`status: confirmed`，`OWNER` / 2026-11-25；`FR-035`、`FR-036`、`FR-038` 均在需求表内且为已确认；本单元直接对应 `FR-035` 与 `SC-006`，`FR-036` 的会话列表内容归 `PU-019`，`FR-038` 的工具栏部分归 `PU-021`，两者的入口条款在本单元只涉面板页签 |
| G2 设计已确认 | 是 | `DD-0001` v1.5，`status: confirmed`；4.3.5「面板、视图与工具栏」「出厂归属」「头部四项操作分两类」「焦点归属」、4.3.7「样式与令牌」、4.3.8「原型映射」、5.4 `API-111` 均在该版本内 |
| 代码标注 `Ref: TASK-xxxx/FR-xxx` | 否 | 十三个文件均有 `TASK-0023` 追溯行，唯 `web/src/actions/key.ts` 头部仍只登记 `TASK-0020`，见 R-012；`shell.css` 以段注释登记（`工作台与三面板（TASK-0023 / FR-035、DD-0001 4.3.5）`），可接受 |
| 引用的需求 ID 真实存在 | 是 | `FR-035`、`TP-037`、`TP-062`、`API-111`、`RV-0007` R-001 均存在且语义对得上；`panels.ts` 的「出厂归属」「默认布局」与 4.3.5 两节逐条一致 |
| 实现与实现设计的接口契约一致 | 部分 | `usePanelStore` 的持有范围（三面板可见性、视图、尺寸、工具栏占位）与不持久化口径符合 `API-111`；九个动作 ID、菜单位置、出厂键位、作用域与 4.3.4 动作表一致；`view.show-*` 的「首次唤起把面板显示出来」与 4.3.5 一致。不一致处有两项：`FocusArea` 运行期为单值 `panel` 而非设计枚举的 `panel:left` / `panel:right` / `panel:bottom`（判定见第 2 条），以及视图页签缺右键入口（R-001） |

## 3 问题清单

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| R-001 | minor | `web/src/shell/panels/Panel.tsx:193` ~ `:237`；`web/src/actions/registry.ts:49` ~ `:55` | 移动与关闭视图只有面板头部菜单一个入口；页签只绑了 `draggable` 与 `onClick`，没有 `onContextMenu`，`ContextTarget` 也还没有页签类型 | `DD-0001` 4.3.5「头部四项操作分两类」（移动与关闭视图「只在面板头部菜单与视图页签右键出现」）；`REQ-0001` `FR-038`（标签、会话节点、终端选区、文件列表、面板页签各自提供右键菜单） | 二选一：① 本轮补 `ContextTarget` 增加 `panel-tab`，页签 `onContextMenu` 复用同一组移动/关闭处理器；② 登记遗留，写清承接单元（`PU-019` 已在本单元之后触达页签），并把 `FR-038` 的面板页签项挂在 `PU-019` 验收里。建议取 ①，成本约一个处理器与两条文案 |
| R-002 | minor | `web/src/shell/panels/Panel.tsx:51` ~ `:54` | 头部菜单的视图切换直接调 `activateView(side, view)`，绕开注册表里同义的 `view.show-*`；同一「激活视图」语义存在两条路径，后续任一分支加逻辑（例如切到未持有的视图需先迁移）就会分叉 | `standards/_common.md` 1「设计与依赖」（单一职责、显式优于隐式）；`DD-0001` 4.3.5（切换是注册表里的 `view.show-*` 动作） | 菜单项改为按 `view` 映射到 `view.show-<view>` 并调 `invokeAction`，或把映射抽成 `VIEW_ACTIONS` 常量供 `invoke.ts` 与 `Panel.tsx` 共用 |
| R-003 | minor | `web/src/shell/panels/Panel.tsx:182` ~ `:192`；`web/src/actions/key.ts:542` ~ `:550` | 焦点只由 `doc.activeElement.closest('[data-focus-area="panel"]')` 派生；`aside` 既无 `tabIndex` 也不在 `pointerdown` 时聚焦自身，于是从终端点进面板的空白区（分组树空行、页签右侧留白）时焦点落到 `body`，归类为 `none`，面板作用域动作不触发 | `DD-0001` 4.3.5「焦点归属」表（任一时刻只有一个 `focus` 值，面板聚焦要求焦点是任意 `panel:*`）；`DD-0001` 7.3 `TP-061` | `aside` 加 `tabIndex={-1}` 与 `onPointerDown={() => event.currentTarget.focus()}`（不阻止冒泡，页签与行按钮仍各自获焦）。`PU-023` 接 `sftp.refresh` 前必须落地，否则「点了文件面板空白处按 `F5`」不刷新 |
| R-004 | minor | `web/src/actions/invoke.ts:184` ~ `:188`；`web/src/stores/panels.ts:241` ~ `:253` | `togglePanel` 对无视图面板是空操作，但处理器无条件下 `true`；调用方（菜单、快捷键、命令面板）会认为动作已执行 | `standards/_common.md` 6「错误处理」（不返回假成功）；`invoke.ts:42` 自身的契约（`false` 表示目标缺失、未执行） | store 的 `togglePanel` 返回是否改变，处理器据此返回；或处理器先判 `views.length === 0 && !visible` 后返回 `false` |
| R-005 | minor | `web/src/shell/panels/PanelResizer.tsx:42` ~ `:73` | 只监听 `pointerup` 收尾，未处理 `pointercancel` / `lostpointercapture`，也未 `setPointerCapture`；拖动中丢失指针事件时 `dragging` 停在 `true`，拖拽条保持高亮且监听器一直挂在 `window` 上，直到下一次 `pointerup` 恰好发生在窗口内 | `standards/_common.md` 7「资源与内存」（正常、异常、取消、超时四条路径都要释放）；`standards/js-ts.md` 1「资源释放」（监听器注册与注销成对） | 在 `start` 里 `event.currentTarget.setPointerCapture(event.pointerId)`，并把 `pointercancel` 与 `lostpointercapture` 接到同一个 `stop`；两者任一触发都清 `dragging` |
| R-006 | minor | `web/src/styles/shell.css:291` ~ `:293`、`:396` ~ `:405` | 新增视觉值直接写字面量：激活页签指示条 `height: 2px` 与 `border-radius: 2px 2px 0 0`，拖拽条 `width: 3px` / `height: 3px` | `DD-0001` 4.3.7「样式与令牌」取用规则第 5 条（新增视觉值必须先加变量再使用；评审以「组件样式里是否有字面量」为检查项） | 在 `tokens.css` 增 `--rz-w`（拖拽条宽，按 `--ui-zoom` 缩放）与 `--tab-ind-h`（页签指示条高）后引用；圆角用 `var(--r)` 或新增 `--r-xs`。同段 `z-index: 950` 与既有浮层层级应统一到一处令牌，可随本条一并处理 |
| R-007 | minor | `web/src/shell/panels/Panel.tsx:193` ~ `:214` | `DD-0001` 4.3.8 原型映射把面板写成 `PanelHost`、`PanelTabs` 两个实现组件，代码把页签表内联在 `Panel` 里，没有 `PanelTabs` | `DD-0001` 4.3.8「原型映射」 | 二选一，建议前者：① 拆出 `PanelTabs`（页签表 + 页签拖拽起手），`Panel` 只管头部动作、内容与拖拽接收，与映射表一致；② 设计回写把映射改为 `PanelHost`、`Panel`（随 `PU-030` 设计回写批次） |
| R-008 | minor | `web/src/shell/panels/PanelHost.tsx:14` | 本轮新增的公开组件没有 JSDoc 契约；同目录 `Panel`、`PanelResizer`、`PanelViewBody` 都有「职责 + 渲染条件」说明 | `standards/_common.md` 10「注释与文档」（公开接口必须有契约说明）；`standards/js-ts.md` 2 落地 | 补一行 JSDoc：三块面板由同一组件渲染、面板隐藏时不渲染拖拽条、尺寸与归属来自 `usePanelStore` |
| R-009 | minor | `web/src/actions/invoke.ts:71`；`web/src/actions/key.ts:204` ~ `:205` | 对话框标记 `'[role="dialog"]'` 在动作分发与按键路由各写一份；`[data-focus-area="..."]` 的三个选择器与面板组件里的属性字面量也分散在两处。新增面板后 `data-focus-area` 成为跨模块契约，改一处漏一处不会报错 | `standards/_common.md` 4「结构与括号」（相关代码聚在同一模块，不跨文件散落） | 抽 `web/src/shell/focus.ts`（或并入 `actions/key.ts` 导出）集中定义 `DIALOG_SELECTOR`、`PANE_SELECTOR`、`PANEL_SELECTOR`、`TOOLBAR_SELECTOR` 与对应的 `data-focus-area` 取值常量，`invoke.ts` 与 `Panel.tsx` 引用同一份 |
| R-010 | minor | `web/src/actions/key.ts:214`；`web/src/actions/registry.ts:620` ~ `653` | 单值 `panel` 焦点意味着「任意面板聚焦」都会放行 `panel` 作用域；`registry.ts` 里十条 `sftp.*` 全部没有 `enabledWhen`，将来接线的第一条（`PU-023`）就会出现「焦点在连接清单按 `F5`」也命中 `sftp.refresh` | `DD-0001` 4.3.5「焦点归属」作用域判定（面板聚焦要在 `enabled_when` 里用「文件视图激活」这类条件再收窄到具体面板）；`RV-0007` R-001 | 不作为本任务的 blocking：`sftp.*` 当前全部未接线，`isUsable` 因 `isWired` 为假而拒绝。`PU-023` 接线时必须给十条 `sftp.*` 补 `enabledWhen: () => 文件视图可见且激活`，并把这一条写进 `PU-023` 的验收 |
| R-011 | minor | `web/src/stores/panels.test.ts:13` ~ `:152` | 状态层用例缺三类：`hidePanel` 与 `activateView` 没有直接断言（只被间接覆盖）、`moveView` 到同一面板的守卫没有用例、`setSize` 收到非有限值（`NaN`，指针事件缺失时的现实输入）会写出 `NaN` 尺寸而无夹取 | `standards/_common.md` 11「测试与提交」（覆盖正常、边界、异常）；`standards/js-ts.md` 4「测试」 | 补三条：`shouldHidePanelAndKeepViews`、`shouldIgnoreMoveToSamePanel`、`shouldIgnoreNonFiniteSize`（`clampPanelSize` 对 `NaN` 返回当前值或最小值，显式定义后加断言） |
| R-012 | minor | `web/src/actions/key.ts:1` ~ `:9` | 文件本轮的实质改动（`FocusArea` 语义改写、`focusAreaFromProbe`、`SCOPES_NONE`、`toolbar` / `none` 来源）没有登记本任务追溯行，头部仍只写 `TASK-0020`；同批的 `key.test.ts:1` ~ `:2` 已登记 | `standards/_common.md` 3「命名」（代码中的需求追溯标注 `Ref: TASK-xxxx/FR-xxx`） | 头部补 `// Ref: TASK-0023 / FR-035、DD-0001 4.3.5「焦点归属」（RV-0007 R-001）` |
| R-013 | minor | `web/src/shell/connections/ConnectionsPanel.tsx:51` ~ `:61` | 存量问题：`listen('conn:changed')` 返回的 Promise 只在 `.then` 里注销，没有 `.catch`；宿主事件注册失败会成为未处理拒绝，且无任何提示。该行本轮未改动，属 `TASK-0005` 遗留 | `standards/js-ts.md` 1「Promise 不得悬空」（每个 Promise 要么 `await`，要么显式 `catch`） | 改为 `void listen(...).then(dispose).catch(...)`，失败时走 `useToastStore` 提示一次；登记到下一次触及该文件的单元（`PU-019` 改连接清单视图时一并处理） |

## 4 规范执行情况

| 规范章节 | 结果 | 关联问题 |
| --- | --- | --- |
| 语言「不可让渡的硬约束」（逐条） | 有问题 | 逐条复核：`tsc --noEmit` 0 error，`strict` 与 `noImplicitAny`、`strictNullChecks`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes` 全开（`web/tsconfig.json`）；评审范围内无 `any` / `as any` / `@ts-ignore` / `var` / `==`；拖拽载荷经 `isViewId` 运行时收窄（`Panel.tsx:175`、`panels.ts:121` ~ `:133`），未经校验的 DOM 值没有直投内部类型；`window` 上的 `pointermove` / `pointerup` / `pointerdown` / `keydown` 监听全部在 effect 返回函数里成对注销；`usePanelStore` 对外只暴露受控动作，快照类型为 `Readonly<Record<PanelId, PanelState>>` 与 `readonly ViewId[]`。唯一不符是存量的一处悬空 Promise，见 R-013 |
| 设计与依赖 | 有问题 | 切片不反向依赖动作注册表或组件（`panels.ts` 只依赖 zustand），依赖方向单向；夹取、自动隐藏、激活项接替都写成小函数而非给调用点堆分支。两处双实现：头部菜单绕开注册表动作（R-002）、页签表未按映射表拆出（R-007） |
| 依赖注入与共享状态 | 通过 | 面板状态是 `API-111` 明确登记的运行期切片，模块级只创建一次 store，读写都走显式动作，未新增隐式单例；`reset` 恢复出厂快照，`homes` 与 `DEFAULT_HOMES` 冻结，`moveView` 复制而非原地改写 |
| 结构与括号 / 命名 | 有问题 | 大括号齐备、K&R 由 Prettier 保证；命名一致（`camelCase` 变量与函数、`UPPER_SNAKE` 常量、`PascalCase` 组件、`shouldXxxWhenYyy` 用例）。追溯缺一处，见 R-012 |
| 常量与魔法值 | 有问题 | 状态层与组件层无裸字面量表达业务语义：尺寸上下限、视图与面板标识、拖拽 MIME、面板标题键都常量化；`PANEL_IDS` / `VIEW_IDS` 与联合字面量类型同源。样式层新增了视觉字面量，见 R-006 |
| 错误处理 | 有问题 | `assertNever` 对面板标识做了穷尽检查，`invokeAction` 的「无处理器 / 目标缺失返回 `false`」契约清晰，未见空 catch 或吞错。空面板切换返回假成功，见 R-004 |
| 资源与内存 | 有问题 | 面板头部菜单的 `pointerdown` / `keydown` 监听在 `menuOpen` 变化时成对注销；非激活视图用 CSS 隐藏而非卸载，符合 4.3.5「保留视图内部运行期状态」。尺寸拖拽缺取消路径收尾，见 R-005 |
| 确定性与并发 | 通过 | 面板遍历按 `PANEL_IDS` 固定顺序，视图顺序沿用数组顺序，未依赖对象键顺序；无定时器、无时钟、无随机数参与判定；所有状态变更都是同步 `set`，无跨任务共享可变状态 |
| 安全 | 通过 | 无硬编码密钥或内网地址；拖拽数据来自 DOM 但先 `isViewId` 收窄；视图标题、面板名、占位文案全部走 `t()` 与 React 文本节点，无拼接 HTML、无 `dangerouslySetInnerHTML`、无 `eval` / `new Function` |
| 测试与提交（含静态检查） | 有问题 | 已复核：`npx tsc --noEmit` 0 error；评审范围内 `npx eslint` 0 error；`npx vitest run src/stores/panels.test.ts src/actions/invoke.test.ts src/actions/key.test.ts` 3 个文件 74 条通过（面板 15、动作分发 26、按键 33）。用例不依赖时钟、网络与执行顺序，每个 `describe` 前重置三个切片。缺口见 R-011，交互用例缺位见第 4 条判定；提交 `fdef571` 的文件清单与任务卡范围一致，未夹带范围外改动 |

## 5 已登记偏离与待确认项判定

| 序 | 偏离 / 待确认项 | 判定 | 理由与条件 |
| --- | --- | --- | --- |
| 1 | 本单元只实现连接清单视图内容，`sessions` / `files` / `sendlog` / `transfers` / `notices` 显示空态，内容由 `PU-019` 接入 | 接受 | `task.md` 范围边界把「六视图的具体内容」明确划给 `PU-019`，与 `PL-0001` 中 `PU-019` 的产物路径 `web/src/shell/panels/views/**` 对得上；`FR-035` 只要求面板「以 tab 承载一个或多个视图」，空态不影响视图归属、迁移与自动隐藏的验收。条件：`PU-019` 只增 `PanelViewBody` 的分支与视图组件，不改面板容器契约；`panel.placeholder` 文案届时删除 |
| 2 | `FocusArea` 运行期返回单值 `panel`，不是 `DD-0001` 4.3.5 枚举的 `panel:left` / `panel:right` / `panel:bottom`；按 `RV-0007` R-001 修复建议实现 | 有条件接受 | ① `RV-0007` R-001 的修复建议原文就是「命中 `[data-focus-area="panel"]` 返回 `panel`」，本轮按该建议执行；② `DD-0001` 4.3.5「焦点归属」作用域判定同样要求「面板聚焦要求焦点是任意 `panel:*`，并在 `enabled_when` 里用条件再收窄到具体面板」，因此单值加条件收窄与设计表在语义上等价；③ 但设计表的字面枚举与实现不一致，属设计回写事项。条件一：`PU-030` 设计回写批次把 4.3.5 的 `focus` 枚举改为 `pane` / `panel` / `toolbar` / `dialog` / `none`，并写明「具体面板由 `enabled_when` 收窄」；条件二：R-010 的 `enabledWhen` 约束必须在 `PU-023` 接线 `sftp.*` 前落地，否则单值会放大越权面。若 OWNER 坚持按三值枚举实现，成本集中在一个纯函数与四张作用域表，需在 `PU-019` 前回退 |
| 3 | toolbar 的 DOM 标记与运行期来源随 `PU-021` 落地，本单元只预留判定分支 | 接受 | 工具栏尚不存在，`SCOPES_TOOLBAR`（`key.ts:217`）与 `focusAreaFromProbe` 的 `toolbar` 分支已就位，`TOOLBAR_SELECTOR` 无匹配节点时自然落到 `none`，不会误判为面板；`FR-038` 的工具栏条款本就归 `PU-021`。条件：`PU-021` 必须给两条工具栏的外壳加 `data-focus-area="toolbar"`，并把「焦点在工具栏内时窗口作用域仍可用、面板作用域不生效」写进它的验收（`key.test.ts:416` ~ `:424` 已固化该口径，届时只需补 DOM 取值用例） |
| 4 | `TP-037` 的拖拽与尺寸交互只有状态层用例，无组件级交互用例（仓库缺 jsdom 与 testing-library） | 有条件接受 | 状态层已覆盖 `TP-037` 的可判定部分：迁移不重复、清空后自动隐藏、宽高夹取的四个边界（`panels.test.ts:40` ~ `:151`）。缺的是「指针位置折算尺寸」与「拖拽落点」两段，这需要 DOM 与指针事件，属既有基建缺口（`RV-0008` R-001 已登记，`PL-0001` 遗留台账「命令面板交互用例缺失」同源）。条件一：把本单元的拖拽与尺寸交互并入同一交互测试基建任务并登记台账；条件二：`G4` 确认前由 `OWNER` 真机走查四项（迁移一次、清空底部两个视图、左右各拖到 150 与 900、重启一次），按 `RV-0007` R-005 的先例把结果写入 `work-log.md` 后本文件方可升 1.0 |
| 5 | 真机走查（拖拽落点、尺寸跟手、重启回出厂、九条动作的菜单与快捷键入口）待 `OWNER` 补记 | 有条件接受 | 这四项是 `TP-037`、`TP-062` 与 `FR-035` 验收的运行时路径，代码侧只能证明状态正确，无法证明指针折算结果与应用重建后的表现。条件：回执四项结果写入 `work-log.md` 并附「左侧停在 264、拖到极值停在 200 与 600，底部停在 120 与 600」的实际数值；回执前不得执行 `plan-edit.py finish` 或归档任务 |
| 6 | 评审核出的需求与设计冲突：`FR-035` 正文写「左右面板宽度与底部面板高度可拖拽调整并持久化」，验收例写「执行把文件视图移到右侧面板并重启，应保持右侧显示文件」；`DD-0001` 4.3.5 写「只按运行期记忆，不落盘」、8.3 `NV-003` 写「不实现布局与会话状态持久化」、`TP-062` 写「重启后回到出厂归属与尺寸，不保留上次迁移」 | 接受实现，要求回写需求 | 实现按已确认的 `DD-0001` 与 `TP-062` 执行（`createDefaultPanels` 为唯一出厂源，无任何落盘路径），与 `NV-003` 一致，因此不判 blocking；但 `FR-035` 的文字与其验收例仍与 `NV-003` 直接矛盾，按现状该条需求永远无法通过验收。条件：下一次需求修订把 `FR-035` 的「并持久化」改为「并在本次运行内记忆」，验收例的「重启后保持」改为「重启后回到出厂归属与尺寸」，与 `NV-003`、`TP-062` 统一；本次评审不因此退回 |

## 6 结论

- 结论：通过（`G4` 可确认，blocking 0）。
- blocking 问题数：0。
- minor 问题数：13（R-001 ~ R-013）。
- 遗留项处理：R-003、R-004、R-005、R-008、R-012 在本次改动文件内且成本低，建议本轮直接整改；R-001、R-007 两者互相牵连（页签右键与 `PanelTabs` 拆分），建议同批处理，或登记到 `PU-019` 并在其验收里带上 `FR-038` 的面板页签项；R-002、R-009 建议随 `PU-019` 或 `PU-030` 收敛；R-006 随 `PU-026`（主题与缩放）统一令牌；R-010 的 `enabledWhen` 约束必须写进 `PU-023` 验收；R-011 的三条补测与交互用例基建同批；R-013 是存量，下一次触及 `ConnectionsPanel` 时修。第 5 条真机走查回执写入 `work-log.md` 后本文件升 1.0，回执前不执行关单与归档。
- 请 `OWNER` 确认的一句话：三面板容器、视图迁移与自动隐藏、九条 `view.layout-*` / `view.show-*` 接线、焦点归属收口都符合 `FR-035` 与 `DD-0001` 4.3.5，状态层 15 条与动作层 6 条用例通过、`tsc` 与 `eslint` 0 error，四项已知偏离我都接受（条件是 `PU-023` 接线 `sftp.*` 时必须把面板作用域收窄到「文件视图激活」、`PU-021` 必须给工具栏打 `data-focus-area="toolbar"`），13 条 minor 按批次登记，因此可以确认 `G4`；另请一并批准把 `FR-035` 的「持久化」措辞改回「本次运行内记忆」，它与 `NV-003` 与 `TP-062` 直接冲突。

## 7 变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 1.0 | 2026-12-01 | OWNER 真机复验通过（迁移、尺寸限制、面板底色、三枚布局按钮、关闭最后视图保留空面板并从 ⋯ 加回），确认 G4；结论维持通过，blocking 0、minor 13 分批登记 | task-coordinator |
| 0.1 | 2026-11-30 | 初稿（基于模板 v1.0）：门禁与追溯前置检查、13 条 minor、六项偏离判定、结论通过 | OWNER |

## 8 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：门禁与追溯前置检查、问题分级、规范执行表（先语言硬约束、后通用各节）、结论二选一 |
