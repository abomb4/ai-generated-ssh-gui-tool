---
template_version: 1.0
doc_id: RV-0011
doc_type: review
stage: S4
status: confirmed
stakeholder: OWNER
related_tasks: ["TASK-0024"]
reviewed_scope:
  - crates/core/src/config/model.rs
  - crates/core/src/config/snippet.rs
  - crates/core/src/config/mod.rs
  - crates/core/src/lib.rs
  - crates/core/Cargo.toml
  - crates/app/src/ipc/snippet.rs
  - crates/app/src/ipc/mod.rs
  - crates/app/src/lib.rs
  - web/src/ipc/parse.ts
  - web/src/ipc/gateway.ts
  - web/src/stores/snippets.ts
  - web/src/stores/sendlog.ts
  - web/src/stores/toasts.ts
  - web/src/stores/ui.ts
  - web/src/shell/snippets/SnippetsDialog.tsx
  - web/src/shell/snippets/danger.ts
  - web/src/shell/panels/Panel.tsx
  - web/src/shell/panels/PanelTabs.tsx
  - web/src/shell/panels/views
  - web/src/actions/panel-menu.ts
  - web/src/actions/invoke.ts
  - web/src/actions/registry.ts
  - web/src/shell/connections/ConnectionsPanel.tsx
  - web/src/locales/zh-CN.json
  - web/src/styles/shell.css
  - crates/core/src/config/snippet.rs（tests）
  - web/src/stores/snippets.test.ts
  - web/src/shell/snippets/danger.test.ts
  - web/src/shell/panels/views/models.test.ts
  - web/src/actions/panel-menu.test.ts
  - web/src/actions/invoke.test.ts
  - web/src/actions/registry.test.ts
based_on: ["REQ-0001", "DD-0001", "PL-0001"]
reviewer: code-reviewer
confirmed_by: OWNER
confirmed_at: 2026-12-02
version: 1.0
updated: 2026-12-02
---

# 代码评审：PU-019 六视图内容与快捷命令管理

## 1 评审范围

| 类型 | 路径 / 模块 | 说明 |
| --- | --- | --- |
| 源码（核心层） | `crates/core/src/config/snippet.rs` | 仓储：原子写、单写者队列、损坏回退空集并备份、版本过新只读、危险模式表与逐行匹配、组内重名拒绝、归一排序 |
| 源码（核心层） | `crates/core/src/config/model.rs` | `QuickCommand`、`SnippetsFile` 模型与 ts-rs 导出 |
| 源码（核心层） | `crates/core/src/config/mod.rs`、`crates/core/src/lib.rs`、`crates/core/Cargo.toml` | 模块与再导出、`regex` 依赖（MIT/Apache-2.0，符合 `NFR-028`） |
| 源码（宿主层） | `crates/app/src/ipc/snippet.rs`、`crates/app/src/ipc/mod.rs` | `snippet_list` / `snippet_save` / `snippet_delete` / `snippet_reorder` 四条命令的转交实现 |
| 源码（宿主层） | `crates/app/src/lib.rs` | 启动序列新增 4.8 段加载 `SnippetStore`、问题只记日志、`HostState` 注入 |
| 源码（前端） | `web/src/ipc/parse.ts`、`web/src/ipc/gateway.ts` | `parseQuickCommand(s)` 边界校验；四条网关函数与返回标识的运行时校验 |
| 源码（前端） | `web/src/stores/snippets.ts`、`sendlog.ts`、`toasts.ts`、`ui.ts` | 快捷命令写后整体刷新切片、发送记录切片、通知历史、`snippetsOpen` |
| 源码（前端） | `web/src/shell/snippets/danger.ts`、`SnippetsDialog.tsx` | 保存前危险预检；分组列表、新建/编辑/删除、组内上移下移、危险二次确认 |
| 源码（前端） | `web/src/shell/panels/Panel.tsx`、`PanelTabs.tsx`、`views/**` | 页签表拆分、页签右键分发；会话/文件/发送记录/传输/通知五视图与派生数据 |
| 源码（前端） | `web/src/actions/panel-menu.ts`、`invoke.ts`、`registry.ts` | 页签右键三条移动与一条关闭的分发、`app.quick-commands` 动作与处理器、`panel-tab` 目标类型 |
| 源码（前端） | `web/src/shell/connections/ConnectionsPanel.tsx` | `conn:changed` 订阅补 `catch` 与卸载注销（`RV-0010` R-013） |
| 样式 / 文案 | `web/src/locales/zh-CN.json`、`web/src/styles/shell.css` | 新增文案键 62 条；视图与快捷命令对话框样式段（全部引用令牌） |
| 测试 | `crates/core/src/config/snippet.rs` 的 `tests` | 14 条：出厂文件、多行与顺序回读、空名/重名、危险表六条与反例、排序、幂等删除、损坏备份、非法条目丢弃、只读保护、分组过滤 |
| 测试 | `web/src/stores/snippets.test.ts`、`shell/snippets/danger.test.ts`、`shell/panels/views/models.test.ts` | 3 + 5 + 5 条：分组派生、危险表双份一致性、会话行/相位/首行/时间格式 |
| 测试 | `web/src/actions/panel-menu.test.ts`、`invoke.test.ts`、`registry.test.ts` | 3 + 31 + 27 条：页签右键四项与置灰、页签移动/关闭分发、命令数 73 与声明校验 |

未覆盖范围：

- `web/src/shell/Shell.tsx`：同一变更集新增 `<SnippetsDialog />` 挂载，不在指定路径内，只核对了「壳层常驻挂载、关闭时不渲染」这一点。
- `web/src/stores/panels.ts`、`web/src/shell/palette/Palette.tsx`、`web/src/shell/menu/ContextMenu.tsx`、`web/src/shell/MenuBar.tsx`：只读以判断本单元调用的 `moveView` / `closeView` / `hasOpenDialog` / 菜单角色语义，其自身不在评审范围。
- `web/src/types/generated/QuickCommand.ts`、`SnippetsFile.ts`：生成物，只核对了字段与 Rust 模型一致，规范性由 `gen:types` 保证（见 R-008）。
- 未做真机走查：面板页签右键、快捷命令重启保留两项只有代码与用例证据，需 `OWNER` 走查确认（见结论的遗留项处理）。
- 按要求未读 `work-log.md` 的实现过程记录；本文件的事实全部来自代码、测试、`task.md`、`handoff-context.md` 与两份已确认文档。

## 2 门禁与追溯检查

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| G1 需求已确认 | 是 | `REQ-0001` v1.13，`status: confirmed`，`confirmed_by: OWNER` / 2026-12-01；`FR-025`、`FR-027`、`FR-035`、`FR-036`、`FR-038` 均在需求表内且为已确认；本单元直接对应 `FR-025`、`FR-027`（快捷命令）、`FR-036`（会话视图与标签同步）与 `FR-035`、`FR-038`（六视图与页签右键） |
| G2 设计已确认 | 是 | `DD-0001` 实际版本 v1.6（`task.md` 与交接摘要写 v1.5，差一版；v1.6 只改了「关闭最后一个视图保留空面板」，与本单元的 4.3.5 / 4.3.6 / 4.3.8 / 5.1 口径无冲突），`status: confirmed`；`API-054` 至 `API-057`、危险模式表六项、原型映射 `PanelHost` + `PanelTabs` 均在该版本内 |
| 代码标注 `Ref: TASK-xxxx/FR-xxx` | 部分 | 新文件齐备（`snippet.rs` 头部、`ipc/snippet.rs`、`stores/snippets.ts`、`danger.ts`、`panel-menu.ts`、`views/index.tsx`、各用例首行）；四处已存在文件的本轮改动未补 `TASK-0024`，见 R-006 |
| 引用的需求 ID 真实存在 | 是 | `FR-024`、`FR-025`、`FR-027`、`FR-035`、`FR-036`、`FR-038`、`FR-048`、`FR-049`、`API-054` 至 `API-057`、`TP-057`、`TP-060`、`RV-0010` R-001 / R-007 / R-013 全部可对上，无悬空引用 |
| 实现与实现设计的接口契约一致 | 部分 | 四条命令的名称、参数顺序、出参、错误码与幂等性与 `API-054` 至 `API-057` 一致；`danger` 只在保存与加载时由核心层重算，不接受入参（`snippet.rs` 的 `normalize`）；不一致处为 `API-054` 的「按分组与 `order` 排序」口径，见 R-004 |

## 3 问题清单

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| R-001 | blocking | `web/src/shell/snippets/SnippetsDialog.tsx:92` ~ `:104`、`:115` ~ `:119` | 「新建」入口被自身的同步效应抵消：`startNew()` 把 `selectedId` 置 `null`，而同一条 effect 以 `selectedId` 为依赖，`current` 取不到就回落到 `commands[0]` 并 `setSelectedId(first.id)` + `setDraft(draftFrom(first))`。只要列表里已有一条命令，点「新建」后表单会立即被第一条命令回填，空表单不可达，`submit` 里用 `selected === null` 判「是否新建」的分支也永远为假 | `REQ-0001` `FR-025`（快捷命令新增）；`task.md` 验收标准第 3 条（「给定一条含换行与制表符的快捷命令…重启后全文与顺序不变」隐含先能新增）；`DD-0001` 4.3.6「快捷命令编辑器」（名称、内容、分组、排序） | 用显式的编辑态区分「新建」与「选中」：增加 `const [creating, setCreating] = useState(false)`，`startNew` 里置 `true`，`selectCommand`/`submit` 成功后置 `false`，并在 effect 开头加 `if (creating) { return; }`；或者把选中态改为 `selectedId: string \| null` + `initialized` 布尔，只在首次打开且未初始化时回落首条。修完补一条交互用例（列表非空时点「新建」应得到空表单），或至少在 `SnippetsDialog` 顶部写清「新建态与选中态互斥」 |
| R-002 | minor | `web/src/actions/invoke.ts:475` ~ `:484` | 新增入口在「命令面板」一路无效：`invokeAction('app.quick-commands')` 先判 `hasOpenDialog()`，而 `Palette.tsx:167` ~ `:175` 是先 `closePalette()` 再同步 `runItem()`，此刻命令面板的 `role="dialog"` 节点仍在 DOM 中，判定为真，处理器返回 `false`，面板关闭但管理对话框不出现、也无任何提示。同一模式在 `help.keys`（`invoke.ts:252` ~ `:259`）已存在，属存量口径问题 | `REQ-0001` `FR-038`（动作通过菜单栏、右键菜单、命令面板、快捷键四类入口触达）；`standards/_common.md` 6「错误处理」（不吞错、不返回假成功） | 二选一：① 判空改为读状态而非 DOM（`useUiStore` 的 `paletteOpen` / `keysDialogOpen` / `connectionEditor` 等任一为真即拒绝），使「关闭面板 → 打开新对话框」成为合法序列；② 保留 DOM 判空，但在 `Palette.choose` 里延后一帧再 `runItem`（`queueMicrotask` 或 `setTimeout(0)`）。建议取 ①，并把 `help.keys` 一并改掉，补一条「从命令面板执行 `app.quick-commands` 能打开」的用例 |
| R-003 | minor | `web/src/shell/snippets/SnippetsDialog.tsx:127` ~ `:153`、`:155` ~ `:172`、`:191` ~ `:210` | `submit()` 与 `requestDelete()` 里的 `await openConfirm(...)` 没有 `try/catch`，而调用点是 `void submit()` / `void requestDelete()`；`openConfirm` 走 `dialogConfirm` 的 IPC，宿主异常时 Promise 拒绝无人承接，成为未处理拒绝且界面无提示（`busy` 也已置位的情况会卡住保存按钮） | `standards/js-ts.md` 1「Promise 不得悬空」（每个 Promise 要么 `await`，要么显式 `catch`）；`standards/_common.md` 6「错误处理」 | 改用仓库已有的 `confirmThen(input, action, onError)`（`shell/ui/confirm-window.ts:17` ~ `:31`），或在两个函数内 `try { ... } catch (cause) { useToastStore.getState().push(describeError(cause, t)); }`，并保证 `setBusy(false)` 在 `finally` 里 |
| R-004 | minor | `crates/core/src/config/snippet.rs:188` ~ `:203`；`web/src/stores/snippets.ts:19`、`:45` ~ `:51` | `API-054` 的排序口径写「按分组与 `order` 排序」，实现为**全局**按 `order` 再按 `name`，不按分组聚拢；各分组 `order` 都从 0 起（`normalize_orders`），因此返回值中不同分组会交错。前端注释随之失真：`commands` 注释称「按分组与组内顺序排列」，`groupNames` 注释称「未分组排在最前」，实际都取决于首条命令 | `DD-0001` 5.1 `API-054`（「按分组与 `order` 排序」）；`standards/_common.md` 10「注释与文档」（注释与实现一致） | 二选一：① 核心改为按 `(group 是否为空, group 名, order, name)` 排序，与契约字面一致，前端注释即可成立；② 保持实现并把 `API-054` 的说明改为「按 `order` 再按名称排序，分组由调用方按 `group` 字段聚拢」。功能上当前无影响（对话框用 `groupNames` + `commandsInGroup` 重新聚拢），但契约与注释必须落到同一口径 |
| R-005 | minor | `crates/core/src/config/snippet.rs:611` ~ `:637` | `task.md` 验收标准第 3 条要求「含换行与**制表符**」的全文重启后不变，`should_persist_multiline_content_and_order` 只用了换行与行首两个空格，没有制表符；`content` 声明的「读写都不做换行归一」也没有 CRLF 用例 | `standards/_common.md` 11「测试与提交」（覆盖正常、边界、异常）；`REQ-0001` `FR-025` 验收例 | 在同一条用例的命令正文里加入制表符（`\t`）与一处 CRLF，断言重启后逐字节相等；成本一行字符串 + 一条断言 |
| R-006 | minor | `crates/core/src/config/model.rs:1` ~ `:6`；`crates/app/src/lib.rs:1` ~ `:4`；`web/src/ipc/parse.ts:1` ~ `:4`；`web/src/ipc/gateway.ts:1` ~ `:6` | 四处已存在文件的本轮实质改动没有登记本任务追溯行：`model.rs` 新增 `QuickCommand` / `SnippetsFile` 但文件头仍只写 `DD-0001`；`app/src/lib.rs` 新增 4.8 段与 `HostState::snippets` 仍只写 `TASK-0004`、`TASK-0014`；`parse.ts` 新增 `parseQuickCommand(s)` 段只写 `TASK-0004`、`TASK-0014`；`gateway.ts` 四条新函数只有 `API-0xx` 而无任务号 | `standards/_common.md` 3「命名」（代码中的需求追溯标注 `Ref: TASK-xxxx/FR-xxx`） | 每个文件头各补一行，例如 `// Ref: TASK-0024 / FR-025、FR-027（快捷命令模型与网关）`、`// Ref: TASK-0024 / FR-025（快捷命令加载与状态注入）` |
| R-007 | minor | `web/src/shell/panels/views/models.ts:89`、`:129` ~ `:134`；`web/src/shell/snippets/SnippetsDialog.tsx:301` ~ `:305` | 三处裸字面量承担业务含义：序号补零位数 `padStart(2, '0')`、时间格式化的三段 `'2'`、内容文本域的 `rows={8}`；前者决定会话行「两位序号 + 连接名」的展示口径，改动时需要全仓搜索 | `standards/_common.md` 5「常量与魔法值」；`standards/js-ts.md` 2（常量与魔法值落地） | 在 `models.ts` 提 `const ORDINAL_DIGITS = 2;` 与 `const CLOCK_DIGITS = 2;`；`SnippetsDialog` 提 `const CONTENT_ROWS = 8;`（或直接由样式控制高度） |
| R-008 | minor | `web/src/types/generated/QuickCommand.ts`、`web/src/types/generated/SnippetsFile.ts`；`task.md:62` ~ `:68` | 两个 ts-rs 生成物是本轮新增产物，但 `task.md`「关联产物」表未列出；`node scripts/gen-types.mjs --check` 目前报「生成物与 Rust 源码不一致」并把这两个文件以未跟踪状态列出，提交时若漏掉会让 `gen:types:check` 在后续任务里失败 | `standards/_common.md` 11「测试与提交」（提交原子化、含构建依赖文件）；`DD-0001` 5.1 章首（前端 `gateway.ts` 与宿主注册表按同一份清单生成） | 提交时把两个生成文件一并暂存，并在 `task.md`「关联产物」补一行（阶段 S3、两个路径、状态 done） |
| R-009 | minor | `web/src/stores/sendlog.ts:47` | 模块级可变计数器 `let sequence = 0` 用于生成记录标识；`toasts.ts:36` 是同一模式的存量。`js-ts` 硬约束要求模块级可变状态封装在函数或类内部，两处都直接挂在模块作用域 | `standards/js-ts.md` 1「不导出可变对象」（模块级可变状态必须封装）；`standards/_common.md` 2「慎用全局变量」 | 抽一个 `createIdGenerator(prefix)`（闭包持有序号）放到 `web/src/util/`，`sendlog.ts` 与 `toasts.ts` 共用；不需要落盘、不影响测试 |
| R-010 | minor | `web/src/stores/snippets.ts:85` ~ `:135` | 三条写路径（`save` / `remove` / `reorder`）没有用例：现有 `snippets.test.ts` 只覆盖 `groupOf` / `groupNames` / `commandsInGroup` 三个纯函数，`写成功 → 整体刷新`、`写失败 → 记录 error 并提示一次` 两条最容易被回归的行为无断言 | `standards/_common.md` 11「测试与提交」（每个改动带可运行测试，覆盖正常/边界/异常）；`standards/js-ts.md` 4「测试」 | 用 `vi.mock('../ipc/gateway')` 补三条：`shouldReloadAfterSave`、`shouldPushToastWhenSaveFails`、`shouldKeepListWhenReorderFails`；同时可覆盖 R-001 之外的「写后刷新不冲掉顺序」口径 |
| R-011 | minor | `web/src/shell/panels/views/Sessions.tsx:30` ~ `:34` | 会话视图挂载时若 `connections.length === 0` 就自己 `load()`，而 `ConnectionsPanel` 首屏也 `load()`；两块面板的视图同时常驻（隐藏不卸载），启动时会发出两轮 `cfg_read` + `conn_list`。加载失败时视图只读 `error` 字段，界面无提示，且因「只在为空时加载」不会重试 | `standards/_common.md` 7「资源与内存」与 6「错误处理」（不重复申请、不静默失败）；`DD-0001` 4.3.5「各视图的交互要点」（会话视图只读会话快照） | 会话视图不要自己触发加载：由连接清单负责首屏加载，或把「是否已加载」提到切片里（`loaded` 标志）避免重复请求；失败提示复用 `useToastStore` |

## 4 规范执行情况

| 规范章节 | 结果 | 关联问题 |
| --- | --- | --- |
| 语言「不可让渡的硬约束」（逐条） | 有问题 | **TypeScript** 逐条复核：`npx tsc --noEmit` 0 error，`strict` / `noImplicitAny` / `strictNullChecks` / `noUncheckedIndexedAccess` / `exactOptionalPropertyTypes` 全开；范围内无 `any` / `as any` / `@ts-ignore` / `var` / `==`；`snippet_list` 的返回值经 `parseQuickCommands` 逐字段收窄，`snippet_save` 的标识做了 `typeof === 'string'` 校验，未出现 `JSON.parse as Foo`；`ConnectionsPanel` 的 `listen` 已按要求成对注销并在卸载前取消（`cancelled` + `dispose`）；切片对外是 `readonly` 字段 + 受控动作。唯一不符为悬空 Promise，见 R-003；`panel-menu.test.ts` 里 `close?.disabled` 的 `toBeFalsy()` 略宽（建议改 `toBeUndefined()`），不单列问题。**Rust** 逐条复核：生产路径无 `unwrap` / `panic!`（`danger_patterns` 的 `expect` 属已证明不可能的常量正则，且带说明文案）；`crates/core` 有 `#![forbid(unsafe_code)]`；错误统一 `AppError` + `ErrorCode` + `?` 传播，字段级校验用 `hint_ref` 指明 `snippet.name` / `snippet.id`；锁边界清晰（`writer: Mutex<()>` 串行化写、`RwLock<Inner>` 读写分离），无 `async` 故不存在持锁跨 `.await`；排序显式（`sort_by` 稳定排序 + `name` 兜底），未用 `HashMap` 遍历序 |
| 设计与依赖 | 有问题 | 分层干净：核心层仓储不感知宿主与前端的错误形态，宿主四条命令只做转交，前端切片只依赖 `gateway` + `toast`，视图只读切片；跨组移动复用 `save`、组内排序复用 `reorder`，未出现同一行为两条实现。两处消歧不足：同一入口有两条路径可绕开判空（R-002）、`API-054` 的排序口径两处不同（R-004） |
| 依赖注入与共享状态 | 通过 | `SnippetStore` 由启动序列构造后以 `Arc` 注入 `HostState`，命令通过 `State<'_, HostState>` 取用，未在处理器内 `new` 具体实现；未新增可变静态或隐式单例（`OnceLock` 只缓存不可变的正则集合）；前端共享状态集中在两个 zustand 切片，`snippetsOpen` 放 `ui` 切片与既有对话框同构 |
| 结构与括号 / 命名 | 有问题 | 语句体全部带大括号，K&R 由 Prettier / `cargo fmt` 保证；命名一致（`PascalCase` 组件、`UPPER_SNAKE` 常量、`should_xxx_when_xxx` / `shouldXxxWhenYyy` 用例名），测试名描述行为而非实现；`tracing::debug!(count, "snippet_list")` 的字段名与命令名同名，便于检索。追溯有四文件缺行，见 R-006 |
| 常量与魔法值 | 有问题 | 危险模式表、错误码、上限（`SEND_RECORD_LIMIT`、`NOTICE_LIMIT`、`TOAST_TTL_MS`）、文件与备份名、`SCHEMA_VERSION` 均已常量化；样式段未出现十六进制色值、像素字号与圆角字面量（按 4.3.7 取用规则第 5 条复核通过）。三处展示口径仍是裸字面量，见 R-007 |
| 错误处理 | 有问题 | 核心侧不吞错：读失败、解析失败、结构不符、版本过新分别记 `E-CFG-002` / `E-CFG-001` 并都带路径与原因；写入失败把 `write_json_atomic` 的细节拼进 `with_detail`；只读态拒绝写入时给出 `with_hint`（「升级应用后再修改快捷命令」）。前端侧 `describeError` 统一取文案，写失败同时记 `error` 与推一条提示，未出现空 catch。悬空拒绝一处，见 R-003 |
| 资源与内存 | 有问题 | 仓储写路径「先落盘再换内存」，失败不动旧状态（`mutate` 的 draft 语义），临时文件在 `write_json_atomic` 失败时删除；订阅与监听成对（`ConnectionsPanel` 本轮修复即为此项）。会话视图的重复首屏加载见 R-011 |
| 确定性与并发 | 通过 | 写操作串行化并归一排序，`normalize_orders` 以 `order` 再 `name` 稳定排序，不依赖插入顺序；`list` 的排序是显式比较而非结构遍历序；危险判定按表内顺序产出标签；测试用 `tempfile::tempdir()` 与构造时间（`new Date(2026, 0, 2, 3, 4, 5)`）而不依赖当前时钟，用例间无共享状态 |
| 安全 | 通过 | 无硬编码密钥、内网地址或绝对路径；跨层输入一律先校验（`parseQuickCommand`、`isViewId`、`is_new` 由仓储重算 `danger` 不接受客户端标记）；命令正文以 React 文本节点渲染，无 `dangerouslySetInnerHTML` / `eval` / `new Function`；错误回显只带路径与命令标识，不含凭据 |
| 测试与提交（含静态检查） | 有问题 | 已复核：`cargo test -p lithterm-core config::snippet` 14 条通过；`cargo clippy -p lithterm-core --all-targets -- -D warnings` 0 告警；`npx tsc --noEmit` 0 error；`npx eslint src/actions src/stores src/shell src/ipc` 0 error；`npx vitest run` 指定 6 个文件 139 条通过（actions 126 + snippets/danger/models 13）。用例不依赖真实时钟、网络与执行顺序。缺口为制表符/CRLF（R-005）与切片写路径（R-010）；提交前须纳入两个生成物（R-008） |

## 5 已登记偏离与待确认项判定

| 序 | 偏离 / 待确认项 | 判定 | 理由与条件 |
| --- | --- | --- | --- |
| 1 | 新增动作 `app.quick-commands`（`registry.ts:660` ~ `:666`，动作数 72 → 73，文件菜单、`global` 作用域、无默认键位），设计 4.3.4 动作表未登记 | 接受 | ① `FR-025` 要求新增/编辑/删除/排序/分组，`DD-0001` 只描述了「快捷命令编辑器」的字段，没有给出任何入口动作，不给标识就无法用四类入口中的任一类触达，属设计缺口而非实现越界；② 动作落在 `app` 域、`global` 作用域、文件菜单，不占键位、不进右键菜单，对既有 72 条无影响，`registry.test.ts` 的条目数与声明校验已同步；③ `PL-0001` 已于 2026-12-01 登记「`app.quick-commands` 未登记在设计动作表（TASK-0024）→ `PU-030`」。条件：`PU-030` 回写 4.3.4（含标题键、菜单归属、作用域、无默认键位的说明），并同时修 R-002 的入口判空 |
| 2 | 面板页签右键用「伪动作」承载：`panel.move-view-left/right/bottom`、`panel.close-view` 只存在于 `actions/panel-menu.ts` 与 `invoke.ts` 的处理器表，不进入 `ACTION_DESCRIPTORS`；`ContextTarget` 同时新增了 `panel-tab` | 接受 | ① `DD-0001` 4.3.5「头部四项操作分两类」明确移动与关闭是视图级参数化操作、不进注册表，理由是硬塞会派生出 24 条动作；② 标识未进入注册表，因此不进菜单栏、命令面板与快捷键，`const PANEL_MOVE_VIEW_ACTIONS` 与 `PANEL_CLOSE_VIEW_ACTION` 只在页签右键与处理器表两处出现，未污染「动作清单唯一来源」；③ `panel-tab` 目标类型只作声明位，菜单模型仍只认 `actionId`；④ 已登记 `PU-030`。条件：`PU-030` 回写「参数化伪动作的标识命名空间（`panel.*`）与不进注册表的理由」，避免后续把 `isActionWired('panel.close-view')` 误当注册表成员 |
| 3 | 危险模式前后端各一份：`crates/core/src/config/snippet.rs:30` ~ `:37` 与 `web/src/shell/snippets/danger.ts:8` ~ `:15` 的同序六条正则 | 接受（带条件） | ① 判定权威唯一在核心层：`save` 与加载都调用 `is_dangerous` 重算 `danger` 并落盘，客户端传 `false` 也会被覆盖，前端副本只用于「保存前弹一次确认」，因此两份不一致的最坏后果是多弹或少弹一次确认，不会漏标；② 两份正则逐条对应（含大小写不敏感与逐行匹配口径），各自有用例覆盖六条命中与四条反例，`danger.test.ts` 与核心用例的判定集合当前一致；③ 已登记 `PU-030`。条件：`PU-030` 回写时写明「前端副本只作提示、判定一律以宿主返回值 `danger` 为准」；建议后续由核心导出一份模式清单供前端生成，彻底消除漂移（列为收敛项，不阻塞） |
| 4 | `files`、`transfers` 两视图只有结构与空态：文件视图只显示「跟随的聚焦会话」（`views/Files.tsx:18` ~ `:46`），传输视图只有「进行中/历史」两段占位（`views/Transfers.tsx:15` ~ `:32`） | 接受 | ① `task.md` 范围边界把「SFTP 文件浏览与传输队列」明确划给 `PU-023`、`PU-024`，本单元范围表只要求「六个面板视图的内容与空态」；② 两视图已按 4.3.5 的依赖关系落地可验收的部分：文件视图通过 `focusTabKey` 取焦点分屏的激活标签（与「跟随聚焦会话」语义一致），传输视图的两段结构与 4.3.5「活动与历史两段」一致；③ 视图 ID、出厂归属与页签行为不受影响，`FR-035` 的归属/迁移/空面板验收不受阻。条件：`PU-023`、`PU-024` 替换占位内容时保持视图 ID 与出厂归属不变；建议在两个单元的验收里点名「文件/传输视图由占位换真实内容」，避免占位被当成已交付 |
| 5 | `sendlog` 只有切片与视图，没有写入方：`stores/sendlog.ts` 定义 `SendRecord`（时间、范围、命令、送达数、失败明细）与 200 条上限，`views/SendLog.tsx` 只读渲染，`append` 当前无人调用 | 接受 | ① `FR-024` 的写入方是命令发送栏，`task.md` 把「命令发送栏与批量发送」划给 `PU-020`；② 切片字段与 `FR-024` 逐项对齐（时间、范围、命令首行由视图取、结果标记、失败项带会话名与原因），视图已实现「一条汇总 + 失败逐条」，`PU-020` 接线后无需改视图契约；③ 无写入方时视图显示空态，不影响 `FR-035` 的底部面板归属与 `FR-036` 的口径。条件：`PU-020` 接线后必须按 `TP-057`、`TP-060` 回看「全部会话一条汇总 + 失败逐条」的呈现，并确认 `append` 只在一次发送结束后调用一次 |

## 6 结论

> 首评（0.1）结论原文保留，不改写；整改后的复核结论见「复核记录」节，自 0.2 起以该节为准。

- 结论：存在 blocking 问题，退回 S3。
- blocking 问题数：1（R-001）。
- minor 问题数：10（R-002 ~ R-011）。
- 遗留项处理：R-001 必须本轮修完并复评（复评同样新开会话，追加复核记录，不新建文件）。R-002 与 `help.keys` 同源，建议 R-001 整改时一并处理（成本一个判空条件）；R-003、R-006、R-007 在本次改动文件内且成本低，建议同批整改；R-004 建议取「改注释」的轻量方案并留一句到 `PU-030` 回写；R-005、R-010 补测与交互基建同批，可登记到下一次触及测试的单元；R-008 在提交前补齐即可；R-009、R-011 建议随 `PU-020`、`PU-021` 收敛。五项已登记偏离均接受，条件见上表，其中三项（`app.quick-commands` 回写、伪动作命名空间、危险模式单份权威）已由 `PU-030` 承接，`files`/`transfers` 与 `sendlog` 由 `PU-023`/`PU-024`/`PU-020` 承接。真机走查四项（左面板三视图、会话定位、快捷命令新建与重启保留、页签右键移动/关闭）在 R-001 修完后由 `OWNER` 执行，回执写入 `work-log.md` 后本文件方可升 1.0。
- 请 `OWNER` 确认的一句话：本轮评审发现 1 个 blocking——快捷命令管理对话框点「新建」会被第一条命令立刻回填、导致 `FR-025` 的新增根本走不通（`SnippetsDialog.tsx:92` ~ `:104`），因此结论是退回 S3 修这一处并复评；其余 10 条 minor 按批次登记，你列的五项已知偏离（新增 `app.quick-commands`、页签右键伪动作、危险模式前后端双份、`files`/`transfers` 仅结构占位、`sendlog` 只有切片与视图）我都判定接受，条件是 `PU-030` 按期回写设计、`PU-020`/`PU-023`/`PU-024` 接线时回看对应视图，修完 R-001 后即可确认 `G4`。

## 7 复核记录

### 7.1 复核信息

- 复核日期：2026-12-01
- 复核角色：`code-reviewer`（新开会话、独立上下文，不读实现过程日志；本文件为同一任务同一评审文件的追加，不新建文件）
- 复核对象：首评 R-001 ~ R-011 的整改证据
- 复核方式：逐条读代码与用例 + 重跑五项复核命令；**未修改任何源码**

### 7.2 逐条核对

| 问题 | 复核位置 | 核对结果 | 状态 |
| --- | --- | --- | --- |
| R-001 | `SnippetsDialog.tsx:89` ~ `:98`、`:100` ~ `:113`、`:124` ~ `:136`、`:162` ~ `:170` | 新增 `creating` 状态并与 `selectedId` 互斥：回落 effect 首行 `if (!open \|\| creating) return;`，`creating` 已进依赖；`startNew` 置 `true`、`selectCommand` 与保存成功后置 `false`，关闭对话框时归一为 `false`；`submit` 改用 `const isNew = creating` 判新建，并在新建时把 `id` 清空交给核心层生成。列表非空时点「新建」不再被首条命令回填，空表单可达；保存成功后 `commands` 刷新 → effect 按新标识回填草稿，链路闭环 | 已消除 |
| R-002 | `web/src/actions/invoke.ts:78` ~ `:90`（`dialogOpen`）、`:242` ~ `:251`（`app.command-palette`）、`:253` ~ `:261`（`help.keys`）、`:477` ~ `:485`（`app.quick-commands`）；`web/src/actions/invoke.test.ts:107` ~ `:113` | 判空从 DOM 查询改为读 `ui` 切片（`connectionEditor` / `groupDialog` / `paletteOpen` / `keysDialogOpen` / `snippetsOpen`），并写了「命令面板会先关闭自身再执行条目」的 why 注释；`DIALOG_SELECTOR` 与 `hasOpenDialog` 已整体删除，无死代码；三处调用点一致。新增用例 `shouldOpenSnippetsAfterPaletteClosed` 覆盖「面板打开时拒绝 → 关闭后放行 → 对话框打开」三段 | 已关闭 |
| R-003 | `SnippetsDialog.tsx:142` ~ `:176`、`:178` ~ `:200` | `submit` 包入 `try/catch/finally`：确认框与保存的拒绝都走 `reportFailure`（`describeError` + 推一条提示），`setBusy(false)` 放进 `finally`；`requestDelete` 同样包 `try/catch`，取消分支提前 `return` 不误报 | 已关闭 |
| R-004 | `crates/core/src/config/snippet.rs:187` ~ `:205`、`:418` ~ `:424`；`snippet.rs:647` ~ `:663` | `list` 改为 `group_sort_key`（未分组 `(0, "")`、其余 `(1, 名称)`）→ `order` → `name` 三段排序，与 `API-054`「按分组与 `order` 排序」字面一致；`list` 的 `# 返回` 与前端 `stores/snippets.ts` 的「按分组与组内顺序」「未分组排在最前」两处注释随之成立。新用例 `should_sort_by_group_then_order` 以「先建 beta、再建未分组、最后建 alpha」验证输出为「未分组 → alpha → beta」，同时覆盖分组优先与组内顺序 | 已关闭 |
| R-005 | `snippet.rs:621` ~ `:645` | 多行用例正文改为 `"tail -n 100\n\ttail -f x.log\r\necho done"`，断言 `rows[1].content == multiline` 并附「制表符与 CRLF 必须逐字节保留」，重启回读路径真实经过序列化与反序列化 | 已关闭 |
| R-006 | `crates/core/src/config/model.rs:1` ~ `:5`；`crates/app/src/lib.rs:1` ~ `:5`；`web/src/ipc/parse.ts:1` ~ `:5`；`web/src/ipc/gateway.ts:1` ~ `:5` | 四处各补 `Ref: TASK-0024` 行（模型与 ts-rs 导出、仓储装载与 `HostState` 注入、逐字段边界校验、`snippet_*` 四条命令），追溯链完整 | 已关闭 |
| R-007 | `web/src/shell/panels/views/models.ts:35` ~ `:39`、`:95`、`:137` ~ `:139`；`SnippetsDialog.tsx:30` ~ `:31`、`:333` | `ORDINAL_DIGITS` / `CLOCK_DIGITS` / `CONTENT_ROWS` 三个常量各自带 JSDoc 说明口径，三处字面量全部替换，无遗漏的 `padStart(2` / `rows={8}` | 已关闭 |
| R-008 | `.harness/tasks/active/TASK-0024/task.md:68` | 「关联产物」表补了 `web/src/types/generated/QuickCommand.ts`、`SnippetsFile.ts` 一行（S3、done），与工作区实际新增文件一致 | 已关闭（提交时须一并暂存，见复核结论条件） |
| R-009 | `web/src/util/id.ts:1` ~ `:29`；`web/src/stores/sendlog.ts:9`、`:49`；`web/src/stores/toasts.ts:7`、`:38` | 序号封进 `createIdGenerator(prefix)` 的闭包，只返回 `IdGenerator` 接口（`next`），模块级不再有可变变量；`sendlog` 与 `toasts` 都改为 `createIdGenerator('send')` / `('toast')`，标识格式仍为 `prefix-N`，行为不变 | 已关闭 |
| R-010 | `web/src/stores/snippets.test.ts:56` ~ `:99` | 四条写路径用例齐备：`shouldReloadAfterSave`（写成功后整体刷新且只调一次 `snippetList`）、`shouldPushToastWhenSaveFails`（返回 `null`、记 `error`、推一条通知）、`shouldKeepListWhenReorderFails`（失败不改本地顺序）、`shouldClearSelectionSourceAfterDelete`（删除后列表清空）。用 `vi.hoisted` + `vi.mock` 替换网关，`beforeEach` 重置切片与网关，无真实 IO | 已关闭 |
| R-011 | `web/src/stores/connections.ts:28` ~ `:35`、`:58` ~ `:81`；`web/src/shell/panels/views/Sessions.tsx:32` ~ `:35`、`:52` ~ `:56`；`web/src/shell/connections/ConnectionsPanel.tsx:54` ~ `:55` | 切片新增 `loaded` 与 `ensureLoaded`（已加载或加载中直接返回），连接清单与会话视图都改调 `ensureLoaded`，启动只剩一轮 `cfg_read` + `conn_list`；加载失败时 `loaded` 仍为 `false`，下一次挂载可重试；会话视图空态改为 `loadError ?? t('sessions.emptyHint')`，失败原因可见 | 已关闭 |

### 7.3 复核命令与结果

| 命令 | 结果 |
| --- | --- |
| `cargo test -p lithterm-core config::snippet` | 15 passed / 0 failed（新增 `should_sort_by_group_then_order`，`should_persist_multiline_content_and_order` 已含制表符与 CRLF 断言） |
| `cargo clippy -p lithterm-core --all-targets -- -D warnings` | 0 告警 |
| `npx tsc --noEmit` | 0 error |
| `npx eslint src` | 0 error（全量 `src`，非仅评审范围） |
| `npx vitest run` | 30 文件 356 条全部通过 |

### 7.4 复核观察（不构成问题）

1. `dialogOpen()` 改读状态后，在命令面板里选中「命令面板」会先关闭再立即重开，视觉上等同保持打开；无状态丢失，且与「四类入口同源」的口径不冲突，记录备查。
2. `loaded` 只在成功后置真，但两个面板的 `ensureLoaded` 只在挂载时调用一次，因此首屏加载失败后不会自动重试，需手动刷新（连接清单的 `refresh`）或重开面板；失败原因已可见，R-011 的目标（去重 + 失败可见）已达成，属可接受。
3. `connections.ts` 的 `loaded` / `ensureLoaded` 没有单测（R-011 的修复建议未要求）；后续若再改该切片，建议补「并发两次 `ensureLoaded` 只发一轮请求」的用例。

### 7.5 复核结论

- 结论：通过（`G4` 可确认，blocking 0）。
- blocking 问题数：0（首评 R-001 已消除）。
- minor 问题数：10 条全部关闭（R-002 ~ R-011 逐条核对落地），本次复核无新增问题。
- 待满足条件：R-008 的两个生成物须在提交时一并暂存；五项已登记偏离的 `PU-030` 回写条件与 `PU-020` / `PU-023` / `PU-024` 的接线条件不变；真机走查四项（左面板三视图、会话定位、快捷命令新建与重启保留、页签右键移动/关闭）由 `OWNER` 在本次复评通过后执行，回执写入 `work-log.md` 后本文件升 1.0，再执行 `plan-edit.py finish` 与归档。
- 请 `OWNER` 确认的一句话：`RV-0011` 的 1 条 blocking 与 10 条 minor 已逐条整改落地——「新建」不再被首条命令回填（`creating` 与选中态互斥、保存改读 `creating`）、入口判空改读 `ui` 切片、确认框拒绝有兜底、`list` 按分组再按组内顺序排序且补了制表符/CRLF 与写路径用例，`cargo test`（核心 15 条）、`clippy`、`tsc`、`eslint` 全绿、前端 30 文件 356 条用例通过，无新 blocking，因此可以确认 `G4`；随后请按四项真机走查回执，我再把本文件升 1.0 并关单。

### 7.6 G4 确认与基线

- 确认结果：`OWNER` 于 2026-12-02 确认 `G4`，`task.md` 的 S3 / S4 两行门禁均为「G4 已确认 / OWNER / 2026-12-02」，任务状态 `archived`。
- 走查决定：`OWNER` 决定**跳过四项真机走查**（左面板三视图、会话定位、快捷命令新建与重启保留、页签右键移动/关闭），直接关单；据此 7.5「待满足条件」中的真机走查一项由 `OWNER` 明确豁免，其余条件不变——R-008 的两个生成物须随本次提交一并暂存，五项已登记偏离仍由 `PU-030` 回写、`PU-020` / `PU-023` / `PU-024` 接线时回看对应视图。
- 收尾：本文件升 1.0 作基线；关单证据为 `RV-0011` v0.2 复评 blocking 0、核心 207 条与宿主 39 条用例、`clippy` / `tsc` / `eslint` 0 error、前端 30 文件 356 条用例（见 `PL-0001` 的 `PU-019` 行）。

## 8 变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 1.0 | 2026-12-02 | `OWNER` 确认 `G4` 并决定跳过四项真机走查，任务已关单归档（原 0.3 待记变更合并到本行）；结论维持通过、blocking 0，本文件升 1.0 作基线 | OWNER |
| 0.2 | 2026-12-01 | 第 1 次复评：R-001 ~ R-011 逐条核对通过（blocking 0、minor 0 未关闭），追加复核记录、复核命令结果与三条观察；结论改为通过 | code-reviewer |
| 0.1 | 2026-12-01 | 初稿（基于模板 v1.0）：门禁与追溯检查、1 条 blocking + 10 条 minor、五项已登记偏离判定、结论退回 S3 | code-reviewer |

## 9 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：门禁与追溯前置检查、问题分级、规范执行表（先语言硬约束、后通用各节）、结论二选一 |
