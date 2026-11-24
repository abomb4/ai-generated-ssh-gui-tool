# 交接摘要：TASK-0006

> 接手先读本文件，再看 `task.md` 的任务分解与 `work-log.md` 的倒序日志。
> 最后更新：2026-11-24 11:20。

## 1 一句话现状

S3 的第一块（会话状态机）已完成并通过全部校验门；第二块（SSH 传输与认证）只写了不依赖网络的 `known_hosts` 与私钥发现，**20 条新用例尚未运行过**，因为本会话已无法执行编译（B-02）。

## 2 上游与依据

- 需求：`docs/01-requirements.md` FR-007 至 FR-011、FR-014、FR-015、FR-018
- 设计：`docs/03-implementation-design.md`
  - 3.2 会话状态机、3.4 不变量
  - 4.1.1 会话引擎（输出批次、ack、原文环、保活、关闭顺序）
  - 4.1.2 SSH 传输与认证（主机密钥匹配顺序、私钥发现、三类认证、释放顺序）
  - 5.1 API-077 至 API-090、5.3 核心层接口
  - 8.1 的 S3 行
- 上游任务：TASK-0005（S2 连接库，已归档 `tasks/archive/TASK-0005/`）

## 3 已完成并验证

| 内容 | 文件 | 验证方式 |
| --- | --- | --- |
| 九个会话相位、事件到迁移的纯函数、非法事件返回 `E-INTL-001` | `crates/core/src/session/phase.rs` | 单测 6 条 |
| `SessionInfo`、四态映射、`suspect`、`algo_risk`、尺寸下界、`TunnelState` | `crates/core/src/session/info.rs` | 随核心层 87 条用例 |
| 校验门 | — | `cargo test` 核心层 87 条 + 宿主层 16 条全过；`cargo clippy -D warnings` 通过；`cargo fmt --check` 无差异 |

## 4 已写但未验证

| 内容 | 文件 | 状态 |
| --- | --- | --- |
| OpenSSH 行语义的主机密钥记录：解析、按 `[host]:port` 与裸主机名与通配符与 `\|1\|salt\|hash` 匹配、`@revoked` 阻断、`!` 排除、`check`/`learn`/`forget`/`count`、临时文件改名写入 | `crates/core/src/ssh/known_hosts.rs` | 13 条用例未跑 |
| `~/.ssh` 私钥发现：首 200 字节判型、OpenSSH `cipher` 判加密、PEM 查 `Proc-Type`、同名 `.pub` 取算法名、固定名优先 | `crates/core/src/ssh/keys.rs` | 6 条用例未跑 |
| 模块导出、`russh 0.65.4` 与 `sha1 0.11` 依赖 | `ssh/mod.rs`、`lib.rs`、`crates/core/Cargo.toml` | `cargo check` 未跑 |

依赖说明：`russh` 源码已在本地 registry 缓存（`russh-0.65.4`、`russh-cryptovec-0.62.0`、`russh-util-0.52.0`），`sha1 0.11.0`、`hmac 0.13.0`、`base64 0.23.1`、`tokio 1.54.1` 同样已缓存，不需要联网下载。

## 5 当前卡点（必须先解决才能继续）

B-02：本会话沙箱在编译阶段直接终止 rustc（退出码 143），即使单作业也如此；绕过沙箱的调用被安全策略拒绝且不允许重试。**因此工具侧无法编译、无法跑测试**。

解除方式（不需要改任何工程文件）：

```bash
# 在项目根目录，OWNER 终端执行并回贴输出
cargo test -p lithterm-core ssh:: -- --test-threads=1
```

若这 20 条通过，把 S3-02 的「离线部分」置 done，接着写 `ssh/transport.rs`（TCP + 握手 + 主机密钥回调）与 `ssh/auth.rs`。

## 6 下一步（具体到动作）

1. OWNER 跑上面那条命令；有报错就按报错改 `known_hosts.rs` / `keys.rs`。
2. `ssh/handler.rs`：实现 `russh::client::Handler`，`check_server_key` 里把服务端公钥交给 `known_hosts::check`，按结果返回「接受 / 发确认请求 / 拒绝」，并把指纹与 `E-HOST-001` 至 `E-HOST-003` 交回引擎。
3. `ssh/transport.rs`：`TcpStream::connect` 按超时建连（`E-NET-001`/`002`/`003`），构造 `russh::client::Config`，只建连不认证；协商后取实际算法名与三级清单比对，产出 `algo_risk`。
4. `ssh/auth.rs`：三类认证。密码、公钥（`load_secret_key` + `PrivateKeyWithHashAlg`）、keyboard-interactive（每轮 `authenticate_keyboard_interactive_respond`，提示原文交界面，等待用户应答不计入认证超时）。
5. 通道：`channel_open_session` → `request_pty`（TERM + 行列）→ `request_shell`；`window_change` 下界夹到 1；释放顺序固定「先关通道再关连接」。
6. 之后按 S3-03 接 `session/batcher.rs`（64KB / 16ms / 单批 256KB）、ack 背压、增量解码与 4MB 原文环。

## 7 跨任务遗留（不在 S3 范围，勿丢）

1. 系统钥匙串后端（Windows 凭据管理器）与凭据补偿队列落盘 —— S2 遗留，当前只在进程内。
2. 分组折叠状态落盘 —— S2 遗留，当前不写配置。
3. `devUrl` 已移除、窗口由宿主在页面加载完成时显示、`AppError` 可选文本字段改 `Box<str>` —— S1 的三处实现偏离，已记但未回写 ARCH/DD 的对应条款。

## 8 环境与命令口径（踩过的坑）

- 本机 Rust 为 `1.100.0`（工具链名 `stable-x86_64-pc-windows-msvc`），`rust-toolchain.toml` 已对齐，不需要下载。
- 测试必须 `--test-threads=1`，clippy 必须 `-j 1`，否则被沙箱终止（B-01 已关闭，口径保留）。
- 前端：`pnpm --dir web build`（`pnpm` 为 10.x，全局已装）。所有构建加载内嵌 `web/dist`，不再连 1420。
- 开发隔离数据目录：`--config-dir .devdata/xxx`，启动时会转绝对路径。
