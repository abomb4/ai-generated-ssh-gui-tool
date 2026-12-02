---
template_version: 1.0
doc_id: RV-0013
doc_type: review
stage: S4
status: draft
stakeholder: OWNER
related_tasks: ["TASK-0027"]
reviewed_scope:
  - web/src/ipc/gateway.ts
  - web/src/shell/send.ts
  - web/src/shell/SendBar.tsx
  - web/src/shell/QuickBar.tsx
  - web/src/shell/ToolbarHost.tsx
  - web/src/shell/Shell.tsx
  - web/src/shell/panels/views/SendLog.tsx
  - web/src/stores/sendlog.ts
  - web/src/locales/zh-CN.json
  - web/src/styles/shell.css
  - web/src/shell/send.test.ts
based_on: ["REQ-0001", "DD-0001", "PL-0001"]
reviewer: code-reviewer
version: 0.2
updated: 2026-12-02
---

# 代码评审：S7 发送栏与发送记录（PU-020）

## 1 评审范围

本次评审对象是 S7 的一个合并变更集：`7b5a6cd`（发送栏与发送记录，PU-020 主体）、`caba929`（工具栏容器重构，改造了同一批文件）、`d9ef359`（发送框最小高度复位）、`396ffe5`（真机复验留痕）。两个任务（`TASK-0027`、`TASK-0028`）的代码改动连在一起、从未分别评审，因此按同一变更集一次走查，结论分别写入各自任务目录：本文件只对 `PU-020` 的交付物下结论，工具栏的标题、右键、拖拽、锁定与停靠归 `RV-0014`。

| 类型 | 路径 / 模块 | 说明 |
| --- | --- | --- |
| 源码（接口） | `web/src/ipc/gateway.ts:308` ~ `:322` | `sessionSendText` 封装，与 `API-019` 三元组（会话标识、文本、是否追加换行）一致，`camelCase` 入参经 Tauri 映射到 `append_newline` |
| 源码（纯逻辑） | `web/src/shell/send.ts` | `planSend`（范围挑选与整批拦下）、`notReadyReason`（失败归因）、`aggregateSend`（一条记录聚合）、`filterRecords`（范围筛选）；不触碰 IPC |
| 源码（发送栏） | `web/src/shell/SendBar.tsx` | 范围二选一、Enter 发送 / Shift+Enter 换行、IME 守卫、忙碌态、批量编排（`for...of` 串行）、末尾展开按钮与收回条件、失败明细拼装 |
| 源码（快捷命令栏） | `web/src/shell/QuickBar.tsx` | 不追加换行的发送语义、禁用与原因、逐条记录写入、空态与横向滚动容器 |
| 源码（工具栏挂载） | `web/src/shell/ToolbarHost.tsx:74` ~ `:134`、`web/src/shell/Shell.tsx:113` ~ `:121` | 只核对两件事：把 `toolbar.dock` 传给 `SendBar`、把两行内容挂进外壳的正确段位（标题、右键、拖拽、停靠的完整核对见 `RV-0014`） |
| 源码（视图） | `web/src/shell/panels/views/SendLog.tsx` | 时间、范围、命令首行、送达数、失败逐条、可疑标注、范围筛选与空态 |
| 源码（切片） | `web/src/stores/sendlog.ts` | `SendRecord` 与 `suspects` 字段、`SentRecordInput` 派生、200 条上限、最新在前 |
| 文案 / 样式 | `web/src/locales/zh-CN.json:275` ~ `:299`、`web/src/styles/shell.css:208` ~ `:425` | `send.*`、`sendlog.*`、`quick.empty` 文案键；发送栏与快捷命令栏样式段（含 `.sendbar-input` 的 `min-height: 0` 复位） |
| 测试 | `web/src/shell/send.test.ts` | 11 条：范围挑选 5、失败归因 1、聚合 2、筛选 3 |

未覆盖范围：

- `crates/**`：`session_send_text` 的宿主实现只用于核对 `API-019` 契约（参数名、错误码），其自身不在评审范围，也未改动。
- `web/src/shell/ToolbarHost.tsx` 的标题、右键菜单、拖拽换序、锁定与停靠：同一变更集内由 `RV-0014` 完整评审，本文件不重复判定，避免两份结论对同一段代码给出不同意见。
- `web/src/stores/sessions.ts`、`web/src/shell/panels/views/models.ts`：只读以核对 `phase`、`suspect`、`focusTabKey` 的语义，未改动。
- 交互部分（右键、拖拽、展开浮层、Enter 与 IME）无 DOM 组件用例，只由代码走查覆盖，真机由 `OWNER` 执行；本文件不把「未真机验证」当作缺陷。
- 按要求未读 `work-log.md` 的实现过程记录；本文件事实全部来自代码、测试、两份任务留痕与两份已确认文档。

## 2 门禁与追溯检查

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| G1 需求已确认 | 是 | `REQ-0001` v1.13，`status: confirmed`，`confirmed_by: OWNER` / 2026-12-01；`FR-023`、`FR-024`、`FR-026` 均在需求表内且状态已确认，`SC-003`、`SC-009` 支撑 |
| G2 设计已确认 | 是 | `DD-0001` v1.7，`status: confirmed`；本任务依据的 4.3.5「快捷命令的发送语义」「各视图的交互要点」与 `API-019`、`TP-057`、`TP-060` 均在该版本内。v1.7 的改动集中在「工具栏」段与默认布局，不改变本任务的发送语义口径（`confirmed_commit` 重锚定问题只在 `RV-0014` 的 G2 增量上提出） |
| 代码标注 `Ref: TASK-xxxx/FR-xxx` | 部分 | 新文件齐备（`send.ts`、`SendBar.tsx`、`QuickBar.tsx`、`send.test.ts` 首行，`gateway.ts:4`、`SendLog.tsx:3`、`sendlog.ts:3`、`ToolbarHost.tsx:2`）；`shell.css` 缺本任务追溯行，见 R-002。`locales/zh-CN.json` 为 JSON 无注释位，按仓库惯例不计 |
| 引用的需求 ID 真实存在 | 是 | `FR-023`、`FR-024`、`FR-026`、`API-019`、`API-111`、`TP-057`、`TP-060` 全部可对上；未出现悬空的 `FR` / `TP` / `API` 引用 |
| 实现与实现设计的接口契约一致 | 是 | `sessionSendText(id, text, appendNewline)` 与 `API-019` 的入参顺序、出参（空）、错误码（`E-NET-302` 由宿主拒绝、前端统一经 `describeError` 取文案）一致；空文本不写由宿主负责，前端另在 `SendBar` 用 `text.trim() !== ''` 预挡，不冲突；批量发送由前端循环调用、未新增后端命令，与 4.3.5 一致 |

补充核对（不构成问题）：`API-019` 的「按会话当前编码转码后写入」由宿主承担，前端只传原文；本任务未在 `web` 侧做任何转码或换行归一，与设计一致。

## 3 问题清单

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| R-001 | minor | `web/src/shell/SendBar.tsx:57` ~ `:87` | 发送期间只把按钮置为忙碌态，输入框仍可编辑；发送结束后无条件 `setText('')`。批量发送到多个会话、或有会话写入超时时，等待窗口可达秒级，用户此时输入的下一行命令会在本轮结束时被清空。范围切换同理：`activeScope` 已按提交时快照记录，界面上的范围却可能已被改动，记录与眼前界面不一致 | `task.md`「目标与验收标准」中「发送期间按钮为忙碌态，避免重复提交」；`DD-0001` 4.3.5「快捷命令的发送语义」（发送栏 Enter 追加换行的单次提交语义） | 二选一：① 忙碌期间给 `textarea` 加 `readOnly`（保留焦点与滚动，避免禁用导致失焦）+ 范围按钮 `disabled`；② 在 `send()` 开始时记下 `submitted = text`，结束时仅当 `text === submitted` 才 `setText('')`、`setExpanded(false)`。建议取 ①，实现最短且与「忙碌态」语义一致 |
| R-002 | minor | `web/src/styles/shell.css:1` ~ `:8` | 文件头只登记了 `TASK-0004`、`TASK-0014`、`TASK-0028`，本任务新增的发送栏与快捷命令栏样式段（含 `.sendbar-input` 的 `min-height` 复位、`.sendbar-input--expanded` 的浮层定位）没有 `TASK-0027` 追溯行；同段的 `Ref` 只写了 `TASK-0028 / FR-026`，会被读成整段样式都属工具栏任务 | `standards/_common.md` 3「命名」（代码中的需求追溯标注 `Ref: TASK-xxxx/FR-xxx`）；`workflow/sdlc.md` 9 追溯要求（设计 → 代码） | 在文件头补一行 `// Ref: TASK-0027 / FR-023、FR-024（发送栏、快捷命令栏与发送记录样式）`；若嫌两行重复，可把工具栏段的段注释改为 `TASK-0027、TASK-0028 / FR-023、FR-024、FR-026` |
| R-003 | minor | `web/src/stores/sendlog.ts:54` ~ `:71` | `append` 无任何用例：本任务新增的 `suspects` 透传、200 条上限截断、最新在前三条行为全部只靠读代码确认。`aggregateSend` 虽有 2 条用例，但覆盖不到「切片是否原样保存 `suspects`」「第 201 条是否丢弃最早一条」这两步 | `standards/_common.md` 11「测试与提交」（每个改动带可运行测试，覆盖正常 / 边界 / 异常）；`standards/js-ts.md` 4「测试」 | 新增 `web/src/stores/sendlog.test.ts` 三条：`shouldKeepSuspectsOnAppend`、`shouldDropOldestWhenLimitReached`（写入 201 条后断言长度 200 且首条为最新）、`shouldResetRecordsOnClear`；纯内存切片，无需 mock |
| R-004 | minor | `web/src/shell/QuickBar.tsx:78` ~ `:82`、`:98` ~ `:117` | 快捷命令加载失败与「确实没有命令」在界面上不可区分：组件只读 `commands`，不读 `useSnippetsStore` 的 `error`，`load()` 把失败收进 `error` 字段后界面仍显示「还没有快捷命令，可在「快捷命令管理…」中添加」，用户会以为数据丢了 | `standards/_common.md` 6「错误处理」（不吞错误、错误必须携带上下文）；`DD-0001` 4.3.5「各视图的交互要点」（空态用于「没有数据」，不用于「加载失败」） | 读 `error`，失败时把空态文案换成错误原因（或 `title` 给错误、点「快捷命令管理…」可重试）；同时给行内加一个「重试」按钮成本也可接受。文案键建议 `quick.error` |

## 4 规范执行情况

| 规范章节 | 结果 | 关联问题 |
| --- | --- | --- |
| 语言「不可让渡的硬约束」（逐条） | 通过 | **TypeScript** 逐条复核：`npx tsc --noEmit` 0 error；`tsconfig.json` 的 `strict` / `noImplicitAny` / `strictNullChecks` / `noUncheckedIndexedAccess` / `exactOptionalPropertyTypes` 全开。范围内无 `any` / `as any` / `@ts-ignore` / `var` / `==`；`void send()`、`void sendCommand(...)` 均有内部 `catch` 或本身就是 `async` 且内部兜底，无悬空 Promise；`SendLog` 的 `event.target.value as SendLogFilter` 属既有写法（`ConnectionEditor.tsx:454` 同款），取值集合由本组件生成的 `FILTERS` 限定，非法值只会得到空列表，无越界风险，不单列问题；文本一律以 React 文本节点渲染，无 `innerHTML` / `eval` |
| 设计与依赖 | 通过 | 纯逻辑与界面分离：`send.ts` 不引用 `ipc/*`，组件只依赖 `gateway` + 三个切片；批量发送由前端循环、未新增宿主命令（4.3.5）；「Enter 追加换行」与「快捷命令原样写入」是两条独立分支（`appendNewline` 分别为 `true` / `false`），没有共用一个「智能判断」函数，符合设计刻意分离的要求 |
| 依赖注入与共享状态 | 通过 | 记录写 `useSendLogStore`、会话相位读 `useSessionsStore`、焦点取 `useLayoutStore` + `focusTabKey`，无自建单例；模块级只有 `createIdGenerator('send')` 的闭包序号，无可变导出；两个写入方（`SendBar`、`QuickBar`）各调一次 `append`，满足 `RV-0011` 对 `sendlog` 的接线条件 |
| 结构与括号 / 命名 | 有问题 | 语句体全部带大括号，K&R；`planSend` / `notReadyReason` / `aggregateSend` / `filterRecords` 单一职责、均在 50 行内；用例名 `shouldXxxWhenYyy` 描述行为。追溯一处缺行，见 R-002 |
| 常量与魔法值 | 通过 | `SEND_RECORD_LIMIT`、`FILTERS`、`SendBlockKey` 联合类型、`SendLogFilter` 的 `'any'` 与范围值区分（注释写明理由）；`send.ts` 无业务裸字面量，`{state}`、`{count}` 占位符与文案表一一对应；样式全部引用令牌 |
| 错误处理 | 有问题 | 逐会话 `try/catch` 后把失败写进 `attempts` 并继续，不中断整批，不吞错；`describeError(error, t)` 统一转文案；`skipped` 会话用 `notReadyReason` 生成「会话未就绪（状态）」而不是空原因。加载失败未在界面暴露，见 R-004；忙碌态与文本复位的边界见 R-001 |
| 资源与内存 | 通过 | 无订阅、定时器、AbortController 需求；记录上限 200 条、最新在前；`filterRecords` 不改入参；`SendBar` 的 `setBusy` 无泄漏路径（`send` 内不抛未捕获异常，见 R-001 的补充说明） |
| 确定性与并发 | 通过 | 批量按 `plan.targets` 顺序 `for...of` 串行 `await`，不依赖 Promise 完成序；聚合顺序即会话顺序；筛选是显式 `filter`，不依赖对象键序；`Date.now()` 只用于展示时间，不参与业务判断；用例不依赖真实时钟与网络 |
| 安全 | 通过 | 无硬编码密钥与地址；写入目标来自切片中的 `sessionId`，空值跳过；命令原文按 `FR-024` 记录并在列表以文本节点渲染（`title` 属性承载全文），无注入面；失败原因来自宿主错误码文案，不回显凭据 |
| 测试与提交（含静态检查） | 有问题 | 本轮重跑：`npx tsc --noEmit` 0 error、`npx eslint .` 0 error、`npx vitest run` 32 文件 376 条全通过（其中 `send.test.ts` 11 条、`panels.test.ts` 23 条合计 34 条）。纯函数覆盖正常（全部成功）、边界（`closing` / `closed` / 无可写会话 / 筛选空命中）、异常（逐会话失败）三路；`append` 与加载失败提示两处缺口见 R-003、R-004。`npm run build` 与 `check:size` 本轮未重跑，体积数值采信交接摘要（首屏 120.3KB gzip，随 `TASK-0028` 同批） |

## 5 已登记偏离与待确认项判定

| 序 | 偏离 / 待确认项 | 判定 | 理由与条件 |
| --- | --- | --- | --- |
| 1 | `TASK-0027` D-001：落点按 `DD-0001` 2.2 放在 `web/src/shell/`，计划 `PU-020` 写 `web/src/shell/panels/SendBar.tsx` | 接受 | ① `DD-0001` 2.2 的 `shell/` 目录树明确列了 `ToolbarHost.tsx`，发送栏是它的行内容，与容器同目录才符合「一个容器一个目录」的组织；2.2 是**设计基线**，计划表只是排期视图，冲突时以设计为准；② 实际路径与「工具栏容器承载两行」的结构一致，测试也从 `src/shell/send.test.ts` 就近引用，没有额外跨层依赖；③ `panels/` 目录下现只有视图相关模块，把发送栏塞进去反而制造「视图目录里有非视图组件」的混乱。条件：由 `plan-edit.py` 的 `leftover-add` 或下一次 `progress` 回执记一句「`PU-020` 落点以 `DD-0001` 2.2 为准（`shell/SendBar.tsx`）」，避免后续按计划找文件找不到 |
| 2 | `TASK-0027` D-002：发送成功后清空输入框，设计与测试要点未规定 | 接受（带条件） | ① 发送栏的语义是「一次提交一条命令」，保留原文会让下一次 Enter 变成误重发，清空更安全；② `DD-0001` 4.3.5 未规定该交互，属实现层补充，未改变任何已确认口径；③ 条件：与 R-001 一并处理——忙碌期间应禁编辑，或只清空「已提交的那份文本」，否则清空会误伤用户在等待期输入的新内容 |
| 3 | 发送记录新增 `suspects` 字段（`SendRecord` 第 7 个字段），用于 `TP-057` / `TP-060` 的可疑标注 | 接受 | ① `TP-057` 要求「`suspect` 会话按成功计入并在记录里标注可疑」、`TP-060` 要求「发送记录里标注该会话可疑」，而 4.3.5 只写「结果标记」这一笼统说法，不给字段就无法落地，属设计缺口而非实现越界；② 字段是只读数组、只存在运行期内存切片，`API-111` 只约束 `usePanelStore`，不受影响；③ 视图以「可疑 N」+ 悬停列名呈现，没有挤占 28px 行内空间。条件：设计回写时把 4.3.5「各视图的交互要点」的发送记录一句补成「失败项逐条列出会话名与原因，可疑会话以计数加悬停列名标注」（可并入 `PU-030` 设计回写批次） |
| 4 | 前端单测环境为 `node`，无 DOM 组件测试；发送栏编排、右键、拖拽、展开浮层只由代码走查覆盖，真机由 `OWNER` 执行 | 接受 | ① `task.md`「已知约束」与仓库既有口径（`PU-017` 遗留「命令面板交互用例缺失」）一致，本轮不引入 jsdom 与 testing-library；② 可测部分已抽纯函数并覆盖（`planSend` / `notReadyReason` / `aggregateSend` / `filterRecords`），编排层剩下的风险集中在「点击与按键路径」，属交互测试基建的缺口而非本任务特有；③ 条件：真机走查至少覆盖 `TP-057` 的 5 会话场景与 `TP-060` 的三条命令（不带换行 / 自带换行 / `closed` 与 `suspect`），回执写入 `work-log.md`；交互测试基建另开任务（沿用 `PU-017` 遗留项） |

## 6 结论

- 结论：通过（`G4` 可确认，blocking 0）。
- blocking 问题数：0。
- minor 问题数：4（R-001 ~ R-004）。
- 遗留项处理：R-001（忙碌期输入与清空边界）建议本轮或 `PU-021` 收尾时一并改，成本一个 `readOnly` 或一次文本比较；R-002 一行注释，随下次触及 `shell.css` 时补；R-003 新增一个纯内存切片用例文件即可，可与 R-001 同批；R-004 需要一条新文案键，建议随 `PU-030` 的设计回写批次做（或本轮加，不阻塞）。四项均不影响 `FR-023` / `FR-024` 的当前正确性：只在就绪会话写入、非就绪入失败明细、一次发送一条汇总记录、可疑会话标注四项验收在代码与 11 条用例中成立。四项已登记偏离与待确认项全部接受，条件见上表，其中第 3 项的设计回写与第 1 项的计划口径需要落到脚本留痕，不占本轮门禁。
- 请 `OWNER` 确认的一句话：`RV-0013` 对 `PU-020` 给出通过——发送栏与快捷命令按 `FR-023`、`FR-024`、`TP-057`、`TP-060` 只向 `ready` 会话写入、非 `ready` 逐条入失败明细、一次发送聚合成一条记录并标注可疑，blocking 0，4 条 minor 已按批次登记；你登记的三项偏离（落点放 `web/src/shell/`、成功后清空输入框、记录新增 `suspects` 字段）我都判定接受，可直接确认 `G4`。

## 7 变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 0.1 | 2026-12-02 | 初稿（基于模板 v1.0）：门禁与追溯检查、4 条 minor、四项已登记偏离判定、结论通过 | code-reviewer |
| 0.2 | 2026-12-02 | 复评追加「复核记录」：R-001 至 R-004 逐条关闭，blocking 仍为 0 | code-reviewer |

## 8 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：门禁与追溯前置检查、问题分级、规范执行表（先语言硬约束、后通用各节）、结论二选一 |

## 9 复核记录

### 9.1 复核信息

复核对象是按 `RV-0013`、`RV-0014` 整改的批次：`eb36b12`（R-001 至 R-006），以及其后 `2aa058a`、`9b8d94b` 对发送框右键的两处补修。本文件只复核 `RV-0013` 的 R-001 至 R-004，工具栏相关条目见 `RV-0014` 的复核记录。

本会话为独立复评会话：未阅读 `TASK-0027`、`TASK-0028` 的 `work-log.md`，判断只来自初稿、任务卡、交接摘要、已确认设计与当前代码；初稿内容未改写，仅在文末追加本记录。

### 9.2 逐条核对

| 问题 | 状态 | 证据 |
| --- | --- | --- |
| R-001 忙碌期输入与清空边界 | 已关闭 | `web/src/shell/SendBar.tsx:128` 范围按钮 `disabled={busy}`，`:134` 输入框 `readOnly={busy}`；`:64` ~ `:65` 在发送前快照 `command` 与 `activeScope`，`:86` 用快照写记录，`:88` ~ `:89` 仅当 `current === command` 才清空，等待期新输入不再被误删。D-002 的「成功后才清空」条件同时满足 |
| R-002 样式追溯 | 已关闭 | `web/src/styles/shell.css:4` 新增 `Ref: TASK-0027 / FR-023、FR-024（发送栏、快捷命令栏与发送记录样式）`，与 `:5` 的 `TASK-0028` 行并存，发送栏与快捷命令栏样式段可反查到本任务 |
| R-003 记录切片用例 | 已关闭 | 新增 `web/src/stores/sendlog.test.ts` 三条：`shouldKeepSuspectsOnAppend`（`suspects` 原样透传）、`shouldDropOldestWhenLimitReached`（写入 201 条后长度 200、首条 `cmd-200`、末条 `cmd-1`）、`shouldResetRecordsOnClear`；与 `web/src/stores/sendlog.ts:66` 的 `slice(0, SEND_RECORD_LIMIT)` 对应，本轮实测该文件 3 条通过 |
| R-004 快捷命令加载失败提示 | 已关闭 | `web/src/shell/QuickBar.tsx:74` 读 `error`，`:100` ~ `:111` 在「无命令且有错误」时显示「加载失败：{reason}」并把原因挂在 `title`，`:106` 提供重试；`quick.error`、`quick.retry` 已在 `web/src/locales/zh-CN.json:301` ~ `:302` 登记；`web/src/stores/snippets.ts:86` 的 `load` 在重试开始时清空旧错误，成功后回到空态，失败态与「确实没有命令」可分 |

### 9.3 复核命令与结果

| 命令 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | 0 error |
| `npx eslint .` | 0 error |
| `npx vitest run` | 34 文件 389 条通过（`sendlog.test.ts` 3 条、`send.test.ts` 11 条） |

### 9.4 复核观察（不构成问题）

- 忙碌期展开按钮仍可点击，展开与收起不改动文本；`readOnly` 只挡键入，应用内文本菜单的粘贴与剪切仍能改文本，但结束时按「是否等于已提交文本」判定，不会误删，仍落在 D-002 的语义内。
- 两条相关用例都不依赖时钟与网络：`append` 的时间戳只用于展示，上限用例按数量与顺序断言。

### 9.5 复核结论

- 本批复核 4 条全部关闭；新增 blocking 0、新增 minor 0，`RV-0013` 的 blocking 仍为 0。
- 请 `OWNER` 确认的一句话：`RV-0013` 复评维持通过，R-001 至 R-004 已全部关闭、blocking 仍为 0，请与 `RV-0014` 及 `DD-0001` v1.8 的 `G2` 增量同批确认 `G4`，本任务即可归档。
