# 交接摘要：TASK-0006

> 接手先读本文件，再看 `task.md` 的任务分解与 `work-log.md` 的倒序日志。
> 最后更新：2026-11-24 17:05。

## 1 一句话现状

S3-01 至 S3-04 全部关单：会话状态机、SSH 传输与三类认证、输出批次与背压与原文环、连接有效值解析、输出流水线、会话任务、帧编码与宿主层 12 条命令 / 4 个事件；核心层 169 条与宿主层 25 条用例、`clippy -D warnings` 全绿。下一步 S3-05 终端视图，这是第一个可人工验证的节点。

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
| 校验门 | — | `cargo test -p lithterm-core` 169 条、`-p lithterm-app` 25 条；`clippy -j 1 -D warnings`；`fmt --check` 无差异 |

## 4 已写但未验证

无。未跑的是真连接路径（真实 sshd、`stty size`、断线），按计划由 S3-06 验收。

## 5 当前卡点

无阻塞项。B-01、B-02、B-03 均已关闭。

待办事项（不阻塞 S3-04）：

1. Windows 私钥 ACL 检查：OWNER 已决定接受「少提醒」，按「改设计 + 登记限制」处理，不改代码；待与编码条款同批做文档同步。
2. 编码收窄后的文档同步：`docs/03-implementation-design.md` 仍写 UTF-8 与 GBK，`config/validate.rs` 仍允许 `encoding` 取 `GBK`，与「仅 UTF-8」不一致；`config/effective.rs` 已在会话侧强制回退 UTF-8，文档校验层待同批处理。

## 6 下一步（具体到动作）

1. `web/src/shell/terminal/**`：装配 xterm 与 fit/search/unicode11 插件，按 10 字节帧头解析 Channel 帧、128KB 一批写入、`requestAnimationFrame` 里发累计 `term_ack`；`onData` 直接发 `term_input`；`ResizeObserver` → 80ms 去抖 → `session_resize`。
2. 四态覆盖层与重连入口：`failed` 与 `remote-abnormal` 显示只读说明卡；`session.reconnect` 走 `session_reconnect`；`remote-normal` 直接关标签。
3. 标签与会话视图先按固定单 `group` 承载，多分屏留到后续切片；之后 S3-06 连真实 sshd 验收。

## 7 跨任务遗留（不在 S3 范围，勿丢）

1. 系统钥匙串后端（Windows 凭据管理器）与凭据补偿队列落盘 —— S2 遗留，当前只在进程内。
2. 分组折叠状态落盘 —— S2 遗留，当前不写配置。
3. `devUrl` 已移除、窗口由宿主在页面加载完成时显示、`AppError` 可选文本字段改 `Box<str>` —— S1 的三处实现偏离，已记但未回写 ARCH/DD 的对应条款。
4. 编码首版仅 UTF-8：OWNER 2026-11-24 决定 GBK 与编码切换延后，核心层不建独立解码器、原始字节直通前端；DD 4.1.1 的编码条款与 `term.encoding` 的取值校验需在下次文档变更时同步。
5. Windows 私钥 ACL 未检查：Unix 已检查组与其他位；Windows 只确认文件可读并记一条 debug 日志。OWNER 2026-11-24 决定接受「少提醒」，按「改设计 + 登记限制」处理，DD 4.1.2 的 ACL 条款待同批同步。
6. S3-04 未覆盖、需后续子任务承接的三项：①临时目标入口（`conn_quick`，`session_open` 目前只认连接库标识）；②保活与 `suspect` 标记（4.1.1 第 6 条，尚无看门狗任务）；③隧道绑定与 `tunnel:state`（CMP-009）。三项都不阻塞 S3-05 的终端视图。
7. 宿主层事件载荷尚未导出 TS 类型（`StatePayload` 等只派生 `Serialize`），随 S3-05 前端契约一起补 `#[derive(TS)]` 与 `export_bindings` 测试。

## 8 环境与命令口径（踩过的坑）

- 本机 Rust 为 `1.100.0`（工具链名 `stable-x86_64-pc-windows-msvc`），`rust-toolchain.toml` 已对齐。
- 测试必须 `--test-threads=1`，clippy 必须 `-j 1`，否则被沙箱终止（B-01 口径保留）。
- `cargo home` 在 `D:\Software\scoop\persist\rustup\.cargo`（不在用户目录），查 russh 源码从这里进。
- 前端：`pnpm --dir web build`（`pnpm` 为 10.x，全局已装）。所有构建加载内嵌 `web/dist`，不再连 1420。
- 开发隔离数据目录：`--config-dir .devdata/xxx`，启动时会转绝对路径。
