---
template_version: 1.0
doc_id: RV-0014
doc_type: review
stage: S4
status: draft
stakeholder: OWNER
related_tasks: ["TASK-0028"]
reviewed_scope:
  - web/src/stores/panels.ts
  - web/src/stores/panels.test.ts
  - web/src/actions/registry.ts
  - web/src/actions/invoke.ts
  - web/src/shell/ToolbarHost.tsx
  - web/src/shell/SendBar.tsx
  - web/src/shell/QuickBar.tsx
  - web/src/shell/Shell.tsx
  - web/src/styles/tokens.css
  - web/src/styles/shell.css
  - web/src/locales/zh-CN.json
based_on: ["REQ-0001", "DD-0001", "PL-0001"]
reviewer: code-reviewer
version: 0.2
updated: 2026-12-02
---

# 代码评审：S7 工具栏容器与状态栏（PU-021）

## 1 评审范围

本次评审对象是与 `TASK-0027` 共用的同一变更集：`7b5a6cd`（工具栏最小挂载，PU-020 交付）、`caba929`（工具栏容器与五个动作接线，PU-021 主体）、`d9ef359`（发送框最小高度复位）、`396ffe5`（真机复验留痕）。两个任务从未分别评审，因此按同一变更集一次走查、结论分写：本文件对 `PU-021` 的交付物下结论，发送记录与批量发送的语义归 `RV-0013`。

| 类型 | 路径 / 模块 | 说明 |
| --- | --- | --- |
| 源码（状态） | `web/src/stores/panels.ts:41` ~ `:60`、`:148` ~ `:197`、`:314` ~ `:341`、`:415` ~ `:423` | `ToolbarState`（显隐、顺序、停靠、锁定）、出厂默认（底部 / 锁定 / 发送在上）、`isToolbarId` 运行时收窄、`reorderToolbars` 纯函数、四个写操作与 `reset` |
| 源码（动作） | `web/src/actions/registry.ts:171` ~ `:190`、`:509` ~ `:546` | 五条 `view.toolbar-*` / `view.dock-*` 的菜单归属（视图 › 工具栏）、勾选态与启用条件（至少一条可见） |
| 源码（动作分发） | `web/src/actions/invoke.ts:471` ~ `:505` | 五个处理器：显示切换、锁定切换、停靠顶 / 底；无参数化上下文 |
| 源码（容器） | `web/src/shell/ToolbarHost.tsx:19`、`:32` ~ `:67`、`:74` ~ `:134` | 行标题与拖拽把手、整块右键菜单（显示勾选 / 锁定 / 停靠）、拖拽换序（MIME 白名单 + `isToolbarId` 收窄）、两行全隐藏时不渲染、停靠边样式 |
| 源码（挂载） | `web/src/shell/Shell.tsx:46`、`:113` ~ `:121` | 按 `toolbar.dock` 把工具栏插在菜单栏下方或状态栏上方 |
| 源码（发送框） | `web/src/shell/SendBar.tsx:100` ~ `:150` | 28px 行内的紧凑输入、首行可见、末尾展开按钮、浮层方向由 `dock` 决定、失焦与 `Esc` 收回、文本保留 |
| 源码（快捷命令栏） | `web/src/shell/QuickBar.tsx:98` ~ `:120` | 行内横向滚动的列表容器与紧凑按钮（`FR-026`） |
| 文案 / 令牌 / 样式 | `web/src/locales/zh-CN.json:48` ~ `:52`、`:297` ~ `:299`；`web/src/styles/tokens.css:29` ~ `:31`；`web/src/styles/shell.css:208` ~ `:425` | 五条动作标题键、两条工具提示键；`--toolbar-h`、`--toolbar-ctl`、`--sendbar-expanded`；工具栏段、发送框与展开浮层、快捷命令横向滚动 |
| 测试 | `web/src/stores/panels.test.ts:182` ~ `:236` | 6 条：出厂状态、逐行显隐、拖拽换序、原地放置不变、停靠与锁定、`reset` 复原 |

未覆盖范围：

- `web/src/shell/StatusBar.tsx` 不在变更集中，`FR-037` 的字段顺序与取值未逐字段复核——「不回归」由该文件未被改动这一事实保证。
- `web/src/shell/panels/Panel.tsx`：只读以确认视图常驻（隐藏而非卸载），未改动。
- `docs/03-implementation-design.md` 4.3.5 的 v1.7 文本：核对实现与回写后的文本一致，但**不替 `OWNER` 做 G2 确认**（见门禁检查）。
- 右键菜单、拖拽换序、展开浮层、停靠切换的交互无 DOM 用例，只由代码走查覆盖，真机由 `OWNER` 执行。
- 按要求未读 `work-log.md` 的实现过程记录。

## 2 门禁与追溯检查

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| G1 需求已确认 | 是 | `REQ-0001` v1.13，`status: confirmed`，`confirmed_by: OWNER` / 2026-12-01；`FR-026`（快捷命令工具栏、整行常驻、横向滚动、可隐藏可恢复）、`FR-037`（状态栏字段与顺序）均已在表内确认，`Q-038` 的结论与本任务口径一致 |
| G2 设计已确认 | 部分 | `DD-0001` 基线 v1.6 已由 `OWNER` 于 2026-12-01 确认；本任务按 `OWNER` 2026-12-02 真机指令把 4.3.5 的默认停靠由顶部改为底部、并补了工具栏交互与展开浮层，文档已回写到 v1.7、`status` 仍为 `confirmed`，但 `confirmed_commit` / `confirmed_at` 仍锚定 2026-12-01，v1.7 的增量尚未经 `OWNER` 确认。按 `workflow/sdlc.md` 5（G2 硬门禁）与 7（G4 退出条件），该增量与 `G4` 必须同批确认；若只确认 `G4` 不确认设计增量，4.3.5 v1.7 处于未确认状态，本任务不得归档 |
| 代码标注 `Ref: TASK-xxxx/FR-xxx` | 部分 | `registry.ts`、`invoke.ts`、`ToolbarHost.tsx`、`SendBar.tsx`、`QuickBar.tsx`、`shell.css`、`panels.test.ts` 均有本任务追溯行；`panels.ts` 与 `tokens.css` 缺，`Shell.tsx` 的挂载行仍只写 `TASK-0027`。见 R-002 |
| 引用的需求 ID 真实存在 | 是 | `FR-026`、`FR-037`、`API-111`、`DD-0001` 4.3.5 与 4.3.4 动作表（`view.toolbar-send`、`view.toolbar-quick`、`view.toolbar-lock`、`view.dock-top`、`view.dock-bottom` 五条）全部可对上，无悬空引用 |
| 实现与实现设计的接口契约一致 | 是 | `API-111`（`usePanelStore` 持有三面板与工具栏、操作写 / 菜单勾选读、不持久化）一致，未新建第二个切片；五条动作的菜单归属、`enabled_when`「至少一条工具栏可见」、`checked_when` 勾选态与 4.3.4 动作表逐条一致；`view.dock-top` / `view.dock-bottom` 的互斥由单一 `dock` 字段保证 |

补充核对（不构成问题）：`TP-057` / `TP-060` 依赖的 `suspect` 无需新增状态，`ToolbarState` 也没有落盘入口（无 `persist`、无偏好键），与「只按运行期记忆」一致。

## 3 问题清单

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| R-001 | minor | `web/src/actions/registry.ts:509` ~ `:546`；`web/src/actions/invoke.ts:471` ~ `:505` | 五条工具栏动作的勾选态、启用条件与处理器没有任何直接用例：`panels.test.ts` 只覆盖切片状态迁移，`registry.test.ts` / `invoke.test.ts` 全仓检索无 `toolbar` / `dock-top` / `dock-bottom`。当前「两条都隐藏后锁定与停靠置灰」「勾选态随状态变化」「点选后状态真的切了」三段逻辑只靠读代码确认，回归时最先失效 | `standards/_common.md` 11「测试与提交」（每个改动带可运行测试，覆盖正常 / 边界 / 异常）；`standards/js-ts.md` 4「测试」 | 在既有两个用例文件里各补 2 条即可，不必新建文件：`registry.test.ts` 断言 `view.dock-top` 的 `checked()` 随 `setToolbarDock` 变化、两条隐藏后 `enabled()` 为假；`invoke.test.ts` 断言 `invokeAction('view.toolbar-send')` 后 `toolbar.visible.send` 取反、`invokeAction('view.dock-bottom')` 后 `dock === 'bottom'`。`beforeEach` 用 `usePanelStore.setState(...createDefaultToolbar())` 复位，与 `panels.test.ts` 同款 |
| R-002 | minor | `web/src/stores/panels.ts:1` ~ `:6`；`web/src/styles/tokens.css:1` ~ `:8`；`web/src/shell/Shell.tsx:6` | 三处追溯不准：`panels.ts` 新增了整套工具栏状态与五个写操作，文件头仍只写 `TASK-0023`；`tokens.css` 新增 `--toolbar-h`、`--toolbar-ctl`、`--sendbar-expanded` 三个令牌，仍只写 `TASK-0004`；`Shell.tsx:6` 把「工具栏挂载」记在 `TASK-0027`，而本轮正是它把挂载位置改成按停靠边二选一 | `standards/_common.md` 3「命名」（`Ref: TASK-xxxx/FR-xxx`）；`workflow/sdlc.md` 9 追溯要求（设计 → 代码） | 各补一行：`panels.ts` 加 `// Ref: TASK-0028 / FR-026（工具栏显隐、顺序、锁定与停靠）`；`tokens.css` 加 `// Ref: TASK-0028 / FR-026（工具栏行高、控件尺寸与展开高度）`；`Shell.tsx:6` 改为 `// Ref: TASK-0027、TASK-0028 / FR-023、FR-026（工具栏挂载位置随停靠边切换）` |
| R-003 | minor | `web/src/shell/ToolbarHost.tsx:32` ~ `:67` | 右键菜单的 6 个条目是手写的第二份清单：动作标识、标题键（`TITLE_KEYS` 与 `action.view.toolbar-*` 各取一半）、置灰条件都在这里再写一遍，而同一批动作在注册表里已有 `titleKey` 与 `checkedWhen`。设计要求右键菜单与「视图 › 工具栏」**同源**，当前只在「点选后走同一个 `invokeAction`」这一层同源，条目集合与勾选/置灰规则是两份 | `DD-0001` 4.3.5「工具栏」（「任一栏右键弹出菜单……与「视图 › 工具栏」同源」）；`standards/_common.md` 1「设计与依赖」（开闭：新增行为靠扩展，不靠重复清单） | 由 `buildMenuModel(currentPlatform())` 取 `menu === 'view'` 下的 `submenu === 'toolbar'`，把 `MenuSubmenuModel.items` 映射为 `MenuEntry`（`titleKey` → `t()`、`checked` → `checked`、`enabled` 取反成 `disabled`），再补两条分隔线；`ToolbarHost` 不再维护 `TITLE_KEYS`。若担心引入 `actions/menu` 依赖，可把该映射抽成 `actions/menu.ts` 的 `submenuEntries(submenu)` 供两处调用 |
| R-004 | minor | `web/src/shell/ToolbarHost.tsx:84` ~ `:87`、`:103` ~ `:109` | `onContextMenu` 挂在整个宿主上并 `preventDefault()`，发送框里的原生文本右键菜单（粘贴、全选、检查拼写）也被一并吞掉，变成工具栏菜单。设计只要求「任一栏右键弹出菜单」，没有要求覆盖输入区；对命令输入框来说，粘贴是高频操作 | `DD-0001` 4.3.5「工具栏」；`standards/_common.md` 1「设计与依赖」（显式优于隐式：行为要能从调用点直接读出，宿主不应隐式波及输入区） | 在 `openToolbarMenu` 开头放行输入区：`if (event.target instanceof Element && event.target.closest('textarea') !== null) { return; }`（或判断 `closest('.sendbar-field')`）。放行后行标题与空白处的右键行为不变，两个入口仍可从「视图 › 工具栏」触达 |
| R-005 | minor | `web/src/shell/Shell.tsx:116`、`:120`；`web/src/shell/ToolbarHost.tsx:80` ~ `:82` | 停靠切换是条件渲染两个 `ToolbarHost`，隐藏整行时整块 `return null`：React 会卸载并重建，`SendBar` 的草稿文本、范围选择、展开态与 `QuickBar` 的列表随之丢失。用户在发送框敲了一半、去菜单切停靠或临时隐藏一行，回来输入就没了；`QuickBar` 还会重新触发一次 `load()` | `DD-0001` 4.3.5「工具栏」（停靠与显隐只改变位置与可见性，未规定丢弃输入）；`standards/_common.md` 1「设计与依赖」（显式优于隐式：不应因布局迁移隐式丢状态） | 取其一：① 两处常驻挂载（`<ToolbarHost dock="top" />` / `<ToolbarHost dock="bottom" />`），用 `data-dock` 与 CSS 控制显隐，`visible` 两行全隐藏时由 CSS 收为零高；② 保留条件渲染，但把草稿与范围提到切片或 `ToolbarHost` 之外的父组件。①更贴近设计「整块收缩为零高」的字面表述，改动只在 `Shell.tsx` + 一段 CSS |
| R-006 | minor | `docs/04-implementation-plan.md:111`（`PU-021` 行） | 计划里该单元的「剩余判据」仍是旧口径「工具栏溢出后可横向滚动；状态栏字段按设计顺序显示」，没有体现 `OWNER` 2026-12-02 六条真机反馈带来的验收项（标题与右键显隐、拖拽排序、锁定、默认停靠底部、28px 紧凑行与发送框首行、展开浮层），也与 `task.md`「目标与验收标准」的七条不一致。归档时按计划回看会漏判 | `workflow/sdlc.md` 2「任务粒度」规则 7（计划同步）；`AGENTS.md` 工作规范「计划用脚本改」「改完自检」 | 用 `python .harness/scripts/plan-edit.py progress PU-021 --...` 更新进度，并补一行把六条真机反馈写进剩余判据；若脚本无对应字段，先扩脚本与自测再改文档（不得用 `replace_in_file` 直接改计划） |

## 4 规范执行情况

| 规范章节 | 结果 | 关联问题 |
| --- | --- | --- |
| 语言「不可让渡的硬约束」（逐条） | 通过 | `npx tsc --noEmit` 0 error；`strict` 四开关全开；范围内无 `any` / `as any` / `@ts-ignore` / `var` / `==`；拖拽载荷是 DOM 外部输入，`dropOn` 先 `isToolbarId(from)` 运行时收窄再落状态（`_common` 9「安全」的用户输入先校验要求在 `js-ts` 侧的落地）；无悬空 Promise、无监听器与定时器；`ToolbarState` 对外只经 `usePanelStore` 的受控动作修改，未导出可变对象 |
| 设计与依赖 | 有问题 | 状态归 `usePanelStore`（`API-111`），未新建切片；`panels.ts` 不引用注册表与组件，依赖方向单向；五个动作走注册表 → `invokeAction`，与菜单栏、右键、后续命令面板同一条路径，未出现第二套回调。右键菜单条目是第二份清单，见 R-003 |
| 依赖注入与共享状态 | 通过 | 无模块级可变状态；`DEFAULT_HOMES` 冻结；工具栏状态无 `persist`、无偏好键，符合「只按运行期记忆」；`isActionWired` 由注册表统一判定，动作未接线时渲染层置灰 |
| 结构与括号 / 命名 | 有问题 | K&R、语句体全带大括号、早返回；组件与常量命名一致（`ToolbarHost`、`TOOLBAR_MIME`、`TITLE_KEYS`）；`reorderToolbars` 在模块与切片方法同名但职责清晰（纯函数在前、写回在后）。追溯三处不准，见 R-002 |
| 常量与魔法值 | 通过 | 行高与控件尺寸走 `--toolbar-h` / `--toolbar-ctl`，展开高度走 `--sendbar-expanded`，均带 `--ui-zoom` 倍率；拖拽 MIME 为模块常量；面板尺寸上下限沿用既有常量；`switch` 全覆盖且有 `assertNever` 兜底。样式段未出现十六进制色值、像素字号与圆角字面量（4.3.7 只禁这三类，宽度类像素不在禁列） |
| 错误处理 | 通过 | 五个处理器无 IPC、无异步，返回布尔表达「已执行」；菜单置灰条件与处理器一致（`disabled` 与 `enabledWhen` 同源判断），不存在「能点但点了无效」；无空 catch |
| 资源与内存 | 通过 | 无订阅、定时器、`AbortController` 需求；拖拽状态只在事件内使用，未落地到切片；`QuickBar` 的 `load` 有「为空才加载」守卫，重复挂载不会无限重拉（重建问题见 R-005） |
| 确定性与并发 | 通过 | 顺序由 `order` 数组显式持有，不依赖对象键序；`reorderToolbars` 纯函数、原地放置返回副本、越界索引返回副本；停靠与锁定是单字段覆盖，无并发写路径；用例不依赖时钟与网络 |
| 安全 | 通过 | 拖拽载荷白名单 + `isToolbarId` 收窄，非本应用写入的值被忽略；标题与按钮文案全走文案表，无 `innerHTML`；无密钥、地址与路径；右键菜单只引用动作标识，不执行任意回调 |
| 测试与提交（含静态检查） | 有问题 | 本轮重跑：`npx tsc --noEmit` 0 error、`npx eslint .` 0 error、`npx vitest run` 32 文件 376 条全通过（本单元新增 6 条在 `panels.test.ts:182` ~ `:236`）。状态迁移的正常（切换、换序）、边界（原地放置、两行全隐、`reset`）、异常（越界索引）三路均有覆盖；动作层缺口见 R-001。`npm run build` 与 `check:size` 未重跑，首屏 120.3KB gzip 采信交接摘要 |

## 5 已登记偏离与待确认项判定

| 序 | 偏离 / 待确认项 | 判定 | 理由与条件 |
| --- | --- | --- | --- |
| 1 | `TASK-0028` D-001：默认停靠由顶部改为底部，依据 `OWNER` 2026-12-02 真机指令，4.3.5 已回写 | 接受（待 G2 确认） | ① 依据是 `OWNER` 的真机指令，按 `AGENTS.md`「规范优先于习惯；与用户当前指令冲突时以用户指令为准」，用户指令高于已确认设计的默认值；② 4.3.5 的「默认布局」与「工具栏」两段已同步改为底部并写明理由，`DD-0001` 变更记录 v1.7 行有依据可溯；③ 代码 `createDefaultToolbar`、`Shell` 的段位与 `panels.test.ts` 的出厂断言三处一致，不存在文档与实现两套口径。条件：`OWNER` 在确认 `G4` 时一并确认 4.3.5 v1.7 的 G2 增量，否则本任务不得归档 |
| 2 | `TASK-0028` D-002：展开浮层为新增交互，已回写 4.3.5 | 接受（待 G2 确认） | ① 对应 `OWNER` 真机反馈第 5 条（「看输入框末尾能不能加一个 expand 按钮，上下放大，类似弹窗那样，焦点换了就缩回去」），指令本身即验收口径；② 回写文本给出了完整约束（150px、向上/向下随停靠边、焦点移出或 `Esc` 收回、文本保留、不改变终端尺寸），实现逐条对上：`--sendbar-expanded` 为 150px、`data-dock` 决定 `bottom` / `top` 定位、`onBlur` 判 `relatedTarget` 是否在组件内、`onEscape` 只在展开态拦 `Esc`；③ 浮层是绝对定位，不进入行内流，终端尺寸不变。条件同第 1 项 |
| 3 | `TASK-0028` D-003：计划落点写 `web/src/shell/Toolbar.tsx`，实际沿用 `DD-0001` 2.2 的 `ToolbarHost.tsx` | 接受 | ① 2.2 的目录树在 `shell/` 下明确写了 `ToolbarHost.tsx`，是设计基线对文件名的唯一约定；计划表是排期视图，文件名冲突以设计为准；② `ToolbarHost` 与 `Shell.tsx` 的挂载调用一致，改名会同时改动 `Shell`、`panels.ts` 的注释与测试引用，收益为零。条件：与 `RV-0013` 的同类偏离合并成一条计划口径备注（`leftover-add` 或下次 `progress`），避免两个任务分别记一遍 |
| 4 | `.sendbar-input` 复位通用 `textarea` 的 48px 最小高度，属样式层修正，无设计偏离 | 接受 | ① 4.3.5 要求「行高 28px、控件 20px」，而 `base.css` 给通用 `textarea` 的 `min-height: 48px` 是面向多行表单的默认值，两者冲突时工具栏输入应服从设计；② 修正落在组件样式（`shell.css:320` ~ `:337`）并写了 why 注释，没有改 `base.css`，其它文本域不受影响；③ 高度、边距仍全部取令牌，未引入新的视觉常量。条件：无，建议把「工具栏内的单行文本控件需显式覆盖 `min-height`」记入知识库或 `base.css` 注释，避免下一个 28px 行再踩一次 |
| 5 | 单测环境为 `node`，无 DOM 组件测试；拖拽、右键菜单、展开浮层只由代码走查覆盖，真机由 `OWNER` 执行 | 接受 | ① 与 `task.md`「已知约束」及仓库既有口径一致（交互测试基建是 `PU-017` 起就登记的遗留项），本轮不引入 jsdom；② 可测部分已抽到切片与纯函数并覆盖 6 条，交互层剩「事件绑定是否正确」一类风险，属基建缺口；③ 条件：真机走查覆盖第 1 至第 5 条反馈对应的七条验收（默认底部与顺序、右键显隐与恢复、解锁拖拽换序、停靠切换、28px 与首行、展开与收回、状态栏不变），回执写入 `work-log.md` |

## 6 结论

- 结论：通过（`G4` 可确认，blocking 0）。
- blocking 问题数：0。
- minor 问题数：6（R-001 ~ R-006）。
- 遗留项处理：R-005（停靠切换与隐藏整行丢草稿）是本轮唯一有用户可见数据影响的一项，建议在归档前修，改动只在 `Shell.tsx` 与一段 CSS；R-001（动作层用例）与 R-002（追溯行）成本低，建议同批；R-003（右键菜单派生）与 R-004（放行输入区右键）建议随下一次触及工具栏的单元一起做；R-006 属计划留痕，须在归档前用 `plan-edit.py` 回写。六项均不影响当前正确性：默认底部与锁定、标题、右键显隐与恢复、拖拽换序、停靠切换、28px 行高与首行、展开浮层与收回七条验收在代码与 4.3.5 v1.7 文本中逐条成立。五项偏离与待确认项全部接受，其中 D-001 与 D-002 附「G2 与 G4 同批确认」条件。
- 请 `OWNER` 确认的一句话：`RV-0014` 对 `PU-021` 给出通过——工具栏默认停靠底部并锁定、带标题与右键显隐菜单、解锁后可拖拽换序、停靠顶 / 底不丢顺序与显隐、28px 紧凑行与发送框首行修复、末尾展开浮层（焦点移出或 `Esc` 收回且文本保留）均与你 2026-12-02 的六条真机反馈和回写后的 4.3.5 一致，blocking 0，6 条 minor 已按批次登记；你登记的三项偏离（默认改底部、新增展开浮层、落点沿用 `ToolbarHost.tsx`）与样式层最小高度修正我都判定接受，请把 `G4` 与 4.3.5 v1.7 的 `G2` 变更一起确认，本任务即可归档。

## 7 变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 0.1 | 2026-12-02 | 初稿（基于模板 v1.0）：门禁与追溯检查（G2 增量待确认）、6 条 minor、五项偏离判定、结论通过 | code-reviewer |
| 0.2 | 2026-12-02 | 复评追加「复核记录」：R-001 至 R-006 逐条关闭，新增 RR-01（菜单分组观感），blocking 仍为 0；附 D-004 判定与 G2 覆盖到 v1.9 的门禁提示 | code-reviewer |

## 8 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：门禁与追溯前置检查、问题分级、规范执行表（先语言硬约束、后通用各节）、结论二选一 |

## 9 复核记录

### 9.1 复核信息

复核对象是按 `RV-0013`、`RV-0014` 整改的批次：`eb36b12`（R-001 至 R-006），以及其后 `2aa058a`、`9b8d94b` 对发送框右键的两处补修。本文件复核 `RV-0014` 的 R-001 至 R-006，并附带判定任务卡登记的 D-004。

本会话为独立复评会话：未阅读两个任务的 `work-log.md`，判断只来自初稿、任务卡、交接摘要、已确认设计与当前代码；初稿内容未改写，仅在文末追加本记录。

门禁提示（不改变本批 blocking 判定）：`DD-0001` 现处 v1.9，`confirmed_commit` 锚定的 `4407541` 对应 v1.6，v1.7、v1.8、v1.9 三段增量都尚未确认。v1.9 新增的发送框应用内文本菜单已在本批代码中生效，因此 `OWNER` 的同批确认请覆盖到 v1.9，只确认 v1.7 / v1.8 会留下一个未确认增量，本任务不得归档。

### 9.2 逐条核对

| 问题 | 状态 | 证据 |
| --- | --- | --- |
| R-001 动作层用例 | 已关闭 | `web/src/actions/registry.test.ts:322` ~ `:361` 三条：`view.dock-top` / `view.dock-bottom` 的勾选态随 `setToolbarDock` 互换；`view.toolbar-send` 与 `view.toolbar-lock` 的勾选态随显隐与锁定变化；两行全隐后 lock 与两条 dock 的 `enabledWhen` 均为假。`web/src/actions/invoke.test.ts:309` ~ `:330` 三条：两条显隐动作取反、锁定切换、顶 / 底停靠切换。两个文件均在 `beforeEach` 用 `createDefaultToolbar()` 复位，与 `panels.test.ts` 同款；本轮 `registry.test.ts` 30 条、`invoke.test.ts` 35 条全部通过 |
| R-002 三处追溯 | 已关闭 | `web/src/stores/panels.ts:3`、`web/src/styles/tokens.css:4` 各补 `TASK-0028 / FR-026` 行；`web/src/shell/Shell.tsx:6` 改为 `TASK-0027、TASK-0028 / FR-023、FR-026（工具栏常驻挂载，位置随停靠边切换）`，与实际改动一致 |
| R-003 右键菜单第二份清单 | 已关闭 | `web/src/actions/menu.ts:117` ~ `:124` 新增带 javadoc 的 `submenuItems(submenu, platform)`；`web/src/shell/ToolbarHost.tsx:40` ~ `:57` 由它生成条目，`TITLE_KEYS` 已删除，条目集合、标题键、勾选态与置灰全部来自注册表，点选仍走 `openMenu` → `invokeAction`。分组瑕疵见 RR-01 |
| R-004 输入区右键 | 已关闭 | `web/src/shell/ToolbarHost.tsx:70` ~ `:77` 在 `textarea`、`input` 上直接返回，不再 `preventDefault`；输入区右键改由 `web/src/shell/SendBar.tsx:139` ~ `:148` 打开应用内文本菜单，工具栏菜单不再吞掉输入区的右键。OWNER 复核发现 WebView2 原生菜单在应用内不可用后改为应用自建菜单，已登记 D-004 并回写 4.3.5 v1.9，实现与回写文本一致 |
| R-005 停靠切换或隐藏整行丢草稿 | 已关闭 | `web/src/shell/Shell.tsx:116` 只挂一个 `ToolbarHost`；停靠边由 `web/src/styles/shell.css:228` ~ `:229` 改 flex `order`，逐行隐藏用 `.toolbar-row--hidden` 的 `display: none`（`:253` ~ `:255`），两行全隐用 `.toolbar-host--empty`（`:240` ~ `:242`）。React 节点不卸载，`SendBar` 的草稿、范围与展开态、`QuickBar` 的列表都保留，也不会重新触发 `load()` |
| R-006 计划剩余判据回写 | 已关闭 | `docs/04-implementation-plan.md:111`（`PU-021` 行）的剩余判据已改为七条真机验收：默认底部与顺序、右键显隐与恢复、解锁拖拽换序、停靠切换不丢顺序与显隐、28px 行高与首行、展开与收回、状态栏不变，与 `task.md` 的验收标准一一对应；`:110`（`PU-020` 行）同步改为待 G4 与 G2 同批确认 |

### 9.3 新增问题

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| RR-01 | minor | `web/src/shell/ToolbarHost.tsx:40` ~ `:57` | 分组键取 `item.actionId.split('.')[1]`，五条目的取值分别是 `toolbar-send`、`toolbar-quick`、`toolbar-lock`、`dock-top`、`dock-bottom`，两两不等，结果在五项之间插入四条分隔线，而不是「显隐 / 锁定 / 停靠」三组；与本文件注释「组与组之间保留分隔线」不符 | `standards/_common.md` 1「设计与依赖」（显式优于隐式）；本文件 `toolbarMenuEntries` 的分组注释 | 用显式常量映射分组：`view.toolbar-send` 与 `view.toolbar-quick` 归「显隐」，`view.toolbar-lock` 归「锁定」，`view.dock-*` 归「停靠」；不要再从动作标识里切字符串推断分组。只影响右键菜单观感，不阻塞 |

### 9.4 附带判定（D-004，不在本批复核项内）

- D-004 判定接受：`web/src/actions/text-menu.ts` 的四条（复制、剪切、粘贴、全选，无选区时前两项置灰）与 `web/src/actions/text-edit.ts` 的写回路径一致；`web/src/actions/invoke.ts:541` ~ `:545` 统一接线，目标控件由打开菜单时的上下文传入而不是读 `document.activeElement`；`SendBar.tsx:110` ~ `:113` 的 `onBlur` 对 `[role="menu"]` 放行，点选菜单不收回展开区；`text-edit.ts:60` ~ `:61`、`:84` 在操作后把焦点交回输入框。与 4.3.5 v1.9 的文本逐条一致，`text-menu.test.ts` 4 条用例覆盖顺序、置灰与文案。
- 该判定同样依赖 G2：请把 v1.9 与 v1.7、v1.8 一并纳入同批确认。

### 9.5 复核命令与结果

| 命令 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | 0 error |
| `npx eslint .` | 0 error |
| `npx vitest run` | 34 文件 389 条通过（`panels.test.ts` 23 条、`registry.test.ts` 30 条、`invoke.test.ts` 35 条、`text-menu.test.ts` 4 条） |

### 9.6 复核结论

- 本批复核 6 条全部关闭；新增 minor 1（RR-01，菜单分隔线观感），新增 blocking 0，`RV-0014` 的 blocking 仍为 0。
- 请 `OWNER` 确认的一句话：`RV-0014` 复评维持通过，R-001 至 R-006 已全部关闭（仅剩 RR-01 一处右键菜单分隔线的观感 minor），blocking 仍为 0，请把 `G4` 与 `DD-0001` v1.7、v1.8、v1.9 的 `G2` 增量同批确认，确认后本任务即可归档。
