---
template_version: 1.0
doc_id: RV-0005
doc_type: review
stage: S4
status: confirmed
stakeholder: OWNER
related_tasks: ["TASK-0018"]
reviewed_scope:
  [
    "web/src/actions/registry.ts",
    "web/src/actions/menu.ts",
    "web/src/actions/context.ts",
    "web/src/actions/invoke.ts",
    "web/src/actions/registry.test.ts",
    "web/src/actions/menu.test.ts",
    "web/src/actions/context.test.ts",
    "web/src/actions/invoke.test.ts",
    "web/src/stores/ui.ts",
    "web/src/shell/MenuBar.tsx",
    "web/src/shell/menu/menu.ts",
    "web/src/shell/menu/ContextMenu.tsx",
    "web/src/shell/menu/menu.test.ts",
    "web/src/shell/terminal/controllers.ts",
    "web/src/shell/terminal/TerminalView.tsx",
    "web/src/shell/layout/TabStrip.tsx",
    "web/src/shell/connections/ConnectionsPanel.tsx",
    "web/src/styles/shell.css",
    "web/src/locales/zh-CN.json",
  ]
based_on: ["REQ-0001", "DD-0001", "PL-0001"]
reviewer: "code-reviewer"
version: 0.3
updated: 2026-11-27
---

# 代码评审：S6 动作面：菜单栏渲染与四类右键菜单同源（FR-034、FR-038）

本评审在独立会话中进行，未读 `TASK-0018/work-log.md`，只依据 `task.md`、`handoff-context.md`、已确认需求与设计、代码与测试。

## 1 评审范围

| 类型 | 路径 / 模块 | 说明 |
| --- | --- | --- |
| 源码 | `web/src/actions/registry.ts` | 72 条动作声明、`contexts` 右键归属、声明级校验 |
| 源码 | `web/src/actions/menu.ts` | 六个一级菜单与二级子菜单模型、组合键显示折算 |
| 源码 | `web/src/actions/context.ts` | 标签、分屏、连接、终端四类右键模型 |
| 源码 | `web/src/actions/invoke.ts` | 动作分发表与目标解析 |
| 源码 | `web/src/stores/ui.ts` | 连接编辑器、分组对话框、标签重命名态 |
| 源码 | `web/src/shell/MenuBar.tsx` | 菜单栏渲染、二级浮层、勾选与置灰 |
| 源码 | `web/src/shell/menu/menu.ts`、`ContextMenu.tsx` | 全局唯一右键菜单宿主与动作分发 |
| 源码 | `web/src/shell/terminal/controllers.ts`、`TerminalView.tsx` | 终端动作入口登记与终端右键 |
| 源码 | `web/src/shell/layout/TabStrip.tsx` | 标签右键与分屏右键 |
| 源码 | `web/src/shell/connections/ConnectionsPanel.tsx` | 连接与分组右键 |
| 源码 | `web/src/styles/shell.css` | 菜单段（`.menubar*`、`.menu-*`）与右键段（`.ctx-*`） |
| 源码 | `web/src/locales/zh-CN.json` | 80 条 `action.*` 与 8 条 `menu.sub.*` 文案键 |
| 测试 | `web/src/actions/*.test.ts`、`web/src/shell/menu/menu.test.ts` | 注册表、菜单模型、四类右键模型、分发 |

未覆盖范围：

- 宿主层 `crates/app/capabilities/default.json`（窗口 `close` 权限）只核对权限行存在，未做真机重启验证。
- 命令面板与快捷键两类入口（PU-017、PU-014）尚未落地，四类入口只验证了菜单栏与右键两类。
- 文件列表、面板页签、工具栏右键属 S7、S8，不在本次范围。
- 无 jsdom / testing-library，本仓库没有组件级交互用例，菜单与右键的点击行为只做了模型层验证。

本次实测（`web/` 下）：`tsc --noEmit` 退出码 0；`eslint .` 退出码 0；`vitest run` 19 个文件 215 条用例全绿；
`npm run build` 通过，`check:size` 合计 102.3KB gzip（预算 500KB）。

## 2 门禁与追溯检查

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| G1 需求已确认 | 是 | `REQ-0001` v1.11 `status: confirmed`，`confirmed_by: OWNER`，2026-11-25 |
| G2 设计已确认 | 是 | `DD-0001` v1.5 `status: confirmed`，`confirmed_by: OWNER`，2026-11-25 |
| 代码标注 `Ref: TASK-xxxx/FR-xxx` | 是 | `context.ts`、`invoke.ts`、`ui.ts`、`controllers.ts`、`MenuBar.tsx`、`TabStrip.tsx`、`ConnectionsPanel.tsx`、`TerminalView.tsx`、`menu/menu.ts`、`ContextMenu.tsx` 均带；`registry.ts` 只标 TASK-0017，见 R-007 |
| 引用的需求 ID 真实存在 | 是 | FR-034、FR-038 均在 `REQ-0001` 已确认条目内，验收场景与 `task.md` 一致 |
| 实现与实现设计的接口契约一致 | 是 | 动作标识、标题键 `action.<动作 ID>`、作用域、默认键位、启用条件逐条对照 4.3.4 动作表一致；六个一级菜单与 `MENU_ORDER` 对照 4.2.2 一致 |

## 3 已登记事项判定

| 事项 | 登记位置 | 判定 | 说明 |
| --- | --- | --- | --- |
| 未接线动作（主题、缩放、命令面板、设置、隧道、文件传输、新窗口、快速连接、移动到分组）置灰不隐藏 | `task.md` 验收标准；`PL-0001` 遗留台账 | 行为接受，台账需补 | 代码侧由 `available = enabled && isActionWired` 统一折算，渲染层 `disabled` 而非过滤，符合「置灰不隐藏」；台账只列 20 余条，实际 44 条，见 R-006 |
| 标签右键标题统一取 `action.*`，与 4.3.2「向左分屏并复制此会话」措辞不同 | 交接摘要；`PL-0001` 遗留台账 | 接受 | 4.3.4 规定标题键统一为 `action.<动作 ID>`，4.3.2 的措辞不是标题键定义；已在台账登记并挂 PU-030 回写 |
| 连接清单右键不再提供「新建连接」 | 交接摘要；`PL-0001` 遗留台账「已接受」 | 接受 | 4.3.4 动作表把 `conn.new` 归文件菜单；面板头部与底部按钮保留入口，与 `connections.emptyHint` 的空状态入口不冲突 |
| 分屏右键挂在标签条空白区 | 交接摘要；`PL-0001` 遗留台账 | 接受 | 设计只规定「分屏右键」这一入口类别，未规定触发位置；已登记 PU-030 回写 |
| 终端粘贴仍为单行直写，多行确认随 PU-007 | 交接摘要；`PL-0001` 待开始表 | 接受 | FR-046 的多行确认未变，PU-007 已在计划内承接；`term.paste` 的启用条件按 4.3.4 取会话 `ready` |
| 文件菜单「退出」依赖窗口 `close` 权限，需重启桌面端验证 | 交接摘要「评审提示词」 | 记录，未验证 | `capabilities/default.json` 已含 `core:window:allow-close`；失败路径会转成提示而非静默，本轮未做真机重启 |

## 4 问题清单

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| R-001 | blocking | `web/src/actions/context.ts:66-99`、`161-179`；`web/src/actions/registry.ts:69-70`、`470-503` | 右键成员有两份定义且互相矛盾：注册表的 `contexts` 字段自述为「出现在哪些右键菜单里」，但 `context.ts` 用 `TAB_ORDER`、`SPLIT_ORDER`、`TERMINAL_ORDER`、`CONNECTION_ORDER`、`GROUP_ORDER` 五个数组自行决定成员，`contexts` 除重复归属校验外无人读取。标签菜单里出现了 `split.left`、`split.right`、`split.up`、`split.down`，而这四条在注册表里只声明 `contexts: ['split']`。结果是「某动作属于哪些右键菜单」在同一份代码里有两个互相矛盾的答案，且没有用例或校验守护 | `task.md` 验收标准「条目动作标识与菜单栏取自同一注册表，不新增第二份条目表」；`DD-0001` 4.3.4「下表是动作清单的唯一来源」与「右键菜单按目标类型生成——条目同样引用动作标识」；`standards/_common.md`「设计与依赖」开闭条款（新增右键成员要同时改两处） | ①`split.left`、`split.right`、`split.up`、`split.down` 的 `contexts` 补 `tab`（4.3.2 的标签右键确实含四向分屏）；②`context.ts` 的数组只保留顺序语义，成员从 `ACTION_DESCRIPTORS` 的 `contexts` 过滤后再按数组排序，或在 `context.test.ts` 增加断言：每个 `build*ContextModel` 的动作标识集合与「声明该 target 的动作集合」完全相等，缺项与多项都失败；③启动期校验补一条：`contexts` 非空的动作必须能在对应右键菜单里出现 |
| R-002 | minor | `web/src/actions/context.ts:45-46`、`176`、`215-220` | 三处无用或重复定义：`TabContextFacts.canCloseGroup` 与 `'split.close': facts.canCloseGroup` 覆盖项在标签菜单里没有对应条目（标签菜单不含关闭分屏），是死配置；`buildConnectionContextModel` 用 `let order = GROUP_ORDER` 再改值，并把 `GROUP_ORDER[0] ?? 'conn.new-group'` 的字面量重复写了一遍 | `DD-0001` 4.3.2「标签右键菜单」（条目集合不含关闭分屏）；`standards/_common.md`「常量与魔法值」（同一业务字面量不得散落）、「结构与括号」（早返回 / 卫语句优先，减少可变中间量） | 删除 `TabContextFacts.canCloseGroup` 与 `'split.close'` 覆盖项；把根位置顺序提成常量 `ROOT_ORDER`（或在 `GROUP_ORDER` 之上用 `filter` 派生），`order` 改为按 `kind` 的 `switch` 一次赋值，不用 `let` 重赋值 |
| R-003 | minor | `web/src/actions/registry.ts:564-575`、`646-737` | `sftp.rename`、`sftp.delete`、`sftp.chmod`、`sftp.chown` 既无菜单位置、`contexts` 也为空，当前既不出现在菜单栏也不出现在任何右键菜单，属「已声明但完全不可达」；`validateRegistry` 只校验「每个动作域至少落在一个一级菜单」，不校验「每条动作至少有一个入口」 | `REQ-0001` FR-038「动作通过菜单栏、右键菜单、命令面板、快捷键四类入口触达」；`DD-0001` 4.3.4 动作表（四条标注为「文件右键」，S8 落地） | `validateRegistry` 增加「`menu` 为 `null` 且 `contexts` 为空即报错」的规则；S8 前这四条要么临时给 `sftp` 右键占位归属，要么在台账明确「S8 前不可达」 |
| R-004 | minor | `web/src/shell/connections/ConnectionsPanel.tsx:173-178` | 面板根 `section` 的 `onContextMenu` 一律打开连接清单根菜单，搜索输入框与滚动区也被接管：右键搜索框不再出现输入框原生菜单，粘贴只能靠键盘 | `REQ-0001` FR-038「连接节点各自提供右键菜单」；`DD-0001` 4.3.4 动作表（`conn.*` 的目标是连接与分组，不含搜索框） | 根层右键只在 `event.target` 命中树容器（如 `.tree` 空白区）时打开菜单；搜索框与工具栏区域直接返回，不 `preventDefault` |
| R-005 | minor | `web/src/actions/invoke.test.ts:21-58` | 分发表 28 个处理器只覆盖约 7 条路径：`split.*`、`split.close`、`split.next-focus`、`split.prev-focus`、`split.equalize`、`session.next-tab`、`session.prev-tab`、`session.close-other-tabs`、`session.reconnect`、`term` 成功路径均无用例，只有一条「无控制器返回 false」的异常路径，正常与边界路径缺失 | `standards/_common.md`「测试与提交」（正常 / 边界 / 异常三条路径）；`standards/js-ts.md`「测试」 | 补用例：切分四向与 `split.close` 走 `useLayoutStore.setState` 造树后断言调用结果与树变化；`stepTab` 覆盖空分屏、单标签、首尾回绕；`close-other-tabs` 覆盖只保留目标标签 |
| R-006 | minor | `docs/04-implementation-plan.md:164` | 遗留台账写「共 20 余条动作置灰不隐藏」，按 `HANDLERS` 实测为 44 条（72 条中已接线 28 条），且 `help.keys`、`help.about`、`app.export-diagnostics` 三条没有登记承接单元；视图菜单的「面板视图 / 工具栏 / 布局」12 条与「新建标签」也未点名，只落在「20 余条」的概括里；4.3.4 规定的视图「终端主题」子菜单当前不存在，同样未登记 | `task.md` 验收标准「给定未接线动作，菜单项置灰且不隐藏，承接切片登记在实现计划的遗留台账」 | 台账改为实数并点名分组：面板视图与工具栏（S7）、布局三向（S7）、编码（另开任务）、快捷键一览与关于、诊断包（补承接单元，建议 S9）；视图「终端主题」子菜单缺失随 `themes.json` 落地登记（PU-026） |
| R-007 | minor | `web/src/actions/registry.ts:1-2` | 文件头 `Ref` 仍只有 `TASK-0017 / FR-034、FR-038`，本任务在本文件新增的 `contexts` 字段、`term.copy` 启用条件与「退出」顺序调整没有任务标注 | `standards/_common.md`「命名」（代码中的需求追溯标注 `Ref: TASK-xxxx/FR-xxx`） | 追加 `Ref: TASK-0018 / FR-038` |
| R-008 | minor | `web/src/shell/terminal/TerminalView.tsx:194` | 注释仍写「动作注册表在 S6 落地，这里先直接识别查找组合」，S6 已落地，注释与实现现状不符，会误导后续把 `Ctrl+Shift+F` 直接识别当成待补项 | `standards/_common.md`「注释与文档」（注释必须与实现一致，解释 why） | 改为说明现状：较快键解析（PU-014）未落地，查找组合在此临时直判，PU-014 落地后迁到解析器 |

## 5 规范执行情况

| 规范章节 | 结果 | 关联问题 |
| --- | --- | --- |
| 语言「不可让渡的硬约束」（逐条） | 通过 | `tsconfig.json` 四项严格开关齐全；本批文件无 `any`、`@ts-ignore`、`as unknown as`；无 `var` 与 `==`；Promise 均 `await`、`void ...catch` 或显式错误回调；`ContextMenu`、`MenuBar`、`TerminalView` 的监听器与订阅成对注销；模块级状态只有 `CONTROLLERS` 与 `DESCRIPTORS_BY_ID` 两个只读登记表，未导出可变对象 |
| 设计与依赖 | 有问题 | R-001 |
| 依赖注入与共享状态 | 通过 | 注册表与模型以只读数组 / 只读接口导出；终端控制器藏在模块内，只暴露登记、查询与注销；「要打开什么」的意图放 `ui` 切片而非组件局部状态，符合 4.3.1 状态切片 |
| 结构与括号 / 命名 | 通过 | 语句体均带大括号，K&R 由 Prettier 统一；组件文件沿用仓库既有 PascalCase 约定（与 `TabStrip.tsx`、`StatusBar.tsx` 一致），未在本任务扩大偏离 |
| 常量与魔法值 | 有问题 | R-002（`'conn.new-group'` 字面量重复） |
| 错误处理 | 通过 | `closeWindow` 的同步与异步失败都转 toast，不静默；连接复制与删除失败转 toast；删除类动作先取名称再走 `confirmThen`，错误回调齐全；无空 `catch` 新增 |
| 资源与内存 | 通过 | `registerTerminalController` 返回注销函数并在 effect 清理中调用；`ContextMenu` / `MenuBar` 的 6 个与 3 个监听器成对移除；终端重建时旧 `bundle` 与 disposables 全部释放 |
| 确定性与并发 | 通过 | 菜单与右键顺序由显式数组和 `MENU_ORDER` 决定，不依赖对象键序；`buildMenuModel` 每次打开读一次状态，不做常驻订阅 |
| 安全 | 通过 | 无硬编码密钥与内网地址；菜单文案全部走 `action.*` / `menu.*` 文案键；无 `eval`、无 HTML 拼接 |
| 测试与提交（含静态检查） | 有问题 | R-005；`tsc --noEmit`、`eslint .`、215 条用例、`check:size` 102.3KB 已实测通过，非关闭告警所得 |

## 6 结论

- 结论：存在 blocking 问题，退回 S3。
- blocking 问题数：1（R-001）。
- minor 问题数：7（R-002 至 R-008）。
- 遗留项处理：R-002、R-003、R-004、R-005、R-007、R-008 在退回整改时一并处理；R-006 属 `PL-0001` 台账维护，与代码整改同批提交，不单独开任务。
- 给 OWNER 的一句话结论（供 G4 确认）：「TASK-0018 的六个一级菜单与标签、分屏、连接、终端四类右键已由动作注册表生成，未接线动作置灰不隐藏；但标签右键的成员另存了一份列表，与注册表的 `contexts` 声明互相矛盾，需按 R-001 把右键归属收敛到注册表一处后再复评。」

## 7 变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 0.1 | 2026-11-26 | 初稿（基于模板 v1.0）：blocking 1 条、minor 7 条，结论退回 S3 | code-reviewer |
| 0.2 | 2026-11-27 | 追加复核记录：R-001 至 R-008 全部关闭，blocking 0，结论改为通过 | code-reviewer |
| 0.3 | 2026-11-27 | OWNER 确认 G4 通过，状态置 `confirmed` | task-coordinator |

## 8 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：门禁与追溯前置检查、问题分级、规范执行表（先语言硬约束、后通用各节）、结论二选一 |

## 9 复核记录（2026-11-27，`RV-0005` 复评）

本次复核在新会话中进行，未读 `TASK-0018/work-log.md`；只依据 `task.md`、`handoff-context.md`、上文的原问题条目、已确认需求与设计、整改后的代码与测试。原问题条目不改写，逐条记「关闭 / 未关闭」。

### 9.1 复核方式与实测

| 项 | 结果与证据 |
| --- | --- |
| 门禁 | `REQ-0001`、`DD-0001` 仍为 `confirmed`（OWNER / 2026-11-25），与初评一致 |
| 类型检查（`web/`） | `npx tsc --noEmit` 退出码 0 |
| Lint（`web/`） | `npx eslint .` 退出码 0 |
| 单元用例（`web/`） | `npx vitest run` 19 个文件 232 条全绿（初评时 215 条，本次新增 17 条） |
| 评审视角 | 只读需求、设计、任务卡、代码与测试；未采信交接摘要的自述结论，逐条回源码核对 |

### R-001 复核（原 blocking）

| 检查点 | 结果 | 证据 |
| --- | --- | --- |
| 成员来源只有注册表 `contexts` | 是 | `context.ts` 的 `membersOf` 以 `ACTION_DESCRIPTORS.filter((descriptor) => descriptor.contexts.includes(target))` 取成员；`TAB_ORDER`、`SPLIT_ORDER`、`TERMINAL_ORDER`、`CONNECTION_ORDER`、`GROUP_ORDER` 只经 `rankIn` 参与排序，不再决定谁出现 |
| 顺序表缺项时的行为 | 符合 | `membersOf` 先过滤再排序，`rankIn` 对不在表内的成员返回 `order.length`，缺项保留注册表声明次序，不会被顺序表静默丢弃 |
| 四向分屏归属 | 已补 | `registry.ts` 中 `split.left`、`split.right`、`split.up`、`split.down` 均为 `contexts: ['tab', 'split']`，标签右键可见；`split.close` 仍只属 `split` |
| 五类目标集合相等断言 | 是 | `context.test.ts` 的「右键成员与注册表一致」用例逐类比较 `sorted(idsOf(model))` 与 `sorted(declaredIn(target))`，覆盖 `tab`、`split`、`connection`、`group`、`terminal`；`toEqual` 双向比对，缺项与多项都会失败 |
| 启动期入口校验 | 已补 | `validateRegistry` 增加 `menu === null && contexts.length === 0` 即报「动作没有任何入口」，并有 `registry.test.ts` 用例守护；`contexts` 重复归属另有校验用例 |
| 呈现次序 | 未被整改破坏 | 标签、分屏、连接行、分组行、终端五类的次序断言仍与 `DD-0001` 4.3.2、4.3.4 一致，集合用例与次序用例同时通过 |

判定：**关闭**。右键成员已收敛为注册表 `contexts` 一处，`context.ts` 退回纯排序职责，原「两份互相矛盾的成员定义」不再存在。

### R-002 至 R-008 复核

| ID | 原级别 | 判定 | 证据 |
| --- | --- | --- | --- |
| R-002 | minor | 关闭 | `TabContextFacts` 已无 `canCloseGroup`，标签菜单不再有 `'split.close'` 覆盖项；`buildConnectionContextModel` 直接一次返回，无 `let order` 重赋值；`GROUP_ORDER` 单处声明，`'conn.new-group'` 字面量不再重复 |
| R-003 | minor | 关闭 | `sftp.rename`、`sftp.delete`、`sftp.chmod`、`sftp.chown` 均声明 `contexts: ['file']`，与 `sftp.upload` 等三条一致；`validateRegistry` 的「至少一个入口」规则与用例已落地；渲染随 S8 已登记在实现计划台账 |
| R-004 | minor | 关闭 | `ConnectionsPanel.tsx` 的根层 `onContextMenu` 只挂在 `div.tree`；`panel-search` 输入框在树容器之外，恢复原生文本菜单；连接行与分组行各自的菜单仍在 `showMenu` 中 `preventDefault` + `stopPropagation`，不会冒泡成根菜单 |
| R-005 | minor | 关闭 | `invoke.test.ts` 扩到 20 条：分屏切分与关闭、焦点前后切换、均分、标签前后切换与空分屏、关闭其他标签、重连、终端五类动作的转发、连接编辑器与分组对话框、无 Tauri 窗口 API 时的退出与关窗；初评点名的空分屏、单标签、只保留目标标签三类边界均有对应用例 |
| R-006 | minor | 关闭 | `PL-0001` 台账改为实数 44 条（72 条中 28 条已接线）并按承接单元点名：面板视图与工具栏、布局三向、编码、快捷键一览与关于、诊断包均有着落；另补「终端主题子菜单缺失」与「文件右键已声明未渲染」两行 |
| R-007 | minor | 关闭 | `registry.ts` 文件头已追加 `Ref: TASK-0018 / FR-038`（`contexts` 归属、`term.copy` 启用条件、退出顺序），与 `TASK-0017` 的原标注并存 |
| R-008 | minor | 关闭 | `TerminalView.tsx` 注释改为「组合键解析器尚未落地（PU-014），查找与复制在这里临时直判；解析器落地后应迁到注册表默认键位」，与实现现状一致，不再写成 S6 待补项 |

### 9.4 复核观察（不影响结论，不新增问题条目）

- `split.up`、`split.down` 没有独立用例，但与 `split.left`、`split.right` 共用 `splitAround`，差异只在方向入参；集合用例已覆盖四条同时出现在标签与分屏菜单。
- 菜单栏与右键的实际点击行为仍无组件级用例（仓库缺 jsdom 与 testing-library），沿用初评「未覆盖范围」的登记，后续由测试基建任务承接。
- 本轮未做桌面端真机重启，「退出」仍按权限行存在与失败提示路径静态判定，真机验证留给 OWNER 试用。

### 9.5 复核结论

- 结论：**通过**。
- blocking 问题数：0。
- 新增 minor 问题数：0（R-002 至 R-008 全部关闭）。
- 遗留项处理：台账类遗留（44 条未接线、文件右键渲染、终端主题子菜单）已按承接单元登记，随对应切片验收，不阻塞 G4。
- 给 OWNER 的一句话结论（供 G4 确认）：「TASK-0018 的六个一级菜单与标签、分屏、连接行、分组行、终端五类右键已全部由动作注册表生成，右键成员只由注册表的 `contexts` 一处声明、并由五类集合相等用例守护，未接线动作置灰不隐藏；无 blocking 问题，G4 请确认通过。」
