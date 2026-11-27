---
template_version: 1.0
doc_id: RV-0008
doc_type: review
stage: S4
status: confirmed
stakeholder: OWNER
related_tasks: ["TASK-0021"]
reviewed_scope:
  - web/src/shell/palette/search.ts
  - web/src/shell/palette/search.test.ts
  - web/src/shell/palette/model.ts
  - web/src/shell/palette/model.test.ts
  - web/src/shell/palette/Palette.tsx
  - web/src/stores/ui.ts
  - web/src/stores/ui.test.ts
  - web/src/actions/invoke.ts
  - web/src/actions/invoke.test.ts
  - web/src/shell/Shell.tsx
  - web/src/shell/layout/SlotView.tsx
  - web/src/styles/shell.css
  - web/src/styles/tokens.css
  - web/src/locales/zh-CN.json
based_on: ["REQ-0001", "DD-0001"]
reviewer: code-reviewer
version: 1.0
updated: 2026-11-27
---

# 代码评审：命令面板与直达连接

## 1 评审范围

| 类型 | 路径 / 模块 | 说明 |
| --- | --- | --- |
| 源码 | `web/src/shell/palette/search.ts` | 子序列匹配、四级排序、置灰项跳过 |
| 源码 | `web/src/shell/palette/model.ts` | 动作与连接两类条目、置灰原因、首键提示 |
| 源码 | `web/src/shell/palette/Palette.tsx` | 浮层渲染、键鼠交互、50 条上限 |
| 源码 | `web/src/stores/ui.ts` | `paletteOpen`、`paletteRecent`、`openPalette` / `closePalette` / `notePaletteUse` |
| 源码 | `web/src/actions/invoke.ts` | 仅 `app.command-palette` 分支 |
| 源码 | `web/src/shell/Shell.tsx` | 仅 `<Palette />` 挂载 |
| 源码 | `web/src/shell/layout/SlotView.tsx` | 仅新增 `bodyRef` 与 `mousedown` 原生捕获监听 |
| 源码 | `web/src/styles/shell.css` | 仅命令面板段（`.palette-*`） |
| 源码 | `web/src/styles/tokens.css` | 仅 `--palette-w`、`--palette-top`、`--palette-row-h` |
| 源码 | `web/src/locales/zh-CN.json` | 仅 `palette.*` 九个键 |
| 测试 | `web/src/shell/palette/search.test.ts`、`model.test.ts` | 排序、层级、置灰、首键提示 |
| 测试 | `web/src/stores/ui.test.ts` | 命令面板新增三条用例 |
| 测试 | `web/src/actions/invoke.test.ts` | `app.command-palette` 一条用例 |

未覆盖范围：

- `actions/registry.ts`、`actions/key.ts`、`actions/menu.ts` 及其单测（属 `TASK-0020`，本任务只消费其接口）。
- `stores/layout.ts`、`stores/connections.ts`、`stores/sessions.ts`、`shell/layout/tree.ts`、`hosts.ts`、`TerminalLayer.tsx`、`TerminalView.tsx`（只在判定 `SlotView` 改动时读其契约，未评审其实现）。
- 面板与工具栏、设置、SFTP、隧道等其它单元；宿主 Rust 侧本任务无改动。
- 未做真机走查，未对 1000 条连接做压测采样；`NFR-029` 的 P95 与帧率未实测。

## 2 门禁与追溯检查

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| G1 需求已确认 | 是 | `REQ-0001` v1.11，`status: confirmed`，`OWNER` / 2026-11-19 |
| G2 设计已确认 | 是 | `DD-0001` v1.5，`status: confirmed`，`OWNER` / 2026-11-23 |
| 代码标注 `Ref: TASK-xxxx/FR-xxx` | 否 | `Palette.tsx`、`search.ts`、`model.ts`、`ui.ts` 已标 `TASK-0021`；`invoke.ts` 的新分支与 `SlotView.tsx` 的新监听未标，见 R-003 |
| 引用的需求 ID 真实存在 | 是 | `FR-028`、`FR-029`、`FR-030` 均在 `REQ-0001` 需求表内，`FR-030` 未实现已登记遗留 |
| 实现与实现设计的接口契约一致 | 是 | 条目 ID `action:<动作 ID>` / `conn:<连接 ID>`、连接命中走 `useLayoutStore.openTab`（等价单击连接清单）、面板状态归 `ui` 切片（`API-113`）均与 `DD-0001` 4.3.4「命令面板」一致；例外见 R-001、R-007 |

## 3 问题清单

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| R-001 | blocking | `web/src/shell/palette/Palette.tsx:124` ~ `:144` | `handleKeyDown` 不判断输入法组合状态：中文输入法组合期间按 `Enter` 提交候选词时，`keydown` 仍是 `key === 'Enter'` 且 `isComposing` 为真，面板会 `preventDefault` 并立即执行当前高亮项；`ArrowUp` / `ArrowDown` 在候选窗翻页时同样会移动选中项。产品唯一界面语言是中文，`FR-028` 的验收场景（输入“分屏”再回车）必然经过输入法 | `DD-0001` 4.3.4「按键解析顺序」第 1 条（输入法组合中不处理按键）；`REQ-0001` `FR-028`；`actions/key.ts` 的 `resolveKey` 已有同一守卫（`imeActive` / `isComposing`） | `handleKeyDown` 首行加 IME 守卫：`event.nativeEvent.isComposing` 为真直接 `return`（需要兼容时补 `keyCode === 229`），或按 `actions/key.ts` 的做法用 `compositionstart` / `compositionend` 维护组合状态；同时补回归用例（有交互基建后用组件用例，当前至少把守卫抽成可单测的纯函数） |
| R-002 | minor | `web/src/shell/palette/Palette.tsx:115` ~ `:122` | 关闭面板后焦点落在 `body`：`focusAreaOf` 因此回落到 `panel`，终端作用域动作（`term.*`）与键入都要再点一次终端才生效。打开连接条目时靠新标签的 `TerminalView` `active` 副作用补上了焦点，纯动作路径（如 `view.layout-*`、`view.theme-*`）没有 | `DD-0001` 4.3.5「焦点归属」（`终端聚焦` 要求焦点为 `pane`）；项目既有做法：`TerminalView.dismissFind` 关闭查找条即 `terminal.focus()` | 给 `TerminalController` 增 `focusInput()`，`choose` 里 `closePalette()` 之后对 `focusedController()` 调用一次；连接条目可略过（新标签自行聚焦） |
| R-003 | minor | `web/src/actions/invoke.ts:186` ~ `:192`；`web/src/shell/layout/SlotView.tsx:64` ~ `:95` | 新增代码未标注本任务追溯：`invoke.ts` 文件头只到 `TASK-0018`，`app.command-palette` 分支没有 `TASK-0021`；`SlotView` 的新监听只有普通注释，没有 `Ref` | `templates/204-review.md`「代码标注 `Ref: TASK-xxxx/FR-xxx`」；`_common.md` 命名（代码中的需求追溯标注） | `invoke.ts` 头补 `// Ref: TASK-0021 / FR-028、FR-029`；`SlotView.tsx` 头补 `// Ref: TASK-0021 / FR-013、DD-0001 4.3.5「焦点归属」` |
| R-004 | minor | `docs/04-implementation-plan.md` 遗留台账「已声明但未接线的动作（44 条）」 | 本任务把 `app.command-palette` 接线后，该行仍写 44 条并把「命令面板 1（PU-017）」列为未接线，台账与代码不一致 | `AGENTS.md` 工作规范「单一事实源」与「计划用脚本改」；`DD-0001` 4.3.4 注册表 | 用 `plan-edit.py leftover-*` 更新：总数按 `isActionWired` 实测改为 43（以实测为准），并从明细里去掉「命令面板 1（PU-017）」 |
| R-005 | minor | `web/src/actions/invoke.test.ts:11` ~ `:15` | `reset()` 未复位 `paletteOpen` / `paletteRecent`；新增用例把 `paletteOpen` 置为 `true` 后未还原，后续任何断言面板关闭态的用例都会因执行顺序而失败 | `_common.md` 测试与提交（测试不依赖执行顺序、全局状态） | `reset()` 的 `useUiStore.setState` 补 `paletteOpen: false, paletteRecent: []` |
| R-006 | minor | `web/src/shell/palette/Palette.tsx:181` | 无命中时只显示「无匹配项」，未展示最近使用项 | `REQ-0001` `SC-005`（“无命中时展示空态与最近使用项”）；`DD-0001` 4.3.4「命令面板」未规定空态内容 | 二选一：空态下补最近使用前若干条（现有 `rankItems(items, '', recent)` 即可直接得到）；或由 `OWNER` 判定该期望收敛并回写 `REQ-0001`，两种做法都需留痕 |
| R-007 | minor | `docs/03-implementation-design.md` 4.3.4「动作域与菜单的映射」与同节「命令面板」 | 同节两处自相矛盾：一处要求“命令面板按域分组展示”，另一处要求“四个数据源同时参与排序，不分组折叠”。实现取扁平排序（与 `TP-035` 一致），但文档未消歧 | `DD-0001` 4.3.4 上述两段 | 归入设计回写批次 `PU-030`：删去「按域分组展示」或改写为「面板按排序结果扁平展示，不按域折叠」 |
| R-008 | minor | `web/src/shell/palette/Palette.tsx:210` | 快捷键提示恒渲染 `<span className="palette-hint">`，无键位时内容为空串；与 `detail`、`reason` 的条件渲染写法不一致（空节点不占宽，但没有必要保留） | `DD-0001` 4.3.4「每项右侧显示首个快捷键（无键位的动作不显示，不留空白占位）」 | 与相邻两行对齐：`{item.hint === '' ? null : <span className="palette-hint">{item.hint}</span>}` |
| R-009 | minor | `web/src/styles/shell.css:1224` ~ `:1233` | `.palette-mask` 的 `z-index: 960` 高于对话框 `.modal-mask` 的 `900`，且打开前不检查是否已有对话框：对话框打开时按 `F1` 会让面板压在对话框之上并抢走输入焦点，与「对话框期间焦点恒为 `dialog`」的设想不一致 | `DD-0001` 4.3.5「焦点归属」（对话框打开期间焦点恒为 `dialog`） | 打开前判断页面是否已有 `role="dialog"`（排除面板自身），有则不开；或把面板层级降到模态之下，并补一行注释说明层级关系 |
| R-010 | minor | `web/src/shell/layout/SlotView.tsx:64` ~ `:66` | 注释把原因写成“React 合成事件不经过 `SlotView`”：终端宿主是 `appendChild` 进 `.tab-pane` 的普通 DOM 节点，合成事件的派发路径由最内层可识别 fiber 决定，机制表述与 React 的实际行为并不必然一致；改为捕获阶段本身是稳妥做法，但原因写错会误导后续维护 | `_common.md` 注释与文档（注释解释 why，代码自解释） | 按实测原因改写，例如“终端内部的 `mousedown` 会在冒泡阶段先被终端处理/阻止，故在 `slot-body` 用捕获阶段保证先于终端切换焦点”，并保留“副作用只有激活标签与清未读”的说明 |

## 4 规范执行情况

| 规范章节 | 结果 | 关联问题 |
| --- | --- | --- |
| 语言「不可让渡的硬约束」（逐条） | 通过 | 已核对：`tsconfig` 开启 `strict` 与 `noImplicitAny`、`strictNullChecks`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`；评审范围内无 `any`、`as any`、`@ts-ignore`、`var`、`==`；无悬空 Promise；`mousedown` 监听与 `removeEventListener` 成对；未导出可变对象；无 `eval` / 拼接 HTML。已有测试环境无 jsdom 与 testing-library，属既有遗留，见「已登记偏离与待确认项判定」第 4 条 |
| 设计与依赖 | 通过 | 条目按 ID 前缀（`action:` / `conn:`）扩展，未给既有函数堆 `if / else`；新数据源接入点清晰（`buildPaletteItems`） |
| 依赖注入与共享状态 | 通过 | `isWired`、`formatHint`、`translate` 由调用方注入；最近使用经 `ui` 切片，面板自身不持有跨组件状态 |
| 结构与括号 / 命名 | 有问题 | R-010（注释原因表述）；大括号与 K&R、函数长度（`buildPaletteItems` 约 35 行、嵌套不超过 3 层）均合规 |
| 常量与魔法值 | 通过 | `MAX_VISIBLE_ROWS`、`PALETTE_RECENT_LIMIT`、`TIER_WEIGHT`、`RECENT_ONLY_WEIGHT`、`NO_RECENT`、`WORD_SEPARATORS`、`OPTION_ID_PREFIX` 均已命名；文案键亦已常量化（`REASON_UNWIRED`、`REASON_DISABLED`） |
| 错误处理 | 通过 | 无可吞错的异步路径；置灰项在任何入口都不执行；`runItem` 缺 `actionId` / `connectionId` 时静默返回属防御分支，不是吞错 |
| 资源与内存 | 通过 | 监听器在 `useEffect` 清理函数中注销；面板关闭即卸载，`inputRef` 不残留；50 条上限避免一次渲染 1000 条连接 |
| 确定性与并发 | 通过 | `rankItems` 显式 `sort` 并带比较函数，第三键取原始下标兜底，不依赖 `Array.prototype.sort` 的稳定性假设 |
| 安全 | 通过 | 无密钥、无内网地址硬编码；文案与条目文本由 React 转义，无 `dangerouslySetInnerHTML`；连接数据来自既有切片，未引入新的外部输入面 |
| 测试与提交 | 有问题 | R-001（IME 与交互路径无用例）、R-005（测试隔离）。已复核：`tsc --noEmit` 0 error、`eslint` 0 error、全量 23 个文件 277 条用例通过；提交 `59c407d`、`b90e92e` 的文件清单与评审范围一致，未夹带范围外改动 |

## 5 已登记偏离与待确认项判定

| 序 | 偏离 / 待确认项 | 判定 | 理由与条件 |
| --- | --- | --- | --- |
| 1 | `FR-030` 快捷命令数据源未做（`PU-019`、`PU-020` 承接） | 接受 | `snippet_*` 命令与快捷命令管理在 `S7`，`REQ-0001` `FR-030` 的验收环境尚不存在；已登记台账。条件：`S7` 落地时以 `snippet:<命令 ID>` 接入同一 `PaletteSearchItem` 与同一排序管线，面板不得另建清单（`DD-0001` 4.3.4 数据源表） |
| 2 | `FR-031` 设置项跳转不在本单元（`PU-025`） | 接受 | 设置项索引在 `S9`（4.3.6「设置项索引」），且与设置页搜索共用定位函数。条件：接线时用 `setting:` 前缀复用本条管线，不新增分支逻辑 |
| 3 | 面板单次最多渲染 50 条，未做虚拟滚动 | 接受 | `DD-0001` 4.3.4 要求四源同排序，`NFR-029` 只给 P95 ≤ 200ms 与帧率目标；截断在排序之后，继续输入可收窄。已知代价：键盘无法到达第 51 条起的结果，已在台账「命令面板单次最多渲染 50 条」登记，`S7` 做虚拟滚动时收敛 |
| 4 | 前端无 jsdom / testing-library，渲染与按键交互无组件用例 | 有条件接受 | `DD-0001` 7.2 要求组件级用例，但基建缺失是既有遗留（台账「终端查找的交互用例基建」）。条件一：`TP-058` 的组件行为必须由 `OWNER` 真机走查留痕，至少覆盖中文输入法下检索并回车、置灰项不可停留、连接直达开标签三项；条件二：R-001 正是缺交互用例漏掉的缺陷，整改时至少补一层可单测的守卫，测试基建任务建议本轮后尽快开单 |
| 5 | 最近使用只在内存、上限 20、重启清空 | 接受 | 与 `DD-0001` 4.3.4「`最近使用` 只记动作与连接两类，运行期记忆、不落盘」一致，`ui` 切片不持久化（`API-113`） |
| 6 | 终端点击聚焦改用 `slot-body` 原生捕获 `mousedown`，副作用是同时把该分屏激活标签设为全局激活并清除未读 | 接受 | 终端经 portal 渲染、宿主为 `appendChild` 的普通 DOM 节点，捕获阶段监听可确保先于终端处理（R-010 只要求把原因写准，不否定做法）。副作用符合 `DD-0001` 4.3.1「非激活标签收到输出的标记；切入即清除」与 4.3.5「当前聚焦会话 = 焦点分屏的激活标签」；右键 `mousedown` 同样会切换焦点分屏，与右键菜单作用对象一致，保留。另：面板内选中 `app.command-palette` 自身会关而复开，属 `FR-028`「列出全部已注册动作」的必然结果，本轮不作问题，后续若要改切换语义需先回写设计 |

## 6 结论

- 结论：存在 blocking 问题，退回 S3。
- blocking 问题数：1（R-001）。
- minor 问题数：10（R-002 ~ R-010，其中 R-006、R-007 需 `OWNER` 或设计回写批次配合）。
- 遗留项处理：R-001 必须在复评前关闭并补回归用例；R-002、R-003、R-005、R-008 建议同轮整改（都在本次改动文件内、成本低）；R-004 由脚本更新台账；R-006 与 R-007 可随复评一并判定；R-009、R-010 可同轮或登记到下一次触及 `Palette` / `SlotView` 的单元。复评同样需新开会话，并在本文件追加复核记录。
- 请 `OWNER` 确认的一句话：命令面板与“点击终端即聚焦”的整体行为符合 `FR-028` / `FR-029` 与 4.3.4、4.3.5，但中文输入法组合期间回车与上下键会被面板当作执行与选择（R-001），因此本轮不作 G4 通过，退回 S3 修掉该项并补回归用例后再评审。

## 7 复核记录（v0.2）

### 7.1 复核输入与验证

- 复核范围：`palette/keys.ts`、`palette/keys.test.ts`、`palette/Palette.tsx`、`shell/terminal/controllers.ts`、`shell/terminal/TerminalView.tsx`（仅 `focusInput`）、`actions/invoke.ts`（仅 `app.command-palette` 分支与 `hasOpenDialog`）、`actions/invoke.test.ts`、`styles/shell.css`（命令面板段）、`locales/zh-CN.json`（`palette.recent`）、`shell/layout/SlotView.tsx`（`Ref` 与注释）、`docs/04-implementation-plan.md`（遗留台账与变更记录）。
- 未复核：`search.ts`、`model.ts`、`stores/ui.ts`、`Shell.tsx`、`tokens.css` 本轮无改动，沿用 v0.1 结论。
- 依据文档：`REQ-0001` v1.11（`FR-028` ~ `FR-030`、`SC-005`）、`DD-0001` v1.5（4.3.4「命令面板」与「按键解析顺序」、4.3.5「焦点归属」、`TP-035`、`TP-058`）、`_common.md`、`js-ts.md`；未读实现过程日志。
- 验证：`tsc --noEmit` 0 error；`eslint src` 0 error；`vitest run` 24 个文件 285 条用例通过；`invoke.ts` 内动作 ID 去重计数 29 条，与台账「29 已接线 / 43 未接线」一致；`plan-edit.py check` 与 `harness-check.py` 均通过；提交 `46f0d36` 的文件清单只含本轮整改与台账，无范围外改动。

### 7.2 v0.1 问题逐条判定

| ID | 判定 | 依据与残留 |
| --- | --- | --- |
| R-001 | 关闭 | `palette/keys.ts` 把按键折成意图：`isComposing === true` 或 `keyCode === 229` 一律返回 `ignore`，`Palette.handleKeyDown` 首行调用且 `ignore` 时不 `preventDefault`，组合中的回车与上下键交回输入法；`keys.test.ts` 8 条用例覆盖组合期回车、上下键、`Esc`、229 与四种普通按键。设计依据 4.3.4「按键解析顺序」第 1 条已落实。残留：真实按键路径仍无组件用例，转入台账「命令面板交互用例缺失」，由 `TP-058` 真机走查兜底（见下节） |
| R-002 | 关闭（附新问题 R-011） | `TerminalController` 增 `focusInput`（`TerminalView` 用 `terminal.focus()` 实现，`invoke.test.ts` 桩同步补齐），`Palette.choose` 在 `closePalette()` 与 `runItem()` 之后调 `restoreTerminalFocus()`，并先排除「面板又被打开」与「已有对话框」两种情况，`DD-0001` 4.3.5 的 `pane` 焦点可恢复。残留：仅 `choose` 路径回交，见 R-011 |
| R-003 | 关闭 | `invoke.ts` 头部新增 `Ref: TASK-0021 / FR-028、FR-029`，`SlotView.tsx` 头部新增 `Ref: TASK-0021 / FR-013、DD-0001 4.3.5「焦点归属」`，两个文件的追溯齐备 |
| R-004 | 关闭 | 台账原「44 条」行标为已关闭并注明实测 43，新增「43 条」行且明细去掉「命令面板 1」；`plan-edit.py check` 通过，文档变更记录有对应行 |
| R-005 | 关闭 | `invoke.test.ts` 的 `reset()` 补 `paletteOpen: false`、`paletteRecent: []`；控制器桩补 `focusInput`，用例之间不再共享面板状态 |
| R-006 | 关闭 | `noMatch`（非空查询且无命中）时列表改列最近使用前 5 条（`RECENT_FALLBACK_ROWS`），并渲染 `.palette-section`「最近使用」标题，空态文案与最近使用项同时呈现，满足 `SC-005`；最近使用条目不占 `MAX_VISIBLE_ROWS` |
| R-007 | 关闭 | 未改 `DD-0001`，改为在台账登记「`DD-0001` 4.3.4 命令面板分组表述矛盾」承接 `PU-030`，与 v0.1 建议一致，实现继续取扁平排序（`TP-035` 口径） |
| R-008 | 关闭 | `item.hint === '' ? null : <span className="palette-hint">` 与 `detail`、`reason` 写法一致，无键位动作不再渲染空节点 |
| R-009 | 关闭（附新问题 R-013） | `.palette-mask` 层级降到 890 并注释理由（低于对话框 900 与右键菜单 950）；`invoke.ts` 增 `hasOpenDialog()`，对话框打开时不打开面板，`DD-0001` 4.3.5「对话框期间焦点恒为 `dialog`」不再被面板破坏。残留：互斥分支无自动化用例（node 测试环境无 `document`），且判定包含面板自身，见 R-013 与走查建议 |
| R-010 | 关闭 | 注释改为「合成事件按 portal 的 fiber 归属派发」并补「原生捕获保证聚焦先于终端自身的 `mousedown` 处理」与「副作用只有设全局激活标签、清未读」两点；机制表述收敛，且在两种派发路径下实现都幂等，不再有误导风险 |

### 7.3 本轮新增问题

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| R-011 | minor | `web/src/shell/palette/Palette.tsx:187` ~ `:190`、`:206` ~ `:210` | 焦点回交只挂在 `choose` 路径：`Esc` 关闭与点击遮罩关闭仍只调 `closePalette()`，焦点留在 `body`，`focusAreaOf` 回落 `panel`，`term.*` 与键入要再点一次终端 | `DD-0001` 4.3.5「焦点归属」；与本文件 R-002 的修法不一致 | 抽一个 `closeAndRestore()`，`choose`、`intent === 'close'`、遮罩 `onMouseDown` 三条关闭路径统一走它 |
| R-012 | minor | `web/src/shell/palette/Palette.tsx:60` ~ `:73` | `restoreTerminalFocus` 用 `setTimeout(0)` 无条件回交，可能抢走同一轮刚取得焦点的控件：典型是从面板执行 `term.find`，查找条输入框在 effect 中聚焦，晚于该定时器则被拉回终端，输入落到 shell | `_common.md` 显式优于隐式（副作用范围可控）；`DD-0001` 4.3.5 | 回交前加守卫，例如仅在 `document.activeElement === document.body` 时回交；或把回交时机改到 `requestAnimationFrame` 并同样判 `activeElement` |
| R-013 | minor | `web/src/actions/invoke.ts:67` ~ `:80`、`:202` ~ `:211` | `hasOpenDialog()` 的选择器包含面板自身（面板也带 `role="dialog"`）：面板打开时按 `F1` 会静默返回 `false`（可接受），但面板内选中「命令面板」条目时，`closePalette()` 后同步判定，结果取决于 React 是否已提交卸载，表现为「关而不重开」或「关而复开」两种不稳定语义 | `_common.md` 显式优于隐式 | 让选择器排除面板（如 `[role="dialog"]:not(.palette)`）或在 `runItem` 前显式跳过 `app.command-palette`，把「面板内选中自身」的语义一次定死并留一行注释 |

### 7.4 偏离判定第 4 条的条件核对

- 现状：`task.md`、`handoff-context.md`、`docs/04-implementation-plan.md` 的 `PU-017` 行都只写「待 `OWNER` 补 `TP-058` 真机走查」，任务目录内没有走查回执；三项（中文输入法检索并回车、置灰项不可停留、连接名回车开标签）均未留痕。
- 是否阻断 G4：不构成新的代码 blocking——本轮已把 IME 守卫抽成纯函数并补 8 条用例，R-001 的回归面已覆盖。但它是 v0.1 偏离第 4 条「有条件接受」的条件一，条件未满足即不能算验收完成，因此本轮结论只能到「代码侧通过、验收待回执」：`OWNER` 回执三项后本文件升 1.0，才可确认 G4；回执前不得 `plan-edit.py finish` 或归档。
- 走查建议补第 4 项：对话框打开时按 `F1` 不出现面板——`R-009` 的互斥分支在 node 测试环境下无 `document`，没有自动化用例。

### 7.5 复核结论

- 结论：通过（blocking 0）。
- blocking 问题数：0（v0.1 的 R-001 已关闭）。
- minor 问题数：3（新增 R-011 ~ R-013）；v0.1 的 R-002 ~ R-010 九条全部关闭。
- 遗留项处理：R-011、R-012 建议在 `S7` 面板与工具栏单元触碰焦点/浮层时一并修（同属「关闭浮层后焦点归属」一条线），R-013 可与其同批；三条均不影响 `FR-028` / `FR-029` 的验收路径，不阻断 G4。`TP-058` 走查回执前不得关单归档。
- 请 `OWNER` 确认的一句话：`RV-0008` 的 blocking 与十条 minor 已全部关闭，命令面板与「点击终端即聚焦」实现符合 `FR-028` / `FR-029` 与 4.3.4、4.3.5，本轮 G4 判为通过，剩余 3 条 minor 转 `S7` 同批处理，请 `OWNER` 回执 `TP-058` 三项真机走查后确认 G4。

## 8 变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 0.1 | 2026-11-27 | 初稿（基于模板 v1.0）：blocking 1、minor 10，结论退回 S3 | code-reviewer |
| 0.2 | 2026-11-27 | 复核（新会话）：R-001 ~ R-010 全部关闭，新增 minor 3（R-011 ~ R-013），结论改为通过、blocking 0；`TP-058` 真机走查未留痕，作为 G4 确认前置 | code-reviewer |
| 1.0 | 2026-11-27 | `OWNER` 回执 `TP-058` 四项真机走查通过（输入法检索回车、置灰项不可停留、连接直达、对话框期间 F1 不开面板），按 7.4 节把结论升为 G4 确认；正文判定不改写 | OWNER |

## 9 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：门禁与追溯前置检查、问题分级、规范执行表（先语言硬约束、后通用各节）、结论二选一 |
