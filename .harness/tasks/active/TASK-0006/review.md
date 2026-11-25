---
template_version: 1.0
doc_id: RV-0001
doc_type: review
stage: S4
status: draft
stakeholder: OWNER
related_tasks: ["TASK-0006"]
reviewed_scope:
  - "crates/core/src/session/"
  - "crates/core/src/ssh/"
  - "crates/core/src/config/effective.rs"
  - "crates/app/src/ipc/session.rs"
  - "web/src/shell/terminal/"
  - "web/src/shell/SessionsPane.tsx"
  - "web/src/stores/sessions.ts"
based_on: ["REQ-0001", "ARCH-0001", "DD-0001"]
reviewer: code-reviewer
version: 0.1
updated: 2026-11-25
---

# 代码评审：S3 SSH 主链路（TASK-0006）

## 1 评审范围

| 类型 | 路径 / 模块 | 说明 |
| --- | --- | --- |
| 源码 | `crates/core/src/session/{phase,info,batcher,credit,replay,pipeline,actor,frame}.rs` | 相位状态机、会话快照、输出批次、信用账本、原文环、输出流水线、会话任务、输出帧 |
| 源码 | `crates/core/src/ssh/{algorithms,handler,auth,transport,known_hosts,keys}.rs` | 算法三级清单、主机密钥回调、三类认证、传输与 PTY 通道、`known_hosts` 读写、私钥发现 |
| 源码 | `crates/core/src/config/effective.rs` | 连接有效值解析与越界夹取 |
| 源码 | `crates/app/src/ipc/session.rs` | 会话表、12 条命令、4 个事件、每会话一个 `Channel` |
| 源码 | `web/src/shell/terminal/{frame,ack,instance,keys,clipboard,prompts}.ts`、`TerminalView.tsx` | 帧解析、ack 节流、xterm 装配、按键归属、剪贴板、提示承接、终端视图 |
| 源码 | `web/src/shell/SessionsPane.tsx`、`web/src/stores/sessions.ts` | 固定单 `group` 的标签条、会话切片与事件回填 |
| 源码（引用） | `web/src/ipc/session.ts`、`web/src/ipc/gateway.ts`、`web/src/ipc/parse.ts` | 仅为核对接口契约与边界校验约定而读，用于 R-006 |
| 测试 | 各源文件内 `#[cfg(test)]`、`web/src/**/*.test.ts(x)` | 逐条阅读用例覆盖范围，**本次未重跑** |

未覆盖范围：

1. 未重跑 `cargo test`／`clippy`／`vitest`／`tsc`，静态检查以 `work-log.md` 记录为据；本次另行确认无 `#[allow]`、`eslint-disable`、`ts-ignore` 等屏蔽手段（全仓 0 处）。
2. 按 `code-reviewer` 技能「独立会话」条款，未阅读 `work-log.md` 的实现过程记录，避免复用实现会话的假设；只读了 `task.md` 与 `handoff-context.md` 的登记项。
3. 未做真机连接复验（需真实 sshd 与网络），真机结论沿用 OWNER 于 2026-11-25 的「已验证」。
4. 不在本切片：保活与 `suspect`、隧道、SFTP、编码切换重放、`conn_quick` 临时目标、正式对话框、动作注册表。
5. `crates/core/src/config/{model,store,validate}.rs`、`credential/`、`prefs/` 归 TASK-0004／TASK-0005，仅在与本任务接口相交处核对。

## 2 门禁与追溯检查

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| G1 需求已确认 | 是 | `REQ-0001` v1.9，`status: confirmed`，G1 于 2026-11-19 由 OWNER 确认 |
| G2 设计已确认 | 是 | `ARCH-0001` v1.8、`DD-0001` v0.7，均 `confirmed`，G2 于 2026-11-20 由 OWNER 确认 |
| 代码标注 `Ref: TASK-xxxx/FR-xxx` | 否 | 12 个文件全部只标 `DD-0001 …` 或 `TASK-0006 / DD-0001 …`，无一处 FR ID（见 R-007） |
| 引用的需求 ID 真实存在 | 不适用 | 代码未引用任何 FR，无从核对；所引 DD 章节与 `API-xxx` 均真实存在 |
| 实现与实现设计的接口契约一致 | 否 | 错误码（R-001）、重连缓冲（R-002）、取消语义（R-003）、`known_hosts` 落盘（R-004）、帧容错（R-005）、前端 IPC 入口（R-006）六处不一致 |

## 3 问题清单

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| R-001 | blocking | `crates/core/src/ssh/auth.rs:293` | 密码认证被拒时返回 `E-AUTH-003`，而该码在错误码表里的含义是「私钥口令错误／解密失败」。界面按 `error.message` 展示，用户输错密码会看到「私钥口令错误」，与「密码错误」不再区分 | `REQ-0001` FR-011（要求区分密码错误、私钥不可用、私钥口令错误）；`DD-0001` 6.1 错误码表 `E-AUTH-001`「密码或口令错误」与 `E-AUTH-003`「解密失败」两行；`DD-0001` 3.2「认证失败 → 报 E-AUTH-001 或 E-AUTH-002」 | `map_failure` 的 `AuthOutcome::Password` 分支改用 `ErrorCode::AuthFailed`，hint 保留「密码不正确，请重新输入」；`E-AUTH-003` 只留给 `load_private_key` 解密失败路径。补一条用例断言两种失败拿到不同码 |
| R-002 | blocking | `web/src/shell/SessionsPane.tsx:107`、`web/src/stores/sessions.ts:108`、`web/src/shell/terminal/TerminalView.tsx:206` | 重连后回滚内容丢失：`reconnect` 递增 `generation`，视图按 `key={tab.key}-{tab.generation}` 重挂，卸载回调 `bundle.dispose()` 销毁 xterm，新视图新建空终端。用户点「重新连接」后历史输出全部消失 | `REQ-0001` FR-015 验收「点击后在同一标签内重建会话且历史输出仍在」；`DD-0001` 3.2 `closed → resolving`「原标签保留，回滚内容保留」；`DD-0001` 5.1 API-017「同标签内重建，缓冲保留」 | 不再重挂组件：把会话重建收敛为视图内的「换会话标识」流程（保留同一 `TerminalBundle`），仅在 `session_reconnect`/`session_open` 返回后替换 `sessionId`；若必须重挂，则在卸载前用 `terminal.buffer` 导出快照并在新实例 `write` 回放。补一条覆盖「重连后仍有历史输出」的用例 |
| R-003 | blocking | `crates/core/src/session/actor.rs:184`、`crates/app/src/ipc/session.rs:424`、`crates/app/src/ipc/session.rs:333`、`crates/app/src/ipc/session.rs:370` | 连接阶段不可取消：`run` 在 `open()` 期间完全不读命令邮箱，`session_cancel` 只是把 `Close` 投进邮箱，连接中调用等同无效；主机密钥与质询的等待（`decide`／`answer`）没有超时，`conn.auth_prompt_timeout_s` 解析后从未传入。前端在会话标识返回前关闭标签时 `sessionId` 仍为 `null`，`sessionClose` 不会被调用，于是任务、TCP 与提示等待可长期存活 | `DD-0001` 4.1.1 关键流程第 9 条「置取消令牌 → 停止读取与保活 → 取消隧道与传输」；`DD-0001` 5.1 API-024「中止未完成的连接流程」；`DD-0001` 3.2「用户取消 → 报 E-AUTH-202，不重试」；`_common.md` 7「资源必须确定性释放：正常、异常、取消、超时四条路径都要释放」、6「不返回假成功」 | 给 `SessionActor` 加取消令牌，`open()` 的每个 `await` 与取消竞争；`session_cancel` 先置令牌再投 `Close`；两处提示等待加 `effective.auth_prompt_timeout` 上限，超时按 `E-AUTH-201`、用户取消按 `E-AUTH-202` 收敛；前端在 `sessionId` 为空时也要发 `session_cancel`。补取消与超时两条用例 |
| R-004 | blocking | `web/src/shell/terminal/prompts.ts:21` | 主机密钥确认恒传 `remember = false`，`known_hosts::learn` 因此永不触发，每次连接都重新询问；`handler.rs:222` 的 `Accept { remember: true }` 分支成为不可达代码 | `REQ-0001` FR-010「确认后写入本地 `known_hosts`」；`DD-0001` 4.1.2 第 2 条「确认后追加标准行写入文件」；`DD-0001` 3.2「主机密钥未知 → 发确认请求并等待应答，确认后追加」 | 占位对话框至少传 `remember = accept`；正式对话框落地前不引入 `remember` 以外的语义。补一条「接受并记住 → 第二次连接不再询问」的用例（可用临时 `known_hosts` 覆盖 `check`＋`learn` 组合） |
| R-005 | blocking | `web/src/shell/terminal/frame.ts:51` | 版本不符或声明长度超上限时只 `break`，坏帧仍留在 `rest` 开头；下一批字节拼在后面后同一坏帧再次命中，输出永久停滞且缓冲无界增长。文件头注释写「后续帧继续消费」，实现与之相反；用例只断言 `dropped`，未断言恢复 | `DD-0001` 4.3.3「Channel 帧按 10 字节帧头解析，校验版本与序号」；`js-ts.md` 1「边界必须运行时校验」；`_common.md` 11「覆盖正常 / 边界 / 异常三条路径」 | 坏帧处置必须让 `offset` 前进：或按 1 字节重同步，或整段丢弃后从下一个帧头继续；`rest` 不得包含已判定为坏帧的头部。补用例「坏帧 + 正常帧 → 正常帧被返回」 |
| R-006 | blocking | `web/src/ipc/session.ts:76`、`web/src/ipc/session.ts:143` | 会话命令直接 `invoke`、事件直接 `listen<T>`，绕过唯一 IPC 入口 `web/src/ipc/gateway.ts`（该文件头写明「唯一的 IPC 入口，调用后立即做边界校验」）；四类事件载荷还是前端手写接口，宿主结构体未派生 TS 类型，字段漂移既无编译期也无运行时防护 | `DD-0001` 5.4 API-114「`ipcGateway`：命令封装、错误归一、超时，全界面调用」；`js-ts.md` 1「边界必须运行时校验…消息体」；`DD-0001` 5.1「前端 `gateway.ts` 与宿主注册表按同一份清单生成」 | 会话命令与四类事件并入 `gateway.ts`，按 `parse.ts` 的写法补 `parseSessionState`／`parseSessionExit`／`parseHostKeyPrompt`／`parseAuthPrompt`；宿主侧 `StatePayload` 等加 `#[derive(TS)]` 与 `export_bindings`，前端改用生成类型；补一条守卫用例（字段缺失应报错） |
| R-007 | blocking | `crates/core/src/session/phase.rs:3`、`crates/core/src/ssh/transport.rs:3`、`crates/app/src/ipc/session.rs:3`、`web/src/shell/terminal/TerminalView.tsx:2`（共 12 个文件） | 文件头只标 DD 章节与任务号，无一处 `FR-0xx`，需求到代码的追溯链断开；同一仓库 TASK-0004 的同类文件按 `Ref: TASK-0004 / DD-0001 …、FR-058` 书写，本任务未沿用 | `workflow/coding.md` 3 步骤 3「文件头或类注释标注 `Ref: TASK-xxxx/FR-xxx`」、6「每条实现都能追到 `FR-xxx`」；`_common.md` 3「代码中的需求追溯标注 `Ref: TASK-xxxx/FR-xxx`」；`DD-0001` 8.2「切片关单前逐条确认」 | 逐文件补 FR：`session/{phase,info,actor,pipeline}` → FR-014、FR-018；`ssh/{auth,transport,handler,known_hosts,keys,algorithms}` → FR-007 至 FR-011；`ipc/session.rs` → FR-014、FR-015；`terminal/**`、`SessionsPane.tsx`、`stores/sessions.ts` → FR-014、FR-015、FR-018。一个文件可标多条 FR |
| R-008 | minor | `crates/app/src/ipc/session.rs:413` | `session_close` 先 `sessions().remove(id)` 再让任务收尾，`session:exit` 是在条目已消失之后发出的；任务仍在 `closing` 期间 `session_list` 就查不到它 | `DD-0001` 4.1.1 关键流程第 9 条「发 `session:exit` → 从会话表移除」 | 改为「投 `Close` → 等待任务发出的 `session:exit`／句柄关闭 → 再移除」；或在移除前把该条目标记为 `closing` 保留到 `exited` 回调 |
| R-009 | minor | `crates/app/src/ipc/session.rs:531` | `term_ack` 在会话已移除时经 `send` 返回 `E-NET-302`，而 `term_ack` 在契约里没有错误码，语义是「乱序或回退直接忽略」；前端虽 `catch` 忽略，但日志会多出噪声 | `DD-0001` 5.1 API-026「错误码列：无」 | 会话不存在时对 `term_ack` 直接返回成功（静默忽略），与 API-026 的幂等口径对齐 |
| R-010 | minor | `crates/app/src/ipc/session.rs:465` | 非 UTF-8 编码返回 `E-CFG-004`，而 API-021 登记为 `E-IPC-001`；同函数的「会话不存在」用的是 `E-IPC-001`，同一个命令出两种类别 | `DD-0001` 5.1 API-021；`DD-0001` 6.1 `E-IPC-001`「命令参数校验失败」 | 参数越界统一用 `E-IPC-001`；`E-CFG-004` 只留给配置写入路径 |
| R-011 | minor | `crates/core/src/ssh/transport.rs:26`、`crates/core/src/ssh/transport.rs:29`、`crates/core/src/config/effective.rs:153` | 握手超时取 30s、认证每轮取 30s，与设计写明的「握手 15s 与认证 60s 是固定值」不一致；`conn.auth_prompt_timeout_s` 解析出有效值后无任何消费者，属无效配置 | `DD-0001` 6.3「握手 15s 与认证 60s 是固定值，不进覆盖项」；`DD-0001` 6.2 `conn.auth_prompt_timeout_s` | 二选一：按设计改常量，或确认新口径后回写 `DD-0001` 6.3；`auth_prompt_timeout` 必须接进提示等待（与 R-003 同一处修复） |
| R-012 | minor | `crates/core/src/session/actor.rs:203` | `open()` 先 `advance(Resolved)` 再做 DNS 解析，`resolving` 相位被瞬间跳过；解析失败发生在 `tcp` 相位，与状态机「`resolving` 解析失败 → `failed`（`E-NET-003`）」的分工不符 | `DD-0001` 3.2 状态表 `resolving` 两行 | 把「解析成功」事件移到 `SshTransport::connect` 的解析之后（拆成 `resolve` 与 `connect` 两步），或回写 3.2 承认相位合并 |
| R-013 | minor | `web/src/shell/SessionsPane.tsx:20`、`crates/core/src/session/phase.rs:82` | 「重新连接」对 `closed` 与 `failed` 可用，但对 `suspect` 不可用；`SessionPhase::can_reconnect` 只认 `Closed` 且无任何调用方，成为死代码 | `DD-0001` 4.3.2「「重新连接」只在 `exit=remote-abnormal` 或 `suspect` 时可用」 | `suspect` 随保活一并接入后再放开该入口；`can_reconnect` 要么被界面/宿主使用，要么删除，避免两处判定口径 |
| R-014 | minor | `web/src/stores/sessions.ts:150`、`web/src/shell/terminal/TerminalView.tsx:171` | 收到 `session:exit` 且 `exit=remote-normal` 时只更新提示，不关闭标签，标签停在「已结束」；`task.md` 的验收标准「标签自动关闭，不留空分屏」未达成 | `REQ-0001` FR-015「输入 `exit` 后标签应自动关闭」；`DD-0001` 3.2「`remote-normal` 时前端关闭该标签」；`DD-0001` 3.4「标签生命周期」 | 已由 OWNER 于 2026-11-24 决定「先保持现状」并登记在交接摘要，属**已登记偏离**。归档前必须按 `DD-0001` 8.2 回写 FR-015 与 3.2／3.4／4.3.3，否则切片关单判据不成立；若 OWNER 改变决定，则在此处实现自动关闭 |
| R-015 | minor | `web/src/shell/terminal/TerminalView.tsx:301` | 断线提示栏带「重新连接」「关闭」两个按钮 | `REQ-0001` FR-015「提示区域内不放按钮」；`DD-0001` 4.3.3「断线覆盖层只提示、不放操作按钮」 | 同属已登记偏离（OWNER 明确要求），处理方式同 R-014：归档前回写 FR-015、4.3.2 与 4.3.3，并把「操作统一收在标签右键菜单」的表述改成与实现一致 |
| R-016 | minor | `web/src/shell/terminal/TerminalView.tsx:100` | 帧负载整批交给 `terminal.write`（单批可达 256KB），未按设计「每帧从待写队列取不超过 128KB 写入终端」切片；也未校验批次序号连续性（重号或跳号无提示） | `DD-0001` 4.3.3 输出消费 | 在写入前按 128KB 切片；序号连续性用一条 `lastSeq` 断言并在跳号时记 warn（不清屏、不丢帧） |
| R-017 | minor | `web/src/shell/terminal/TerminalView.tsx:64`、`web/src/shell/terminal/instance.ts:14`、`web/src/shell/terminal/instance.ts:41` | xterm 实例在 `session_open` 之前创建；配色、字体、`scrollback: 100_000` 全为字面量，未取 `term.scrollback` 等有效值 | `DD-0001` 4.3.3 生命周期「实例创建不早于 `pty` 相位」、装配「选项来自偏好有效值」 | 先建实例量尺寸再开会话属合理取舍，建议回写 4.3.3 承认；`scrollback` 至少改用 `resolve_connection` 已算出的有效值（`term.scrollback` 由宿主随首帧下发即可），主题与字号随 S9 接入 |
| R-018 | minor | `web/src/shell/terminal/TerminalView.tsx:162`、`web/src/stores/sessions.ts:135` | 事件订阅在 `sessionId` 赋值前建立，但处理函数以 `event.session_id !== sessionId` 过滤，`session_open` 返回前到达的 `session:state`／`session:exit` 全部被丢弃；连接立刻失败时标签可能停在「连接中」且无提示 | `_common.md` 6「不吞错误」；`DD-0001` API-066「会话状态只有一个来源」 | 由 store 按 `tabKey` 暂存「尚未 attach 的事件」，`attach` 时回放；或让 `session_open` 先落表再返回、前端改为按 `tabKey` 订阅。补一条用例 |
| R-019 | minor | `web/src/shell/terminal/TerminalView.tsx:92` | `channel.onmessage` 与 `terminal.write` 回调未判 `disposed`；重连接管期间旧会话仍可能推帧，此时终端已被 `dispose`，写入会抛错到控制台 | `js-ts.md` 1「资源释放：注册与注销必须成对」 | 在 `onmessage` 与回调里首行判 `disposed` 并直接返回；`channel.onmessage` 在卸载时置空 |
| R-020 | minor | `crates/app/src/ipc/session.rs:65`、`crates/app/src/ipc/session.rs:117`、`crates/app/src/ipc/session.rs:275` | 生产代码普遍用 `expect("…锁未中毒")` 处理锁中毒，未按要求为「已证明不可能」写一行理由注释；中毒后整个会话表 panic | `rust.md` 1「禁止用 `unwrap`／`expect`／`panic!` 处理可预期错误…例外必须写一行注释说明为什么不可能」 | 统一改为把中毒映射为 `E-INTL-001`（`LockResult::map_err`）或写一行注释说明「会话表无 `panic` 临界区，中毒即不可恢复」；两种做法选一种并全文件一致 |
| R-021 | minor | `crates/app/src/ipc/session.rs:560` | 有效值用 `GlobalSessionDefaults::default()` 计算，未接真实全局偏好；`conn.timeout_s`、`term.term_type` 等全局键当前对会话无效 | `DD-0001` 6.3「连接值 → 全局值 → 内置默认」；`crates/core/src/config/effective.rs:48` 已注明 S9 前用内置默认 | 已登记为 S9 前状态，不阻塞；建议在该调用点留 `TODO(TASK-00xx)` 指向接入任务，避免长期停在内置默认 |
| R-022 | minor | `crates/core/src/session/frame.rs:18` | `seq`／`len` 用 `unwrap_or(u32::MAX)` 静默截断，越界时产出「长度声明错误」的帧，接收端只会把它当长帧等待或丢弃 | `_common.md` 6「不吞错误」；`rust.md` 1「禁止用 `unwrap` 处理可预期错误」 | 批次上限 256KB 已在 `MAX_BATCH_BYTES` 保证，可在 `encode` 里显式断言该不变量并注释理由；`seq` 溢出按协议错误返回 `Result` 或在上层限制 |
| R-023 | minor | `crates/core/src/ssh/known_hosts.rs:383` | `check` 读文件失败直接返回 `E-FILE-005`，`handler.rs:169` 未按设计「由调用方决定是否降级为按未知主机处理」处理，`known_hosts` 不可读时连接直接失败 | `DD-0001` 4.1.2 第 2 条与 `known_hosts` 错误约定 | 若无显式要求，保持失败并写 warn 亦可，但需回写 4.1.2 说明「不降级」；否则在 `handler` 里把读失败降级为 `Unknown` 再走确认流程 |
| R-024 | minor | `web/src/stores/sessions.ts:48` | `nextKey`、`nextOrdinal` 是模块级可变计数器，未封装在函数或类内 | `js-ts.md` 1「模块级可变状态必须封装在函数或类内部」 | 收进 store 内部字段（`create` 的 `set` 回调里递增）或封装为工厂函数；序号语义（关闭后不回收）保持不变 |
| R-025 | minor | `web/src/shell/terminal/TerminalView.tsx:44`、`web/src/shell/SessionsPane.tsx:22` | 会话视图与标签条无组件级用例：四态展示、断线保留、重连交接、事件过滤都只靠 store 单测覆盖，R-002／R-018 这类缺陷无测试可见 | `workflow/coding.md` 4 步骤 4「每个 `FR-xxx` 至少一条用例，覆盖正常 / 边界 / 异常」；`_common.md` 11 | 至少补三条：`session:exit(remote-abnormal)` 后标签与提示保留；`reconnect` 后历史输出仍在（同时守住 R-002）；`session_open` 返回前到达的失败事件能回填（守住 R-018） |
| R-026 | minor | `crates/core/src/session/actor.rs:268` | `reading_allowed` 名为「是否允许读」，实际在其中调用 `flush_ready` 产生入队副作用，调用点读不出副作用 | `_common.md` 1「显式优于隐式」 | 拆成 `fn can_read(&self, now) -> bool` 与显式的 `flush_ready` 调用，或改名 `flush_and_check_readable` 并在注释里写明副作用 |

## 4 规范执行情况

| 规范章节 | 结果 | 关联问题 |
| --- | --- | --- |
| 语言「不可让渡的硬约束」（Rust，逐条） | 有问题 | 错误（`expect` 锁中毒，R-020）；错误类型（`AppError` 单一出口，通过）；unsafe（0 处，通过）；所有权（借用优先，`Arc` 均用于跨任务共享，通过）；并发（无持锁跨 `.await`，锁边界清晰，通过）；确定性（`BTreeMap`／`Vec` 排序，`HashSet` 只用于去重，通过） |
| 语言「不可让渡的硬约束」（JS/TS，逐条） | 有问题 | 强类型（`tsconfig` 已开四项严格项，通过）；禁止 `any`（0 处，通过）；边界运行时校验（**不通过**，R-006）；Promise 无悬空（均 `await` 或 `catch`，通过）；`const`/`===`（通过）；资源释放（rAF／ResizeObserver／监听器成对，通过，细节见 R-019）；不导出可变对象（R-024）；前端安全（无 `eval`、无 HTML 拼接，通过） |
| 设计与依赖 | 通过 | 传输与通道抽 `SessionTransport`／`SessionChannel` trait，russh 类型不出 `ssh/`；`SessionActor` 不直接构造传输 |
| 依赖注入与共享状态 | 通过 | `SessionSink`、`InteractivePrompt`、`HostKeyPrompt` 均由宿主注入；`SessionManager` 一把 `Mutex` 保护会话表，无全局可变静态 |
| 结构与括号 / 命名 | 通过 | `cargo fmt` 与 Prettier 生效；函数长度与嵌套在限内；测试名 `should_xxx_when_xxx` 与 `shouldXxxWhenYyy` 均符合 |
| 常量与魔法值 | 通过 | 64KB／16ms／256KB／4MB／2MB／3s／30s／200 字节均常量化；仅 `instance.ts` 的 `100_000` 与配色属字面量（R-017） |
| 错误处理 | 有问题 | R-001、R-009、R-010、R-022、R-023；错误对象统一 `AppError`、`detail` 只进日志、日志不带终端正文，均通过 |
| 资源与内存 | 有问题 | R-003（取消路径不释放）、R-019（已销毁终端仍被写入）；原文环与缓冲随会话任务 `Drop` 释放，正常与异常路径通过 |
| 确定性与并发 | 通过 | 所有时间点由调用方传入，测试用可暂停时钟；无「依赖遍历顺序做业务判断」；`actor` 单任务串行处理命令，无锁竞争 |
| 安全 | 通过 | 无硬编码密钥与绝对路径；口令只在内存中传递；`known_hosts` 原子替换；私钥 Unix 权限检查到位。Windows 私钥 ACL 未检查为 OWNER 已批准的已登记偏离（`DD-0001` 4.1.2 待同步），本次不重复计问题 |
| 测试与提交（含静态检查） | 有问题 | R-005（异常路径无用例）、R-025（组件层无用例）；静态检查以工作日志为据（核心 169／宿主 25／前端 50 条、clippy／eslint／fmt／构建／体积全绿），本次确认无 `#[allow]`／`eslint-disable`／`ts-ignore` 等屏蔽 |

## 5 结论

- 结论：存在 blocking 问题，退回 S3
- blocking 问题数：7
- minor 问题数：19
- 遗留项处理：
  1. R-001、R-004、R-005 为小改动（各 1 至 2 处代码 + 用例），R-002、R-003 需动视图重连方式与会话任务取消路径，R-007 为机械补标注；七项修完必须**新开会话**重新评审，不得在同一会话内自证。
  2. R-014、R-015 是 OWNER 已明确要求的偏离，但 `FR-015`、`DD-0001` 3.2／3.4／4.3.2／4.3.3 仍是旧口径。按 `DD-0001` 8.2「设计与实现不一致处已回写本文」，归档前必须完成回写，否则切片关单判据不成立。
  3. 编码仅 UTF-8、Windows 私钥 ACL 不检查、事件载荷 TS 导出、正式主机密钥对话框、保活与 `suspect` 五项已在交接摘要登记，归入后续任务，不在本次 blocking 范围；其中「事件载荷 TS 导出」与 R-006 同一处修复。
  4. 本次未重跑构建与测试，修复批次请连同 `cargo clippy -j 1 -D warnings`、`cargo test --test-threads=1`、`pnpm --dir web build && pnpm --dir web test` 一并回执。

## 6 变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 0.1 | 2026-11-25 | 初稿（基于模板 v1.0）：G1／G2 已过，代码与设计在错误码、重连缓冲、取消语义、`known_hosts` 落盘、帧容错、前端 IPC 入口、需求追溯七处不一致，判退回 S3 | OWNER |

## 7 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：门禁与追溯前置检查、问题分级、规范执行表（先语言硬约束、后通用各节）、结论二选一 |
