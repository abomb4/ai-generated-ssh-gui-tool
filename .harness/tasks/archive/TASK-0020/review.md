---
template_version: 1.0
doc_id: RV-0007
doc_type: review
stage: S4
status: confirmed
stakeholder: OWNER
related_tasks: ["TASK-0020"]
reviewed_scope:
  - "web/src/actions/key.ts"
  - "web/src/actions/key.test.ts"
  - "web/src/shell/terminal/keys.ts"
  - "web/src/shell/terminal/keys.test.ts"
  - "web/src/shell/terminal/TerminalView.tsx"
  - "web/src/shell/terminal/search.ts"
  - "web/src/shell/terminal/search.test.ts"
  - "web/src/shell/Shell.tsx"
  - "web/src/shell/MenuBar.tsx"
  - "web/src/actions/menu.ts"
  - "web/src/stores/ui.ts"
  - "web/src/stores/ui.test.ts"
based_on: ["REQ-0001", "DD-0001", "PL-0001"]
reviewer: "code-reviewer"
version: 1.0
updated: 2026-11-27
---

# 代码评审：S6 按键解析：组合键归一、五级优先级与裸 Ctrl 归属

## 1 评审范围

| 类型 | 路径 / 模块 | 说明 |
| --- | --- | --- |
| 源码 | `web/src/actions/key.ts` | 全文 568 行：组合键归一、事件折算、五级解析、全局路由、宿主平台值 |
| 源码 | `web/src/shell/terminal/keys.ts` | 全文 97 行：`Ctrl+C` 双语义、裸 `Ctrl`、中键判定 |
| 源码 | `web/src/shell/terminal/TerminalView.tsx` | 全文 462 行：只核按键直判的移除、`data-focus-area` 标记、查找条改读 `ui` 切片 |
| 源码 | `web/src/shell/terminal/search.ts` | 全文 85 行：`isFindChord` 移除后的剩余纯逻辑 |
| 源码 | `web/src/shell/Shell.tsx` | 全文 96 行：路由安装、平台值注入 |
| 源码 | `web/src/shell/MenuBar.tsx` | 全文 192 行：平台值改读宿主、快捷键提示本地化 |
| 源码 | `web/src/actions/menu.ts` | 全文 128 行：`currentPlatform` 来源改由 `actions/key` 提供 |
| 源码 | `web/src/stores/ui.ts` | 全文 131 行：查找条状态按标签键入 `ui` 切片（API-113） |
| 测试 | `web/src/actions/key.test.ts` | 全文 312 行，25 条用例 |
| 测试 | `web/src/shell/terminal/keys.test.ts` | 全文 83 行，12 条用例 |
| 测试 | `web/src/shell/terminal/search.test.ts` | 全文 80 行，8 条用例 |
| 测试 | `web/src/stores/ui.test.ts` | 全文 46 行，4 条用例 |

未覆盖范围：

- `web/src/actions/registry.ts`、`invoke.ts`、`context.ts`、`shell/terminal/controllers.ts`：只作为依赖核对「注册表声明与出厂键位合法性」「是否接线」「焦点标签取用」三处契约，不作为本任务交付物评审。
- PU-015 的 `keybindings.json` 读写、`key_*` 命令、每动作 4 个上限、冲突提示与失效项：任务范围外，只在「已知偏离判定」里核对接缝。
- PU-017 命令面板、PU-018 三面板与焦点枚举完整化、S8 文件面板：范围外。因此 `面板聚焦` 作用域目前没有任何已接线动作可触发。
- 组件级行为：仓库无 jsdom 与 testing-library，`installKeyBindings` 与 `focusAreaOf` 没有自动化用例，见偏离 7 与 R-005。
- `TASK-0020/work-log.md` 的实现过程日志：按角色分离未读，结论只依据已确认设计、规范、代码与实测。

复核执行（本会话实跑，未改工作区文件）：

| 命令 / 检查 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | 退出 0，零错误 |
| `npx eslint .` | 退出 0，零 error；`eslint.config.js` 未放宽 `no-explicit-any` / `eqeqeq` / `prefer-const` |
| `npx vitest run` | 21 个文件、256 条用例全部通过；`key.test.ts` 25 条、`keys.test.ts` 12 条、`search.test.ts` 8 条、`ui.test.ts` 4 条 |
| `npm run build` | 通过；主包 `index-*.js` gzip 97.88 kB，与交接摘要的 97.9 kB 一致；`TerminalView-*.js` 为懒加载分包 |
| 注册表与接线实数 | `HANDLERS` 去重 28 条、`ACTION_DESCRIPTORS` 72 条，未接线 44 条，与遗留台账口径一致 |
| 行宽扫描 | 12 个评审文件无超过 120 字符的行 |
| IDE 诊断 | 12 个文件 0 error、0 warning |

## 2 门禁与追溯检查

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| G1 需求已确认 | 是 | `REQ-0001` 的 `status: confirmed`、`version: 1.11`；`FR-033` 在需求确认范围内，OWNER 于 2026-11-25 确认 |
| G2 设计已确认 | 是 | `DD-0001` 的 `status: confirmed`、`version: 1.5`；4.3.3 / 4.3.4 / 4.3.5 与 `TP-033`、`TP-061` 均在其中 |
| 代码标注 `Ref: TASK-xxxx/FR-xxx` | 是 | `key.ts`、`keys.ts`、`TerminalView.tsx`、`Shell.tsx`、`ui.ts`、`ui.test.ts` 均带 `TASK-0020`；`MenuBar.tsx` 与 `menu.ts` 本次改动未登记，见 R-004 |
| 引用的需求 ID 真实存在 | 是 | `FR-033`、`FR-043`、`API-113`、`TP-033`、`TP-061` 在 `REQ-0001` / `DD-0001` 中均存在且语义对得上 |
| 实现与实现设计的接口契约一致 | 是 | 组合键规范形式（修饰键固定顺序、物理键位、字母不分大小写、裸主键仅功能键）、五级解析顺序、四类作用域口径与 DD 4.3.4 / 4.3.5 逐条对齐；`useUiStore` 的查找条字段落在 API-113 声明的「查找条」持有范围内。唯一偏差是 `FocusArea` 的运行期取值少于设计枚举，见 R-001 |

## 3 问题清单

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| R-001 | minor | `web/src/actions/key.ts:493-502`、`:19`、`:380-395` | `FocusArea` 声明了 `pane` / `panel` / `toolbar` / `dialog` / `none` 五个值，但 `focusAreaOf` 只会返回 `dialog`、`pane`、`panel` 三个：`toolbar` 与 `none` 在运行期无任何来源；落在面板与工具栏之外（例如焦点在 `body`、菜单按钮）时一律回落 `panel`，因此 `面板聚焦` 作用域动作（如 `sftp.refresh`，`F5`）在焦点根本不在面板时也会被解析成动作并 `preventDefault`。当前 10 条 `panel` 作用域动作全部未接线（`isUsable` 返回假），暂无可见后果，属潜在越权。 | `DD-0001` 4.3.5「焦点归属」表（`focus` 单值枚举含 `panel:left` / `panel:right` / `panel:bottom` / `toolbar` / `none`，窗口失焦置 `none`）；`standards/_common.md`「显式优于隐式」 | `focusAreaOf` 增加两级判定：`activeElement` 命中 `[data-focus-area="panel"]` 返回 `panel`，命中 `[data-focus-area="toolbar"]` 返回 `toolbar`，都未命中返回 `none`；同时让 `scopesForFocus` 把 `window` 作用域改为「除 `dialog` 外始终允许」，避免用 `panel` 兜底来维持窗口级快捷键。三块面板与工具栏的标记随 PU-018 落地，本任务先落 `none` 分支与窗口作用域口径 |
| R-002 | minor | `web/src/actions/key.ts:68`、`:247-262`、`:536-543`；`web/src/shell/MenuBar.tsx:109-110`；`web/src/actions/menu.ts:47` | 平台值走模块级可变变量 `hostPlatform`，`installKeyBindings` 在每次按键时隐式读 `currentPlatform()`；`MenuBar` 在渲染期读同一模块状态，而 `Shell` 是在 `useEffect` 里 `setHostPlatform`，因此带 `info` 的那一帧渲染读到的是上一拍的平台值，提示要等下一次重渲染才本地化。另 `currentPlatform` 经 `menu.ts` 再导出，形成两个导入路径（`context.ts` 走 `menu`、`MenuBar` 走 `actions/key`）。 | `standards/js-ts.md` 1「不导出可变对象」（模块级可变状态必须封装在函数或类内部）；`standards/_common.md`「显式优于隐式」「慎用全局变量」；`handoff-context.md`「必须继承的关键决策」中「解析函数不读隐式全局」 | 最小改法：`KeyRouterOptions` 与 `buildMenuModel` 的平台来源改为调用方注入的函数 `platform: () => PlatformId`，由 `Shell` 持有一个 `useRef` 存 `info?.platform` 并在渲染期同步写入（不再依赖 effect 时序）；`MenuBar` 改为从 `Shell` 接收 `platform` prop。`menu.ts` 的再导出在 `context.ts` 改导入后删除。本轮不改也须登记台账并在 PU-025 一并收口 |
| R-003 | minor | `web/src/shell/terminal/keys.ts:42-53`；`web/src/actions/key.ts:460-466` | `isCopyChord` 只排除 `Alt`，不排除 `Shift`，且接受 `Meta`：`Ctrl+Shift+C` 与 `Cmd+C` 都会在解析顺序第 2 步被截获，早于第 3 步用户绑定。后果是 PU-015 用户若把某动作绑到 `Ctrl+Shift+C`，终端聚焦时永远拿不到该键，且 `FR-033` 的字面口径是「唯一例外是 `Ctrl+C`」。 | `REQ-0001` `FR-033`；`DD-0001` 4.3.4「按键解析顺序」第 2 条 | 二选一，倾向后者：①`isCopyChord` 增加 `event.shiftKey === false`，让 `Ctrl+Shift+C` 回到注册表；②保留现状（贴近 Windows Terminal 习惯），但在 `DD-0001` 4.3.3「输入」回写「`Ctrl+Shift+C` 与 `Cmd+C` 同 `Ctrl+C`」，并要求 PU-015 的冲突检测把这两个组合视为机制类占用、不参与冲突也不允许被动作绑定 |
| R-004 | minor | `web/src/shell/MenuBar.tsx:1-5`；`web/src/actions/menu.ts:1-5` | 两个文件本轮都有实质改动（平台值来源），但头部的 `Ref:` 行仍只写 `TASK-0018` / `TASK-0017`，追溯链在文件头断开；`search.ts` 虽在正文提到 `TASK-0020`，`Ref:` 行同样未登记。 | `standards/_common.md` 3「命名」（代码中的需求追溯标注 `Ref: TASK-xxxx/FR-xxx`） | `MenuBar.tsx` 与 `menu.ts` 的头部各补一行 `Ref: TASK-0020 / FR-033、DD-0001 4.3.4`；`search.ts` 的 `Ref:` 行补 `TASK-0020` |
| R-005 | minor | `web/src/actions/key.ts:492-568` | 本任务新增的唯一全局拦截层（`installKeyBindings` 与 `focusAreaOf`）没有任何自动化用例：捕获阶段是否先于 xterm、`preventDefault` 是否真正阻断 `0x03`、`compositionstart` / `compositionend` 是否被窗口捕获，都只能靠读代码判断；容器与插件的现有用例均不覆盖该层。 | `standards/_common.md` 11「每个改动都带可运行测试」；`DD-0001` 7.3 `TP-033`（单元级）与 `TP-061`（组件级） | 不在本任务补组件级用例基建（`PL-0001` 台账「终端查找的交互用例基建」已另开任务）；G4 确认前由 OWNER 在真机各按一次并记录结果：终端内裸 `Ctrl+W`（远端删词、标签不关闭）、`Ctrl+C` 有选区（复制并清空选区）与无选区（远端中断）、`Ctrl+Shift+W`（关闭标签）、`Ctrl+Shift+F`（打开查找条）。若本任务不补验，须在台账新增一条并由 PU-015 承接，不得默认「纯函数用例已覆盖」 |
| R-006 | minor | `web/src/actions/key.test.ts:299-311` | `shouldIgnoreUnknownHostValue` 断言宿主值非法时 `currentPlatform()` 等于 `windows`，该断言只在「`navigator.userAgent` 既不含 `Mac` 也不含 `Linux`」时成立（Node 环境恰好满足）；换成 jsdom 或在 macOS 浏览器测试环境运行即变红。另两个用例连续改写模块级 `hostPlatform`，失败时会污染后续用例。 | `standards/_common.md` 11「测试不依赖执行顺序、真实时钟、外部网络、全局状态」 | 用例内用 `try / finally` 临时替换 `globalThis.navigator` 或直接断言返回值落在 `windows` / `macos` / `linux` 三者之内；`setHostPlatform(null)` 的复位放入 `afterEach` |
| R-007 | minor | `web/src/stores/ui.test.ts:24-30` | 「关闭清空查询、保留大小写开关」只验证了清空查询：该用例起始 `caseSensitive` 为 `false`，`closeFind` 即便把大小写一起重置成 `false` 也照样通过，验收点未被断言。 | `TASK-0020/task.md` 偏离 6 的口径；`standards/_common.md` 11 | 补一条用例：`openFind` → `toggleFindCase` → `closeFind`，断言 `{ open: false, query: '', caseSensitive: true }` |
| R-008 | minor | `web/src/shell/terminal/keys.ts:55-66` | `shouldCopySelection` 已无生产调用者（`TerminalView` 的临时直判随本任务移除，复制改由 `term.copy` 动作承担），现在只剩测试在引用，属死导出。 | `standards/_common.md` 1「最小暴露」 | 删除该函数与 `keys.test.ts` 的 `shouldCopySelection` 分支；若判定 PU-015 还会用到，改为在注释写明保留理由与承接单元 |
| R-009 | minor | `web/src/actions/key.ts:522-533` | IME 状态是窗口级布尔，只由 `compositionstart` / `compositionend` 维护；一旦 `compositionend` 丢失（输入框在组合中消失、标签切换、窗口失焦），`composing` 会永久为真，此后所有快捷键失效且无任何提示。 | `standards/_common.md` 8「确定性与并发」（共享状态必须写明同步策略与生命周期）、6「错误处理」（不吞错） | 在 `window` 的 `blur` 事件里把 `composing` 复位为 `false`，并在 `installKeyBindings` 的注释写明该状态的生命周期；`resolveKey` 已有 `event.isComposing` 兜底，两处不冲突 |

### 3.1 已知偏离与待确认项判定

| 序号 | 偏离 / 待确认 | 判定 | 依据与说明 |
| --- | --- | --- | --- |
| 1 | 用户绑定运行期按 `EMPTY_USER_BINDINGS` 空表接入，存储、上限与冲突提示归 PU-015 | 接受 | `KeyContext.userBindings` 与 `KeyRouterOptions.userBindings` 已经预留，`findAction` 按 `source` 分派，PU-015 只换数据源不改签名。附注：当前 `userBindings` 在 `Shell` 安装时被闭包捕获，PU-015 若用 `useState` 直接传入不会生效，须改成 getter（与 R-002 的注入方式同一处改动），建议 PU-015 开工时一并处理 |
| 2 | 出厂绑定命中未接线动作（44 条）时视为未命中、不拦截按键 | 接受 | 复核实现：`isUsable` 为假时在 `findAction` 内 `continue`，既不 `preventDefault` 也不 `stopPropagation`，与「视为未命中」一致；且裸 `Ctrl` 分支在其之前，不会误伤远端输入。`PL-0001` 台账「未接线动作不拦截按键」已登记为已接受，承接「各接线单元（PU-017 起）」 |
| 3 | 平台值优先读宿主 `app_info`，UA 兜底保留到 S9 启动链路接入 | 接受 | `toPlatformId` 对未知值返回 `null` 再回落 UA，属运行时校验，符合「边界必须运行时校验」；`AppInfo.platform` 取 `std::env::consts::OS`，取值与 `PlatformId` 三值一致。台账「菜单与按键的平台兜底」已登记（承接 PU-025）。读取方式的隐式全局问题另见 R-002，与兜底本身无关 |
| 4 | `FocusArea` 只区分 `pane` / `panel` / `toolbar` / `dialog` / `none`，未细分左右底面板 | 有条件接受 | 不细分 `panel:left` / `panel:right` / `panel:bottom` 可以在 PU-018 补齐，本任务无面板视图可聚焦，可接受。但 `toolbar` 与 `none` 在运行期根本没有来源、且用 `panel` 兜底放行面板作用域动作，是另一件事，见 R-001，需在 PU-018 落地前收口 |
| 5 | `DD-0001` 2.2 写的 `actions/keys.ts` / `actions/resolve.ts` / `terminal/input.ts` 与实际落点 `actions/key.ts` / `shell/terminal/keys.ts` 不一致 | 接受 | 台账「实现设计 2.2 文件树命名与实际布局不一致」已登记，承接 PU-030 设计回写批次。职责切分（`actions/key.ts` 管归一与解析、`shell/terminal/keys.ts` 管终端归属）与 DD 4.3.4 语义等价，回写时按实际文件名与职责改即可 |
| 6 | 查找条状态迁入 `useUiStore`（API-113），按标签键各存一份，关闭清空查询、保留大小写开关 | 接受 | `DD-0001` 5.4 的 API-113 明确 `useUiStore` 持有「查找条」，4.3.5 规定视图内部状态只按运行期记忆、不落盘，实现与之一致；关闭只清 `query`、保留 `caseSensitive`，符合任务口径。缺口是用例未断言「保留大小写」，见 R-007 |
| 7 | 无 jsdom 与 testing-library，`installKeyBindings` 与焦点判定只有纯函数用例与构建校验；是否必须真机补验裸 `Ctrl+W` 与 `Ctrl+C` 有选区复制 | 有条件接受：必须补验 | 判为必须。理由是纯函数用例证明不了「捕获阶段先于 xterm」与「`preventDefault` 真正阻断 `0x03`」这两件本任务最关键的行为，而它们恰好是本任务唯一的新增全局拦截点。补验范围建议扩到四条按键（另加 `Ctrl+Shift+W` 关标签、`Ctrl+Shift+F` 开查找条），成本几乎为零且覆盖同一路由。组件级用例基建维持台账「终端查找的交互用例基建」另开任务，不在本任务补；若 OWNER 本任务不做真机补验，须在台账新增一条由 PU-015 承接，不得视为已覆盖 |

## 4 规范执行情况

| 规范章节 | 结果 | 关联问题 |
| --- | --- | --- |
| 语言「不可让渡的硬约束」（逐条） | 通过 | 八条逐条核对：`web/tsconfig.json` 已开 `strict`、`noImplicitAny`、`strictNullChecks`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`；无 `any` / `@ts-ignore` / 双重断言；外部输入 `AppInfo.platform` 经 `toPlatformId` 收窄后才当内部类型用；Promise 全部 `await` 或 `.catch`；无 `var`、无 `==`；`installKeyBindings` 的监听器、`TerminalView` 的定时器与订阅成对注销；导出常量均为 `as const`、`Object.freeze` 或只读类型（`EMPTY_USER_BINDINGS` 的运行期可变性归入 R-002）；无 `eval`、无拼接 HTML。`eslint.config.js` 未放宽任何规则 |
| 设计与依赖 | 通过 | 归一（`normalizeCombo`）、事件折算（`comboFromEvent`）、解析（`resolveKey`）、路由（`installKeyBindings`）、终端归属（`keys.ts`）、UI 状态（`ui.ts`）六处职责单一；新增键位靠注册表数据驱动，没有给既有函数堆 `if` 分支 |
| 依赖注入与共享状态 | 有问题 | R-002（模块级可变量与隐式读取、渲染期时序）、R-001（焦点判定靠 DOM 选择器且默认兜底） |
| 结构与括号 / 命名 | 通过 | 全部语句体带大括号、K&R 风格；`resolveKey` 30 行内、`installKeyBindings` 约 47 行，早返回贯穿；`TerminalView` 主效应较长属既有结构且本次净减；命名表意，测试名多为「给定—当—则」式 |
| 常量与魔法值 | 通过 | 修饰键顺序、主键清单、`KeyboardEvent.code` 映射、作用域表、UA 片段、中键 `button`、`--t-find*` 令牌均已常量化；`'A'` / `'Z'` / `'0'` / `'9'` 属字符区间边界，可接受 |
| 错误处理 | 有问题 | R-009（IME 布尔无退出兜底）；`toPlatformId` 静默回落 UA 属显式兜底而非吞错，记录通过 |
| 资源与内存 | 通过 | 路由返回卸载函数并在 `Shell` 的 effect 里返回；`TerminalView` 的 ack 帧、尺寸定时器、`ResizeObserver`、插件订阅、控制器登记与 `forgetFind` 都在同一边界的 cleanup 释放 |
| 确定性与并发 | 有问题 | R-002（渲染期读模块状态晚一拍）、R-006（用例断言受 UA 影响） |
| 安全 | 通过 | 无硬编码密钥与内网地址；新增 DOM 写入只有一个 `data-focus-area` 属性；焦点判定只读选择器、不解析外部文本；无 `innerHTML` / `eval` / 新依赖 |
| 测试与提交（含静态检查） | 有问题 | R-005（路由与焦点判定零自动化用例）、R-006、R-007（验收点未断言）、R-008（死导出）。静态检查实测：`tsc --noEmit` 0 error、`eslint .` 0 error、256 条用例通过、`npm run build` 通过，均为真跑而非关闭告警 |

## 5 结论

- 结论：通过。
- blocking 问题数：0。
- minor 问题数：9。
- 遗留项处理：九条 minor 全部不阻塞 G4，不要求整改后复评。建议分批关闭——R-004、R-008 随 PU-015 首批提交顺带整改（同文件小改动，10 分钟内）；R-006、R-007 随下一次触及测试的文件补用例；R-001 随 PU-018、R-002 随 PU-025、R-003 待 `DD-0001` 回写批次、R-009 可在任一后续单元顺手补；R-005 的真机四条按键须在 G4 确认前完成并在此处补记结果，若不做则由 PU-015 承接并补台账。另：本次评审未发现实现与 `FR-033`、`DD-0001` 4.3.3 / 4.3.4 / 4.3.5、`TP-033` 的口径冲突，五级解析顺序、裸 `Ctrl` 归属、组合键归一、对话框与终端作用域判定均与设计一致；`TP-061` 中「文件列表聚焦后 `F5` 刷新」与「面板聚焦时快捷命令仍发原会话」两条在 S6 无法验证，随 PU-018 / PU-023 落地。
- OWNER 一句话确认：确认 G4 通过，并同意九条 minor 按上一行的分批约定处置、真机四条按键在 G4 确认前后补记。

## 6 OWNER 确认与整改批次

OWNER 于 2026-11-27 确认：「确认 G4 通过，并同意九条 minor 按分批约定处置，真机四键在确认前后补记。」

| 问题 | 处置批次 | 承接 |
| --- | --- | --- |
| R-001 焦点兜底越权 | 随面板落地收口 | PU-018 |
| R-002 平台值隐式读取与时序 | 随设置与平台链路收口 | PU-025 |
| R-003 `Ctrl+Shift+C` 与 `Cmd+C` 的机制占用 | 随设计回写批次二选一 | PU-030 |
| R-004 追溯行、R-008 死导出 | PU-015 首批顺带整改 | PU-015 |
| R-005 路由层真机四键补验 | 待 OWNER 补记；未补则由 PU-015 承接 | OWNER / PU-015 |
| R-006 用例依赖 Node UA、R-007 大小写保留未断言 | 下一次触及测试的单元 | 后续单元 |
| R-009 IME 状态无退出兜底 | 任一后续单元顺手补 | 后续单元 |

真机四键补记（裸 `Ctrl+W` 下发远端、`Ctrl+C` 有选区复制/无选区中断、`Ctrl+Shift+W` 关标签、`Ctrl+Shift+F` 开查找条）：待 OWNER 实测后在此追加结果。

## 7 变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 0.1 | 2026-11-27 | 初稿（基于模板 v1.0）：新会话评审，未读 `work-log.md` 实现过程；实跑 tsc / eslint / 256 条用例 / 构建，核对注册表与接线实数，输出 0 条 blocking 与 9 条 minor，并逐条判定 7 项已知偏离 | code-reviewer |
| 1.0 | 2026-11-27 | OWNER 确认 G4 通过，状态改 `confirmed` 并升 1.0；登记九条 minor 的整改批次与真机四键补记待办 | task-coordinator |

## 8 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：门禁与追溯前置检查、问题分级、规范执行表（先语言硬约束、后通用各节）、结论二选一 |
