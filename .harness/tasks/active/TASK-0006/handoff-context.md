# 交接摘要：TASK-0006

> 接手先读本文件，再看 `task.md` 的任务分解与 `work-log.md` 的倒序日志。
> 最后更新：2026-11-25 11:30。

## 1 一句话现状

S4 第三次复评已完成（2026-11-25，新会话）：结论「**通过**」，blocking 0、minor 24，全文见 `review.md`（RV-0001 增补 0.3）。上一轮 7 条 blocking 的修复并经两轮复核后全部闭合：R-007 残余的 11 个文件已补 `Ref: TASK-0006 / FR-xxx`，R-018 改为「store 按会话标识暂存事件 + `attach` 顺序回放 + 同步失败写 `phase`」。**下一步：OWNER 确认 G4 与「通过」结论；另开设计任务回写文档；把本轮修复提交后归档。**

## 2 上游与依据

- 需求：`docs/01-requirements.md` FR-007 至 FR-011、FR-014、FR-015、FR-018
- 设计：`docs/03-implementation-design.md`
  - 3.2 会话状态机、3.4 不变量
  - 4.1.1 会话引擎（输出批次、ack、原文环、保活、关闭顺序）
  - 4.1.2 SSH 传输与认证、4.3.6 算法三级清单
  - 5.1 API-077 至 API-092、5.3 核心层接口
- 上游任务：TASK-0005（S2 连接库，已归档 `tasks/archive/TASK-0005/`）

## 3 已完成并验证

| 内容 | 文件 | 验证方式 |
| --- | --- | --- |
| 九个会话相位、事件到迁移的纯函数、非法事件返回 `E-INTL-001` | `crates/core/src/session/phase.rs` | 单测 6 条 |
| `SessionInfo`、四态映射、`suspect`、`algo_risk`、尺寸下界、`TunnelState` | `crates/core/src/session/info.rs` | 随核心层用例 |
| 输出批次：64KB 或 16ms 成批、单批 256KB、余量留待下批、序号自增 | `crates/core/src/session/batcher.rs` | 单测 5 条 |
| 信用账本：待发 4MB、在途 2MB、ack 按序号整体回收并以累计字节覆盖、3s/30s 闸门 | `crates/core/src/session/credit.rs` | 单测 7 条 |
| 4MB 原文环：覆盖最早字节、`first_line` 随覆盖换行递增、一次取出 | `crates/core/src/session/replay.rs` | 单测 7 条 |
| 四组算法三级清单、默认清单、转 russh `Preferred`、`algo_risk` 计算 | `crates/core/src/ssh/algorithms.rs` | 单测 9 条 |
| 主机密钥判定回调、握手状态、russh 错误映射 | `crates/core/src/ssh/handler.rs` | 单测 4 条 |
| 三类认证、私钥权限检查、质询轮次与往返超时 | `crates/core/src/ssh/auth.rs` | 单测 6 条 |
| 建连、握手等待、认证入口、PTY 通道读写与尺寸 | `crates/core/src/ssh/transport.rs` | 单测 5 条 |
| `known_hosts` 行语义匹配与原子写入、`~/.ssh` 私钥发现 | `crates/core/src/ssh/known_hosts.rs`、`keys.rs` | 单测 19 条 |
| 连接有效值：连接覆盖 → 全局 → 内置默认，越界夹取，编码只认 UTF-8 | `crates/core/src/config/effective.rs` | 单测 6 条 |
| 输出流水线：原文环 → 聚合器 → 待发队列，4MB 停读、2MB 在途、ack 回收 | `crates/core/src/session/pipeline.rs` | 单测 8 条 |
| 会话任务：命令邮箱、三路 `select`、相位推进、登录后命令、关闭顺序 | `crates/core/src/session/actor.rs` | 单测 5 条（替身传输） |
| 输出帧：10 字节小端头（版本、标志、序号、长度） | `crates/core/src/session/frame.rs` | 单测 2 条 |
| 宿主层：会话表、12 条命令、4 个事件、每会话一个 Channel、质询一次消费 | `crates/app/src/ipc/session.rs` | 单测 9 条 |
| 前端：帧解析、ack 节流、xterm 装配、标签条、四态覆盖层 | `web/src/shell/terminal/**`、`SessionsPane.tsx`、`stores/sessions.ts` | 单测 10 条；tsc/eslint/build/check:size 全过 |
| 校验门 | — | `cargo test -p lithterm-core` 169 条、`-p lithterm-app` 25 条、`vitest` 36 条；`clippy -j 1 -D warnings`；`fmt --check`；`eslint`；`check:size` 189.9KB/500KB |

## 4 已写但未验证

无。未跑的是真连接路径（真实 sshd、`stty size`、断线），按计划由 S3-06 验收。

## 5 当前卡点

无阻塞项。B-01、B-02、B-03 均已关闭。

待办事项（不阻塞 S3-04）：

1. Windows 私钥 ACL 检查：OWNER 已决定接受「少提醒」，按「改设计 + 登记限制」处理，不改代码；待与编码条款同批做文档同步。
2. 编码收窄后的文档同步：`docs/03-implementation-design.md` 仍写 UTF-8 与 GBK，`config/validate.rs` 仍允许 `encoding` 取 `GBK`，与「仅 UTF-8」不一致；`config/effective.rs` 已在会话侧强制回退 UTF-8，文档校验层待同批处理。

## 6 下一步（具体到动作）

1. 请 OWNER 确认 G4 与 `review.md` 0.3 的「通过」结论（blocking 0），确认后把 frontmatter `status` 升 `confirmed`。
2. 把本轮修复（R-007 残余标注、R-018 事件归属、前端 5 条用例）作为一次独立提交落库；提交前重跑 `cargo clippy -p lithterm-core -p lithterm-app -j 1 -D warnings`、`cargo test --test-threads=1`、`tsc --noEmit`、`eslint`、`vitest run`（本会话已实测全绿）。
3. 另开设计任务做关单前文档回写（`DD-0001` 8.2 判据）：`FR-015`、`FR-044` 与 `DD-0001` 3.2／3.4／4.1.1／4.1.2／4.3.2／4.3.3／6.2／6.3、`config/validate.rs` 的 `GBK` 取值、依赖表补剪贴板插件并处理 `encoding_rs`（N-003）。
4. 顺手处理四条清理项（各 1 至 3 行）：N-005 重连解绑旧 `Channel` + `startSession` 去重（与 R-019 同一处）、N-006 订阅失败可见、N-007 两个 barrel 文件头、N-008 `exit` 暂存口径。
5. 进 S5 归档：把可复用经验写入 `knowledge/`（如「视图卸载会误关会话」「WebView2 剪贴板权限提示」「重连不要重挂视图，否则丢回滚」「事件在会话标识落表前到达要按标识暂存」），再把任务目录移到 `tasks/archive/`。

## 7 跨任务遗留（不在 S3 范围，勿丢）

1. 系统钥匙串后端（Windows 凭据管理器）与凭据补偿队列落盘 —— S2 遗留，当前只在进程内。
2. 分组折叠状态落盘 —— S2 遗留，当前不写配置。
3. `devUrl` 已移除、窗口由宿主在页面加载完成时显示、`AppError` 可选文本字段改 `Box<str>` —— S1 的三处实现偏离，已记但未回写 ARCH/DD 的对应条款。
4. 编码首版仅 UTF-8：OWNER 2026-11-24 决定 GBK 与编码切换延后，核心层不建独立解码器、原始字节直通前端；DD 4.1.1 的编码条款与 `term.encoding` 的取值校验需在下次文档变更时同步。
5. Windows 私钥 ACL 未检查：Unix 已检查组与其他位；Windows 只确认文件可读并记一条 debug 日志。OWNER 2026-11-24 决定接受「少提醒」，按「改设计 + 登记限制」处理，DD 4.1.2 的 ACL 条款待同批同步。
6. S3-04 未覆盖、需后续子任务承接的三项：①临时目标入口（`conn_quick`，`session_open` 目前只认连接库标识）；②保活与 `suspect` 标记（4.1.1 第 6 条，尚无看门狗任务）；③隧道绑定与 `tunnel:state`（CMP-009）。三项都不阻塞 S3-05 的终端视图。
7. 宿主层事件载荷的 TS 导出已在 R-006 修复中完成（`StatePayload` 等已 `#[derive(TS)]`，前端改用 `types/generated`）；剩余是 N-002：守卫仅判字段类型，未收窄 `phase`／`ui_state`／`exit` 取值与 `error` 结构，`sessionList` 无运行时校验。
8. 主机密钥与质询暂用 `window.confirm` / `window.prompt` 承接（`web/src/shell/terminal/prompts.ts` 已标注占位），正式对话框、记住选项与「移除旧记录」归 4.3.6。
9. 连接清单双击语义从「打开编辑器」改为「打开会话」，编辑器改走右键菜单；与 S2 实现不同，是有意调整。
10. 终端主题与字号取固定值，偏好接入归 S9。
11. `remote-normal` 自动关闭标签：OWNER 2026-11-24 认为可做成配置、重要性低，先保持现状（标签保留并显示已结束），待新增配置键时一并做，属设计变更。
12. 会话自然结束后条目保留在会话表直到标签关闭（为重连读取连接标识）；正式口径应在 DD 4.1.1「关闭」流程里写明，随下次文档同步补。
13. 断线提示改为终端上方提示栏 + 「重新连接」「关闭」按钮，与 DD 4.3.3「覆盖层只提示、不放按钮」冲突；OWNER 已明确要求，待回写设计条款。
14. 终端复制/粘贴改走 `tauri-plugin-clipboard-manager`（Cargo 依赖 + npm 包 + 两项 capability）：`navigator.clipboard` 在 WebView2 会弹站点权限提示并把 `tauri.localhost` 暴露给用户，不可接受。新增依赖已锁定；若后续要支持图片剪贴板，在同一插件上扩权限即可。

## 8 环境与命令口径（踩过的坑）

- 本机 Rust 为 `1.100.0`（工具链名 `stable-x86_64-pc-windows-msvc`），`rust-toolchain.toml` 已对齐。
- 测试必须 `--test-threads=1`，clippy 必须 `-j 1`，否则被沙箱终止（B-01 口径保留）。
- `cargo home` 在 `D:\Software\scoop\persist\rustup\.cargo`（不在用户目录），查 russh 源码从这里进。
- 前端：`pnpm --dir web build`（`pnpm` 为 10.x，全局已装）。所有构建加载内嵌 `web/dist`，不再连 1420。
- 开发隔离数据目录：`--config-dir .devdata/xxx`，启动时会转绝对路径。

## 9 评审提示词

三次评审（0.1 初评、0.2 复评、0.3 第三次复评）均已在独立会话完成，0.3 结论为「通过」。本节提示词为**上一轮**（针对 blocking 2 的那次）原文，仅作留痕；若 OWNER 不认可 0.3 结论或后续再有代码改动，开新会话时把「复核要求」改为「对照代码确认 0.3 的通过是否成立、对 24 条 minor 重新定级、核对四条偏离与五类回写条件」，产出追加为 0.4。

```text
按 .harness/skills/code-reviewer/SKILL.md 与 .harness/templates/204-review.md，对 TASK-0006 做 S4 复评（RV-0001）。

范围（变更集）：crates/core/src/ssh/**、crates/core/src/session/**、crates/core/src/config/effective.rs、
crates/app/src/ipc/session.rs、web/src/ipc/gateway.ts、web/src/shell/{SessionsPane.tsx,terminal/**}、
web/src/stores/sessions.ts、web/src/types/generated/**。

必读：task.md、handoff-context.md、review.md（RV-0001）、standards/_common.md、standards/rust.md、
standards/js-ts.md、standards/db.md 不适用；设计 DD-0001 3.2 / 3.4 / 4.1.1 / 4.1.2 / 4.2.3 / 4.3.1 /
4.3.2 / 4.3.3 / 4.3.6；需求 FR-007、FR-009、FR-010、FR-011、FR-012、FR-014、FR-015、FR-018、FR-033、
FR-044、FR-045、FR-046、FR-055、FR-057。不要读 work-log.md 的实现过程日志。

复核要求：
1. 逐条确认 R-001 至 R-007 是否真的修复（对照代码，不采信汇报）；
2. 对 19 条 minor 重新定级，明确哪些转为 blocking、哪些接受为已知限制；
3. 判定已登记偏离是否接受：编码仅 UTF-8、Windows 私钥 ACL 不查、断线提示栏带「重新连接/关闭」按钮
   （与 DD 4.3.3「只提示不放按钮」冲突）、已结束会话保留在会话表直到标签关闭；
4. 复核新增依赖与能力是否最小化：tauri-plugin-clipboard-manager 的 read-text / write-text 两项。

判据：blocking 为 0，结论写明「通过」或「退回 S3」，并给出 blocking 数量。

产出：在 .harness/tasks/active/TASK-0006/review.md 末尾追加「复评记录」一节，保留 RV-0001 原文不改。
