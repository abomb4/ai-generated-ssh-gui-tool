---
template_version: 1.0
doc_id: RV-0002
doc_type: review
stage: S4
status: confirmed
stakeholder: OWNER
related_tasks: ["TASK-0014"]
reviewed_scope:
  - crates/app/src/platform/memory/mod.rs
  - crates/app/src/platform/memory/windows.rs
  - crates/app/src/platform/memory/linux.rs
  - crates/app/src/platform/memory/macos.rs
  - crates/app/src/lib.rs
  - crates/app/Cargo.toml
  - web/src/stores/mem.ts
  - web/src/stores/mem.test.ts
  - web/src/shell/StatusBar.tsx
  - web/src/shell/status.ts
  - web/src/shell/status.test.ts
  - web/src/ipc/gateway.ts
  - web/src/locales/zh-CN.json
  - web/src/styles/shell.css
  - web/src/types/generated/MemorySnapshot.ts
  - web/src/types/generated/MemoryStatus.ts
based_on: ["REQ-0001", "ARCH-0001", "DD-0001"]
reviewer: code-reviewer
version: 1.0
updated: 2026-11-25
---

# 代码评审：S10 内存展示

## 1 评审范围

| 类型 | 路径 / 模块 | 说明 |
| --- | --- | --- |
| 源码（Rust） | `crates/app/src/platform/memory/{mod,windows,linux,macos}.rs` | 快照类型、采样循环、可见性门控、Windows 归属与私有工作集 |
| 源码（Rust） | `crates/app/src/lib.rs`、`crates/app/Cargo.toml` | 采样器装配与依赖登记 |
| 源码（TS） | `web/src/stores/mem.ts`、`web/src/shell/StatusBar.tsx`、`web/src/shell/status.ts`、`web/src/ipc/gateway.ts` | store、状态栏展示、`app:mem` 校验与订阅 |
| 资产 | `web/src/locales/zh-CN.json`、`web/src/styles/shell.css`、`web/src/types/generated/Memory{Snapshot,Status}.ts` | 文案键、置灰样式、生成类型 |
| 测试 | `web/src/stores/mem.test.ts`、`web/src/shell/status.test.ts`、`platform/memory/mod.rs` 内嵌测试 | 前端 store / 字段规则 / 私有工作集读取 |

未覆盖范围：

- `web/src/shell/Shell.tsx` 仅确认订阅/退订装配（不在评审范围正文，只核对成对注销）。
- TP-063、TP-064、TP-066 为集成 + 手工用例，待 S10-05 OWNER 真机验收，本次不代跑。
- `cargo fmt / clippy / test`、`tsc / eslint / vitest` 未在本会话重跑，以 `task.md` 变更记录与交接摘要的通过记录为准；另以全量检索确认范围内代码无 `#[allow(...)]`、`eslint-disable`、`@ts-ignore`、`as any` 等屏蔽手段（检索范围内 0 命中）。

## 2 门禁与追溯检查

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| G1 需求已确认 | 是 | REQ-0001 v1.11，OWNER / 2026-11-25 |
| G2 设计已确认 | 是 | ARCH-0001 v1.10、DD-0001 v1.0，OWNER / 2026-11-25 |
| 代码标注 `Ref: TASK-xxxx/FR-xxx` | 是 | 详见 R-006：本轮新增代码所在的 `lib.rs`、`gateway.ts`、`shell.css` 文件头仍只有上一轮任务引用 |
| 引用的需求 ID 真实存在 | 是 | FR-037、FR-059、FR-060、NFR-031、API-116、API-117 均在已确认文档中 |
| 实现与实现设计的接口契约一致 | 否 | 载荷字段与 API-116 一致；但 Windows 读取路径的 API 序列与 DD-0001 4.2.4 第 3 条不一致，见 R-001 |

## 3 问题清单

| ID | 级别 | 位置（文件:行） | 问题 | 依据（规范 / 设计） | 修复建议 |
| --- | --- | --- | --- | --- | --- |
| R-001 | blocking | crates/app/src/platform/memory/windows.rs:108 | `OpenProcess` 使用 `PROCESS_QUERY_INFORMATION`，且读取路径是 `QueryWorkingSet` 取页地址后再 `QueryWorkingSetEx` 两步；设计写的是 `OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION)` + `QueryWorkingSetEx`。API 序列与所需权限均偏离已确认设计，且 `task.md` 变更记录只登记了①②③三条偏离，未包含此项。该权限比设计宽，枚举其它用户进程时受更严限制，与最小权限原则相悖 | DD-0001 4.2.4「Windows 归属与指标」第 3 条；ARCH-0001 7.8；`_common.md` 9 安全「最小权限」 | 二选一并留痕：①按设计收敛——首个 `QueryWorkingSet` 需要的权限在回写 DD-0001 4.2.4 时写明，`QueryWorkingSetEx` 改用 `PROCESS_QUERY_LIMITED_INFORMATION` 句柄；②保持现实现，回写 DD-0001 4.2.4 为实际 API 序列并在 `task.md` 登记偏离，OWNER 确认 |
| R-002 | blocking | web/src/ipc/gateway.ts:344-357 | 新增的边界校验函数 `parseAppMem` 没有任何测试：`status` 非法值、字段缺失、非有限数字等异常路径均无用例，正常路径也无断言 | `_common.md` 11 测试与提交「每个改动都带可运行测试，覆盖正常/边界/异常三条路径；无测试的实现不算完成」；js-ts.md 4 测试 | 补 `parseAppMem` 用例（合法载荷、字段缺失、`status` 非法、数字非有限各一条），放 `ipc/parse.test.ts` 或新增 `gateway.test.ts` |
| R-003 | minor | crates/app/src/platform/memory/windows.rs:64-69 | 设计要求对 `GetProcessInfos` 返回的进程「去重并排除宿主自身」，实现只排除了宿主自身，未去重；若集合返回重复 PID 会重复累加 | DD-0001 4.2.4 第 2 条「去重并排除宿主自身」 | 用 `BTreeSet<u32>` 去重后再遍历（rust.md 2 确定性条款） |
| R-004 | minor | crates/app/src/platform/memory/windows.rs:38、76-80、86-91 | 失败日志与 DD-0001 4.2.4「推送与日志」的差异细节：①单 PID 失败记录了具体 PID，设计限定「只记 PID 数量与失败原因」；②枚举失败 warn 用 `ENUMERATION_WARNED` 永久只发一次，连 30 秒窗口的周期性可观测性也没有（WebView2 反复重启等场景后续失败无日志） | DD-0001 4.2.4「推送与日志」：失败日志按 30 秒窗口限流，只记 PID 数量与失败原因 | 单 PID 日志去掉 `process_id` 字段或回写设计；warn 改 30 秒窗口限流（记录上次告警时刻即可） |
| R-005 | minor | web/src/stores/mem.ts:13；web/src/shell/status.ts:53 | `MEMORY_FAIL_LIMIT` 在两个文件各定义一份（同值 6），存在漂移风险，违反单一事实源 | `_common.md` 1 设计与依赖「相关代码聚在同一模块」；`_common.md` 5 常量与魔法值 | 保留 `mem.ts` 的定义（贴近 store 语义），`status.ts` 改为 import 并删除本地定义 |
| R-006 | minor | crates/app/src/lib.rs:3；web/src/ipc/gateway.ts:2；web/src/styles/shell.css:3 | 本轮在这三个文件新增了实质代码（采样器装配、`parseAppMem`/`onAppMem`、置灰样式），文件头的 `Ref` 仍只写 TASK-0004 / TASK-0006，未补本轮任务与 FR 引用 | `.harness/workflow/coding.md` 3 步骤第 3 条「文件头标注 `Ref: TASK-xxxx/FR-xxx`」 | 三处文件头追加 `TASK-0014 / FR-059、FR-060`（`gateway.ts` 另补 API-116） |
| R-007 | minor | crates/app/Cargo.toml:44 | 新增依赖 `windows-core = "0.62"` 未在 DD-0001 2.3 依赖表登记（表内只有 `webview2-com` 与 `windows-sys`），也未说明它与 `webview2-com` 0.39 依赖树的版本关系 | DD-0001 2.3 依赖表；`.harness/workflow/coding.md` 4 通用交付物「依赖新增必须在 work-log 说明理由与替代方案比较」 | 在 DD-0001 2.3 补 `windows-core` 行（用途：`Interface::cast` 转换 `ICoreWebView2Environment8`），确认锁文件中版本与 `webview2-com` 一致 |
| R-008 | minor | crates/app/src/platform/memory/windows.rs:106、137、184 | 内部错误用 `Result<_, String>` 而非 `thiserror` 领域错误。按 rust.md 1「错误类型」的字面要求属硬约束违反；但该错误仅在本模块内产生并即刻转为日志，不跨边界传播、不对外暴露，且 DD-0001 4.2.4 未为此路径登记错误码（失败语义按设计走 `MemoryStatus::Failed`），按 204 模板的 blocking 定义（违反设计/安全/无测试/数据或安全风险）不构成 blocking。请 OWNER 裁定是否放宽 | rust.md 1「错误类型」；DD-0001 4.2.4「推送与日志」 | 定义轻量错误枚举（如 `MemoryReadError`，携带 API 名与错误码）替换 `String`，`Display` 输出现有文案；或由 OWNER 确认「模块内日志用 String」的例外 |

## 4 偏离判定

| 偏离（task.md 变更记录） | 判定 | 说明与条件 |
| --- | --- | --- |
| ① 非 Windows 除启动首帧外每 5 秒重发 `unsupported` | 接受 | FR-060 要求界面显示「不支持统计」，而前端在页面加载完成后才订阅事件，设计「推送一帧就不再启动定时器」的单帧必然丢失，字段会永远停在占位符；周期重发是满足需求的必要手段，且仍满足「不发起进程枚举」（`mod.rs` 非 Windows 分支不调用任何枚举）。条件：回写 DD-0001 4.2.4「Linux 与 macOS 预留」与 TP-066（「`app:mem` 只推送一帧」不再成立），作为关单前置 |
| ② 失败日志按「首次枚举失败 warn、单 PID debug」限流，未做严格 30 秒窗口 | 原则接受 | 避免 5 秒刷屏的目标与设计一致；但两处细节与条款不符已列为 R-004（单 PID 记录了具体 PID；warn 永久一次失去周期可观测性）。修复 R-004 时按 30 秒窗口实现或回写设计即可，不再单列偏离 |
| ③ 新窗口事件注册留到 S9 多窗口任务 | 接受 | `task.md` 范围边界明确排除「多窗口事件注册的完整覆盖」；当前仅主窗口，`any_window_visible` 与周期采样遍历 `webview_windows()`，对新窗口仍生效，只缺「恢复可见立即采样」的即时性。S9 多窗口任务接入时补 |

## 5 规范执行情况

| 规范章节 | 结果 | 关联问题 |
| --- | --- | --- |
| Rust 硬约束：错误一律 `Result`、无 `unwrap/expect/panic` 处理可预期错误 | 通过 | 生产代码无 `unwrap/expect`；测试内 `expect` 属允许例外 |
| Rust 硬约束：错误类型 thiserror | 有问题 | R-008（`Result<_, String>`，按模板 blocking 定义降为 minor） |
| Rust 硬约束：unsafe 有 `// SAFETY:` 注释且限最小作用域 | 通过 | `windows.rs` 全部 unsafe 块均有 SAFETY 注释，COM 调用与句柄守卫封闭在模块内 |
| Rust 硬约束：所有权与 RAII | 通过 | `ProcessHandle` 守卫保证句柄全路径关闭；借用优先，无 `Rc<RefCell>` |
| Rust 硬约束：并发（锁边界、不持锁跨 await） | 通过 | 无互斥锁；`Notify` + `spawn_blocking`，采样不在持锁状态执行 |
| Rust 硬约束：确定性（BTreeMap/Vec，不依赖 HashMap 序） | 有问题 | R-003（归属进程列表未去重；建议 BTreeSet） |
| 设计与依赖（依赖倒置、开闭、单一职责、最小暴露、不改入参） | 通过 | 平台差异收敛在 `platform::memory` 内，`snapshot` 对外单入口；入参未改 |
| 依赖注入与共享状态（无可变全局、同步策略声明） | 通过 | `ENUMERATION_WARNED`（AtomicBool）与 `PAGE_SIZE`（OnceLock）均有注释说明理由，属受控共享 |
| 结构与括号 / 命名 | 通过 | K&R 由 fmt 强制；语句体全带大括号；测试名 `should_xxx_when_xxx` |
| 常量与魔法值 | 有问题 | R-005（`MEMORY_FAIL_LIMIT` 双份定义）；其余常量均已命名 |
| 错误处理（不吞错、错误带上下文、敏感信息脱敏） | 通过 | 失败均落日志且带错误码/原因；日志无命令行与进程内容 |
| 资源与内存（确定性释放） | 通过 | 句柄 Drop 释放；订阅在前端 `Shell.tsx` 成对注销 |
| 确定性与并发（锁作用域、共享状态同步策略） | 通过 | 见上两行；5 秒定时器 `MissedTickBehavior::Delay` 防积压 |
| 安全（最小权限、外部输入校验、无硬编码） | 有问题 | R-001（`PROCESS_QUERY_INFORMATION` 超出设计权限）；前端边界校验与脱敏通过 |
| 测试与提交（含静态检查） | 有问题 | R-002（`parseAppMem` 无测试）；Rust 侧测试覆盖分项求和、`unsupported`、私有工作集读取，前端覆盖 store 三态与字段规则 |
| js-ts 硬约束（strict 全开、禁 any、边界运行时校验、Promise 不悬空、资源成对释放、禁 var/==） | 通过 | `tsconfig.json` 含全部要求的 strict 项；`parseAppMem` 手写守卫属允许方式；订阅在 `Shell.tsx` 成对注销；范围内无 `any`、`==`、悬空 Promise |

## 6 结论

- 结论：存在 blocking 问题，退回 S3
- blocking 问题数：2（R-001、R-002）
- minor 问题数：6（R-003 至 R-008）
- 遗留项处理：
  - R-003 至 R-006 建议随本轮 blocking 一并修复；R-007、R-008 与偏离①的文档回写（DD-0001 4.2.4、TP-066、2.3 依赖表）可按 TASK-0006 先例另开设计任务处理，但回写完成是 8.2 关单前置。
  - 修复后须**新开会话**复评（G4 硬门禁），复评范围同本次；S10-05 真机验收（TP-063、TP-064、TP-066）仍由 OWNER 执行，与复评无先后依赖但均须完成方可关单。

## 7 复评记录（RV-0002 整改复核，新会话）

复评于 2026-11-25 在新会话执行，未读 work-log 的实现过程。范围与必读同 RV-0002，另含
`web/src/ipc/parse.ts` 与 `web/src/ipc/parse.test.ts`（R-002 整改后 `parseAppMem` 的迁移位置）。
本节只记录复核对账，不改动原问题清单条目。

### R-001 ~ R-008 逐条核对

| ID | 原级别 | 整改证据（文件:行） | 复评结论 |
| --- | --- | --- | --- |
| R-001 | blocking | `windows.rs:176-185`：`OpenProcess(PROCESS_QUERY_INFORMATION)` + `QueryWorkingSet` 枚举页地址 + `QueryWorkingSetEx` 累加私有页，与 DD-0001 4.2.4 第 3 条回写后的序列逐字一致；回写文本已写明「`QueryWorkingSet` 要求 `PROCESS_QUERY_INFORMATION`，LIMITED 不保证可用，因此申请前者；仍不申请读写进程内存的权限」；`task.md` 变更记录已登记为权限口径偏离 | 关闭。设计回写口径确认可接受：实现与回写完全一致，权限仍为最小集合（只查询、不读写），符合 `_common.md` 9「最小权限」；DD-0001 v1.1 的 OWNER 确认保留为 G4 关单前置 |
| R-002 | blocking | `parseAppMem` 迁至 `parse.ts:53-68`，`gateway.ts:26` 改为 import；`parse.test.ts:61-85` 补 5 条用例：合法载荷、字段缺失、`status` 非法、数字非有限、载荷非对象 | 关闭。正常 / 边界 / 异常三路径齐备，满足 `_common.md` 11；本会话实跑通过（结果见「复评验证」） |
| R-003 | minor | `windows.rs:255-269` 返回 `BTreeSet<u32>`，`windows.rs:284` 收集时去重，升序遍历 | 关闭。满足 DD-0001 4.2.4 第 2 条「去重并排除宿主自身」（宿主排除在 `windows.rs:126`）与 rust.md 1「确定性」 |
| R-004 | minor | `windows.rs:39-40` `LOG_INTERVAL_MS = 30_000`；`windows.rs:79-103` `RateLimit` 30 秒窗口（`SELF_WARN` / `ENUMERATION_WARN` / `PARTIAL_DEBUG` 三个实例）；`windows.rs:151-161` 单 PID 失败只记 `failed_count` 与首个失败原因，不含具体 PID | 关闭。与 DD-0001 4.2.4「推送与日志」回写后的口径一致 |
| R-005 | minor | `MEMORY_FAIL_LIMIT` 仅在 `status.ts:53` 定义；`mem.ts:5` 注释指向该单点，无本地副本 | 关闭 |
| R-006 | minor | `lib.rs:3`、`gateway.ts:2`、`shell.css:3` 文件头均补 `TASK-0014 / FR-059、FR-060`，`gateway.ts` 另含 API-116 | 关闭 |
| R-007 | minor | `Cargo.toml:44-45` 登记 `windows-core`；DD-0001 2.3 新增 `windows-core` 行（锁文件、与 `webview2-com` 同版本、仅 `cfg(windows)`）与 `thiserror` 行（R-008 一并登记）；本会话核对 `Cargo.lock`：`windows-core` 仅 0.62.2 一个版本，与 `webview2-com` 0.39.1 依赖树统一，无第二套版本 | 关闭 |
| R-008 | minor | `windows.rs:53-76` 以 `thiserror` 定义 `MemoryError`（各变体携带 API 名与 Win32 错误码，`Display` 输出与原日志文案一致），仅在本模块内产生并即刻转日志，不跨边界传播；`Cargo.toml:34` 登记 `thiserror = "2"`；DD-0001 2.3 注明「错误不跨模块边界，也不对外暴露」 | 关闭。thiserror 处理确认可接受：领域错误枚举 + 边界层转换，符合 rust.md 1 的硬约束；错误未对外暴露故无需在 DD 4.2.4 新增错误码，与既有登记一致 |

### 7.2 复评验证（本会话实跑）

| 检查 | 结果 |
| --- | --- |
| `vitest run src/ipc/parse.test.ts src/shell/status.test.ts` | 2 文件 31 条全部通过 |
| `cargo test -p lithterm-app platform::memory` | 5 条通过（含 Windows 当前进程私有工作集读取） |
| `cargo clippy -p lithterm-app -- -D warnings` | 0 告警 |
| 范围内检索 `#[allow(...)]`、`eslint-disable`、`@ts-ignore`、`as any` | 0 命中 |
| 生产代码 `unwrap` / `expect` | 无（`mod.rs:263` 在 `#[cfg(test)]` 内，属允许例外） |

### 7.3 复评结论

- 结论：通过
- blocking 问题数：0（R-001、R-002 关闭）
- minor 问题数：0（R-003 至 R-008 关闭）；复评未发现新增问题
- 遗留（非评审问题，关单前置）：
  - DD-0001 v1.1（R-001 权限口径回写与 2.3 依赖登记）仍为 `review`，需 OWNER 确认并跑 `doc-lint --gate` 0 error 后置 `confirmed`。
  - S10-05 真机验收（TP-063、TP-064、TP-066）由 OWNER 执行，工作日志已记验收结论「已展示」。
  - 代码与 task 卡本轮不提交（OWNER 2026-11-25 裁定）。

## 8 变更记录

| 版本 | 日期 | 变更内容 | 作者 |
| --- | --- | --- | --- |
| 1.0 | 2026-11-25 | OWNER 确认复评通过：R-001 ~ R-008 全部关闭，G4 通过；`DD-0001` v1.1 同步确认，状态置 `confirmed` | OWNER |
| 0.2 | 2026-11-25 | RV-0002 复评（新会话）：R-001 ~ R-008 逐条核对全部关闭，实跑前端 31 条、Rust 内存模块 5 条测试与 clippy 0 告警；结论「通过」；原 0.1 评审条目未改写 | OWNER |
| 0.1 | 2026-11-25 | 初稿（基于模板 v1.0）：新会话评审，未读 work-log 实现过程，未重跑构建与测试 | OWNER |

## 9 模板变更记录

| 模板版本 | 日期 | 变更内容 |
| --- | --- | --- |
| 1.0 | 2026-11-18 | 初版：门禁与追溯前置检查、问题分级、规范执行表（先语言硬约束、后通用各节）、结论二选一 |
