---
template_version: 1.0
doc_id: RV-0003
doc_type: review
stage: S4
status: review
stakeholder: OWNER
related_tasks: ["TASK-0016"]
reviewed_scope:
  - web/src/shell/terminal/search.ts
  - web/src/shell/terminal/search.test.ts
  - web/src/shell/terminal/FindBar.tsx
  - web/src/shell/terminal/TerminalView.tsx
  - web/src/styles/shell.css
  - web/src/styles/tokens.css
  - web/src/locales/zh-CN.json
based_on: ["REQ-0001", "ARCH-0001", "DD-0001"]
reviewer: code-reviewer
version: 0.1
updated: 2026-11-26
---

# 代码评审：S4 终端完善：终端全文搜索（FR-043）

## 1 评审范围

| 类型 | 路径 / 模块 | 说明 |
| --- | --- | --- |
| 源码 | `web/src/shell/terminal/search.ts` | 快捷键识别、令牌取色、搜索选项、计数文案 |
| 源码 | `web/src/shell/terminal/FindBar.tsx` | 查找条组件：输入、计数、Aa、上一个/下一个、关闭 |
| 源码 | `web/src/shell/terminal/TerminalView.tsx` | 查找相关改动：打开、输入即搜、跳转、leave-ready 收起、关闭清除 |
| 样式 | `web/src/styles/shell.css` | `.findbar` 系列，位置与层级、不参与布局 |
| 样式 | `web/src/styles/tokens.css` | `--t-find`、`--t-find-active`、`--find-w`、`--find-count-w`，以及浅色主题覆盖 |
| 文案 | `web/src/locales/zh-CN.json` | `term.find.*` 五个键 |
| 测试 | `web/src/shell/terminal/search.test.ts` | 13 条用例：快捷键、选项、计数文案 |

未覆盖范围：

- `web/src/shell/terminal/instance.ts` 不在本次评审范围，仅作为「终端实例当前配色」的证据引用（第 13 至 19 行的固定深色 `THEME`）。
- 终端实例创建、帧解析、ack、复制粘贴、断线提示等既有逻辑不在本次范围，未复核。
- 组件级交互用例的基建（jsdom / testing-library）不在本任务范围，见「偏离判定」①与结论的遗留项。
- 本会话未建真机环境；FR-043 的 5 处命中、逐个跳转与浅色主题观感由 OWNER 真机验收，与本次结论分开。

## 2 门禁与追溯检查

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| G1 需求已确认 | 是 | `REQ-0001` v1.11，`status: confirmed` |
| G2 设计已确认 | 是 | `DD-0001` v1.4，`status: confirmed` |
| 代码标注 `Ref: TASK-xxxx/FR-xxx` | 是 | `search.ts`、`search.test.ts`、`FindBar.tsx` 文件头均含 `Ref: TASK-0016 / FR-043`；`TerminalView.tsx` 第 3 行补了本任务引用 |
| 引用的需求 ID 真实存在 | 是 | FR-043 在需求文档中存在且已确认；引用的 DD-0001 4.3.3「其它交互」与 4.3.4 的 `term.find` 行均存在 |
| 实现与实现设计的接口契约一致 | 否 | 查找行为与 4.3.3「其它交互」、4.3.4 `term.find` 的键位与启用条件一致；但查找条状态的归属与 4.3.1 切片表、5.4 `API-113` 不一致，见 R-003 |

## 3 问题清单

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| R-001 | blocking | web/src/styles/tokens.css:114-116 | 浅色主题把 `--t-find` 反相为 `#ffe9a8`、`--t-find-active` 反相为 `#2f6fed`，但终端实例在当前切片仍是固定深色配色（`instance.ts:13-19`，背景 `#11151c`、前景 `#d7dde7`），且 `--t-bg`、`--t-fg` 等终端令牌没有浅色覆盖。xterm 的装饰只画背景、不改文字色，因此浅色主题下命中文字为浅灰配浅黄，对比度约 1.1:1，命中位置内的字符不可辨认；主题模式出厂为跟随系统，浅色系统上启动即进入该状态 | DD-0001 4.3.3「装配」要求终端外观取终端配色、偏好随 S9 接入；FR-043 验收为「应高亮 5 处并可逐个跳转」，命中不可辨认时该验收不成立；`tokens.css:79` 自身写明终端配色由主题服务覆盖 | 二选一：①S4 期间不给终端类令牌做应用主题反相，`--t-find` 保持深色主题值（浅色主题的查找高亮随 S9 终端主题一起给），只保留 `--find-w`、`--find-count-w` 这类与主题无关的尺寸令牌；②把查找高亮并入终端配色集合（与 `--t-bg` 同一层、同一份覆盖条件），浅色覆盖随终端浅色主题一起出现。任选其一后回写 DD-0001 4.3.3 或 4.3.7 的令牌取用说明 |
| R-002 | minor | web/src/shell/terminal/search.ts:63 | 快捷键判定用 `event.key.toLowerCase() === 'f'`，主键取的是字符键位而非物理键位。非拉丁布局（俄文、希腊文、部分中文输入法切到英文前的布局）下按 `Ctrl+Shift+F` 得到的是该布局的字母，查找条打不开；`FindChord` 也未声明 `code` 字段 | DD-0001 4.3.4「组合键的规范形式」：主键取物理键位、按 `KeyboardEvent.code` 归一，字母不分大小写 | `FindChord` 增加 `readonly code: string`，判定改为 `event.code === 'KeyF'`（`key` 仅作无 `code` 环境的回退，如 `'f'` 或 `'F'`）；测试补两条：俄文布局 `code='KeyF'`、`key='а'` 应命中，`code='KeyV'` 不命中。S6 接入注册表后这段判定整体删除 |
| R-003 | minor | web/src/shell/terminal/TerminalView.tsx:68-73 | 查找条的开关、查询、大小写与计数全部用组件内 `useState` 持有，而设计把查找条列入 `ui` 切片的持有字段（`API-113 useUiStore`）。该归属差异不在已登记的四条偏离内 | DD-0001 4.3.1 切片表的 `ui` 行；5.4 `API-113` 的「命令面板、查找条、对话框、通知、拖拽预览」 | 二选一：①S6 收敛 `term.find` 进注册表时一并迁入 `useUiStore`，本任务不提前实现该切片；②保持组件内状态，在 `task.md` 变更记录登记偏离并回写 4.3.1 与 `API-113`（说明查找条随终端视图，一标签一份） |
| R-004 | minor | web/src/shell/terminal/search.ts:71-79 | `readFindColors` 是新增的导出函数，但没有任何用例；同文件其余三个纯函数都有覆盖，「令牌缺失返回空串」这条退化路径完全未验证 | `.harness/standards/_common.md` 11 测试与提交「每个改动都带可运行测试，覆盖正常 / 边界 / 异常」；`js-ts.md` 4 测试 | 补两条用例：`vi.stubGlobal('getComputedStyle', ...)` 返回四个令牌值时逐项断言；令牌全部返回空串时断言四项均为 `''`（即高亮退化为无背景） |
| R-005 | minor | web/src/locales/zh-CN.json:40-44 | 新增的 `term.find.*` 五个键使用了 `term.` 前缀规则，但 `DD-0001` 6.4 已声明的规则只有 `action.`、`error.`、`state.`、`dialog.`、`panel.`，且该节写明「新增规则先写进本节再落代码」；仓库里 `term.menu.*` 已先行使用同一前缀 | DD-0001 6.4 本地化文案键 | 由 PU-030 回写 6.4，补 `term.<区域>.<项>` 前缀规则（区域取 `menu`、`find` 等），并说明该前缀已存在于既有代码 |
| R-006 | minor | web/src/shell/terminal/search.test.ts:1-90 | 13 条用例全部落在纯函数层，查找条的可见交互（`Enter` 下一个、`Shift+Enter` 上一个、`Esc` 关闭并清除、Aa 切换后计数变化、关闭后计数归零）没有组件级断言；`DD-0001` 7.2 已把组件级测试的层级定为 `vitest` + testing-library，但 `package.json` 未安装 jsdom 与 testing-library，7.3 也没有 FR-043 的 TP 条目可引用。属仓库级基建缺口，非本任务引入 | DD-0001 7.2 测试层级；7.3 测试要点；`.harness/standards/_common.md` 11 测试与提交 | 本任务不扩范围安装依赖；由 PU-030 回写 7.3（补 FR-043 的 TP 与判据）并另开测试基建任务安装 jsdom 与 testing-library，届时按 TP 补交互用例。若 OWNER 认为「无交互用例」不可接受，可将本条升级为 blocking 并要求同轮补 |

## 4 偏离判定

| 偏离（评审提示词） | 判定 | 说明与条件 |
| --- | --- | --- |
| ① DD-0001 7.3 缺 FR-043 的 TP 条目，以 `search.test.ts` 的 13 条用例覆盖，建议 PU-030 回写 | 接受 | 7.3 章首要求「切片完成判据、评审留痕与缺陷单引用编号」，缺 TP 则 FR-043 的验收没有可引用的判据，属设计侧缺口而非代码缺陷；13 条用例覆盖了快捷键、选项、计数三类纯逻辑。条件：PU-030 回写 7.3 时补 TP（判据至少含 5 处命中、逐个跳转、Aa 切换后计数变化、关闭后高亮清除），并与 R-005、R-006 一起处理；回写完成是关单前置 |
| ② 动作注册表与五级按键解析在 S6（PU-013、PU-014）落地，本任务在 `TerminalView` 内直接识别 `Ctrl+Shift+F` | 接受 | 与 `task.md` 范围边界、4.3.4 的最终形态一致，临时直连不改变 FR-043 的可验收性。条件：临时识别仍须遵守 4.3.4「组合键的规范形式」，故 R-002 不随之豁免；若 OWNER 决定把物理键位归一也推迟到 S6，需在 `task.md` 登记为已知限制（非拉丁布局下快捷键失效） |
| ③ 查找仅在会话 `ready` 时可用，离开 `ready` 自动收起并清除高亮 | 接受 | 与 4.3.4 动作表 `term.find` 的启用条件（终端聚焦、会话处于 `ready`）一致；离开 `ready` 收起并 `clearDecorations()` 是必要的资源与视觉清理，属该启用条件的自然推论，未扩大范围 |
| ④ 新增高亮与宽度令牌，浅色主题反相取值；高亮色经 `getComputedStyle` 读取，组件内无字面量视觉值 | 部分接受 | 「令牌化 + 组件内无字面量视觉值 + 运行时取色」接受：与 4.3.3「装配」的令牌取用方式一致，`FindBar.tsx` 与 `TerminalView.tsx` 内确实没有色值（已逐行确认）。「浅色主题反相」不接受：终端在当前切片仍是固定深色，反相后命中文字对比度约 1.1:1，见 R-001 |

## 5 规范执行情况

| 规范章节 | 结果 | 关联问题 |
| --- | --- | --- |
| 语言「不可让渡的硬约束」：strict 全开（含四项必需开关） | 通过 | `tsconfig.json` 含 `strict`、`noImplicitAny`、`strictNullChecks`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes` |
| 语言「不可让渡的硬约束」：禁 `any` / `@ts-ignore` / 双重断言 | 通过 | 范围内 0 命中；`ISearchOptions` 以 `import type` 引入，未放宽类型 |
| 语言「不可让渡的硬约束」：边界运行时校验 | 通过 | 本任务无新增 IPC / JSON 边界；`getComputedStyle` 结果按字符串使用，令牌缺失时退化为空串并有注释说明 |
| 语言「不可让渡的硬约束」：Promise 不悬空、资源成对释放 | 通过 | `bundle.search.onDidChangeResults` 返回的 disposable 在卸载函数中 `dispose()`（`TerminalView.tsx:256`）；无新增未处理 Promise |
| 语言「不可让渡的硬约束」：禁 `var` / `==`、不导出可变对象 | 通过 | 全为 `const` 与 `===`；导出项为接口、纯函数与字符串常量 |
| 设计与依赖（依赖倒置、开闭、单一职责、最小暴露、不改入参） | 通过 | 纯逻辑抽到 `search.ts`，组件只做呈现，`FindColors` 只读；`isFindChord` 入参为只读接口未赋值 |
| 依赖注入与共享状态（无可变全局、无隐式单例） | 通过 | `search.ts` 只有模块级常量；无新增 store 或全局变量 |
| 结构与括号 / 命名 | 通过 | K&R 大括号齐备；测试名描述行为，与仓库既有 `keys.test.ts` 风格一致；`Ref:` 标注齐全 |
| 常量与魔法值 | 通过 | `EMPTY_FIND_COUNT`、`OVERFLOWED_INDEX`、四个 `TOKEN_*` 均已常量化；`FindBar` 内的键名与 `Escape`、`Enter` 属事件语义字面量，可接受 |
| 错误处理（不吞错、错误带上下文） | 通过 | 查找路径无 catch；取色失败退化为空串且有注释说明原因 |
| 资源与内存（确定性释放） | 通过 | 装饰在关闭、离开 `ready`、卸载三条路径都会 `clearDecorations()` 或随实例销毁 |
| 确定性与并发 | 通过 | 计数完全取自插件事件，不自行统计；无时间、随机或遍历顺序依赖 |
| 安全（无硬编码敏感信息、无输出注入） | 通过 | 查询词只经 xterm 搜索与 React 文本渲染，无 `innerHTML`、无 `eval` |
| 测试与提交（含静态检查） | 有问题 | R-004（`readFindColors` 无用例）、R-006（交互无组件级用例）；本会话实跑见下节，静态检查本身全绿 |

### 5.1 静态检查实跑

| 检查 | 结果 |
| --- | --- |
| `npx tsc --noEmit`（`web/`） | 0 error |
| `npx eslint src/shell/terminal/{search.ts,search.test.ts,FindBar.tsx,TerminalView.tsx}` | 0 error，0 warning |
| `npx vitest run src/shell/terminal/search.test.ts` | 13 条通过，1 个文件 |
| 范围内检索 `eslint-disable`、`@ts-ignore`、`@ts-expect-error`、`as any` | 0 命中 |
| 四个审查文件的单行长度 | 无超过 120 字符的行 |

## 6 结论

- 结论：存在 blocking 问题，退回 S3
- blocking 问题数：1（R-001）
- minor 问题数：5（R-002 至 R-006）
- 遗留项处理：
  - R-001 必改：只动 `tokens.css` 的终端类令牌覆盖策略，或把查找配色并入终端配色；改完由**新会话**复评（G4 硬门禁），复评范围同本次。
  - R-002、R-003、R-004 建议随 R-001 同轮修完，改动都在本次范围内，成本低于另起一轮。
  - R-005、R-006 属于设计侧回写，由 PU-030 在 7.3 补 FR-043 的 TP、在 6.4 补 `term.*` 前缀规则，并另开测试基建任务；回写完成是关单前置。
  - 偏离①至④的判定见「偏离判定」一节，其中④为部分接受。
  - FR-043 的真机验收（5 处命中、逐个跳转、`Aa` 切换、关闭后高亮清除、浅色与深色各一次）在复评通过后由 OWNER 执行，与复评无先后依赖但都须完成方可关单。
- 需 OWNER 确认的一句话：本任务退回 S3，先把浅色主题的查找高亮改成与终端配色同源（R-001），顺带修 R-002 至 R-004，修完新会话复评。

## 7 变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 0.1 | 2026-11-26 | 初稿（基于模板 v1.0）：新会话评审，未读 `work-log.md` 实现过程；实跑 tsc、eslint 与 `search.test.ts` | OWNER |

## 8 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：门禁与追溯前置检查、问题分级、规范执行表（先语言硬约束、后通用各节）、结论二选一 |
