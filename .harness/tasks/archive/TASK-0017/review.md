---
template_version: 1.0
doc_id: RV-0004
doc_type: review
stage: S4
status: review
stakeholder: OWNER
related_tasks: ["TASK-0017"]
reviewed_scope:
  - web/src/actions/registry.ts
  - web/src/actions/registry.test.ts
  - web/src/actions/menu.ts
  - web/src/actions/menu.test.ts
  - web/src/locales/index.ts
  - web/src/locales/zh-CN.json
based_on: ["REQ-0001", "ARCH-0001", "DD-0001"]
reviewer: code-reviewer
version: 0.1
updated: 2026-11-26
---

# 代码评审：S6 动作面：动作注册表与菜单模型（FR-034、FR-038）

## 1 评审范围

| 类型 | 路径 / 模块 | 说明 |
| --- | --- | --- |
| 源码 | `web/src/actions/registry.ts` | 72 条动作声明、动作域到菜单映射、声明级校验与模块加载断言 |
| 测试 | `web/src/actions/registry.test.ts` | 17 条用例：完整性、键位注入与七类校验分支 |
| 源码 | `web/src/actions/menu.ts` | 六个一级菜单、直接条目与二级子菜单、启用与勾选态、按平台取键位 |
| 测试 | `web/src/actions/menu.test.ts` | 9 条用例：菜单顺序、条目归位、勾选态、平台键位 |
| 源码 | `web/src/locales/index.ts` | 新增 `hasMessage`，供声明级校验使用 |
| 文案 | `web/src/locales/zh-CN.json` | 仅本次新增的 81 条（73 条 `action.*` 与 8 条 `menu.sub.*`） |

未覆盖范围：

- 菜单渲染、悬停展开与右键菜单接线属 PU-016，FR-034 的「悬停展开、移开收起」与 FR-038 的「四类入口同源」不在本次判定范围，本次只判定注册表与菜单模型本身。
- 组合键解析、归一与冲突提示属 PU-014；命令面板属 PU-017；面板、工具栏与焦点状态属 PU-016 与 S7。上述能力缺失不按缺陷计。
- `web/src/shell/layout/tree.ts`、`web/src/stores/{layout,prefs,sessions}.ts` 只作为「启用条件读到什么」的证据引用，未逐行复核。
- 本次为独立会话，只读需求、设计、规范与代码，未读 `work-log.md` 的实现过程记录。

## 2 门禁与追溯检查

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| G1 需求已确认 | 是 | `REQ-0001` v1.11，`status: confirmed`，`confirmed_at: 2026-11-25` |
| G2 设计已确认 | 是 | `DD-0001` v1.5，`status: confirmed`，`confirmed_at: 2026-11-25`；2026-11-26 的终端查找回写属 `TASK-0016` 既有事务，本次以其现状为准 |
| 代码标注 `Ref: TASK-xxxx/FR-xxx` | 是 | `registry.ts:2`、`menu.ts:2` 均有 `TASK-0017 / FR-034、FR-038、DD-0001 4.3.4`；测试文件无 `Ref`，与本仓库既有测试惯例一致 |
| 引用的需求 ID 真实存在 | 是 | FR-034、FR-038 在 `REQ-0001` 中存在且已确认；`DD-0001` 4.2.2、4.3.4 与 TP-034 均存在 |
| 实现与实现设计的接口契约一致 | 否 | 72 条动作的标识、菜单落位、作用域、默认键位与 4.3.4 动作表逐行一致；但 4.3.4 的「动作域与菜单」映射表与动作表自身矛盾（`app`、`session` 两行），代码同时落了两份口径，见 R-001 与偏离判定② |

## 3 问题清单

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| R-001 | minor | web/src/actions/registry.ts:92-106 | `DOMAIN_MENUS` 是导出的声明式映射，全仓零引用，且与同一个文件里的实际落位矛盾：`app` 声明为「文件、帮助」，而 `app.command-palette` 落在 `view`（246-252 行）；`session` 声明为「会话」，而 `session.next-tab`、`session.prev-tab` 落在 `view/tabs`（298-313 行）。`validateRegistry` 从不与它比对，两份口径只会随时间继续漂移 | `DD-0001` 4.3.4：动作表是「动作清单的唯一来源」，映射表是它的汇总；`_common.md` 1 设计与依赖「显式优于隐式」「最小暴露」 | 删除该导出（落位信息已由每条 `menu` 字段承担）；确需保留则改为从 `ACTION_DESCRIPTORS` 派生，并在模块加载时断言 `placement.menu` 属于该域映射。若保留声明式表，必须先按偏离②回写 4.3.4，再让校验比对它 |
| R-002 | minor | web/src/actions/registry.ts:122-123、574-580、674-676、117 | 出厂绑定校验的粒度比 4.3.4 的口径宽：裸 `Ctrl` 例外按「动作」豁免而非「动作 + 组合」，`term.copy` 若再声明 `Ctrl+Q` 也会通过；`FUNCTION_KEY_PATTERN` 允许 `F13` 至 `F24` 不带修饰键，而 4.3.4 规定出厂绑定只用 `F1` 至 `F12` 与平台键。现有数据未触发，但验收判据写的是「除 `term.copy` 的 `Ctrl+C` 外」 | `DD-0001` 4.3.4 动作表 `term.copy` 行「出厂唯一的裸 Ctrl 绑定，语义见 4.3.3」与「按键解析顺序」第 5 条；TP-034 判据；`task.md` 验收标准第 5 条 | 例外改二元组 `{ id: 'term.copy', combo: 'Ctrl+C' }`，条件写成 `!(id === 例外.id && combo === 例外.combo)`；出厂绑定的裸功能键限 `F1` 至 `F12`（解析层的 `F1` 至 `F24` 不受影响）。补两条用例：`term.copy` + `Ctrl+Q` 应失败、`term.copy` + `Ctrl+C` 应通过 |
| R-003 | minor | web/src/actions/registry.ts:729；web/package.json:15 | 一致性断言只发生在运行时模块加载期与单测中：`build` 只有 `tsc --noEmit` 与 `vite build`，两者都不执行模块顶层语句，因此缺一条文案键或出现键位冲突时，构建仍然成功，缺陷会以「浏览器一加载就抛错」的形式暴露给使用者 | TP-034 判据「构建期断言失败并列出问题项」；`DD-0001` 4.3.4「注册表在模块加载时构建一次」（只约束构建时机，不替代构建期把关） | 在 `build` 脚本前置一条校验（`vitest run src/actions` 或独立的 node 校验脚本，复用 `validateRegistry` 与 `hasMessage`）；运行时断言保留作兜底，不与构建期检查二选一 |
| R-004 | minor | web/src/actions/registry.ts:329-335 | `session.encoding-utf8` 没有 `checkedWhen`，菜单里不会出现勾选态；`SessionTab`（web/src/stores/sessions.ts:26-49）也没有编码字段，当前确实读不到状态。该缺口不在 `task.md` 已登记的三项偏离枚举内（登记的是焦点、选区、面板与工具栏），属未留痕的缺失 | `DD-0001` 4.3.4 动作表 `session.encoding-utf8` 行「勾选态读当前编码」；`task.md` 4 已知约束 | 二选一并在 `task.md` 变更记录留痕：①登记「编码勾选态随编码切换恢复再接」（首版仅 UTF-8，无状态可读）；②按首版唯一编码给 `checkedWhen` 恒真，并注明依据。倾向①，与 `session.encoding-gbk` 首版不启用的口径一致 |
| R-005 | minor | web/src/actions/registry.ts:336-342 | `enabledWhen: () => false` 用裸布尔表达「首版不启用」这一业务语义，读代码的人只能靠上下文猜它的含义与撤销条件 | `_common.md` 5 常量与魔法值「布尔字面量不得直接表达业务语义，改用有名字的常量、枚举或方法」 | 抽 `const ALWAYS_DISABLED = (): boolean => false;` 或命名函数 `encodingGbkEnabled`，声明处引用并在注释写明「编码仅 UTF-8，切换恢复后启用」 |
| R-006 | minor | web/src/actions/registry.test.ts:79-178 | 四条校验分支没有用例：同一动作内组合键重复（`registry.ts:663-667`）、`defaultCombos` 与 `platformCombos` 同时声明（653-655）、修饰键顺序与未知修饰键（600-611）、`tun` 域豁免域覆盖（694-700）。其余分支正常与异常路径齐备 | `_common.md` 11 测试与提交「覆盖正常 / 边界 / 异常三条路径」；`js-ts.md` 4 测试 | 每条补一个用例，共 4 条；`tun` 一条断言「无菜单落位也不报错」，与现有 `shouldReportDomainWhenNoMenuPlacement` 成对 |
| R-007 | minor | web/src/locales/zh-CN.json:90 | `action.unavailable`（「当前不可用」）全仓零引用，既不是注册表动作的标题键，也还没有任何消费方；提交信息里的「81 条」把它算进去了 | `_common.md` 1 设计与依赖「最小暴露」；`task.md` 3 范围边界（只加本次需要的文案） | 由 PU-017 在命令面板「置灰并说明原因」时消费，或本轮删除；两种情况都建议在 `task.md` 变更记录写一句归属 |

## 4 偏离判定

| 偏离（评审提示词） | 判定 | 说明与条件 |
| --- | --- | --- |
| ① `enabled_when` / `checked_when` 只实现当前状态切片能判定的部分（标签、分屏、会话相位、主题、缩放），焦点、选区、面板与工具栏状态留到 PU-016 与 S7 | 接受 | 已逐条核对：标签数、分屏数、会话相位、`suspect`、主题、缩放六类条件与 4.3.4 动作表的「启用条件」列一致（299-313、321-342、411-452、485-515 行）；置灰不隐藏的做法符合 4.3.4「`enabled_when` 为假的项置灰但不隐藏」。条件：枚举漏了「编码勾选态」一项，须按 R-004 补登记，否则关单后无人承接 |
| ② 4.3.4 映射表写 `app` 域落在「文件、帮助」，动作表里 `app.command-palette` 落在「视图」；实现按动作表逐条落位，校验只要求「每个域至少落在某个一级菜单」 | 需要回写设计，实现接受 | 判定实现正确：4.3.4 明写动作表是唯一来源，逐行比对 72 条无一处偏离动作表，`app.command-palette` 在「视图」与 FR-034 的「菜单项与命令面板同源」一致；若按映射表把它挪到「文件」，命令面板入口就与同族视图动作分家。映射表本身有两处过期：`app` 行漏「视图」，`session` 行漏「视图 / 标签」（`session.next-tab`、`prev-tab`，见动作表）。回写内容：4.3.4 映射表 `app` 改「文件、帮助、视图」，`session` 二级补「标签」，并在变更记录留一行。登记：`PU-030` 的交付内容目前只写「S1 三处偏离与双击语义」，须补上本条，并在 `docs/04-implementation-plan.md` 的偏离台账新增一行指向 `PU-030`；按 `RV-0003` 的口径，文档回写不阻塞本轮结论，但须在归档前收口 |
| ③ `win.close-window` 的 `Alt+F4` / `Cmd+W` 用 `platformCombos` 表达，属声明级平台注入，未实现平台探测的宿主注入 | 接受 | 4.3.4 映射表对 `win` 域的要求是「关闭窗口的 `Alt+F4` 由平台注入，macOS 显示 `Cmd+W`」，声明层已经按平台给出取值，`defaultCombosFor` 是唯一取键入口且被菜单模型复用，不构成第二事实源。宿主能力注入属 4.2.2「平台能力」与 S9 范围，本任务不该提前实现。条件：`menu.ts:47-60` 的 `currentPlatform` 是 UA 嗅探兜底，只能用于菜单显示；PU-014 的按键解析必须改读宿主下发的平台值，S9 落地后删除该兜底，届时一并核对 |

## 5 规范执行情况

| 规范章节 | 结果 | 关联问题 |
| --- | --- | --- |
| 语言「不可让渡的硬约束」：`strict` 全开（含 `noImplicitAny`、`strictNullChecks`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`） | 通过 | `web/tsconfig.json:8-12` 四项均在，另开 `noUnusedLocals`、`noUnusedParameters` |
| 语言「不可让渡的硬约束」：禁 `any` / `@ts-ignore` / 双重断言 | 通过 | 范围内检索 `any`、`as any`、`@ts-ignore`、`@ts-expect-error`、`as unknown as` 均 0 命中；`PlatformCombos`、`ActionMenuPlacement` 均为只读结构 |
| 语言「不可让渡的硬约束」：边界运行时校验 | 通过 | 本任务无 IPC / JSON 输入边界；`zh-CN.json` 是构建期静态资源，缺键由 `hasMessage` 显式判定而非当作存在 |
| 语言「不可让渡的硬约束」：Promise 不悬空、资源成对释放 | 通过 | 无新增 Promise、定时器、监听器；`enabledWhen` 是同步读快照 |
| 语言「不可让渡的硬约束」：禁 `var` / `==`、不导出可变对象 | 通过 | 全为 `const` 与 `===`；`ACTION_DESCRIPTORS` 经 `Object.freeze` 导出，`MENU_ORDER`、`DOMAIN_MENUS` 为只读类型 |
| 语言「不可让渡的硬约束」：前端安全 | 通过 | 无 `eval`、`new Function`、`innerHTML`；文案走键名取值 |
| 设计与依赖 | 有问题 | R-001（`DOMAIN_MENUS` 是零引用且与落位矛盾的第二事实源）；其余部分：动作声明表驱动、校验用注入的 `messageExists`、`menu.ts` 只消费注册表，符合开闭与依赖倒置 |
| 依赖注入与共享状态 | 通过 | 无新增全局可变状态；`enabledWhen` 经 store 的 `getState()` 读快照，不订阅、不缓存，构建模型时读一次，结果确定 |
| 结构与括号 / 命名 | 通过 | K&R 大括号与卫语句齐备；常量 `UPPER_SNAKE_CASE`、函数 `camelCase`、类型 `PascalCase`；测试名 `shouldXxxWhenYyy`，与仓库既有风格一致；公开函数均有契约注释 |
| 常量与魔法值 | 有问题 | R-005（`() => false` 裸布尔）；`ZOOM_MIN`、`ZOOM_MAX`、`ZOOM_DEFAULT`、`MAX_COMBOS_PER_ACTION` 已常量化 |
| 错误处理 | 通过 | `ActionRegistryError` 继承 `Error` 并携带逐条问题项，消息含动作标识与组合键上下文；无空 catch、无吞错 |
| 资源与内存 | 通过 | 无分配型资源；注册表在模块加载时构建一次，不重复构建 |
| 确定性与并发 | 通过 | 菜单顺序取 `MENU_ORDER` 与注册表声明序，不依赖对象键顺序；校验遍历顺序即声明序，问题清单用 `Set` 去重后按插入序输出，结果可复现 |
| 安全 | 通过 | 无硬编码密钥、无外部输入拼接 |
| 测试与提交（含静态检查） | 有问题 | R-006（四条校验分支无用例）；静态检查本身全绿，见下节 |

### 5.1 静态检查实跑

| 检查 | 结果 |
| --- | --- |
| `npx tsc --noEmit`（`web/`） | 0 error |
| `npx eslint src/actions src/locales` | 0 error，0 warning |
| `npx vitest run src/actions` | 26 条通过（`registry.test.ts` 17 条、`menu.test.ts` 9 条） |
| `npx vitest run`（`web/` 全量） | 17 个文件、177 条通过，模块加载断言未影响其它模块 |
| 范围内检索 `eslint-disable`、`@ts-ignore`、`@ts-expect-error`、`as any`、`as unknown as` | 0 命中 |
| 四个审查源文件的单行长度 | 无超过 120 字符的行 |
| 72 条声明与 4.3.4 动作表逐行比对 | 标识、菜单位置、作用域、默认键位、启用条件五列无偏离；表行数 72，声明数 72 |

## 6 结论

- 结论：通过
- blocking 问题数：0
- minor 问题数：7（R-001 至 R-007）
- 遗留项处理：
  - R-001、R-002、R-003 建议本轮顺手修完：改动都在 `registry.ts` 三处与 `package.json` 一行，加两条用例，成本低于另起一轮；修完不需要再开评审（均为 minor，且不改变对外契约）。
  - R-004 必须在 `task.md` 变更记录补一行登记，否则「编码勾选态」在关单后无人承接。
  - R-005、R-006 可与 R-001 同轮改；R-007 由 PU-017 消费或本轮删除，二选一。
  - 偏离②的设计回写登记到 `PU-030` 并在 `docs/04-implementation-plan.md` 的偏离台账新增一行；按 `RV-0003` 的口径不阻塞本轮结论，归档前收口。
  - 偏离③的条件（`currentPlatform` 只在菜单显示使用，PU-014 改读宿主平台值）由 PU-014 与 S9 承接。
  - FR-034 的悬停展开、FR-038 的右键同源由 PU-016 真机验收，与本结论无先后依赖。
- 需 OWNER 确认的一句话：TASK-0017 评审通过、blocking 为 0，72 条动作与六个菜单模型和 `DD-0001` 4.3.4 动作表逐行一致，7 条 minor 建议本轮顺手修，4.3.4 映射表的 `app` 与 `session` 两行回写挂 PU-030，可直接进入 PU-016。

## 7 变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 0.1 | 2026-11-26 | 初稿（基于模板 v1.0）：新会话评审，未读 `work-log.md` 实现过程；实跑 `tsc`、`eslint`、`vitest`（单目录 26 条、全量 177 条）并逐行比对 72 条动作与 4.3.4 动作表 | code-reviewer |

## 8 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：门禁与追溯前置检查、问题分级、规范执行表（先语言硬约束、后通用各节）、结论二选一 |
