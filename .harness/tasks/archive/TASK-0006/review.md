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

## 8 复评记录（第二版，RV-0001 增补，不改上文）

本记录是对上文 RV-0001 的复评结果，追加而不覆盖：RV-0001 的正文、结论与唯一 minor／blocking 编号保持原样；本次结论以本记录为准。文档版本按增量记 0.2，frontmatter 保留 0.1 以免改动原文。

### 8.1 复评范围与方式

- 被复评提交：`03bb3bb fix(ssh,session,web): 修复 RV-0001 的 7 条 blocking`。
- 复评会话：新开会话，只读 `task.md`、`handoff-context.md`、RV-0001、`standards/{_common,rust,js-ts}.md`、`DD-0001` 与需求条目；**未读** `work-log.md` 的实现过程日志，结论一律来自代码本身，不采信修复汇报。
- 覆盖：`crates/core/src/ssh/**`、`crates/core/src/session/**`、`crates/core/src/config/effective.rs`、`crates/app/src/ipc/session.rs`、`web/src/ipc/gateway.ts`、`web/src/shell/{SessionsPane.tsx,terminal/**}`、`web/src/stores/sessions.ts`、`web/src/types/generated/**`、`crates/app/capabilities/default.json` 与三份依赖清单。
- 本次复跑（静态检查与用例，均为本机实测，非引用工作日志）：

| 项 | 命令 | 结果 |
| --- | --- | --- |
| 核心层用例 | `cargo test -p lithterm-core -j 1 --offline -- --test-threads=1` | 170 passed / 0 failed |
| 宿主层用例 | `cargo test -p lithterm-app -j 1 --offline -- --test-threads=1` | 30 passed / 0 failed |
| 前端用例 | `node node_modules/vitest/vitest.mjs run` | 51 passed / 0 failed（8 个文件） |
| Rust 静态检查 | `cargo fmt --all -- --check`；`cargo clippy -p lithterm-core -p lithterm-app -j 1 --all-targets -- -D warnings` | 均 0 问题 |
| 前端静态与构建 | `tsc --noEmit`；`eslint .`；`vite build`；`scripts/check-size.mjs` | 0 问题；首屏 gzip 191.5KB / 预算 500KB |
| 屏蔽手段 | 全仓检索 `as any`、`: any`、`@ts-ignore`、`@ts-expect-error`、`eslint-disable`、`#[allow(` | 0 处 |

- 未做：真机连接复验（需真实 sshd 与网络）；`cargo build` 发布产物。真机结论仍沿用 OWNER 于 2026-11-25 的「已验证」，不覆盖本条复评发现的缺陷。

### 8.2 逐条复核（R-001 至 R-007）

| ID | 原级别 | 复核结论 | 代码证据 |
| --- | --- | --- | --- |
| R-001 | blocking | **已修复** | `crates/core/src/ssh/auth.rs` 的 `map_failure` 三个分支统一返回 `ErrorCode::AuthFailed`，注释写明 `E-AUTH-003` 只留给私钥口令错误；`load_private_key` 仍按有无口令区分 `E-AUTH-003`／`E-AUTH-002`。用例 `should_mark_auth_failed_when_password_is_still_offered` 断言密码错误不等于 `E-AUTH-003`，`should_mark_method_unsupported_when_server_drops_it` 覆盖 `E-AUTH-004` |
| R-002 | blocking | **已修复** | `TerminalView.tsx` 的挂载 effect 依赖只剩 `[connId, tabKey]`，重连走独立 effect 的 `reconnectTick`；`startSession(true)` 用 `session_reconnect` 后只替换 `sessionId`，`TerminalBundle` 未重建，历史输出留在同一 xterm 实例。`SessionsPane.tsx` 子视图 `key={tab.key}` 不再带 `generation`；`stores/sessions.ts` 的 `reconnect` 明确不清 `sessionId`（重连要用它调 API-017） |
| R-003 | blocking | **已修复** | `crates/core/src/session/actor.rs` 新增 `await_step`：连接阶段每个 `await` 与命令邮箱 `select` 竞争，收到 `Close`／通道关闭即以 `E-AUTH-202` 收敛，用例 `should_abort_connect_when_cancelled` 在 2s 内结束；`auth_prompt_timeout` 经 `SessionSetup` 传进 `authenticate`，`auth.rs` 的 `prompt.answer` 与 `handler.rs` 的 `prompt.decide` 各自加超时（`E-AUTH-201`／按拒绝处理）；`session_cancel` 仍投 `Close`，语义与 `Close` 一致；`TerminalView` 在 `session_open` 返回后发现已卸载会补发 `sessionClose`，不再漏关 |
| R-004 | blocking | **已修复** | `web/src/shell/terminal/prompts.ts` 的 `sessionHostkeyReply(..., accept, accept)`，接受即要求记住，`handler.rs` 的 `Accept { remember: true }` 分支可达并调用 `known_hosts::learn`，写入失败按 `E-HOST-004` 只记 warn、本次连接继续 |
| R-005 | blocking | **已修复** | `web/src/shell/terminal/frame.ts` 版本不符时按声明长度（超上限时只跳帧头）推进 `offset`，声明长度超上限时整段丢弃并等下一批，`rest` 不再包含已判坏的头部；新增用例「坏帧之后应能恢复解析后续好帧」断言正常帧仍被返回 |
| R-006 | blocking | **已修复（有残留）** | 会话命令与四类事件已并入 `web/src/ipc/gateway.ts`，事件经 `parseSessionState`／`parseSessionExit`／`parseHostKeyPrompt`／`parseAuthPrompt` 运行时校验后才交给界面；宿主侧 `StatePayload`、`ExitPayload`、`HostKeyPayload`、`AuthPayload`、`PromptPayloadItem` 已 `#[derive(TS)] #[ts(export)]`，`web/src/types/generated/` 出现对应生成物，`web/src/ipc/session.ts` 手写接口已删除且无残留引用。残留见 N-002 |
| R-007 | blocking | **未修复（部分完成）** | 已补：`session/{actor,pipeline,batcher,credit,replay,frame}.rs`、`ssh/{auth,transport,handler,algorithms}.rs`、`config/effective.rs`、`ipc/session.rs`、`TerminalView.tsx`、`SessionsPane.tsx`、`stores/sessions.ts`。仍无 FR：`session/phase.rs`、`session/info.rs`、`ssh/known_hosts.rs`、`ssh/keys.rs`、`terminal/{frame,instance,keys,clipboard,ack,prompts}.ts`；`ipc/gateway.ts` 现承载会话命令与事件，文件头仍只标 `TASK-0004`。合计 10 个生产文件 + 1 个标注未跟进 |

### 8.3 阻塞问题

| ID | 级别 | 位置（文件:行） | 问题 | 依据 | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| R-007 | blocking（残余） | `crates/core/src/session/phase.rs:3`、`crates/core/src/session/info.rs:3`、`crates/core/src/ssh/known_hosts.rs:3`、`crates/core/src/ssh/keys.rs:3`、`web/src/shell/terminal/frame.ts:2`、`web/src/shell/terminal/instance.ts:2`、`web/src/shell/terminal/keys.ts:2`、`web/src/shell/terminal/clipboard.ts:2`、`web/src/shell/terminal/ack.ts:2`、`web/src/shell/terminal/prompts.ts:2`、`web/src/ipc/gateway.ts:2` | 修复批次补了多数文件的 FR 标注，但仍有 10 个生产文件的文件头只有 DD 章节或 `TP-xxx`，`gateway.ts` 收编会话命令后仍只标 `TASK-0004`；需求到代码的追溯链在这些文件上仍断开 | `workflow/coding.md` 步骤 3「文件头或类注释标注 `Ref: TASK-xxxx/FR-xxx`」、完成判据「每条实现都能追到 `FR-xxx`」；`_common.md` 3「代码中的需求追溯标注 `Ref: TASK-xxxx/FR-xxx`」；`DD-0001` 8.2「切片关单前逐条确认」 | 按文件补：`phase.rs`、`info.rs`、`frame.ts`、`instance.ts`、`ack.ts` 标 FR-014／FR-018；`keys.ts`、`clipboard.ts`、`prompts.ts` 标 FR-010／FR-033／FR-046；`known_hosts.rs`、`keys.rs` 标 FR-010／FR-009；`gateway.ts` 改为 `TASK-0006 / FR-014、FR-015、DD-0001 5.4 API-114`。一条命令可验证：检索 `Ref:` 后应无只有 DD 的会话文件 |
| R-018 | blocking（由 minor 升级） | `web/src/shell/terminal/TerminalView.tsx:205`、`web/src/shell/terminal/TerminalView.tsx:146`、`web/src/stores/sessions.ts:121`、`web/src/stores/sessions.ts:130`、`web/src/shell/SessionsPane.tsx:134` | 事件按 `sessionId` 过滤，而 `sessionId` 要等 `session_open` 返回才赋值：订阅先建立、`startSession` 后调用，后端在 `session_open` 返回前发出的 `session:state`／`session:exit`（含首个 `resolving`、快速失败的 `failed`）被两条订阅同时丢弃；同步失败路径只 `store.fail(notice)`，从不写 `tab.phase`，于是标签状态点停在「连接中」、右键「重新连接」被判为不可用（`RECONNECTABLE_PHASES` 只认 `closed`／`failed`），而界面又没有二次查询 `session_list` 的兜底 | `REQ-0001` FR-011「连接与认证失败的原因分类提示」、FR-014「标签、面板会话列表与状态栏同步」；`_common.md` 6「不吞错误」；`DD-0001` 4.3.1「会话状态只有一个来源」、API-066 | 二选一：①store 按 `tabKey` 暂存「尚未 attach 的事件」，`attach` 时回放并据此写 `phase`；②`session_open` 返回前先把会话落表，前端改按 `tabKey`（而非 `sessionId`）匹配事件。同步失败路径必须同时写 `phase='failed'`。补两条用例：`session_open` 返回前到达的 `failed` 事件能回填；同步失败后标签状态点为失败且右键重连可用 |
| R-007／R-018 | — | — | 两项修完仍须**新开会话**复评，不得在同一会话内自证 | `workflow/coding.md`「禁止在同一会话内评审自己刚写的代码」；`skills/code-reviewer`「独立会话（硬要求）」 | G4 通过前不得进入 S5 |

### 8.4 原 19 条 minor 重新定级

| ID | 原级别 | 复评级别 | 代码现状（本会话核对） | 处置 |
| --- | --- | --- | --- | --- |
| R-008 | minor | minor | `crates/app/src/ipc/session.rs` 的 `session_close` 仍是先 `remove` 再让任务收尾 | 保留；与「已结束会话保留在会话表」偏离同源，随 `DD-0001` 4.1.1 关闭流程回写一并定稿 |
| R-009 | minor | minor | `term_ack` 仍走 `send`，会话不存在时返回 `E-IPC-001`，与 API-026「错误码：无」不符 | 保留 minor（前端已 `catch`，无用户可见后果） |
| R-010 | minor | minor | `session_set_encoding` 仍返回 `E-CFG-004`，API-021 登记为 `E-IPC-001` | 保留 minor；与 R-009 同一类，可一并改 |
| R-011 | minor | **已关闭** | `HANDSHAKE_TIMEOUT` 15s、`AUTH_ROUND_TIMEOUT` 60s 已对齐 `DD-0001` 6.3；`prompt_timeout` 已有消费者（`handler.rs` 主机密钥、`auth.rs` 质询） | 关闭。附带说明：60s 按「每轮」而非「认证总时长」计时，与「等待用户应答不计入」的口径相容，但设计未写明，建议随文档同步补一句 |
| R-012 | minor | minor | `actor.rs` 仍在 `T::connect` 之前 `advance(Resolved)`，`resolving` 相位被瞬间跳过 | 保留；改代码或回写 3.2 二选一 |
| R-013 | minor | minor | `SessionsPane.tsx` 的可重连集合是 `closed`／`failed`；`phase.rs` 的 `can_reconnect` 仍只被自身用例调用 | 保留；`suspect` 未放开、`failed` 反而放开，与 `DD-0001` 4.3.2 两侧都不一致，随保活任务统一 |
| R-014 | minor | minor（接受为已知限制） | `stores/sessions.ts` 收到 `exit=remote-normal` 仍只更新 `exit`／`notice`，不关闭标签 | 接受（OWNER 2026-11-24 决定）；条件是关单前回写 `FR-015` 与 3.2／3.4／4.3.3，见下方偏离判定 |
| R-015 | minor | minor（接受为已知限制） | `TerminalView.tsx` 断线提示栏仍是「重新连接」「关闭」两个按钮 | 接受（OWNER 明确要求）；条件是回写 `FR-015` 与 4.3.2／4.3.3 |
| R-016 | minor | minor | 帧负载仍整批 `terminal.write`（单批可达 256KB），无 128KB 切片，也无 `lastSeq` 连续性判断 | 保留；功能正确，属设计与实现口径差 |
| R-017 | minor | minor（接受，S9 前） | `instance.ts` 仍在 `session_open` 前创建实例，配色、字体、`scrollback: 100_000` 为字面量 | 保留：主题与字号随 S9；`scrollback` 建议在接偏好时一并换成有效值，并回写 4.3.3 生命周期口径 |
| R-018 | minor | **blocking** | 见上方阻塞问题表 | 升级，必须修复并补用例 |
| R-019 | minor | minor | `channel.onmessage` 与 `terminal.write` 回调仍未判 `disposed`，卸载时也未置空 `onmessage` | 保留；重连接管期间旧通道仍可能写已销毁实例 |
| R-020 | minor | minor | `ipc/session.rs` 仍普遍用 `expect("会话表锁未中毒")` | 保留；锁临界区内无 panic 源，消息已陈述不变量，但未达 `rust.md` 要求的「为什么不可能」；建议统一改为 `map_err` → `E-INTL-001`，或在文件头写一条统一说明 |
| R-021 | minor | minor（接受，S9 前） | `start_session` 仍用 `GlobalSessionDefaults::default()` | 保留；建议留 `TODO(TASK-00xx)` 指向 S9 接入点 |
| R-022 | minor | minor | `frame.rs` 的 `encode` 仍 `unwrap_or(u32::MAX)` | 保留；建议显式断言不变量并注释理由 |
| R-023 | minor | minor（接受为已知限制） | `known_hosts` 读失败仍直接 `E-FILE-005`，`handler` 不降级 | 接受「不降级」并回写 4.1.2；否则需在 `handler` 里把读失败降级为 `Unknown` |
| R-024 | minor | minor | `stores/sessions.ts` 的 `nextKey`／`nextOrdinal` 仍是模块级可变计数器 | 保留；违反 `js-ts.md`「模块级可变状态必须封装在函数或类内部」 |
| R-025 | minor | minor | `sessions.test.ts` 新增了「重连保留标识／切换不重连」两条 store 用例，但仍无 `TerminalView`／`SessionsPane` 组件用例 | 保留；本次升级 R-018 正说明缺这一层，至少补「失败事件回填」与「状态点与右键重连一致」两条 |
| R-026 | minor | minor | `actor.rs` 的 `reading_allowed` 仍名不副实且在内部 `flush_ready` | 保留 |

### 8.5 新增 minor

| ID | 级别 | 位置（文件:行） | 问题 | 依据 | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| N-001 | minor | `crates/core/src/ssh/transport.rs:152` | `authenticate` 的文档仍写「密码错误 `E-AUTH-003`」，与 R-001 的修复相反，契约说明与实现冲突 | `_common.md` 10「公开接口必须有契约说明」 | 改为「密码或口令错误 `E-AUTH-001`，私钥口令错误 `E-AUTH-003`」 |
| N-002 | minor | `web/src/ipc/gateway.ts:186`、`web/src/ipc/gateway.ts:292` | 守卫只检查字段是否为字符串／数组，未校验 `phase`、`ui_state`、`exit` 的枚举取值与 `error` 结构；`sessionList` 直接 `invoke<SessionInfo[]>` 未做运行时校验；新增的四个 parse 函数无一条用例 | `js-ts.md` 1「边界必须运行时校验」、`_common.md` 11 | 用取值集合收窄三个枚举字段并校验 `error`；`sessionList` 改走 `unknown` + 守卫；补 3 条守卫用例（缺字段、枚举越界、`error` 结构不符） |
| N-003 | minor | `docs/03-implementation-design.md:277` | 依赖登记表未收录 `tauri-plugin-clipboard-manager` 与 `@tauri-apps/plugin-clipboard-manager`，且仍列着 `encoding_rs`（编码收窄后已不使用） | `DD-0001` 8.2「设计与实现不一致处已回写本文」 | 依赖表补剪贴板插件一行（版本走锁文件）、删除或标注 `encoding_rs` 为「编码切换恢复后启用」 |
| N-004 | minor | `crates/app/src/ipc/session.rs:428` | 前端改为「`session_open` 返回后若已卸载则补 `sessionClose`」，`session_cancel` 已无调用方；该命令在会话不存在时返回 `E-IPC-001`，而 API-024 登记「错误码：无、幂等」 | `DD-0001` 5.1 API-024；`_common.md` 12「空实现／无主代码」 | 要么让 `TerminalView` 在 `sessionId` 为空时改调 `session_cancel`，要么保留命令但把缺失会话视为成功，并在注释写明「供连接阶段取消，前端用补发 close 等价实现」 |

### 8.6 已登记偏离判定

| 偏离项 | 与哪条冲突 | 判定 | 条件 |
| --- | --- | --- | --- |
| 编码首版仅 UTF-8 | `FR-044` 编码切换；`DD-0001` 4.1.1「编码切换」、6.2／6.3 的 `term.encoding` 仍含 `GBK`；`config/validate.rs` 仍接受 `GBK` | **接受**（OWNER 2026-11-24 决定，B-03 关闭；`config/effective.rs` 已把非 UTF-8 回退为 UTF-8 并记 warn，行为确定且可测） | 关单前回写 4.1.1、6.2、6.3 与 `validate.rs` 取值；`FR-044` 标注「首版受限」，并在 `DD-0001` 8.3 或后续任务登记恢复计划 |
| Windows 私钥 ACL 不查 | `DD-0001` 4.1.2「认证」第 4 条「Windows 查 ACL」 | **接受为已知限制**（Unix 分支仍严格检查组与其他位；Windows 只确认可读并记一条 debug，属「少提醒」而非「错误放行」） | 关单前把 4.1.2 改为「Windows 首版只校验可读性」并登记限制；建议单开一条安全跟进项，不要只留在交接摘要 |
| 断线提示栏带「重新连接／关闭」按钮 | `FR-015`「提示区域内不放按钮」；`DD-0001` 4.3.3「断线覆盖层只提示、不放操作按钮」 | **接受**（OWNER 明确要求；按钮只在 `closed`／`failed` 显示，不自动重连，与「不自动重连、保留缓冲」的主体口径不冲突） | 关单前回写 `FR-015` 与 4.3.2／4.3.3，并统一「操作入口」表述（右键菜单仍在，不能写成「唯一入口」）；同时确认这是需求变更而非实现偏离，需 OWNER 签字 |
| 已结束会话保留在会话表直到标签关闭 | `DD-0001` 4.1.1 关键流程第 9 条「发 `session:exit` → 从会话表移除」 | **接受**（重连要按会话标识读 `conn_id`，API-017 需要该条目；条目随标签关闭释放，内存不随会话数无界增长） | 关单前回写 4.1.1 关闭流程为「发 `session:exit` → 保留条目至标签关闭 → 再移除」；与 R-008 的 `session_close` 时序一并定稿，避免两套口径 |

判定说明：以上四项都是 OWNER 已表态或已批准的决定，按仓库约定「用户当前指令优先于既有文档」，本次不再计为 blocking；但 `DD-0001` 8.2 把「设计与实现不一致处已回写本文」列为关单判据，因此四项均为**关单前必须完成的文档回写**，未回写不得按 8.2 关闭本切片。回写应由设计角色在独立任务中完成并请 OWNER 确认，不能由本次复评代笔。

### 8.7 新增依赖与能力最小化复核

| 项 | 现状 | 判定 |
| --- | --- | --- |
| Cargo 依赖 | `crates/app/Cargo.toml` 的 `tauri-plugin-clipboard-manager = "2"`，版本由 `Cargo.lock` 锁定 | 合格 |
| npm 依赖 | `web/package.json` 的 `@tauri-apps/plugin-clipboard-manager ^2.5.0`，与仓库既有 caret 风格一致，`pnpm-lock.yaml` 锁定 | 合格 |
| 能力清单 | `crates/app/capabilities/default.json` 只加 `clipboard-manager:allow-read-text` 与 `allow-write-text`；未开 `clear`、`read-image`、`write-image`、`write-html`、`write-secret`，也未新增 shell／fs／url／window-state | **合格：两项能力正好覆盖 `copyText`（write）与 `pasteText`（read），无多余授权** |
| 与设计的关系 | `ARCH-0001` IF-006 允许「宿主剪贴板命令」，`DD-0001` 2.4 把剪贴板列入五类插件能力；实现选宿主插件而非 `navigator.clipboard`，理由（WebView2 站点权限提示、暴露 `tauri.localhost`）成立 | 与设计相容；仅缺 2.3 依赖表登记（N-003） |

结论：这两项能力是当前用法的**最小集合**，不接受再收窄（只给 write 会让中键粘贴不可用，只给 read 会让复制不可用），也不建议现在扩到图片剪贴板。

### 8.8 规范执行情况（复评）

| 规范章节 | 结果 | 关联问题 |
| --- | --- | --- |
| 语言「不可让渡的硬约束」（Rust，逐条） | 有问题（非 blocking） | 错误：`expect` 锁中毒仍存，R-020 保留；错误类型、unsafe（0 处）、所有权、并发（无持锁跨 `.await`）、确定性均通过 |
| 语言「不可让渡的硬约束」（JS/TS，逐条） | 有问题 | 边界运行时校验已落地但守卫不完整（N-002）；模块级可变状态 R-024；资源释放 R-019；其余（强类型、无 `any`、无 `var`、无悬空 Promise、前端安全）通过 |
| 设计与依赖 | 通过 | 会话命令与事件已收敛到 `gateway.ts`，russh 类型仍不出 `ssh/` |
| 依赖注入与共享状态 | 通过 | 新增插件只在前端 `clipboard.ts` 使用，能力最小；无新增全局可变状态 |
| 结构与括号／命名 | 通过 | `cargo fmt --check`、Prettier、ESLint 均 0 |
| 常量与魔法值 | 通过（R-017 保留） | 帧头、超时、队列上限均已常量化 |
| 错误处理 | 有问题 | R-007 见上；错误码 R-009／R-010／N-004 保留；`E-AUTH-003` 误用已消除（R-001） |
| 资源与内存 | 有问题（R-019） | 取消路径已能在连接阶段释放（R-003 修复）；已销毁终端仍可能被写 |
| 确定性与并发 | 通过 | 时间由调用方传入，单任务串行；本次未引入新并发面 |
| 安全 | 通过 | 剪贴板只给纯文本读写；无硬编码密钥；`known_hosts` 原子替换；Windows ACL 见偏离判定 |
| 测试与提交（含静态检查） | 有问题 | 覆盖率提升（170／30／51），但 R-018／N-002 两条修复项与新增守卫缺用例（R-025） |
| 需求追溯 | 未通过 | R-007 残余 |

### 8.9 复评结论

- 结论：**存在 blocking 问题，退回 S3**
- blocking 问题数：**2**（R-007 残余、R-018 升级）
- minor 问题数：**21**（原 19 条中 R-011 关闭、R-018 升级为 blocking，其余 17 条保留，另新增 N-001 至 N-004）
- 四类已登记偏离：全部**接受**，但均为关单前必须完成的文档回写（编码仅 UTF-8、Windows 私钥 ACL、断线提示栏按钮、已结束会话保留在会话表）
- 新增依赖与能力：**最小化合格**（仅 `read-text`／`write-text`）
- 遗留项处理：
  1. 先修 R-007（机械补 10 个文件的 FR 标注 + `gateway.ts` 任务号）与 R-018（事件按 `tabKey` 暂存回放，或改按 `tabKey` 匹配；同步失败同时写 `phase`），各补用例；改完连同 `cargo clippy -p lithterm-core -p lithterm-app -j 1 -D warnings`、`cargo test --test-threads=1`、`tsc --noEmit`、`eslint`、`vitest run` 回执。
  2. 修完必须**再新开会话**复评（本次已用独立会话，下一轮同样不得自证）。
  3. 四类偏离的文档回写（`FR-015`、`FR-044`、`DD-0001` 3.2／3.4／4.1.1／4.1.2／4.3.2／4.3.3／6.2／6.3、`validate.rs`）与依赖表补登（N-003）由设计角色另开任务完成，是切片按 8.2 关单的前置条件，不属本轮 blocking。
  4. 其余 19 条 minor 按上表处置：R-008 与「会话表保留」偏离合并定稿；R-013 随保活任务统一；R-020／R-022／R-024／R-026 属清理项，可在 S5 前顺手处理。

### 8.10 复评变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 0.2 | 2026-11-25 | 复评 R-001 至 R-007：6 条已修复、R-007 部分完成；19 条 minor 重新定级（1 条关闭、1 条升级 blocking、17 条保留）、新增 4 条 minor；判定四类偏离接受并附回写条件；剪贴板两项能力判为最小集；结论仍退回 S3，blocking 2 | OWNER |

## 9 复评记录（第三版，RV-0001 增补，不改上文）

本记录是对上文与上一轮复评的第三次复核，追加而不覆盖：RV-0001 正文与上一轮记录原文保持不动，本次结论以本节为准。文档版本按增量记 0.3，frontmatter 保留 0.1 以免改动原文。

### 9.1 复评范围与方式

- 复评对象：`03bb3bb` 之后的**未提交工作区**（`git status --short` 显示 16 个文件改动，其中源码 15 个、本轮留痕 1 个）；修复内容为 R-007 残余标注与 R-018 事件归属。关单前应把本轮改动作为一次独立提交落库，复评结论以该提交为准。
- 复评会话：新开会话；只读 `task.md`、`handoff-context.md`、RV-0001（含上一轮记录）、`standards/{_common,rust,js-ts}.md`、`DD-0001` 与需求条目；**未读** `work-log.md` 的实现过程记录，结论一律来自代码本身。
- 覆盖：`crates/core/src/{session,ssh}/**`、`crates/core/src/config/effective.rs`、`crates/app/src/ipc/session.rs`、`web/src/ipc/{gateway.ts,parse.ts}`、`web/src/shell/{Shell.tsx,SessionsPane.tsx,terminal/**}`、`web/src/stores/**`、`web/src/types/generated/**`、`crates/app/capabilities/default.json` 与三份依赖清单、`docs/03-implementation-design.md` 的依赖登记表与偏离相关条款。
- 本次复跑（本机实测，非引用工作日志）：

| 项 | 命令 | 结果 |
| --- | --- | --- |
| 核心层用例 | `cargo test -p lithterm-core -j 1 --offline -- --test-threads=1` | 170 passed / 0 failed |
| 宿主层用例 | `cargo test -p lithterm-app -j 1 --offline -- --test-threads=1` | 30 passed / 0 failed |
| 前端用例 | `node node_modules/vitest/vitest.mjs run`（`web/`） | 56 passed / 0 failed（8 个文件，较上轮 +5） |
| Rust 静态检查 | `cargo fmt --all -- --check`；`cargo clippy -p lithterm-core -p lithterm-app -j 1 --all-targets -- -D warnings` | 均 0 问题 |
| 前端静态与构建 | `tsc --noEmit`；`eslint .`；`vite build`；`scripts/check-size.mjs` | 0 问题；首屏 gzip 191.7KB / 预算 500KB |
| 类型生成一致性 | `node scripts/gen-types.mjs --check` | 生成物与 Rust 源码一致 |
| 屏蔽手段 | 全仓检索 `as any`、`: any`、`@ts-ignore`、`@ts-expect-error`、`eslint-disable`、`#[allow(` | 0 处 |

- 口径说明：本会话 `pnpm` 不在 PATH，构建改用 `node web/node_modules/vite/bin/vite.js build` + `node web/scripts/check-size.mjs`（等价于 `pnpm --dir web build` 的第二步，`tsc --noEmit` 已单独执行）。
- 未做：真机连接复验（需真实 sshd 与网络），真机结论仍沿用 OWNER 于 2026-11-25 的「已验证」。

### 9.2 逐条复核 R-007 与 R-018

| ID | 原级别 | 复核结论 | 代码证据 |
| --- | --- | --- | --- |
| R-007 | blocking（残余） | **已修复（barrel 除外，见 N-007）** | 上一轮点名的 11 个文件已全部补上任务号与 FR：`session/{phase,info}.rs`、`ssh/{known_hosts,keys}.rs`、`terminal/{frame,instance,keys,clipboard,ack,prompts}.ts`、`ipc/gateway.ts` 现分别标 `TASK-0006 / FR-014、FR-015`、`FR-008、FR-009`、`FR-010`、`FR-018、FR-045`、`FR-033`、`FR-046`、`FR-014`、`FR-010、FR-055`、`TASK-0004、TASK-0006 / FR-014、FR-015`。逐条核对引用的 FR 在 `docs/01-requirements.md` 中真实存在且语义对应（FR-033 按键归属、FR-045 回滚行数、FR-046 复制粘贴、FR-055 交互式认证）。实现文件的追溯链已闭合；`session/mod.rs`、`ssh/mod.rs` 两个纯再导出文件仍只有 DD，降级为 N-007 |
| R-018 | blocking（由 minor 升级） | **已修复** | `TerminalView.tsx` 不再自行订阅事件，相位与提示改由 store 切片推导（`const tab = useSessionsStore((state) => state.tabs.find(...))`，`phase = tab?.phase ?? 'resolving'`）；`stores/sessions.ts` 新增按会话标识暂存与回放：`pending` 表 + `pushPending`（会话数上限 16、单会话事件 64）+ `attach` 时先复位再按到达顺序 `buffered.reduce(applyEvent, attached)`，`close` 时清掉该会话的暂存；`fail` 同时写 `phase: 'failed'` 与 `notice`（原注释与实现一致，重连入口据相位放开）；新增 `sessionEventsReady()` 闸门，`startSession` 在 `session_open` 前 await，保证订阅先就位。用例：「标识落表前到达的失败事件在 attach 后回填」「回填按到达顺序应用」「同步失败同时写相位与提示」「事件只写到标识匹配的标签」四条，覆盖上一轮要求的两个场景 |

### 9.3 原 17 条 minor 与 N-001 至 N-004 重新定级

| ID | 复评级别 | 代码现状（本会话核对） | 处置 |
| --- | --- | --- | --- |
| R-008 | minor | `session_close` 仍是先 `remove` 再让任务收尾 | 保留；随「会话表保留到标签关闭」的文档回写一并定稿 |
| R-009 | minor | `term_ack` 仍经 `send`，会话不存在时返回 `E-IPC-001`（API-026 登记「错误码：无」） | 保留 minor，无用户可见后果 |
| R-010 | minor | `session_set_encoding` 非 UTF-8 仍返回 `E-CFG-004`，API-021 登记为 `E-IPC-001` | 保留，可与 R-009 一并改 |
| R-012 | minor | `actor.rs` 仍在 `T::connect` 之前 `advance(Resolved)`，`resolving` 被瞬间跳过 | 保留；改代码或回写 3.2 二选一 |
| R-013 | minor | `RECONNECTABLE_PHASES` 仍是 `closed`／`failed`，`SessionPhase::can_reconnect` 仍只被自身用例调用 | 保留；随保活／`suspect` 任务统一口径 |
| R-014 | minor（接受为已知限制） | `exit=remote-normal` 仍只更新 `exit`／`notice`，不关闭标签 | 接受（OWNER 2026-11-24 决定）；关单前须回写 `FR-015` 与 3.2／3.4／4.3.3 |
| R-015 | minor（接受为已知限制） | 断线提示栏仍是「重新连接」「关闭」两个按钮 | 接受（OWNER 明确要求）；关单前须回写 `FR-015` 与 4.3.2／4.3.3 |
| R-016 | minor | 帧负载仍整批 `terminal.write`（单批可达 256KB），无 128KB 切片与 `lastSeq` 连续性判断 | 保留；功能正确，属设计与实现口径差 |
| R-017 | minor（接受，S9 前） | `instance.ts` 仍在 `session_open` 前建实例，配色／字体／`scrollback: 100_000` 为字面量 | 保留；接偏好时一并换有效值并回写 4.3.3 |
| R-019 | minor | `bindChannel` 的 `onmessage` 与 `terminal.write` 回调仍未判 `disposed`，卸载时未置空 | 保留；与新增 N-005 同一处修复，见下 |
| R-020 | minor | `ipc/session.rs` 仍有 12 处 `expect("…锁未中毒")` | 保留；建议统一 `map_err` → `E-INTL-001` 或在文件头写统一说明 |
| R-021 | minor（接受，S9 前） | `start_session` 仍用 `GlobalSessionDefaults::default()` | 保留；建议留 `TODO(TASK-00xx)` 指向 S9 接入点 |
| R-022 | minor | `frame.rs` 的 `encode` 仍 `unwrap_or(u32::MAX)` | 保留；建议显式断言不变量并注释理由 |
| R-023 | minor（接受为已知限制） | `known_hosts` 读失败仍直接 `E-FILE-005`，`handler` 不降级 | 接受「不降级」；关单前回写 4.1.2 |
| R-024 | minor | `stores/sessions.ts` 的 `nextKey`／`nextOrdinal` 仍是模块级可变计数器 | 保留；违反 `js-ts.md`「模块级可变状态必须封装在函数或类内部」 |
| R-025 | minor | 新增 5 条 store 用例，但仍无 `TerminalView`／`SessionsPane` 组件用例 | 保留；「状态点与右键重连一致」这类断言目前只靠 store 相位间接覆盖 |
| R-026 | minor | `reading_allowed` 仍名不副实且在内部 `flush_ready` | 保留 |
| N-001 | **已关闭** | `transport.rs` 的 `authenticate` 契约说明已改为「凭据不被接受 `E-AUTH-001`，私钥口令错误 `E-AUTH-003`，等待应答超时 `E-AUTH-201`，用户取消由上层收敛 `E-AUTH-202`」，与实现一致 | 关闭 |
| N-002 | minor | `parseSessionState`／`parseSessionExit`／`parseHostKeyPrompt`／`parseAuthPrompt` 仍只判字段存在与类型，未收窄 `phase`／`ui_state`／`exit` 取值、未校验 `error` 结构；`sessionList` 仍 `invoke<SessionInfo[]>` 无运行时校验；四个 parse 函数仍无用例 | 保留；建议用取值集合收窄并补 3 条守卫用例 |
| N-003 | minor | `docs/03-implementation-design.md` 依赖表仍列 `encoding_rs`，未收录 `tauri-plugin-clipboard-manager` 与 `@tauri-apps/plugin-clipboard-manager` | 保留；随偏离回写同批补一行、删一行 |
| N-004 | minor | `session_cancel` 仍无前端调用方，会话不存在时返回 `E-IPC-001`（API-024 登记「错误码：无、幂等」） | 保留；注释写明「前端以补发 `session_close` 等价实现」或缺失会话视为成功 |

### 9.4 本轮新增 minor

| ID | 级别 | 位置（文件:行） | 问题 | 依据 | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| N-005 | minor | `web/src/shell/terminal/TerminalView.tsx:89`、`web/src/shell/terminal/TerminalView.tsx:114` | 重连在**同一实例**上换会话后，旧 `Channel` 的 `onmessage` 没有解绑，且新旧闭包共用同一 `rest`／`tracker` 变量：旧会话收尾时 `shutdown` 会先 `flush_and_send` 再发结束事件，若仍有待发批次就会写进新会话的终端，并让新账本记入旧帧的序号与字节。当前「重新连接」只在 `closed`／`failed` 放开，而 `closed` 状态在冲刷之后才发出，主流程基本不可达；但 `startSession` 无并发去重（双击重连会让两次 `session_open` 共用一个终端），可达性并非为零 | `js-ts.md` 1「资源释放：注册与注销必须成对」；`DD-0001` 4.3.3「输出消费」一次会话一条通道；`REQ-0001` FR-015「重连后历史输出仍在」要求的是旧输出不被重放 | 在 effect 内保留 `let bound: Channel<number[]> \| null` 与自增 `epoch`：绑定新通道前把旧通道 `onmessage` 置为空函数；`onmessage` 首行判 `disposed || epoch !== current` 直接返回（同时覆盖 R-019）；`startSession` 入口用一个 `starting` 标志或 epoch 拒绝重入 |
| N-006 | minor | `web/src/stores/sessions.ts:286`、`web/src/shell/Shell.tsx:26` | 事件订阅失败时 `initSessionEvents` 只在 `finally` 里放行闸门、不返回也不抛给界面，`Shell` 的 `void (async …)` 也没有 `catch`：结果是 `initSessionPrompts` 被跳过（主机密钥与质询再无接收方），后续会话在无接收方的情况下照常打开，相位停在「连接中」，用户看不到任何原因 | `_common.md` 6「不吞错误」 | 闸门放行前把失败原因写进 store（例如 `fail` 到当前标签或一条 toast），或让 `initSessionPrompts` 与 `initSessionEvents` 各自独立启动、互不阻塞 |
| N-007 | minor | `crates/core/src/session/mod.rs:3`、`crates/core/src/ssh/mod.rs:3` | 两个纯再导出文件头仍只有 `DD-0001`，无 `TASK-0006`／`FR-xxx`；若继续用「检索 `Ref:` 后不得只有 DD」的机械口径验收会被判不合格，实际不含实现 | `workflow/coding.md` 步骤 3「文件头或类注释标注 `Ref: TASK-xxxx/FR-xxx`」 | 两个文件头各补 `TASK-0006 / FR-014、FR-018`（session）与 `FR-007 至 FR-011、FR-018`（ssh）；或将验收口径明确为「仅实现文件需追溯」 |
| N-008 | minor | `web/src/stores/sessions.ts:8`、`web/src/stores/sessions.ts:156`、`web/src/stores/sessions.test.ts:129` | 文件头写「在那之前到达的事件先按会话标识暂存」，但 `ingest` 对无归属的 `exit` 直接丢弃：`session_open` 返回前若只到 `session:exit`（或 `reason` 在 exit 事件里更完整），回放时拿不到 `reason`。对应用例的 `exit` 断言实际由前一条 `state` 事件满足，未真正覆盖 exit 回放 | `_common.md` 1「显式优于隐式」、6「不吞错误」；`DD-0001` API-066「会话状态只有一个来源」 | 要么把 `exit` 也按会话标识暂存（上限同 64），要么把注释与用例改到与实现一致并断言「state 携带 exit」这一前提 |

### 9.5 已登记偏离的关单前置条件（判定不变）

四类偏离（编码仅 UTF-8、Windows 私钥 ACL 不查、断线提示栏带按钮、已结束会话保留在会话表）本轮判定与上一轮一致：**接受，但不属本任务代码范围内可闭环的事项**。`DD-0001` 8.2 仍把「设计与实现不一致处已回写本文」列为关单判据，故下列回写是**切片按 8.2 关闭的前置条件**，须由设计角色另开任务完成并请 OWNER 确认，不能由本次复评代笔：

1. `FR-015`（断线提示区域不放按钮、`remote-normal` 自动关闭）、`DD-0001` 3.2／3.4／4.3.2／4.3.3；
2. `FR-044` 首版受限与 `DD-0001` 4.1.1 编码切换条款、6.2／6.3 的 `term.encoding` 取值、`config/validate.rs` 的 `GBK`；
3. `DD-0001` 4.1.2 的 Windows ACL 与「`known_hosts` 读失败不降级」（R-023）；
4. `DD-0001` 4.1.1 关键流程第 9 条改为「发 `session:exit` → 保留条目至标签关闭 → 再移除」，与 R-008 的 `session_close` 时序一并定稿；
5. 依赖登记表补 `tauri-plugin-clipboard-manager` 一行、删除或标注 `encoding_rs`（N-003）。

### 9.6 规范执行情况（第三次复评）

| 规范章节 | 结果 | 关联问题 |
| --- | --- | --- |
| 语言「不可让渡的硬约束」（Rust，逐条） | 通过（遗留非 blocking） | 错误类型、unsafe（0 处）、所有权、并发（无持锁跨 `.await`）、确定性均通过；`expect` 锁中毒见 R-020 |
| 语言「不可让渡的硬约束」（JS/TS，逐条） | 有问题（非 blocking） | 强类型、无 `any`、无 `var`、无悬空 Promise、前端安全通过；边界运行时校验仍不完整（N-002）；资源释放（N-005／R-019）；模块级可变状态（R-024） |
| 设计与依赖 | 通过 | 会话命令与事件收敛在 `gateway.ts`；russh 类型不出 `ssh/`；`TerminalView` 不再直接订阅事件 |
| 依赖注入与共享状态 | 通过 | 新增 `pending`、`eventGate` 都在 store 内部；`createEventGate` 的可变状态收在闭包里，未导出可变对象 |
| 结构与括号／命名 | 通过 | `cargo fmt --check`、Prettier、ESLint 均 0；函数长度与嵌套在限内 |
| 常量与魔法值 | 通过（R-017 保留） | 新增上限 `MAX_PENDING_SESSIONS`／`MAX_PENDING_EVENTS`／`RESIZE_DEBOUNCE_MS` 均已常量化 |
| 错误处理 | 有问题（非 blocking） | N-006 吞订阅失败；R-009／R-010／N-004 错误码口径保留；R-001 的误用已消除 |
| 资源与内存 | 有问题（非 blocking） | N-005 旧通道未解绑；R-019 已销毁终端仍可能被写；`pending` 有双上限，不会无界增长 |
| 确定性与并发 | 通过 | 事件处理是纯函数式归约，`pushPending` 先删再插保证淘汰顺序确定；无新增时钟／网络依赖 |
| 安全 | 通过 | 剪贴板仅纯文本读写；无硬编码密钥；`known_hosts` 原子替换；Windows ACL 见偏离判定 |
| 测试与提交（含静态检查） | 有问题（非 blocking） | 前端 56 条用例中本轮新增 5 条；组件层仍无用例（R-025），N-002／N-005 无用例；静态检查全绿 |
| 需求追溯 | 通过（barrel 见 N-007） | 全部实现文件均有 `Ref: TASK-0006 / FR-xxx`，引用的 FR 真实存在 |

### 9.7 复评结论

- 结论：**通过**
- blocking 问题数：**0**（R-007 残余与 R-018 均已修复）
- minor 问题数：**24**（17 条保留 + N-002 至 N-004 保留 + N-005 至 N-008 新增；R-011、R-018、N-001 关闭）
- G4 判据：blocking 为 0，满足进入 S5 的条件；结论请 OWNER 确认后升 `status: confirmed`。
- 遗留项处理：
  1. 本轮改动仍在工作区未提交，关单前请作为一次独立提交落库，复评结论以该提交为准；提交前重跑 `cargo clippy -p lithterm-core -p lithterm-app -j 1 -D warnings`、`cargo test --test-threads=1`、`tsc --noEmit`、`eslint`、`vitest run` 即可，本次已实测全绿。
  2. 上文五类文档回写是 `DD-0001` 8.2 的关单前置条件，须另开设计任务并请 OWNER 确认；未完成前不得把本切片从 `tasks/active/` 归档。
  3. 建议在 S5 沉淀前顺手处理四项清理：N-005（旧通道解绑 + 重连去重，与 R-019 同一处）、N-006（订阅失败可见）、N-007（两个 barrel 文件头）、N-008（exit 暂存口径），各 1 至 3 行改动，均有明确落点。
  4. 其余 minor 按上表处置：R-013 随保活／`suspect` 任务统一；R-020／R-022／R-024／R-026 属清理项；R-016／R-017／R-021 待偏好接入（S9）时一并处理。

### 9.8 复评变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 0.3 | 2026-11-25 | 第三次复评：R-007 残余与 R-018 均判已修复，N-001 关闭；17 条 minor 保留、N-002 至 N-004 保留、新增 N-005 至 N-008；新增 5 条前端用例与 `gen-types --check` 均通过；结论改为通过，blocking 0，minor 24 | OWNER |
