---
template_version: 1.0
doc_id: RV-0009
doc_type: review
stage: S4
status: draft
stakeholder: OWNER
related_tasks: ["TASK-0022"]
reviewed_scope:
  - crates/core/src/config/keymap.rs
  - crates/core/src/config/model.rs
  - crates/core/src/config/store.rs
  - crates/core/src/config/mod.rs
  - crates/app/src/ipc/key.rs
  - crates/app/src/ipc/mod.rs
  - crates/app/src/lib.rs
  - web/src/shell/keys/model.ts
  - web/src/shell/keys/model.test.ts
  - web/src/shell/keys/KeysDialog.tsx
  - web/src/stores/keymap.ts
  - web/src/stores/ui.ts
  - web/src/actions/bindings.ts
  - web/src/actions/key.ts
  - web/src/actions/menu.ts
  - web/src/actions/context.ts
  - web/src/actions/invoke.ts
  - web/src/ipc/gateway.ts
  - web/src/ipc/parse.ts
  - web/src/shell/Shell.tsx
  - web/src/shell/ui/Dialog.tsx
  - web/src/locales/zh-CN.json
  - web/src/styles/shell.css
based_on: ["REQ-0001", "DD-0001"]
reviewer: code-reviewer
version: 0.1
updated: 2026-11-30
---

# 代码评审：S6 快捷键自定义

## 1 评审范围

| 类型 | 路径 / 模块 | 说明 |
| --- | --- | --- |
| 源码 | `crates/core/src/config/keymap.rs` | 绑定仓储：组合键归一、上限、同动作去重、同作用域冲突、原子写、加载/保存/重置 |
| 源码 | `crates/core/src/config/model.rs` | `Keybinding`、`BindingScope`、`KeybindingsFile` 三个新模型 |
| 源码 | `crates/core/src/config/store.rs` | 仅 `write_json_atomic` 与 `backup_file` 的复用关系 |
| 源码 | `crates/core/src/config/mod.rs` | 新增模块与新类型的导出 |
| 源码 | `crates/app/src/ipc/key.rs` | `key_list`、`key_save`、`key_reset` |
| 源码 | `crates/app/src/ipc/mod.rs`、`crates/app/src/lib.rs` | `key` 模块注册、`KeymapStore` 加载与 `HostState` 注入、三条命令注册 |
| 源码 | `web/src/shell/keys/model.ts` | 生效表合并、草稿增删、上限/冲突判定、裸 `Ctrl` 判定 |
| 源码 | `web/src/shell/keys/KeysDialog.tsx` | 一览与录制、冲突与上限提示、失效项删除、重置全部 |
| 源码 | `web/src/stores/keymap.ts`、`web/src/stores/ui.ts` | 绑定切片；`keysDialogOpen`、`keysRecording` |
| 源码 | `web/src/actions/bindings.ts` | 用户条目整条覆盖出厂绑定、`overridden` 集合 |
| 源码 | `web/src/actions/key.ts` | 组合键归一、五级解析顺序、全局按键路由安装 |
| 源码 | `web/src/actions/menu.ts`、`context.ts`、`invoke.ts` | 菜单与右键提示改读生效表；`help.keys` 接线 |
| 源码 | `web/src/ipc/gateway.ts`、`parse.ts` | 三条命令封装；`parseKeybindings` 边界校验 |
| 源码 | `web/src/shell/Shell.tsx`、`web/src/shell/ui/Dialog.tsx` | 切片加载与路由安装；`Dialog` 的 `md` 尺寸 |
| 源码 | `web/src/locales/zh-CN.json`、`web/src/styles/shell.css` | `keys.*` 文案；`.keys-*` 样式段 |
| 测试 | `crates/core/src/config/keymap.rs` 内 `#[cfg(test)]` | 12 条用例 |
| 测试 | `web/src/shell/keys/model.test.ts` | 14 条用例 |
| 测试 | `web/src/actions/key.test.ts` | 评审范围内新增的归一与解析用例 |

未覆盖范围：

- `web/src/shell/terminal/keys.ts` 的 `isCopyChord` / `isBareCtrlChord`、`shell/terminal/controllers.ts`（属 `TASK-0020`，本轮只消费其接口）。
- `crates/core/src/config/migrate.rs`、`validate.rs`、`group.rs`、`effective.rs` 的全部实现（只在判定迁移口径时读其契约）。
- `web/src/actions/registry.ts` 的出厂键位表（`PU-013` 已定稿，只在核对 4.3.4 动作表时读取）。
- 未做真机走查：录制、保存、重启保留与 `F1` / 裸 `Ctrl` / `Ctrl+Shift+W` / `Ctrl+Shift+F` 四键的实际按键路径无运行期证据（见「已登记偏离与待确认项判定」第 5 条）。
- 未评审 `PU-025` 的设置页分类与 `settings.keybindings` 索引（不在本单元）。

## 2 门禁与追溯检查

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| G1 需求已确认 | 是 | `REQ-0001` v1.11，`status: confirmed`，`OWNER` / 2026-11-25；`FR-032`、`FR-033` 在需求表内且为已确认 |
| G2 设计已确认 | 是 | `DD-0001` v1.5，`status: confirmed`，`OWNER` / 2026-11-25 |
| 代码标注 `Ref: TASK-xxxx/FR-xxx` | 否 | `ipc/key.rs`、`shell/keys/model.ts`、`actions/bindings.ts`、`stores/ui.ts`、`Shell.tsx` 已标 `TASK-0022`；`config/keymap.rs` 只标 `DD-0001` 与 `TP-053`，缺任务号与 `FR-032`，见 R-005 |
| 引用的需求 ID 真实存在 | 是 | `FR-032`、`FR-033`、`API-061` ~ `API-063`、`TP-053` 均在 `REQ-0001` / `DD-0001` 内；`stores/keymap.ts` 的章节引用指向错误，见 R-005 |
| 实现与实现设计的接口契约一致 | 部分 | 命令名、入参键名、错误码（`E-CFG-003`、`E-CFG-004`）、上限 4、空数组即显式不绑定、同作用域冲突均与 5.1 与 4.1.5 一致；`key_save` 入参与 `key_list` 出参的契约差异见「已登记偏离与待确认项判定」第 1、2 条；`keybindings.json` 缺字段时的整份回退与 4.1.5 关键流程第 1 条不符，见 R-002 |

## 3 问题清单

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| R-001 | blocking | `web/src/shell/keys/KeysDialog.tsx:279`；`web/src/shell/keys/model.ts:132` ~ `:134` | 某动作已有 4 个组合时「＋」按钮直接 `disabled`，用户既拿不到拒绝提示也看不到上限值；`keys.issue.limit`（`每个动作最多绑定 4 个组合键`，`zh-CN.json:244`）整条文案在界面上不可达——录制只能由该按钮发起，`addCombo` 的 `limit` 分支永远走不到 | `REQ-0001` `FR-032` 验收「给定某一动作已绑定 4 个组合，再添加第 5 个，应被拒绝并提示上限 4」；`DD-0001` 4.3.6「快捷键编辑器」（`＋` 追加至上限 4 个） | 二选一：① `＋` 保持可点，点击后仍进入录制并走 `addCombo`，由 `issue === 'limit'` 渲染 `t('keys.issue.limit')`；② 保留禁用态但在行内常显「n/4」并对禁用按钮加 `title` 说明上限。两种都要补一条用例：满 4 个时再次添加必须得到 `limit` 结果与可读文案 |
| R-002 | blocking | `crates/core/src/config/model.rs:386` ~ `:405`；`crates/core/src/config/keymap.rs:153` ~ `:191` | `KeybindingsFile.schema_version`、`Keybinding.combos`、`Keybinding.scope` 都没有 `#[serde(default)]`；`load` 虽然用 `unwrap_or(0)` 读出了版本，却没有「版本低于当前」的分支（`migrate.rs` 只服务连接库）。于是手工写入的 `keybindings.json` 只要缺 `schema_version`，或某条缺 `scope`，`from_value` 就整份失败 → 备份 `.bak` 后回退空表，用户全部自定义绑定在界面上消失，下一次写入还会把文件覆盖为空。这与 `model.rs` 自己写的「`schema_version` 缺失按 0 处理」直接矛盾；而 4.3.4 明确「`keybindings.json` 只存动作 ID 与组合键，不存标题」，照该口径手写的条目必然缺 `scope`，即文档化的手工编辑方式一走就踩 | `DD-0001` 4.1.5「配置仓储」关键流程第 1 条（读 `schema_version` → 逐版本迁移并在迁移前备份 `.bak` → 结构校验，任一损坏只回退该文件）；4.3.4「动作、按键与菜单」注册表段（`keybindings.json` 只存动作 ID 与组合键）；`REQ-0001` `FR-032`（自定义绑定必须可持久保留）；`DD-0001` 6.1 错误码表 `E-CFG-002` 的界面映射「通知条 + 已回退默认值」 | 二选一：① 给 `schema_version`、`bindings`、`combos`、`scope` 加 `#[serde(default)]`（`combos` 缺省空数组、`scope` 缺省 `Global`），缺字段只影响该条，随后由已有的逐条 `sanitize` 决定保留或丢弃；② 在 `load` 中为 `version < SCHEMA_VERSION` 增加 v0→v1 归一（补 `schema_version`、给每条补 `scope` 与 `combos`）后再反序列化，沿用「迁移前备份」语义。两种都需补一条用例：文件缺 `schema_version`、某条缺 `scope` 时，其余绑定必须保留 |
| R-003 | minor | `web/src/actions/key.ts:61`；`web/src/shell/keys/model.ts:28`、`:66`、`:78`；`web/src/stores/keymap.ts:30`、`:50` | 三处无消费方的导出与字段：`EMPTY_USER_BINDINGS` 注释称供单元用例，但全仓库没有引用；`BindingRow.overridden` 只在 `model.test.ts` 断言，对话框从不读；`KeymapState.loaded` 只写不读 | `_common.md` 设计与依赖（最小暴露）；`TASK-0022` 任务卡已知约束（承接 `RV-0007` 的 `R-004` 死导出清理） | 删除三处；若确实要用，`loaded` 用于「首次加载完成前不渲染一览」，`overridden` 用于行内标注「已自定义」——不要保留只为测试服务的字段 |
| R-004 | minor | `web/src/shell/keys/KeysDialog.tsx:225`、`:101` ~ `:104` | 冲突与上限只渲染在列表上方的单行 `.keys-message`，冲突行本身没有标红，用户需要在长列表中自己找被拒绝的动作 | `DD-0001` 4.3.6「快捷键编辑器」（冲突就地标红并拒绝保存） | 让失败结果带上 `actionId`，在该行加 `keys-row-error` 样式并在组合区就地渲染原因；顶部汇总可保留 |
| R-005 | minor | `crates/core/src/config/keymap.rs:1` ~ `:6`；`web/src/stores/keymap.ts:2` | 追溯与章节引用偏差：`keymap.rs` 头部只引 `DD-0001` 与 `TP-053`，缺本任务号与 `FR-032`；`stores/keymap.ts` 引「`DD-0001` 5.4 `API-061` 至 `API-063`」，而这三条在 5.1「跨层命令」，5.4 是前端存储表且未登记本轮新增的 `useKeymapStore` | `_common.md` 命名（代码中的需求追溯标注）；`DD-0001` 5.1 与 5.4 | `keymap.rs` 头补 `Ref: TASK-0022 / FR-032、FR-033`；`stores/keymap.ts` 改引 5.1；`useKeymapStore` 在 5.4 表补一行（按序取 `API-119`），随本任务的设计回写批次一起提交 |
| R-006 | minor | `crates/core/src/config/keymap.rs:430` ~ `:445` | `sanitize` 对同一 `action_id` 的多条记录全部保留（`validate_binding` 显式跳过同动作），`list()` 会返回重复行，`save` 只更新第一条，重复条目在文件里长期留存 | `DD-0001` 3.1 领域模型 `Keybinding`（按动作各一条，`model.rs:403` 注释同） | `sanitize` 按 `action_id` 去重：后出现的条目覆盖前者（合并组合键后按上限截断亦可），并记一条 `E-CFG-004` 问题；补一条重复条目的加载用例 |
| R-007 | minor | `web/src/shell/keys/KeysDialog.tsx:145` ~ `:154`、`:76` ~ `:81` | 保存是逐条 `key_save`：中途失败时前面的条目已落盘、对话框不关，而 store 重拉后的 `rows` 会触发草稿重置，用户剩余未提交的改动被静默丢弃，界面上只看到一条错误提示 | `_common.md` 错误处理（错误必须携带上下文、不返回假成功）；显式优于隐式 | 明确部分提交语义：失败时保留未提交项、提示「已保存 N 项、M 项失败」并保留草稿；或改批量提交（新增批量语义需先回写 5.1） |
| R-008 | minor | `web/src/shell/keys/model.ts:127` ~ `:130`；`web/src/shell/keys/KeysDialog.tsx:43` ~ `:45` | 目标行不存在或为 `stale` 时返回 `issue: 'conflict'` 且 `ownerActionId: null`，界面会拼出「`X` 已被其它动作占用：」（占用者为空）；该分支从 UI 不可达（失效行不渲染「＋」），属误导性语义的死分支 | `_common.md` 显式优于隐式；错误语义需与文案一致 | 增加 `issue: 'unavailable'` 并给对应文案，或删除该防御分支并注明「调用方保证目标行存在且非失效」 |
| R-009 | minor | `crates/core/src/config/keymap.rs:29` ~ `:78`；`web/src/actions/key.ts:78` ~ `:189` | 组合键的规范形式在两端各有一份实现：修饰键顺序、具名主键、符号主键与别名分别维护。`DD-0001` 4.3.4 的口径是「注册表、`keybindings.json`、冲突检测与比较全部用这一种写法……改这一处等于改全部键位」；目前若两端清单不同步，前端录制的组合只会在保存时被宿主以「组合键格式非法」拒绝，用户看不到具体分歧 | `DD-0001` 4.3.4「组合键的规范形式」 | 抽取共享键位清单（生成物或 JSON 数据）供两端读取；至少在两端各加一条以 4.3.4 列出的全部主键与符号别名为输入的对拍用例，任一端新增主键时用例先失败 |
| R-010 | minor | `crates/app/src/lib.rs:181` ~ `:188` | 快捷键配置的启动期问题只进日志：`E-CFG-001` / `E-CFG-002` 发生时用户界面上没有任何提示，绑定被回退或按只读运行都是静默的 | `DD-0001` 6.1 错误码表：`E-CFG-002` 界面映射为「通知条 + 已回退默认值」，`E-CFG-001` 为「启动提示 + 保留旧文件说明」 | 把 `KeymapLoadOutcome.problems` 汇入启动通知（与连接库同一批处理），至少覆盖 `E-CFG-001`、`E-CFG-002`，并在文案里指到 `keybindings.json` 实际路径 |

## 4 规范执行情况

| 规范章节 | 结果 | 关联问题 |
| --- | --- | --- |
| 语言「不可让渡的硬约束」（逐条） | 通过 | Rust：生产代码无 `unwrap` / `expect` / `panic!`（`read_lock` / `write_lock` / `lock` 用 `unwrap_or_else` 从 poison 恢复，属恢复语义，不是用 panic 处理可预期错误；`expect` 仅出现在 `#[cfg(test)]`）；错误一律 `Result` + `thiserror` 变体 + `?` 传播，无空吞错；无 `unsafe`；无 `Rc<RefCell<_>>`；写锁不跨 `.await`（命令为同步函数）。TS：`tsc --noEmit` 0 error，`strict` 与四项附加检查随仓库配置；评审范围内无 `any` / `as any` / `@ts-ignore` / `var` / `==`；Promise 全部 `await` 或有 `.catch`（`Shell.tsx:57`）；`keydown` / `compositionstart` / `compositionend` / `blur` 四个监听在返回函数里成对注销；`key_list` 返回值经 `parseKeybindings` 运行时校验，未见 `as Foo` 直投 |
| 设计与依赖 | 通过 | 合并规则只有 `actions/bindings.ts` 一处；解析顺序是一张作用域优先级表，未给既有函数堆 `if / switch`；新增「失效项」由数据驱动（`stale` 行），不是特例分支 |
| 依赖注入与共享状态 | 通过 | `resolveKey` 的注册表、`isWired`、`userBindings`、`platform`、`overridden` 全部由调用方注入，与文件头「不读隐式全局」一致；`installKeyBindings` 内 `isSuspended` 直读 `ui` 切片是显式的运行期开关，已写注释说明用途 |
| 结构与括号 / 命名 | 通过 | 大括号齐备，K&R 由 Prettier / `cargo fmt` 保证；命名一致（Rust `snake_case` + `should_xxx_when_xxx`，TS `camelCase` + `shouldXxxWhenYyy`）。说明：`KeysDialog` 主函数约 240 行，主体是 JSX 与四个事件处理器，与既有 `Palette` 同级，本轮不作问题；若行内提示改成就地标红（R-004）后继续增长，先拆行组件 |
| 常量与魔法值 | 通过 | 上限在两端均为常量（`MAX_COMBOS_PER_ACTION`）；`keymap.rs:420` ~ `:426` 的 `1..=24`、`len() > 2` 是 `F1` ~ `F24` 的范围字面量，建议随 R-009 抽成命名常量，与前端 `FUNCTION_KEY_PATTERN` 同源 |
| 错误处理 | 有问题 | R-007（部分提交无回执）、R-008（错误语义误用）、R-010（启动期错误不进界面）。其余：字段级错误带 `hint_ref`（`keybindings.combos` / `keybindings.action_id`），写失败带路径上下文，冲突错误指出占用动作 |
| 资源与内存 | 通过 | 写操作「临时文件 → fsync → 改名替换」，失败清理 `.tmp`；内存只在落盘成功后替换；监听器成对注销；无定时器与订阅泄漏 |
| 确定性与并发 | 通过 | 写路径单写者队列 + `RwLock`，读方拿快照；保序用 `Vec` 与文件顺序，未用 `HashMap` 遍历序做业务判断；只读模式下拒绝一切写入并保持文件不变 |
| 安全 | 通过 | 无硬编码密钥或内网地址；组合键与动作 ID 先校验格式再落盘；路径由宿主数据目录注入；文案与动作标识经 React 转义，无 `dangerouslySetInnerHTML`；未引入 `eval` / `new Function` |
| 测试与提交（含静态检查） | 有问题 | R-001（上限提示无用例覆盖，因为不可达）、R-002（缺字段回退无对应用例）。已复核：`cargo test -p lithterm-core --lib config::keymap` 12 条通过；`cargo fmt --check` 0 差异；`cargo clippy -p lithterm-core -p lithterm-app --all-targets -- -D warnings` 0 告警；`npx tsc --noEmit` 0 error；评审范围内 `npx eslint` 0 error；`vitest run src/shell/keys src/actions/key.test.ts` 40 条通过（模型 14 条、路由 26 条）。提交 `3ce17b2` 的文件清单与任务卡范围一致，未夹带范围外改动（`Dialog.tsx` 的 `size` 与 `terminal/keys.ts` 删除 `shouldCopySelection` 都属本单元） |

## 5 已登记偏离与待确认项判定

| 序 | 偏离 / 待确认项 | 判定 | 理由与条件 |
| --- | --- | --- | --- |
| 1 | `key_save` 以整个 `Keybinding` 为入参并把 `scope` 落盘（`API-062` 原文只列动作标识与组合键数组） | 有条件接受 | 宿主必须拿到作用域才能执行「同作用域跨动作冲突」校验（4.1.5 关键流程第 3 条要求「同一作用域内不重复」），前端提交注册表作用域是该分工下唯一可行做法，且与 `model` 3.1 把 `scope` 列为持久化字段一致。条件：① 先关 R-002——按 4.3.4「只存动作 ID 与组合键」手写的条目缺 `scope` 时不得整份回退；② 设计回写批次把 `API-062` 入参补成「动作标识、组合键数组、作用域」，`API-061` 出参同步补 `scope`，并删掉 4.3.4 与 3.1 的矛盾表述 |
| 2 | `key_list` 只返回用户绑定，`stale` 与跨动作冲突由前端判定（`API-061` 原文写由宿主返回 `stale` 标记） | 接受 | 动作注册表在界面层（4.3.4 `ActionDescriptor` 为「代码内注册表」，`CMP-003`），宿主没有动作 ID 全集，4.1.5 第 4 条「`keymap.rs` 读取注册表导出的默认组合……标记 `stale`」在当前架构下不可实现；实现与 `API-061` 说明列「只返回用户绑定，默认值由前端按注册表合并」一致，`buildBindingRows` 也已按 `TP-053` 把失效项列在末尾并可单删。条件：设计回写时把 `API-061` 出参里的「含 `stale` 标记」删掉，4.1.5 第 4 条改写为「前端按注册表合并并标记」，避免后续按旧文字返工 |
| 3 | 快捷键编辑器挂在「帮助 › 快捷键一览」，设置页分类与索引留给 `PU-025` | 接受 | 4.3.4 动作表对 `help.keys` 的说明是「快捷键一览，出厂不给键位，从菜单或命令面板进入」，本单元正是这条入口；设置页六类与 `settings.keybindings`（4.3.6「设置项索引」）属 `PU-025`。条件：`PU-025` 复用 `shell/keys/**` 与本文件的行组件，不得另写第二份编辑器或第二套冲突判定（`buildBindingRows` / `addCombo` / `changedBindings` 三个纯函数即复用点） |
| 4 | 仓库无 jsdom 与 testing-library，录制与提示只做纯函数用例，没有组件级交互用例 | 有条件接受 | 基建缺失属既有遗留，`js-ts.md` 的硬约束未要求组件测试；本轮模型层 14 条用例覆盖了上限、同动作重复、跨作用域冲突、显式解绑、失效项忽略与裸 `Ctrl` 判定，逻辑面已覆盖。条件一：R-001 必须补一条用例外（满 4 个再添加必须得到可读提示），这条正是缺交互用例漏掉的；条件二：录制、保存、重启保留、裸 `Ctrl` 确认四条路径由 `OWNER` 真机走查留痕（见第 5 条），并建议尽快为交互测试基建单开任务 |
| 5 | 真机走查（`F1` / 裸 `Ctrl` / `Ctrl+Shift+W` / `Ctrl+Shift+F` 四键、重启保留）待 `OWNER` 补记 | 有条件接受 | 这四项是 `FR-032`、`FR-033` 与 `TP-053` 的验收路径，其中「远端收不到该按键」无法用单元用例证明，只能真机确认；代码侧解析顺序（4.3.4「按键解析顺序」第 2~5 条）与裸 `Ctrl` 确认弹窗均已落地，暂不据此判 blocking。条件：回执四项结果写入 `work-log.md` 后本文件方可升 1.0；回执前不得 `plan-edit.py finish` 或归档。建议追加第 5 项：对话框打开时按 `F1` 不出现快捷键一览（与命令面板同一互斥逻辑） |

## 6 结论

- 结论：存在 blocking 问题，退回 S3。
- blocking 问题数：2（R-001、R-002）。
- minor 问题数：8（R-003 ~ R-010）。
- 遗留项处理：R-001、R-002 必须在复评前关闭并各补一条用例（满 4 个的上限提示；缺 `schema_version` / `scope` 时绑定不丢）。R-003、R-005、R-006 在本次改动文件内、成本低，建议同轮整改；R-004、R-007、R-008 属提示与提交语义，可与 R-001 一并处理；R-009 建议随设计回写批次落共享键位清单，R-010 与连接库的启动通知合并处理。复评同样需新开会话，并在本文件追加「复核记录」。
- 请 `OWNER` 确认的一句话：快捷键自定义的数据模型、三条命令、生效表合并与解析顺序都符合 `FR-032` / `FR-033` 与 4.1.5、4.3.4、4.3.6 的口径，但达到 4 个组合后界面既不给上限提示、也看不到「最多 4 个」，且手工写入的 `keybindings.json` 缺 `schema_version` 或 `scope` 会让全部自定义绑定整份回退，因此本轮不作 G4 通过，退回 S3 修掉这两项并补对应用例后再评审。

## 7 变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 0.1 | 2026-11-30 | 初稿（基于模板 v1.0）：blocking 2、minor 8，结论退回 S3 | code-reviewer |

## 8 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：门禁与追溯前置检查、问题分级、规范执行表（先语言硬约束、后通用各节）、结论二选一 |
